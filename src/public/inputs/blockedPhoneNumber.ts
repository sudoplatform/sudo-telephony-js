/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */
import { Pagination } from './common'

/**
 * Input for `SudoTelephonyClient.blockPhoneNumbers`.
 *
 * @interface BlockPhoneNumbersInput
 * @property {string[]} phoneNumbers The numbers to block, each in E.164 format or a short code. The service
 *  ignores spaces, dashes, dots and parentheses.
 * @property {string} phoneNumberId Identifier of one of the caller's phone numbers in
 *  {@link PhoneNumberState.Provisioning}, {@link PhoneNumberState.Active} or {@link PhoneNumberState.Suspended} to
 *  block the numbers for. Omit to block them for every phone number of the caller, including numbers provisioned
 *  later.
 */
export interface BlockPhoneNumbersInput {
  phoneNumbers: string[]
  phoneNumberId?: string
}

/**
 * Input for `SudoTelephonyClient.unblockPhoneNumbers`.
 *
 * @interface UnblockPhoneNumbersInput
 * @property {string[]} ids Identifiers of the blocks to remove, as {@link BlockedPhoneNumber.id} returned by
 *  `SudoTelephonyClient.listBlockedPhoneNumbers`.
 */
export interface UnblockPhoneNumbersInput {
  ids: string[]
}

/**
 * Input for `SudoTelephonyClient.listBlockedPhoneNumbers`.
 *
 * @interface ListBlockedPhoneNumbersInput
 * @property {string} phoneNumberId Identifier of the phone number whose blocks to list. Omit to list every block
 *  of the caller.
 */
export interface ListBlockedPhoneNumbersInput extends Pagination {
  phoneNumberId?: string
}
