import { useEffect, useState } from 'react'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { ExternalLink, Loader2, RefreshCw, ShieldCheck } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  ZCODE_PLAN_SITE_CONSOLE_URLS,
  type ZcodePlanSite
} from '../../../../../../shared/agent-accounts/usage-credentials/zcode-plan-sites'
import { cn } from '@/lib/class-names'
import { useAppStore } from '../../../../store/index'
import { useNow } from '../../../../lib/window-activity/use-now'
import { Button } from '../../../ui/button'
import { Label } from '../../../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { collectZcodeUsageWindows, ZcodeUsageWindowView } from './zcode-plan-usage-windows'
import { useZcodePlanCredentials } from './use-zcode-plan-credentials'
import { UsageProviderAccountSwitcher } from './usage-provider-account-switcher'
import { ZcodeCliSetupSection } from '../../agents/launch/ZcodeCliSetupSection'
import {
  usageCredentialAccessNotice,
  usageCredentialSealedElsewhere,
  usageCredentialUnreadableNotice,
  type UsageCredentialHost
} from './usage-credential-host'
import { ZcodePlanApiKeyField } from './zcode-plan-api-key-field'
import type { UsageHostSettingsModel } from './use-usage-host-settings'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import { appStoreActions } from '@/store/actions'

const SEARCH_KEYWORDS = [
  'glm',
  'zai',
  'z.ai',
  'zhipu',
  'bigmodel',
  'coding plan',
  'usage',
  'rate limit',
  'zcode'
]

function siteLabel(site: ZcodePlanSite, t: Translate = translate): string {
  if (site === 'bigmodel') {
    return t(
      'auto.components.settings.ZcodePlanAccountsSection.site.bigmodel',
      'Zhipu · BigModel (open.bigmodel.cn)'
    )
  }
  return t('auto.components.settings.ZcodePlanAccountsSection.site.zai', 'Z.AI (z.ai)')
}

