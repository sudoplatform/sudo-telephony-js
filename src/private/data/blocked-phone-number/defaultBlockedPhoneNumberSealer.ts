/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DecodeError,
  DefaultLogger,
  EncryptionAlgorithm,
  Logger,
} from '@sudoplatform/sudo-common'
import { KeyNotFoundError, UnsealingFailedError } from '../../../public/errors'
import {
  BlockedPhoneNumberEntity,
  SealedBlockedPhoneNumberEntity,
} from '../../domain/entities/blocked-phone-number/blockedPhoneNumberEntity'
import {
  BlockedPhoneNumberSealer,
  FailedBlockedPhoneNumber,
  UnsealedBlockedPhoneNumbers,
} from '../../domain/entities/blocked-phone-number/blockedPhoneNumberSealer'
import { SealedAttributeEntity } from '../../domain/entities/common/sealedAttributeEntity'
import {
  DEFAULT_SYMMETRIC_SEALING_ALGORITHM,
  DeviceKeyWorker,
  isSymmetricSealingAlgorithm,
} from '../common/deviceKeyWorker'
import { BlockedPhoneNumberTransformer } from './transformer/blockedPhoneNumberTransformer'

/**
 * Seals and unseals blocked phone numbers with the user's symmetric key. Sealing creates
 * the key first if this device doesn't have one.
 *
 * Each sealed value names the key that sealed it, so unsealing looks the key up by that ID
 * rather than through a phone number. New values are sealed with the configured algorithm;
 * each value is unsealed with the algorithm recorded on it, so values sealed with another
 * supported algorithm, on another device or before the setting changed, still unseal.
 */
export class DefaultBlockedPhoneNumberSealer implements BlockedPhoneNumberSealer {
  private readonly log: Logger
  private readonly blockedPhoneNumberTransformer: BlockedPhoneNumberTransformer

  constructor(
    private readonly deviceKeyWorker: DeviceKeyWorker,
    private readonly sealingAlgorithm: EncryptionAlgorithm = DEFAULT_SYMMETRIC_SEALING_ALGORITHM,
  ) {
    this.log = new DefaultLogger(this.constructor.name)
    this.blockedPhoneNumberTransformer = new BlockedPhoneNumberTransformer()
  }

  async seal(phoneNumbers: string[]): Promise<SealedAttributeEntity[]> {
    if (phoneNumbers.length === 0) {
      return []
    }
    // Resolved once so that every number of the call is sealed with the same key.
    const { keyId } = await this.deviceKeyWorker.getOrCreateSymmetricKey()
    const sealed: SealedAttributeEntity[] = []
    for (const phoneNumber of phoneNumbers) {
      sealed.push({
        algorithm: this.sealingAlgorithm,
        keyId,
        plainTextType: 'string',
        base64EncodedSealedData:
          await this.deviceKeyWorker.sealStringWithSymmetricKeyId(
            keyId,
            phoneNumber,
            this.sealingAlgorithm,
          ),
      })
    }
    return sealed
  }

  async unseal(
    sealed: SealedBlockedPhoneNumberEntity[],
  ): Promise<UnsealedBlockedPhoneNumbers> {
    const unsealed: BlockedPhoneNumberEntity[] = []
    const failed: FailedBlockedPhoneNumber[] = []
    for (const blockedPhoneNumber of sealed) {
      try {
        unsealed.push(await this.unsealOne(blockedPhoneNumber))
      } catch (err) {
        this.log.error('failed to unseal blocked phone number', {
          id: blockedPhoneNumber.id,
          err,
        })
        failed.push({
          item: this.blockedPhoneNumberTransformer.fromSealedToPartialEntity(
            blockedPhoneNumber,
          ),
          cause: new UnsealingFailedError(
            `Could not unseal blocked phone number ${blockedPhoneNumber.id}`,
            err,
          ),
        })
      }
    }
    return { unsealed, failed }
  }

  private async unsealOne(
    sealed: SealedBlockedPhoneNumberEntity,
  ): Promise<BlockedPhoneNumberEntity> {
    const { algorithm, keyId, base64EncodedSealedData } = sealed.sealedValue
    if (!isSymmetricSealingAlgorithm(algorithm)) {
      throw new DecodeError(`Unsupported sealing algorithm ${algorithm}`)
    }
    if (!(await this.deviceKeyWorker.symmetricKeyExists(keyId))) {
      throw new KeyNotFoundError(
        'The key that sealed this blocked phone number is not held on this device',
      )
    }
    const phoneNumber =
      await this.deviceKeyWorker.unsealStringWithSymmetricKeyId(
        keyId,
        base64EncodedSealedData,
        algorithm,
      )
    return this.blockedPhoneNumberTransformer.fromSealedToEntity(
      sealed,
      phoneNumber,
    )
  }
}
