export const DEFAULT_MANAGER_ORIGIN = 'https://cung-tea-manager.cung-tea.workers.dev'
export const DEFAULT_POS_ADMIN_ORIGIN = 'https://cung-tea-pos-admin.cung-tea.workers.dev'
export const APP_SWITCH_CHANNEL = 'cung-tea-app-switch'
export const APP_SWITCH_VERSION = 1

export type AppSwitchAuthReason = 'expired' | 'invalid' | 'forbidden'
export type AppSwitchParentErrorReason = 'not_owner' | 'refresh_failed' | 'unauthenticated'

export type AppSwitchChildMessage =
  | {
      channel: typeof APP_SWITCH_CHANNEL
      version: typeof APP_SWITCH_VERSION
      type: 'POS_READY'
    }
  | {
      channel: typeof APP_SWITCH_CHANNEL
      version: typeof APP_SWITCH_VERSION
      type: 'POS_AUTH_REQUIRED'
      reason: AppSwitchAuthReason
    }
  | {
      channel: typeof APP_SWITCH_CHANNEL
      version: typeof APP_SWITCH_VERSION
      type: 'POS_NAVIGATE_HOME'
    }

export type AppSwitchParentMessage =
  | {
      channel: typeof APP_SWITCH_CHANNEL
      version: typeof APP_SWITCH_VERSION
      type: 'MANAGER_AUTH_TOKEN'
      token: string
    }
  | {
      channel: typeof APP_SWITCH_CHANNEL
      version: typeof APP_SWITCH_VERSION
      type: 'MANAGER_AUTH_ERROR'
      reason: AppSwitchParentErrorReason
      message?: string
    }
  | {
      channel: typeof APP_SWITCH_CHANNEL
      version: typeof APP_SWITCH_VERSION
      type: 'MANAGER_LOGOUT'
    }

/**
 * Validates an explicit origin string. Only allows:
 * - https:// origins (no credentials, no path/query/hash)
 * - http://localhost or http://127.0.0.1 (for local tests only)
 */
export function validateStrictOrigin(raw: string | undefined | null, fallback: string): string {
  const candidate = raw?.trim()
  if (!candidate) return fallback
  try {
    const parsed = new URL(candidate)
    if (parsed.username || parsed.password) return fallback
    if (parsed.search || parsed.hash) return fallback
    if (parsed.pathname !== '/' && parsed.pathname !== '') return fallback
    const isHttps = parsed.protocol === 'https:'
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    if (!isHttps && !isLocalHttp) return fallback
    return parsed.origin
  } catch {
    return fallback
  }
}

export function resolvePosAdminOrigin(configured?: string): string {
  return validateStrictOrigin(configured, DEFAULT_POS_ADMIN_ORIGIN)
}

export function resolveManagerOrigin(configured?: string): string {
  return validateStrictOrigin(configured, DEFAULT_MANAGER_ORIGIN)
}

export function buildEmbeddedPosAdminUrl(posAdminOrigin: string): string {
  const origin = validateStrictOrigin(posAdminOrigin, DEFAULT_POS_ADMIN_ORIGIN)
  return `${origin}/?embedded=manager`
}

export function isAppSwitchChildMessage(data: unknown): data is AppSwitchChildMessage {
  if (!data || typeof data !== 'object') return false
  const msg = data as Record<string, unknown>
  if (msg.channel !== APP_SWITCH_CHANNEL || msg.version !== APP_SWITCH_VERSION) return false
  if (msg.type === 'POS_READY' || msg.type === 'POS_NAVIGATE_HOME') return true
  if (msg.type === 'POS_AUTH_REQUIRED') {
    return msg.reason === 'expired' || msg.reason === 'invalid' || msg.reason === 'forbidden'
  }
  return false
}

export function isAppSwitchParentMessage(data: unknown): data is AppSwitchParentMessage {
  if (!data || typeof data !== 'object') return false
  const msg = data as Record<string, unknown>
  if (msg.channel !== APP_SWITCH_CHANNEL || msg.version !== APP_SWITCH_VERSION) return false
  if (msg.type === 'MANAGER_LOGOUT') return true
  if (msg.type === 'MANAGER_AUTH_TOKEN') {
    return typeof msg.token === 'string' && msg.token.trim().length > 0
  }
  if (msg.type === 'MANAGER_AUTH_ERROR') {
    return (
      (msg.reason === 'not_owner' ||
        msg.reason === 'refresh_failed' ||
        msg.reason === 'unauthenticated') &&
      (msg.message === undefined || typeof msg.message === 'string')
    )
  }
  return false
}

export function isTrustedChildEvent(
  event: { origin: string; source: unknown; data: unknown },
  expectedOrigin: string,
  expectedWindow: Window | null | undefined,
): event is { origin: string; source: Window; data: AppSwitchChildMessage } {
  if (!expectedWindow) return false
  if (event.origin !== expectedOrigin) return false
  if (event.source !== expectedWindow) return false
  return isAppSwitchChildMessage(event.data)
}

export function canSendTokenToPosAdmin(role: string | undefined | null, token: string | undefined | null): boolean {
  return role === 'OWNER' && typeof token === 'string' && token.trim().length > 0
}

export function isAppSwitchRoute(rawHash: string): boolean {
  const cleaned = rawHash.replace(/^#/, '').trim()
  return cleaned === '' || cleaned === 'home' || cleaned === 'login' || cleaned === 'pos-admin'
}

export type RefreshGuardState = {
  used: boolean
  inFlight: boolean
}

export function shouldAttemptBridgeRefresh(
  state: RefreshGuardState,
  currentToken: string,
  reason: AppSwitchAuthReason,
): boolean {
  if (reason === 'forbidden') return false
  if (!currentToken) return false
  if (state.inFlight) return false
  if (state.used) return false
  return true
}

export function makeParentTokenMessage(token: string): AppSwitchParentMessage {
  return {
    channel: APP_SWITCH_CHANNEL,
    version: APP_SWITCH_VERSION,
    type: 'MANAGER_AUTH_TOKEN',
    token,
  }
}

export function makeParentErrorMessage(
  reason: AppSwitchParentErrorReason,
  message?: string,
): AppSwitchParentMessage {
  return {
    channel: APP_SWITCH_CHANNEL,
    version: APP_SWITCH_VERSION,
    type: 'MANAGER_AUTH_ERROR',
    reason,
    message,
  }
}

export function makeParentLogoutMessage(): AppSwitchParentMessage {
  return {
    channel: APP_SWITCH_CHANNEL,
    version: APP_SWITCH_VERSION,
    type: 'MANAGER_LOGOUT',
  }
}
