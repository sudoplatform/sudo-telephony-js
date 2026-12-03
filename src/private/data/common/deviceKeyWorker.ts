/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Base64,
  Buffer as BufferUtil,
  DecodeError,
  DefaultLogger,
  DefaultSudoKeyArchive,
  EncryptionAlgorithm,
  FatalError,
  KeyArchiveKeyType,
  Logger,
  PublicKey,
  PublicKeyFormat,
  SudoKeyManager,
} from '@sudoplatform/sudo-common'
import { Mutex } from 'async-mutex'
import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate'
import { v4 } from 'uuid'
import {
  InvalidArgumentError,
  KeyArchiveContainsNoKeysError,
  KeyArchiveMixedNamespacesError,
} from '../../../public/errors'
import { rsaPublicKeyFromRSAPrivateKey } from './rsaPublicKey'

/**
 * The only algorithm the SDK asks the service to seal messages with: an
 * RSA-OAEP wrapped AES-256 key, then AES-GCM ciphertext.
 */
export const SEALING_ALGORITHM = 'RSAEncryptionOAEPAESGCM'

/**
 * Name of the password entry holding the ID of the singleton key pair. It is stored as a
 * password so that key export and import carry it with the private key.
 */
export const SINGLETON_PUBLIC_KEY_ID = 'singleton-key-id'

/**
 * Name of the password entry holding the ID of the user's current symmetric key. It is
 * stored as a password so that key export and import carry it with the key.
 */
export const SYMMETRIC_KEY_ID = 'telephony-symmetric-key-id'

/**
 * The algorithm the SDK seals values with the user's symmetric key when none is configured.
 */
export const DEFAULT_SYMMETRIC_SEALING_ALGORITHM =
  EncryptionAlgorithm.AesGcmNoPadding

/**
 * Size of the random IV at the start of a value sealed with the user's symmetric key, for
 * each symmetric algorithm the key manager supports. A sealed value is the IV followed by
 * the ciphertext, Base64 encoded. For AES-GCM the ciphertext ends with its 16-byte tag.
 */
const SYMMETRIC_IV_SIZES: Partial<Record<string, number>> = {
  [EncryptionAlgorithm.AesGcmNoPadding]: 12,
  [EncryptionAlgorithm.AesCbcPkcs7Padding]: 16,
}

/**
 * Smallest ciphertext, after the IV, each symmetric algorithm can produce: the AES-GCM tag,
 * or one padded AES-CBC block.
 */
const SYMMETRIC_MINIMUM_CIPHERTEXT_SIZES: Partial<Record<string, number>> = {
  [EncryptionAlgorithm.AesGcmNoPadding]: 16,
  [EncryptionAlgorithm.AesCbcPkcs7Padding]: 16,
}

/**
 * Whether `algorithm` is one the SDK can seal values with using the user's symmetric key.
 *
 * @param {string} algorithm The algorithm name.
 * @returns {boolean} True if the algorithm is a supported symmetric algorithm.
 */
export const isSymmetricSealingAlgorithm = (
  algorithm: string,
): algorithm is EncryptionAlgorithm =>
  SYMMETRIC_IV_SIZES[algorithm] !== undefined

/** Size of the RSA-OAEP encrypted AES key at the start of a sealed value. */
const RSA_BLOCK_SIZE = 256
/** Size of the AES-GCM nonce that follows the encrypted key. */
const AES_GCM_IV_SIZE = 12
/** Size of the AES-GCM authentication tag at the end of the ciphertext. */
const AES_GCM_TAG_SIZE = 16
const MINIMUM_SEALED_SIZE = RSA_BLOCK_SIZE + AES_GCM_IV_SIZE + AES_GCM_TAG_SIZE

/**
 * Moves every key in a key archive to `namespace`.
 *
 * Each SDK writes its keys under its own namespace, and the platforms' defaults differ.
 * Android archives may also leave the namespace out altogether. The archive only saves
 * keys whose namespace matches a key manager, and skips the rest, so without this an
 * archive exported by another platform's SDK would import no keys at all.
 *
 * An archive that isn't an unencrypted version 3 archive is returned unchanged, for
 * `DefaultSudoKeyArchive` to accept or reject.
 *
 * @param {ArrayBuffer} archiveData The key archive, as exported by any of the SDKs.
 * @param {string} namespace The namespace of this device's key manager.
 * @returns {ArrayBuffer} The key archive with every key in `namespace`.
 * @throws {KeyArchiveMixedNamespacesError} If the archive's keys are in more than one
 *  namespace. SDKs share some key names, so moving them all into one namespace could
 *  overwrite one key with another.
 */
