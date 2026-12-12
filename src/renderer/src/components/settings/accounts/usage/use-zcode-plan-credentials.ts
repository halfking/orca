import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { displayIpcErrorMessage } from '@/runtime/errors/ipc-error'
import type {
  ZcodePlanCredentialsStatus,
  ZcodePlanSite
} from '../../../../../../shared/agent-accounts/usage-credentials/zcode-plan-sites'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  callZcodePlanAccountCommand,
  callZcodePlanCredentials,
  UsageCredentialsHostOutdatedError
} from '@/runtime/provider-accounts/usage/runtime-usage-credentials-client'
import type { ZcodePlanAccountCommand } from '../../../../../../shared/agent-accounts/usage-credentials/usage-provider-accounts'
import {
  usageCredentialAccessAfterError,
  type UsageCredentialAccess
} from './usage-credential-host'
import { appStoreActions } from '@/store/actions'

const LOCAL_OWNER: RuntimeClientTarget = { kind: 'local' }

function zcodePlanWriteError(
  next: ZcodePlanCredentialsStatus | null,
  accountId: string | null,
  action: 'save' | 'clear'
): string | null {
  if (
    !next ||
    typeof next.apiKeyConfigured !== 'boolean' ||
    typeof next.zcodeCliConfigured !== 'boolean'
  ) {
    return 'GLM Coding Plan keys can only be changed in the desktop app on the computer running Orca.'
  }
  if (
    accountId &&
    next.accounts?.find((account) => account.id === accountId)?.apiKeyConfigured !==
      (action === 'save')
  ) {
    return action === 'save'
      ? 'GLM Coding Plan API key was not saved.'
      : 'GLM Coding Plan API key was not removed.'
  }
  return null
}

async function requestZcodeAccountChange(
  owner: RuntimeClientTarget,
  command: ZcodePlanAccountCommand
): Promise<{ ok: true; status: ZcodePlanCredentialsStatus } | { ok: false; error: unknown }> {
  try {
    return { ok: true, status: await callZcodePlanAccountCommand(owner, command) }
  } catch (error) {
    return { ok: false, error }
  }
}

/** Key by owner so switching GLM credential hosts resets drafts. */
export function useZcodePlanCredentials(
  updatedAt: number | undefined,
  owner: RuntimeClientTarget = LOCAL_OWNER
) {
  const t = useTranslate()
  const recordFeatureInteraction = appStoreActions.recordFeatureInteraction
  const [status, setStatus] = useState<ZcodePlanCredentialsStatus | null>(null)
  const [access, setAccess] = useState<UsageCredentialAccess>(
    owner.kind === 'local' ? 'ready' : 'checking'
  )
  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [credentialBusy, setCredentialBusy] = useState(false)
  const [viewedId, setViewedId] = useState<string | null>(null)
  const readGeneration = useRef(0)
  const mutationPending = useRef(false)

  const accounts = status?.accounts ?? []
  const accountsStored = status?.accountsStored === true
  const activeAccountId =
    status?.activeAccountId ?? accounts.find((account) => account.active)?.id ?? null
  const resolvedViewedId = accounts.some((account) => account.id === viewedId)
    ? viewedId
    : activeAccountId
  const viewedAccount = accounts.find((account) => account.id === resolvedViewedId) ?? null
  const ownerEnvironmentId = owner.kind === 'environment' ? owner.environmentId : null

  useEffect(() => {
    setApiKeyDraft('')
  }, [resolvedViewedId])

  useEffect(() => {
    if (mutationPending.current) {
      return
    }
    const request = ++readGeneration.current
    const readTarget: RuntimeClientTarget = ownerEnvironmentId
      ? { kind: 'environment', environmentId: ownerEnvironmentId }
      : LOCAL_OWNER
    void callZcodePlanCredentials(readTarget, 'getStatus').then(
      (next) => {
        if (request === readGeneration.current) {
          setStatus(next)
          setAccess('ready')
        }
      },
      (error: unknown) => {
        if (request === readGeneration.current) {
          setStatus(null)
          // Local storage stays writable even when its status read fails.
          setAccess(ownerEnvironmentId ? usageCredentialAccessAfterError(error) : 'ready')
        }
      }
    )
    return () => {
      readGeneration.current += 1
    }
  }, [updatedAt, credentialBusy, ownerEnvironmentId])

  const showUpdateFailed = (description: string | undefined): void => {
    toast.error(
      t(
        'auto.components.settings.ZcodePlanAccountsSection.keySaveFailed',
        'GLM Coding Plan credential update failed.'
      ),
      { description }
    )
  }

  const updateCredential = async (action: 'save' | 'clear'): Promise<void> => {
    if (mutationPending.current) {
      return
    }
    readGeneration.current += 1
    mutationPending.current = true
    setCredentialBusy(true)
    try {
      const accountId = accountsStored ? resolvedViewedId : null
      const next =
        action === 'save'
          ? accountId
            ? await callZcodePlanAccountCommand(owner, {
                command: 'saveApiKey',
                accountId,
                apiKey: apiKeyDraft.trim()
              })
            : await callZcodePlanCredentials(owner, 'saveApiKey', apiKeyDraft.trim())
          : accountId
            ? await callZcodePlanAccountCommand(owner, { command: 'clearApiKey', accountId })
            : await callZcodePlanCredentials(owner, 'clearApiKey')
      const writeError = zcodePlanWriteError(next, accountId, action)
      if (writeError) {
        showUpdateFailed(displayIpcErrorMessage(writeError, t))
        return
      }
      setStatus(next)
      setApiKeyDraft('')
      recordFeatureInteraction('usage-tracking')
      if (action === 'save') {
        toast.success(
          t(
            'auto.components.settings.ZcodePlanAccountsSection.keySaved',
            'GLM Coding Plan API key saved.'
          )
        )
      }
    } catch (error) {
      if (error instanceof UsageCredentialsHostOutdatedError) {
        setAccess('outdated')
      }
      showUpdateFailed(
        error instanceof Error ? displayIpcErrorMessage(error.message, t) : String(error)
      )
    } finally {
      mutationPending.current = false
      setCredentialBusy(false)
    }
  }

  const runAccountCommand = async (command: ZcodePlanAccountCommand): Promise<boolean> => {
    if (mutationPending.current) {
      return false
    }
    readGeneration.current += 1
    mutationPending.current = true
    setCredentialBusy(true)
    const outcome = await requestZcodeAccountChange(owner, command)
    mutationPending.current = false
    setCredentialBusy(false)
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

  return {
    status,
    access,
    accounts,
    accountsStored,
    viewedAccount,
    setViewedAccountId: setViewedId,
    addAccount: (command: Extract<ZcodePlanAccountCommand, { command: 'add' }>) =>
      runAccountCommand(command),
    renameAccount: (accountId: string, label: string) =>
      runAccountCommand({ command: 'rename', accountId, label }),
    removeAccount: (accountId: string) => runAccountCommand({ command: 'remove', accountId }),
    selectAccount: (accountId: string) => runAccountCommand({ command: 'select', accountId }),
    updateAccount: (accountId: string, site: ZcodePlanSite) =>
      runAccountCommand({ command: 'update', accountId, site }),
    apiKeyDraft,
    setApiKeyDraft,
    credentialBusy,
    saveApiKey: () => updateCredential('save'),
    clearApiKey: () => updateCredential('clear')
  }
}
