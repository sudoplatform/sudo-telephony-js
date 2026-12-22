/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DefaultLogger,
  DefaultSudoKeyManager,
  ListOperationResultStatus,
  ListOutput,
  Logger,
  SudoKeyManager,
} from '@sudoplatform/sudo-common'
import { SudoUserClient } from '@sudoplatform/sudo-user'
import { WebSudoCryptoProvider } from '@sudoplatform/sudo-web-crypto-provider'
import { DefaultBlockedPhoneNumberSealer } from '../private/data/blocked-phone-number/defaultBlockedPhoneNumberSealer'
import { DefaultBlockedPhoneNumberService } from '../private/data/blocked-phone-number/defaultBlockedPhoneNumberService'
import { BlockedPhoneNumberTransformer } from '../private/data/blocked-phone-number/transformer/blockedPhoneNumberTransformer'
import { ApiClient } from '../private/data/common/apiClient'
import {
  DEFAULT_SYMMETRIC_SEALING_ALGORITHM,
  DefaultDeviceKeyWorker,
  isSymmetricSealingAlgorithm,
} from '../private/data/common/deviceKeyWorker'
import { PrivateSudoTelephonyClientOptions } from '../private/data/common/privateSudoTelephonyClientOptions'
import { DefaultConfigurationDataService } from '../private/data/configuration/defaultConfigurationDataService'
import { ConfigurationDataTransformer } from '../private/data/configuration/transformer/configurationDataTransformer'
import { DefaultCountryService } from '../private/data/country/defaultCountryService'
import { DefaultPhoneMessageService } from '../private/data/phone-message/defaultPhoneMessageService'
import { DefaultPhoneMessageUnsealer } from '../private/data/phone-message/defaultPhoneMessageUnsealer'
import { SortOrderTransformer } from '../private/data/phone-message/transformer/phoneMessageEnumTransformers'
import { PhoneMessageTransformer } from '../private/data/phone-message/transformer/phoneMessageTransformer'
import { DefaultPhoneNumberSearchService } from '../private/data/phone-number-search/defaultPhoneNumberSearchService'
import { PhoneNumberSearchTransformer } from '../private/data/phone-number-search/transformer/phoneNumberSearchTransformer'
import { DefaultPhoneNumberService } from '../private/data/phone-number/defaultPhoneNumberService'
import { PhoneNumberTransformer } from '../private/data/phone-number/transformer/phoneNumberTransformer'
import { ListPhoneNumbersOutput } from '../private/domain/entities/phone-number/phoneNumberService'
import { BlockPhoneNumbersUseCase } from '../private/domain/use-cases/blocked-phone-number/blockPhoneNumbersUseCase'
import {
  ListBlockedPhoneNumbersUseCase,
  ListBlockedPhoneNumbersUseCaseOutput,
} from '../private/domain/use-cases/blocked-phone-number/listBlockedPhoneNumbersUseCase'
import { UnblockPhoneNumbersUseCase } from '../private/domain/use-cases/blocked-phone-number/unblockPhoneNumbersUseCase'
import { GetConfigurationDataUseCase } from '../private/domain/use-cases/configuration/getConfigurationDataUseCase'
import { GetSupportedCountriesUseCase } from '../private/domain/use-cases/country/getSupportedCountriesUseCase'
import { CreateSingletonKeysIfAbsentUseCase } from '../private/domain/use-cases/key/createSingletonKeysIfAbsentUseCase'
import { ExportKeysUseCase } from '../private/domain/use-cases/key/exportKeysUseCase'
import { ImportKeysUseCase } from '../private/domain/use-cases/key/importKeysUseCase'
import { ResetUseCase } from '../private/domain/use-cases/key/resetUseCase'
import { DeletePhoneMessagesUseCase } from '../private/domain/use-cases/phone-message/deletePhoneMessagesUseCase'
import { GetPhoneMessageUseCase } from '../private/domain/use-cases/phone-message/getPhoneMessageUseCase'
import { ListPhoneMessagesForConversationIdUseCase } from '../private/domain/use-cases/phone-message/listPhoneMessagesForConversationIdUseCase'
import { ListPhoneMessagesForPhoneNumberIdUseCase } from '../private/domain/use-cases/phone-message/listPhoneMessagesForPhoneNumberIdUseCase'
import { ListPhoneMessagesUseCaseOutput } from '../private/domain/use-cases/phone-message/listPhoneMessagesOutput'
import { SubscribeToPhoneMessagesUseCase } from '../private/domain/use-cases/phone-message/subscribeToPhoneMessagesUseCase'
import { UnsubscribeFromPhoneMessagesUseCase } from '../private/domain/use-cases/phone-message/unsubscribeFromPhoneMessagesUseCase'
import { UpdatePhoneMessagesUseCase } from '../private/domain/use-cases/phone-message/updatePhoneMessagesUseCase'
import { SearchAvailablePhoneNumbersUseCase } from '../private/domain/use-cases/phone-number-search/searchAvailablePhoneNumbersUseCase'
import { DeprovisionedKeyPairRemovalError } from '../private/domain/entities/phone-number/deprovisionedKeyPairRemovalError'
import { DeprovisionPhoneNumberUseCase } from '../private/domain/use-cases/phone-number/deprovisionPhoneNumberUseCase'
import { GetPhoneNumberUseCase } from '../private/domain/use-cases/phone-number/getPhoneNumberUseCase'
import { ListPhoneNumbersForSudoIdUseCase } from '../private/domain/use-cases/phone-number/listPhoneNumbersForSudoIdUseCase'
import { ListPhoneNumbersUseCase } from '../private/domain/use-cases/phone-number/listPhoneNumbersUseCase'
import { ProvisionPhoneNumberUseCase } from '../private/domain/use-cases/phone-number/provisionPhoneNumberUseCase'
import { SubscribeToPhoneNumbersUseCase } from '../private/domain/use-cases/phone-number/subscribeToPhoneNumbersUseCase'
import { UnsubscribeFromPhoneNumbersUseCase } from '../private/domain/use-cases/phone-number/unsubscribeFromPhoneNumbersUseCase'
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
import { InvalidArgumentError, KeyPairRemovalFailedError } from './errors'
import {
  DEFAULT_KEY_NAMESPACE,
  SudoTelephonyClient,
  SudoTelephonyClientOptions,
} from './sudoTelephonyClient'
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
import { paginationLogFields } from '../private/util/logUtil'

