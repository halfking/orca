// Share host-local credential commands across IPC/RPC so paired saves reach the usage poller.
import {
  getMiniMaxSessionCookieProtection,
  hasMiniMaxSessionCookie,
  COOKIE_ENVELOPE_PREFIX,
  getMiniMaxCookiePath
} from './minimax-cookie-store'
import {
  getMiniMaxApiKeyProtection,
  hasMiniMaxApiKey,
  miniMaxApiKeyEnvelopeFile
} from './minimax-api-key-store'
import { savedCredentialUnreadable } from '../credentials/saved-credential-readability'
import { clearMiniMaxSessionCookieJar } from '../rate-limits/providers/minimax/minimax-request-context'
import { refreshAfterCredentialChange } from '../ipc/accounts/credential-change-rate-limit-refresh'
import { getMainHttpClient } from '../network/http-client'
import type { RateLimitService } from '../rate-limits/service/rate-limit-service'
import type { MiniMaxCredentialsStatus } from '../../shared/agent-accounts/usage-credentials/minimax-credentials-status'
import type { MiniMaxAccountCommand } from '../../shared/agent-accounts/usage-credentials/usage-provider-accounts'
import { attachMiniMaxAccounts } from './minimax-usage-accounts'
import {
  applyMiniMaxAccountCommand,
  clearActiveMiniMaxApiKey,
  clearActiveMiniMaxCookie,
  saveActiveMiniMaxApiKey,
  saveActiveMiniMaxCookie
} from './minimax-usage-account-commands'

type UsageRefresher = Pick<RateLimitService, 'refresh' | 'invalidateMiniMaxCredentialState'>

export async function getMiniMaxCredentialsStatus(): Promise<MiniMaxCredentialsStatus> {
  const cookieConfigured = await hasMiniMaxSessionCookie()
  const apiKeyConfigured = await hasMiniMaxApiKey()
  const legacy = {
    configured: cookieConfigured || apiKeyConfigured,
    cookieConfigured,
    apiKeyConfigured,
    cookieProtection: cookieConfigured ? await getMiniMaxSessionCookieProtection() : null,
    apiKeyProtection: apiKeyConfigured ? await getMiniMaxApiKeyProtection() : null,
    sessionCookieSupported: getMainHttpClient().partitionSession !== undefined,
    cookieUnreadable: cookieConfigured ? await cookieUnreadable() : undefined,
    apiKeyUnreadable: apiKeyConfigured
      ? await savedCredentialUnreadable(miniMaxApiKeyEnvelopeFile())
      : undefined
  }
  return attachMiniMaxAccounts(legacy)
}

async function cookieUnreadable(): Promise<ReturnType<typeof savedCredentialUnreadable>> {
  return savedCredentialUnreadable({
    path: getMiniMaxCookiePath(),
    envelopePrefix: COOKIE_ENVELOPE_PREFIX,
    legacyRaw: true
  })
}

function refreshAfterChange(rateLimits: UsageRefresher | null, action: 'save' | 'clear'): void {
  refreshAfterCredentialChange(
    rateLimits,
    (service) => service.invalidateMiniMaxCredentialState(),
    `[minimax] failed to trigger rate-limit refresh after ${action}:`
  )
}

export async function saveMiniMaxSessionCookieCredential(
  rateLimits: UsageRefresher | null,
  cookie: unknown
): Promise<MiniMaxCredentialsStatus> {
  // IPC/RPC values remain untrusted despite the declared type.
  if (typeof cookie !== 'string') {
    throw new Error('MiniMax session cookie must be a string')
  }
  // Cookie acquisition requires a desktop browser session; refuse unusable credentials elsewhere.
  if (getMainHttpClient().partitionSession === undefined) {
    throw new Error(
      'MiniMax session cookies need the Orca desktop app on this computer. Save an API key instead.'
    )
  }
  const changed = await saveActiveMiniMaxCookie(cookie)
  if (changed) {
    refreshAfterChange(rateLimits, 'save')
  }
  return getMiniMaxCredentialsStatus()
}

async function clearCookieJar(): Promise<void> {
  try {
    await clearMiniMaxSessionCookieJar()
  } catch (error) {
    console.error('[minimax] failed to clear session cookie jar after credential clear:', error)
  }
}

export async function clearMiniMaxSessionCookieCredential(
  rateLimits: UsageRefresher | null
): Promise<MiniMaxCredentialsStatus> {
  const result = await clearActiveMiniMaxCookie()
  if (result.clearedActiveCookie) {
    await clearCookieJar()
  }
  if (result.activeCredentialChanged) {
    refreshAfterChange(rateLimits, 'clear')
  }
  return getMiniMaxCredentialsStatus()
}

export async function saveMiniMaxApiKeyCredential(
  rateLimits: UsageRefresher | null,
  key: unknown
): Promise<MiniMaxCredentialsStatus> {
  if (typeof key !== 'string') {
    throw new Error('MiniMax API key must be a string')
  }
  if (await saveActiveMiniMaxApiKey(key)) {
    refreshAfterChange(rateLimits, 'save')
  }
  return getMiniMaxCredentialsStatus()
}

export async function clearMiniMaxApiKeyCredential(
  rateLimits: UsageRefresher | null
): Promise<MiniMaxCredentialsStatus> {
  if (await clearActiveMiniMaxApiKey()) {
    refreshAfterChange(rateLimits, 'clear')
  }
  return getMiniMaxCredentialsStatus()
}

export async function runMiniMaxAccountCommand(
  rateLimits: UsageRefresher | null,
  command: MiniMaxAccountCommand
): Promise<MiniMaxCredentialsStatus> {
  if (command.command === 'saveCookie' && getMainHttpClient().partitionSession === undefined) {
    throw new Error(
      'MiniMax session cookies need the Orca desktop app on this computer. Save an API key instead.'
    )
  }
  const result = await applyMiniMaxAccountCommand(command)
  if (result.clearedActiveCookie) {
    await clearCookieJar()
  }
  if (result.activeCredentialChanged) {
    refreshAfterChange(rateLimits, result.clearedActiveCookie ? 'clear' : 'save')
  }
  return getMiniMaxCredentialsStatus()
}
