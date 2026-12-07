import type { GlobalSettings } from './global-settings-types'

/** Empty usage-key defaults. Live keys live in the encrypted credential files, not here. */
export const DEFAULT_USAGE_CREDENTIAL_SETTINGS: Pick<
  GlobalSettings,
  | 'opencodeSessionCookie'
  | 'opencodeWorkspaceId'
  | 'minimaxGroupId'
  | 'minimaxUsageModels'
  | 'minimaxEndpoint'
  | 'zcodePlanSite'
  | 'geminiCliOAuthEnabled'
  | 'claudeOAuthUsageEnabled'
> = {
  opencodeSessionCookie: '',
  opencodeWorkspaceId: '',
  minimaxGroupId: '',
  minimaxUsageModels: 'general',
  minimaxEndpoint: 'overseas',
  zcodePlanSite: 'zai',
  geminiCliOAuthEnabled: false,
  claudeOAuthUsageEnabled: true
}
