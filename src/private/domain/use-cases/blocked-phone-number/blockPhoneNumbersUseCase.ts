/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */
import { DefaultLogger, Logger } from '@sudoplatform/sudo-common'
import chunk from 'lodash/chunk.js'
import { BlockedPhoneNumberBatchResultEntity } from '../../entities/blocked-phone-number/blockedPhoneNumberEntity'
import { BlockedPhoneNumberSealer } from '../../entities/blocked-phone-number/blockedPhoneNumberSealer'
import {
  BlockPhoneNumberInput,
  BlockedPhoneNumberService,
} from '../../entities/blocked-phone-number/blockedPhoneNumberService'
import { ConfigurationDataService } from '../../entities/configuration/configurationDataService'

/**
 * Input for `BlockPhoneNumbersUseCase`.
 *
 * @interface BlockPhoneNumbersUseCaseInput
 * @property {string[]} phoneNumbers The numbers to block.
 * @property {string} phoneNumberId Unique identifier of the phone number to block the numbers
 *  for. Undefined to block them for every phone number of the user.
 */
export interface BlockPhoneNumbersUseCaseInput {
  phoneNumbers: string[]
  phoneNumberId?: string
}

/**
 * Application business logic for blocking numbers. The numbers are sealed with the user's
 * symmetric key and sent in requests of at most the configured block limit, one after another.
 */
export class BlockPhoneNumbersUseCase {
  private readonly log: Logger

  public constructor(
    private readonly blockedPhoneNumberService: BlockedPhoneNumberService,
    private readonly blockedPhoneNumberSealer: BlockedPhoneNumberSealer,
    private readonly configurationDataService: ConfigurationDataService,
  ) {
    this.log = new DefaultLogger(this.constructor.name)
  }

  async execute(
    input: BlockPhoneNumbersUseCaseInput,
  ): Promise<BlockedPhoneNumberBatchResultEntity> {
    this.log.debug(this.constructor.name, {
      count: input.phoneNumbers.length,
      phoneNumberId: input.phoneNumberId,
    })
    const result: BlockedPhoneNumberBatchResultEntity = {
      succeededIds: [],
      failedIds: [],
    }
    if (input.phoneNumbers.length === 0) {
      return result
    }
    const { blockPhoneNumbersLimit } =
      await this.configurationDataService.getConfigurationData()
    const sealedValues = await this.blockedPhoneNumberSealer.seal(
      input.phoneNumbers,
    )
    const entries: BlockPhoneNumberInput[] = input.phoneNumbers.map(
      (phoneNumber, index) => ({
        phoneNumber,
        sealedValue: sealedValues[index],
      }),
    )
    for (const phoneNumbers of chunk(entries, blockPhoneNumbersLimit)) {
      const batch = await this.blockedPhoneNumberService.block({
        phoneNumbers,
        ...(input.phoneNumberId !== undefined && {
          phoneNumberId: input.phoneNumberId,
        }),
      })
      result.succeededIds.push(...batch.succeededIds)
      result.failedIds.push(...batch.failedIds)
    }
    return result
  }
}
