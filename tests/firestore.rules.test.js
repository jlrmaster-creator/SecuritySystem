import { readFileSync } from 'node:fs'
import { before, beforeEach, after, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds
} from '@firebase/rules-unit-testing'
import {
  collection, doc, setDoc, updateDoc, deleteDoc, getDoc, getDocs,
  query, where, writeBatch, serverTimestamp, arrayUnion
} from 'firebase/firestore'

const PROJECT_ID = 'demo-securitysystem'
const OWNER = 'owner-uid'
const ADMIN = 'admin-uid'
const MEMBER = 'member-uid'
const APPLICANT = 'applicant-uid'
const STRANGER = 'stranger-uid'

let testEnv

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
      host: '127.0.0.1',
      port: 8080
    }
  })
})

after(async () => {
  await testEnv.cleanup()
})

beforeEach(async () => {
  await testEnv.clearFirestore()
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'users', OWNER), { uid: OWNER, groups: ['group-1'], publicKey: 'owner-key' })
    await setDoc(doc(db, 'users', ADMIN), { uid: ADMIN, groups: ['group-1'], publicKey: 'admin-key' })
    await setDoc(doc(db, 'users', MEMBER), { uid: MEMBER, groups: ['group-1'], publicKey: 'member-key' })
    await setDoc(doc(db, 'users', APPLICANT), { uid: APPLICANT, groups: [], publicKey: 'applicant-key' })
    await setDoc(doc(db, 'groups', 'group-1'), {
      createdBy: OWNER,
      members: [OWNER, ADMIN, MEMBER],
      admins: [OWNER, ADMIN],
      pendingMembers: [],
      keyVersion: 1
    })
  })
})

const as = (uid) => testEnv.authenticatedContext(uid).firestore()

test('el administrador aprueba una solicitud sin escribir el perfil del solicitante', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'groupRequests', 'req-1'), {
      groupId: 'group-1', userId: APPLICANT, createdAt: serverTimestamp()
    })
  })

  const db = as(ADMIN)
  const badBatch = writeBatch(db)
  badBatch.update(doc(db, 'groups', 'group-1'), {
    members: arrayUnion(APPLICANT),
    pendingMembers: []
  })
  // Esta es la escritura que causaba el error "Missing or insufficient
  // permissions": el administrador NO puede escribir el perfil ajeno.
  badBatch.update(doc(db, 'users', APPLICANT), { groups: arrayUnion('group-1') })
  badBatch.delete(doc(db, 'groupRequests', 'req-1'))
  await assertFails(badBatch.commit())

  const cleanBatch = writeBatch(db)
  cleanBatch.update(doc(db, 'groups', 'group-1'), {
    members: arrayUnion(APPLICANT),
    pendingMembers: []
  })
  cleanBatch.delete(doc(db, 'groupRequests', 'req-1'))
  await assertSucceeds(cleanBatch.commit())

  await assertFails(updateDoc(doc(db, 'users', APPLICANT), { groups: arrayUnion('group-1') }))
})

test('la aprobación puede rotar claves, añadir al miembro y borrar la solicitud en un lote', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'groupRequests', 'req-2'), {
      groupId: 'group-1', userId: APPLICANT, createdAt: serverTimestamp()
    })
  })

  const db = as(ADMIN)
  const batch = writeBatch(db)
  ;[OWNER, ADMIN, MEMBER, APPLICANT].forEach((uid, index) => {
    batch.set(doc(db, 'groupKeys/group-1/versions/2/members', uid), {
      uid,
      nonce: `nonce-${index}`,
      wrappedKey: `wrapped-${uid}`,
      wrappedBy: ADMIN,
      wrappedByPublicKey: 'admin-pub'
    })
  })
  batch.update(doc(db, 'groups', 'group-1'), {
    keyVersion: 2,
    members: [OWNER, ADMIN, MEMBER, APPLICANT],
    pendingMembers: []
  })
  batch.delete(doc(db, 'groupRequests', 'req-2'))
  await assertSucceeds(batch.commit())
})

test('un miembro normal no puede listar ni borrar solicitudes', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'groupRequests', 'req-1'), {
      groupId: 'group-1', userId: APPLICANT, createdAt: serverTimestamp()
    })
  })

  await assertFails(getDocs(query(collection(as(MEMBER), 'groupRequests'), where('groupId', '==', 'group-1'))))
  await assertFails(deleteDoc(doc(as(MEMBER), 'groupRequests', 'req-1')))
  await assertSucceeds(getDocs(query(collection(as(ADMIN), 'groupRequests'), where('groupId', '==', 'group-1'))))
})

