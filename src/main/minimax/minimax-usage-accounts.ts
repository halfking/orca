import { inCredentialFileOrder } from '../credentials/credential-file-io'
import {
  refuseCredentialSealedElsewhere,
  savedCredentialUnreadable
} from '../credentials/saved-credential-readability'
import { openUsageAccountCatalogFile } from '../credentials/usage-account-catalog-file'
import {
  extraUsageAccountSecret,
  type ExtraUsageAccountSecret
} from '../credentials/usage-account-secret-file'
import type {
  MiniMaxCredentialsStatus,
  MiniMaxUsageAccountSummary
} from '../../shared/agent-accounts/usage-credentials/minimax-credentials-status'
import {
  isLegacyUsageAccountId,
  isUsageAccountId,
  LEGACY_USAGE_ACCOUNT_ID,
  type UsageAccountCatalog
} from '../../shared/agent-accounts/usage-credentials/usage-provider-accounts'
import {
  MINIMAX_API_KEY_ENVELOPE_PREFIX,
  miniMaxApiKeyEnvelopeFile,
  readMiniMaxApiKey
} from './minimax-api-key-store'
import {
  COOKIE_ENVELOPE_PREFIX,
  getMiniMaxCookiePath,
  readMiniMaxSessionCookie
} from './minimax-cookie-store'

type MiniMaxAccountRecord = {
  id: string
  label: string
  createdAt: number
  endpoint: 'overseas' | 'cn'
  groupId: string
  usageModels: string
}

type Catalog = UsageAccountCatalog<MiniMaxAccountRecord>

export type MiniMaxAccountChange = {
  activeCredentialChanged: boolean
  clearedActiveCookie: boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseAccount(value: unknown): MiniMaxAccountRecord {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !isUsageAccountId(value.id) ||
    typeof value.label !== 'string' ||
    typeof value.createdAt !== 'number' ||
    (value.endpoint !== 'overseas' && value.endpoint !== 'cn') ||
    typeof value.groupId !== 'string' ||
    typeof value.usageModels !== 'string'
  ) {
    throw new Error('Usage account list could not be read')
  }
  return {
    id: value.id,
    label: value.label,
    createdAt: value.createdAt,
    endpoint: value.endpoint,
    groupId: value.groupId,
    usageModels: value.usageModels
  }
}

export const catalogFile = openUsageAccountCatalogFile('minimax-usage-accounts.json', parseAccount)

export function apiSpec(accountId: string): ExtraUsageAccountSecret {
  return {
    accountId,
    directoryName: 'minimax',
    fileStem: 'api-key',
    envelopePrefix: MINIMAX_API_KEY_ENVELOPE_PREFIX,
    providerLabel: 'MiniMax',
    logScope: 'minimax'
  }
}

export function cookieSpec(accountId: string): ExtraUsageAccountSecret {
  return {
    accountId,
    directoryName: 'minimax',
    fileStem: 'cookie',
    envelopePrefix: COOKIE_ENVELOPE_PREFIX,
    providerLabel: 'MiniMax session cookie',
    logScope: 'minimax'
  }
}

export function endpointOf(value: string): MiniMaxAccountRecord['endpoint'] {
  if (value !== 'overseas' && value !== 'cn') {
    throw new Error('MiniMax endpoint is not valid')
  }
  return value
}

export function bounded(value: string, max: number, name: string): string {
  if (typeof value !== 'string' || value.length > max || /[\r\n]/.test(value)) {
    throw new Error(`${name} is not valid`)
  }
  return value
}

export function withCatalog<T>(run: (catalog: Catalog | null) => Promise<T>): Promise<T> {
  return inCredentialFileOrder(catalogFile.path(), async () =>
    run(await catalogFile.readUnlocked())
  )
}

export function targetId(catalog: Catalog | null, accountId: string | null): string {
  const id = accountId ?? catalog?.activeId ?? LEGACY_USAGE_ACCOUNT_ID
  if (!isUsageAccountId(id)) {
    throw new Error('Account id is not valid')
  }
  if (catalog && !catalog.accounts.some((account) => account.id === id)) {
    throw new Error('Account was not found')
  }
  if (!catalog && !isLegacyUsageAccountId(id)) {
    throw new Error('Account was not found')
  }
  return id
}

export async function assertOpens(accountId: string, kind: 'apiKey' | 'cookie'): Promise<void> {
  const unreadable = isLegacyUsageAccountId(accountId)
    ? await savedCredentialUnreadable(
        kind === 'apiKey'
          ? miniMaxApiKeyEnvelopeFile()
          : {
              path: getMiniMaxCookiePath(),
              envelopePrefix: COOKIE_ENVELOPE_PREFIX,
              legacyRaw: true
            }
      )
    : await savedCredentialUnreadable(
        extraUsageAccountSecret(
          kind === 'apiKey' ? apiSpec(accountId) : cookieSpec(accountId)
        ).envelopeFile()
      )
  if (unreadable === 'sealed-elsewhere') {
    refuseCredentialSealedElsewhere(
      kind === 'apiKey' ? 'MiniMax API key' : 'MiniMax session cookie'
    )
  }
}

