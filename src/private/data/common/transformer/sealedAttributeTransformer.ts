/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  SealedAttribute,
  SealedAttributeInput,
} from '../../../../gen/graphqlTypes'
import { SealedAttributeEntity } from '../../../domain/entities/common/sealedAttributeEntity'

export class SealedAttributeTransformer {
  fromGraphQLToEntity(data: SealedAttribute): SealedAttributeEntity {
    return {
      algorithm: data.algorithm,
      keyId: data.keyId,
      plainTextType: data.plainTextType,
      base64EncodedSealedData: data.base64EncodedSealedData,
    }
  }

  fromEntityToGraphQL(entity: SealedAttributeEntity): SealedAttributeInput {
    return {
      algorithm: entity.algorithm,
      keyId: entity.keyId,
      plainTextType: entity.plainTextType,
      base64EncodedSealedData: entity.base64EncodedSealedData,
    }
  }
}
