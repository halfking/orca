import { createEncryptedApiKeyFileStore } from './encrypted-api-key-file-store'
import { isExtraUsageAccountId } from '../../shared/agent-accounts/usage-credentials/usage-provider-accounts'
import { homedir } from 'node:os'
import { join } from 'node:path'

type ExtraSecret = ReturnType<typeof createEncryptedApiKeyFileStore>

const stores = new Map<string, ExtraSecret>()

export type ExtraUsageAccountSecret = {
  accountId: string
  directoryName: 'minimax' | 'zcode-plan'
  fileStem: string
  envelopePrefix: string
  providerLabel: string
  logScope: string
}

function secretKey(spec: ExtraUsageAccountSecret): string {
  return `${spec.directoryName}/${spec.fileStem}.${spec.accountId}`
}

export function extraUsageAccountSecret(spec: ExtraUsageAccountSecret): ExtraSecret {
  if (!isExtraUsageAccountId(spec.accountId)) {
    throw new Error('Account id is not valid')
  }
  if (!/^[a-z0-9-]{1,40}$/.test(spec.fileStem)) {
    throw new Error('Account file name is not valid')
  }
  const key = secretKey(spec)
  const existing = stores.get(key)
  if (existing) {
    return existing
  }
  const created = createEncryptedApiKeyFileStore({
    fileName: `${spec.fileStem}.${spec.accountId}.enc`,
    directory: join(homedir(), '.orca', 'usage-accounts', spec.directoryName),
    envelopePrefix: spec.envelopePrefix,
    providerLabel: spec.providerLabel,
    logScope: spec.logScope
  })
  stores.set(key, created)
  return created
}

export async function clearExtraUsageAccountSecret(spec: ExtraUsageAccountSecret): Promise<void> {
  const key = secretKey(spec)
  const store = stores.get(key) ?? extraUsageAccountSecret(spec)
  await store.clear()
  stores.delete(key)
}