export class DefaultSudoTelephonyClient implements SudoTelephonyClient {
  private readonly apiClient: ApiClient
  private readonly userClient: SudoUserClient
  private readonly keyManager: SudoKeyManager
  private readonly deviceKeyWorker: DefaultDeviceKeyWorker
  private readonly countryService: DefaultCountryService
  private readonly configurationDataService: DefaultConfigurationDataService
  private readonly phoneNumberSearchService: DefaultPhoneNumberSearchService
  private readonly phoneNumberService: DefaultPhoneNumberService
  private readonly phoneMessageService: DefaultPhoneMessageService
  private readonly phoneMessageUnsealer: DefaultPhoneMessageUnsealer
  private readonly blockedPhoneNumberService: DefaultBlockedPhoneNumberService
  private readonly blockedPhoneNumberSealer: DefaultBlockedPhoneNumberSealer
  private readonly configurationDataTransformer: ConfigurationDataTransformer
  private readonly phoneNumberSearchTransformer: PhoneNumberSearchTransformer
  private readonly phoneNumberTransformer: PhoneNumberTransformer
  private readonly phoneMessageTransformer: PhoneMessageTransformer
  private readonly blockedPhoneNumberTransformer: BlockedPhoneNumberTransformer
  private readonly sortOrderTransformer: SortOrderTransformer
  private readonly enforceSingletonKeyPair: boolean
  private readonly log: Logger

