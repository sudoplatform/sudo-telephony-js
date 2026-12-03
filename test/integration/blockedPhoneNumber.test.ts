/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  DefaultLogger,
  ListOperationResultStatus,
} from '@sudoplatform/sudo-common'
import { v4 } from 'uuid'
import { PrivateSudoTelephonyClientOptions } from '../../src/private/data/common/privateSudoTelephonyClientOptions'
import {
  BlockedPhoneNumber,
  DefaultSudoTelephonyClient,
  ListBlockedPhoneNumbersInput,
  PartialBlockedPhoneNumber,
  PhoneNumberNotFoundError,
  SudoTelephonyClient,
  UnsealingFailedError,
} from '../../src/public'
import { PhoneNumberTestHelper } from './util/phoneNumbers'
import {
  SetupTelephonyClientOutput,
  newTelephonyKeyManager,
  setupTelephonyClient,
  teardownTelephonyClient,
} from './util/telephonyClientLifecycle'

describe('BlockedPhoneNumber Test Suite', () => {
  const log = new DefaultLogger('BlockedPhoneNumberIntegrationTests')

  let setup: SetupTelephonyClientOutput
  let instanceUnderTest: SudoTelephonyClient
  let helper: PhoneNumberTestHelper
  const blockedIds = new Set<string>()
  const usedNumbers = new Set<string>()

  /** Numbers in the 555 range that this run has not used yet. */
  const testNumbers = (count: number): string[] => {
    const numbers: string[] = []
    while (numbers.length < count) {
      const suffix = String(Math.floor(Math.random() * 10_000)).padStart(4, '0')
      const phoneNumber = `+1415555${suffix}`
      if (!usedNumbers.has(phoneNumber)) {
        usedNumbers.add(phoneNumber)
        numbers.push(phoneNumber)
      }
    }
    return numbers
  }

  /** A second client for the same user, with its own key store, as on another device. */
  const newDevice = (): SudoTelephonyClient => {
    const options: PrivateSudoTelephonyClientOptions = {
      sudoUserClient: setup.userClient,
      apiClient: setup.apiClient,
      sudoKeyManager: newTelephonyKeyManager(),
    }
    return new DefaultSudoTelephonyClient(options)
  }

  const block = async (
    phoneNumbers: string[],
    phoneNumberId?: string,
  ): Promise<string[]> => {
    const result = await instanceUnderTest.blockPhoneNumbers({
      phoneNumbers,
      phoneNumberId,
    })
    result.succeededIds.forEach((id) => blockedIds.add(id))
    expect(result.failedIds).toStrictEqual([])
    return result.succeededIds
  }

  /** Reads one page, failing the test if the SDK reports a failed list. */
  const listPage = async (
    client: SudoTelephonyClient,
    input?: ListBlockedPhoneNumbersInput,
  ) => {
    const page = await client.listBlockedPhoneNumbers(input)
    if (page.status === ListOperationResultStatus.Failure) {
      throw page.cause
    }
    return page
  }

  /** Reads every page of the list. */
  const listAll = async (
    client: SudoTelephonyClient,
    input: ListBlockedPhoneNumbersInput = {},
  ): Promise<{
    items: BlockedPhoneNumber[]
    failed: PartialBlockedPhoneNumber[]
    failedCauses: Error[]
  }> => {
    const items: BlockedPhoneNumber[] = []
    const failed: PartialBlockedPhoneNumber[] = []
    const failedCauses: Error[] = []
    let nextToken: string | undefined
    do {
      const page = await listPage(client, { ...input, nextToken })
      items.push(...page.items)
      if (page.status === ListOperationResultStatus.Partial) {
        failed.push(...page.failed.map(({ item }) => item))
        failedCauses.push(...page.failed.map(({ cause }) => cause))
      }
      nextToken = page.nextToken
    } while (nextToken)
    return { items, failed, failedCauses }
  }

  beforeAll(async () => {
    setup = await setupTelephonyClient(log)
    instanceUnderTest = setup.telephonyClient
    helper = new PhoneNumberTestHelper(
      instanceUnderTest,
      setup.profilesClient,
      log,
    )
  })

  afterEach(async () => {
    try {
      await instanceUnderTest.unblockPhoneNumbers({ ids: [...blockedIds] })
    } catch (err) {
      log.error('failed to unblock', { err })
    }
    blockedIds.clear()
    await helper.cleanUp()
  })

  afterAll(async () => {
    await teardownTelephonyClient(setup, log)
  })

  it('blocks numbers for every phone number and lists them unsealed', async () => {
    const phoneNumbers = testNumbers(2)

    const ids = await block(phoneNumbers)

    expect(ids).toHaveLength(2)
    const { items, failed } = await listAll(instanceUnderTest)
    expect(failed).toStrictEqual([])
    expect(items.map(({ id }) => id).sort()).toStrictEqual([...ids].sort())
    for (const [index, id] of ids.entries()) {
      const item = items.find((blocked) => blocked.id === id)
      expect(item?.phoneNumber).toBe(phoneNumbers[index])
      expect(item?.phoneNumberId).toBeUndefined()
      expect(item?.sudoId).toBeUndefined()
      expect(item?.owner).toBe(setup.owner)
    }
  })

  it('returns the same IDs when the numbers are blocked again', async () => {
    const phoneNumbers = testNumbers(2)
    const ids = await block(phoneNumbers)

    await expect(block(phoneNumbers)).resolves.toStrictEqual(ids)
  })

  it('unblocks numbers, and repeating the unblock still succeeds', async () => {
    const ids = await block(testNumbers(2))

    await expect(
      instanceUnderTest.unblockPhoneNumbers({ ids }),
    ).resolves.toStrictEqual({ succeededIds: ids, failedIds: [] })
    await expect(
      instanceUnderTest.unblockPhoneNumbers({ ids }),
    ).resolves.toStrictEqual({ succeededIds: ids, failedIds: [] })
    const { items } = await listAll(instanceUnderTest)
    expect(items.filter(({ id }) => ids.includes(id))).toStrictEqual([])
  })

  it('splits a list longer than the block limit into several requests', async () => {
    const { blockPhoneNumbersLimit } =
      await instanceUnderTest.getConfigurationData()
    const phoneNumbers = testNumbers(blockPhoneNumbersLimit + 5)

    const ids = await block(phoneNumbers)

    expect(ids).toHaveLength(blockPhoneNumbersLimit + 5)
    expect(new Set(ids).size).toBe(blockPhoneNumbersLimit + 5)
  })

  it('pages through the list', async () => {
    const ids = await block(testNumbers(2))

    const first = await listPage(instanceUnderTest, { limit: 1 })
    expect(first.items).toHaveLength(1)
    expect(first.nextToken).toBeDefined()
    const second = await listPage(instanceUnderTest, {
      limit: 1,
      nextToken: first.nextToken,
    })
    expect(second.items).toHaveLength(1)
    expect(
      [...first.items, ...second.items].map(({ id }) => id).sort(),
    ).toStrictEqual([...ids].sort())
  })

  it('rejects a phone number that does not exist', async () => {
    await expect(
      instanceUnderTest.blockPhoneNumbers({
        phoneNumbers: testNumbers(1),
        phoneNumberId: v4(),
      }),
    ).rejects.toThrow(PhoneNumberNotFoundError)
  })

  it('blocks a number for one phone number and lists it by that phone number', async () => {
    const { number } = await helper.provisionANumber()
    const [userWideId] = await block(testNumbers(1))
    const phoneNumbers = testNumbers(1)

    const [scopedId] = await block(phoneNumbers, number.id)

    expect(scopedId).not.toBe(userWideId)
    const { items, failed } = await listAll(instanceUnderTest, {
      phoneNumberId: number.id,
    })
    expect(failed).toStrictEqual([])
    expect(items).toHaveLength(1)
    expect(items[0].id).toBe(scopedId)
    expect(items[0].phoneNumber).toBe(phoneNumbers[0])
    expect(items[0].phoneNumberId).toBe(number.id)
  })

  it('lists the numbers unsealed on a device that imported the keys', async () => {
    const phoneNumbers = testNumbers(2)
    const ids = await block(phoneNumbers)
    const device = newDevice()

    await device.importKeys(await instanceUnderTest.exportKeys())

    const { items, failed } = await listAll(device)
    expect(failed).toStrictEqual([])
    expect(
      ids.map((id) => items.find((blocked) => blocked.id === id)?.phoneNumber),
    ).toStrictEqual(phoneNumbers)
  })

  it('returns blocks as failed after a reset, and they can still be unblocked', async () => {
    const ids = await block(testNumbers(2))
    const device = newDevice()
    await device.importKeys(await instanceUnderTest.exportKeys())

    await device.reset()

    const page = await device.listBlockedPhoneNumbers()
    expect(page.status).toBe(ListOperationResultStatus.Partial)
    const { items, failed, failedCauses } = await listAll(device)
    expect(items).toStrictEqual([])
    expect(failed.map(({ id }) => id).sort()).toStrictEqual([...ids].sort())
    for (const cause of failedCauses) {
      expect(cause).toBeInstanceOf(UnsealingFailedError)
    }
    await expect(
      device.unblockPhoneNumbers({ ids: failed.map(({ id }) => id) }),
    ).resolves.toStrictEqual({
      succeededIds: failed.map(({ id }) => id),
      failedIds: [],
    })
  })
})
