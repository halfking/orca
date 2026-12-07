import type { KaixuanProviderSettings } from '../provider-preset-types'

/** Built-in kaixuan presets start inactive; custom providers start empty. */
export const DEFAULT_KAIXUAN_PROVIDER_SETTINGS: KaixuanProviderSettings = {
  codexActiveProviderId: null,
  claudeActiveProviderId: null,
  opencodeActiveProviderId: null,
  customProviders: []
}
