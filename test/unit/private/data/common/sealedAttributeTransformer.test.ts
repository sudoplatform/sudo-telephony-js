/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { SealedAttributeTransformer } from '../../../../../src/private/data/common/transformer/sealedAttributeTransformer'
import { EntityDataFactory } from '../../../../data-factory/entity'
import { GraphQLDataFactory } from '../../../../data-factory/graphQL'

describe('SealedAttributeTransformer Test Suite', () => {
  const instanceUnderTest = new SealedAttributeTransformer()

  describe('fromGraphQLToEntity', () => {
    it('transforms a sealed attribute successfully', () => {
      expect(
        instanceUnderTest.fromGraphQLToEntity(
          GraphQLDataFactory.blockedPhoneNumber.sealedValue,
        ),
      ).toStrictEqual(EntityDataFactory.sealedAttribute)
    })
  })

  describe('fromEntityToGraphQL', () => {
    it('transforms a sealed attribute successfully', () => {
      expect(
        instanceUnderTest.fromEntityToGraphQL(
          EntityDataFactory.sealedAttribute,
        ),
      ).toStrictEqual(GraphQLDataFactory.blockedPhoneNumber.sealedValue)
    })
  })
})
