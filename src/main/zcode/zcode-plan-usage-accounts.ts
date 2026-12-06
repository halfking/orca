import { inCredentialFileOrder } from '../credentials/credential-file-io'
import {
  refuseCredentialSealedElsewhere,
  savedCredentialUnreadable
} from '../credentials/saved-credential-readability'
import { openUsageAccountCatalogFile } from '../credentials/usage-account-catalog-file'
import { extraUsageAccountSecret } from '../credentials/usage-account-secret-file'
import type {
  ZcodePlanCredentialsStatus,
  ZcodePlanSite,
  ZcodePlanUsageAccountSummary
} from '../../shared/agent-accounts/usage-credentials/zcode-plan-sites'
import {
  isLegacyUsageAccountId,
  isUsageAccountId,
  LEGACY_USAGE_ACCOUNT_ID,
  type UsageAccountCatalog
} from '../../shared/agent-accounts/usage-credentials/usage-provider-accounts'
import {
  API_KEY_ENVELOPE_PREFIX,
  getZcodePlanApiKeyPath,
  readZcodePlanApiKey
} from './zcode-plan-api-key-store'

type ZcodeAccountRecord = {
  id: string
  label: string
  createdAt: number
  site: ZcodePlanSite
}

type Catalog = UsageAccountCatalog<ZcodeAccountRecord>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseAccount(value: unknown): ZcodeAccountRecord {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !isUsageAccountId(value.id) ||
    typeof value.label !== 'string' ||
    typeof value.createdAt !== 'number' ||
    (value.site !== 'zai' && value.site !== 'bigmodel')
  ) {
    throw new Error('Usage account list could not be read')
  }
  return {
    id: value.id,
    label: value.label,
    createdAt: value.createdAt,
    site: value.site
  }
}

export const catalogFile = openUsageAccountCatalogFile(
  'zcode-plan-usage-accounts.json',
  parseAccount
)

export function secretSpec(accountId: string) {
  return {
    accountId,
    directoryName: 'zcode-plan' as const,
    fileStem: 'api-key',
    envelopePrefix: API_KEY_ENVELOPE_PREFIX,
    providerLabel: 'GLM Coding Plan',
    logScope: 'zcode'
  }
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

export function siteOf(value: string): ZcodePlanSite {
  if (value !== 'zai' && value !== 'bigmodel') {
    throw new Error('GLM Coding Plan site is not valid')
  }
  return value
}

export async function assertOpens(accountId: string): Promise<void> {
  const file = isLegacyUsageAccountId(accountId)
    ? { path: getZcodePlanApiKeyPath(), envelopePrefix: API_KEY_ENVELOPE_PREFIX }
    : extraUsageAccountSecret(secretSpec(accountId)).envelopeFile()
  if ((await savedCredentialUnreadable(file)) === 'sealed-elsewhere') {
    refuseCredentialSealedElsewhere('GLM Coding Plan API key')
  }
}

async function readKey(accountId: string): Promise<string> {
  if (isLegacyUsageAccountId(accountId)) {
    return (await readZcodePlanApiKey()) ?? ''
  }
  return (await extraUsageAccountSecret(secretSpec(accountId)).read()) ?? ''
}

export async function readActiveZcodePlanUsageConfig(): Promise<{
  site: ZcodePlanSite
  apiKey: string
} | null> {
  const catalog = await catalogFile.read()
  if (!catalog) {
    return null
  }
  const account = catalog.accounts.find((item) => item.id === catalog.activeId)
  if (!account) {
    throw new Error('Active GLM Coding Plan account is missing')
  }
  return { site: account.site, apiKey: await readKey(account.id) }
}

export async function attachZcodePlanAccounts(
  status: ZcodePlanCredentialsStatus
): Promise<ZcodePlanCredentialsStatus> {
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
          apiKeyConfigured: status.apiKeyConfigured,
          apiKeyProtection: status.apiKeyProtection,
          apiKeyUnreadable: status.apiKeyUnreadable
        }
      ]
    }
  }
  const accounts: ZcodePlanUsageAccountSummary[] = []
  for (const account of catalog.accounts) {
    if (isLegacyUsageAccountId(account.id)) {
      accounts.push({
        id: account.id,
        label: account.label,
        active: account.id === catalog.activeId,
        site: account.site,
        apiKeyConfigured: status.apiKeyConfigured,
        apiKeyProtection: status.apiKeyProtection,
        apiKeyUnreadable: status.apiKeyUnreadable
      })
      continue
    }
    const store = extraUsageAccountSecret(secretSpec(account.id))
    const apiKeyConfigured = await store.has()
    accounts.push({
      id: account.id,
      label: account.label,
      active: account.id === catalog.activeId,
      site: account.site,
      apiKeyConfigured,
      apiKeyProtection: apiKeyConfigured ? await store.protection() : null,
      apiKeyUnreadable: apiKeyConfigured
        ? await savedCredentialUnreadable(store.envelopeFile())
        : undefined
    })
  }
  const active = accounts.find((account) => account.active) ?? accounts[0]
  return {
    ...status,
    apiKeyConfigured: active.apiKeyConfigured,
    apiKeyProtection: active.apiKeyProtection,
    apiKeyUnreadable: active.apiKeyUnreadable,
    accountsStored: true,
    activeAccountId: active.id,
    accounts
  }
}
