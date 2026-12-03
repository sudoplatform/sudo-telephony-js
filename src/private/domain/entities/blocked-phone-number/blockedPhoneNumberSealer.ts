/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { SealedAttributeEntity } from '../common/sealedAttributeEntity'
import {
  BlockedPhoneNumberEntity,
  PartialBlockedPhoneNumberEntity,
  SealedBlockedPhoneNumberEntity,
} from './blockedPhoneNumberEntity'

/**
 * A blocked phone number that could not be unsealed, with the error that explains why.
 *
 * @interface FailedBlockedPhoneNumber
 * @property {PartialBlockedPhoneNumberEntity} item The fields of the block that are never sealed.
 * @property {Error} cause Why the blocked number could not be unsealed.
 */
export interface FailedBlockedPhoneNumber {
  item: PartialBlockedPhoneNumberEntity
  cause: Error
}

/**
 * Output for `BlockedPhoneNumberSealer.unseal` method.
 *
 * @interface UnsealedBlockedPhoneNumbers
 * @property {BlockedPhoneNumberEntity[]} unsealed The blocked phone numbers that were unsealed.
 * @property {FailedBlockedPhoneNumber[]} failed The blocked phone numbers that could not be
 *  unsealed.
 */
export interface UnsealedBlockedPhoneNumbers {
  unsealed: BlockedPhoneNumberEntity[]
  failed: FailedBlockedPhoneNumber[]
}

/**
 * Core entity representation of a blocked phone number sealer used in business logic.
 * Used to seal numbers before they are blocked and to make listed blocked numbers readable.
 *
 * @interface BlockedPhoneNumberSealer
 */
export interface BlockedPhoneNumberSealer {
  /**
   * Seal numbers so they can be stored with their blocks and read back by `unseal`.
   *
   * @param {string[]} phoneNumbers The numbers to seal.
   * @returns {SealedAttributeEntity[]} The sealed numbers, in input order.
   */
  seal(phoneNumbers: string[]): Promise<SealedAttributeEntity[]>

  /**
   * Unseal blocked phone numbers.
   *
   * An item that cannot be unsealed is returned in `failed` rather than failing the whole
   * call.
   *
   * @param {SealedBlockedPhoneNumberEntity[]} sealed The sealed blocked phone numbers.
   * @returns {UnsealedBlockedPhoneNumbers} The unsealed blocked phone numbers and the ones
   *  that failed.
   */
  unseal(
    sealed: SealedBlockedPhoneNumberEntity[],
  ): Promise<UnsealedBlockedPhoneNumbers>
}
