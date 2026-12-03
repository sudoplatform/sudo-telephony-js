/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  EncryptionAlgorithm,
  ListOutput,
  SudoCryptoProvider,
} from '@sudoplatform/sudo-common'
import { SudoUserClient } from '@sudoplatform/sudo-user'
import {
  BlockPhoneNumbersInput,
  DeletePhoneMessagesInput,
  ListBlockedPhoneNumbersInput,
  ListPhoneMessagesForConversationIdInput,
  ListPhoneMessagesForPhoneNumberIdInput,
  ListPhoneNumbersForSudoIdInput,
  ListPhoneNumbersInput,
  ProvisionPhoneNumberInput,
  SearchAvailablePhoneNumbersInput,
  UnblockPhoneNumbersInput,
  UpdatePhoneMessagesInput,
} from './inputs'
import {
  BlockedPhoneNumberBatchResult,
  ConfigurationData,
  CreateSingletonKeysIfAbsentResult,
  ListBlockedPhoneNumbersResult,
  ListPhoneMessagesResult,
  PhoneMessage,
  PhoneMessageBatchResult,
  PhoneMessageSubscriber,
  PhoneNumber,
  PhoneNumberSearch,
  PhoneNumberSubscriber,
} from './typings'

/**
 * Audience to request a Sudo ownership proof for when provisioning a phone number.
 * The service rejects a proof issued for any other audience.
 */
export const OWNERSHIP_PROOF_AUDIENCE = 'sudoplatform.telephony.phone-number'

/**
 * Client used to interface with the Sudo Platform telephony service.
 *
 * It is recommended to code to this interface, rather than the implementation class
 * ({@link DefaultSudoTelephonyClient}), as the implementation class is only meant to be used for initializing an
 * instance of the client.
 */
export interface SudoTelephonyClient {
  /**
   * Get the ISO 3166-1 alpha-2 country codes in which the telephony service can search for and provision
   * phone numbers.
   *
   * A code returned here is the value to pass as the country code of
   * {@link SudoTelephonyClient.searchAvailablePhoneNumbers}.
   *
   * @returns {string[]} A list of supported country codes, for example `US`, `CA`, `GB`.
   */
  getSupportedCountries(): Promise<string[]>

  /**
   * Get the configuration data for the telephony service.
   *
   * Check {@link ConfigurationData.sudoOwnershipProofRequired} before provisioning to find out whether a
   * number must belong to a Sudo, and use the limits to size searches, pages and message batches rather than
   * hard-coding them.
   *
   * @returns {ConfigurationData} The configuration data for the telephony service.
   * @throws {FatalError} If the service returns a block, unblock, delete or update limit that is not a
   *  positive integer.
   */
  getConfigurationData(): Promise<ConfigurationData>

  /**
   * Search for phone numbers available to provision in an area code.
   *
   * The service keeps the returned search for a short time so that provisioning can check the requested number
   * came from it. The carrier does not reserve the numbers, so one can be taken by someone else before it is
   * provisioned.
   *
   * @param {SearchAvailablePhoneNumbersInput} input Parameters used to search for available phone numbers.
   * @returns {PhoneNumberSearch} The search holding the available phone numbers.
   */
  searchAvailablePhoneNumbers(
    input: SearchAvailablePhoneNumbersInput,
  ): Promise<PhoneNumberSearch>