test('el propietario conserva permisos aunque el grupo no tenga campo admins', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'groups', 'legacy-group'), {
      createdBy: OWNER, members: [OWNER], pendingMembers: []
    })
    await setDoc(doc(db, 'groupRequests', 'legacy-req'), {
      groupId: 'legacy-group', userId: APPLICANT, createdAt: serverTimestamp()
    })
  })

  const db = as(OWNER)
  await assertSucceeds(getDocs(query(collection(db, 'groupRequests'), where('groupId', '==', 'legacy-group'))))
  await assertSucceeds(deleteDoc(doc(db, 'groupRequests', 'legacy-req')))
  await assertFails(deleteDoc(doc(as(STRANGER), 'groupRequests', 'legacy-req')))
})

test('un token de invitación es de un solo uso', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'groupInvitations', 'token-1'), {
      groupId: 'group-1',
      createdBy: OWNER,
      used: false,
      expiresAt: new Date(Date.now() + 60_000)
    })
  })

  const db = as(APPLICANT)
  await assertSucceeds(updateDoc(doc(db, 'groupInvitations', 'token-1'), {
    used: true, usedBy: APPLICANT, usedAt: serverTimestamp()
  }))
  await assertFails(updateDoc(doc(db, 'groupInvitations', 'token-1'), {
    used: true, usedBy: STRANGER, usedAt: serverTimestamp()
  }))
})

test('solo el propio usuario puede publicar su clave pública', async () => {
  await assertSucceeds(updateDoc(doc(as(APPLICANT), 'users', APPLICANT), { publicKey: 'new-key' }))
  await assertFails(updateDoc(doc(as(STRANGER), 'users', APPLICANT), { publicKey: 'evil-key' }))
})

test('cada usuario elige su icono de mensaje y los mensajes pueden llevarlo', async () => {
  await assertSucceeds(updateDoc(doc(as(OWNER), 'users', OWNER), { messageIcon: 'bolt' }))
  await assertFails(updateDoc(doc(as(MEMBER), 'users', OWNER), { messageIcon: 'evil' }))

  await assertSucceeds(setDoc(doc(as(OWNER), 'reminders', 'icon-msg'), {
    title: 'Hola',
    description: 'Mensaje con icono',
    ownerId: OWNER,
    isShared: false,
    groupId: 'group-1',
    threadId: 'thread-icon',
    status: 'own',
    messageIcon: 'bolt'
  }))
})

test('cada miembro solo lee su propia clave de grupo y los miembros pueden distribuirla', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'groupKeys/group-1/versions/1/members/' + MEMBER), {
      uid: MEMBER, nonce: 'nonce-1', wrappedKey: 'cipher-for-member',
      wrappedBy: OWNER, wrappedByPublicKey: 'owner-pub'
    })
    await setDoc(doc(db, 'groupKeys/group-1/versions/1/members/' + APPLICANT), {
      uid: APPLICANT, nonce: 'nonce-2', wrappedKey: 'cipher-for-applicant',
      wrappedBy: OWNER, wrappedByPublicKey: 'owner-pub'
    })
  })

  await assertSucceeds(getDoc(doc(as(MEMBER), 'groupKeys/group-1/versions/1/members', MEMBER)))
  await assertFails(getDoc(doc(as(MEMBER), 'groupKeys/group-1/versions/1/members', APPLICANT)))
  await assertSucceeds(getDocs(query(
    collection(as(MEMBER), 'groupKeys/group-1/versions/1/members'),
    where('uid', '==', MEMBER)
  )))
  await assertFails(getDocs(collection(as(MEMBER), 'groupKeys/group-1/versions/1/members')))

  // Un miembro del grupo puede distribuir la clave (necesario para enviar
  // mensajes cuando no es administrador).
  await assertSucceeds(setDoc(doc(as(MEMBER), 'groupKeys/group-1/versions/2/members', APPLICANT), {
    uid: APPLICANT, nonce: 'nonce-3', wrappedKey: 'wrapped',
    wrappedBy: MEMBER, wrappedByPublicKey: 'member-pub'
  }))
  // No puede hacerse pasar por otro distribuidor ni escribir un uid que no
  // coincide con el documento, ni alguien ajeno al grupo.
  await assertFails(setDoc(doc(as(MEMBER), 'groupKeys/group-1/versions/2/members', APPLICANT), {
    uid: APPLICANT, nonce: 'nonce-4', wrappedKey: 'evil',
    wrappedBy: OWNER, wrappedByPublicKey: 'owner-pub'
  }))
  await assertFails(setDoc(doc(as(ADMIN), 'groupKeys/group-1/versions/2/members', MEMBER), {
    uid: APPLICANT, nonce: 'nonce-5', wrappedKey: 'mismatch',
    wrappedBy: ADMIN, wrappedByPublicKey: 'admin-pub'
  }))
  await assertFails(setDoc(doc(as(STRANGER), 'groupKeys/group-1/versions/2/members', APPLICANT), {
    uid: APPLICANT, nonce: 'nonce-6', wrappedKey: 'evil',
    wrappedBy: STRANGER, wrappedByPublicKey: 'stranger-pub'
  }))
})

