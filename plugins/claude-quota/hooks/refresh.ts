import type { EngineInterface } from 'claude-code'

import type { QuotaSnapshot } from '../types'
import { load } from './source.ts'
import type { Source } from './source.ts'

export const REFRESH_MS = 60_000

// Change the number when QuotaSnapshot changes shape: an older one is then left unread
const KEY = 'snapshot-3'

/**
 * The accounts as every open session shares them. Each session runs its own copy
 * of the plugin, so the one whose claim lands asks the server and the rest read
 * what it stored.
 *
 * A declaration, not a const: the engine follows `$` across files only into those.
 */
export async function refresh($: EngineInterface, source: Source, isForced: boolean): Promise<QuotaSnapshot> {
  const { url } = source
  const now = await $.clock.now()
  const held = await $.store.get(KEY, { isVersioned: true })
  const stored = held.value as QuotaSnapshot | undefined
  const before: QuotaSnapshot =
    stored?.source === url ? stored : { source: url, accounts: [], readAt: null, triedAt: 0, fault: null }

  if (!isForced && Math.abs(now - before.triedAt) < REFRESH_MS) return before
  const claim = await $.store.set(KEY, { ...before, triedAt: now }, { ifVersion: held.version })
  if (!claim.isSet) return before

  const loaded = await load($, source, isForced)
  const after: QuotaSnapshot =
    'accounts' in loaded
      ? { source: url, accounts: loaded.accounts, readAt: now, triedAt: now, fault: null }
      : { ...before, triedAt: now, fault: loaded.fault }
  await $.store.set(KEY, after, { ifVersion: claim.version })
  return after
}
