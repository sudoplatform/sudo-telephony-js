/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The Sudo Platform SDK representation of the outcome of blocking or unblocking a batch of phone numbers.
 *
 * A batch can partially succeed, so a block the service could not act on is reported in `failedIds` rather than
 * failing the whole call.
 *
 * @interface BlockedPhoneNumberBatchResult
 * @property {string[]} succeededIds List of identifiers of the blocks the operation applied to. When blocking,
 *  one identifier per distinct number in each request. Numbers that repeat, or that normalize to the same number,
 *  share one identifier, and a number repeated in a later request can appear again.
 * @property {string[]} failedIds List of identifiers of the blocks the operation did not apply to. When
 *  unblocking, a block of another user.
 */
export interface BlockedPhoneNumberBatchResult {
  succeededIds: string[]
  failedIds: string[]
}
