import { describe, expect, it } from 'vitest'
import {
  addUsageAccount,
  LEGACY_USAGE_ACCOUNT_ID,
  removeUsageAccount,
  renameUsageAccount,
  selectUsageAccount,
  usageAccountLabel,
  type UsageAccountIdentity
} from './usage-provider-accounts'

const EXTRA_A = '11111111-1111-4111-8111-111111111111'
const EXTRA_B = '22222222-2222-4222-8222-222222222222'

type Row = UsageAccountIdentity & { token: string }

function row(id: string, token: string, label = id): Row {
  return { id, label, createdAt: 1, token }
}

describe('usage provider accounts', () => {
  it('keeps the original account and its secret identity when a second account is added', () => {
    const legacy = row(LEGACY_USAGE_ACCOUNT_ID, 'key-legacy', 'Account 1')
    const stored = addUsageAccount(null, legacy, row(EXTRA_A, 'key-a', 'Work'))
    expect(stored.activeId).toBe(LEGACY_USAGE_ACCOUNT_ID)
    expect(stored.accounts.map((account) => account.token)).toEqual(['key-legacy', 'key-a'])
    const withBoth = addUsageAccount(stored, legacy, row(EXTRA_B, 'key-b', 'Personal'))
    expect(withBoth.accounts.map((account) => [account.id, account.token])).toEqual([
      [LEGACY_USAGE_ACCOUNT_ID, 'key-legacy'],
      [EXTRA_A, 'key-a'],
      [EXTRA_B, 'key-b']
    ])
    expect(withBoth.activeId).toBe(LEGACY_USAGE_ACCOUNT_ID)
  })

  it('switches the active account without dropping the other key', () => {
    const stored = addUsageAccount(
      null,
      row(LEGACY_USAGE_ACCOUNT_ID, 'key-legacy'),
      row(EXTRA_A, 'key-a')
    )
    const selected = selectUsageAccount(stored, EXTRA_A)
    expect(selected.activeId).toBe(EXTRA_A)
    expect(selected.accounts.map((account) => account.token)).toEqual(['key-legacy', 'key-a'])
  })

  it('removes only the named account and falls back to the original file', () => {
    const stored = addUsageAccount(
      null,
      row(LEGACY_USAGE_ACCOUNT_ID, 'key-legacy'),
      row(EXTRA_A, 'key-a')
    )
    const removedExtra = removeUsageAccount(selectUsageAccount(stored, EXTRA_A), EXTRA_A)
    expect(removedExtra.removedId).toBe(EXTRA_A)
    expect(removedExtra.nextActiveId).toBe(LEGACY_USAGE_ACCOUNT_ID)
    expect(removedExtra.catalog?.accounts.map((account) => account.token)).toEqual(['key-legacy'])
    expect(removedExtra.catalog?.activeId).toBe(LEGACY_USAGE_ACCOUNT_ID)
    const removedLegacy = removeUsageAccount(stored, LEGACY_USAGE_ACCOUNT_ID)
    expect(removedLegacy.catalog?.accounts.map((account) => account.token)).toEqual(['key-a'])
    expect(removedLegacy.catalog?.activeId).toBe(EXTRA_A)
    expect(removedLegacy.nextActiveId).toBe(EXTRA_A)
  })

  it('renames one account and rejects names that could not round-trip', () => {
    const stored = addUsageAccount(
      null,
      row(LEGACY_USAGE_ACCOUNT_ID, 'key-legacy', 'Account 1'),
      row(EXTRA_A, 'key-a', 'Work')
    )
    const renamed = renameUsageAccount(stored, EXTRA_A, '  Studio  ')
    expect(renamed.accounts.map((account) => account.label)).toEqual(['Account 1', 'Studio'])
    expect(() => usageAccountLabel('a\nb')).toThrow(/single line/)
    expect(() =>
      addUsageAccount(null, row(LEGACY_USAGE_ACCOUNT_ID, 'k'), row('../x', 'k'))
    ).toThrow(/not valid/)
  })
})
