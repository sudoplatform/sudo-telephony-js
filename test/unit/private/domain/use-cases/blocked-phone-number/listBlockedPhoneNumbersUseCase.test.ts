/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */
import { anything, capture, instance, mock, reset, when } from 'ts-mockito'
import { BlockedPhoneNumberSealer } from '../../../../../../src/private/domain/entities/blocked-phone-number/blockedPhoneNumberSealer'
import { BlockedPhoneNumberService } from '../../../../../../src/private/domain/entities/blocked-phone-number/blockedPhoneNumberService'
import { ListBlockedPhoneNumbersUseCase } from '../../../../../../src/private/domain/use-cases/blocked-phone-number/listBlockedPhoneNumbersUseCase'
import { UnsealingFailedError } from '../../../../../../src/public'
import { EntityDataFactory } from '../../../../../data-factory/entity'

describe('ListBlockedPhoneNumbersUseCase Test Suite', () => {
  const mockBlockedPhoneNumberService = mock<BlockedPhoneNumberService>()
  const mockBlockedPhoneNumberSealer = mock<BlockedPhoneNumberSealer>()

  let instanceUnderTest: ListBlockedPhoneNumbersUseCase

  beforeEach(() => {
    reset(mockBlockedPhoneNumberService)
    reset(mockBlockedPhoneNumberSealer)
    instanceUnderTest = new ListBlockedPhoneNumbersUseCase(
      instance(mockBlockedPhoneNumberService),
      instance(mockBlockedPhoneNumberSealer),
    )
    when(mockBlockedPhoneNumberService.list(anything())).thenResolve({
      blockedPhoneNumbers: [
        EntityDataFactory.sealedBlockedPhoneNumber,
        EntityDataFactory.sealedBlockedPhoneNumberForPhoneNumber,
      ],
      nextToken: 'next',
    })
  })

  describe('execute', () => {
    it('lists and unseals the page', async () => {
      const failed = [
        {
          item: EntityDataFactory.partialBlockedPhoneNumberForPhoneNumber,
          cause: new UnsealingFailedError(),
        },
      ]
      when(mockBlockedPhoneNumberSealer.unseal(anything())).thenResolve({
        unsealed: [EntityDataFactory.blockedPhoneNumber],
        failed,
      })

      const result = await instanceUnderTest.execute({
        phoneNumberId: 'testPhoneNumberId',
        limit: 2,
        nextToken: 'token',
      })

      expect(result).toStrictEqual({
        blockedPhoneNumbers: [EntityDataFactory.blockedPhoneNumber],
        failed,
        nextToken: 'next',
      })
      const [listArgs] = capture(mockBlockedPhoneNumberService.list).first()
      expect(listArgs).toStrictEqual<typeof listArgs>({
        phoneNumberId: 'testPhoneNumberId',
        limit: 2,
        nextToken: 'token',
      })
      const [sealed] = capture(mockBlockedPhoneNumberSealer.unseal).first()
      expect(sealed).toStrictEqual([
        EntityDataFactory.sealedBlockedPhoneNumber,
        EntityDataFactory.sealedBlockedPhoneNumberForPhoneNumber,
      ])
    })

    it('passes an empty input as undefined fields', async () => {
      when(mockBlockedPhoneNumberSealer.unseal(anything())).thenResolve({
        unsealed: [],
        failed: [],
      })

      await instanceUnderTest.execute({})

      const [listArgs] = capture(mockBlockedPhoneNumberService.list).first()
      expect(listArgs).toStrictEqual<typeof listArgs>({
        phoneNumberId: undefined,
        limit: undefined,
        nextToken: undefined,
      })
    })

    it('throws a service error', async () => {
      const error = new Error('list failed')
      when(mockBlockedPhoneNumberService.list(anything())).thenReject(error)

      await expect(instanceUnderTest.execute({})).rejects.toBe(error)
    })
  })
})
