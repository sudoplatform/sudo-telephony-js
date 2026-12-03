/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { BlockedPhoneNumberTransformer } from '../../../../../../src/private/data/blocked-phone-number/transformer/blockedPhoneNumberTransformer'
import { APIDataFactory } from '../../../../../data-factory/api'
import { EntityDataFactory } from '../../../../../data-factory/entity'
import { GraphQLDataFactory } from '../../../../../data-factory/graphQL'

describe('BlockedPhoneNumberTransformer Test Suite', () => {
  const instanceUnderTest = new BlockedPhoneNumberTransformer()

  describe('fromGraphQLToSealedEntity', () => {
    it('transforms a block of every phone number successfully', () => {
      expect(
        instanceUnderTest.fromGraphQLToSealedEntity(
          GraphQLDataFactory.blockedPhoneNumber,
        ),
      ).toStrictEqual(EntityDataFactory.sealedBlockedPhoneNumber)
    })

    it('transforms a block of one phone number successfully', () => {
      expect(
        instanceUnderTest.fromGraphQLToSealedEntity(
          GraphQLDataFactory.blockedPhoneNumberForPhoneNumber,
        ),
      ).toStrictEqual(EntityDataFactory.sealedBlockedPhoneNumberForPhoneNumber)
    })
  })

  describe('fromSealedToEntity', () => {
    it('replaces the sealed value with the unsealed number', () => {
      expect(
        instanceUnderTest.fromSealedToEntity(
          EntityDataFactory.sealedBlockedPhoneNumber,
          '+14155550199',
        ),
      ).toStrictEqual(EntityDataFactory.blockedPhoneNumber)
    })
  })

  describe('fromSealedToPartialEntity', () => {
    it('drops the sealed value', () => {
      expect(
        instanceUnderTest.fromSealedToPartialEntity(
          EntityDataFactory.sealedBlockedPhoneNumber,
        ),
      ).toStrictEqual(EntityDataFactory.partialBlockedPhoneNumber)
    })
  })

  describe('fromEntityToAPI', () => {
    it('transforms a block of every phone number successfully', () => {
      expect(
        instanceUnderTest.fromEntityToAPI(EntityDataFactory.blockedPhoneNumber),
      ).toStrictEqual(APIDataFactory.blockedPhoneNumber)
    })

    it('derives sudoId for a block of one phone number', () => {
      expect(
        instanceUnderTest.fromEntityToAPI(
          EntityDataFactory.blockedPhoneNumberForPhoneNumber,
        ),
      ).toStrictEqual(APIDataFactory.blockedPhoneNumberForPhoneNumber)
    })
  })

  describe('fromPartialEntityToAPI', () => {
    it('transforms a partial block successfully', () => {
      expect(
        instanceUnderTest.fromPartialEntityToAPI(
          EntityDataFactory.partialBlockedPhoneNumber,
        ),
      ).toStrictEqual(APIDataFactory.partialBlockedPhoneNumber)
    })

    it('transforms a partial block of one phone number successfully', () => {
      expect(
        instanceUnderTest.fromPartialEntityToAPI(
          EntityDataFactory.partialBlockedPhoneNumberForPhoneNumber,
        ),
      ).toStrictEqual(APIDataFactory.partialBlockedPhoneNumberForPhoneNumber)
    })
  })
})