  /**
   * Provision one of the phone numbers from a previous search.
   *
   * The SDK generates the key pair that seals the number's messages, registers the public key with the service,
   * and keeps the private key in the device key store. Losing that private key makes the number's messages
   * unreadable, so back it up with {@link SudoTelephonyClient.exportKeys}.
   *
   * By default each number gets a new key pair. If the service refuses the request, that key pair is removed;
   * after any other failure, such as a network error, it is kept, because the number may have been provisioned
   * with it. With {@link SudoTelephonyClientConfig.enforceSingletonKeyPair}, every number shares one key pair
   * instead, and it is never removed. That key pair must first be created with
   * {@link SudoTelephonyClient.createSingletonKeysIfAbsent}; provisioning never creates it.
   *
   * The returned number is in {@link PhoneNumberState.Provisioning}; the order completes asynchronously with the
   * telephony provider. Use {@link SudoTelephonyClient.subscribeToPhoneNumbers} to learn when it becomes
   * {@link PhoneNumberState.Active} or {@link PhoneNumberState.Failed}.
   *
   * To make the number belong to a Sudo, pass a Sudo ownership proof issued for {@link OWNERSHIP_PROOF_AUDIENCE}.
   * Check {@link SudoTelephonyClient.getConfigurationData} to find out whether the deployment requires one.
   *
   * @param {ProvisionPhoneNumberInput} input Parameters used to provision a phone number.
   * @returns {PhoneNumber} The phone number being provisioned.
   */
  provisionPhoneNumber(input: ProvisionPhoneNumberInput): Promise<PhoneNumber>

  /**
   * Deprovision one of the caller's phone numbers.
   *
   * The unit of the caller's phone number allowance is returned at once and the number is handed back to the
   * telephony provider in the background. Deprovisioning a number that is already released returns it unchanged,
   * so the call is safe to repeat.
   *
   * Only a {@link PhoneNumberState.Active} or {@link PhoneNumberState.Suspended} number can be deprovisioned.
   *
   * Unless {@link SudoTelephonyClientConfig.enforceSingletonKeyPair} is set, the number's key pair is then removed
   * from the device, so its messages can no longer be unsealed here. The singleton key pair is never removed.
   *
   * @param {string} id The identifier of the phone number to deprovision.
   * @returns {PhoneNumber} The deprovisioned phone number, in {@link PhoneNumberState.Released}.
   */
  deprovisionPhoneNumber(id: string): Promise<PhoneNumber>

  /**
   * Get a phone number identified by id, in any state including {@link PhoneNumberState.Released} and
   * {@link PhoneNumberState.Failed}.
   *
   * Use this to follow a number through provisioning: it is reported as {@link PhoneNumberState.Provisioning}
   * until the order completes with the telephony provider.
   *
   * @param {string} id The identifier of the phone number to be retrieved.
   * @returns {PhoneNumber | undefined} The phone number identified by id or undefined if the phone number cannot
   *  be found.
   */
  getPhoneNumber(id: string): Promise<PhoneNumber | undefined>

  /**
   * Get a list of the caller's phone numbers, oldest first.
   *
   * Lists numbers that are being provisioned, active or suspended. Released and failed numbers are not included;
   * fetch those by id with {@link SudoTelephonyClient.getPhoneNumber}.
   *
   * @param {ListPhoneNumbersInput} input Parameters used to retrieve a list of provisioned phone numbers.
   * @returns {ListOutput<PhoneNumber>} A list of phone numbers and the token for the next page.
   */
  listPhoneNumbers(
    input?: ListPhoneNumbersInput,
  ): Promise<ListOutput<PhoneNumber>>

  /**
   * Get a list of the caller's phone numbers owned by the specified Sudo, oldest first.
   *
   * Lists the same states as {@link SudoTelephonyClient.listPhoneNumbers}. A Sudo that has no numbers, or that
   * belongs to another user, reads as an empty page.
   *
   * @param {ListPhoneNumbersForSudoIdInput} input Parameters used to retrieve a list of phone numbers for a sudoId.
   * @returns {ListOutput<PhoneNumber>} A list of phone numbers and the token for the next page.
   */
  listPhoneNumbersForSudoId(
    input: ListPhoneNumbersForSudoIdInput,
  ): Promise<ListOutput<PhoneNumber>>

  /**
   * Get a phone message identified by id, with its sealed fields made readable.
   *
   * The other party's number and the message text are sealed with the key registered for the message's phone
   * number, so reading a message requires the device that provisioned that number, or one that imported its keys
   * with {@link SudoTelephonyClient.importKeys}.
   *
   * @param {string} id The identifier of the phone message to be retrieved.
   * @returns {PhoneMessage | undefined} The phone message identified by id or undefined if the phone message
   *  cannot be found.
   */
  getPhoneMessage(id: string): Promise<PhoneMessage | undefined>

