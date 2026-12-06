import { useEffect, useState } from 'react'
import { useAppStore } from '../../../../store/index'
import type { MiniMaxCredentialsStatus } from '../../../../../../shared/agent-accounts/usage-credentials/minimax-credentials-status'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  callMiniMaxAccountCommand,
  callMiniMaxCredentials,
  UsageCredentialsHostOutdatedError
} from '@/runtime/provider-accounts/usage/runtime-usage-credentials-client'
import type { MiniMaxAccountCommand } from '../../../../../../shared/agent-accounts/usage-credentials/usage-provider-accounts'
import { toast } from 'sonner'
import { createMiniMaxCredentialActions } from './accounts-pane-minimax-actions'
import {
  usageCredentialAccessAfterError,
  type UsageCredentialAccess
} from './usage-credential-host'
import { useTranslate } from '@/i18n/use-translate'

export type MiniMaxCredentialsModel = ReturnType<typeof useMiniMaxCredentials>

async function requestMiniMaxAccountChange(
  owner: RuntimeClientTarget,
  command: MiniMaxAccountCommand
): Promise<{ ok: true; status: MiniMaxCredentialsStatus } | { ok: false; error: unknown }> {
  try {
    return { ok: true, status: await callMiniMaxAccountCommand(owner, command) }
  } catch (error) {
    return { ok: false, error }
  }
}

/** Key by owner so switching credential hosts resets drafts. */
export function useMiniMaxCredentials(owner: RuntimeClientTarget) {
  const t = useTranslate()
  const recordFeatureInteraction = useAppStore((s) => s.recordFeatureInteraction)
  const [status, setStatus] = useState<MiniMaxCredentialsStatus | null>(null)
  const [access, setAccess] = useState<UsageCredentialAccess>(
    owner.kind === 'local' ? 'ready' : 'checking'
  )
  const [miniMaxCookieDraft, setMiniMaxCookieDraft] = useState('')
  const [miniMaxApiKeyDraft, setMiniMaxApiKeyDraft] = useState('')
  const [miniMaxCredentialBusy, setMiniMaxCredentialBusy] = useState(false)
  const [viewedId, setViewedId] = useState<string | null>(null)

  const ownerEnvironmentId = owner.kind === 'environment' ? owner.environmentId : null
  useEffect(() => {
    let current = true
    const target: RuntimeClientTarget = ownerEnvironmentId
      ? { kind: 'environment', environmentId: ownerEnvironmentId }
      : { kind: 'local' }
    void callMiniMaxCredentials(target, 'getStatus').then(
      (next) => {
        if (current) {
          setStatus(next)
          setAccess('ready')
        }
      },
      (error: unknown) => {
        console.error('Failed to load MiniMax credential status:', error)
        if (current) {
          // Local storage stays writable even when its status read fails.
          setAccess(ownerEnvironmentId ? usageCredentialAccessAfterError(error) : 'ready')
        }
      }
    )
    return () => {
      current = false
    }
  }, [ownerEnvironmentId])

  const accounts = status?.accounts ?? []
  const accountsStored = status?.accountsStored === true
  const activeAccountId =
    status?.activeAccountId ?? accounts.find((account) => account.active)?.id ?? null
  const resolvedViewedId = accounts.some((account) => account.id === viewedId)
    ? viewedId
    : activeAccountId
  const viewedAccount = accounts.find((account) => account.id === resolvedViewedId) ?? null

  useEffect(() => {
    setMiniMaxCookieDraft('')
    setMiniMaxApiKeyDraft('')
  }, [resolvedViewedId])

  const runAccountCommand = async (command: MiniMaxAccountCommand): Promise<boolean> => {
    setMiniMaxCredentialBusy(true)
    const outcome = await requestMiniMaxAccountChange(owner, command)
    setMiniMaxCredentialBusy(false)
    if (!outcome.ok) {
      if (outcome.error instanceof UsageCredentialsHostOutdatedError) {
        setAccess('outdated')
      }
      toast.error(
        t('auto.components.settings.usageAccounts.updateFailed', 'Account update failed.'),
        {
          description:
            outcome.error instanceof Error ? outcome.error.message : String(outcome.error)
        }
      )
      return false
    }
    setStatus(outcome.status)
    if (command.command === 'add') {
      const known = new Set(accounts.map((account) => account.id))
      setViewedId(outcome.status.accounts?.find((account) => !known.has(account.id))?.id ?? null)
    }
    return true
  }

  const actions = createMiniMaxCredentialActions(
    {
      owner,
      miniMaxApiKeyDraft,
      setMiniMaxApiKeyDraft,
      miniMaxCookieDraft,
      setMiniMaxCookieDraft,
      setStatus,
      setAccess,
      setMiniMaxCredentialBusy,
      recordFeatureInteraction,
      accountsStored,
      accountId: accountsStored ? resolvedViewedId : null
    },
    t
  )

  return {
    access,
    // Only write to a host that answered; never substitute local storage.
    editable: access === 'ready',
    accounts,
    accountsStored,
    viewedAccount,
    setViewedAccountId: setViewedId,
    addAccount: (command: Extract<MiniMaxAccountCommand, { command: 'add' }>) =>
      runAccountCommand(command),
    renameAccount: (accountId: string, label: string) =>
      runAccountCommand({ command: 'rename', accountId, label }),
    removeAccount: (accountId: string) => runAccountCommand({ command: 'remove', accountId }),
    selectAccount: (accountId: string) => runAccountCommand({ command: 'select', accountId }),
    updateAccount: (
      accountId: string,
      patch: { endpoint: 'overseas' | 'cn'; groupId: string; usageModels: string }
    ) => runAccountCommand({ command: 'update', accountId, ...patch }),
    miniMaxConfigured: viewedAccount
      ? viewedAccount.cookieConfigured
      : status?.cookieConfigured === true,
    miniMaxCookieProtection: viewedAccount
      ? viewedAccount.cookieProtection
      : (status?.cookieProtection ?? null),
    miniMaxApiKeyConfigured: viewedAccount
      ? viewedAccount.apiKeyConfigured
      : status?.apiKeyConfigured === true,
    miniMaxApiKeyProtection: viewedAccount
      ? viewedAccount.apiKeyProtection
      : (status?.apiKeyProtection ?? null),
    // Older hosts omit this capability; only explicit false forbids session cookies.
    sessionCookieSupported: status?.sessionCookieSupported !== false,
    miniMaxCookieUnreadable: viewedAccount
      ? viewedAccount.cookieUnreadable
      : status?.cookieUnreadable,
    miniMaxApiKeyUnreadable: viewedAccount
      ? viewedAccount.apiKeyUnreadable
      : status?.apiKeyUnreadable,
    miniMaxCookieDraft,
    setMiniMaxCookieDraft,
    miniMaxApiKeyDraft,
    setMiniMaxApiKeyDraft,
    miniMaxCredentialBusy,
    ...actions
  }
}
