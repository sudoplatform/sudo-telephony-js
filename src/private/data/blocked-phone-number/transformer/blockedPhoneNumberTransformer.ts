/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { BlockedPhoneNumber as BlockedPhoneNumberGraphQL } from '../../../../gen/graphqlTypes'
import {
  BlockedPhoneNumber,
  PartialBlockedPhoneNumber,
} from '../../../../public/typings/blockedPhoneNumber'
import {
  BlockedPhoneNumberEntity,
  PartialBlockedPhoneNumberEntity,
  SealedBlockedPhoneNumberEntity,
} from '../../../domain/entities/blocked-phone-number/blockedPhoneNumberEntity'
import { OwnerTransformer } from '../../common/transformer/ownerTransformer'
import { SealedAttributeTransformer } from '../../common/transformer/sealedAttributeTransformer'

export class BlockedPhoneNumberTransformer {
  private readonly ownerTransformer = new OwnerTransformer()
  private readonly sealedAttributeTransformer = new SealedAttributeTransformer()

  fromGraphQLToSealedEntity(
    data: BlockedPhoneNumberGraphQL,
  ): SealedBlockedPhoneNumberEntity {
    return {
      id: data.id,
      owner: data.owner,
      owners: data.owners.map((owner) =>
        this.ownerTransformer.fromGraphQLToEntity(owner),
      ),
      phoneNumberId: data.phoneNumberId ?? undefined,
      sealedValue: this.sealedAttributeTransformer.fromGraphQLToEntity(
        data.sealedValue,
      ),
      version: data.version,
      createdAt: new Date(data.createdAtEpochMs),
      updatedAt: new Date(data.updatedAtEpochMs),
    }
  }

  /**
   * Builds the readable blocked phone number from a sealed one and its unsealed number.
   */
  fromSealedToEntity(
    sealed: SealedBlockedPhoneNumberEntity,
    phoneNumber: string,
  ): BlockedPhoneNumberEntity {
    return {
      ...this.fromSealedToPartialEntity(sealed),
      phoneNumber,
    }
  }

  /**
   * Drops the sealed value of a blocked phone number that could not be unsealed.
   */
  fromSealedToPartialEntity(
    sealed: SealedBlockedPhoneNumberEntity,
  ): PartialBlockedPhoneNumberEntity {
    return {
      id: sealed.id,
      owner: sealed.owner,
      owners: sealed.owners,
      phoneNumberId: sealed.phoneNumberId,
      version: sealed.version,
      createdAt: sealed.createdAt,
      updatedAt: sealed.updatedAt,
    }
  }

  fromEntityToAPI(entity: BlockedPhoneNumberEntity): BlockedPhoneNumber {
    return {
      ...this.fromPartialEntityToAPI(entity),
      phoneNumber: entity.phoneNumber,
    }
  }

  fromPartialEntityToAPI(
    entity: PartialBlockedPhoneNumberEntity,
  ): PartialBlockedPhoneNumber {
    return {
      id: entity.id,
      owner: entity.owner,
      owners: entity.owners.map((owner) =>
        this.ownerTransformer.fromEntityToAPI(owner),
      ),
      sudoId: this.ownerTransformer.sudoIdFrom(entity.owners),
      phoneNumberId: entity.phoneNumberId,
      version: entity.version,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    }
  }
}
