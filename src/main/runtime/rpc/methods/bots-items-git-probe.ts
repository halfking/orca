// Git evidence probe for bot items: checks whether work left a Git trace.
// Phase 3b: standalone probe function for use by Phase 3c close guard integration.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { BotItemRecord, BotItemLinkRecord } from '../../../bots/bot-items-schema'
import type { RpcContext } from '../core'
import {
  buildSinceSpec,
  extractItemKeywords,
  isStrongHit,
  type GitEvidence,
  type GitHit
} from '../../../../shared/bots/bot-item-git-evidence'

const execFileAsync = promisify(execFile)

/**
 * Inspect whether a bot item's work left a Git trace.
 *
 * Returns `checked: false` (allow close) when:
 * - Item has no dispatch: link (no worker = no code output)
 * - Dispatch link exists but workspace cannot be resolved
 * - Workspace exists but is not a Git repository
 * - Git command times out or fails
 *
 * Returns `checked: true` with hits when:
 * - Workspace is a Git repository and git log succeeded
 *
 * This follows the "fail open" principle: cannot check ≠ has problem.
 */
export async function inspectItemGitEvidence(args: {
  item: BotItemRecord
  links: BotItemLinkRecord[]
  runtime: RpcContext['runtime']
  signal?: AbortSignal
}): Promise<GitEvidence> {
  const { item, links, runtime, signal } = args

  // Extract keywords from item title for Git search
  const keywords = extractItemKeywords(item.title)
  const sinceSpec = buildSinceSpec(item.createdAt)

  // Phase 1: Find dispatch: links
  const dispatchLinks = links.filter((link) => link.kind === 'dispatch')
  if (dispatchLinks.length === 0) {
    // No worker = no code output expected. Allow close.
    return { checked: false, hits: [], strongHits: [], sinceSpec }
  }

  // Phase 2: Resolve workspace path from dispatch links
  const workspacePath = await resolveWorkspaceFromDispatch(dispatchLinks, runtime, signal)
  if (!workspacePath) {
    // Cannot resolve workspace = cannot check. Allow close.
    return { checked: false, hits: [], strongHits: [], sinceSpec }
  }

  signal?.throwIfAborted()

  // Phase 3: Verify workspace is a Git repository
  const gitDir = join(workspacePath, '.git')
  if (!existsSync(gitDir)) {
    // Not a Git repo = no Git trace possible. Allow close.
    return { checked: false, hits: [], strongHits: [], sinceSpec }
  }

  signal?.throwIfAborted()

  // Phase 4: Run git log and score commits
  try {
    const hits = await searchGitCommits(workspacePath, sinceSpec, keywords, signal)
    const strongHits = hits.filter(isStrongHit)
    return { checked: true, hits, strongHits, sinceSpec }
  } catch (error) {
    // Git command failed = cannot check. Allow close.
    console.warn('[bots-items-git-probe] git log failed:', error)
    return { checked: false, hits: [], strongHits: [], sinceSpec }
  }
}

/**
 * Resolve workspace path from dispatch links.
 *
 * Strategy:
 * 1. Query orchestration DB for dispatch context and worker dispatch rows
 * 2. Extract worktree_id from worker dispatch
 * 3. Resolve worktree_id to filesystem path via runtime workspace APIs
 *
 * Returns null if any step fails (allow close).
 */
async function resolveWorkspaceFromDispatch(
  dispatchLinks: BotItemLinkRecord[],
  runtime: RpcContext['runtime'],
  signal?: AbortSignal
): Promise<string | null> {
  try {
    const db = runtime.getOrchestrationDb()
    if (!db) {
      return null
    }

    // Try each dispatch link until we find a valid workspace
    for (const link of dispatchLinks) {
      signal?.throwIfAborted()

      const dispatchId = link.ref

      // Get dispatch context
      const dispatchContext = db.getDispatchContextById?.(dispatchId)
      if (!dispatchContext) {
        continue
      }

      // Get worker dispatch row to find worktree_id
      const workerDispatch = db.getWorkerDispatch?.(dispatchId)
      const worktreeId = workerDispatch?.worktree_id
      if (!worktreeId) {
        continue
      }

      // Resolve worktree ID to filesystem path
      const workspacePath = resolveWorktreeIdToPath(worktreeId)
      if (workspacePath) {
        return workspacePath
      }
    }

    return null
  } catch (error) {
    console.warn('[bots-items-git-probe] workspace resolution failed:', error)
    return null
  }
}

/**
 * Resolve worktree ID to filesystem path.
 *
 * This is a placeholder that attempts several strategies:
 * 1. Check if worktreeId is already a filesystem path
 * 2. Query runtime workspace store for worktree metadata
 *
 * Returns null if resolution fails.
 */
function resolveWorktreeIdToPath(worktreeId: string): string | null {
  try {
    // Strategy 1: worktreeId might already be a path
    // Format: /absolute/path or ~/path
    if (worktreeId.startsWith('/') || worktreeId.startsWith('~')) {
      const expanded = worktreeId.startsWith('~')
        ? join(process.env.HOME || '', worktreeId.slice(1))
        : worktreeId
      if (existsSync(expanded)) {
        return expanded
      }
    }

    // Strategy 2: Query workspace store (if available in runtime)
    // This would require accessing runtime.workspaceStore or similar
    // For now, return null to maintain fail-open behavior

    return null
  } catch {
    return null
  }
}

/**
 * Search Git commits matching item keywords.
 *
 * Runs: git --no-pager -C <workspace> log --since="<sinceSpec>" --pretty=format:'%H%x09%s'
 *
 * Scores each commit by counting distinct keyword matches in subject.
 * Timeout: 5 seconds
 */
async function searchGitCommits(
  workspacePath: string,
  sinceSpec: string,
  keywords: string[],
  signal?: AbortSignal
): Promise<GitHit[]> {
  if (keywords.length === 0) {
    return []
  }

  const args = [
    '--no-pager',
    '-C',
    workspacePath,
    'log',
    `--since=${sinceSpec}`,
    '--pretty=format:%H%x09%s'
  ]

  // 5 second timeout
  const { stdout } = await execFileAsync('git', args, {
    timeout: 5000,
    signal,
    maxBuffer: 1024 * 1024, // 1MB
    encoding: 'utf8'
  })

  const lines = stdout
    .trim()
    .split('\n')
    .filter((line) => line.length > 0)
  const hits: GitHit[] = []

  for (const line of lines) {
    const [sha, ...subjectParts] = line.split('\t')
    if (!sha || subjectParts.length === 0) {
      continue
    }

    const subject = subjectParts.join('\t')
    const subjectLower = subject.toLowerCase()

    // Count distinct keyword matches
    const matchedKeywords = keywords.filter((keyword) => subjectLower.includes(keyword))
    const score = matchedKeywords.length

    if (score > 0) {
      hits.push({
        sha,
        shortSha: sha.substring(0, 7),
        subject,
        score,
        matchedKeywords
      })
    }
  }

  return hits
}
