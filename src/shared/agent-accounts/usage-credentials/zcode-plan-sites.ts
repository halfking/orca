import type { SecretAtRestProtection } from '../../secure-storage/secret-at-rest-protection'

/** GLM Coding Plan sites share provider ID zcode: international Z.AI and mainland BigModel. */
export type ZcodePlanSite = 'zai' | 'bigmodel'

export const ZCODE_PLAN_SITE_BASE_URLS: Record<ZcodePlanSite, string> = {
  zai: 'https://api.z.ai',
  bigmodel: 'https://open.bigmodel.cn'
}

export const ZCODE_PLAN_SITE_CONSOLE_URLS: Record<ZcodePlanSite, string> = {
  zai: 'https://z.ai/manage-apikey',
  bigmodel: 'https://open.bigmodel.cn/usercenter/proj-mgmt/apikeys'
}

export type ZcodePlanUsageAccountSummary = {
  id: string
  label: string
  active: boolean
  apiKeyConfigured: boolean
  apiKeyProtection: SecretAtRestProtection | null
  apiKeyUnreadable?: 'sealed-elsewhere' | 'unreadable'
  /** Absent until a second account is stored; Settings then uses the host setting. */
  site?: ZcodePlanSite
}

export type ZcodePlanCredentialsStatus = {
  detailsUnavailable?: boolean
  apiKeyConfigured: boolean
  zcodeCliConfigured: boolean
  apiKeyProtection: SecretAtRestProtection | null
  /** Set when the saved file cannot be used here; 'sealed-elsewhere' means the other Orca app
   *  on that machine (desktop vs orcad) saved it. */
  apiKeyUnreadable?: 'sealed-elsewhere' | 'unreadable'
  /** Present on hosts that can store more than one GLM Coding Plan account. Older hosts omit it. */
  accounts?: ZcodePlanUsageAccountSummary[]
  activeAccountId?: string
  accountsStored?: boolean
}
