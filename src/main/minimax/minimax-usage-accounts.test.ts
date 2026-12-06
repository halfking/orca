import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type * as NodeOs from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setSecretStore, _resetSecretStoreForTests } from '../../shared/secure-storage/secret-store'

const dirs = vi.hoisted(() => ({ home: '' }))

vi.mock('node:os', async () => {
  const actual = await vi.importActual<typeof NodeOs>('node:os')
  return { ...actual, homedir: () => dirs.home }
})

function isUsageCatalog(value: unknown): value is { accounts: { id: string; label: string }[] } {
  if (typeof value !== 'object' || value === null || !('accounts' in value)) {
    return false
  }
  const accounts = value.accounts
  return (
    Array.isArray(accounts) &&
    accounts.every(
      (account) =>
        typeof account === 'object' &&
        account !== null &&
        'id' in account &&
        'label' in account &&
        typeof account.id === 'string' &&
        typeof account.label === 'string'
    )
  )
}

describe('GLM and MiniMax account secrets', () => {
  beforeEach(() => {
    dirs.home = mkdtempSync(join(tmpdir(), 'orca-usage-accounts-'))
    setSecretStore({
      isEncryptionAvailable: () => true,
      encryptString: (plaintext) => Buffer.from(`encrypted:${plaintext}`),
      decryptString: (ciphertext) => ciphertext.toString().slice('encrypted:'.length),
      describeProtectionGap: () => null
    })
  })

  afterEach(async () => {
    const { clearMiniMaxApiKey } = await import('./minimax-api-key-store')
    const { clearZcodePlanApiKey } = await import('../zcode/zcode-plan-api-key-store')
    await clearMiniMaxApiKey()
    await clearZcodePlanApiKey()
    rmSync(dirs.home, { recursive: true, force: true })
    _resetSecretStoreForTests()
  })

  function accountId(fileName: string, label: string): string {
    const parsed: unknown = JSON.parse(readFileSync(join(dirs.home, '.orca', fileName), 'utf8'))
    if (!isUsageCatalog(parsed)) {
      throw new Error(`Missing account ${label}`)
    }
    const account = parsed.accounts.find((item) => item.label === label)
    if (!account) {
      throw new Error(`Missing account ${label}`)
    }
    return account.id
  }

  it('keeps each MiniMax API key when a second account is added and selected', async () => {
    const accounts = await import('./minimax-usage-account-commands')
    const { readActiveMiniMaxUsageConfig } = await import('./minimax-usage-accounts')
    await accounts.applyMiniMaxAccountCommand({
      command: 'add',
      label: 'Work',
      endpoint: 'cn',
      groupId: '',
      usageModels: 'general',
      legacyLabel: 'Account 1',
      legacyEndpoint: 'overseas',
      legacyGroupId: 'group-1',
      legacyUsageModels: 'general'
    })
    const workId = accountId('minimax-usage-accounts.json', 'Work')
    await accounts.saveActiveMiniMaxApiKey('legacy-key')
    await accounts.applyMiniMaxAccountCommand({
      command: 'saveApiKey',
      accountId: workId,
      apiKey: 'work-key'
    })
    expect((await readActiveMiniMaxUsageConfig())?.apiKey).toBe('legacy-key')
    await accounts.applyMiniMaxAccountCommand({ command: 'select', accountId: workId })
    const active = await readActiveMiniMaxUsageConfig()
    expect(active).toMatchObject({ apiKey: 'work-key', endpoint: 'cn', groupId: '' })
    await accounts.applyMiniMaxAccountCommand({ command: 'select', accountId: 'legacy' })
    expect(await readActiveMiniMaxUsageConfig()).toMatchObject({
      apiKey: 'legacy-key',
      endpoint: 'overseas',
      groupId: 'group-1'
    })
  })

  it('keeps each GLM Coding Plan key when a second account is added and selected', async () => {
    const accounts = await import('../zcode/zcode-plan-usage-account-commands')
    const { readActiveZcodePlanUsageConfig } = await import('../zcode/zcode-plan-usage-accounts')
    await accounts.applyZcodePlanAccountCommand({
      command: 'add',
      label: 'Mainland',
      site: 'bigmodel',
      legacyLabel: 'Account 1',
      legacySite: 'zai'
    })
    const mainlandId = accountId('zcode-plan-usage-accounts.json', 'Mainland')
    await accounts.saveActiveZcodePlanApiKey('zai-key')
    await accounts.applyZcodePlanAccountCommand({
      command: 'saveApiKey',
      accountId: mainlandId,
      apiKey: 'bigmodel-key'
    })
    expect((await readActiveZcodePlanUsageConfig())?.apiKey).toBe('zai-key')
    await accounts.applyZcodePlanAccountCommand({ command: 'select', accountId: mainlandId })
    expect(await readActiveZcodePlanUsageConfig()).toEqual({
      apiKey: 'bigmodel-key',
      site: 'bigmodel'
    })
    await accounts.applyZcodePlanAccountCommand({ command: 'remove', accountId: mainlandId })
    expect(await readActiveZcodePlanUsageConfig()).toEqual({
      apiKey: 'zai-key',
      site: 'zai'
    })
  })
})
