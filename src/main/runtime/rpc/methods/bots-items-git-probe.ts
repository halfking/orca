// Git evidence probe for bot items: checks whether work left a Git trace.
// Phase 3b: standalone probe function for use by Phase 3c close guard integration.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { BotItemRecord, BotItemLinkRecord } from '../../../bots/bot-items-schema'
import type { RpcContext } from '../core'
import { splitWorktreeIdForFilesystem } from '../../../../shared/worktree/id'
import {
  buildSinceSpec,
  extractItemKeywords,
  isStrongHit,
  detectItemMarker,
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

  // Phase 2: Resolve ALL workspace paths from dispatch links
  const workspacePaths = await resolveWorkspacesFromDispatch(dispatchLinks, runtime, signal)
  if (workspacePaths.length === 0) {
    // Cannot resolve any workspace = cannot check. Allow close.
    return { checked: false, hits: [], strongHits: [], sinceSpec }
  }

  signal?.throwIfAborted()

  // Phase 3 & 4: Check each workspace for Git evidence
  // Multiple dispatches may work in different workspaces/repos
  const allHits: GitHit[] = []
  let anyChecked = false

  for (const workspacePath of workspacePaths) {
    signal?.throwIfAborted()

    // Verify workspace is a Git repository
    const gitDir = join(workspacePath, '.git')
    if (!existsSync(gitDir)) {
      continue
    }

    // Run git log and collect hits
    try {
      const hits = await searchGitCommits(workspacePath, sinceSpec, keywords, item.number, signal)
      allHits.push(...hits)
      anyChecked = true
    } catch (error) {
      // Git command failed for this workspace, try others
      console.warn(`[bots-items-git-probe] git log failed for ${workspacePath}:`, error)
    }
  }

  if (!anyChecked) {
    // No workspace was a valid git repo or all git commands failed
    return { checked: false, hits: [], strongHits: [], sinceSpec }
  }

  // Deduplicate hits by SHA (same commit may appear if multiple workspaces share repo)
  const uniqueHits = Array.from(new Map(allHits.map((hit) => [hit.sha, hit])).values())
  const strongHits = uniqueHits.filter(isStrongHit)

  return { checked: true, hits: uniqueHits, strongHits, sinceSpec }
}

/**
 * Resolve all workspace paths from dispatch links.
 *
 * Strategy:
 * 1. Query orchestration DB for each dispatch's worker dispatch row
 * 2. Extract worktree_id from worker dispatch
 * 3. Parse worktree_id using splitWorktreeIdForFilesystem to get filesystem path
 * 4. Return all successfully resolved paths (multiple dispatches may use different workspaces)
 *
 * Returns empty array if no workspaces can be resolved (fail open).
 */
async function resolveWorkspacesFromDispatch(
  dispatchLinks: BotItemLinkRecord[],
  runtime: RpcContext['runtime'],
  signal?: AbortSignal
): Promise<string[]> {
  const workspacePaths: string[] = []
  const seenPaths = new Set<string>()

  try {
    const db = runtime.getOrchestrationDb()
    if (!db) {
      return []
    }

    // Check all dispatch links to collect all workspaces
    for (const link of dispatchLinks) {
      signal?.throwIfAborted()

      const dispatchId = link.ref

      // Get worker dispatch row to find worktree_id
      const workerDispatch = db.getWorkerDispatch?.(dispatchId)
      const worktreeId = resolveDispatchWorktreeId(workerDispatch)
      if (!worktreeId) {
        continue
      }

      // Parse worktree ID using the correct function
      // Format: "repoId::absolutePath" or "repoId::absolutePath::workspace:uuid"
      const parsed = splitWorktreeIdForFilesystem(worktreeId)
      if (!parsed || !parsed.worktreePath) {
        continue
      }

      const workspacePath = parsed.worktreePath

      // Verify path exists and deduplicate
      if (existsSync(workspacePath) && !seenPaths.has(workspacePath)) {
        seenPaths.add(workspacePath)
        workspacePaths.push(workspacePath)
      }
    }

    return workspacePaths
  } catch (error) {
    console.warn('[bots-items-git-probe] workspace resolution failed:', error)
    return []
  }
}

/**
 * Resolve a dispatch's worktree id the same way the worktree index does.
 *
 * A worker that starts in an existing workspace has no `worktree_id` yet: its
 * target only lives in `start_options.resolvedWorktreeId`. The worktree index
 * reads both with `COALESCE(worktree_id, json_extract(start_options,
 * '$.resolvedWorktreeId'))` (WORKER_DISPATCH_WORKTREE_EXPR). Reading only
 * `worktree_id` would silently resolve no workspace for those workers, so the
 * Git probe would fail open and the close guard would never fire.
 */
function resolveDispatchWorktreeId(
  workerDispatch: { worktree_id?: string | null; start_options?: string | null } | undefined
): string | null {
  if (!workerDispatch) {
    return null
  }
  if (workerDispatch.worktree_id) {
    return workerDispatch.worktree_id
  }
  const startOptions = workerDispatch.start_options
  if (!startOptions) {
    return null
  }
  try {
    const parsed = JSON.parse(startOptions) as { resolvedWorktreeId?: unknown }
    return typeof parsed.resolvedWorktreeId === 'string' ? parsed.resolvedWorktreeId : null
  } catch {
    return null
  }
}

/**
 * Search Git commits matching item keywords or item marker.
 *
 * Runs: git --no-pager -C <workspace> log --since="<sinceSpec>" --pretty=format:'%H%x09%s'
 *
 * Scores each commit by:
 * 1. Counting distinct keyword matches in subject (title-based scoring)
 * 2. Detecting Item marker for this item number (marker-based hit)
 *
 * A commit with the Item marker is a strong hit regardless of keyword score.
 * Timeout: 5 seconds
 */
async function searchGitCommits(
  workspacePath: string,
  sinceSpec: string,
  keywords: string[],
  itemNumber: number,
  signal?: AbortSignal
): Promise<GitHit[]> {
  const args = [
    '--no-pager',
    '-C',
    workspacePath,
    'log',
    // --all is required, not optional: workers commit on feature branches, so the
    // commits carrying the Item marker are often unreachable from the workspace's
    // current HEAD. Without it the probe misses the very commits it looks for.
    // The bash skill (item-git-check.sh) uses --all for the same reason.
    '--all',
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

    // Check for Item marker
    const markerHit = detectItemMarker(subject, itemNumber)

    // Count distinct keyword matches
    const matchedKeywords = keywords.filter((keyword) => subjectLower.includes(keyword))
    const score = matchedKeywords.length

    // Include commit if it has keyword matches OR item marker
    if (score > 0 || markerHit) {
      hits.push({
        sha,
        shortSha: sha.substring(0, 7),
        subject,
        score,
        matchedKeywords,
        markerHit
      })
    }
  }

  return hits
}
