import type { EngineInterface } from 'claude-code'

import type { QuotaSnapshot } from '../types'
import { freest, isCurrent, leftOf, levelOf } from './quota.ts'
import type { Level } from './quota.ts'
import { words } from './words.ts'

const KEY = 'alerted-1'
const RANK: Record<Level, number> = { ok: 0, warn: 1, critical: 2 }

/** What was already said of a window, good until that window resets. */
type Said = Record<string, { level: Level; until: number | null }>

export type Alert = { name: string; kind: string; percent: number }

/** What is new since `said`, and `said` with it added. Limits that aren't known say nothing. */
export const due = (snapshot: QuotaSnapshot, said: Said, now: number): { alerts: Alert[]; said: Said } => {
  const alerts: Alert[] = []
  const after: Said = {}
  for (const account of snapshot.accounts) {
    for (const window of account.windows) {
      const key = `${snapshot.source}|${account.id}|${window.kind}`
      const old = said[key]
      const isLive = old !== undefined && (old.until === null ? window.percent === null || levelOf(window.percent) !== 'ok' : now < old.until)
      if (isLive) after[key] = old
      if (!isCurrent(window, now)) continue
      const level = levelOf(window.percent)
      if (RANK[level] <= RANK[isLive ? old.level : 'ok']) continue
      after[key] = { level, until: window.resetsAt }
      alerts.push({ name: account.name, kind: window.kind, percent: window.percent })
    }
  }
  return { alerts, said: after }
}

/** Says each threshold once over all sessions: only the one whose write lands shows it. */
export async function alert($: EngineInterface, snapshot: QuotaSnapshot): Promise<void> {
  const now = await $.clock.now()
  const held = await $.store.get(KEY, { isVersioned: true })
  const { alerts, said } = due(snapshot, (held.value as Said | undefined) ?? {}, now)
  if (alerts.length === 0) return
  const { isSet } = await $.store.set(KEY, said, { ifVersion: held.version })
  if (!isSet) return
  const best = freest(snapshot.accounts, now)
  for (const { name, kind, percent } of alerts) {
    const other = best && best.name !== name ? best.name : undefined
    $.ui.toast(words.alert(name, words.window(kind), leftOf(percent), other), { timeoutMs: 8000 })
  }
}
