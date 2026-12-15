import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { inspectItemGitEvidence } from './bots-items-git-probe'
import type { BotItemRecord, BotItemLinkRecord } from '../../../bots/bot-items-schema'
import type { RpcContext } from '../core'

describe('inspectItemGitEvidence', () => {
  let tempGitRepo: string | null = null

  beforeAll(() => {
    // Create a real temporary Git repository for testing
    tempGitRepo = mkdtempSync(join(tmpdir(), 'orca-git-probe-test-'))

    // Initialize Git repo
    execFileSync('git', ['init'], { cwd: tempGitRepo })
    execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: tempGitRepo })
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: tempGitRepo })

    // Create commits with various keyword matches
    // Commit 1: matches 2+ keywords (strong hit)
    execFileSync('touch', ['file1.txt'], { cwd: tempGitRepo })
    execFileSync('git', ['add', '.'], { cwd: tempGitRepo })
    execFileSync('git', ['commit', '-m', 'feat: implement auth login flow'], { cwd: tempGitRepo })

    // Commit 2: matches 1 keyword (weak hit)
    execFileSync('touch', ['file2.txt'], { cwd: tempGitRepo })
    execFileSync('git', ['add', '.'], { cwd: tempGitRepo })
    execFileSync('git', ['commit', '-m', 'fix: update auth service'], { cwd: tempGitRepo })

    // Commit 3: no keyword matches
    execFileSync('touch', ['file3.txt'], { cwd: tempGitRepo })
    execFileSync('git', ['add', '.'], { cwd: tempGitRepo })
    execFileSync('git', ['commit', '-m', 'chore: bump version'], { cwd: tempGitRepo })
  })

  afterAll(() => {
    if (tempGitRepo) {
      rmSync(tempGitRepo, { recursive: true, force: true })
    }
  })

  const mockItem = (title: string): BotItemRecord => ({
    uid: 'test-item-123',
    number: 1,
    ownerBotId: 'bot-1',
    assigneeKind: 'owner',
    reassignEvent: null,
    chatId: 'chat-1',
    source: { kind: 'chat', title: null },
    madeBy: null,
    actsForAccounts: null,
    title,
    description: '',
    doneMeans: null,
    status: 'working',
    questionEvent: null,
    waitEvent: null,
    closeNote: null,
    snoozedUntil: null,
    version: 1,
    lastEventId: 1,
    lastActivityAt: Date.now(),
    othersLastEventId: 0,
    createdAt: Date.now() - 86400000, // 1 day ago
    updatedAt: Date.now(),
    closedAt: null
  })

  const mockRuntime = (worktreePath: string | null): RpcContext['runtime'] => {
    const mockDb = {
      getDispatchContextById: (id: string) => {
        if (id === 'ctx_has_worktree') {
          return { id, run_id: 'run-1', task_id: 'task-1' }
        }
        return null
      },
      getWorkerDispatch: (id: string) => {
        if (id === 'ctx_has_worktree' && worktreePath) {
          return { dispatch_id: id, worktree_id: worktreePath }
        }
        return null
      }
    }

    return {
      getOrchestrationDb: () => mockDb as unknown
    } as unknown as RpcContext['runtime']
  }

  it('Case 1: no dispatch links → checked=false', async () => {
    const item = mockItem('Implement authentication flow')
    const links: BotItemLinkRecord[] = [
      {
        kind: 'url',
        ref: 'https://github.com/example/repo/pull/123',
        itemUid: item.uid,
        addedEvent: 1
      }
    ]
    const runtime = mockRuntime(null)

    const result = await inspectItemGitEvidence({ item, links, runtime })

    expect(result.checked).toBe(false)
    expect(result.hits).toEqual([])
    expect(result.strongHits).toEqual([])
  })

  it('Case 2: dispatch link exists but workspace not resolved → checked=false', async () => {
    const item = mockItem('Implement authentication flow')
    const links: BotItemLinkRecord[] = [
      { kind: 'dispatch', ref: 'ctx_no_workspace', itemUid: item.uid, addedEvent: 1 }
    ]
    const runtime = mockRuntime(null) // workspace resolution fails

    const result = await inspectItemGitEvidence({ item, links, runtime })

    expect(result.checked).toBe(false)
    expect(result.hits).toEqual([])
    expect(result.strongHits).toEqual([])
  })

  it('Case 3: workspace not a git repo → checked=false', async () => {
    const nonGitDir = mkdtempSync(join(tmpdir(), 'orca-not-git-'))

    try {
      const item = mockItem('Implement authentication flow')
      const links: BotItemLinkRecord[] = [
        { kind: 'dispatch', ref: 'ctx_has_worktree', itemUid: item.uid, addedEvent: 1 }
      ]
      const runtime = mockRuntime(nonGitDir)

      const result = await inspectItemGitEvidence({ item, links, runtime })

      expect(result.checked).toBe(false)
      expect(result.hits).toEqual([])
      expect(result.strongHits).toEqual([])
    } finally {
      rmSync(nonGitDir, { recursive: true, force: true })
    }
  })

  it('Case 4: git repo with strong hits → checked=true, strongHits.length > 0', async () => {
    if (!tempGitRepo) {
      throw new Error('tempGitRepo not initialized')
    }

    const item = mockItem('Implement auth login flow')
    const links: BotItemLinkRecord[] = [
      { kind: 'dispatch', ref: 'ctx_has_worktree', itemUid: item.uid, addedEvent: 1 }
    ]
    const runtime = mockRuntime(tempGitRepo)

    const result = await inspectItemGitEvidence({ item, links, runtime })

    expect(result.checked).toBe(true)
    expect(result.hits.length).toBeGreaterThan(0)

    // Should find at least one strong hit (score >= 2)
    expect(result.strongHits.length).toBeGreaterThan(0)

    // Verify the strong hit contains expected keywords
    const strongHit = result.strongHits[0]
    expect(strongHit.score).toBeGreaterThanOrEqual(2)
    expect(strongHit.matchedKeywords).toContain('auth')
    expect(strongHit.matchedKeywords).toContain('login')
    expect(strongHit.matchedKeywords).toContain('flow')
  })

  it('Case 5: git command timeout/failure → checked=false', async () => {
    const item = mockItem('Implement authentication flow')
    const links: BotItemLinkRecord[] = [
      { kind: 'dispatch', ref: 'ctx_has_worktree', itemUid: item.uid, addedEvent: 1 }
    ]
    // Point to a path that will cause git to fail
    const runtime = mockRuntime('/nonexistent/path/that/will/fail')

    const result = await inspectItemGitEvidence({ item, links, runtime })

    expect(result.checked).toBe(false)
    expect(result.hits).toEqual([])
    expect(result.strongHits).toEqual([])
  })
})
