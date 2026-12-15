/**
 * Shared logic for checking whether a bot item's work left a Git trace.
 * Extracted from ~/.orca/bots/agent/skills/item-git-check/scripts/item-git-check.sh
 * to enable server-side reuse.
 */

export type GitHit = {
  sha: string
  shortSha: string
  subject: string
  score: number // Number of distinct keywords matched
  matchedKeywords: string[]
  markerHit: boolean // true if commit contains Item marker for this item
}

export type GitEvidence = {
  checked: boolean // false = cannot check (allow close)
  hits: GitHit[]
  strongHits: GitHit[] // score >= 2 (these constitute blocking evidence)
  sinceSpec: string // Value passed to git log --since
}

/**
 * Stop words that appear in unrelated commits and produce noise.
 * Must match bash version exactly (line 95 in item-git-check.sh).
 */
const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'into',
  'test',
  'tests',
  'task',
  'phase',
  'stage',
  'item',
  'fix',
  'add',
  'new',
  'use',
  'via',
  'are',
  'was',
  'has',
  'have',
  'not',
  'all',
  'any',
  'one',
  'two',
  'our',
  'you',
  'config',
  'configuration',
  'setup',
  'deploy',
  'deployment',
  'update',
  'change',
  'check',
  'verify',
  'verification',
  'validate',
  'validation',
  'support',
  'handle',
  'process',
  'service',
  'system',
  'code',
  'work'
])

/**
 * Extract keywords from an item title for Git search.
 *
 * Algorithm (must match bash version in item-git-check.sh lines 91-96):
 * 1. Convert to lowercase
 * 2. Split on non-alphanumeric characters (preserves Chinese in zh_CN.UTF-8 locale)
 * 3. Filter out words shorter than 3 UTF-8 bytes (bash: awk 'length($0) >= 3' counts bytes in zh_CN.UTF-8)
 * 4. Filter out stop words
 * 5. Deduplicate and sort
 *
 * LOCALE DEPENDENCY: This implementation aligns with bash behavior under zh_CN.UTF-8 locale
 * (the team's default). Under zh_CN.UTF-8, bash's [:alnum:] includes Chinese characters,
 * and awk 'length($0)' counts UTF-8 bytes, not characters. Single CJK character = 3 bytes,
 * meets the threshold. Under C locale, bash would treat Chinese as delimiters; TS always
 * uses Unicode-aware splitting to match zh_CN.UTF-8 for consistency.
 *
 * THRESHOLD SOURCE: The ">= 3" threshold comes from item-git-check.sh line 94.
 * When changing, both implementations must be updated in sync.
 *
 * @param title - Item title or search string
 * @returns Array of keywords, sorted and deduplicated
 */
export function extractItemKeywords(title: string): string[] {
  if (!title || typeof title !== 'string') {
    return []
  }

  // Step 1: lowercase (bash: tr '[:upper:]' '[:lower:]')
  const lower = title.toLowerCase()

  // Step 2: split on non-alphanumeric (bash: tr -cs '[:alnum:]' '\n')
  // Use Unicode properties to match bash [:alnum:] behavior in zh_CN.UTF-8:
  // \p{L} = all Unicode letters (including CJK)
  // \p{N} = all Unicode numbers
  const words = lower.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 0)

  // Step 3: filter UTF-8 byte length >= 3 (bash: awk 'length($0) >= 3')
  // In zh_CN.UTF-8, awk counts UTF-8 bytes, not characters:
  // - Single CJK character = 3 bytes → passes threshold
  // - ASCII characters = 1 byte each → need 3+ chars
  const longEnough = words.filter((w) => Buffer.byteLength(w, 'utf8') >= 3)

  // Step 4: filter stop words (bash: grep -vE '^(the|and|...)$')
  const filtered = longEnough.filter((w) => !STOP_WORDS.has(w))

  // Step 5: deduplicate and sort (bash: sort -u)
  const unique = Array.from(new Set(filtered)).sort()

  return unique
}

/**
 * Detect if a commit subject contains an Item marker for a specific item number.
 *
 * The marker format matches the commit-msg hook's enforced pattern:
 * \bItem\s*:?\s*#<number>
 *
 * Accepted spellings: "Item #N", "Item: #N", "Item#N", "Item:#N"
 * Case-sensitive: "Item" must be capitalized (matches hook behavior).
 * Word boundary: ensures "#190" doesn't match item 19.
 *
 * @param subject - Git commit subject line
 * @param itemNumber - Item number to check for
 * @returns true if subject contains this item's marker
 */
export function detectItemMarker(subject: string, itemNumber: number): boolean {
  if (!subject || typeof subject !== 'string' || !Number.isInteger(itemNumber) || itemNumber <= 0) {
    return false
  }

  // Build regex with word boundary to prevent partial matches (e.g., #190 matching item 19)
  // \b ensures word boundary before "Item"
  // \s* matches zero or more whitespace
  // :? matches optional colon
  // \s* matches zero or more whitespace after optional colon
  // # is literal
  // The number must match exactly (no word boundary after to allow parentheses)
  const markerRegex = new RegExp(`\\bItem\\s*:?\\s*#${itemNumber}(?!\\d)`, '')

  return markerRegex.test(subject)
}

/**
 * Check if a Git hit is "strong" (matches 2+ distinct keywords OR contains item marker).
 * Strong hits constitute blocking evidence that must be read before closing.
 */
export function isStrongHit(hit: GitHit): boolean {
  return hit.score >= 2 || hit.markerHit
}

/**
 * Build the --since spec for git log from item creation epoch.
 * Converts epoch milliseconds to 'YYYY-MM-DD HH:MM:SS' in local timezone.
 *
 * Must match bash version (item-git-check.sh lines 71-75):
 * ```bash
 * CREATED_ISO=$(python3 -c "
 * import datetime, sys
 * ms = int('$CREATED_AT_MS')
 * print(datetime.datetime.fromtimestamp(ms/1000).strftime('%Y-%m-%d %H:%M:%S'))
 * ")
 * ```
 *
 * @param createdAtEpochMs - Item creation time in epoch milliseconds
 * @returns ISO-like timestamp string for --since, or '60 days ago' fallback
 */
export function buildSinceSpec(createdAtEpochMs: number): string {
  if (!createdAtEpochMs || createdAtEpochMs <= 0) {
    return '60 days ago'
  }

  try {
    const date = new Date(createdAtEpochMs)

    // Format as YYYY-MM-DD HH:MM:SS in local timezone (matches bash output)
    const yyyy = date.getFullYear()
    const mm = String(date.getMonth() + 1).padStart(2, '0')
    const dd = String(date.getDate()).padStart(2, '0')
    const hh = String(date.getHours()).padStart(2, '0')
    const min = String(date.getMinutes()).padStart(2, '0')
    const ss = String(date.getSeconds()).padStart(2, '0')

    return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`
  } catch {
    return '60 days ago'
  }
}