export const toKeyNamespace = (
  archiveData: ArrayBuffer,
  namespace: string,
): ArrayBuffer => {
  let archive: { Type?: unknown; Keys?: unknown }
  try {
    archive = JSON.parse(strFromU8(gunzipSync(new Uint8Array(archiveData))))
  } catch {
    return archiveData
  }
  if (archive?.Type !== 'Insecure' || !Array.isArray(archive.Keys)) {
    return archiveData
  }
  const keys = archive.Keys as unknown[]
  const namespaces = new Set(
    keys
      .filter((key) => typeof key === 'object' && key !== null)
      .map((key) => (key as { NameSpace?: unknown }).NameSpace)
      // Keys with no namespace, as Android writes them, belong to whichever
      // namespace the archive's other keys are in.
      .filter(
        (keyNamespace) => keyNamespace !== undefined && keyNamespace !== '',
      ),
  )
  if (namespaces.size > 1) {
    throw new KeyArchiveMixedNamespacesError(
      `The key archive holds keys from more than one namespace: ${[...namespaces].join(', ')}`,
    )
  }
  if (
    keys.every(
      (key) =>
        typeof key !== 'object' ||
        key === null ||
        (key as { NameSpace?: unknown }).NameSpace === namespace,
    )
  ) {
    return archiveData
  }
  archive.Keys = keys.map((key) =>
    typeof key === 'object' && key !== null
      ? { ...key, NameSpace: namespace }
      : key,
  )
  return gzipSync(strToU8(JSON.stringify(archive))).slice().buffer
}

/**
 * The public half of a key pair held on this device.
 *
 * @interface DeviceKey
 * @property {string} id Unique identifier of the key pair.
 * @property {string} algorithm The algorithm the service must seal with.
 * @property {string} data The Base64 encoded public key.
 * @property {PublicKeyFormat} format The encoding of `data`.
 */
export interface DeviceKey {
  id: string
  algorithm: string
  data: string
  format: PublicKeyFormat
}

/**
 * The outcome of `createSingletonKeyPairIfAbsent`.
 *
 * @interface SingletonKeyPairResult
 * @property {boolean} created Whether the key pair had to be created.
 * @property {string} keyId Unique identifier of the singleton key pair.
 */
export interface SingletonKeyPairResult {
  created: boolean
  keyId: string
}

/**
 * The outcome of `getOrCreateSymmetricKey`.
 *
 * @interface SymmetricKeyResult
 * @property {boolean} created Whether the symmetric key had to be created.
 * @property {string} keyId Unique identifier of the user's current symmetric key.
 */
export interface SymmetricKeyResult {
  created: boolean
  keyId: string
}

export interface DeviceKeyWorker {
  /**
   * Generate a new key pair and keep it on the device.
   *
   * @returns {DeviceKey} The public half of the new key pair.
   */
  generateKeyPair(): Promise<DeviceKey>

  /**
   * Get the key pair shared by every phone number provisioned while the client enforces a
   * singleton key pair. Never creates it; see `createSingletonKeyPairIfAbsent`.
   *
   * @returns {DeviceKey | undefined} The public half of the singleton key pair, or
   *  `undefined` if no singleton is recorded or its private key isn't on this device.
   * @throws {FatalError} If the device holds the singleton's private key without its public
   *  key. `importKeys` restores the public key, so that means the key store is inconsistent.
   */
  getSingletonKeyPair(): Promise<DeviceKey | undefined>

  /**
   * Create the singleton key pair if this device doesn't have it.
   *
   * The key pair's ID is recorded in the key store, so `exportKeys` and `importKeys` carry it
   * and `removeAllKeys` clears it. If the recorded key pair's private key is missing, a new
   * singleton replaces it, and the replacement is logged as an error.
   *
   * @returns {SingletonKeyPairResult} Whether the key pair was created, and its ID.
   * @throws {FatalError} If the device holds the singleton's private key without its public
   *  key.
   */
  createSingletonKeyPairIfAbsent(): Promise<SingletonKeyPairResult>

  /**
   * Remove a key pair from the device. The singleton key pair is never removed, so the
   * call does nothing for it. Removing a key pair that doesn't exist succeeds.
   *
   * @param {string} keyId The unique identifier of the key pair.
   */
  removeKeyPair(keyId: string): Promise<void>

