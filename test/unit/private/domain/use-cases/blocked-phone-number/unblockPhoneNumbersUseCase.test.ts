/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  anything,
  capture,
  instance,
  mock,
  reset,
  verify,
  when,
} from 'ts-mockito'
import { BlockedPhoneNumberService } from '../../../../../../src/private/domain/entities/blocked-phone-number/blockedPhoneNumberService'
import { ConfigurationDataService } from '../../../../../../src/private/domain/entities/configuration/configurationDataService'
import { UnblockPhoneNumbersUseCase } from '../../../../../../src/private/domain/use-cases/blocked-phone-number/unblockPhoneNumbersUseCase'
import { EntityDataFactory } from '../../../../../data-factory/entity'

describe('UnblockPhoneNumbersUseCase Test Suite', () => {
  const mockBlockedPhoneNumberService = mock<BlockedPhoneNumberService>()
  const mockConfigurationDataService = mock<ConfigurationDataService>()

  const idsOf = (count: number) =>
    Array.from({ length: count }, (_, index) => `id-${index}`)

  let instanceUnderTest: UnblockPhoneNumbersUseCase

  beforeEach(() => {
    reset(mockBlockedPhoneNumberService)
    reset(mockConfigurationDataService)
    instanceUnderTest = new UnblockPhoneNumbersUseCase(
      instance(mockBlockedPhoneNumberService),
      instance(mockConfigurationDataService),
    )
    when(mockConfigurationDataService.getConfigurationData()).thenResolve({
      ...EntityDataFactory.configurationData,
      unblockPhoneNumbersLimit: 100,
    })
  })

  describe('execute', () => {
    it('sends a list longer than the limit as several requests and merges the results', async () => {
      const ids = idsOf(101)
      when(mockBlockedPhoneNumberService.unblock(anything())).thenCall(
        (chunkIds: string[]) =>
          Promise.resolve({ succeededIds: chunkIds, failedIds: [] }),
      )

      await expect(instanceUnderTest.execute(ids)).resolves.toStrictEqual({
        succeededIds: ids,
        failedIds: [],
      })

      verify(mockConfigurationDataService.getConfigurationData()).once()
      verify(mockBlockedPhoneNumberService.unblock(anything())).twice()
      const [first] = capture(mockBlockedPhoneNumberService.unblock).first()
      const [second] = capture(mockBlockedPhoneNumberService.unblock).second()
      expect(first).toStrictEqual(ids.slice(0, 100))
      expect(second).toStrictEqual(ids.slice(100))
    })

    it('concatenates failed IDs of every request in order', async () => {
      when(mockBlockedPhoneNumberService.unblock(anything()))
        .thenResolve({ succeededIds: ['a'], failedIds: ['b'] })
        .thenResolve({ succeededIds: ['c'], failedIds: ['d'] })

      await expect(
        instanceUnderTest.execute(idsOf(101)),
      ).resolves.toStrictEqual({
        succeededIds: ['a', 'c'],
        failedIds: ['b', 'd'],
      })
    })

    it('returns an empty result for an empty list without any call', async () => {
      await expect(instanceUnderTest.execute([])).resolves.toStrictEqual({
        succeededIds: [],
        failedIds: [],
      })

      verify(mockConfigurationDataService.getConfigurationData()).never()
      verify(mockBlockedPhoneNumberService.unblock(anything())).never()
    })

    it('throws the error of a later request after the earlier ones were sent', async () => {
      const error = new Error('unblock failed')
      when(mockBlockedPhoneNumberService.unblock(anything()))
        .thenResolve({ succeededIds: ['a'], failedIds: [] })
        .thenReject(error)

      await expect(instanceUnderTest.execute(idsOf(101))).rejects.toBe(error)

      verify(mockBlockedPhoneNumberService.unblock(anything())).twice()
    })
  })
})