  /**
   * Get the list of phone messages for the specified phone number across all its conversations, with their
   * sealed fields made readable. Defaults to newest first.
   *
   * The service filters the inbox by owner rather than rejecting an unknown phone number, so a number that does
   * not exist, or belongs to someone else, reads as an empty page.
   *
   * A message that cannot be unsealed does not fail the page. The result is then a partial result that returns
   * the message in `failed` without its sealed fields, alongside an {@link UnsealingFailedError} explaining why.
   *
   * @param {ListPhoneMessagesForPhoneNumberIdInput} input Parameters used to retrieve a list of phone messages for
   *  a phoneNumberId.
   * @returns {ListPhoneMessagesResult} List operation result.
   */
  listPhoneMessagesForPhoneNumberId(
    input: ListPhoneMessagesForPhoneNumberIdInput,
  ): Promise<ListPhoneMessagesResult>

  /**
   * Get the list of phone messages for the specified conversation, with their sealed fields made readable.
   * Defaults to newest first.
   *
   * A conversation groups every message between one phone number and one other party; its id is
   * {@link PhoneMessage.conversationId}. The service filters by owner rather than rejecting an unknown
   * conversation, so a conversation that does not exist, or belongs to someone else, reads as an empty page.
   *
   * A message that cannot be unsealed does not fail the page. The result is then a partial result that returns
   * the message in `failed` without its sealed fields, alongside an {@link UnsealingFailedError} explaining why.
   *
   * @param {ListPhoneMessagesForConversationIdInput} input Parameters used to retrieve a list of phone messages for
   *  a conversationId.
   * @returns {ListPhoneMessagesResult} List operation result.
   */
  listPhoneMessagesForConversationId(
    input: ListPhoneMessagesForConversationIdInput,
  ): Promise<ListPhoneMessagesResult>

  /**
   * Delete the phone messages identified by the list of ids.
   *
   * Phone messages can only be deleted in batches of 100. Anything greater will throw a LimitExceededError.
   *
   * The batch can partially succeed: a message that was not found, or does not belong to the caller, is reported
   * in {@link PhoneMessageBatchResult.failedIds} rather than failing the whole call, so check the result rather
   * than relying on the absence of an error.
   *
   * @param {DeletePhoneMessagesInput} input Parameters used to delete a batch of phone messages.
   * @returns {PhoneMessageBatchResult} The identifiers of the phone messages that succeeded and failed to delete.
   */
  deletePhoneMessages(
    input: DeletePhoneMessagesInput,
  ): Promise<PhoneMessageBatchResult>

  /**
   * Update the read state of the phone messages identified by the list of ids.
   *
   * Phone messages can only be updated in batches of 100. Anything greater will throw a LimitExceededError. The
   * batch can partially succeed, in the same way as {@link SudoTelephonyClient.deletePhoneMessages}.
   *
   * @param {UpdatePhoneMessagesInput} input Parameters used to update a batch of phone messages.
   * @returns {PhoneMessageBatchResult} The identifiers of the phone messages that succeeded and failed to update.
   */
  updatePhoneMessages(
    input: UpdatePhoneMessagesInput,
  ): Promise<PhoneMessageBatchResult>