  public constructor(opts: SudoTelephonyClientOptions) {
    this.log = new DefaultLogger(this.constructor.name)

    const privateOptions = opts as PrivateSudoTelephonyClientOptions
    this.enforceSingletonKeyPair =
      opts.sudoTelephonyClientConfig?.enforceSingletonKeyPair ?? false

    if (opts.keyNamespace !== undefined) {
      if (opts.sudoCryptoProvider) {
        throw new InvalidArgumentError(
          'Supply keyNamespace or sudoCryptoProvider, not both: the provider has its own namespace',
        )
      }
      if (!opts.keyNamespace || opts.keyNamespace.includes('.')) {
        throw new InvalidArgumentError(
          'keyNamespace must be non-empty and must not contain "."',
        )
      }
    }

    const symmetricSealingAlgorithm =
      opts.sudoTelephonyClientConfig?.symmetricSealingAlgorithm ??
      DEFAULT_SYMMETRIC_SEALING_ALGORITHM
    if (!isSymmetricSealingAlgorithm(symmetricSealingAlgorithm)) {
      throw new InvalidArgumentError(
        `symmetricSealingAlgorithm ${symmetricSealingAlgorithm} is not a supported symmetric algorithm`,
      )
    }

    this.apiClient = privateOptions.apiClient ?? new ApiClient()
    this.userClient = opts.sudoUserClient
    this.keyManager =
      privateOptions.sudoKeyManager ??
      new DefaultSudoKeyManager(
        opts.sudoCryptoProvider ??
          new WebSudoCryptoProvider(
            opts.keyNamespace ?? DEFAULT_KEY_NAMESPACE,
            'com.sudoplatform.appservicename',
          ),
      )
    this.deviceKeyWorker = new DefaultDeviceKeyWorker(this.keyManager)

    this.countryService = new DefaultCountryService(this.apiClient)
    this.configurationDataService = new DefaultConfigurationDataService(
      this.apiClient,
    )
    this.phoneNumberSearchService = new DefaultPhoneNumberSearchService(
      this.apiClient,
    )
    this.phoneNumberService = new DefaultPhoneNumberService(this.apiClient)
    this.phoneMessageService = new DefaultPhoneMessageService(this.apiClient)
    this.phoneMessageUnsealer = new DefaultPhoneMessageUnsealer(
      this.phoneNumberService,
      this.deviceKeyWorker,
    )
    this.blockedPhoneNumberService = new DefaultBlockedPhoneNumberService(
      this.apiClient,
    )
    this.blockedPhoneNumberSealer = new DefaultBlockedPhoneNumberSealer(
      this.deviceKeyWorker,
      symmetricSealingAlgorithm,
    )

    this.configurationDataTransformer = new ConfigurationDataTransformer()
    this.phoneNumberSearchTransformer = new PhoneNumberSearchTransformer()
    this.phoneNumberTransformer = new PhoneNumberTransformer()
    this.phoneMessageTransformer = new PhoneMessageTransformer()
    this.blockedPhoneNumberTransformer = new BlockedPhoneNumberTransformer()
    this.sortOrderTransformer = new SortOrderTransformer()
  }

  // MARK: Configuration

  public async getSupportedCountries(): Promise<string[]> {
    this.log.debug(this.getSupportedCountries.name)
    const useCase = new GetSupportedCountriesUseCase(this.countryService)
    return await useCase.execute()
  }

  public async getConfigurationData(): Promise<ConfigurationData> {
    this.log.debug(this.getConfigurationData.name)
    const useCase = new GetConfigurationDataUseCase(
      this.configurationDataService,
    )
    const result = await useCase.execute()
    return this.configurationDataTransformer.fromEntityToAPI(result)
  }

  // MARK: Phone numbers

  public async searchAvailablePhoneNumbers(
    input: SearchAvailablePhoneNumbersInput,
  ): Promise<PhoneNumberSearch> {
    this.log.debug(this.searchAvailablePhoneNumbers.name, { input })
    const useCase = new SearchAvailablePhoneNumbersUseCase(
      this.phoneNumberSearchService,
    )
    const result = await useCase.execute({
      countryCode: input.countryCode,
      areaCode: input.areaCode,
      limit: input.limit,
    })
    return this.phoneNumberSearchTransformer.fromEntityToAPI(result)
  }

