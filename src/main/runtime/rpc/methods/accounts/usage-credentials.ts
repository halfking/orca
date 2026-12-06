import { defineMethod } from '../../core'
import {
  MiniMaxAccountCommandParams,
  UsageCredentialApiKeyParams,
  UsageCredentialSessionCookieParams,
  ZcodePlanAccountCommandParams
} from '../../../../../shared/rpc-contract/accounts/usage-credentials-params'
import {
  clearMiniMaxApiKeyCredential,
  clearMiniMaxSessionCookieCredential,
  getMiniMaxCredentialsStatus,
  runMiniMaxAccountCommand,
  saveMiniMaxApiKeyCredential,
  saveMiniMaxSessionCookieCredential
} from '../../../../minimax/minimax-credential-commands'
import {
  clearZcodePlanApiKeyCredential,
  getZcodePlanCredentialsStatus,
  saveZcodePlanApiKeyCredential
} from '../../../../zcode/zcode-plan-credential-commands'
import type { ZcodePlanAccountCommand } from '../../../../../shared/agent-accounts/usage-credentials/usage-provider-accounts'

function saveZcodePlanCredential(
  payload: { apiKey: string } | ZcodePlanAccountCommand,
  runtime: {
    requireUsageRateLimits: () => Parameters<typeof saveZcodePlanApiKeyCredential>[0]
  }
): ReturnType<typeof saveZcodePlanApiKeyCredential> {
  return saveZcodePlanApiKeyCredential(
    runtime.requireUsageRateLimits(),
    'command' in payload ? payload : payload.apiKey
  )
}

// Host pollers own these keys; replies expose presence/protection only. Hosts without pollers refuse calls (including WSL).
// Never overwrite keys sealed by another Orca app; forgetting them is allowed.
export const USAGE_CREDENTIAL_METHODS = [
  defineMethod({
    name: 'accounts.minimaxCredentialsStatus',
    permission: 'workspace',
    params: null,
    handler: async (_, { runtime }) => {
      runtime.requireUsageRateLimits()
      return getMiniMaxCredentialsStatus()
    }
  }),
  defineMethod({
    name: 'accounts.minimaxSaveApiKey',
    permission: 'accounts-admin',
    params: UsageCredentialApiKeyParams,
    handler: async ({ apiKey }, { runtime }) => {
      const rateLimits = runtime.requireUsageRateLimits()
      return saveMiniMaxApiKeyCredential(rateLimits, apiKey)
    }
  }),
  defineMethod({
    name: 'accounts.minimaxClearApiKey',
    permission: 'accounts-admin',
    params: null,
    handler: async (_, { runtime }) => {
      const rateLimits = runtime.requireUsageRateLimits()
      return clearMiniMaxApiKeyCredential(rateLimits)
    }
  }),
  defineMethod({
    name: 'accounts.minimaxSaveSessionCookie',
    permission: 'accounts-admin',
    params: UsageCredentialSessionCookieParams,
    handler: async ({ cookie }, { runtime }) => {
      const rateLimits = runtime.requireUsageRateLimits()
      return saveMiniMaxSessionCookieCredential(rateLimits, cookie)
    }
  }),
  defineMethod({
    name: 'accounts.minimaxClearSessionCookie',
    permission: 'accounts-admin',
    params: null,
    handler: async (_, { runtime }) => {
      const rateLimits = runtime.requireUsageRateLimits()
      return clearMiniMaxSessionCookieCredential(rateLimits)
    }
  }),
  defineMethod({
    name: 'accounts.zcodePlanCredentialsStatus',
    permission: 'workspace',
    params: null,
    handler: async (_, { runtime }) => {
      runtime.requireUsageRateLimits()
      return getZcodePlanCredentialsStatus()
    }
  }),
  defineMethod({
    name: 'accounts.zcodePlanSaveApiKey',
    permission: 'accounts-admin',
    params: UsageCredentialApiKeyParams,
    handler: (payload, { runtime }) => saveZcodePlanCredential(payload, runtime)
  }),
  defineMethod({
    name: 'accounts.minimaxAccountCommand',
    permission: 'accounts-admin',
    params: MiniMaxAccountCommandParams,
    handler: async (command, { runtime }) => {
      const rateLimits = runtime.requireUsageRateLimits()
      return runMiniMaxAccountCommand(rateLimits, command)
    }
  }),
  defineMethod({
    name: 'accounts.zcodePlanAccountCommand',
    permission: 'accounts-admin',
    params: ZcodePlanAccountCommandParams,
    handler: (command, { runtime }) => saveZcodePlanCredential(command, runtime)
  }),
  defineMethod({
    name: 'accounts.zcodePlanClearApiKey',
    permission: 'accounts-admin',
    params: null,
    handler: async (_, { runtime }) => {
      const rateLimits = runtime.requireUsageRateLimits()
      return clearZcodePlanApiKeyCredential(rateLimits)
    }
  })
] as const
