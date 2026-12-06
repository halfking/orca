import type { ZcodePlanSite } from './zcode-plan-sites'

/** GLM and MiniMax each started as one secret file. Extra accounts keep that file as `legacy`. */

export type MiniMaxAccountCommand =
  | {
      command: 'add'
      label: string
      endpoint: 'overseas' | 'cn'
      groupId: string
      usageModels: string
      legacyLabel: string
      legacyEndpoint: 'overseas' | 'cn'
      legacyGroupId: string
      legacyUsageModels: string
    }
  | { command: 'select' | 'remove'; accountId: string }
  | { command: 'rename'; accountId: string; label: string }
  | {
      command: 'update'
      accountId: string
      endpoint: 'overseas' | 'cn'
      groupId: string
      usageModels: string
    }
  | { command: 'saveApiKey'; accountId: string; apiKey: string }
  | { command: 'saveCookie'; accountId: string; cookie: string }
  | { command: 'clearApiKey' | 'clearCookie'; accountId: string }

export type ZcodePlanAccountCommand =
  | {
      command: 'add'
      label: string
      site: ZcodePlanSite
      legacyLabel: string
      legacySite: ZcodePlanSite
    }
  | { command: 'select' | 'remove'; accountId: string }
  | { command: 'rename'; accountId: string; label: string }
  | { command: 'update'; accountId: string; site: ZcodePlanSite }
  | { command: 'saveApiKey'; accountId: string; apiKey: string }
  | { command: 'clearApiKey'; accountId: string }

export const LEGACY_USAGE_ACCOUNT_ID = 'legacy'
export const USAGE_ACCOUNT_LABEL_MAX = 80

const EXTRA_USAGE_ACCOUNT_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export type UsageAccountIdentity = {
  id: string
  label: string
  createdAt: number
}

export type UsageAccountCatalog<T extends UsageAccountIdentity> = {
  version: 1
  activeId: string
  accounts: T[]
}

export function isLegacyUsageAccountId(id: string): boolean {
  return id === LEGACY_USAGE_ACCOUNT_ID
}

export function isExtraUsageAccountId(id: string): boolean {
  return EXTRA_USAGE_ACCOUNT_ID.test(id)
}

export function isUsageAccountId(id: string): boolean {
  return isLegacyUsageAccountId(id) || isExtraUsageAccountId(id)
}

export function usageAccountLabel(label: string): string {
  const trimmed = label.trim()
  if (!trimmed || trimmed.length > USAGE_ACCOUNT_LABEL_MAX || /[\r\n]/.test(trimmed)) {
    throw new Error('Account name must be a single line of 1–80 characters')
  }
  return trimmed
}

export function addUsageAccount<T extends UsageAccountIdentity>(
  catalog: UsageAccountCatalog<T> | null,
  legacy: T,
  added: T
): UsageAccountCatalog<T> {
  if (!isExtraUsageAccountId(added.id)) {
    throw new Error('Account id is not valid')
  }
  const next = { ...added, label: usageAccountLabel(added.label) }
  if (!catalog) {
    if (!isLegacyUsageAccountId(legacy.id)) {
      throw new Error('The existing account must stay addressable')
    }
    const first = { ...legacy, label: usageAccountLabel(legacy.label) }
    return { version: 1, activeId: first.id, accounts: [first, next] }
  }
  if (catalog.accounts.some((account) => account.id === next.id)) {
    throw new Error('Account id is already in use')
  }
  return { ...catalog, accounts: [...catalog.accounts, next] }
}

export function selectUsageAccount<T extends UsageAccountIdentity>(
  catalog: UsageAccountCatalog<T>,
  accountId: string
): UsageAccountCatalog<T> {
  if (!catalog.accounts.some((account) => account.id === accountId)) {
    throw new Error('Account was not found')
  }
  return { ...catalog, activeId: accountId }
}

export function renameUsageAccount<T extends UsageAccountIdentity>(
  catalog: UsageAccountCatalog<T>,
  accountId: string,
  label: string
): UsageAccountCatalog<T> {
  return updateUsageAccount(catalog, accountId, (account) => ({
    ...account,
    label: usageAccountLabel(label)
  }))
}

export function updateUsageAccount<T extends UsageAccountIdentity>(
  catalog: UsageAccountCatalog<T>,
  accountId: string,
  patch: (account: T) => T
): UsageAccountCatalog<T> {
  let found = false
  const accounts = catalog.accounts.map((account) => {
    if (account.id !== accountId) {
      return account
    }
    found = true
    return patch(account)
  })
  if (!found) {
    throw new Error('Account was not found')
  }
  return { ...catalog, accounts }
}

export function removeUsageAccount<T extends UsageAccountIdentity>(
  catalog: UsageAccountCatalog<T>,
  accountId: string
): { catalog: UsageAccountCatalog<T> | null; removedId: string; nextActiveId: string | null } {
  if (!catalog.accounts.some((account) => account.id === accountId)) {
    throw new Error('Account was not found')
  }
  const accounts = catalog.accounts.filter((account) => account.id !== accountId)
  if (accounts.length === 0) {
    return { catalog: null, removedId: accountId, nextActiveId: null }
  }
  // Keep a one-account catalog so its endpoint or site is not dropped back onto host settings.
  const nextActiveId = catalog.activeId === accountId ? accounts[0].id : catalog.activeId
  return {
    catalog: { ...catalog, accounts, activeId: nextActiveId },
    removedId: accountId,
    nextActiveId
  }
}
