// What: 供应商预置（provider preset）共享类型。给 Codex / ClaudeCode / OpenCode
// 三类 agent 各加 OpenAI 兼容厂商的预设：内置两个 kaixuan 端点（local / kxpms），
// 以及用户可在 Orca UI 里新增 / 编辑 / 删除的任意 Custom 端点（GLM / Kimi / Groq 等）。
//
// Why: Orca 现有架构不暴露第三方 provider 切换入口（Codex 走 config-mirror 单向
// 镜像用户 ~/.codex/config.toml，ClaudeCode 走 ~/.claude/settings.json 的 env，
// OpenCode 走 ~/.config/opencode/opencode.json）。这里新发明 "preset" 概念，
// IPC handler 负责把内置或自定义 preset 持久化到对应 agent 的 system config。
//
// Why both built-in and custom share the same shape: the apply functions
// (codex-apply-provider-preset.ts, claude-apply-provider-preset.ts,
// opencode-apply-provider-preset.ts) need a single definition shape to write
// the model_providers table / env entry / provider map. Custom entries reuse
// the same on-disk schema — the difference is only that custom ones come from
// the user's registry (GlobalSettings.customProviders) while built-in ones
// come from KAIXUAN_PRESETS below.

export type KaixuanPresetId = 'kaixuan-local' | 'kaixuan-kxpms'

/** All preset ids the renderer ships by default. Used to filter out Orca-owned
 *  blocks from system config without accidentally clobbering the user's own
 *  [model_providers.<user-id>] entries.
 *
 *  Why a string Set rather than a literal union: custom providers share the
 *  same registry as built-ins for strip / rewrite logic, so the filter has to
 *  accept user-defined ids at runtime. */
export const BUILT_IN_PROVIDER_IDS: ReadonlySet<string> = new Set<KaixuanPresetId>([
  'kaixuan-local',
  'kaixuan-kxpms'
])

export type ProviderPresetAgentId = 'codex' | 'claude' | 'opencode'

/** Persisted kaixuan settings block, intersected into GlobalSettings (see global-settings-types.ts). */
export type KaixuanProviderSettings = {
  /** Active provider id per agent ('kaixuan-local' | 'kaixuan-kxpms' | customProviders id); null = system default. */
  codexActiveProviderId: string | null
  claudeActiveProviderId: string | null
  opencodeActiveProviderId: string | null
  /** User-editable OpenAI-compatible provider registry; IPC apply handlers treat renderer input as untrusted. */
  customProviders: ProviderPresetDefinition[]
}

export type ProviderPresetDefinition = {
  /** Unique id within the registry.
   *  - Built-in: 'kaixuan-local' / 'kaixuan-kxpms'.
   *  - Custom: any user-chosen string. The apply functions use this verbatim
   *    as the Codex `[model_providers."<id>"]` table key (quoted, so dots are
   *    fine) and the OpenCode provider.<id> map key.
   *    Validation lives in renderer form validation; the main process trusts
   *    whatever the renderer hands it. */
  id: string
  /** 人类可读名称（在 AccountsPane section 标题里出现） */
  label: string
  /** Codex 用的 model_provider 字段值，写入 `model_provider = "<modelProviderName>"` */
  modelProviderName: string
  /** Codex 端 [model_providers.<id>] 表里的 name 字段 */
  codexProviderName: string
  /** Codex config.toml 的 base_url 值（含 /v1 后缀） */
  codexBaseUrl: string
  /** ClaudeCode env.ANTHROPIC_BASE_URL 值（不含 /v1） */
  claudeBaseUrl: string
  /** OpenCode provider.<id>.baseURL 值（含 /v1 后缀） */
  opencodeBaseUrl: string
  /** OpenCode provider.<id>.apiKey 字段从环境变量读取时的变量名 */
  envKeyName: string
  /**
   * OpenCode provider.<id>.models 的 key 列表。
   *
   * Why this is mandatory (verified 2026-09-28 against opencode 1.14.33):
   * a provider entry without `models` is NOT registered — `opencode models <id>`
   * answers `Provider not found: <id>`. So a config carrying only
   * `{npm, name, options}` parses fine and still leaves the agent unusable.
   */
  opencodeModelIds: readonly string[]
}

