import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createHttpClient } from './http'
import { createIdentityClient, type IdentityClient } from './identity'
import { CLIENT_PROFILES } from './profiles'
import {
  recordingScheduler,
  startMockServer,
  testLogger,
  type MockServer
} from './test/mock-server'

let server: MockServer
beforeEach(async () => {
  server = await startMockServer()
})
afterEach(async () => {
  await server.close()
})

function identity(): IdentityClient {
  return createIdentityClient({
    http: createHttpClient({
      fetch: (url, init) => fetch(url, init),
      userAgent: 'tdc-test',
      timeoutMs: () => 2000,
      scheduler: recordingScheduler(),
      logger: testLogger()
    }),
    url: server.url
  })
}

describe('identity client', () => {
  it('validates a token and returns its owner', async () => {
    server.handle(() => ({
      body: {
        client_id: CLIENT_PROFILES.androidApp.clientId,
        login: 'kyle',
        user_id: '123',
        scopes: [],
        expires_in: 0
      }
    }))
    expect(await identity().validate('tok')).toMatchObject({ login: 'kyle', user_id: '123' })
    expect(server.requests[0]).toMatchObject({ method: 'GET', path: '/oauth2/validate' })
    expect(server.requests[0]?.headers['authorization']).toBe('OAuth tok')
  })

  it('returns undefined for an invalid token', async () => {
    server.handle(() => ({ status: 401, body: { status: 401, message: 'invalid access token' } }))
    expect(await identity().validate('bad')).toBeUndefined()
  })
})
