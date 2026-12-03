/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { ListOperationResult, Owner } from '@sudoplatform/sudo-common'

/**
 * The Sudo Platform SDK representation of a blocked phone number whose blocked number could not be unsealed.
 *
 * It carries every field of {@link BlockedPhoneNumber} except the sealed `phoneNumber`, so the block can still
 * be shown and unblocked by its `id`.
 *
 * @interface PartialBlockedPhoneNumber
 * @property {string} id Unique identifier of the block. The same number blocked in the same scope always has the
 *  same ID.
 * @property {string} owner Identifier of the user who blocked the number.
 * @property {Owner[]} owners Owners of the phone number for a block of one phone number. Empty for a block of
 *  every phone number of the user.
 * @property {string} sudoId Identifier of the Sudo that owns the phone number the block applies to. Undefined
 *  for a block of every phone number of the user, or when the phone number belongs only to the user.
 * @property {string} phoneNumberId Identifier of the phone number the block applies to. Undefined when the block
 *  covers every phone number of the user, including numbers provisioned later.
 * @property {number} version Version of this entity, increments on update.
 * @property {Date} createdAt Date when the block was created.
 * @property {Date} updatedAt Date when the block was last updated.
 */
export interface PartialBlockedPhoneNumber {
  id: string
  owner: string
  owners: Owner[]
  sudoId?: string
  phoneNumberId?: string
  version: number
  createdAt: Date
  updatedAt: Date
}

/**
 * The Sudo Platform SDK representation of the fields of a blocked phone number that are sealed with the user's
 * symmetric key and unsealed by the SDK.
 *
 * @interface SealedBlockedPhoneNumberProps
 * @property {string} phoneNumber The blocked number, as it was given to `blockPhoneNumbers`.
 */
export interface SealedBlockedPhoneNumberProps {
  phoneNumber: string
}

/**
 * The Sudo Platform SDK representation of a number the user has blocked.
 *
 * A block covers all inbound communication from the number to the phone numbers the block covers. Sending is
 * not affected.
 *
 * Carries every property of {@link PartialBlockedPhoneNumber} and {@link SealedBlockedPhoneNumberProps}.
 *
 * @interface BlockedPhoneNumber
 */
export interface BlockedPhoneNumber
  extends PartialBlockedPhoneNumber,
    SealedBlockedPhoneNumberProps {}

/**
 * The result object for the list blocked phone numbers API.
 *
 * - On success, contains the list of requested blocked phone numbers.
 * - On partial success, contains the list of blocked phone numbers that were fetched and unsealed successfully
 *   as well as the list of blocked phone numbers that could not be unsealed, each with an
 *   {@link UnsealingFailedError} indicating why unsealing failed. A blocked phone number fails to unseal when
 *   the symmetric key that sealed it is not held on this device.
 */
export type ListBlockedPhoneNumbersResult = ListOperationResult<
  BlockedPhoneNumber,
  SealedBlockedPhoneNumberProps
>