  /**
   * Whether this device holds the private key of a key pair.
   *
   * @param {string} keyId The unique identifier of the key pair.
   * @returns {boolean} True if the private key is held on this device.
   */
  privateKeyExists(keyId: string): Promise<boolean>

  /**
   * Unseal a value the service sealed with `SEALING_ALGORITHM`.
   *
   * @param {string} keyId The unique identifier of the key pair whose public key sealed the value.
   * @param {string} sealed The Base64 encoded sealed value.
   * @returns {string} The unsealed UTF-8 string.
   */
  unsealString(keyId: string, sealed: string): Promise<string>

  /**
   * Get the ID of the user's current symmetric key. Never creates it; see
   * `getOrCreateSymmetricKey`.
   *
   * @returns {string | undefined} The key's ID, or `undefined` if none is recorded or the
   *  recorded key isn't on this device.
   */
  getCurrentSymmetricKeyId(): Promise<string | undefined>

  /**
   * Get the user's symmetric key, creating it first if this device doesn't have it.
   *
   * The key's ID is recorded in the key store, so `exportKeys` and `importKeys` carry it
   * and `removeAllKeys` clears it. If the recorded key is missing, a new key replaces it,
   * and the replacement is logged as an error.
   *
   * @returns {SymmetricKeyResult} The key's ID, and whether it had to be created.
   */
  getOrCreateSymmetricKey(): Promise<SymmetricKeyResult>

  /**
   * Whether this device holds a symmetric key.
   *
   * @param {string} keyId The unique identifier of the symmetric key.
   * @returns {boolean} True if the symmetric key is held on this device.
   */
  symmetricKeyExists(keyId: string): Promise<boolean>

  /**
   * Seal a string with a symmetric key, using a new random IV.
   *
   * @param {string} keyId The unique identifier of the symmetric key.
   * @param {string} plainText The string to seal.
   * @param {EncryptionAlgorithm} algorithm The symmetric algorithm to seal with.
   * @returns {string} The Base64 encoded sealed value: the IV followed by the ciphertext.
   * @throws {InvalidArgumentError} If `algorithm` is not a supported symmetric algorithm.
   */
  sealStringWithSymmetricKeyId(
    keyId: string,
    plainText: string,
    algorithm: EncryptionAlgorithm,
  ): Promise<string>

  /**
   * Unseal a value sealed by `sealStringWithSymmetricKeyId`.
   *
   * @param {string} keyId The unique identifier of the symmetric key that sealed the value.
   * @param {string} sealed The Base64 encoded sealed value.
   * @param {EncryptionAlgorithm} algorithm The symmetric algorithm the value was sealed with.
   * @returns {string} The unsealed UTF-8 string.
   * @throws {InvalidArgumentError} If `algorithm` is not a supported symmetric algorithm.
   * @throws {DecodeError} If the value is too short to hold an IV and a ciphertext.
   */
  unsealStringWithSymmetricKeyId(
    keyId: string,
    sealed: string,
    algorithm: EncryptionAlgorithm,
  ): Promise<string>

  /**
   * Export the private keys held on this device as an archive, including the user's
   * symmetric key and the record of its ID.
   *
   * @returns {ArrayBuffer} The key archive.
   */
  exportKeys(): Promise<ArrayBuffer>

  /**
   * Replace the keys held on this device with those in an archive, including the user's
   * symmetric key and the record of its ID.
   *
   * @param {ArrayBuffer} archiveData The key archive, as returned by `exportKeys`.
   */
  importKeys(archiveData: ArrayBuffer): Promise<void>

  /**
   * Remove every key held on this device, including the user's symmetric key and the
   * record of its ID.
   */
  removeAllKeys(): Promise<void>
}

export class DefaultDeviceKeyWorker implements DeviceKeyWorker {
  private readonly log: Logger
  /**
   * Guards every read-modify-write of the singleton key pair's record, so concurrent calls
   * can't each create a singleton or remove one another is recording.
   */
  private readonly singletonLock = new Mutex()
  /**
   * Guards every read-modify-write of the symmetric key's record, so concurrent calls
   * can't each create a symmetric key.
   */
  private readonly symmetricKeyLock = new Mutex()

  constructor(private readonly keyManager: SudoKeyManager) {
    this.log = new DefaultLogger(this.constructor.name)
  }

