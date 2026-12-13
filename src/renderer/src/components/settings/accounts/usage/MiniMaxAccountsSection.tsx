import { useEffect } from 'react'
import { ExternalLink, ShieldCheck } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { FeatureInteractionId } from '../../../../../../shared/feature-education/interactions/feature-interaction-catalog'
import type { ProviderRateLimits } from '../../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { Label } from '../../../ui/label'
import { MiniMaxIcon } from '../../../status-bar/accounts/provider-icons'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { getAccountsMiniMaxRowKeywords } from '../accounts-minimax-search'
import { DebouncedSettingsTextInput } from '../../form-controls/DebouncedSettingsTextInput'
import { MiniMaxCredentials, miniMaxStorageHelp } from './accounts-pane-minimax-credentials'
import { UsageProviderAccountSwitcher } from './usage-provider-account-switcher'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'
import { useMiniMaxCredentials } from './use-minimax-credentials'
import {
  usageCredentialAccessNotice,
  usageCredentialStoredLabel,
  type UsageCredentialHost
} from './usage-credential-host'
import type { UsageHostSettingsModel } from './use-usage-host-settings'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import { ACCOUNTS_SECTION_IDS } from '../accounts-search'

export function MiniMaxAccountsSection({
  host,
  usageSettings,
  miniMaxRateLimits,
  recordFeatureInteraction
}: {
  host: UsageCredentialHost
  usageSettings: UsageHostSettingsModel
  /** This computer's poll; null for another host, whose usage it does not describe. */
  miniMaxRateLimits: ProviderRateLimits | null
  recordFeatureInteraction: (featureId: FeatureInteractionId) => void
}): React.JSX.Element {
  const t = useTranslate()
  const credentials = useMiniMaxCredentials(host.owner)
  const { miniMaxCredentialBusy } = credentials
  const settings = usageSettings.settings
  const activeAccount = credentials.accounts.find((account) => account.active) ?? null
  const viewedAccount = credentials.viewedAccount
  const configured = activeAccount
    ? activeAccount.cookieConfigured || activeAccount.apiKeyConfigured
    : credentials.miniMaxConfigured || credentials.miniMaxApiKeyConfigured
  const endpoint = credentials.accountsStored
    ? (viewedAccount?.endpoint ?? settings?.minimaxEndpoint ?? '')
    : (settings?.minimaxEndpoint ?? '')
  const groupId = credentials.accountsStored
    ? (viewedAccount?.groupId ?? '')
    : (settings?.minimaxGroupId ?? '')
  const usageModels = credentials.accountsStored
    ? (viewedAccount?.usageModels ?? '')
    : (settings?.minimaxUsageModels ?? '')
  const consoleUrl =
    endpoint === 'cn'
      ? 'https://platform.minimaxi.com/console/usage'
      : 'https://platform.minimax.io/console/usage'
  const accessNotice = usageCredentialAccessNotice(host, credentials.access, t)
  const settingsUnavailable = settings === null
  useEffect(() => {
    if (!credentials.accountsStored || !activeAccount?.endpoint || settings === null) {
      return
    }
    if (
      activeAccount.endpoint === settings.minimaxEndpoint &&
      (activeAccount.groupId ?? '') === (settings.minimaxGroupId ?? '') &&
      (activeAccount.usageModels ?? '') === (settings.minimaxUsageModels ?? '')
    ) {
      return
    }
    void usageSettings.update({
      minimaxEndpoint: activeAccount.endpoint,
      minimaxGroupId: activeAccount.groupId ?? '',
      minimaxUsageModels: activeAccount.usageModels ?? 'general'
    })
  }, [
    activeAccount?.endpoint,
    activeAccount?.groupId,
    activeAccount?.id,
    activeAccount?.usageModels,
    credentials.accountsStored,
    settings,
    settings?.minimaxEndpoint,
    settings?.minimaxGroupId,
    settings?.minimaxUsageModels,
    usageSettings,
    usageSettings.update
  ])
  const handleMiniMaxEndpointChange = (value: string): void => {
    if ((value !== 'overseas' && value !== 'cn') || value === endpoint) {
      return
    }
    const nextEndpoint = value === 'cn' ? 'cn' : 'overseas'
    recordFeatureInteraction('usage-tracking')
    if (!credentials.accountsStored || !viewedAccount) {
      void usageSettings.update({ minimaxEndpoint: nextEndpoint })
      return
    }
    void credentials.updateAccount(viewedAccount.id, {
      endpoint: nextEndpoint,
      groupId: viewedAccount.groupId ?? '',
      usageModels: viewedAccount.usageModels ?? settings?.minimaxUsageModels ?? 'general'
    })
  }
  return (
    <div id={ACCOUNTS_SECTION_IDS.minimax} className="scroll-mt-6">
      <SettingsGroup
        title={
          <span className="flex items-center gap-2">
            <MiniMaxIcon size={16} />
            {t('auto.components.settings.AccountsPane.5d63bbfbec', 'MiniMax')}
          </span>
        }
        description={t(
          'auto.components.settings.AccountsPane.usageTracking',
          'Configure MiniMax usage tracking for your account.'
        )}
        action={
          <a
            href={consoleUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            {t('auto.components.settings.AccountsPane.0d8e77bc40', 'Open console')}
            <ExternalLink className="size-3" />
          </a>
        }
      >
        <div className="flex items-start gap-3 py-3">
          <ShieldCheck
            className={cn(
              'mt-0.5 size-4 shrink-0',
              configured ? 'text-foreground' : 'text-muted-foreground'
            )}
          />
          <div className="space-y-0.5">
            {accessNotice ? (
              <p className="text-xs font-medium">{accessNotice}</p>
            ) : (
              <p className="text-xs font-medium">
                {configured
                  ? usageCredentialStoredLabel(host, t)
                  : t(
                      'auto.components.settings.AccountsPane.credentialsNotSet',
                      'Credentials not set'
                    )}
              </p>
            )}
            <p className="text-xs text-muted-foreground">{miniMaxStorageHelp(host, t)}</p>
          </div>
        </div>

        {credentials.accounts.length > 0 ? (
          <UsageProviderAccountSwitcher
            accounts={credentials.accounts.map((account) => ({
              id: account.id,
              label: account.label,
              active: account.active,
              configured: account.cookieConfigured || account.apiKeyConfigured
            }))}
            accountsStored={credentials.accountsStored}
            viewedId={viewedAccount?.id ?? null}
            busy={miniMaxCredentialBusy}
            editable={credentials.editable}
            profileLabel={t('auto.components.settings.AccountsPane.f8a4b9d210', 'MiniMax endpoint')}
            defaultProfile={endpoint === 'cn' ? 'cn' : 'overseas'}
            profileOptions={[
              {
                value: 'overseas',
                label: t(
                  'auto.components.settings.AccountsPane.endpointOverseas',
                  'Overseas (platform.minimax.io)'
                )
              },
              {
                value: 'cn',
                label: t(
                  'auto.components.settings.AccountsPane.endpointChina',
                  'China (platform.minimaxi.com)'
                )
              }
            ]}
            onView={credentials.setViewedAccountId}
            onAdd={(input) =>
              credentials.addAccount({
                command: 'add',
                label: input.label,
                endpoint: input.profile === 'cn' ? 'cn' : 'overseas',
                groupId: '',
                usageModels: settings?.minimaxUsageModels || 'general',
                legacyLabel: input.legacyLabel,
                legacyEndpoint: settings?.minimaxEndpoint === 'cn' ? 'cn' : 'overseas',
                legacyGroupId: settings?.minimaxGroupId ?? '',
                legacyUsageModels: settings?.minimaxUsageModels ?? 'general'
              })
            }
            onRename={credentials.renameAccount}
            onRemove={credentials.removeAccount}
            onSelect={credentials.selectAccount}
          />
        ) : null}

        <SearchableSetting
          title={t('auto.components.settings.AccountsPane.f8a4b9d210', 'MiniMax endpoint')}
          description={t(
            'auto.components.settings.AccountsPane.0b3a9f6c2e',
            'Pick the host that matches your account. Both overseas (platform.minimax.io) and China (platform.minimaxi.com) accept either a session cookie or an API key.'
          )}
          keywords={getAccountsMiniMaxRowKeywords().endpoint}
          className="space-y-2 py-3"
        >
          <Label htmlFor="minimax-endpoint">
            {t('auto.components.settings.AccountsPane.f8a4b9d210', 'MiniMax endpoint')}
          </Label>
          <Select
            value={endpoint}
            onValueChange={handleMiniMaxEndpointChange}
            disabled={miniMaxCredentialBusy || settingsUnavailable}
          >
            <SelectTrigger id="minimax-endpoint" className="h-8 w-full text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[
                {
                  value: 'overseas',
                  label: t(
                    'auto.components.settings.AccountsPane.endpointOverseas',
                    'Overseas (platform.minimax.io)'
                  )
                },
                {
                  value: 'cn',
                  label: t(
                    'auto.components.settings.AccountsPane.endpointChina',
                    'China (platform.minimaxi.com)'
                  )
                }
              ].map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SearchableSetting>

        <MiniMaxCredentials
          credentials={credentials}
          host={host}
          miniMaxRateLimits={
            credentials.accountsStored && viewedAccount && !viewedAccount.active
              ? null
              : miniMaxRateLimits
          }
          consoleUrl={consoleUrl}
        />

        <div>
          <div className="flex items-center justify-between gap-3 pt-4 pb-3">
            <div className="space-y-1">
              <h4 className="text-xs font-semibold text-muted-foreground">
                {t('auto.components.settings.AccountsPane.9dd50d3f75', 'Advanced')}
              </h4>
              <p className="text-xs text-muted-foreground">
                {t(
                  'auto.components.settings.AccountsPane.174fb408f9',
                  'Leave these defaults alone unless MiniMax usage refresh points at the wrong workspace or model.'
                )}
              </p>
            </div>
          </div>

          <SearchableSetting
            title={t('auto.components.settings.AccountsPane.bf160bb6c0', 'Group ID override')}
            description={t(
              'auto.components.settings.AccountsPane.b1e2743313',
              'Optional. Leave blank to use minimax_group_id_v2 from the cookie.'
            )}
            keywords={getAccountsMiniMaxRowKeywords().groupId}
            className="space-y-2 py-3"
          >
            <Label>
              {t('auto.components.settings.AccountsPane.bf160bb6c0', 'Group ID override')}
            </Label>
            <DebouncedSettingsTextInput
              type="text"
              value={groupId}
              commit={(minimaxGroupId) => {
                if (!credentials.accountsStored || !viewedAccount) {
                  void usageSettings.update({ minimaxGroupId })
                  return
                }
                void credentials.updateAccount(viewedAccount.id, {
                  endpoint: viewedAccount.endpoint ?? 'overseas',
                  groupId: minimaxGroupId,
                  usageModels: viewedAccount.usageModels ?? 'general'
                })
              }}
              disabled={settingsUnavailable}
              placeholder={t(
                'auto.components.settings.AccountsPane.0747d6391a',
                'Use group ID from cookie'
              )}
              spellCheck={false}
              className="text-xs"
            />
          </SearchableSetting>

          <SearchableSetting
            title={t('auto.components.settings.AccountsPane.4ff2af7524', 'Usage model names')}
            description={t(
              'auto.components.settings.AccountsPane.5cf4b0f85f',
              'Optional comma-separated model names. Leave as general unless MiniMax returns a model-specific error.'
            )}
            keywords={getAccountsMiniMaxRowKeywords().model}
            className="space-y-2 py-3"
          >
            <Label>
              {t('auto.components.settings.AccountsPane.4ff2af7524', 'Usage model names')}
            </Label>
            <DebouncedSettingsTextInput
              type="text"
              value={usageModels}
              commit={(minimaxUsageModels) => {
                if (!credentials.accountsStored || !viewedAccount) {
                  void usageSettings.update({ minimaxUsageModels })
                  return
                }
                void credentials.updateAccount(viewedAccount.id, {
                  endpoint: viewedAccount.endpoint ?? 'overseas',
                  groupId: viewedAccount.groupId ?? '',
                  usageModels: minimaxUsageModels
                })
              }}
              disabled={settingsUnavailable}
              placeholder={t('auto.components.settings.AccountsPane.3c92b0d31c', 'general')}
              spellCheck={false}
              className="text-xs"
            />
          </SearchableSetting>
        </div>
      </SettingsGroup>
    </div>
  )
}
