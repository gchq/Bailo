import { beforeEach, describe, expect, test, vi } from 'vitest'

import { cognitoServiceCheck, getGroupMembership, listUsers } from '../../src/clients/cognito.js'
import config, { type Config } from '../../src/utils/config.js'
import { setTestConfig } from '../testUtils/setupTestConfig.js'

const cognitoMock = vi.hoisted(() => {
  const send = vi.fn()

  return {
    send,
    ListUsersCommand: vi.fn(function () {
      return {}
    }),
    CognitoIdentityProviderClient: vi.fn(function () {
      return { send }
    }),
    ListUsersInGroupCommand: vi.fn(function () {
      return {}
    }),
    DescribeUserPoolCommand: vi.fn(function () {
      return {}
    }),
  }
})
vi.mock('@aws-sdk/client-cognito-identity-provider', () => cognitoMock)

describe('clients > cognito', () => {
  beforeEach(() => {
    setTestConfig({ oauth: { cognito: { userIdAttribute: 'email', userPoolId: 'email' } } })
  })

  test('listUsers > success', async () => {
    cognitoMock.send.mockResolvedValueOnce({ Users: [{ Attributes: [{ Name: 'email', Value: 'email@test.com' }] }] })

    const results = await listUsers('dn')

    expect(results).toStrictEqual([
      {
        dn: 'email@test.com',
        email: 'email@test.com',
      },
    ])
  })

  test('listUsers > missing configuration', async () => {
    config.oauth = {} as Config['oauth']
    const response = listUsers('dn')

    await expect(response).rejects.toThrow('Cannot find userIdAttribute in oauth configuration')
  })

  test('listUsers > do not include users with missing DN', async () => {
    cognitoMock.send.mockResolvedValueOnce({
      Users: [
        { Attributes: [{ Name: 'email', Value: 'email@test.com' }] },
        { Attributes: [{ Name: 'att', Value: 'value' }] },
      ],
    })

    const results = await listUsers('dn')

    expect(results).toStrictEqual([
      {
        dn: 'email@test.com',
        email: 'email@test.com',
      },
    ])
  })

  test('listUsers > no users', async () => {
    cognitoMock.send.mockResolvedValueOnce({})

    const results = await listUsers('dn')

    expect(results).toStrictEqual([])
  })

  test('listUsers > error when querying cognito', async () => {
    cognitoMock.send.mockRejectedValueOnce('Error')

    const response = listUsers('dn')

    await expect(response).rejects.toThrow('Error when querying Cognito for users')
  })

  test('listUsers > exact match', async () => {
    cognitoMock.send.mockResolvedValueOnce({})

    await listUsers('dn', true)

    expect(cognitoMock.ListUsersCommand).toHaveBeenCalledWith({
      UserPoolId: 'email',
      Filter: `"email"="dn"`,
    })
  })

  test('getGroupMembership > success', async () => {
    cognitoMock.send.mockResolvedValueOnce({ Users: [{ Attributes: [{ Name: 'email', Value: 'email@test.com' }] }] })

    await getGroupMembership('group1')

    expect(cognitoMock.ListUsersInGroupCommand).toHaveBeenCalledWith({
      UserPoolId: 'email',
      GroupName: 'group1',
    })
  })

  test('getGroupMembership > error when querying cognito for group memberships', async () => {
    cognitoMock.send.mockRejectedValueOnce('Error')

    const response = getGroupMembership('group1')

    await expect(response).rejects.toThrow('Error when querying Cognito for group membership')
  })

  test('getGroupMembership > no users', async () => {
    cognitoMock.send.mockResolvedValueOnce({})

    const results = await getGroupMembership('group1')

    expect(results).toStrictEqual([])
  })

  test('cognitoServiceCheck > enabled only with the oauth authentication connector', () => {
    setTestConfig({ connectors: { authentication: { kind: 'silly' } } })
    expect(cognitoServiceCheck.isEnabled()).toBe(false)

    setTestConfig({ connectors: { authentication: { kind: 'oauth' } } })
    expect(cognitoServiceCheck.isEnabled()).toBe(true)
  })

  test('cognitoServiceCheck > describes the user pool', async () => {
    const signal = new AbortController().signal
    cognitoMock.send.mockResolvedValueOnce({})

    await cognitoServiceCheck.check(signal)

    expect(cognitoMock.DescribeUserPoolCommand).toHaveBeenCalledWith({ UserPoolId: 'email' })
    expect(cognitoMock.send).toHaveBeenCalledWith(expect.anything(), { abortSignal: signal })
  })
})
