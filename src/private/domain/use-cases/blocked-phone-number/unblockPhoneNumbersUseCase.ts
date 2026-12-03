/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */
import { DefaultLogger, Logger } from '@sudoplatform/sudo-common'
import chunk from 'lodash/chunk.js'
import { BlockedPhoneNumberBatchResultEntity } from '../../entities/blocked-phone-number/blockedPhoneNumberEntity'
import { BlockedPhoneNumberService } from '../../entities/blocked-phone-number/blockedPhoneNumberService'
import { ConfigurationDataService } from '../../entities/configuration/configurationDataService'

/**
 * Application business logic for removing a batch of the user's blocks. The IDs are sent in
 * requests of at most the configured unblock limit, one after another.
 */
export class UnblockPhoneNumbersUseCase {
  private readonly log: Logger

  public constructor(
    private readonly blockedPhoneNumberService: BlockedPhoneNumberService,
    private readonly configurationDataService: ConfigurationDataService,
  ) {
    this.log = new DefaultLogger(this.constructor.name)
  }

  async execute(ids: string[]): Promise<BlockedPhoneNumberBatchResultEntity> {
    this.log.debug(this.constructor.name, { count: ids.length })
    const result: BlockedPhoneNumberBatchResultEntity = {
      succeededIds: [],
      failedIds: [],
    }
    if (ids.length === 0) {
      return result
    }
    const { unblockPhoneNumbersLimit } =
      await this.configurationDataService.getConfigurationData()
    for (const chunkIds of chunk(ids, unblockPhoneNumbersLimit)) {
      const batch = await this.blockedPhoneNumberService.unblock(chunkIds)
      result.succeededIds.push(...batch.succeededIds)
      result.failedIds.push(...batch.failedIds)
    }
    return result
  }
}
