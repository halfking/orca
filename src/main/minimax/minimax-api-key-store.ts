import { createEncryptedApiKeyFileStore } from '../credentials/encrypted-api-key-file-store'

export const MINIMAX_API_KEY_ENVELOPE_PREFIX = 'orca-minimax-api-key:v1:'

const store = createEncryptedApiKeyFileStore({
  fileName: 'minimax-api-key.enc',
  envelopePrefix: MINIMAX_API_KEY_ENVELOPE_PREFIX,
  providerLabel: 'MiniMax',
  logScope: 'minimax'
})

export const hasMiniMaxApiKey = store.has
export const getMiniMaxApiKeyProtection = store.protection
export const saveMiniMaxApiKey = store.save
export const readMiniMaxApiKey = store.read
export const clearMiniMaxApiKey = store.clear
export const miniMaxApiKeyEnvelopeFile = store.envelopeFile
