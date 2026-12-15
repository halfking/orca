// RPC-side close guard enforcement for bot item writes (`done`, `cancel`, `set --status done|canceled`).
import {
  assertBotItemCloseAllowed,
  inspectBotItemCloseGuard
} from '../../../bots/bot-item-close-guard'
import { formatBotItemGitBlockMessage } from '../../../bots/bot-item-git-block-message'
import { BotItemError } from '../../../bots/bot-item-error'
import { assertBotItemCloseForceArgs, linkWords } from '../../../bots/bot-items-input'
import type { BotItemRecord } from '../../../bots/bot-items-schema'
import { assertBotItemOwnerWrite } from '../../../bots/bot-items-tables'
import type { RpcContext } from '../core'
import type { BotItemWriter } from './bots-items-caller'
import { inspectItemGitEvidence } from './bots-items-git-probe'

export async function checkBotItemCloseGuard(args: {
  context: RpcContext
  writer: BotItemWriter
  item: BotItemRecord
  to: 'done' | 'canceled'
  note?: string
  reason?: string
  force?: boolean
}): Promise<{ checkedLinks?: string[] }> {
  const { context, writer, item, to, note, reason, force } = args
  context.signal?.throwIfAborted()
  assertBotItemOwnerWrite(item, writer.actor, to)
  assertBotItemCloseForceArgs({ to, note, reason, force })
  if (force) {
    return {}
  }
  const { botItems } = context.runtime
  const rawLinks = await botItems.store().links(item.uid)
  if (rawLinks.length === 0) {
    return { checkedLinks: [] }
  }
  context.signal?.throwIfAborted()
  const links = await botItems.join.readCloseGuardLinkViews(rawLinks)
  context.signal?.throwIfAborted()
  const { openWork } = await inspectBotItemCloseGuard(
    links,
    botItems.refreshPrState,
    Date.now,
    context.signal
  )
  context.signal?.throwIfAborted()
  // Open work first: naming the open PR or live worker is the more actionable
  // refusal, and it spares the Git probe a subprocess when the item is
  // blocked either way. The assert throws, so reaching here means nothing is
  // open.
  assertBotItemCloseAllowed(item, to, openWork)
  // Nothing is open, yet the work this item claims may already have landed.
  // Git evidence decides that: a strong match means the item is about to be
  // closed while its commits sit unclaimed - the exact loss Phase 1 and 2 were
  // built to stop. This runs after the `force` early-return above, so
  // `--force --reason '...'` stays the deliberate escape hatch.
  const gitEvidence = await inspectItemGitEvidence({
    item,
    links: rawLinks,
    runtime: context.runtime,
    signal: context.signal
  })
  context.signal?.throwIfAborted()
  if (gitEvidence.checked && gitEvidence.strongHits.length > 0) {
    throw new BotItemError(
      'item_has_open_work',
      formatBotItemGitBlockMessage({ itemNumber: item.number, evidence: gitEvidence, to }),
      { gitEvidence }
    )
  }
  return { checkedLinks: rawLinks.map(linkWords) }
}
