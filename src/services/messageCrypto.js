import { randomBytes } from '@noble/hashes/utils.js'
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js'

// Primitivas puras de cifrado de mensajes. No importan Firebase para poder
// probarlas en Node sin emulador ni exponer claves privadas.

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const bytesToBase64 = (bytes) => {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64()
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export const base64ToBytes = (value) => {
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(value)
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

const seal = (text, key) => {
  const nonce = randomBytes(24)
  return {
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(xchacha20poly1305(key, nonce).encrypt(encoder.encode(text)))
  }
}

// Devuelve los campos que se guardan en Firestore: el texto ya no aparece en
// claro y el nonce viaja junto al mensaje (no es secreto, pero sí único).
export const encryptMessage = (title, description, key, keyVersion) => {
  const sealedTitle = seal(title, key)
  const sealedDescription = description ? seal(description, key) : null
  return {
    title: sealedTitle.ciphertext,
    description: sealedDescription ? sealedDescription.ciphertext : '',
    cryptoMeta: {
      alg: 'xchacha20poly1305',
      keyVersion,
      titleNonce: sealedTitle.nonce,
      descriptionNonce: sealedDescription ? sealedDescription.nonce : ''
    }
  }
}

export const decryptWithKey = (message, key) => {
  const { titleNonce, descriptionNonce } = message.cryptoMeta
  const title = decoder.decode(xchacha20poly1305(key, base64ToBytes(titleNonce))
    .decrypt(base64ToBytes(message.title)))
  const description = descriptionNonce
    ? decoder.decode(xchacha20poly1305(key, base64ToBytes(descriptionNonce))
      .decrypt(base64ToBytes(message.description)))
    : ''
  return { title, description }
}