  public async provisionPhoneNumber(
    input: ProvisionPhoneNumberInput,
  ): Promise<PhoneNumber> {
    this.log.debug(this.provisionPhoneNumber.name, {
      searchId: input.searchId,
      clientRefId: input.clientRefId,
    })
    const useCase = new ProvisionPhoneNumberUseCase(
      this.phoneNumberService,
      this.deviceKeyWorker,
      this.enforceSingletonKeyPair,
    )
    const result = await useCase.execute({
      searchId: input.searchId,
      phoneNumber: input.phoneNumber,
      ownershipProofToken: input.ownershipProofToken,
      clientRefId: input.clientRefId,
    })
    return this.phoneNumberTransformer.fromEntityToAPI(result)
  }

  public async deprovisionPhoneNumber(id: string): Promise<PhoneNumber> {
    this.log.debug(this.deprovisionPhoneNumber.name, { id })
    const useCase = new DeprovisionPhoneNumberUseCase(
      this.phoneNumberService,
      this.deviceKeyWorker,
      this.enforceSingletonKeyPair,
    )
    try {
      const result = await useCase.execute(id)
      return this.phoneNumberTransformer.fromEntityToAPI(result)
    } catch (err) {
      if (err instanceof DeprovisionedKeyPairRemovalError) {
        throw new KeyPairRemovalFailedError(
          this.phoneNumberTransformer.fromEntityToAPI(err.deprovisioned),
          err.cause,
        )
      }
      throw err
    }
  }

  public async getPhoneNumber(id: string): Promise<PhoneNumber | undefined> {
    this.log.debug(this.getPhoneNumber.name, { id })
    const useCase = new GetPhoneNumberUseCase(this.phoneNumberService)
    const result = await useCase.execute(id)
    return result
      ? this.phoneNumberTransformer.fromEntityToAPI(result)
      : undefined
  }

  public async listPhoneNumbers(
    input?: ListPhoneNumbersInput,
  ): Promise<ListOutput<PhoneNumber>> {
    this.log.debug(this.listPhoneNumbers.name, paginationLogFields(input))
    const useCase = new ListPhoneNumbersUseCase(this.phoneNumberService)
    const result = await useCase.execute({
      limit: input?.limit,
      nextToken: input?.nextToken,
    })
    return this.toListOutput(result)
  }

  public async listPhoneNumbersForSudoId(
    input: ListPhoneNumbersForSudoIdInput,
  ): Promise<ListOutput<PhoneNumber>> {
    this.log.debug(this.listPhoneNumbersForSudoId.name, {
      sudoId: input.sudoId,
      ...paginationLogFields(input),
    })
    const useCase = new ListPhoneNumbersForSudoIdUseCase(
      this.phoneNumberService,
    )
    const result = await useCase.execute({
      sudoId: input.sudoId,
      limit: input.limit,
      nextToken: input.nextToken,
    })
    return this.toListOutput(result)
  }

  // MARK: Subscriptions

  public async subscribeToPhoneNumbers(
    subscriptionId: string,
    subscriber: PhoneNumberSubscriber,
  ): Promise<void> {
    this.log.debug(this.subscribeToPhoneNumbers.name, { subscriptionId })
    const useCase = new SubscribeToPhoneNumbersUseCase(
      this.phoneNumberService,
      this.userClient,
    )
    await useCase.execute({ subscriptionId, subscriber })
  }

  public unsubscribeFromPhoneNumbers(subscriptionId: string): void {
    this.log.debug(this.unsubscribeFromPhoneNumbers.name, { subscriptionId })
    const useCase = new UnsubscribeFromPhoneNumbersUseCase(
      this.phoneNumberService,
    )
    useCase.execute(subscriptionId)
  }

  // MARK: Phone messages

  public async getPhoneMessage(id: string): Promise<PhoneMessage | undefined> {
    this.log.debug(this.getPhoneMessage.name, { id })
    const useCase = new GetPhoneMessageUseCase(
      this.phoneMessageService,
      this.phoneMessageUnsealer,
    )
    const result = await useCase.execute(id)
    return result
      ? this.phoneMessageTransformer.fromEntityToAPI(result)
      : undefined
  }