async function readSecrets(accountId: string): Promise<{ apiKey: string; sessionCookie: string }> {
  if (isLegacyUsageAccountId(accountId)) {
    return {
      apiKey: (await readMiniMaxApiKey()) ?? '',
      sessionCookie: (await readMiniMaxSessionCookie()) ?? ''
    }
  }
  return {
    apiKey: (await extraUsageAccountSecret(apiSpec(accountId)).read()) ?? '',
    sessionCookie: (await extraUsageAccountSecret(cookieSpec(accountId)).read()) ?? ''
  }
}

export async function readActiveMiniMaxUsageConfig(): Promise<{
  endpoint: 'overseas' | 'cn'
  groupId: string
  usageModels: string
  apiKey: string
  sessionCookie: string
} | null> {
  const catalog = await catalogFile.read()
  if (!catalog) {
    return null
  }
  const account = catalog.accounts.find((item) => item.id === catalog.activeId)
  if (!account) {
    throw new Error('Active MiniMax account is missing')
  }
  return {
    ...(await readSecrets(account.id)),
    endpoint: account.endpoint,
    groupId: account.groupId,
    usageModels: account.usageModels
  }
}

export async function attachMiniMaxAccounts(
  status: MiniMaxCredentialsStatus
): Promise<MiniMaxCredentialsStatus> {
  const catalog = await catalogFile.read()
  if (!catalog) {
    return {
      ...status,
      accountsStored: false,
      activeAccountId: LEGACY_USAGE_ACCOUNT_ID,
      accounts: [
        {
          id: LEGACY_USAGE_ACCOUNT_ID,
          label: 'Account 1',
          active: true,
          cookieConfigured: status.cookieConfigured,
          apiKeyConfigured: status.apiKeyConfigured,
          cookieProtection: status.cookieProtection,
          apiKeyProtection: status.apiKeyProtection,
          cookieUnreadable: status.cookieUnreadable,
          apiKeyUnreadable: status.apiKeyUnreadable
        }
      ]
    }
  }
  const accounts: MiniMaxUsageAccountSummary[] = []
  for (const account of catalog.accounts) {
    accounts.push(
      isLegacyUsageAccountId(account.id)
        ? {
            id: account.id,
            label: account.label,
            active: account.id === catalog.activeId,
            endpoint: account.endpoint,
            groupId: account.groupId,
            usageModels: account.usageModels,
            cookieConfigured: status.cookieConfigured,
            apiKeyConfigured: status.apiKeyConfigured,
            cookieProtection: status.cookieProtection,
            apiKeyProtection: status.apiKeyProtection,
            cookieUnreadable: status.cookieUnreadable,
            apiKeyUnreadable: status.apiKeyUnreadable
          }
        : await describeExtra(account, account.id === catalog.activeId)
    )
  }
  const active = accounts.find((account) => account.active) ?? accounts[0]
  return {
    ...status,
    configured: active.cookieConfigured || active.apiKeyConfigured,
    cookieConfigured: active.cookieConfigured,
    apiKeyConfigured: active.apiKeyConfigured,
    cookieProtection: active.cookieProtection,
    apiKeyProtection: active.apiKeyProtection,
    cookieUnreadable: active.cookieUnreadable,
    apiKeyUnreadable: active.apiKeyUnreadable,
    accountsStored: true,
    activeAccountId: active.id,
    accounts
  }
}

async function describeExtra(
  account: MiniMaxAccountRecord,
  active: boolean
): Promise<MiniMaxUsageAccountSummary> {
  const api = extraUsageAccountSecret(apiSpec(account.id))
  const cookie = extraUsageAccountSecret(cookieSpec(account.id))
  const apiKeyConfigured = await api.has()
  const cookieConfigured = await cookie.has()
  return {
    id: account.id,
    label: account.label,
    active,
    endpoint: account.endpoint,
    groupId: account.groupId,
    usageModels: account.usageModels,
    apiKeyConfigured,
    cookieConfigured,
    apiKeyProtection: apiKeyConfigured ? await api.protection() : null,
    cookieProtection: cookieConfigured ? await cookie.protection() : null,
    apiKeyUnreadable: apiKeyConfigured
      ? await savedCredentialUnreadable(api.envelopeFile())
      : undefined,
    cookieUnreadable: cookieConfigured
      ? await savedCredentialUnreadable(cookie.envelopeFile())
      : undefined
  }
}
