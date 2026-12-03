/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { DecodeError, EncryptionAlgorithm } from '@sudoplatform/sudo-common'
import { anything, instance, mock, reset, verify, when } from 'ts-mockito'
import { DefaultBlockedPhoneNumberSealer } from '../../../../../src/private/data/blocked-phone-number/defaultBlockedPhoneNumberSealer'
import {
  DEFAULT_SYMMETRIC_SEALING_ALGORITHM,
  DeviceKeyWorker,
} from '../../../../../src/private/data/common/deviceKeyWorker'
import { SealedBlockedPhoneNumberEntity } from '../../../../../src/private/domain/entities/blocked-phone-number/blockedPhoneNumberEntity'
import {
  KeyNotFoundError,
  UnsealingFailedError,
} from '../../../../../src/public'
import { EntityDataFactory } from '../../../../data-factory/entity'

describe('DefaultBlockedPhoneNumberSealer Test Suite', () => {
  const mockDeviceKeyWorker = mock<DeviceKeyWorker>()
  let instanceUnderTest: DefaultBlockedPhoneNumberSealer

  const keyId = EntityDataFactory.sealedAttribute.keyId

  beforeEach(() => {
    reset(mockDeviceKeyWorker)
    instanceUnderTest = new DefaultBlockedPhoneNumberSealer(
      instance(mockDeviceKeyWorker),
    )
    when(mockDeviceKeyWorker.getOrCreateSymmetricKey()).thenResolve({
      created: false,
      keyId,
    })
    when(
      mockDeviceKeyWorker.sealStringWithSymmetricKeyId(
        anything(),
        anything(),
        anything(),
      ),
    ).thenCall(
      async (_keyId: string, plainText: string, algorithm: string) =>
        `sealed:${algorithm}:${plainText}`,
    )
    when(mockDeviceKeyWorker.symmetricKeyExists(keyId)).thenResolve(true)
    when(
      mockDeviceKeyWorker.unsealStringWithSymmetricKeyId(
        keyId,
        'sealedPhoneNumber',
        anything(),
      ),
    ).thenResolve('+14155550199')
  })

  describe('seal', () => {
    it('seals every number with one symmetric key, in input order', async () => {
      const result = await instanceUnderTest.seal([
        '+14155550198',
        '+14155550199',
      ])

      expect(result).toStrictEqual([
        {
          algorithm: DEFAULT_SYMMETRIC_SEALING_ALGORITHM,
          keyId,
          plainTextType: 'string',
          base64EncodedSealedData: `sealed:${DEFAULT_SYMMETRIC_SEALING_ALGORITHM}:+14155550198`,
        },
        {
          algorithm: DEFAULT_SYMMETRIC_SEALING_ALGORITHM,
          keyId,
          plainTextType: 'string',
          base64EncodedSealedData: `sealed:${DEFAULT_SYMMETRIC_SEALING_ALGORITHM}:+14155550199`,
        },
      ])
      verify(mockDeviceKeyWorker.getOrCreateSymmetricKey()).once()
      verify(
        mockDeviceKeyWorker.sealStringWithSymmetricKeyId(
          keyId,
          anything(),
          anything(),
        ),
      ).twice()
    })

    it('seals with AES-GCM by default', () => {
      expect(DEFAULT_SYMMETRIC_SEALING_ALGORITHM).toBe(
        EncryptionAlgorithm.AesGcmNoPadding,
      )
    })

    it('seals with and records the configured algorithm', async () => {
      instanceUnderTest = new DefaultBlockedPhoneNumberSealer(
        instance(mockDeviceKeyWorker),
        EncryptionAlgorithm.AesCbcPkcs7Padding,
      )

      const result = await instanceUnderTest.seal(['+14155550198'])

      expect(result).toStrictEqual([
        {
          algorithm: EncryptionAlgorithm.AesCbcPkcs7Padding,
          keyId,
          plainTextType: 'string',
          base64EncodedSealedData: `sealed:${EncryptionAlgorithm.AesCbcPkcs7Padding}:+14155550198`,
        },
      ])
      verify(
        mockDeviceKeyWorker.sealStringWithSymmetricKeyId(
          keyId,
          '+14155550198',
          EncryptionAlgorithm.AesCbcPkcs7Padding,
        ),
      ).once()
    })

    it('returns nothing for no numbers without touching the keys', async () => {
      await expect(instanceUnderTest.seal([])).resolves.toStrictEqual([])

      verify(mockDeviceKeyWorker.getOrCreateSymmetricKey()).never()
      verify(
        mockDeviceKeyWorker.sealStringWithSymmetricKeyId(
          anything(),
          anything(),
          anything(),
        ),
      ).never()
    })
  })

  describe('unseal', () => {
    it('returns nothing for an empty page', async () => {
      await expect(instanceUnderTest.unseal([])).resolves.toStrictEqual({
        unsealed: [],
        failed: [],
      })
    })

    it('unseals with the key named in the sealed value', async () => {
      await expect(
        instanceUnderTest.unseal([EntityDataFactory.sealedBlockedPhoneNumber]),
      ).resolves.toStrictEqual({
        unsealed: [EntityDataFactory.blockedPhoneNumber],
        failed: [],
      })
      verify(
        mockDeviceKeyWorker.unsealStringWithSymmetricKeyId(
          keyId,
          'sealedPhoneNumber',
          anything(),
        ),
      ).once()
    })

    it('unseals each item with the algorithm recorded on it, whatever is configured', async () => {
      instanceUnderTest = new DefaultBlockedPhoneNumberSealer(
        instance(mockDeviceKeyWorker),
        EncryptionAlgorithm.AesGcmNoPadding,
      )
      const sealedWithCbc: SealedBlockedPhoneNumberEntity = {
        ...EntityDataFactory.sealedBlockedPhoneNumber,
        sealedValue: {
          ...EntityDataFactory.sealedAttribute,
          algorithm: EncryptionAlgorithm.AesCbcPkcs7Padding,
        },
      }

      await expect(
        instanceUnderTest.unseal([
          sealedWithCbc,
          EntityDataFactory.sealedBlockedPhoneNumberForPhoneNumber,
        ]),
      ).resolves.toStrictEqual({
        unsealed: [
          EntityDataFactory.blockedPhoneNumber,
          EntityDataFactory.blockedPhoneNumberForPhoneNumber,
        ],
        failed: [],
      })
      verify(
        mockDeviceKeyWorker.unsealStringWithSymmetricKeyId(
          keyId,
          'sealedPhoneNumber',
          EncryptionAlgorithm.AesCbcPkcs7Padding,
        ),
      ).once()
      verify(
        mockDeviceKeyWorker.unsealStringWithSymmetricKeyId(
          keyId,
          'sealedPhoneNumber',
          EncryptionAlgorithm.AesGcmNoPadding,
        ),
      ).once()
    })

    it('fails an item sealed with an unsupported algorithm', async () => {
      const result = await instanceUnderTest.unseal([
        {
          ...EntityDataFactory.sealedBlockedPhoneNumber,
          sealedValue: {
            ...EntityDataFactory.sealedAttribute,
            algorithm: 'RSAEncryptionOAEPAESGCM',
          },
        },
      ])

      expect(result.unsealed).toStrictEqual([])
      expect(result.failed).toHaveLength(1)
      expect(result.failed[0].item).toStrictEqual(
        EntityDataFactory.partialBlockedPhoneNumber,
      )
      expect(result.failed[0].cause).toBeInstanceOf(UnsealingFailedError)
      expect(
        (result.failed[0].cause as UnsealingFailedError).cause,
      ).toBeInstanceOf(DecodeError)
      verify(
        mockDeviceKeyWorker.unsealStringWithSymmetricKeyId(
          anything(),
          anything(),
          anything(),
        ),
      ).never()
    })

    it('fails an item whose key is not held on the device', async () => {
      when(mockDeviceKeyWorker.symmetricKeyExists(keyId)).thenResolve(false)

      const result = await instanceUnderTest.unseal([
        EntityDataFactory.sealedBlockedPhoneNumber,
      ])

      expect(result.unsealed).toStrictEqual([])
      expect(result.failed).toHaveLength(1)
      expect(result.failed[0].item).toStrictEqual(
        EntityDataFactory.partialBlockedPhoneNumber,
      )
      expect(result.failed[0].cause).toBeInstanceOf(UnsealingFailedError)
      expect(
        (result.failed[0].cause as UnsealingFailedError).cause,
      ).toBeInstanceOf(KeyNotFoundError)
      verify(
        mockDeviceKeyWorker.unsealStringWithSymmetricKeyId(
          anything(),
          anything(),
          anything(),
        ),
      ).never()
    })

    it('fails an item that cannot be decrypted', async () => {
      const decryptError = new Error('bad tag')
      when(
        mockDeviceKeyWorker.unsealStringWithSymmetricKeyId(
          keyId,
          'sealedPhoneNumber',
          anything(),
        ),
      ).thenReject(decryptError)

      const result = await instanceUnderTest.unseal([
        EntityDataFactory.sealedBlockedPhoneNumber,
      ])

      expect(result.unsealed).toStrictEqual([])
      expect(result.failed).toHaveLength(1)
      expect(result.failed[0].cause).toBeInstanceOf(UnsealingFailedError)
      expect((result.failed[0].cause as UnsealingFailedError).cause).toBe(
        decryptError,
      )
    })

    it('keeps the order of a page with unsealed and failed items', async () => {
      const broken: SealedBlockedPhoneNumberEntity = {
        ...EntityDataFactory.sealedBlockedPhoneNumber,
        id: 'broken',
        sealedValue: {
          ...EntityDataFactory.sealedAttribute,
          base64EncodedSealedData: 'corrupt',
        },
      }
      when(
        mockDeviceKeyWorker.unsealStringWithSymmetricKeyId(
          keyId,
          'corrupt',
          anything(),
        ),
      ).thenReject(new Error('bad tag'))

      const result = await instanceUnderTest.unseal([
        EntityDataFactory.sealedBlockedPhoneNumber,
        broken,
        EntityDataFactory.sealedBlockedPhoneNumberForPhoneNumber,
      ])

      expect(result.unsealed).toStrictEqual([
        EntityDataFactory.blockedPhoneNumber,
        EntityDataFactory.blockedPhoneNumberForPhoneNumber,
      ])
      expect(result.failed.map((failed) => failed.item)).toStrictEqual([
        { ...EntityDataFactory.partialBlockedPhoneNumber, id: 'broken' },
      ])
    })
  })
})