export function ZcodePlanAccountsSection({
  host,
  usageSettings
}: {
  host: UsageCredentialHost
  usageSettings: UsageHostSettingsModel
}): React.JSX.Element {
  const t = useTranslate()
  const refreshZcodeRateLimits = appStoreActions.refreshZcodeRateLimits
  const storeZcodeUsage = useAppStore((s) => s.rateLimits.zcode)
  const hostLabel = host.label
  // This computer’s usage poll cannot describe another host’s plan.
  const zcodeUsage = hostLabel === null ? storeZcodeUsage : null
  const {
    status,
    access,
    apiKeyDraft,
    setApiKeyDraft,
    credentialBusy,
    saveApiKey,
    clearApiKey,
    accounts,
    accountsStored,
    viewedAccount,
    setViewedAccountId,
    addAccount,
    renameAccount,
    removeAccount,
    selectAccount,
    updateAccount
  } = useZcodePlanCredentials(zcodeUsage?.updatedAt, host.owner)
  const [refreshing, setRefreshing] = useState(false)
  const now = useNow(60_000)

  const webClient = isWebClientLocation()
  const credentialEditable = !webClient && access === 'ready'
  const accessNotice = usageCredentialAccessNotice(host, access, t)
  const apiKeyConfigured = status?.apiKeyConfigured === true
  const settingsSite = usageSettings.settings?.zcodePlanSite
  const site = accountsStored
    ? (viewedAccount?.site ?? settingsSite)
    : (settingsSite ?? (!webClient && hostLabel === null ? 'zai' : undefined))
  const formKeyConfigured = viewedAccount ? viewedAccount.apiKeyConfigured : apiKeyConfigured
  const formKeyProtection = viewedAccount
    ? viewedAccount.apiKeyProtection
    : (status?.apiKeyProtection ?? null)
  const formKeyUnreadable = viewedAccount
    ? viewedAccount.apiKeyUnreadable
    : status?.apiKeyUnreadable
  const siteEditable = credentialEditable && usageSettings.settings !== null
  const unreadableNotice = usageCredentialUnreadableNotice(host, formKeyUnreadable, t)
  const keyEditable = credentialEditable && !usageCredentialSealedElsewhere(host, formKeyUnreadable)
  const detailsUnavailable = webClient || status?.detailsUnavailable === true
  const consoleUrl = site ? ZCODE_PLAN_SITE_CONSOLE_URLS[site] : undefined

  useEffect(() => {
    const active = accounts.find((account) => account.active)
    const settings = usageSettings.settings
    if (
      !accountsStored ||
      !active?.site ||
      settings === null ||
      settings.zcodePlanSite === active.site
    ) {
      return
    }
    void usageSettings.update({ zcodePlanSite: active.site })
  }, [accounts, accountsStored, usageSettings])
  const handleSiteChange = (value: string): void => {
    if (!siteEditable || (value !== 'zai' && value !== 'bigmodel') || value === site) {
      return
    }
    const nextSite = value === 'bigmodel' ? 'bigmodel' : 'zai'
    if (!accountsStored || !viewedAccount) {
      void usageSettings.update({ zcodePlanSite: nextSite })
      return
    }
    void updateAccount(viewedAccount.id, nextSite)
  }

  const handleRefreshUsage = async (): Promise<void> => {
    setRefreshing(true)
    try {
      await refreshZcodeRateLimits()
    } finally {
      setRefreshing(false)
    }
  }

  const usage = zcodeUsage ?? null
  const usageWindows = collectZcodeUsageWindows(usage)
  const staleUsageError = usage?.status === 'error' ? (usage.error ?? null) : null

  return (
    <div id="accounts-zcode" className="scroll-mt-6">
      <SettingsGroup
        title={
          <span className="flex items-center gap-2">
            <AgentIcon agent="zcode" size={16} />
            {t('auto.components.settings.ZcodePlanAccountsSection.title', 'GLM Coding Plan')}
          </span>
        }
        description={t(
          'auto.components.settings.ZcodePlanAccountsSection.subtitle',
          'Track Z.AI or Zhipu (BigModel) GLM Coding Plan usage in the status bar. Save the plan API key here — no ZCode CLI setup needed.'
        )}
        action={
          consoleUrl ? (
            <a
              href={consoleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              {t('auto.components.settings.ZcodePlanAccountsSection.consoleLink', 'Get API key')}
              <ExternalLink className="size-3" />
            </a>
          ) : null
        }
      >
        <div className="flex items-start gap-3 py-3">
          <ShieldCheck
            className={cn(
              'mt-0.5 size-4 shrink-0',
              apiKeyConfigured ? 'text-foreground' : 'text-muted-foreground'
            )}
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            {accessNotice ? (
              <p className="text-xs font-medium">{accessNotice}</p>
            ) : detailsUnavailable ? (
              <p className="text-xs text-muted-foreground">
                {t(
                  'auto.components.settings.ZcodePlanAccountsSection.detailsUnavailable',
                  'Plan credential details are only readable on the computer running Orca.'
                )}
              </p>
            ) : apiKeyConfigured ? (
              <>
                <p className="text-xs font-medium">
                  {t(
                    'auto.components.settings.ZcodePlanAccountsSection.keyStored',
                    'API key saved · {{value0}}',
                    { value0: siteLabel(site ?? 'zai', t) }
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {hostLabel === null
                    ? t(
                        'auto.components.settings.ZcodePlanAccountsSection.keyStoredHelp',
                        'Stored locally and sent only to the selected site for usage refreshes. It takes priority over the ZCode CLI sign-in.'
                      )
                    : t(
                        'auto.components.settings.ZcodePlanAccountsSection.keyStoredOnHostHelp',
                        'Stored on {{host}} and sent from there only to the selected site for usage refreshes. It takes priority over the ZCode CLI sign-in.',
                        { host: hostLabel }
                      )}
                </p>
              </>
            ) : status?.zcodeCliConfigured ? (
              <>
                <p className="text-xs font-medium">
                  {t(
                    'auto.components.settings.ZcodePlanAccountsSection.usingCli',
                    'Using the ZCode CLI sign-in'
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {hostLabel === null
                    ? t(
                        'auto.components.settings.ZcodePlanAccountsSection.usingCliHelp',
                        'Orca reads the selected Coding Plan from the ZCode CLI credential store on this computer. Save an API key below to link the plan here instead.'
                      )
                    : t(
                        'auto.components.settings.ZcodePlanAccountsSection.usingCliOnHostHelp',
                        'Orca reads the selected Coding Plan from the ZCode CLI credential store on {{host}}. Save an API key below to link the plan there instead.',
                        { host: hostLabel }
                      )}
                </p>
              </>
            ) : (
              <>
                <p className="text-xs font-medium">
                  {t(
                    'auto.components.settings.ZcodePlanAccountsSection.notConfigured',
                    'No GLM Coding Plan linked'
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {hostLabel === null
                    ? t(
                        'auto.components.settings.ZcodePlanAccountsSection.notConfiguredHelp',
                        'Save the plan API key below, or sign in with the ZCode CLI on this computer.'
                      )
                    : t(
                        'auto.components.settings.ZcodePlanAccountsSection.notConfiguredOnHostHelp',
                        'Save the plan API key below, or sign in with the ZCode CLI on {{host}}.',
                        { host: hostLabel }
                      )}
                </p>
              </>
            )}
            {staleUsageError ? <p className="text-xs text-destructive">{staleUsageError}</p> : null}
          </div>
          {hostLabel === null ? (
            <Button
              variant="outline"
              size="xs"
              disabled={refreshing}
              onClick={() => void handleRefreshUsage()}
              className="shrink-0"
            >
              {refreshing ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <RefreshCw className="size-3" />
              )}
              {t('auto.components.settings.ZcodePlanAccountsSection.refreshUsage', 'Refresh usage')}
            </Button>
          ) : null}
        </div>

        {accounts.length > 0 ? (
          <UsageProviderAccountSwitcher
            accounts={accounts.map((account) => ({
              id: account.id,
              label: account.label,
              active: account.active,
              configured: account.apiKeyConfigured
            }))}
            accountsStored={accountsStored}
            viewedId={viewedAccount?.id ?? null}
            busy={credentialBusy}
            editable={credentialEditable}
            profileLabel={t(
              'auto.components.settings.ZcodePlanAccountsSection.siteTitle',
              'Plan site'
            )}
            defaultProfile={site === 'bigmodel' ? 'bigmodel' : 'zai'}
            profileOptions={[
              { value: 'zai', label: siteLabel('zai', t) },
              { value: 'bigmodel', label: siteLabel('bigmodel', t) }
            ]}
            onView={setViewedAccountId}
            onAdd={(input) =>
              addAccount({
                command: 'add',
                label: input.label,
                site: input.profile === 'bigmodel' ? 'bigmodel' : 'zai',
                legacyLabel: input.legacyLabel,
                legacySite: settingsSite === 'bigmodel' ? 'bigmodel' : 'zai'
              })
            }
            onRename={renameAccount}
            onRemove={removeAccount}
            onSelect={selectAccount}
          />
        ) : null}

        {webClient ? (
          <p className="text-xs text-muted-foreground">
            {t(
              'auto.components.settings.ZcodePlanAccountsSection.hostOnly',
              'Change the plan site and API key in the desktop app on the computer running Orca.'
            )}
          </p>
        ) : null}

        <SearchableSetting
          title={t('auto.components.settings.ZcodePlanAccountsSection.siteTitle', 'Plan site')}
          description={t(
            'auto.components.settings.ZcodePlanAccountsSection.siteDescription',
            'Pick the console your Coding Plan belongs to: Z.AI for the international site, Zhipu BigModel for the mainland site.'
          )}
          keywords={SEARCH_KEYWORDS}
          className="space-y-2 py-3"
        >
          <Label htmlFor="zcode-plan-site">
            {t('auto.components.settings.ZcodePlanAccountsSection.siteTitle', 'Plan site')}
          </Label>
          <Select
            value={site ?? ''}
            onValueChange={handleSiteChange}
            disabled={credentialBusy || !siteEditable}
          >
            <SelectTrigger id="zcode-plan-site" size="sm" className="w-full">
              <SelectValue
                placeholder={t(
                  'auto.components.settings.ZcodePlanAccountsSection.siteUnavailable',
                  'Host plan site unavailable'
                )}
              />
            </SelectTrigger>
            <SelectContent>
              {(['zai', 'bigmodel'] as const).map((option) => (
                <SelectItem key={option} value={option}>
                  {siteLabel(option, t)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SearchableSetting>

        <ZcodePlanApiKeyField
          host={host}
          t={t}
          detailsUnavailable={detailsUnavailable}
          formKeyConfigured={formKeyConfigured}
          formKeyProtection={formKeyProtection}
          unreadableNotice={unreadableNotice}
          credentialBusy={credentialBusy}
          keyEditable={keyEditable}
          credentialEditable={credentialEditable}
          apiKeyDraft={apiKeyDraft}
          setApiKeyDraft={setApiKeyDraft}
          saveApiKey={saveApiKey}
          clearApiKey={clearApiKey}
        />

        {!webClient && hostLabel === null ? <ZcodeCliSetupSection /> : null}

        {usageWindows.length > 0 && (!accountsStored || viewedAccount?.active) ? (
          <SearchableSetting
            title={t('auto.components.settings.ZcodePlanAccountsSection.usageTitle', 'Plan usage')}
            description={t(
              'auto.components.settings.ZcodePlanAccountsSection.usageDescription',
              'Live quota windows for the linked Coding Plan, refreshed with the status bar usage cycle.'
            )}
            keywords={SEARCH_KEYWORDS}
            className="py-3"
          >
            <div className="space-y-1">
              {usageWindows.map((row) => (
                <ZcodeUsageWindowView key={row.kind} row={row} now={now} />
              ))}
              {usage?.planType ? (
                <p className="text-xs text-muted-foreground">
                  {t(
                    'auto.components.settings.ZcodePlanAccountsSection.planLevel',
                    'Plan: {{value0}}',
                    { value0: usage.planType }
                  )}
                </p>
              ) : null}
            </div>
          </SearchableSetting>
        ) : null}
      </SettingsGroup>
    </div>
  )
}
