import { readFile, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  credentialFileExists,
  inCredentialFileOrder,
  stageCredentialFile
} from './credential-file-io'
import {
  isUsageAccountId,
  type UsageAccountCatalog,
  type UsageAccountIdentity
} from '../../shared/agent-accounts/usage-credentials/usage-provider-accounts'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseUsageAccountCatalog<T extends UsageAccountIdentity>(
  raw: unknown,
  parseAccount: (value: unknown) => T
): UsageAccountCatalog<T> {
  if (
    !isRecord(raw) ||
    raw.version !== 1 ||
    typeof raw.activeId !== 'string' ||
    !Array.isArray(raw.accounts)
  ) {
    throw new Error('Usage account list could not be read')
  }
  const accounts = raw.accounts.map((account) => parseAccount(account))
  const ids = new Set(accounts.map((account) => account.id))
  if (
    accounts.length === 0 ||
    ids.size !== accounts.length ||
    !accounts.every((account) => isUsageAccountId(account.id)) ||
    !ids.has(raw.activeId)
  ) {
    throw new Error('Usage account list could not be read')
  }
  return { version: 1, activeId: raw.activeId, accounts }
}

function createCatalogFile<T extends UsageAccountIdentity>(
  fileName: string,
  parseAccount: (value: unknown) => T
): {
  path: () => string
  read: () => Promise<UsageAccountCatalog<T> | null>
  write: (catalog: UsageAccountCatalog<T> | null) => Promise<void>
  readUnlocked: () => Promise<UsageAccountCatalog<T> | null>
  writeUnlocked: (catalog: UsageAccountCatalog<T> | null) => Promise<void>
  parseAccount: (value: unknown) => T
} {
  const parse = parseAccount
  function path(): string {
    if (fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
      throw new Error('Usage account list path is not valid')
    }
    return join(homedir(), '.orca', fileName)
  }

  async function readUnlocked(): Promise<UsageAccountCatalog<T> | null> {
    const catalogPath = path()
    if (!(await credentialFileExists(catalogPath))) {
      return null
    }
    let raw: unknown
    try {
      raw = JSON.parse(await readFile(catalogPath, 'utf8'))
    } catch (error) {
      throw new Error('Usage account list could not be read', { cause: error })
    }
    return parseUsageAccountCatalog(raw, parse)
  }

  async function writeUnlocked(catalog: UsageAccountCatalog<T> | null): Promise<void> {
    const catalogPath = path()
    if (!catalog) {
      await rm(catalogPath, { force: true })
      return
    }
    await stageCredentialFile(catalogPath, `${JSON.stringify(catalog)}\n`, {
      durable: true,
      createDirectory: true
    })
  }

  return {
    path,
    parseAccount: parse,
    readUnlocked,
    writeUnlocked,
    read: () => inCredentialFileOrder(path(), readUnlocked),
    write: (catalog) => inCredentialFileOrder(path(), () => writeUnlocked(catalog))
  }
}

/** Bind a parser without exposing a half-built store. */
export function openUsageAccountCatalogFile<T extends UsageAccountIdentity>(
  fileName: string,
  parseAccount: (value: unknown) => T
): ReturnType<typeof createCatalogFile<T>> {
  return createCatalogFile(fileName, parseAccount)
}
