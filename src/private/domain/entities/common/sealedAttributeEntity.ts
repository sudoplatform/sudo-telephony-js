/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Core entity representation of a value sealed by the client.
 *
 * @interface SealedAttributeEntity
 * @property {string} algorithm The algorithm and payload format used to seal the value.
 * @property {string} keyId Unique identifier of the key that sealed the value.
 * @property {string} plainTextType Data type of the plaintext, for example `string`.
 * @property {string} base64EncodedSealedData The sealed value, Base64 encoded.
 */
export interface SealedAttributeEntity {
  algorithm: string
  keyId: string
  plainTextType: string
  base64EncodedSealedData: string
}
