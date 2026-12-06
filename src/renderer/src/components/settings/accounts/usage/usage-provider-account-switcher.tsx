import { useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { Badge } from '../../../ui/badge'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { Label } from '../../../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'

export type UsageAccountRow = {
  id: string
  label: string
  active: boolean
  configured: boolean
}

function displayLabel(label: string, t: ReturnType<typeof useTranslate>): string {
  const match = /^Account (\d+)$/.exec(label)
  if (!match) {
    return label
  }
  return t('auto.components.settings.usageAccounts.defaultName', 'Account {{value0}}', {
    value0: match[1]
  })
}

export function UsageProviderAccountSwitcher({
  accounts,
  accountsStored,
  viewedId,
  busy,
  editable,
  profileLabel,
  profileOptions,
  defaultProfile,
  onView,
  onAdd,
  onRename,
  onRemove,
  onSelect
}: {
  accounts: UsageAccountRow[]
  accountsStored: boolean
  viewedId: string | null
  busy: boolean
  editable: boolean
  profileLabel: string
  profileOptions: { value: string; label: string }[]
  defaultProfile: string
  onView: (accountId: string) => void
  onAdd: (input: { label: string; legacyLabel: string; profile: string }) => Promise<boolean>
  onRename: (accountId: string, label: string) => Promise<boolean>
  onRemove: (accountId: string) => Promise<boolean>
  onSelect: (accountId: string) => Promise<boolean>
}): React.JSX.Element {
  const t = useTranslate()
  const [adding, setAdding] = useState(false)
  const [label, setLabel] = useState('')
  const [legacyLabel, setLegacyLabel] = useState('Account 1')
  const [profile, setProfile] = useState(defaultProfile)
  const [renameId, setRenameId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const locked = busy || !editable

  const startAdd = (): void => {
    setAdding(true)
    setLabel(`Account ${accounts.length + 1}`)
    setLegacyLabel(accounts.find((account) => account.id === 'legacy')?.label ?? 'Account 1')
    setProfile(defaultProfile)
  }

  return (
    <div className="space-y-2 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-1">
          <h4 className="text-xs font-semibold text-muted-foreground">
            {t('auto.components.settings.usageAccounts.title', 'Accounts')}
          </h4>
          <p className="text-xs text-muted-foreground">
            {t(
              'auto.components.settings.usageAccounts.help',
              'Save more than one account. Usage refresh follows the current account.'
            )}
          </p>
        </div>
        <Button size="xs" variant="outline" disabled={locked || adding} onClick={startAdd}>
          {t('auto.components.settings.usageAccounts.add', 'Add account')}
        </Button>
      </div>
      <div className="space-y-1">
        {accounts.map((account) => {
          const viewed = account.id === viewedId
          return (
            <div
              key={account.id}
              className={cn(
                'flex items-center gap-2 rounded-md px-2 py-1.5',
                viewed && 'bg-accent'
              )}
            >
              {renameId === account.id ? (
                <Input
                  value={renameDraft}
                  onChange={(event) => setRenameDraft(event.target.value)}
                  disabled={locked}
                  density="compact"
                  className="flex-1"
                  spellCheck={false}
                />
              ) : (
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate text-left text-xs"
                  onClick={() => onView(account.id)}
                >
                  {displayLabel(account.label, t)}
                </button>
              )}
              {account.active ? (
                <Badge variant="secondary">
                  {t('auto.components.settings.usageAccounts.current', 'Current')}
                </Badge>
              ) : null}
              {!account.configured ? (
                <span className="text-xs text-muted-foreground">
                  {t('auto.components.settings.usageAccounts.notSet', 'Not set')}
                </span>
              ) : null}
              {renameId === account.id ? (
                <Button
                  size="xs"
                  disabled={locked || !renameDraft.trim()}
                  onClick={() => {
                    void onRename(account.id, renameDraft.trim()).then((saved) => {
                      if (saved) {
                        setRenameId(null)
                      }
                    })
                  }}
                >
                  {t('auto.components.settings.usageAccounts.saveName', 'Save')}
                </Button>
              ) : (
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={locked || !accountsStored}
                  onClick={() => {
                    setRenameId(account.id)
                    setRenameDraft(account.label)
                  }}
                >
                  {t('auto.components.settings.usageAccounts.rename', 'Rename')}
                </Button>
              )}
              {!account.active && accountsStored ? (
                <Button
                  size="xs"
                  variant="outline"
                  disabled={locked}
                  onClick={() => void onSelect(account.id)}
                >
                  {t('auto.components.settings.usageAccounts.use', 'Use')}
                </Button>
              ) : null}
              {accountsStored ? (
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={locked}
                  onClick={() => {
                    if (confirmRemoveId !== account.id) {
                      setConfirmRemoveId(account.id)
                      return
                    }
                    setConfirmRemoveId(null)
                    void onRemove(account.id)
                  }}
                >
                  {confirmRemoveId === account.id
                    ? t('auto.components.settings.usageAccounts.confirmRemove', 'Confirm remove')
                    : t('auto.components.settings.usageAccounts.remove', 'Remove')}
                </Button>
              ) : null}
            </div>
          )
        })}
      </div>
      {adding ? (
        <div className="space-y-2 rounded-md border border-border p-3">
          {!accountsStored ? (
            <div className="space-y-1">
              <Label>
                {t(
                  'auto.components.settings.usageAccounts.currentName',
                  'Name for the current account'
                )}
              </Label>
              <Input
                value={legacyLabel}
                onChange={(event) => setLegacyLabel(event.target.value)}
                disabled={locked}
                density="compact"
                spellCheck={false}
              />
            </div>
          ) : null}
          <div className="space-y-1">
            <Label>{t('auto.components.settings.usageAccounts.newName', 'New account name')}</Label>
            <Input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              disabled={locked}
              density="compact"
              spellCheck={false}
            />
          </div>
          <div className="space-y-1">
            <Label>{profileLabel}</Label>
            <Select value={profile} onValueChange={setProfile} disabled={locked}>
              <SelectTrigger size="sm" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {profileOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-2">
            <Button
              size="xs"
              disabled={locked || !label.trim() || (!accountsStored && !legacyLabel.trim())}
              onClick={() => {
                void onAdd({
                  label: label.trim(),
                  legacyLabel: legacyLabel.trim(),
                  profile
                }).then((saved) => {
                  if (saved) {
                    setAdding(false)
                  }
                })
              }}
            >
              {t('auto.components.settings.usageAccounts.add', 'Add account')}
            </Button>
            <Button size="xs" variant="ghost" disabled={busy} onClick={() => setAdding(false)}>
              {t('auto.components.settings.usageAccounts.cancel', 'Cancel')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
