import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from '@noble/hashes/utils.js'
import {
  bytesToBase64, base64ToBytes, encryptMessage, decryptWithKey
} from '../src/services/messageCrypto.js'

test('base64 conserva bytes arbitrarios', () => {
  const bytes = randomBytes(64)
  assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes)
})

test('un mensaje cifrado se descifra con la misma clave', () => {
  const key = randomBytes(32)
  const encrypted = encryptMessage('Hola grupo', 'Mensaje privado', key, 4)
  assert.notEqual(encrypted.title, 'Hola grupo')
  assert.ok(!encrypted.title.includes('Hola grupo'))
  assert.equal(encrypted.cryptoMeta.alg, 'xchacha20poly1305')
  assert.equal(encrypted.cryptoMeta.keyVersion, 4)
  assert.deepEqual(decryptWithKey(encrypted, key), {
    title: 'Hola grupo',
    description: 'Mensaje privado'
  })
})

test('una descripción vacía no genera un nonce ni ciphertext', () => {
  const key = randomBytes(32)
  const encrypted = encryptMessage('Sólo título', '', key, 1)
  assert.equal(encrypted.description, '')
  assert.equal(encrypted.cryptoMeta.descriptionNonce, '')
  assert.deepEqual(decryptWithKey(encrypted, key), { title: 'Sólo título', description: '' })
})

test('una clave distinta o un ciphertext alterado se rechaza', () => {
  const key = randomBytes(32)
  const encrypted = encryptMessage('Secreto', 'Contenido', key, 1)

  assert.throws(() => decryptWithKey(encrypted, randomBytes(32)))

  const altered = {
    ...encrypted,
    title: bytesToBase64(new Uint8Array([0, 1, 2, 3]))
  }
  assert.throws(() => decryptWithKey(altered, key))
})