  public async listPhoneMessagesForPhoneNumberId(
    input: ListPhoneMessagesForPhoneNumberIdInput,
  ): Promise<ListPhoneMessagesResult> {
    this.log.debug(this.listPhoneMessagesForPhoneNumberId.name, {
      phoneNumberId: input.phoneNumberId,
      sortOrder: input.sortOrder,
      ...paginationLogFields(input),
    })
    const useCase = new ListPhoneMessagesForPhoneNumberIdUseCase(
      this.phoneMessageService,
      this.phoneMessageUnsealer,
    )
    const result = await useCase.execute({
      phoneNumberId: input.phoneNumberId,
      sortOrder: input.sortOrder
        ? this.sortOrderTransformer.fromAPIToEntity(input.sortOrder)
        : undefined,
      limit: input.limit,
      nextToken: input.nextToken,
    })
    return this.toListPhoneMessagesResult(result)
  }

  public async listPhoneMessagesForConversationId(
    input: ListPhoneMessagesForConversationIdInput,
  ): Promise<ListPhoneMessagesResult> {
    this.log.debug(this.listPhoneMessagesForConversationId.name, {
      conversationId: input.conversationId,
      sortOrder: input.sortOrder,
      ...paginationLogFields(input),
    })
    const useCase = new ListPhoneMessagesForConversationIdUseCase(
      this.phoneMessageService,
      this.phoneMessageUnsealer,
    )
    const result = await useCase.execute({
      conversationId: input.conversationId,
      sortOrder: input.sortOrder
        ? this.sortOrderTransformer.fromAPIToEntity(input.sortOrder)
        : undefined,
      limit: input.limit,
      nextToken: input.nextToken,
    })
    return this.toListPhoneMessagesResult(result)
  }

  public async deletePhoneMessages(
    input: DeletePhoneMessagesInput,
  ): Promise<PhoneMessageBatchResult> {
    this.log.debug(this.deletePhoneMessages.name, { count: input.ids.length })
    const useCase = new DeletePhoneMessagesUseCase(this.phoneMessageService)
    return await useCase.execute(input.ids)
  }

  public async updatePhoneMessages(
    input: UpdatePhoneMessagesInput,
  ): Promise<PhoneMessageBatchResult> {
    this.log.debug(this.updatePhoneMessages.name, {
      count: input.ids.length,
      seen: input.seen,
    })
    const useCase = new UpdatePhoneMessagesUseCase(this.phoneMessageService)
    return await useCase.execute({ ids: input.ids, seen: input.seen })
  }

  public async subscribeToPhoneMessages(
    subscriptionId: string,
    subscriber: PhoneMessageSubscriber,
  ): Promise<void> {
    this.log.debug(this.subscribeToPhoneMessages.name, { subscriptionId })
    const useCase = new SubscribeToPhoneMessagesUseCase(
      this.phoneMessageService,
      this.userClient,
    )
    await useCase.execute({ subscriptionId, subscriber })
  }

  public unsubscribeFromPhoneMessages(subscriptionId: string): void {
    this.log.debug(this.unsubscribeFromPhoneMessages.name, { subscriptionId })
    const useCase = new UnsubscribeFromPhoneMessagesUseCase(
      this.phoneMessageService,
    )
    useCase.execute(subscriptionId)
  }

  // MARK: Blocked phone numbers

  public async blockPhoneNumbers(
    input: BlockPhoneNumbersInput,
  ): Promise<BlockedPhoneNumberBatchResult> {
    this.log.debug(this.blockPhoneNumbers.name, {
      count: input.phoneNumbers.length,
      phoneNumberId: input.phoneNumberId,
    })
    const useCase = new BlockPhoneNumbersUseCase(
      this.blockedPhoneNumberService,
      this.blockedPhoneNumberSealer,
      this.configurationDataService,
    )
    return await useCase.execute({
      phoneNumbers: input.phoneNumbers,
      phoneNumberId: input.phoneNumberId,
    })
  }

