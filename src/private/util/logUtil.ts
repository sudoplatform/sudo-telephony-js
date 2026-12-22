/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The paging of a list call, for logging. The token itself is left out: it is an opaque
 * cursor into the user's data, so only whether one was passed is logged.
 *
 * @param {object} input The list call's input, if any.
 * @returns {Record<string, unknown>} For example `{ limit: 10, hasNextToken: true }`.
 */
export const paginationLogFields = (input?: {
  limit?: number
  nextToken?: string
}): { limit?: number; hasNextToken: boolean } => ({
  limit: input?.limit,
  hasNextToken: input?.nextToken !== undefined,
})

/**
 * What kind of error a GraphQL call failed with, for logging.
 *
 * The error's message, path and other details are left out: the service can echo request
 * data in them, such as phone numbers, paging tokens or ownership proofs. The error that is
 * thrown to the caller still carries its message.
 *
 * @param {unknown} error A GraphQL error, or an error thrown by a GraphQL call, which may
 *  carry `graphQLErrors`.
 * @returns {Record<string, unknown>} For example
 *  `{ name: 'Error', errorTypes: ['sudoplatform.ServiceError'] }`.
 */
export const graphQLErrorLogFields = (
  error: unknown,
): Record<string, unknown> => {
  if (typeof error !== 'object' || error === null) {
    return { errorType: 'UnknownError' }
  }
  const source = error as {
    name?: unknown
    errorType?: unknown
    graphQLErrors?: unknown
  }
  const fields: Record<string, unknown> = {}
  if (typeof source.name === 'string') {
    fields.name = source.name
  }
  if (typeof source.errorType === 'string') {
    fields.errorType = source.errorType
  }
  if (Array.isArray(source.graphQLErrors)) {
    fields.errorTypes = source.graphQLErrors.map((item: unknown) =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as { errorType?: unknown }).errorType === 'string'
        ? (item as { errorType: string }).errorType
        : 'UnknownError',
    )
  }
  if (Object.keys(fields).length === 0) {
    fields.errorType = 'UnknownError'
  }
  return fields
}
