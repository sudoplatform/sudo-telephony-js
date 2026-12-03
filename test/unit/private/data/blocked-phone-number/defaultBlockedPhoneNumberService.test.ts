/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import { anything, capture, instance, mock, reset, when } from 'ts-mockito'
import { DefaultBlockedPhoneNumberService } from '../../../../../src/private/data/blocked-phone-number/defaultBlockedPhoneNumberService'
import { ApiClient } from '../../../../../src/private/data/common/apiClient'
import { EntityDataFactory } from '../../../../data-factory/entity'
import { GraphQLDataFactory } from '../../../../data-factory/graphQL'

describe('DefaultBlockedPhoneNumberService Test Suite', () => {
  const mockAppSync = mock<ApiClient>()
  let instanceUnderTest: DefaultBlockedPhoneNumberService

  beforeEach(() => {
    reset(mockAppSync)
    instanceUnderTest = new DefaultBlockedPhoneNumberService(
      instance(mockAppSync),
    )
  })

  describe('block', () => {
    beforeEach(() => {
      when(mockAppSync.blockPhoneNumbers(anything())).thenResolve({
        succeededIds: ['a'],
        failedIds: ['b'],
      })
    })

    it('blocks for every phone number when no phoneNumberId is given', async () => {
      await expect(
        instanceUnderTest.block({
          phoneNumbers: [
            {
              phoneNumber: '+14155550199',
              sealedValue: EntityDataFactory.sealedAttribute,
            },
          ],
        }),
      ).resolves.toStrictEqual({ succeededIds: ['a'], failedIds: ['b'] })

      const [args] = capture(mockAppSync.blockPhoneNumbers).first()
      expect(args).toStrictEqual<typeof args>({
        phoneNumbers: [
          {
            phoneNumber: '+14155550199',
            sealedValue: GraphQLDataFactory.blockedPhoneNumber.sealedValue,
          },
        ],
      })
    })

    it('passes the phoneNumberId when given', async () => {
      await instanceUnderTest.block({
        phoneNumbers: [
          {
            phoneNumber: '+14155550199',
            sealedValue: EntityDataFactory.sealedAttribute,
          },
        ],
        phoneNumberId: 'testPhoneNumberId',
      })

      const [args] = capture(mockAppSync.blockPhoneNumbers).first()
      expect(args).toStrictEqual<typeof args>({
        phoneNumbers: [
          {
            phoneNumber: '+14155550199',
            sealedValue: GraphQLDataFactory.blockedPhoneNumber.sealedValue,
          },
        ],
        phoneNumberId: 'testPhoneNumberId',
      })
    })
  })

  describe('unblock', () => {
    it('passes the IDs and returns the batch result', async () => {
      when(mockAppSync.unblockPhoneNumbers(anything())).thenResolve({
        succeededIds: ['a'],
        failedIds: ['b'],
      })

      await expect(
        instanceUnderTest.unblock(['a', 'b']),
      ).resolves.toStrictEqual({ succeededIds: ['a'], failedIds: ['b'] })

      const [args] = capture(mockAppSync.unblockPhoneNumbers).first()
      expect(args).toStrictEqual<typeof args>({ ids: ['a', 'b'] })
    })
  })

  describe('list', () => {
    it('passes the input and returns the transformed page', async () => {
      when(mockAppSync.listBlockedPhoneNumbers(anything())).thenResolve({
        items: [
          GraphQLDataFactory.blockedPhoneNumber,
          GraphQLDataFactory.blockedPhoneNumberForPhoneNumber,
        ],
        nextToken: 'next',
      })

      const result = await instanceUnderTest.list({
        phoneNumberId: 'testPhoneNumberId',
        limit: 2,
        nextToken: 'token',
      })

      expect(result).toStrictEqual({
        blockedPhoneNumbers: [
          EntityDataFactory.sealedBlockedPhoneNumber,
          EntityDataFactory.sealedBlockedPhoneNumberForPhoneNumber,
        ],
        nextToken: 'next',
      })
      const [args] = capture(mockAppSync.listBlockedPhoneNumbers).first()
      expect(args).toStrictEqual<typeof args>({
        phoneNumberId: 'testPhoneNumberId',
        limit: 2,
        nextToken: 'token',
      })
    })

    it('maps a null nextToken to undefined when listing without input', async () => {
      when(mockAppSync.listBlockedPhoneNumbers(anything())).thenResolve({
        items: [],
        nextToken: null,
      })

      await expect(instanceUnderTest.list()).resolves.toStrictEqual({
        blockedPhoneNumbers: [],
        nextToken: undefined,
      })
      const [args] = capture(mockAppSync.listBlockedPhoneNumbers).first()
      expect(args).toStrictEqual<typeof args>({
        phoneNumberId: undefined,
        limit: undefined,
        nextToken: undefined,
      })
    })
  })
})
