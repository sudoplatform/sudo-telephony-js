/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { BlockedPhoneNumberBatchResultEntity } from '../../domain/entities/blocked-phone-number/blockedPhoneNumberEntity'
import {
  BlockPhoneNumbersInput,
  BlockedPhoneNumberService,
  ListBlockedPhoneNumbersInput,
  ListBlockedPhoneNumbersOutput,
} from '../../domain/entities/blocked-phone-number/blockedPhoneNumberService'
import { ApiClient } from '../common/apiClient'
import { SealedAttributeTransformer } from '../common/transformer/sealedAttributeTransformer'
import { BlockedPhoneNumberTransformer } from './transformer/blockedPhoneNumberTransformer'

export class DefaultBlockedPhoneNumberService implements BlockedPhoneNumberService {
  private readonly blockedPhoneNumberTransformer: BlockedPhoneNumberTransformer
  private readonly sealedAttributeTransformer: SealedAttributeTransformer

  constructor(private readonly appSync: ApiClient) {
    this.blockedPhoneNumberTransformer = new BlockedPhoneNumberTransformer()
    this.sealedAttributeTransformer = new SealedAttributeTransformer()
  }

  async block(
    input: BlockPhoneNumbersInput,
  ): Promise<BlockedPhoneNumberBatchResultEntity> {
    const result = await this.appSync.blockPhoneNumbers({
      phoneNumbers: input.phoneNumbers.map((entry) => ({
        phoneNumber: entry.phoneNumber,
        sealedValue: this.sealedAttributeTransformer.fromEntityToGraphQL(
          entry.sealedValue,
        ),
      })),
      ...(input.phoneNumberId !== undefined
        ? { phoneNumberId: input.phoneNumberId }
        : {}),
    })
    return {
      succeededIds: [...result.succeededIds],
      failedIds: [...result.failedIds],
    }
  }

  async unblock(ids: string[]): Promise<BlockedPhoneNumberBatchResultEntity> {
    const result = await this.appSync.unblockPhoneNumbers({ ids })
    return {
      succeededIds: [...result.succeededIds],
      failedIds: [...result.failedIds],
    }
  }

  async list(
    input?: ListBlockedPhoneNumbersInput,
  ): Promise<ListBlockedPhoneNumbersOutput> {
    const result = await this.appSync.listBlockedPhoneNumbers({
      phoneNumberId: input?.phoneNumberId,
      limit: input?.limit,
      nextToken: input?.nextToken,
    })
    return {
      blockedPhoneNumbers: result.items.map((item) =>
        this.blockedPhoneNumberTransformer.fromGraphQLToSealedEntity(item),
      ),
      nextToken: result.nextToken ?? undefined,
    }
  }
}
