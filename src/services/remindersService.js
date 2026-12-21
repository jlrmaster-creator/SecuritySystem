import {
  collection, doc, addDoc, updateDoc, deleteDoc, writeBatch,
  query, where, orderBy, onSnapshot, serverTimestamp,
  getDoc, getDocFromServer, getDocs, deleteField, Timestamp
} from 'firebase/firestore'
import { db } from './firebase'
import { ensureGroupKey, getGroupKey, encryptMessage, decryptMessage } from './cryptoService'
import { isValidMessageIcon } from '../utils/messageIcons'

// ── PRIVACIDAD: retención de 7 días ─────────────────────
// Todo mensaje nuevo lleva `expiresAt`. La política TTL de Firestore (que se
// configura a mano en la consola de Firebase) borra el documento cuando ese
// instante pasa; sin esa política activa el campo no hace nada por sí solo.
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000
const retentionExpiry = () => Timestamp.fromMillis(Date.now() + RETENTION_MS)

// Convierte cualquier formato de fecha que pueda haber en un mensaje (Timestamp
// de Firestore, objeto serializado en la caché, Date, número o cadena) a milisegundos.
export const toFirestoreMillis = (value) => {
  if (!value) return 0
  if (typeof value?.toMillis === 'function') return value.toMillis()
  if (typeof value === 'object' && Number.isFinite(value.seconds)) {
    return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1000000)
  }
  const parsed = new Date(value).getTime()
  return Number.isFinite(parsed) ? parsed : 0
}

// Los mensajes antiguos pueden no tener `createdAt`: antes se guardaba la fecha
// en `dateTime` y, tras editar, en `updatedAt`. Usar solo `createdAt` hacía que
// la limpieza dijera "eliminados" mientras esos mensajes seguían ahí.
export const messageAgeMillis = (data = {}) =>
  toFirestoreMillis(data.createdAt) ||
  toFirestoreMillis(data.updatedAt) ||
  toFirestoreMillis(data.dateTime)

