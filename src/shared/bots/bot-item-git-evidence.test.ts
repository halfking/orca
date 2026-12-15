import { describe, expect, it } from 'vitest'
import { execSync } from 'node:child_process'
import {
  extractItemKeywords,
  isStrongHit,
  buildSinceSpec,
  detectItemMarker,
  type GitHit
} from './bot-item-git-evidence'

describe('extractItemKeywords', () => {
  it('extracts keywords from English title', () => {
    const result = extractItemKeywords('Add database migration for user profiles')
    expect(result).toEqual(['database', 'migration', 'profiles', 'user'])
  })

  it('extracts keywords from Chinese title', () => {
    // Chinese characters are preserved under zh_CN.UTF-8 locale
    // "插件化架构迁移" is one continuous token (no delimiters inside)
    // UTF-8 byte length = 18 bytes (6 characters × 3 bytes each), well above threshold
    const result = extractItemKeywords('插件化架构迁移')
    expect(result).toEqual(['插件化架构迁移'])
  })

  it('filters out stop words completely', () => {
    const result = extractItemKeywords('update config for new deployment')
    // 'update', 'config', 'for', 'new', 'deployment' are all stop words
    expect(result).toEqual([])
  })

  it('filters out single and two-character words', () => {
    const result = extractItemKeywords('ab cd efg hijk')
    // 'ab' (2 chars) and 'cd' (2 chars) filtered, 'efg' and 'hijk' kept
    expect(result).toEqual(['efg', 'hijk'])
  })

  it('handles mixed English and Chinese', () => {
    const result = extractItemKeywords('Add OAuth2 认证 integration')
    // Chinese '认证' = 6 UTF-8 bytes, kept
    // 'oauth2' (6 bytes), '认证' (6 bytes), 'integration' (11 bytes) kept
    // 'add' is stop word
    expect(result).toEqual(['integration', 'oauth2', '认证'])
  })

  it('splits on punctuation, brackets, and slashes', () => {
    const result = extractItemKeywords('API-Gateway/Router (v2.0): authentication')
    // Splits: 'api', 'gateway', 'router', 'v2', '0', 'authentication'
    // Filters: 'v2' and '0' (< 3 length)
    expect(result).toEqual(['api', 'authentication', 'gateway', 'router'])
  })

  it('returns empty array for empty title', () => {
    expect(extractItemKeywords('')).toEqual([])
  })

  it('returns empty array for all-stop-words title', () => {
    const result = extractItemKeywords('the and for with from')
    expect(result).toEqual([])
  })

  it('deduplicates and sorts keywords', () => {
    const result = extractItemKeywords('cache CACHE redis REDIS')
    expect(result).toEqual(['cache', 'redis'])
  })

  it('handles titles with numbers', () => {
    const result = extractItemKeywords('postgres 15 upgrade v15')
    // 'postgres' kept, '15' filtered (< 3), 'upgrade' kept, 'v15' kept
    expect(result).toEqual(['postgres', 'upgrade', 'v15'])
  })
})

describe('detectItemMarker', () => {
  it('detects "Item #N" format', () => {
    expect(detectItemMarker('feat: add feature (Item #19)', 19)).toBe(true)
  })

  it('detects "Item: #N" format', () => {
    expect(detectItemMarker('feat: add feature (Item: #19)', 19)).toBe(true)
  })

  it('detects "Item#N" format', () => {
    expect(detectItemMarker('feat: add feature (Item#19)', 19)).toBe(true)
  })

  it('detects "Item:#N" format', () => {
    expect(detectItemMarker('feat: add feature (Item:#19)', 19)).toBe(true)
  })

  it('does not match wrong item number', () => {
    expect(detectItemMarker('feat: add feature (Item: #18)', 19)).toBe(false)
  })

  it('does not match partial number (#190 should not match item 19)', () => {
    expect(detectItemMarker('feat: add feature (Item: #190)', 19)).toBe(false)
  })

  it('does not match #19 suffix (item 1)', () => {
    expect(detectItemMarker('feat: add feature (Item: #19)', 1)).toBe(false)
  })

  it('is case-sensitive (lowercase "item" does not match)', () => {
    expect(detectItemMarker('feat: add feature (item #19)', 19)).toBe(false)
  })

  it('handles multiple whitespace', () => {
    expect(detectItemMarker('feat: add feature (Item  :  #19)', 19)).toBe(true)
  })

  it('returns false for empty subject', () => {
    expect(detectItemMarker('', 19)).toBe(false)
  })

  it('returns false for invalid item number', () => {
    expect(detectItemMarker('feat: add feature (Item #19)', 0)).toBe(false)
    expect(detectItemMarker('feat: add feature (Item #19)', -1)).toBe(false)
  })

  it('detects marker at beginning of subject', () => {
    expect(detectItemMarker('Item #19: feat: add feature', 19)).toBe(true)
  })

  it('detects marker in middle of subject', () => {
    expect(detectItemMarker('feat: Item #19 add feature', 19)).toBe(true)
  })

  it('real-world example: English commit subject with Chinese item title', () => {
    // This is the exact scenario from Item #19
    const subject = 'feat: block item closes when Git shows the work already landed (Item: #19)'
    expect(detectItemMarker(subject, 19)).toBe(true)
  })
})