  public async unblockPhoneNumbers(
    input: UnblockPhoneNumbersInput,
  ): Promise<BlockedPhoneNumberBatchResult> {
    this.log.debug(this.unblockPhoneNumbers.name, { count: input.ids.length })
    const useCase = new UnblockPhoneNumbersUseCase(
      this.blockedPhoneNumberService,
      this.configurationDataService,
    )
    return await useCase.execute(input.ids)
  }

  public async listBlockedPhoneNumbers(
    input?: ListBlockedPhoneNumbersInput,
  ): Promise<ListBlockedPhoneNumbersResult> {
    this.log.debug(this.listBlockedPhoneNumbers.name, {
      phoneNumberId: input?.phoneNumberId,
      ...paginationLogFields(input),
    })
    const useCase = new ListBlockedPhoneNumbersUseCase(
      this.blockedPhoneNumberService,
      this.blockedPhoneNumberSealer,
    )
    const result = await useCase.execute({
      phoneNumberId: input?.phoneNumberId,
      limit: input?.limit,
      nextToken: input?.nextToken,
    })
    return this.toListBlockedPhoneNumbersResult(result)
  }

  // MARK: Keys

  public async createSingletonKeysIfAbsent(): Promise<CreateSingletonKeysIfAbsentResult> {
    this.log.debug(this.createSingletonKeysIfAbsent.name)
    const useCase = new CreateSingletonKeysIfAbsentUseCase(
      this.deviceKeyWorker,
      this.enforceSingletonKeyPair,
    )
    const result = await useCase.execute()
    return {
      keyPair: { created: result.keyPair.created, keyId: result.keyPair.keyId },
    }
  }

  public async exportKeys(): Promise<ArrayBuffer> {
    this.log.debug(this.exportKeys.name)
    const useCase = new ExportKeysUseCase(this.deviceKeyWorker)
    return await useCase.execute()
  }

  public async importKeys(archiveData: ArrayBuffer): Promise<void> {
    this.log.debug(this.importKeys.name)
    const useCase = new ImportKeysUseCase(this.deviceKeyWorker)
    await useCase.execute(archiveData)
  }

  public async reset(): Promise<void> {
    this.log.debug(this.reset.name)
    const useCase = new ResetUseCase(this.deviceKeyWorker)
    await useCase.execute()
  }

  // MARK: Helpers

  private toListPhoneMessagesResult(
    result: ListPhoneMessagesUseCaseOutput,
  ): ListPhoneMessagesResult {
    const items = result.phoneMessages.map((message) =>
      this.phoneMessageTransformer.fromEntityToAPI(message),
    )
    if (result.failed.length === 0) {
      return {
        status: ListOperationResultStatus.Success,
        items,
        nextToken: result.nextToken,
      }
    }
    return {
      status: ListOperationResultStatus.Partial,
      items,
      failed: result.failed.map((failed) => ({
        item: this.phoneMessageTransformer.fromPartialEntityToAPI(failed.item),
        cause: failed.cause,
      })),
      nextToken: result.nextToken,
    }
  }

  private toListBlockedPhoneNumbersResult(
    result: ListBlockedPhoneNumbersUseCaseOutput,
  ): ListBlockedPhoneNumbersResult {
    const items = result.blockedPhoneNumbers.map((blockedPhoneNumber) =>
      this.blockedPhoneNumberTransformer.fromEntityToAPI(blockedPhoneNumber),
    )
    if (result.failed.length === 0) {
      return {
        status: ListOperationResultStatus.Success,
        items,
        nextToken: result.nextToken,
      }
    }
    return {
      status: ListOperationResultStatus.Partial,
      items,
      failed: result.failed.map((failed) => ({
        item: this.blockedPhoneNumberTransformer.fromPartialEntityToAPI(
          failed.item,
        ),
        cause: failed.cause,
      })),
      nextToken: result.nextToken,
    }
  }

  private toListOutput(
    result: ListPhoneNumbersOutput,
  ): ListOutput<PhoneNumber> {
    return {
      items: result.phoneNumbers.map((phoneNumber) =>
        this.phoneNumberTransformer.fromEntityToAPI(phoneNumber),
      ),
      nextToken: result.nextToken,
    }
  }
}
