/** Share host-local key ownership across IPC/RPC so paired clients save where usage polling runs; remain Electron-free. */
import {
  getZcodePlanApiKeyProtection,
  hasZcodePlanApiKey,
  API_KEY_ENVELOPE_PREFIX,
  getZcodePlanApiKeyPath
} from './zcode-plan-api-key-store'
import { ZcodePlanAccountCommandParams } from '../../shared/rpc-contract/accounts/usage-credentials-params'
import type { ZcodePlanAccountCommand } from '../../shared/agent-accounts/usage-credentials/usage-provider-accounts'
import { attachZcodePlanAccounts } from './zcode-plan-usage-accounts'
import {
  applyZcodePlanAccountCommand,
  clearActiveZcodePlanApiKey,
  saveActiveZcodePlanApiKey
} from './zcode-plan-usage-account-commands'
import { savedCredentialUnreadable } from '../credentials/saved-credential-readability'
import { hasZcodeCliPlanCredentials } from '../rate-limits/providers/zcode/zcode-usage-credentials'
import { refreshAfterCredentialChange } from '../ipc/accounts/credential-change-rate-limit-refresh'
import type { RateLimitService } from '../rate-limits/service/rate-limit-service'
import type { ZcodePlanCredentialsStatus } from '../../shared/agent-accounts/usage-credentials/zcode-plan-sites'

type UsageRefresher = Pick<RateLimitService, 'refresh' | 'invalidateZcodeCredentialState'>

export async function getZcodePlanCredentialsStatus(): Promise<ZcodePlanCredentialsStatus> {
  const apiKeyConfigured = await hasZcodePlanApiKey()
  const legacy = {
    apiKeyConfigured,
    zcodeCliConfigured: hasZcodeCliPlanCredentials(),
    apiKeyProtection: await getZcodePlanApiKeyProtection(),
    apiKeyUnreadable: apiKeyConfigured ? await apiKeyUnreadable() : undefined
  }
  return attachZcodePlanAccounts(legacy)
}

async function apiKeyUnreadable(): Promise<ReturnType<typeof savedCredentialUnreadable>> {
  return savedCredentialUnreadable({
    path: getZcodePlanApiKeyPath(),
    envelopePrefix: API_KEY_ENVELOPE_PREFIX
  })
}

function refreshAfterChange(rateLimits: UsageRefresher | null, action: 'save' | 'clear'): void {
  refreshAfterCredentialChange(
    rateLimits,
    (service) => service.invalidateZcodeCredentialState(),
    `[zcode] failed to trigger rate-limit refresh after ${action}:`
  )
}

export async function saveZcodePlanApiKeyCredential(
  rateLimits: UsageRefresher | null,
  key: unknown
): Promise<ZcodePlanCredentialsStatus> {
  // Account changes share this function so status reads stay on the existing call.
  if (typeof key === 'object' && key !== null) {
    const command = ZcodePlanAccountCommandParams.parse(key)
    if (await applyZcodePlanAccountCommand(command)) {
      refreshAfterChange(rateLimits, zcodePlanRefreshAction(command))
    }
  } else {
    if (typeof key !== 'string') {
      throw new Error('GLM Coding Plan API key must be a string')
    }
    if (await saveActiveZcodePlanApiKey(key)) {
      refreshAfterChange(rateLimits, 'save')
    }
  }
  return getZcodePlanCredentialsStatus()
}

function zcodePlanRefreshAction(command: ZcodePlanAccountCommand): 'save' | 'clear' {
  return command.command === 'clearApiKey' || command.command === 'remove' ? 'clear' : 'save'
}

export async function clearZcodePlanApiKeyCredential(
  rateLimits: UsageRefresher | null
): Promise<ZcodePlanCredentialsStatus> {
  if (await clearActiveZcodePlanApiKey()) {
    refreshAfterChange(rateLimits, 'clear')
  }
  return getZcodePlanCredentialsStatus()
}