describe('isStrongHit', () => {
  it('returns false for score = 1 without marker', () => {
    const hit: GitHit = {
      sha: 'abc123',
      shortSha: 'abc123',
      subject: 'test commit',
      score: 1,
      matchedKeywords: ['keyword'],
      markerHit: false
    }
    expect(isStrongHit(hit)).toBe(false)
  })

  it('returns true for score = 2 without marker', () => {
    const hit: GitHit = {
      sha: 'abc123',
      shortSha: 'abc123',
      subject: 'test commit',
      score: 2,
      matchedKeywords: ['keyword1', 'keyword2'],
      markerHit: false
    }
    expect(isStrongHit(hit)).toBe(true)
  })

  it('returns true for score > 2 without marker', () => {
    const hit: GitHit = {
      sha: 'abc123',
      shortSha: 'abc123',
      subject: 'test commit',
      score: 5,
      matchedKeywords: ['k1', 'k2', 'k3', 'k4', 'k5'],
      markerHit: false
    }
    expect(isStrongHit(hit)).toBe(true)
  })

  it('returns true for marker hit even with score = 0', () => {
    const hit: GitHit = {
      sha: 'abc123',
      shortSha: 'abc123',
      subject: 'feat: add feature (Item #19)',
      score: 0,
      matchedKeywords: [],
      markerHit: true
    }
    expect(isStrongHit(hit)).toBe(true)
  })

  it('returns true for marker hit even with score = 1', () => {
    const hit: GitHit = {
      sha: 'abc123',
      shortSha: 'abc123',
      subject: 'feat: add feature (Item #19)',
      score: 1,
      matchedKeywords: ['feature'],
      markerHit: true
    }
    expect(isStrongHit(hit)).toBe(true)
  })

  it('returns true for marker hit combined with high keyword score', () => {
    const hit: GitHit = {
      sha: 'abc123',
      shortSha: 'abc123',
      subject: 'feat: add authentication feature (Item #19)',
      score: 2,
      matchedKeywords: ['authentication', 'feature'],
      markerHit: true
    }
    expect(isStrongHit(hit)).toBe(true)
  })
})

describe('buildSinceSpec', () => {
  it('converts epoch ms to YYYY-MM-DD HH:MM:SS format', () => {
    // 2024-01-15 10:30:45 UTC = 1705315845000
    // Note: result depends on local timezone, so we test format, not exact value
    const result = buildSinceSpec(1705315845000)
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
  })

  it('returns fallback for epoch = 0', () => {
    expect(buildSinceSpec(0)).toBe('60 days ago')
  })

  it('returns fallback for negative epoch', () => {
    expect(buildSinceSpec(-1000)).toBe('60 days ago')
  })

  it('returns fallback for invalid epoch', () => {
    expect(buildSinceSpec(Number.NaN)).toBe('60 days ago')
  })
})

describe('cross-language keyword extraction comparison', () => {
  /**
   * Fixed test titles for bash-vs-TS comparison.
   * These must produce identical keyword lists when processed by both.
   */
  const CROSS_LANG_TEST_TITLES = [
    'Add OAuth2 integration with LDAP',
    'Fix memory leak in websocket handler',
    'Refactor authentication middleware',
    'Database schema migration for profiles',
    'API rate limiting implementation',
    'Cache invalidation strategy',
    'Plugin architecture redesign',
    'GraphQL resolver optimization',
    'Redis cluster configuration',
    'Kubernetes deployment automation'
  ]

  /**
   * Bash command that replicates the keyword extraction logic from
   * item-git-check.sh lines 91-96.
   *
   * Note: This is NOT calling the full skill script, but replicating the
   * exact token-splitting logic inline to ensure identical behavior.
   */
  function extractKeywordsViaBash(title: string): string[] {
    const stopWordsPattern =
      '^(the|and|for|with|from|that|this|into|test|tests|task|phase|stage|item|fix|add|new|use|via|are|was|has|have|not|all|any|one|two|our|you|config|configuration|setup|deploy|deployment|update|change|check|verify|verification|validate|validation|support|handle|process|service|system|code|work)$'

    const cmd = `printf '%s\\n' ${JSON.stringify(title)} | tr '[:upper:]' '[:lower:]' | tr -cs '[:alnum:]' '\\n' | awk 'length($0) >= 3' | grep -vE ${JSON.stringify(stopWordsPattern)} | sort -u`

    try {
      const output = execSync(cmd, {
        encoding: 'utf-8',
        stdio: ['pipe', 'pipe', 'pipe']
      }).trim()

      return output ? output.split('\n').filter((w) => w.length > 0) : []
    } catch {
      return []
    }
  }

  it('produces identical results for all test titles (bash vs TS)', () => {
    const results: { title: string; bash: string[]; ts: string[]; match: boolean }[] = []

    for (const title of CROSS_LANG_TEST_TITLES) {
      const bashResult = extractKeywordsViaBash(title)
      const tsResult = extractItemKeywords(title)
      const match = JSON.stringify(bashResult) === JSON.stringify(tsResult)

      results.push({ title, bash: bashResult, ts: tsResult, match })

      // Individual assertion with detailed context
      expect(
        tsResult,
        `Title: "${title}"\nBash: ${JSON.stringify(bashResult)}\nTS: ${JSON.stringify(tsResult)}`
      ).toEqual(bashResult)
    }

    // All must match
    const allMatch = results.every((r) => r.match)
    expect(allMatch, `Cross-language comparison failed:\n${JSON.stringify(results, null, 2)}`).toBe(
      true
    )
  })

  it('displays sample comparison output for verification', () => {
    // Show first 3 titles as evidence in test output
    const samples = CROSS_LANG_TEST_TITLES.slice(0, 3)

    for (const title of samples) {
      const bashResult = extractKeywordsViaBash(title)
      const tsResult = extractItemKeywords(title)

      console.log(`\n=== Title: "${title}" ===`)
      console.log(`Bash: [${bashResult.join(', ')}]`)
      console.log(`TS:   [${tsResult.join(', ')}]`)
      console.log(`Match: ${JSON.stringify(bashResult) === JSON.stringify(tsResult) ? '✓' : '✗'}`)
    }

    // This test always passes; it's for display only
    expect(true).toBe(true)
  })
})