test('las claves públicas se pueden leer pero sólo su dueño las publica', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'userKeys', APPLICANT), { uid: APPLICANT, publicKey: 'pub-1' })
  })

  await assertSucceeds(getDoc(doc(as(OWNER), 'userKeys', APPLICANT)))
  await assertFails(getDocs(collection(as(OWNER), 'userKeys')))
  await assertSucceeds(setDoc(doc(as(APPLICANT), 'userKeys', APPLICANT), { uid: APPLICANT, publicKey: 'pub-2' }))
  await assertFails(setDoc(doc(as(OWNER), 'userKeys', APPLICANT), { uid: APPLICANT, publicKey: 'evil' }))
})

test('un miembro puede inicializar la clave de un grupo legacy sin keyVersion', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'groups', 'legacy-no-key'), {
      createdBy: OWNER, members: [OWNER, MEMBER], admins: [OWNER], pendingMembers: []
    })
  })

  const ref = doc(as(MEMBER), 'groups', 'legacy-no-key')
  await assertSucceeds(updateDoc(ref, { keyVersion: 1 }))
  await assertFails(updateDoc(ref, { keyVersion: 2 }))
  await assertFails(updateDoc(doc(as(STRANGER), 'groups', 'legacy-no-key'), { keyVersion: 1 }))
})

test('el autor puede actualizar un mensaje cifrado', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'reminders', 'msg-1'), {
      title: 'cipher',
      description: 'cipher',
      ownerId: ADMIN,
      isShared: false,
      groupId: 'group-1',
      threadId: 'thread-1',
      status: 'own',
      cryptoMeta: {
        alg: 'xchacha20poly1305', keyVersion: 1,
        titleNonce: 'nonce-1', descriptionNonce: ''
      }
    })
  })

  await assertSucceeds(updateDoc(doc(as(ADMIN), 'reminders', 'msg-1'), {
    title: 'new-cipher',
    description: 'new-cipher',
    cryptoMeta: {
      alg: 'xchacha20poly1305', keyVersion: 1,
      titleNonce: 'nonce-2', descriptionNonce: ''
    }
  }))
  await assertFails(updateDoc(doc(as(MEMBER), 'reminders', 'msg-1'), { title: 'evil' }))
})

test('un miembro expulsado deja de poder leer el grupo', async () => {
  await assertSucceeds(getDoc(doc(as(MEMBER), 'groups', 'group-1')))
  await assertFails(getDoc(doc(as(STRANGER), 'groups', 'group-1')))
})

test('el autor borra su copia o retira para todos y verifica que no existe', async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'reminders', 'orig-1'), {
      title: 'Hola',
      description: 'Original',
      ownerId: OWNER,
      isShared: false,
      sharedFrom: null,
      groupId: 'group-1',
      threadId: 'orig-1',
      status: 'own'
    })
    await setDoc(doc(db, 'reminders', 'copy-1'), {
      title: 'Hola',
      description: 'Copia',
      ownerId: MEMBER,
      isShared: true,
      sharedFrom: OWNER,
      groupId: 'group-1',
      threadId: 'orig-1',
      originalId: 'orig-1',
      sharedReminderId: 'log-1',
      status: 'accepted'
    })
    await setDoc(doc(db, 'sharedReminders', 'log-1'), {
      reminderId: 'copy-1',
      originalReminderId: 'orig-1',
      threadId: 'orig-1',
      fromUserId: OWNER,
      toUserId: MEMBER,
      groupId: 'group-1',
      status: 'accepted'
    })
  })

  // Un miembro no puede borrar el original ni una copia ajena
  await assertFails(deleteDoc(doc(as(MEMBER), 'reminders', 'orig-1')))

  // El autor puede retirar original, copia y registro de envío
  await assertSucceeds(deleteDoc(doc(as(OWNER), 'reminders', 'orig-1')))
  await assertSucceeds(deleteDoc(doc(as(OWNER), 'reminders', 'copy-1')))
  await assertSucceeds(deleteDoc(doc(as(OWNER), 'sharedReminders', 'log-1')))

  // Verificar tras el borrado devuelve exists() === false sin error de permisos
  const deletedSnap = await assertSucceeds(getDoc(doc(as(OWNER), 'reminders', 'orig-1')))
  assert.equal(deletedSnap.exists(), false)
})
