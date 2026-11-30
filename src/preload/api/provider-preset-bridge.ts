import { ipcRenderer } from 'electron'
import type {
  ProviderPresetAgentId,
  ProviderPresetApplyResult,
  ProviderPresetDefinition
} from '../../shared/provider-preset-types'
import type { PreloadApi } from '../api-types'

export type ProviderPresetsApi = {
  applyCodex: (args: {
    provider: ProviderPresetDefinition | null
    apiKey?: string | null
    knownProviders: readonly ProviderPresetDefinition[]
  }) => Promise<ProviderPresetApplyResult>
  applyClaude: (args: {
    provider: ProviderPresetDefinition | null
    apiKey?: string | null
    configDirName?: string
  }) => Promise<ProviderPresetApplyResult>
  applyOpenCode: (args: {
    provider: ProviderPresetDefinition | null
    apiKey?: string | null
    knownProviders: readonly ProviderPresetDefinition[]
  }) => Promise<ProviderPresetApplyResult>
  getCurrent: (args: {
    agentId: ProviderPresetAgentId
    knownProviders: readonly ProviderPresetDefinition[]
  }) => Promise<{ providerId: string | null; configPath: string }>
}

export const providerPresetsApi = {
  applyCodex: (args: {
    provider: ProviderPresetDefinition | null
    apiKey?: string | null
    knownProviders: readonly ProviderPresetDefinition[]
  }): Promise<ProviderPresetApplyResult> => ipcRenderer.invoke('providerPresets:applyCodex', args),
  applyClaude: (args: {
    provider: ProviderPresetDefinition | null
    apiKey?: string | null
    configDirName?: string
  }): Promise<ProviderPresetApplyResult> => ipcRenderer.invoke('providerPresets:applyClaude', args),
  applyOpenCode: (args: {
    provider: ProviderPresetDefinition | null
    apiKey?: string | null
    knownProviders: readonly ProviderPresetDefinition[]
  }): Promise<ProviderPresetApplyResult> =>
    ipcRenderer.invoke('providerPresets:applyOpenCode', args),
  getCurrent: (args: {
    agentId: ProviderPresetAgentId
    knownProviders: readonly ProviderPresetDefinition[]
  }): Promise<{ providerId: string | null; configPath: string }> =>
    ipcRenderer.invoke('providerPresets:getCurrent', args)
} satisfies PreloadApi['providerPresets']
