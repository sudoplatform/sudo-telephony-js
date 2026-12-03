/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { FatalError } from '@sudoplatform/sudo-common'
import { ConfigurationDataEntity } from '../../domain/entities/configuration/configurationDataEntity'
import { ConfigurationDataService } from '../../domain/entities/configuration/configurationDataService'
import { ApiClient } from '../common/apiClient'
import { ConfigurationDataTransformer } from './transformer/configurationDataTransformer'

/**
 * Limits the SDK and its callers use to split a list into requests. Each must be at least 1, or a list
 * could never be sent.
 */
const BATCH_LIMITS = [
  'blockPhoneNumbersLimit',
  'unblockPhoneNumbersLimit',
  'deletePhoneMessagesLimit',
  'updatePhoneMessagesLimit',
] as const

export class DefaultConfigurationDataService implements ConfigurationDataService {
  private readonly configurationDataTransformer: ConfigurationDataTransformer

  constructor(private readonly appSync: ApiClient) {
    this.configurationDataTransformer = new ConfigurationDataTransformer()
  }

  async getConfigurationData(): Promise<ConfigurationDataEntity> {
    const result = await this.appSync.getTelephonyConfig()
    const configurationData =
      this.configurationDataTransformer.fromGraphQLToEntity(result)
    for (const limit of BATCH_LIMITS) {
      const value = configurationData[limit]
      if (!Number.isInteger(value) || value < 1) {
        throw new FatalError(
          `The service returned ${limit} ${value}, which is not a positive integer`,
        )
      }
    }
    return configurationData
  }
}