  /**
   * Block numbers from reaching the caller's phone numbers.
   *
   * A block covers all inbound communication from the number. The service drops a message
   * from a blocked number without a notification or event. By default a block applies to every phone number of
   * the caller, including numbers provisioned later; set {@link BlockPhoneNumbersInput.phoneNumberId} to limit it
   * to one number. Messages received before the block are kept, and sending to a blocked number is not affected.
   *
   * Blocking a number that is already blocked in the same scope succeeds with the same ID, so the call is safe to
   * repeat. The existing block keeps its original sealed number. If that number was sealed with a key this device
   * does not hold, for example after {@link SudoTelephonyClient.reset}, blocking it again does not make it readable;
   * unblock it with {@link SudoTelephonyClient.unblockPhoneNumbers} and then block it again. A list longer than {@link ConfigurationData.blockPhoneNumbersLimit} is sent as several requests, one
   * after another. If a later request fails, the error is thrown and the earlier requests stay applied; repeat the
   * call to finish.
   *
   * Each number is sealed with the user's symmetric key so that {@link SudoTelephonyClient.listBlockedPhoneNumbers}
   * can show it. The first block on a device that has no symmetric key creates one, which changes the device's key
   * material, so back the keys up again with {@link SudoTelephonyClient.exportKeys}.
   *
   * @param {BlockPhoneNumbersInput} input Parameters used to block a list of numbers.
   * @returns {BlockedPhoneNumberBatchResult} The identifiers of the blocks that succeeded, one per distinct number
   *  in each request, and of those that failed.
   * @throws {PhoneNumberNotFoundError} If `phoneNumberId` does not name one of the caller's phone numbers.
   * @throws {InvalidPhoneNumberStateError} If the phone number named by `phoneNumberId` is not
   *  {@link PhoneNumberState.Provisioning}, {@link PhoneNumberState.Active} or {@link PhoneNumberState.Suspended}.
   * @throws {InvalidArgumentError} If a number is not a valid phone number or short code.
   */
  blockPhoneNumbers(
    input: BlockPhoneNumbersInput,
  ): Promise<BlockedPhoneNumberBatchResult>

  /**
   * Remove the blocks identified by the list of ids.
   *
   * An id that has no block is reported in {@link BlockedPhoneNumberBatchResult.succeededIds}, so the call is safe
   * to repeat. A block of another user is reported in {@link BlockedPhoneNumberBatchResult.failedIds}. A list
   * longer than {@link ConfigurationData.unblockPhoneNumbersLimit} is sent as several requests, one after another.
   * If a later request fails, the error is thrown and the earlier requests stay applied; repeat the call to finish.
   *
   * @param {UnblockPhoneNumbersInput} input Parameters used to unblock a list of blocks.
   * @returns {BlockedPhoneNumberBatchResult} The identifiers of the blocks that succeeded and failed to be removed.
   */
  unblockPhoneNumbers(
    input: UnblockPhoneNumbersInput,
  ): Promise<BlockedPhoneNumberBatchResult>

  /**
   * Get a list of the caller's blocked phone numbers, oldest first, with the blocked numbers made readable.
   *
   * Lists every block of the caller, or only the blocks of one phone number when
   * {@link ListBlockedPhoneNumbersInput.phoneNumberId} is set.
   *
   * A block whose number cannot be unsealed, for example after {@link SudoTelephonyClient.reset} or on a device
   * that has not imported the user's symmetric key, does not fail the page. The result is then a partial result
   * that returns the block in `failed` without its number, alongside an {@link UnsealingFailedError} explaining
   * why. Such a block can still be removed by its id with {@link SudoTelephonyClient.unblockPhoneNumbers}.
   *
   * @param {ListBlockedPhoneNumbersInput} input Parameters used to retrieve a list of blocked phone numbers.
   * @returns {ListBlockedPhoneNumbersResult} List operation result.
   * @throws {PhoneNumberNotFoundError} If `phoneNumberId` does not name one of the caller's phone numbers.
   * @throws {InvalidArgumentError} If `nextToken` was not issued by a previous call of this list.
   */
  listBlockedPhoneNumbers(
    input?: ListBlockedPhoneNumbersInput,
  ): Promise<ListBlockedPhoneNumbersResult>

