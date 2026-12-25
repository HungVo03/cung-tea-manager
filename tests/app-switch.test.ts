import { describe, expect, it } from 'vitest'
import {
  APP_SWITCH_CHANNEL,
  APP_SWITCH_VERSION,
  DEFAULT_MANAGER_ORIGIN,
  DEFAULT_POS_ADMIN_ORIGIN,
  buildEmbeddedPosAdminUrl,
  canSendTokenToPosAdmin,
  isAppSwitchChildMessage,
  isAppSwitchParentMessage,
  isAppSwitchRoute,
  isTrustedChildEvent,
  makeParentErrorMessage,
  makeParentLogoutMessage,
  makeParentTokenMessage,
  resolveManagerOrigin,
  resolvePosAdminOrigin,
  shouldAttemptBridgeRefresh,
  validateStrictOrigin,
} from '../apps/web/src/lib/app-switch'

describe('CT-APP-SWITCH Manager protocol & origin validation', () => {
  it('enforces exact production defaults and strict URL validation', () => {
    expect(resolvePosAdminOrigin(undefined)).toBe(DEFAULT_POS_ADMIN_ORIGIN)
    expect(resolveManagerOrigin(undefined)).toBe(DEFAULT_MANAGER_ORIGIN)

    expect(validateStrictOrigin('https://cung-tea-pos-admin.cung-tea.workers.dev', DEFAULT_POS_ADMIN_ORIGIN)).toBe(
      'https://cung-tea-pos-admin.cung-tea.workers.dev',
    )
    expect(validateStrictOrigin('http://localhost:5176', DEFAULT_POS_ADMIN_ORIGIN)).toBe('http://localhost:5176')
    expect(validateStrictOrigin('http://127.0.0.1:5176/', DEFAULT_POS_ADMIN_ORIGIN)).toBe('http://127.0.0.1:5176')

    // Reject insecure non-local, credentials, path, query, hash, javascript:
    expect(validateStrictOrigin('http://evil.example', DEFAULT_POS_ADMIN_ORIGIN)).toBe(DEFAULT_POS_ADMIN_ORIGIN)
    expect(validateStrictOrigin('https://user:pass@evil.example', DEFAULT_POS_ADMIN_ORIGIN)).toBe(
      DEFAULT_POS_ADMIN_ORIGIN,
    )
    expect(validateStrictOrigin('https://evil.example/pos', DEFAULT_POS_ADMIN_ORIGIN)).toBe(DEFAULT_POS_ADMIN_ORIGIN)
    expect(validateStrictOrigin('https://evil.example?a=1', DEFAULT_POS_ADMIN_ORIGIN)).toBe(DEFAULT_POS_ADMIN_ORIGIN)
    expect(validateStrictOrigin('https://evil.example#hash', DEFAULT_POS_ADMIN_ORIGIN)).toBe(DEFAULT_POS_ADMIN_ORIGIN)
    expect(validateStrictOrigin('javascript:alert(1)', DEFAULT_POS_ADMIN_ORIGIN)).toBe(DEFAULT_POS_ADMIN_ORIGIN)
  })

  it('builds embedded POS Admin URL without any token in query or hash', () => {
    const url = buildEmbeddedPosAdminUrl(DEFAULT_POS_ADMIN_ORIGIN)
    expect(url).toBe('https://cung-tea-pos-admin.cung-tea.workers.dev/?embedded=manager')
    expect(url).not.toContain('token')
    expect(url).not.toContain('refresh')
  })

  it('validates child and parent postMessage payloads strictly', () => {
    expect(
      isAppSwitchChildMessage({
        channel: APP_SWITCH_CHANNEL,
        version: APP_SWITCH_VERSION,
        type: 'POS_READY',
      }),
    ).toBe(true)
    expect(
      isAppSwitchChildMessage({
        channel: APP_SWITCH_CHANNEL,
        version: APP_SWITCH_VERSION,
        type: 'POS_AUTH_REQUIRED',
        reason: 'expired',
      }),
    ).toBe(true)
    expect(
      isAppSwitchChildMessage({
        channel: APP_SWITCH_CHANNEL,
        version: APP_SWITCH_VERSION,
        type: 'POS_AUTH_REQUIRED',
        reason: 'unknown',
      }),
    ).toBe(false)
    expect(isAppSwitchChildMessage({ type: 'POS_READY' })).toBe(false)

    expect(isAppSwitchParentMessage(makeParentTokenMessage('id-token-123'))).toBe(true)
    expect(isAppSwitchParentMessage(makeParentTokenMessage('   '))).toBe(false)
    expect(isAppSwitchParentMessage(makeParentErrorMessage('not_owner', 'Không có quyền'))).toBe(true)
    expect(isAppSwitchParentMessage(makeParentLogoutMessage())).toBe(true)
  })

  it('requires exact origin AND exact iframe.contentWindow on receive', () => {
    const fakeWindow = { id: 'child' } as unknown as Window
    const otherWindow = { id: 'other' } as unknown as Window
    const ready = { channel: APP_SWITCH_CHANNEL, version: APP_SWITCH_VERSION, type: 'POS_READY' }

    expect(
      isTrustedChildEvent(
        { origin: DEFAULT_POS_ADMIN_ORIGIN, source: fakeWindow, data: ready },
        DEFAULT_POS_ADMIN_ORIGIN,
        fakeWindow,
      ),
    ).toBe(true)
    expect(
      isTrustedChildEvent(
        { origin: 'https://evil.example', source: fakeWindow, data: ready },
        DEFAULT_POS_ADMIN_ORIGIN,
        fakeWindow,
      ),
    ).toBe(false)
    expect(
      isTrustedChildEvent(
        { origin: DEFAULT_POS_ADMIN_ORIGIN, source: otherWindow, data: ready },
        DEFAULT_POS_ADMIN_ORIGIN,
        fakeWindow,
      ),
    ).toBe(false)
    expect(
      isTrustedChildEvent(
        { origin: DEFAULT_POS_ADMIN_ORIGIN, source: fakeWindow, data: ready },
        DEFAULT_POS_ADMIN_ORIGIN,
        null,
      ),
    ).toBe(false)
  })

  it('gates token transfer strictly to OWNER role', () => {
    expect(canSendTokenToPosAdmin('OWNER', 'tok')).toBe(true)
    expect(canSendTokenToPosAdmin('MANAGER', 'tok')).toBe(false)
    expect(canSendTokenToPosAdmin('EMPLOYEE', 'tok')).toBe(false)
    expect(canSendTokenToPosAdmin('OWNER', '')).toBe(false)
    expect(canSendTokenToPosAdmin(undefined, 'tok')).toBe(false)
  })

  it('allows only one automatic refresh per iframe mount and blocks loops', () => {
    expect(shouldAttemptBridgeRefresh({ used: false, inFlight: false }, 'tok-1', 'expired')).toBe(true)
    // Even if a fresh token was issued, a second rejection must NOT trigger another automatic refresh.
    expect(shouldAttemptBridgeRefresh({ used: true, inFlight: false }, 'tok-2', 'expired')).toBe(false)
    expect(shouldAttemptBridgeRefresh({ used: true, inFlight: true }, 'tok-1', 'expired')).toBe(false)
    expect(shouldAttemptBridgeRefresh({ used: false, inFlight: true }, 'tok-1', 'expired')).toBe(false)
    expect(shouldAttemptBridgeRefresh({ used: false, inFlight: false }, 'tok-1', 'forbidden')).toBe(false)
  })

  it('recognizes app switch routes without touching deep links', () => {
    expect(isAppSwitchRoute('')).toBe(true)
    expect(isAppSwitchRoute('#home')).toBe(true)
    expect(isAppSwitchRoute('#pos-admin')).toBe(true)
    expect(isAppSwitchRoute('#login')).toBe(true)
    expect(isAppSwitchRoute('#overview')).toBe(false)
    expect(isAppSwitchRoute('#shifts/requests')).toBe(false)
    expect(isAppSwitchRoute('#work/stock')).toBe(false)
    expect(isAppSwitchRoute('#today')).toBe(false)
  })
})