/**
 * 两个 preset 共用的 model 目录。
 *
 * kxpms 的 `/v1/models` 成员清单在分钟级抖动（2026-12-08 实测：15 秒内 12→11，
 * 数小时内总数在 11↔15 之间波动；deepseek-v4.1-flash、glm-5.3*、gpt-5.6-sol、
 * sensenova-6.8-flash-lite 轮流进出）。因此本表不是"当日清单快照"，而是
 * "长时间窗内反复在列的 id 的并集，减去已证实长期下线的 id"。挑选一个暂时
 * 不在列的 id 会在调用时失败，这是网关侧的抖动，不是目录错误。
 * 新增/删除条目前请先跑 `src/shared/provider-preset-model-catalog.live.test.ts`
 * （默认 skip，用 ORCA_LIVE_GATEWAY_TESTS=1 显式开启）复核，并在多次探测后
 * 再决定。claude-haiku-5-5 与 gpt-6.1-terra 在 2026-12-07/08 的全部探测中
 * 均未出现，视为长期下线。
 */
const KAIXUAN_MODEL_IDS: readonly string[] = [
  'claude-fable-5-2',
  'claude-opus-5-5',
  'claude-sonnet-5-5',
  'deepseek-v4.1-flash',
  'glm-5.3',
  'glm-5.3-flash',
  'gpt-5.6-sol',
  'gpt-5.6-terra',
  'gpt-6-astra',
  'gpt-6.1-sol',
  'grok-4.6',
  'grok-4.7',
  'minimax-m3',
  'minimax-m3.1-flash'
]

/** 两个 kaixuan preset 都在这里 hard-code，作为 SSOT。 */
export const KAIXUAN_PRESETS: Readonly<Record<KaixuanPresetId, ProviderPresetDefinition>> = {
  'kaixuan-local': {
    id: 'kaixuan-local',
    label: 'Kaixuan Local (127.0.0.1:8782)',
    modelProviderName: 'kaixuan-local',
    codexProviderName: 'Kaixuan Local (127.0.0.1:8782)',
    codexBaseUrl: 'http://127.0.0.1:8782/v1',
    claudeBaseUrl: 'http://127.0.0.1:8782',
    opencodeBaseUrl: 'http://127.0.0.1:8782/v1',
    envKeyName: 'OPENAI_API_KEY',
    opencodeModelIds: KAIXUAN_MODEL_IDS
  },
  'kaixuan-kxpms': {
    id: 'kaixuan-kxpms',
    label: 'Kaixuan KXPMS (llm.kxpms.cn)',
    modelProviderName: 'kaixuan-kxpms',
    codexProviderName: 'Kaixuan KXPMS (llm.kxpms.cn)',
    codexBaseUrl: 'https://llm.kxpms.cn/v1',
    claudeBaseUrl: 'https://llm.kxpms.cn',
    opencodeBaseUrl: 'https://llm.kxpms.cn/v1',
    envKeyName: 'OPENAI_API_KEY',
    opencodeModelIds: KAIXUAN_MODEL_IDS
  }
}

export const KAIXUAN_PRESET_ORDER: readonly KaixuanPresetId[] = ['kaixuan-local', 'kaixuan-kxpms']

/** A preset id is interpolated into a TOML table header, a TOML double-quoted
 *  string value, a JSON object key and a regex alternation (the apply functions
 *  run every id through escapeRegex). Only characters that would terminate or
 *  split one of those constructs are rejected. */
const INTERPOLATABLE_PROVIDER_ID_PATTERN = /^[A-Za-z0-9_.|@:+-]+$/u
const SAFE_ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/u