  /**
   * Subscribe to phone number events.
   *
   * This is how a caller learns that a number being provisioned became {@link PhoneNumberState.Active} or
   * {@link PhoneNumberState.Failed}, rather than polling {@link SudoTelephonyClient.getPhoneNumber}. The
   * subscriber is told when the connection opens and closes; on {@link ConnectionState.Disconnected} every
   * subscriber is dropped and the caller must subscribe again.
   *
   * @param {string} subscriptionId unique identifier to differentiate subscriptions; note that specifying a
   *  duplicate subscription id will replace the previous subscription.
   * @param {PhoneNumberSubscriber} subscriber implementation of callback to be invoked when a phone number event
   *  occurs.
   * @returns {void}
   */
  subscribeToPhoneNumbers(
    subscriptionId: string,
    subscriber: PhoneNumberSubscriber,
  ): Promise<void>

  /**
   * Unsubscribe from phone number events.
   *
   * @param {string} subscriptionId unique identifier to differentiate subscription
   * @returns {void}
   */
  unsubscribeFromPhoneNumbers(subscriptionId: string): void

  /**
   * Subscribe to phone message events.
   *
   * An event carries no message content; fetch the message with {@link SudoTelephonyClient.getPhoneMessage} to
   * read its text. The subscriber is told when the connection opens and closes; on
   * {@link ConnectionState.Disconnected} every subscriber is dropped and the caller must subscribe again.
   *
   * @param {string} subscriptionId unique identifier to differentiate subscriptions; note that specifying a
   *  duplicate subscription id will replace the previous subscription.
   * @param {PhoneMessageSubscriber} subscriber implementation of callback to be invoked when a phone message event
   *  occurs.
   * @returns {void}
   */
  subscribeToPhoneMessages(
    subscriptionId: string,
    subscriber: PhoneMessageSubscriber,
  ): Promise<void>

  /**
   * Unsubscribe from phone message events.
   *
   * @param {string} subscriptionId unique identifier to differentiate subscription
   * @returns {void}
   */
  unsubscribeFromPhoneMessages(subscriptionId: string): void

  /**
   * Create the singleton key pair every phone number is sealed to, if this device doesn't have it.
   *
   * Requires {@link SudoTelephonyClientConfig.enforceSingletonKeyPair}. Call it once the user is signed in, before
   * provisioning: {@link SudoTelephonyClient.provisionPhoneNumber} never creates the key, and fails with
   * {@link SingletonKeyPairNotFoundError} without it.
   *
   * The result says whether the key had to be created. If it was, the device's key material has changed, so back
   * the keys up again with {@link SudoTelephonyClient.exportKeys}. If the user already has phone numbers, a new key
   * also means this device doesn't have the one they're sealed to (for example a second device, or one whose keys
   * were removed), so import the user's key backup with {@link SudoTelephonyClient.importKeys} instead.
   *
   * @returns {CreateSingletonKeysIfAbsentResult} Whether the singleton key pair was created, and its ID.
   * @throws {InvalidConfigError} If the client doesn't enforce a singleton key pair.
   */
  createSingletonKeysIfAbsent(): Promise<CreateSingletonKeysIfAbsentResult>

  /**
   * Export the cryptographic keys to a key archive.
   *
   * The archive holds the private keys of the phone numbers and the user's symmetric key that seals blocked
   * numbers.
   *
   * @returns Key archive data, to be imported with {@link SudoTelephonyClient.importKeys}.
   */
  exportKeys(): Promise<ArrayBuffer>

  /**
   * Imports cryptographic keys from a key archive.
   *
   * The device's existing keys are replaced. If the import fails, they are restored.
   * Keys exported under another namespace, for example by another platform's SDK, are
   * stored under this client's namespace. This includes the user's symmetric key that seals
   * blocked numbers, so {@link SudoTelephonyClient.listBlockedPhoneNumbers} can unseal blocks
   * made on the exporting device.
   *
   * @param archiveData Key archive data to import the keys from, as returned by
   *  {@link SudoTelephonyClient.exportKeys} on any platform.
   * @throws {InvalidArgumentError} If the archive is empty.
   * @throws {KeyArchiveContainsNoKeysError} If the archive holds no keys that could be
   *  imported.
   * @throws {KeyArchiveMixedNamespacesError} If the archive holds keys from more than one
   *  namespace.
   */
  importKeys(archiveData: ArrayBuffer): Promise<void>

