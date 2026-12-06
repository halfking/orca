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
  type MiniMaxAccountCommand
} from '../../shared/agent-accounts/usage-credentials/usage-provider-accounts'
import { clearMiniMaxApiKey, saveMiniMaxApiKey } from './minimax-api-key-store'
import {
  clearMiniMaxSessionCookie,
  hasMiniMaxSessionCookie,
  saveMiniMaxSessionCookie
} from './minimax-cookie-store'
import {
  apiSpec,
  assertOpens,
  bounded,
  catalogFile,
  cookieSpec,
  endpointOf,
  targetId,
  withCatalog,
  type MiniMaxAccountChange
} from './minimax-usage-accounts'

export async function applyMiniMaxAccountCommand(
  command: MiniMaxAccountCommand
): Promise<MiniMaxAccountChange> {
  switch (command.command) {
    case 'add':
      await addAccount(command)
      return { activeCredentialChanged: false, clearedActiveCookie: false }
    case 'select':
      return {
        activeCredentialChanged: await selectAccount(command.accountId),
        clearedActiveCookie: false
      }
    case 'rename':
      await renameAccount(command.accountId, command.label)
      return { activeCredentialChanged: false, clearedActiveCookie: false }
    case 'update':
      return {
        activeCredentialChanged: await updateAccount(command),
        clearedActiveCookie: false
      }
    case 'remove':
      return removeAccount(command.accountId)
    case 'saveApiKey':
      return {
        activeCredentialChanged: await writeApiKey(command.accountId, command.apiKey),
        clearedActiveCookie: false
      }
    case 'clearApiKey':
      return {
        activeCredentialChanged: await clearApiKey(command.accountId),
        clearedActiveCookie: false
      }
    case 'saveCookie':
      return {
        activeCredentialChanged: await writeCookie(command.accountId, command.cookie),
        clearedActiveCookie: false
      }
    case 'clearCookie':
      return clearCookie(command.accountId)
  }
}

