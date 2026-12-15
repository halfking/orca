// Formats the refusal message for a bot item close that Git evidence contradicts.
import type { GitEvidence, GitHit } from '../../shared/bots/bot-item-git-evidence'

const MAX_LISTED_HITS = 5

/**
 * One line per strong hit: short SHA, subject, and why it matched.
 *
 * A hit can match on the Item marker alone, with no title keyword at all — that
 * is the normal case for an item whose title is in one language and its commits
 * are in another. Say so rather than printing an empty keyword list.
 */
function hitLine(hit: GitHit): string {
  if (hit.matchedKeywords.length === 0) {
    return `- ${hit.shortSha} ${hit.subject} (matched: Item marker)`
  }
  const keywords = hit.matchedKeywords.map((keyword) => `"${keyword}"`).join(', ')
  return `- ${hit.shortSha} ${hit.subject} (matched: ${keywords})`
}

/**
 * The message a bot sees when Git shows commits that look like this item's work
 * while the item is being closed.
 *
 * It names the commits so the bot can check them, and points at `--force
 * --reason '...'` as the deliberate escape hatch. It carries no credentials:
 * only short SHAs, commit subjects and matched keywords.
 */
export function formatBotItemGitBlockMessage(args: {
  itemNumber: number
  evidence: GitEvidence
  to: 'done' | 'canceled'
}): string {
  const { itemNumber, evidence, to } = args
  const shown = evidence.strongHits.slice(0, MAX_LISTED_HITS)
  const remaining = evidence.strongHits.length - shown.length

  const lines = [
    `Item ${itemNumber} is closing, but Git has commits that look like its work:`,
    ...shown.map(hitLine)
  ]
  if (remaining > 0) {
    lines.push(`- ... and ${remaining} more matching commit(s)`)
  }
  lines.push(
    `Git searched commits since ${evidence.sinceSpec}. Nothing holds this item open, so closing it now would leave these commits unclaimed.`,
    `If they are this item's work, link what shipped (orca bot item link ${itemNumber} <pr-or-commit>) or leave the item open. If the match is wrong, close anyway with --force --reason '...'.`
  )
  if (to === 'canceled') {
    lines.push(`Cancelling with these commits unclaimed is --force --reason '...'.`)
  }
  return lines.join('\n')
}