  /**
   * Removes any cryptographic keys held on this device.
   *
   * This includes the user's symmetric key that seals blocked numbers. The blocks stay in force on the service,
   * but {@link SudoTelephonyClient.listBlockedPhoneNumbers} returns them as failed items until the key is imported
   * again with {@link SudoTelephonyClient.importKeys}. They can still be removed by id. A later
   * {@link SudoTelephonyClient.blockPhoneNumbers} creates a new symmetric key. Blocking an already-blocked number
   * again keeps its old sealed value, so to make such a block readable with the new key, unblock it first and then
   * block it again.
   */
  reset(): Promise<void>
}

/**
 * Configuration of a {@link DefaultSudoTelephonyClient}.
 */
export type SudoTelephonyClientConfig = {
  /**
   * Whether every phone number is provisioned with the same key pair. Default is `false`.
   *
   * When `true`, every number the SDK provisions is registered with one key pair, which the
   * app creates with {@link SudoTelephonyClient.createSingletonKeysIfAbsent} after
   * initialising the client. Messages are still sealed, but all numbers' messages are sealed
   * to that key. It is never removed when a number is deprovisioned or fails to provision,
   * including after the flag is turned off again; only {@link SudoTelephonyClient.reset}
   * removes it. A key archive from {@link SudoTelephonyClient.exportKeys} then holds one key
   * however many numbers there are.
   *
   * When `false`, each number gets its own key pair, which is removed from the device when
   * the number is deprovisioned or the service refuses to provision it.
   */
  enforceSingletonKeyPair?: boolean

  /**
   * Symmetric algorithm the user's symmetric key seals values with, such as the numbers
   * passed to {@link SudoTelephonyClient.blockPhoneNumbers}. Default is
   * `EncryptionAlgorithm.AesGcmNoPadding`. `EncryptionAlgorithm.AesCbcPkcs7Padding` is also
   * supported. Each value is sealed with a new random IV.
   *
   * The algorithm is recorded on each sealed value, and values are unsealed with the
   * algorithm recorded on them. Changing this setting therefore only affects values sealed
   * afterwards.
   */
  symmetricSealingAlgorithm?: EncryptionAlgorithm
}

/**
 * Namespace the SDK's keys are stored under on the device when no `keyNamespace` or
 * `sudoCryptoProvider` is supplied.
 *
 * Aligning the default across platforms is under discussion. Changing it would move
 * existing keys out of reach, so it would only happen in a major version. Apps that need
 * a stable namespace should supply `keyNamespace`.
 */
export const DEFAULT_KEY_NAMESPACE = 'sudo-telephony'

/**
 * Options used to construct a {@link DefaultSudoTelephonyClient}.
 */
export type SudoTelephonyClientOptions = {
  /** Sudo User client to use. No default */
  sudoUserClient: SudoUserClient
  /** SudoCryptoProvider to use. Default is to create a WebSudoCryptoProvider */
  sudoCryptoProvider?: SudoCryptoProvider
  /**
   * Namespace the SDK's keys are stored under on the device. Default is
   * {@link DEFAULT_KEY_NAMESPACE}.
   *
   * Use a different namespace for each Sudo Platform SDK in the app: SDKs share some key
   * names, so two SDKs in one namespace can overwrite each other's keys. It must not
   * contain `.`, which other platforms' key managers use to separate the namespace from
   * the key name. Can't be combined with `sudoCryptoProvider`, which has its own namespace.
   *
   * `importKeys` accepts key archives exported under any single namespace, including
   * other platforms' SDK defaults, and stores the keys under this one.
   *
   * @throws {InvalidArgumentError} From the constructor if the namespace is empty,
   *  contains `.`, or is supplied together with `sudoCryptoProvider`.
   */
  keyNamespace?: string
  /** Client configuration to use. Default is {@link SudoTelephonyClientConfig}'s defaults */
  sudoTelephonyClientConfig?: SudoTelephonyClientConfig
}