async function addAccount(
  command: Extract<MiniMaxAccountCommand, { command: 'add' }>
): Promise<void> {
  await withCatalog(async (catalog) => {
    const next = addUsageAccount(
      catalog,
      {
        id: LEGACY_USAGE_ACCOUNT_ID,
        label: command.legacyLabel,
        createdAt: Date.now(),
        endpoint: endpointOf(command.legacyEndpoint),
        groupId: bounded(command.legacyGroupId, 128, 'Group ID'),
        usageModels: bounded(command.legacyUsageModels, 512, 'Usage models')
      },
      {
        id: randomUUID(),
        label: command.label,
        createdAt: Date.now(),
        endpoint: endpointOf(command.endpoint),
        groupId: bounded(command.groupId, 128, 'Group ID'),
        usageModels: bounded(command.usageModels, 512, 'Usage models')
      }
    )
    await catalogFile.writeUnlocked(next)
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
  command: Extract<MiniMaxAccountCommand, { command: 'update' }>
): Promise<boolean> {
  return withCatalog(async (catalog) => {
    if (!catalog) {
      throw new Error('Account was not found')
    }
    const current = catalog.accounts.find((account) => account.id === command.accountId)
    const endpoint = endpointOf(command.endpoint)
    const groupId = bounded(command.groupId, 128, 'Group ID')
    const usageModels = bounded(command.usageModels, 512, 'Usage models')
    await catalogFile.writeUnlocked(
      updateUsageAccount(catalog, command.accountId, (account) => ({
        ...account,
        endpoint,
        groupId,
        usageModels
      }))
    )
    return (
      catalog.activeId === command.accountId &&
      (current?.endpoint !== endpoint ||
        current.groupId !== groupId ||
        current.usageModels !== usageModels)
    )
  })
}

async function removeAccount(accountId: string): Promise<MiniMaxAccountChange> {
  return withCatalog(async (catalog) => {
    if (!catalog) {
      throw new Error('Account was not found')
    }
    const next = removeUsageAccount(catalog, accountId)
    const wasActive = catalog.activeId === accountId
    if (isLegacyUsageAccountId(accountId)) {
      const hadCookie = await hasMiniMaxSessionCookie()
      await clearMiniMaxApiKey()
      await clearMiniMaxSessionCookie()
      await catalogFile.writeUnlocked(next.catalog)
      return { activeCredentialChanged: wasActive, clearedActiveCookie: wasActive && hadCookie }
    }
    const hadCookie = await extraUsageAccountSecret(cookieSpec(accountId)).has()
    await clearExtraUsageAccountSecret(apiSpec(accountId))
    await clearExtraUsageAccountSecret(cookieSpec(accountId))
    await catalogFile.writeUnlocked(next.catalog)
    return { activeCredentialChanged: wasActive, clearedActiveCookie: wasActive && hadCookie }
  })
}

async function writeApiKey(accountId: string | null, key: string): Promise<boolean> {
  const trimmed = key.trim()
  if (!trimmed || /[\r\n]/.test(trimmed)) {
    throw new Error('MiniMax API key must be a single line')
  }
  return withCatalog(async (catalog) => {
    const id = targetId(catalog, accountId)
    await assertOpens(id, 'apiKey')
    await (isLegacyUsageAccountId(id)
      ? saveMiniMaxApiKey(trimmed)
      : extraUsageAccountSecret(apiSpec(id)).save(trimmed))
    return (catalog?.activeId ?? LEGACY_USAGE_ACCOUNT_ID) === id
  })
}

async function clearApiKey(accountId: string | null): Promise<boolean> {
  return withCatalog(async (catalog) => {
    const id = targetId(catalog, accountId)
    await (isLegacyUsageAccountId(id)
      ? clearMiniMaxApiKey()
      : clearExtraUsageAccountSecret(apiSpec(id)))
    return (catalog?.activeId ?? LEGACY_USAGE_ACCOUNT_ID) === id
  })
}

async function writeCookie(accountId: string | null, cookie: string): Promise<boolean> {
  const trimmed = cookie.trim()
  if (!trimmed || /[\r\n]/.test(trimmed)) {
    throw new Error('MiniMax session cookie must be a single line')
  }
  return withCatalog(async (catalog) => {
    const id = targetId(catalog, accountId)
    await assertOpens(id, 'cookie')
    await (isLegacyUsageAccountId(id)
      ? saveMiniMaxSessionCookie(trimmed)
      : extraUsageAccountSecret(cookieSpec(id)).save(trimmed))
    return (catalog?.activeId ?? LEGACY_USAGE_ACCOUNT_ID) === id
  })
}

async function clearCookie(accountId: string | null): Promise<MiniMaxAccountChange> {
  return withCatalog(async (catalog) => {
    const id = targetId(catalog, accountId)
    const active = (catalog?.activeId ?? LEGACY_USAGE_ACCOUNT_ID) === id
    const hadCookie = isLegacyUsageAccountId(id)
      ? await hasMiniMaxSessionCookie()
      : await extraUsageAccountSecret(cookieSpec(id)).has()
    await (isLegacyUsageAccountId(id)
      ? clearMiniMaxSessionCookie()
      : clearExtraUsageAccountSecret(cookieSpec(id)))
    return { activeCredentialChanged: active, clearedActiveCookie: active && hadCookie }
  })
}

export async function saveActiveMiniMaxApiKey(key: string): Promise<boolean> {
  return writeApiKey(null, key)
}

export async function clearActiveMiniMaxApiKey(): Promise<boolean> {
  return clearApiKey(null)
}

export async function saveActiveMiniMaxCookie(cookie: string): Promise<boolean> {
  return writeCookie(null, cookie)
}

export async function clearActiveMiniMaxCookie(): Promise<MiniMaxAccountChange> {
  return clearCookie(null)
}