// ── CREATE ──────────────────────────────────────────────
export const createReminder = async (userId, data) => {
  const ref = await addDoc(collection(db, 'reminders'), {
    title: data.title,
    description: data.description,
    messageIcon: isValidMessageIcon(data.messageIcon),
    ownerId: userId,
    isShared: false,
    sharedFrom: null,
    status: 'own',
    expiresAt: retentionExpiry(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })
  return ref.id
}

export const sendMessageToGroup = async (userId, data, group) => {
  const batch = writeBatch(db)
  const ownRef = doc(collection(db, 'reminders'))
  const threadId = data.threadId || ownRef.id
  const messageFields = {
    threadId,
    ...(data.parentId ? { parentId: data.parentId } : {})
  }
  const { version, key } = await ensureGroupKey(userId, group.id, group.members || [])
  const encrypted = encryptMessage(data.title, data.description || '', key, version)
  const messageIcon = isValidMessageIcon(data.messageIcon)
  batch.set(ownRef, {
    ...encrypted,
    messageIcon,
    ownerId: userId,
    isShared: false,
    sharedFrom: null,
    groupId: group.id,
    ...messageFields,
    status: 'own',
    expiresAt: retentionExpiry(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })

  group.members.filter(memberId => memberId !== userId).forEach(memberId => {
    const reminderRef = doc(collection(db, 'reminders'))
    const logRef = doc(collection(db, 'sharedReminders'))
    batch.set(reminderRef, {
      ...encrypted,
      messageIcon,
      ownerId: memberId,
      isShared: true,
      sharedFrom: userId,
      sharedFromName: data.sharedFromName || 'Usuario',
      groupId: group.id,
      ...messageFields,
      originalId: ownRef.id,
      sharedReminderId: logRef.id,
      status: 'accepted',
      expiresAt: retentionExpiry(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    })
    batch.set(logRef, {
      reminderId: reminderRef.id,
      originalReminderId: ownRef.id,
      threadId,
      fromUserId: userId,
      toUserId: memberId,
      groupId: group.id,
      status: 'accepted',
      expiresAt: retentionExpiry(),
      createdAt: serverTimestamp()
    })
  })
  await batch.commit()
  return ownRef.id
}

export const replyToMessage = async (userId, data, parent, group) => {
  const threadId = parent.threadId || parent.id
  return sendMessageToGroup(userId, {
    ...data,
    threadId,
    parentId: parent.originalId || parent.id
  }, group)
}

// ── READ (real-time) ─────────────────────────────────────
export const subscribeToMyReminders = (userId, callback) => {
  const q = query(
    collection(db, 'reminders'),
    where('ownerId', '==', userId)
  )
  let active = true
  let latestVersion = 0
  const unsubscribe = onSnapshot(q, async (snap) => {
    const version = ++latestVersion
    const docs = snap.docs.map(d => ({ ...d.data(), id: d.id }))
    // El contenido se descifra aquí, antes de llegar a la interfaz, para que
    // tarjetas, detalle y edición vean siempre texto plano. Los mensajes
    // antiguos sin `cryptoMeta` siguen siendo legibles tal cual.
    const reminders = await Promise.all(docs.map(async (reminder) => {
      if (!reminder.cryptoMeta) return reminder
      try {
        const { title, description } = await decryptMessage(reminder, userId)
        return { ...reminder, title, description }
      } catch {
        return {
          ...reminder,
          title: '🔒 Mensaje cifrado',
          description: 'No se pudo descifrar con tus claves actuales'
        }
      }
    }))
    // Ignora snapshots antiguos que terminaron de descifrar después de uno más reciente
    // o después de cerrar la suscripción, para no resucitar mensajes ya borrados.
    if (!active || version !== latestVersion) return
    callback(reminders)
  }, console.error)
  return () => {
    active = false
    unsubscribe()
  }
}

// Escuchar los mensajes que el usuario ha compartido con otros (para ver el estado)
export const subscribeToMySentShares = (userId, callback) => {
  const q = query(
    collection(db, 'sharedReminders'),
    where('fromUserId', '==', userId)
  )
  return onSnapshot(q, snap => {
    const data = snap.docs.map(d => ({ ...d.data(), id: d.id }))
    callback(data)
  }, console.error)
}

export const subscribeToMyReceivedShares = (userId, callback) => {
  const q = query(
    collection(db, 'sharedReminders'),
    where('toUserId', '==', userId)
  )
  return onSnapshot(q, snap => {
    callback(snap.docs.map(d => ({ ...d.data(), id: d.id })))
  }, console.error)
}

export const markThreadAsRead = async (messages, read = true) => {
  const updates = messages
    .filter(message => message.isShared && message.sharedReminderId)
    .map(message => updateDoc(doc(db, 'sharedReminders', message.sharedReminderId), {
      readAt: read ? serverTimestamp() : deleteField()
    }))

  await Promise.all(updates)
}

// Pending shared reminders (not yet accepted)
export const subscribeToPendingShared = (userId, callback) => {
  const q = query(
    collection(db, 'sharedReminders'),
    where('toUserId', '==', userId),
    where('status', '==', 'pending'),
    orderBy('createdAt', 'desc')
  )
  return onSnapshot(q, (snap) => {
    const items = snap.docs.map(d => ({ ...d.data(), id: d.id }))
    callback(items)
  }, console.error)
}

// ── UPDATE ───────────────────────────────────────────────
export const updateReminder = async (reminderId, data, reminder, userId) => {
  let fields = data
  if (reminder?.cryptoMeta && reminder.groupId && userId) {
    const key = await getGroupKey(userId, reminder.groupId, reminder.cryptoMeta.keyVersion)
    fields = encryptMessage(data.title, data.description || '', key, reminder.cryptoMeta.keyVersion)
  }
  await updateDoc(doc(db, 'reminders', reminderId), {
    ...fields,
    updatedAt: serverTimestamp()
  })
}

// ── DELETE ───────────────────────────────────────────────
export const deleteReminder = async (reminderId, logIds = []) => {
  if (!reminderId) throw new Error('No se encontró el identificador del mensaje')
  return deleteSelectedMessages([reminderId], logIds)
}

// ── RETRACT (retirar el mensaje para todos) ─────────────
// Solo el autor puede hacerlo. Borra el mensaje original, las copias que se
// crearon para cada miembro del grupo y los registros asociados de
// sharedReminders. Usa borrado individual + verificación (igual que la limpieza
// desde el perfil) para que un fallo en un registro o copia no haga fallar en
// silencio el borrado ni deje mensajes fantasma.
export const retractMessageForEveryone = async (userId, message, extraLogIds = []) => {
  if (!message.groupId) throw new Error('Esta acción solo existe en mensajes de grupo')
  if (message.ownerId !== userId) throw new Error('Solo el autor puede retirar el mensaje')

  const originalId = message.originalId || message.id
  if (!originalId) throw new Error('No se encontró el identificador del mensaje')
  const copies = await getDocs(query(
    collection(db, 'reminders'),
    where('groupId', '==', message.groupId),
    where('originalId', '==', originalId)
  ))

  const messageIds = [...new Set([
    originalId,
    message.id,
    ...copies.docs.map(copy => copy.id)
  ].filter(Boolean))]

  const logIds = new Set([
    message.sharedReminderId,
    ...extraLogIds,
    ...copies.docs.map(copy => copy.data().sharedReminderId)
  ].filter(Boolean))

  try {
    const logs = await getDocs(query(
      collection(db, 'sharedReminders'),
      where('groupId', '==', message.groupId),
      where('originalReminderId', '==', originalId)
    ))
    logs.docs.forEach(log => logIds.add(log.id))
  } catch (error) {
    console.warn('No se pudieron consultar los registros de envío del mensaje', error)
  }

  const result = await deleteSelectedMessages(messageIds, [...logIds])
  return { deletedCopies: copies.size, deletedIds: messageIds, ...result }
}

// ── CLEANUP (borrado manual desde el perfil) ────────────
// El plan gratuito de Firestore no admite políticas TTL, así que la retención
// la aplica cada usuario: borra sus propios documentos (mensajes escritos y
// copias recibidas) con más de N días. Los mensajes que otros escribieron se
// limpian cuando cada persona ejecuta su propia limpieza.
// Borra exactamente los mensajes seleccionados en la pantalla (y sus registros
// de envío). Usar los ids visibles evita que un mensaje quede tras limpiar
// porque la consulta por ownerId no devolvió el mismo conjunto que la lista.
export const deleteSelectedMessages = async (messageIds = [], logIds = []) => {
  const uniqueIds = (ids) => [...new Set(ids.filter(Boolean))]
  const ids = uniqueIds(messageIds)
  const logIdsToDelete = uniqueIds(logIds)

  // Borrado individual: con writeBatch, un único documento rechazado por las
  // reglas hacía fallar TODO el lote y podía anunciarse como eliminado. Aquí
  // cada resultado se comprueba por separado.
  const results = await Promise.allSettled(ids.map(id => deleteDoc(doc(db, 'reminders', id))))
  const failed = results.filter(result => result.status === 'rejected')
  if (failed.length) {
    const reason = failed[0].reason?.message || 'permiso denegado'
    throw new Error(`No se pudieron eliminar ${failed.length} mensajes (${reason}). Revisa las reglas de Firestore.`)
  }

  // Verificación real: si después de borrar el documento sigue ahí, no hay
  // éxito que valga. Evita el clásico "dice que se eliminaron pero siguen".
  // Si getDoc devuelve permiso denegado porque las reglas desplegadas aún no
  // permiten `get` sobre documentos inexistentes (`resource == null`), no se
  // oculta el borrado ya confirmado por `deleteDoc`.
  let verifyError = null
  if (ids.length) {
    const stillThere = await Promise.allSettled(ids.map(id => getDocFromServer(doc(db, 'reminders', id))))
    const remaining = stillThere.filter(
      result => result.status === 'fulfilled' && result.value.exists()
    ).length
    if (remaining) {
      throw new Error(`Los mensajes siguen en Firestore (${remaining}). Revisa las reglas de seguridad.`)
    }
    const verifyErrors = stillThere.filter(result => result.status === 'rejected')
    if (verifyErrors.length) {
      verifyError = verifyErrors[0].reason?.code || verifyErrors[0].reason?.message || 'error de verificación'
      console.warn('No se pudo verificar la ausencia del documento tras el borrado', verifyErrors[0].reason)
    }
  }

  // Los registros de envío son metadatos: se limpian después y de forma
  // tolerante a fallos para que un problema con ellos no borre el éxito real.
  const logResults = await Promise.allSettled(
    logIdsToDelete.map(id => deleteDoc(doc(db, 'sharedReminders', id)))
  )
  const deletedLogs = logResults.filter(result => result.status === 'fulfilled').length

  return {
    deletedMessages: ids.length,
    deletedLogs,
    verified: ids.length > 0 && !verifyError,
    verifyError
  }
}

export const deleteOldMessages = async (userId, days) => {
  const retentionDays = Math.max(1, Math.floor(Number(days) || 7))
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000
  const isExpired = (data) => {
    const millis = messageAgeMillis(data)
    return millis > 0 && millis < cutoff
  }

  const messages = await getDocs(query(
    collection(db, 'reminders'),
    where('ownerId', '==', userId)
  ))
  const ids = messages.docs.filter(snap => isExpired(snap.data())).map(snap => snap.id)

  let logIds = []
  try {
    const [sent, received] = await Promise.all([
      getDocs(query(collection(db, 'sharedReminders'), where('fromUserId', '==', userId))),
      getDocs(query(collection(db, 'sharedReminders'), where('toUserId', '==', userId)))
    ])
    logIds = [...new Set(
      [...sent.docs, ...received.docs]
        .filter(snap => isExpired(snap.data()))
        .map(snap => snap.id)
    )]
  } catch (error) {
    console.warn('No se pudieron consultar los registros de envío', error)
  }

  return deleteSelectedMessages(ids, logIds)
}

// ── SHARE ────────────────────────────────────────────────
export const shareReminder = async (reminder, fromUserId, toUserId, groupId, toUserName) => {
  // Create reminder copy FIRST (sender can create via isShared+sharedFrom rule)
  const sharedRef = await addDoc(collection(db, 'reminders'), {
    title: reminder.title,
    description: reminder.description,
    messageIcon: isValidMessageIcon(reminder.messageIcon),
    dateTime: reminder.dateTime || serverTimestamp(),
    importance: reminder.importance,
    color: reminder.color,
    category: reminder.category,
    isPermanent: reminder.isPermanent || false,
    ownerId: toUserId,
    isShared: true,
    sharedFrom: fromUserId,
    sharedFromName: reminder.sharedFromName || 'Unknown',
    originalId: reminder.id,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  })

  // Create share log with the known reminder ID
  const logRef = await addDoc(collection(db, 'sharedReminders'), {
    reminderId: sharedRef.id,
    originalReminderId: reminder.id,
    fromUserId,
    toUserId,
    toUserName: toUserName || 'Usuario',
    groupId,
    status: 'pending',
    createdAt: serverTimestamp()
  })

  // Update the reminder with the log ID (allowed via isShared+sharedFrom rule)
  await updateDoc(doc(db, 'reminders', sharedRef.id), {
    sharedReminderId: logRef.id
  })

  return sharedRef.id
}

export const acceptSharedReminder = async (reminderId) => {
  const snap = await getDoc(doc(db, 'reminders', reminderId))
  if (!snap.exists()) return
  const data = snap.data()

  await updateDoc(doc(db, 'reminders', reminderId), {
    status: 'accepted',
    updatedAt: serverTimestamp()
  })

  if (data.sharedReminderId) {
    await updateDoc(doc(db, 'sharedReminders', data.sharedReminderId), { status: 'accepted' })
  }
}

export const rejectSharedReminder = async (reminderId) => {
  const snap = await getDoc(doc(db, 'reminders', reminderId))
  if (!snap.exists()) return
  const data = snap.data()

  await deleteDoc(doc(db, 'reminders', reminderId))

  if (data.sharedReminderId) {
    await updateDoc(doc(db, 'sharedReminders', data.sharedReminderId), { status: 'rejected' })
  }
}

// ── GET ONE ──────────────────────────────────────────────
export const getReminderById = async (id) => {
  const snap = await getDoc(doc(db, 'reminders', id))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}
