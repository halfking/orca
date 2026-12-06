import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

// Why trimmed: the stores trim before saving, so a blank paste must fail here, not as "required".
// Why bounded: a pasted value larger than any real key or Cookie header is a mistake, not a credential.
export const UsageCredentialApiKeyParams = lazyZodSchema(() =>
  z.strictObject({
    apiKey: z.string().trim().min(1).max(4_096)
  })
)

export const UsageCredentialSessionCookieParams = lazyZodSchema(() =>
  z.strictObject({
    cookie: z.string().trim().min(1).max(65_536)
  })
)

function usageAccountId() {
  return z
    .string()
    .regex(/^(?:legacy|[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/)
}

function usageAccountLabel() {
  return z.string().trim().min(1).max(80)
}

export const MiniMaxAccountCommandParams = lazyZodSchema(() =>
  z.discriminatedUnion('command', [
    z.strictObject({
      command: z.literal('add'),
      label: usageAccountLabel(),
      endpoint: z.enum(['overseas', 'cn']),
      groupId: z.string().max(128),
      usageModels: z.string().max(512),
      legacyLabel: usageAccountLabel(),
      legacyEndpoint: z.enum(['overseas', 'cn']),
      legacyGroupId: z.string().max(128),
      legacyUsageModels: z.string().max(512)
    }),
    z.strictObject({ command: z.literal('select'), accountId: usageAccountId() }),
    z.strictObject({ command: z.literal('remove'), accountId: usageAccountId() }),
    z.strictObject({
      command: z.literal('rename'),
      accountId: usageAccountId(),
      label: usageAccountLabel()
    }),
    z.strictObject({
      command: z.literal('update'),
      accountId: usageAccountId(),
      endpoint: z.enum(['overseas', 'cn']),
      groupId: z.string().max(128),
      usageModels: z.string().max(512)
    }),
    z.strictObject({
      command: z.literal('saveApiKey'),
      accountId: usageAccountId(),
      apiKey: z.string().trim().min(1).max(4_096)
    }),
    z.strictObject({
      command: z.literal('saveCookie'),
      accountId: usageAccountId(),
      cookie: z.string().trim().min(1).max(65_536)
    }),
    z.strictObject({ command: z.literal('clearApiKey'), accountId: usageAccountId() }),
    z.strictObject({ command: z.literal('clearCookie'), accountId: usageAccountId() })
  ])
)

export const ZcodePlanAccountCommandParams = lazyZodSchema(() =>
  z.discriminatedUnion('command', [
    z.strictObject({
      command: z.literal('add'),
      label: usageAccountLabel(),
      site: z.enum(['zai', 'bigmodel']),
      legacyLabel: usageAccountLabel(),
      legacySite: z.enum(['zai', 'bigmodel'])
    }),
    z.strictObject({ command: z.literal('select'), accountId: usageAccountId() }),
    z.strictObject({ command: z.literal('remove'), accountId: usageAccountId() }),
    z.strictObject({
      command: z.literal('rename'),
      accountId: usageAccountId(),
      label: usageAccountLabel()
    }),
    z.strictObject({
      command: z.literal('update'),
      accountId: usageAccountId(),
      site: z.enum(['zai', 'bigmodel'])
    }),
    z.strictObject({
      command: z.literal('saveApiKey'),
      accountId: usageAccountId(),
      apiKey: z.string().trim().min(1).max(4_096)
    }),
    z.strictObject({ command: z.literal('clearApiKey'), accountId: usageAccountId() })
  ])
)
