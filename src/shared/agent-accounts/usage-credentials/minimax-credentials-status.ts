import type { SecretAtRestProtection } from '../../secure-storage/secret-at-rest-protection'

export type MiniMaxUsageAccountSummary = {
  id: string
  label: string
  active: boolean
  cookieConfigured: boolean
  apiKeyConfigured: boolean
  cookieProtection: SecretAtRestProtection | null
  apiKeyProtection: SecretAtRestProtection | null
  cookieUnreadable?: 'sealed-elsewhere' | 'unreadable'
  apiKeyUnreadable?: 'sealed-elsewhere' | 'unreadable'
  /** Absent until a second account is stored; Settings then uses the host setting. */
  endpoint?: 'overseas' | 'cn'
  groupId?: string
  usageModels?: string
}

export type MiniMaxCredentialsStatus = {
  configured: boolean
  cookieConfigured: boolean
  apiKeyConfigured: boolean
  /** How each stored credential sits on disk, so Settings can warn when it is unsealed. */
  cookieProtection: SecretAtRestProtection | null
  apiKeyProtection: SecretAtRestProtection | null
  /** False on a host without the desktop's cookie jar (orcad); older hosts omit it. */
  sessionCookieSupported?: boolean
  /** Set when the saved file cannot be used here; 'sealed-elsewhere' means the other Orca app
   *  on that machine (desktop vs orcad) saved it. */
  cookieUnreadable?: 'sealed-elsewhere' | 'unreadable'
  apiKeyUnreadable?: 'sealed-elsewhere' | 'unreadable'
  /** Present on hosts that can store more than one MiniMax account. Older hosts omit it. */
  accounts?: MiniMaxUsageAccountSummary[]
  activeAccountId?: string
  accountsStored?: boolean
}
