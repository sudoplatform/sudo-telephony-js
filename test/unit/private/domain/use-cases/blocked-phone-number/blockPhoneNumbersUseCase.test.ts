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
import { BlockedPhoneNumberSealer } from '../../../../../../src/private/domain/entities/blocked-phone-number/blockedPhoneNumberSealer'
import { BlockedPhoneNumberService } from '../../../../../../src/private/domain/entities/blocked-phone-number/blockedPhoneNumberService'
import { SealedAttributeEntity } from '../../../../../../src/private/domain/entities/common/sealedAttributeEntity'
import { ConfigurationDataService } from '../../../../../../src/private/domain/entities/configuration/configurationDataService'
import { BlockPhoneNumbersUseCase } from '../../../../../../src/private/domain/use-cases/blocked-phone-number/blockPhoneNumbersUseCase'
import { EntityDataFactory } from '../../../../../data-factory/entity'

describe('BlockPhoneNumbersUseCase Test Suite', () => {
  const mockBlockedPhoneNumberService = mock<BlockedPhoneNumberService>()
  const mockBlockedPhoneNumberSealer = mock<BlockedPhoneNumberSealer>()
  const mockConfigurationDataService = mock<ConfigurationDataService>()

  const phoneNumbersOf = (count: number) =>
    Array.from(
      { length: count },
      (_, index) => `+1415555${String(index).padStart(4, '0')}`,
    )
  const sealedValueOf = (phoneNumber: string): SealedAttributeEntity => ({
    ...EntityDataFactory.sealedAttribute,
    base64EncodedSealedData: `sealed-${phoneNumber}`,
  })

  let instanceUnderTest: BlockPhoneNumbersUseCase

  beforeEach(() => {
    reset(mockBlockedPhoneNumberService)
    reset(mockBlockedPhoneNumberSealer)
    reset(mockConfigurationDataService)
    instanceUnderTest = new BlockPhoneNumbersUseCase(
      instance(mockBlockedPhoneNumberService),
      instance(mockBlockedPhoneNumberSealer),
      instance(mockConfigurationDataService),
    )
    when(mockConfigurationDataService.getConfigurationData()).thenResolve({
      ...EntityDataFactory.configurationData,
      blockPhoneNumbersLimit: 100,
    })
    when(mockBlockedPhoneNumberSealer.seal(anything())).thenCall(
      (phoneNumbers: string[]) =>
        Promise.resolve(phoneNumbers.map(sealedValueOf)),
    )
  })

  describe('execute', () => {
    it('sends a list longer than the limit as several requests with aligned sealed values', async () => {
      const phoneNumbers = phoneNumbersOf(250)
      when(mockBlockedPhoneNumberService.block(anything())).thenCall(
        (input: { phoneNumbers: { phoneNumber: string }[] }) =>
          Promise.resolve({
            succeededIds: input.phoneNumbers.map(
              ({ phoneNumber }) => `id-${phoneNumber}`,
            ),
            failedIds: [],
          }),
      )

      const result = await instanceUnderTest.execute({
        phoneNumbers,
        phoneNumberId: 'testPhoneNumberId',
      })

      expect(result).toStrictEqual({
        succeededIds: phoneNumbers.map((phoneNumber) => `id-${phoneNumber}`),
        failedIds: [],
      })
      verify(mockBlockedPhoneNumberService.block(anything())).times(3)
      const expectedChunks = [
        phoneNumbers.slice(0, 100),
        phoneNumbers.slice(100, 200),
        phoneNumbers.slice(200),
      ]
      const inputs = expectedChunks.map(
        (_, call) =>
          capture(mockBlockedPhoneNumberService.block).byCallIndex(call)[0],
      )
      expect(inputs.map((input) => input.phoneNumbers.length)).toStrictEqual([
        100, 100, 50,
      ])
      expectedChunks.forEach((chunkNumbers, call) => {
        expect(inputs[call]).toStrictEqual<(typeof inputs)[number]>({
          phoneNumbers: chunkNumbers.map((phoneNumber) => ({
            phoneNumber,
            sealedValue: sealedValueOf(phoneNumber),
          })),
          phoneNumberId: 'testPhoneNumberId',
        })
      })
    })

    it('seals every number in one call after reading the configuration', async () => {
      const phoneNumbers = phoneNumbersOf(250)
      when(mockBlockedPhoneNumberService.block(anything())).thenResolve({
        succeededIds: [],
        failedIds: [],
      })

      await instanceUnderTest.execute({ phoneNumbers })

      verify(mockConfigurationDataService.getConfigurationData()).once()
      verify(mockBlockedPhoneNumberSealer.seal(anything())).once()
      const [sealed] = capture(mockBlockedPhoneNumberSealer.seal).first()
      expect(sealed).toStrictEqual(phoneNumbers)
      verify(mockConfigurationDataService.getConfigurationData()).calledBefore(
        mockBlockedPhoneNumberSealer.seal(anything()),
      )
      verify(mockBlockedPhoneNumberSealer.seal(anything())).calledBefore(
        mockBlockedPhoneNumberService.block(anything()),
      )
    })

    it('concatenates succeeded and failed IDs of every request in order', async () => {
      when(mockBlockedPhoneNumberService.block(anything()))
        .thenResolve({ succeededIds: ['a', 'b'], failedIds: ['c'] })
        .thenResolve({ succeededIds: ['d'], failedIds: [] })
        .thenResolve({ succeededIds: [], failedIds: ['e', 'f'] })

      const result = await instanceUnderTest.execute({
        phoneNumbers: phoneNumbersOf(250),
      })

      expect(result).toStrictEqual({
        succeededIds: ['a', 'b', 'd'],
        failedIds: ['c', 'e', 'f'],
      })
    })

    it('omits phoneNumberId when blocking for every phone number', async () => {
      when(mockBlockedPhoneNumberService.block(anything())).thenResolve({
        succeededIds: ['a'],
        failedIds: [],
      })

      await instanceUnderTest.execute({ phoneNumbers: ['+14155550100'] })

      const [input] = capture(mockBlockedPhoneNumberService.block).first()
      expect(input).toStrictEqual<typeof input>({
        phoneNumbers: [
          {
            phoneNumber: '+14155550100',
            sealedValue: sealedValueOf('+14155550100'),
          },
        ],
      })
      expect(input).not.toHaveProperty('phoneNumberId')
    })

    it('returns an empty result for an empty list without any call', async () => {
      await expect(
        instanceUnderTest.execute({
          phoneNumbers: [],
          phoneNumberId: 'testPhoneNumberId',
        }),
      ).resolves.toStrictEqual({ succeededIds: [], failedIds: [] })

      verify(mockConfigurationDataService.getConfigurationData()).never()
      verify(mockBlockedPhoneNumberSealer.seal(anything())).never()
      verify(mockBlockedPhoneNumberService.block(anything())).never()
    })

    it('throws the error of a later request after the earlier ones were sent', async () => {
      const error = new Error('block failed')
      when(mockBlockedPhoneNumberService.block(anything()))
        .thenResolve({ succeededIds: ['a'], failedIds: [] })
        .thenReject(error)

      await expect(
        instanceUnderTest.execute({ phoneNumbers: phoneNumbersOf(250) }),
      ).rejects.toBe(error)

      verify(mockBlockedPhoneNumberService.block(anything())).twice()
    })

    it('throws a sealing error without sending a request', async () => {
      const error = new Error('seal failed')
      when(mockBlockedPhoneNumberSealer.seal(anything())).thenReject(error)

      await expect(
        instanceUnderTest.execute({ phoneNumbers: phoneNumbersOf(1) }),
      ).rejects.toBe(error)

      verify(mockBlockedPhoneNumberService.block(anything())).never()
    })
  })
})
