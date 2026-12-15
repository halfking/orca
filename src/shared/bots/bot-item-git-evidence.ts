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
 * 2. Split on non-alphanumeric characters (treats Chinese as delimiters in en_US locale)
 * 3. Filter out words shorter than 3 characters (bash: awk 'length($0) >= 3')
 * 4. Filter out stop words
 * 5. Deduplicate and sort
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
  // Note: In bash with en_US.UTF-8 locale, [:alnum:] is [a-zA-Z0-9],
  // so Chinese characters are treated as delimiters, not word characters.
  const words = lower.split(/[^a-z0-9]+/).filter((w) => w.length > 0)

  // Step 3: filter length >= 3 (bash: awk 'length($0) >= 3')
  const longEnough = words.filter((w) => w.length >= 3)

  // Step 4: filter stop words (bash: grep -vE '^(the|and|...)$')
  const filtered = longEnough.filter((w) => !STOP_WORDS.has(w))

  // Step 5: deduplicate and sort (bash: sort -u)
  const unique = Array.from(new Set(filtered)).sort()

  return unique
}

/**
 * Check if a Git hit is "strong" (matches 2+ distinct keywords).
 * Strong hits constitute blocking evidence that must be read before closing.
 */
export function isStrongHit(hit: GitHit): boolean {
  return hit.score >= 2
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
