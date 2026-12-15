import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { checkBotItemCloseGuard } from './bots-items-close-guard'
import type { BotItemRecord, BotItemLinkRecord } from '../../../bots/bot-items-schema'
import type { RpcContext } from '../core'

const WRITER = { actor: { kind: 'bot', botId: 'bot-1', chatId: 'chat-1' } } as never

describe('close guard: Git evidence', () => {
  let workRepo: string
  let quietRepo: string

  beforeAll(() => {
    // A repo whose commit subject matches the item title on several keywords.
    workRepo = mkdtempSync(join(tmpdir(), 'orca-close-guard-work-'))
    execFileSync('git', ['init'], { cwd: workRepo })
    execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: workRepo })
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: workRepo })
    execFileSync('touch', ['a.txt'], { cwd: workRepo })
    execFileSync('git', ['add', '.'], { cwd: workRepo })
    execFileSync('git', ['commit', '-m', 'feat: implement auth login flow'], { cwd: workRepo })

    // A repo with a single matching keyword only: a weak hit, never a block.
    quietRepo = mkdtempSync(join(tmpdir(), 'orca-close-guard-quiet-'))
    execFileSync('git', ['init'], { cwd: quietRepo })
    execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: quietRepo })
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: quietRepo })
    execFileSync('touch', ['b.txt'], { cwd: quietRepo })
    execFileSync('git', ['add', '.'], { cwd: quietRepo })
    execFileSync('git', ['commit', '-m', 'fix: update auth service'], { cwd: quietRepo })
  })

  afterAll(() => {
    rmSync(workRepo, { recursive: true, force: true })
    rmSync(quietRepo, { recursive: true, force: true })
  })

  const item = (title: string): BotItemRecord => ({
    uid: 'item-1',
    number: 19,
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
    createdAt: Date.now() - 86_400_000,
    updatedAt: Date.now(),
    closedAt: null
  })

  /** A context whose dispatch links resolve to the given workspace paths. */
  const contextWith = (
    links: BotItemLinkRecord[],
    workspaceByDispatch: Record<string, string>
  ): RpcContext => {
    const mockDb = {
      getWorkerDispatch: (id: string) => {
        const path = workspaceByDispatch[id]
        if (!path) {
          return null
        }
        return { dispatch_id: id, worktree_id: `repo-1::${path}`, start_options: '{}' }
      }
    }
    return {
      runtime: {
        botItems: {
          store: () => ({ links: async () => links }),
          join: {
            readCloseGuardLinkViews: async (raw: BotItemLinkRecord[]) =>
              raw.map((link) => ({ ...link, kind: link.kind, pr: null }))
          },
          refreshPrState: async () => null
        },
        getOrchestrationDb: () => mockDb
      }
    } as unknown as RpcContext
  }

  const dispatchLink = (ref: string): BotItemLinkRecord => ({
    kind: 'dispatch',
    ref,
    itemUid: 'item-1',
    addedEvent: 1
  })

  it('allows the close when no dispatch link exists, even with a matching commit in the repo', async () => {
    const links: BotItemLinkRecord[] = [
      { kind: 'url', ref: 'https://example.test/x', itemUid: 'item-1', addedEvent: 1 }
    ]
    const result = await checkBotItemCloseGuard({
      context: contextWith(links, { ctx_w: workRepo }),
      writer: WRITER,
      item: item('Implement auth login flow'),
      to: 'done'
    })

    expect(result.checkedLinks).toHaveLength(1)
  })

  it('refuses the close when a dispatch workspace has a strong Git match, naming the commit', async () => {
    const links = [dispatchLink('ctx_w')]
    await expect(
      checkBotItemCloseGuard({
        context: contextWith(links, { ctx_w: workRepo }),
        writer: WRITER,
        item: item('Implement auth login flow'),
        to: 'done'
      })
    ).rejects.toMatchObject({
      code: 'item_has_open_work',
      message: expect.stringMatching(/implement auth login flow/)
    })
  })

  it('allows the close with --force --reason even when a strong Git match exists', async () => {
    const links = [dispatchLink('ctx_w')]
    const result = await checkBotItemCloseGuard({
      context: contextWith(links, { ctx_w: workRepo }),
      writer: WRITER,
      item: item('Implement auth login flow'),
      to: 'done',
      force: true,
      reason: 'Work landed elsewhere; closing deliberately'
    })

    expect(result.checkedLinks).toBeUndefined()
  })

  it('allows the close when only a weak (single keyword) Git match exists', async () => {
    const links = [dispatchLink('ctx_q')]
    const result = await checkBotItemCloseGuard({
      context: contextWith(links, { ctx_q: quietRepo }),
      writer: WRITER,
      item: item('Implement auth login flow'),
      to: 'done'
    })

    expect(result.checkedLinks).toHaveLength(1)
  })
})