  async generateKeyPair(): Promise<DeviceKey> {
    const keyPairId = v4()
    await this.keyManager.generateKeyPair(keyPairId)
    const publicKey = await this.keyManager.getPublicKey(keyPairId)
    if (!publicKey) {
      this.log.error('generated key pair has no public key', { keyPairId })
      throw new FatalError('Could not generate public key pair')
    }
    return this.toDeviceKey(keyPairId, publicKey)
  }

  async getSingletonKeyPair(): Promise<DeviceKey | undefined> {
    return await this.singletonLock.runExclusive(() =>
      this.existingSingletonKeyPair(),
    )
  }

  async createSingletonKeyPairIfAbsent(): Promise<SingletonKeyPairResult> {
    return await this.singletonLock.runExclusive(async () => {
      const existing = await this.existingSingletonKeyPair()
      if (existing) {
        return { created: false, keyId: existing.id }
      }
      // No singleton yet, or its private key is missing: start a new one. Generate before
      // recording the ID, so a failed generation never leaves the record naming a key that
      // doesn't exist.
      const missingKeyId = await this.getSingletonKeyPairId()
      const key = await this.generateKeyPair()
      try {
        await this.recordSingletonKeyPairId(key.id)
      } catch (err) {
        await this.keyManager.deleteKeyPair(key.id).catch(() => undefined)
        throw err
      }
      if (missingKeyId) {
        // Numbers sealed to the missing key can't be read here until a key archive
        // containing it is imported.
        this.log.error(
          'singleton key pair has no private key on this device, replaced it',
          { missingKeyId, replacementKeyId: key.id },
        )
      } else {
        this.log.info('created the singleton key pair', { keyId: key.id })
      }
      return { created: true, keyId: key.id }
    })
  }

  async removeKeyPair(keyId: string): Promise<void> {
    await this.singletonLock.runExclusive(async () => {
      if (keyId === (await this.getSingletonKeyPairId())) {
        this.log.info('not removing the singleton key pair', { keyId })
        return
      }
      await this.keyManager.deleteKeyPair(keyId)
    })
  }

  async privateKeyExists(keyId: string): Promise<boolean> {
    return await this.keyManager.doesPrivateKeyExist(keyId)
  }

