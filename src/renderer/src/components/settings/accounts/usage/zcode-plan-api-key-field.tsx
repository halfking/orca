import { Loader2, Lock, LockOpen } from 'lucide-react'
import type { Translate } from '@/i18n/use-translate'
import type { SecretAtRestProtection } from '../../../../../../shared/secure-storage/secret-at-rest-protection'
import { Badge } from '../../../ui/badge'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { Label } from '../../../ui/label'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { UnsealedCredentialNotice } from '../../../provider-accounts/UnsealedCredentialNotice'
import { zcodePlanKeyDescription, type UsageCredentialHost } from './usage-credential-host'

const SEARCH_KEYWORDS = ['glm', 'zai', 'api key', 'coding plan', 'bigmodel']

export function ZcodePlanApiKeyField({
  host,
  t,
  detailsUnavailable,
  formKeyConfigured,
  formKeyProtection,
  unreadableNotice,
  credentialBusy,
  keyEditable,
  credentialEditable,
  apiKeyDraft,
  setApiKeyDraft,
  saveApiKey,
  clearApiKey
}: {
  host: UsageCredentialHost
  t: Translate
  detailsUnavailable: boolean
  formKeyConfigured: boolean
  formKeyProtection: SecretAtRestProtection | null
  unreadableNotice: string | null
  credentialBusy: boolean
  keyEditable: boolean
  credentialEditable: boolean
  apiKeyDraft: string
  setApiKeyDraft: (value: string) => void
  saveApiKey: () => Promise<void>
  clearApiKey: () => Promise<void>
}): React.JSX.Element {
  return (
    <SearchableSetting
      title={t('auto.components.settings.ZcodePlanAccountsSection.keyTitle', 'API key')}
      description={zcodePlanKeyDescription(host, t)}
      keywords={SEARCH_KEYWORDS}
      className="space-y-2 py-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Label htmlFor="zcode-plan-api-key">
            {t('auto.components.settings.ZcodePlanAccountsSection.keyTitle', 'API key')}
          </Label>
          {!detailsUnavailable ? (
            <Badge variant={formKeyConfigured ? 'secondary' : 'outline'}>
              {formKeyConfigured ? <Lock className="size-3" /> : <LockOpen className="size-3" />}
              {formKeyConfigured
                ? t('auto.components.settings.ZcodePlanAccountsSection.saved', 'Saved')
                : t('auto.components.settings.ZcodePlanAccountsSection.notSaved', 'Not saved')}
            </Badge>
          ) : null}
        </div>
      </div>
      <UnsealedCredentialNotice
        protection={formKeyProtection}
        credentialName={t(
          'auto.components.settings.ZcodePlanAccountsSection.title',
          'GLM Coding Plan'
        )}
      />
      {unreadableNotice ? (
        <p className="text-xs text-muted-foreground">{unreadableNotice}</p>
      ) : null}
      <div className="flex gap-2">
        <Input
          id="zcode-plan-api-key"
          type="password"
          disabled={credentialBusy || !keyEditable}
          value={apiKeyDraft}
          onChange={(event) => setApiKeyDraft(event.target.value)}
          placeholder={t(
            'auto.components.settings.ZcodePlanAccountsSection.keyPlaceholder',
            'Paste your GLM Coding Plan API key'
          )}
          spellCheck={false}
          className="flex-1"
        />
        <Button
          size="xs"
          onClick={() => void saveApiKey()}
          disabled={credentialBusy || !keyEditable || !apiKeyDraft.trim()}
          className="shrink-0"
        >
          {credentialBusy ? <Loader2 className="size-3 animate-spin" /> : null}
          {formKeyConfigured
            ? t('auto.components.settings.ZcodePlanAccountsSection.replace', 'Replace')
            : t('auto.components.settings.ZcodePlanAccountsSection.save', 'Save')}
        </Button>
        {formKeyConfigured ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => void clearApiKey()}
            disabled={credentialBusy || !credentialEditable}
            className="shrink-0"
          >
            {t('auto.components.settings.ZcodePlanAccountsSection.forgetKey', 'Forget key')}
          </Button>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        {t(
          'auto.components.settings.ZcodePlanAccountsSection.keyHelp',
          'The same key your coding tools use for the plan (for example Claude Code with ANTHROPIC_BASE_URL pointed at the site). Switching the site above changes which host receives it.'
        )}
      </p>
    </SearchableSetting>
  )
}
