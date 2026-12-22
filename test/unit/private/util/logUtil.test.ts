/**
 * Copyright © 2026 Anonyome Labs, Inc. All rights reserved.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  graphQLErrorLogFields,
  paginationLogFields,
} from '../../../../src/private/util/logUtil'

describe('paginationLogFields Test Suite', () => {
  it('reports whether a token was passed, without the token', () => {
    expect(
      paginationLogFields({ limit: 10, nextToken: 'secretToken' }),
    ).toStrictEqual({ limit: 10, hasNextToken: true })
  })

  it('reports no token', () => {
    expect(paginationLogFields({ limit: 10 })).toStrictEqual({
      limit: 10,
      hasNextToken: false,
    })
  })

  it('accepts no input', () => {
    expect(paginationLogFields(undefined)).toStrictEqual({
      limit: undefined,
      hasNextToken: false,
    })
  })
})

describe('graphQLErrorLogFields Test Suite', () => {
  const phoneNumber = '+14155559876'

  it('keeps the error type of a GraphQL error, without its message or path', () => {
    expect(
      graphQLErrorLogFields({
        errorType: 'sudoplatform.InvalidArgumentError',
        message: `invalid phoneNumber ${phoneNumber}`,
        path: ['provisionPhoneNumber'],
      }),
    ).toStrictEqual({ errorType: 'sudoplatform.InvalidArgumentError' })
  })

  it('lists the error types of a thrown error carrying graphQLErrors', () => {
    const thrown = Object.assign(new Error(`failed for ${phoneNumber}`), {
      graphQLErrors: [
        { errorType: 'sudoplatform.ServiceError', message: phoneNumber },
        { message: phoneNumber },
      ],
    })

    expect(graphQLErrorLogFields(thrown)).toStrictEqual({
      name: 'Error',
      errorTypes: ['sudoplatform.ServiceError', 'UnknownError'],
    })
  })

  it('keeps only the name of an Error', () => {
    expect(
      graphQLErrorLogFields(new TypeError(`bad ${phoneNumber}`)),
    ).toStrictEqual({ name: 'TypeError' })
  })

  it.each([undefined, null, 'failed', {}])(
    'reports an unknown error for %o',
    (error) => {
      expect(graphQLErrorLogFields(error)).toStrictEqual({
        errorType: 'UnknownError',
      })
    },
  )
})
