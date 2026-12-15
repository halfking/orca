import { describe, expect, it } from 'vitest'
import { execSync } from 'node:child_process'
import {
  extractItemKeywords,
  isStrongHit,
  buildSinceSpec,
  type GitHit
} from './bot-item-git-evidence'

describe('extractItemKeywords', () => {
  it('extracts keywords from English title', () => {
    const result = extractItemKeywords('Add database migration for user profiles')
    expect(result).toEqual(['database', 'migration', 'profiles', 'user'])
  })

  it('extracts keywords from Chinese title', () => {
    // Chinese characters are treated as delimiters in en_US locale
    // "插件化架构迁移" should split into individual characters, all filtered out (< 3 length)
    const result = extractItemKeywords('插件化架构迁移')
    // All Chinese characters become single-char tokens, filtered by length < 3
    expect(result).toEqual([])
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
    // Chinese chars are delimiters, so 'OAuth2' splits on non-alnum
    // 'oauth2' (lowercase), 'integration' kept, 'add' is stop word
    expect(result).toEqual(['integration', 'oauth2'])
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

describe('isStrongHit', () => {
  it('returns false for score = 1', () => {
    const hit: GitHit = {
      sha: 'abc123',
      shortSha: 'abc123',
      subject: 'test commit',
      score: 1,
      matchedKeywords: ['keyword']
    }
    expect(isStrongHit(hit)).toBe(false)
  })

  it('returns true for score = 2', () => {
    const hit: GitHit = {
      sha: 'abc123',
      shortSha: 'abc123',
      subject: 'test commit',
      score: 2,
      matchedKeywords: ['keyword1', 'keyword2']
    }
    expect(isStrongHit(hit)).toBe(true)
  })

  it('returns true for score > 2', () => {
    const hit: GitHit = {
      sha: 'abc123',
      shortSha: 'abc123',
      subject: 'test commit',
      score: 5,
      matchedKeywords: ['k1', 'k2', 'k3', 'k4', 'k5']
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
