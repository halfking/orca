import { randomUUID } from 'node:crypto'
import {
  clearExtraUsageAccountSecret,
  extraUsageAccountSecret
} from '../credentials/usage-account-secret-file'
import {
  addUsageAccount,
  isLegacyUsageAccountId,
  LEGACY_USAGE_ACCOUNT_ID,
  removeUsageAccount,
  renameUsageAccount,
  selectUsageAccount,
  updateUsageAccount,
  type ZcodePlanAccountCommand
} from '../../shared/agent-accounts/usage-credentials/usage-provider-accounts'
import { clearZcodePlanApiKey, saveZcodePlanApiKey } from './zcode-plan-api-key-store'
import {
  assertOpens,
  catalogFile,
  secretSpec,
  siteOf,
  targetId,
  withCatalog
} from './zcode-plan-usage-accounts'

export async function applyZcodePlanAccountCommand(
  command: ZcodePlanAccountCommand
): Promise<boolean> {
  switch (command.command) {
    case 'add':
      await addAccount(command)
      return false
    case 'select':
      return selectAccount(command.accountId)
    case 'rename':
      await renameAccount(command.accountId, command.label)
      return false
    case 'update':
      return updateAccount(command)
    case 'remove':
      return removeAccount(command.accountId)
    case 'saveApiKey':
      return writeApiKey(command.accountId, command.apiKey)
    case 'clearApiKey':
      return clearApiKey(command.accountId)
  }
}

async function addAccount(
  command: Extract<ZcodePlanAccountCommand, { command: 'add' }>
): Promise<void> {
  await withCatalog(async (catalog) => {
    await catalogFile.writeUnlocked(
      addUsageAccount(
        catalog,
        {
          id: LEGACY_USAGE_ACCOUNT_ID,
          label: command.legacyLabel,
          createdAt: Date.now(),
          site: siteOf(command.legacySite)
        },
        {
          id: randomUUID(),
          label: command.label,
          createdAt: Date.now(),
          site: siteOf(command.site)
        }
      )
    )
  })
}

async function selectAccount(accountId: string): Promise<boolean> {
  return withCatalog(async (catalog) => {
    if (!catalog) {
      throw new Error('Account was not found')
    }
    const next = selectUsageAccount(catalog, accountId)
    await catalogFile.writeUnlocked(next)
    return next.activeId !== catalog.activeId
  })
}

async function renameAccount(accountId: string, label: string): Promise<void> {
  await withCatalog(async (catalog) => {
    if (!catalog) {
      throw new Error('Account was not found')
    }
    await catalogFile.writeUnlocked(renameUsageAccount(catalog, accountId, label))
  })
}

async function updateAccount(
  command: Extract<ZcodePlanAccountCommand, { command: 'update' }>
): Promise<boolean> {
  return withCatalog(async (catalog) => {
    if (!catalog) {
      throw new Error('Account was not found')
    }
    const site = siteOf(command.site)
    const current = catalog.accounts.find((account) => account.id === command.accountId)
    await catalogFile.writeUnlocked(
      updateUsageAccount(catalog, command.accountId, (account) => ({ ...account, site }))
    )
    return catalog.activeId === command.accountId && current?.site !== site
  })
}

async function removeAccount(accountId: string): Promise<boolean> {
  return withCatalog(async (catalog) => {
    if (!catalog) {
      throw new Error('Account was not found')
    }
    const next = removeUsageAccount(catalog, accountId)
    await (isLegacyUsageAccountId(accountId)
      ? clearZcodePlanApiKey()
      : clearExtraUsageAccountSecret(secretSpec(accountId)))
    await catalogFile.writeUnlocked(next.catalog)
    return catalog.activeId === accountId
  })
}

async function writeApiKey(accountId: string | null, key: string): Promise<boolean> {
  const trimmed = key.trim()
  if (!trimmed || /[\r\n]/.test(trimmed)) {
    throw new Error('GLM Coding Plan API key must be a single line')
  }
  return withCatalog(async (catalog) => {
    const id = targetId(catalog, accountId)
    await assertOpens(id)
    await (isLegacyUsageAccountId(id)
      ? saveZcodePlanApiKey(trimmed)
      : extraUsageAccountSecret(secretSpec(id)).save(trimmed))
    return (catalog?.activeId ?? LEGACY_USAGE_ACCOUNT_ID) === id
  })
}

async function clearApiKey(accountId: string | null): Promise<boolean> {
  return withCatalog(async (catalog) => {
    const id = targetId(catalog, accountId)
    await (isLegacyUsageAccountId(id)
      ? clearZcodePlanApiKey()
      : clearExtraUsageAccountSecret(secretSpec(id)))
    return (catalog?.activeId ?? LEGACY_USAGE_ACCOUNT_ID) === id
  })
}

export async function saveActiveZcodePlanApiKey(key: string): Promise<boolean> {
  return writeApiKey(null, key)
}

export async function clearActiveZcodePlanApiKey(): Promise<boolean> {
  return clearApiKey(null)
}
