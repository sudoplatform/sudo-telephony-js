/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { OwnerEntity } from '../common/ownerEntity'
import { SealedAttributeEntity } from '../common/sealedAttributeEntity'

/**
 * Core entity representation of the fields of a blocked phone number that are never sealed.
 *
 * @interface PartialBlockedPhoneNumberEntity
 * @property {string} id Unique identifier of the block.
 * @property {string} owner Unique identifier of the user who blocked the number.
 * @property {OwnerEntity[]} owners Owners of the phone number a block of one phone number
 *  applies to. Empty for a block of every phone number of the user.
 * @property {string} phoneNumberId Unique identifier of the phone number the block applies
 *  to. Undefined when it applies to every phone number of the user.
 * @property {number} version Version of this entity. Increments on update.
 * @property {Date} createdAt Date for when the block was created.
 * @property {Date} updatedAt Date for when the block was last updated.
 */
export interface PartialBlockedPhoneNumberEntity {
  id: string
  owner: string
  owners: OwnerEntity[]
  phoneNumberId?: string
  version: number
  createdAt: Date
  updatedAt: Date
}

/**
 * Core entity representation of a blocked phone number as returned by the service, with the
 * blocked number still sealed.
 *
 * @interface SealedBlockedPhoneNumberEntity
 * @property {SealedAttributeEntity} sealedValue The blocked number, as sealed by the client
 *  when it blocked it.
 */
export interface SealedBlockedPhoneNumberEntity extends PartialBlockedPhoneNumberEntity {
  sealedValue: SealedAttributeEntity
}

/**
 * Core entity representation of a blocked phone number business rule, with the blocked number
 * made readable.
 *
 * @interface BlockedPhoneNumberEntity
 * @property {string} phoneNumber The blocked number.
 */
export interface BlockedPhoneNumberEntity extends PartialBlockedPhoneNumberEntity {
  phoneNumber: string
}

/**
 * Core entity representation of the outcome of a block or unblock request.
 *
 * @interface BlockedPhoneNumberBatchResultEntity
 * @property {string[]} succeededIds Unique identifiers of the blocks the operation applied to.
 * @property {string[]} failedIds Unique identifiers of the blocks the operation did not apply to.
 */
export interface BlockedPhoneNumberBatchResultEntity {
  succeededIds: string[]
  failedIds: string[]
}