/** True when `id` can be embedded in a TOML header / quoted value, a JSON key
 *  and a regex alternation without corrupting any of them.
 *
 *  A `.` is allowed because the Codex table header is written QUOTED
 *  (`[model_providers."glm-5.2"]`), which TOML 1.0 reads as the single flat key
 *  `glm-5.2`. Unquoted, the same id aborted codex-cli 0.158.0 at config load
 *  with "model_providers.glm-5: provider name must not be empty", which is why
 *  the documented v4 UI example `glm-5.2` used to be unapplicable. */
export function isProviderPresetIdInterpolationSafe(id: string): boolean {
  return INTERPOLATABLE_PROVIDER_ID_PATTERN.test(id)
}

/** Null when the definition can be written. Otherwise the rejection reason.
 *  Callers include the IPC boundary and the three apply writers, because a
 *  direct apply call never passes through the settings dialog. */
export function providerPresetWriteRejection(provider: ProviderPresetDefinition): string | null {
  if (!isProviderPresetIdInterpolationSafe(provider.id)) {
    return `provider id is not interpolation-safe: ${provider.id}`
  }
  if (
    typeof provider.modelProviderName !== 'string' ||
    !isProviderPresetIdInterpolationSafe(provider.modelProviderName)
  ) {
    return 'provider modelProviderName is not interpolation-safe'
  }
  return null
}

/** True when `name` is a portable environment variable name — it is written
 *  straight into `env_key = "<name>"` and into the ClaudeCode env block. */
export function isSafeEnvKeyName(name: string): boolean {
  return SAFE_ENV_KEY_PATTERN.test(name)
}

/** IPC handler 入参：apply 一个 preset 到指定 agent 时使用。`provider` 是完整
 *  定义（renderer 从 built-in + 自定义 registry 解析后传入），handler 不需要
 *  知道 provider 是 built-in 还是自定义。 */
export type ProviderPresetApplyRequest = {
  agentId: ProviderPresetAgentId
  provider: ProviderPresetDefinition | null
  /**
   * 可选：用 env key 名（如 OPENAI_API_KEY）直接指定一个值，Orca 写到目标 agent 的
   * config 时直接嵌入。不传则保留 agent 原有的 env_key / API key 行为。
   */
  apiKey?: string | null
}

/** IPC handler 出参。 */
export type ProviderPresetApplyResult = {
  agentId: ProviderPresetAgentId
  /** The provider id that was applied (built-in or custom); null when cleared. */
  providerId: string | null
  /** 写入的目标配置文件绝对路径；providerId 为 null 时表示清空回归系统默认。 */
  configPath: string
  /** 成功时为 null；失败时是错误描述。 */
  error: string | null
}

/** Shared `window.api.providerPresets` 接口——preload 暴露。 */
export type ProviderPresetApi = {
  applyCodex: (args: {
    provider: ProviderPresetDefinition | null
    apiKey?: string | null
  }) => Promise<ProviderPresetApplyResult>
  applyClaude: (args: {
    provider: ProviderPresetDefinition | null
    apiKey?: string | null
  }) => Promise<ProviderPresetApplyResult>
  applyOpenCode: (args: {
    provider: ProviderPresetDefinition | null
    apiKey?: string | null
  }) => Promise<ProviderPresetApplyResult>
  /**
   * 当前生效的 provider id（从对应 agent 的 system config 中读出）。
   * `knownProviders` 是 renderer 已知的 built-in + custom 列表，handler 用来
   * 反查 baseUrl 匹配到 provider id。如果 system config 里有一个未在
   * knownProviders 中出现的 provider，handler 返回 providerId 为 null（不
   * 自动 fallback 到任何 built-in）。
   */
  getCurrent: (args: {
    agentId: ProviderPresetAgentId
    knownProviders: readonly ProviderPresetDefinition[]
  }) => Promise<{
    providerId: string | null
    configPath: string
  }>
}