  async unsealString(keyId: string, sealed: string): Promise<string> {
    const sealedBytes = new Uint8Array(Base64.decode(sealed))
    if (sealedBytes.byteLength < MINIMUM_SEALED_SIZE) {
      throw new DecodeError(
        `Sealed value is ${sealedBytes.byteLength} bytes, which cannot hold an encrypted key, a nonce and a tag`,
      )
    }
    const encryptedCipherKey = sealedBytes.slice(0, RSA_BLOCK_SIZE)
    const iv = sealedBytes.slice(
      RSA_BLOCK_SIZE,
      RSA_BLOCK_SIZE + AES_GCM_IV_SIZE,
    )
    const encryptedData = sealedBytes.slice(RSA_BLOCK_SIZE + AES_GCM_IV_SIZE)

    const cipherKey = await this.keyManager.decryptWithPrivateKey(
      keyId,
      encryptedCipherKey.buffer,
      { algorithm: EncryptionAlgorithm.RsaOaepSha1 },
    )
    if (!cipherKey) {
      throw new DecodeError('Could not extract AES key from sealed value')
    }
    let unsealed: ArrayBuffer
    try {
      // The ciphertext carries the authentication tag at its end, as Web Crypto expects.
      unsealed = await this.keyManager.decryptWithSymmetricKey(
        cipherKey,
        encryptedData.buffer,
        { iv: iv.buffer, algorithm: EncryptionAlgorithm.AesGcmNoPadding },
      )
    } finally {
      // Zero out our copy of the cipher key.
      new Uint8Array(cipherKey).fill(0)
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(unsealed)
  }

  async getCurrentSymmetricKeyId(): Promise<string | undefined> {
    const keyId = await this.getSymmetricKeyIdRecord()
    if (!keyId || !(await this.keyManager.doesSymmetricKeyExist(keyId))) {
      return undefined
    }
    return keyId
  }

  async getOrCreateSymmetricKey(): Promise<SymmetricKeyResult> {
    return await this.symmetricKeyLock.runExclusive(async () => {
      const existingKeyId = await this.getCurrentSymmetricKeyId()
      if (existingKeyId) {
        return { created: false, keyId: existingKeyId }
      }
      // No symmetric key yet, or the recorded key is missing: start a new one. Generate
      // before recording the ID, so a failed generation never leaves the record naming a
      // key that doesn't exist.
      const missingKeyId = await this.getSymmetricKeyIdRecord()
      const keyId = v4()
      await this.keyManager.generateSymmetricKey(keyId)
      try {
        await this.keyManager.deletePassword(SYMMETRIC_KEY_ID)
        await this.keyManager.addPassword(
          BufferUtil.fromString(keyId),
          SYMMETRIC_KEY_ID,
        )
      } catch (err) {
        await this.keyManager.deleteSymmetricKey(keyId).catch(() => undefined)
        throw err
      }
      if (missingKeyId) {
        // Values sealed with the missing key can't be read here until a key archive
        // containing it is imported.
        this.log.error('symmetric key has no key on this device, replaced it', {
          missingKeyId,
          replacementKeyId: keyId,
        })
      } else {
        this.log.info('created the symmetric key', { keyId })
      }
      return { created: true, keyId }
    })
  }

  async symmetricKeyExists(keyId: string): Promise<boolean> {
    return await this.keyManager.doesSymmetricKeyExist(keyId)
  }

  async sealStringWithSymmetricKeyId(
    keyId: string,
    plainText: string,
    algorithm: EncryptionAlgorithm,
  ): Promise<string> {
    // Always pass the algorithm and a random IV. WebSudoCryptoProvider otherwise defaults to
    // AES-CBC with a 16-byte zero IV, which seals equal values to equal output, and a
    // caller-supplied crypto provider may default to something else.
    const iv = await this.keyManager.generateRandomData(
      this.symmetricIvSize(algorithm),
    )
    const ciphertext = await this.keyManager.encryptWithSymmetricKeyName(
      keyId,
      BufferUtil.fromString(plainText),
      { algorithm, iv },
    )
    return Base64.encode(BufferUtil.concat(iv, ciphertext))
  }

  async unsealStringWithSymmetricKeyId(
    keyId: string,
    sealed: string,
    algorithm: EncryptionAlgorithm,
  ): Promise<string> {
    const ivSize = this.symmetricIvSize(algorithm)
    const minimumSize =
      ivSize + (SYMMETRIC_MINIMUM_CIPHERTEXT_SIZES[algorithm] ?? 0)
    const sealedBytes = new Uint8Array(Base64.decode(sealed))
    if (sealedBytes.byteLength < minimumSize) {
      throw new DecodeError(
        `Sealed value is ${sealedBytes.byteLength} bytes, which cannot hold an IV and a ciphertext`,
      )
    }
    const iv = sealedBytes.slice(0, ivSize)
    const encryptedData = sealedBytes.slice(ivSize)
    const unsealed = await this.keyManager.decryptWithSymmetricKeyName(
      keyId,
      encryptedData.buffer,
      { algorithm, iv: iv.buffer },
    )
    return new TextDecoder('utf-8', { fatal: true }).decode(unsealed)
  }

  async exportKeys(): Promise<ArrayBuffer> {
    // Only private keys are needed to unseal, so public keys are left out.
    const keyArchive = new DefaultSudoKeyArchive(this.keyManager, {
      excludedKeyTypes: new Set([KeyArchiveKeyType.PublicKey]),
    })
    await keyArchive.loadKeys()
    return await keyArchive.archive(undefined)
  }

  async importKeys(archiveData: ArrayBuffer): Promise<void> {
    if (archiveData.byteLength === 0) {
      throw new InvalidArgumentError('The key archive is empty')
    }
    const unarchiver = new DefaultSudoKeyArchive(this.keyManager, {
      archiveData: toKeyNamespace(archiveData, this.keyManager.namespace),
    })
    // Read the archive before removing anything, so an unreadable archive leaves the
    // existing keys in place.
    await unarchiver.unarchive(undefined)

    // Import replaces the singleton key pair's and the symmetric key's records along with
    // every key. The singleton lock is taken first; nothing takes them in the other order.
    await this.singletonLock.runExclusive(
      async () =>
        await this.symmetricKeyLock.runExclusive(async () => {
          // Snapshot every existing key, so that a failure while saving the imported keys
          // can be rolled back rather than leaving the device without its keys.
          const snapshot = await this.snapshotKeys()

          await this.keyManager.removeAllKeys()
          try {
            await unarchiver.saveKeys()
            // The archive only saves keys whose namespace has a key manager, and skips the
            // rest without an error, so check something was actually saved. Otherwise the
            // device would be left with no keys and the import would appear to succeed.
            if ((await this.keyManager.exportKeys()).length === 0) {
              throw new KeyArchiveContainsNoKeysError(
                'The key archive contains no keys that could be imported',
              )
            }
            await this.restoreSingletonPublicKey()
          } catch (err) {
            this.log.error(
              'failed to save imported keys, restoring previous keys',
              {
                err,
              },
            )
            await this.restoreKeys(snapshot)
            throw err
          }
        }),
    )
  }

  async removeAllKeys(): Promise<void> {
    await this.keyManager.removeAllKeys()
  }

  private symmetricIvSize(algorithm: EncryptionAlgorithm): number {
    const ivSize = SYMMETRIC_IV_SIZES[algorithm]
    if (ivSize === undefined) {
      throw new InvalidArgumentError(
        `${algorithm} is not a supported symmetric sealing algorithm`,
      )
    }
    return ivSize
  }

  private toDeviceKey(keyId: string, publicKey: PublicKey): DeviceKey {
    return {
      id: keyId,
      algorithm: SEALING_ALGORITHM,
      data: Base64.encode(publicKey.keyData),
      format: publicKey.keyFormat,
    }
  }

  private async getSingletonKeyPairId(): Promise<string | undefined> {
    const stored = await this.keyManager.getPassword(SINGLETON_PUBLIC_KEY_ID)
    if (!stored || stored.byteLength === 0) {
      return undefined
    }
    return BufferUtil.toString(stored)
  }

  private async getSymmetricKeyIdRecord(): Promise<string | undefined> {
    const stored = await this.keyManager.getPassword(SYMMETRIC_KEY_ID)
    if (!stored || stored.byteLength === 0) {
      return undefined
    }
    return BufferUtil.toString(stored)
  }

  private async recordSingletonKeyPairId(keyId: string): Promise<void> {
    await this.keyManager.deletePassword(SINGLETON_PUBLIC_KEY_ID)
    await this.keyManager.addPassword(
      BufferUtil.fromString(keyId),
      SINGLETON_PUBLIC_KEY_ID,
    )
  }

  /**
   * The singleton key pair, or `undefined` if none is recorded or its private key isn't on
   * this device. Call while holding the singleton lock.
   */
  private async existingSingletonKeyPair(): Promise<DeviceKey | undefined> {
    const keyId = await this.getSingletonKeyPairId()
    if (!keyId) {
      return undefined
    }
    const publicKey = await this.keyManager.getPublicKey(keyId)
    if (publicKey) {
      return this.toDeviceKey(keyId, publicKey)
    }
    // Import restores the public key, so a private key without one means the key store is
    // inconsistent. Treating it as missing would replace the key and split numbers across
    // two "singleton" keys, so fail instead.
    if (await this.keyManager.doesPrivateKeyExist(keyId)) {
      throw new FatalError(
        `Singleton key pair ${keyId} has a private key but no public key`,
      )
    }
    return undefined
  }

  /**
   * Stores the singleton key pair's public key again after an import. `exportKeys` leaves
   * public keys out of the archive, so an import restores only the private key. Provisioning
   * registers the public key, so it is derived from the private key here, once.
   */
  private async restoreSingletonPublicKey(): Promise<void> {
    const keyId = await this.getSingletonKeyPairId()
    if (!keyId || (await this.keyManager.getPublicKey(keyId))) {
      return
    }
    const privateKey =
      await this.keyManager.exportPrivateKeyAsRSAPrivateKey(keyId)
    if (!privateKey) {
      return
    }
    await this.keyManager.importPublicKeyFromRSAPublicKey(
      keyId,
      rsaPublicKeyFromRSAPrivateKey(privateKey),
    )
    this.log.info(
      'restored the public key of the singleton key pair from its private key',
      { keyId },
    )
  }

  /**
   * Archives every key held on the device, of every type, in memory.
   */
  private async snapshotKeys(): Promise<ArrayBuffer> {
    const snapshot = new DefaultSudoKeyArchive(this.keyManager)
    await snapshot.loadKeys()
    return await snapshot.archive(undefined)
  }

  /**
   * Replaces whatever keys are on the device with those in a snapshot. A failure is
   * logged rather than thrown, so the caller can report the error that caused the
   * restore.
   */
  private async restoreKeys(snapshot: ArrayBuffer): Promise<void> {
    try {
      await this.keyManager.removeAllKeys()
      const restorer = new DefaultSudoKeyArchive(this.keyManager, {
        archiveData: snapshot,
      })
      await restorer.unarchive(undefined)
      await restorer.saveKeys()
    } catch (err) {
      this.log.error('failed to restore previous keys after a failed import', {
        err,
      })
    }
  }
}
