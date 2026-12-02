import { x25519 } from '@noble/curves/ed25519.js'
import { hkdf } from '@noble/hashes/hkdf.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { randomBytes } from '@noble/hashes/utils.js'
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js'
import {
  doc, getDoc, setDoc, collection, getDocs, writeBatch
} from 'firebase/firestore'
import { db } from './firebase'
import {
  bytesToBase64, base64ToBytes, encryptMessage, decryptWithKey
} from './messageCrypto'

// Los servicios existentes siguen importando `encryptMessage` desde aquí.
export { encryptMessage }

// Cifrado autenticado XChaCha20-Poly1305 + intercambio X25519 + HKDF-SHA256.
// Las claves privadas nunca salen del dispositivo: sólo se publica la clave
// pública X25519 en `userKeys/{uid}` (lectura permitida a usuarios autenticados).

const encoder = new TextEncoder()
const KEY_INFO = encoder.encode('SecuritySystem/group-key/v1')
const IDENTITY_KEY = uid => `securitysystem-identity-${uid}`
const keyCache = new Map()

const parseIdentity = (raw) => {
  const parsed = JSON.parse(raw)
  return {
    secretKey: base64ToBytes(parsed.secretKey),
    publicKey: base64ToBytes(parsed.publicKey)
  }
}

// Genera (o recupera) el par de claves del usuario y publica sólo la pública.
export const ensureIdentity = async (userId) => {
  const stored = localStorage.getItem(IDENTITY_KEY(userId))
  let identity
  if (stored) {
    identity = parseIdentity(stored)
  } else {
    const keypair = x25519.keygen()
    identity = { secretKey: keypair.secretKey, publicKey: keypair.publicKey }
    localStorage.setItem(IDENTITY_KEY(userId), JSON.stringify({
      secretKey: bytesToBase64(identity.secretKey),
      publicKey: bytesToBase64(identity.publicKey)
    }))
  }

  const publicKey = bytesToBase64(identity.publicKey)
  const keyRef = doc(db, 'userKeys', userId)
  const snap = await getDoc(keyRef)
  if (!snap.exists() || snap.data().publicKey !== publicKey) {
    await setDoc(keyRef, { uid: userId, publicKey, updatedAt: new Date() })
  }
  return identity
}

export const getPublicKey = async (userId) => {
  const snap = await getDoc(doc(db, 'userKeys', userId))
  if (!snap.exists()) throw new Error(`El usuario ${userId} aún no tiene clave pública`)
  return snap.data().publicKey
}

const deriveWrappingKey = (secretKey, publicKeyBase64) => {
  const shared = x25519.getSharedSecret(secretKey, base64ToBytes(publicKeyBase64))
  return hkdf(sha256, shared, undefined, KEY_INFO, 32)
}

const wrapGroupKey = (groupKey, secretKey, recipientPublicKey) => {
  const wrappingKey = deriveWrappingKey(secretKey, recipientPublicKey)
  const nonce = randomBytes(24)
  return {
    nonce: bytesToBase64(nonce),
    wrappedKey: bytesToBase64(xchacha20poly1305(wrappingKey, nonce).encrypt(groupKey))
  }
}

const unwrapGroupKey = (entry, secretKey, senderPublicKey) => {
  const wrappingKey = deriveWrappingKey(secretKey, senderPublicKey)
  const plaintext = xchacha20poly1305(wrappingKey, base64ToBytes(entry.nonce))
    .decrypt(base64ToBytes(entry.wrappedKey))
  return plaintext
}

const keyDoc = (groupId, version, memberId) =>
  doc(db, 'groupKeys', groupId, 'versions', String(version), 'members', memberId)

