import type { QuotaAccount, QuotaWindow } from '../types'

export const WARN = 80
export const CRITICAL = 95

export type Level = 'ok' | 'warn' | 'critical'

export const levelOf = (percent: number): Level =>
  percent >= CRITICAL ? 'critical' : percent >= WARN ? 'warn' : 'ok'

/** What is left of a limit, in whole percents: 0 is only said of one that is used up. */
export const leftOf = (percent: number): number => 100 - Math.floor(percent)

/** A window whose use is known. */
export type KnownWindow = QuotaWindow & { percent: number }

const isPastReset = (window: QuotaWindow, now: number): boolean => window.resetsAt !== null && window.resetsAt <= now

/**
 * What was used before a reset says nothing about now. A 0 does: the server has seen the reset,
 * and keeps the old time until the account is used again.
 */
export const isOver = (window: QuotaWindow, now: number): boolean => window.percent !== 0 && isPastReset(window, now)

/** How long until it resets, or null when that isn't known or has passed. */
export const untilReset = (window: QuotaWindow, now: number): number | null =>
  window.resetsAt === null || isPastReset(window, now) ? null : window.resetsAt - now

export const isCurrent = (window: QuotaWindow, now: number): window is KnownWindow =>
  window.percent !== null && !isOver(window, now)

/** The window that runs out first, or none when nothing known is current. */
export const tightest = (account: QuotaAccount, now: number): KnownWindow | undefined =>
  account.windows
    .filter(window => isCurrent(window, now))
    .reduce<KnownWindow | undefined>((top, window) => (top && top.percent >= window.percent ? top : window), undefined)

/** Closest to its limit first; accounts nothing is known of go last. */
export const ranked = (accounts: readonly QuotaAccount[], now: number): QuotaAccount[] =>
  [...accounts].sort(
    (a, b) =>
      (tightest(b, now)?.percent ?? -1) - (tightest(a, now)?.percent ?? -1) ||
      a.name.localeCompare(b.name),
  )

// How much a plan's limits hold, Pro being 1. A plan that isn't known counts as Pro.
const SIZE: Record<string, number> = { Pro: 1, Max: 5, Ultra: 20 }

/** What an account can still be used for, in Pro limits: its tightest limit decides, at the size of its plan. */
export const roomOf = (account: QuotaAccount, now: number): number | undefined => {
  const top = tightest(account, now)
  return top && ((100 - top.percent) / 100) * (SIZE[account.plan ?? ''] ?? 1)
}

/** The account with the most room, or none when nothing is known of any. */
export const roomiest = (accounts: readonly QuotaAccount[], now: number): QuotaAccount | undefined =>
  accounts
    .filter(account => roomOf(account, now) !== undefined)
    .sort((a, b) => (roomOf(b, now) ?? 0) - (roomOf(a, now) ?? 0) || a.name.localeCompare(b.name))[0]

/** The same, when there is a choice and not every account is nearly used up. */
export const freest = (accounts: readonly QuotaAccount[], now: number): QuotaAccount | undefined => {
  const known = accounts.flatMap(account => tightest(account, now) ?? [])
  return known.length > 1 && known.some(window => window.percent < WARN) ? roomiest(accounts, now) : undefined
}