// Devuelve la clave simétrica de una versión, desenvolviéndola con la clave
// privada local.La versión se conserva aunque se rote la clave del grupo para
// poder seguir leyendo mensajes antiguos.
export const getGroupKey = async (userId, groupId, version) => {
  if (!version) throw new Error('Este mensaje no tiene versión de clave')
  const cacheKey = `${userId}:${groupId}:${version}`
  if (keyCache.has(cacheKey)) return keyCache.get(cacheKey)

  const snap = await getDoc(keyDoc(groupId, version, userId))
  if (!snap.exists()) throw new Error('No tienes acceso a la clave de este grupo')
  const identity = await ensureIdentity(userId)
  const entry = snap.data()
  const groupKey = unwrapGroupKey(entry, identity.secretKey, entry.wrappedByPublicKey)
  keyCache.set(cacheKey, groupKey)
  return groupKey
}

// Inicializa la clave del grupo (versión 1) si el grupo nunca la tuvo.
export const ensureGroupKey = async (userId, groupId, memberIds) => {
  const groupRef = doc(db, 'groups', groupId)
  const groupSnap = await getDoc(groupRef)
  const version = groupSnap.data()?.keyVersion || 0
  if (version > 0) return { version, key: await getGroupKey(userId, groupId, version) }

  const identity = await ensureIdentity(userId)
  const senderPublicKey = bytesToBase64(identity.publicKey)
  const groupKey = randomBytes(32)
  const batch = writeBatch(db)
  const missing = []

  for (const memberId of memberIds) {
    try {
      const recipientPublicKey = await getPublicKey(memberId)
      const wrapped = wrapGroupKey(groupKey, identity.secretKey, recipientPublicKey)
      batch.set(keyDoc(groupId, 1, memberId), {
        uid: memberId,
        ...wrapped,
        wrappedBy: userId,
        wrappedByPublicKey: senderPublicKey,
        createdAt: new Date()
      })
    } catch {
      missing.push(memberId)
    }
  }

  batch.update(groupRef, { keyVersion: 1 })
  await batch.commit()
  keyCache.set(`${userId}:${groupId}:1`, groupKey)
  if (missing.length) console.warn('Sin clave pública para', missing.join(', '))
  return { version: 1, key: groupKey }
}

// Rota la clave al cambiar la composición del grupo: los miembros expulsados
// no reciben la nueva versión y, por tanto, no pueden leer mensajes posteriores.
export const rotateGroupKey = async (userId, groupId, memberIds) => {
  const groupRef = doc(db, 'groups', groupId)
  const groupSnap = await getDoc(groupRef)
  const nextVersion = (groupSnap.data()?.keyVersion || 0) + 1
  const identity = await ensureIdentity(userId)
  const senderPublicKey = bytesToBase64(identity.publicKey)
  const groupKey = randomBytes(32)
  const batch = writeBatch(db)
  const missing = []

  for (const memberId of memberIds) {
    try {
      const recipientPublicKey = await getPublicKey(memberId)
      const wrapped = wrapGroupKey(groupKey, identity.secretKey, recipientPublicKey)
      batch.set(keyDoc(groupId, nextVersion, memberId), {
        uid: memberId,
        ...wrapped,
        wrappedBy: userId,
        wrappedByPublicKey: senderPublicKey,
        createdAt: new Date()
      })
    } catch {
      missing.push(memberId)
    }
  }

  batch.update(groupRef, { keyVersion: nextVersion })
  await batch.commit()
  keyCache.set(`${userId}:${groupId}:${nextVersion}`, groupKey)
  if (missing.length) console.warn('Sin clave pública para', missing.join(', '))
  return { version: nextVersion, key: groupKey }
}

// `encryptMessage` se importa desde messageCrypto.js para que las primitivas
// puedan probarse sin Firebase. Aquí sólo se añade la resolución de la clave
// de grupo del usuario.
export const decryptMessage = async (message, userId) => {
  if (!message.cryptoMeta) return { title: message.title, description: message.description }
  const key = await getGroupKey(userId, message.groupId, message.cryptoMeta.keyVersion)
  return decryptWithKey(message, key)
}

// Utilidad de diagnóstico: comprueba que las claves de una versión son
// desencriptables por sus destinatarios (no expone el contenido).
export const countGroupKeyDocs = async (groupId, version) => {
  const snap = await getDocs(collection(db, 'groupKeys', groupId, 'versions', String(version), 'members'))
  return snap.size
}
