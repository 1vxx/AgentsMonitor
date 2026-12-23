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

/** A window past its reset says nothing about now: it is not "0% used" until read again. */
export const isOver = (window: QuotaWindow, now: number): boolean =>
  window.resetsAt !== null && window.resetsAt <= now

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

/** The account with the most room, when there is a choice and it has room worth naming. */
export const freest = (accounts: readonly QuotaAccount[], now: number): QuotaAccount | undefined => {
  const known = accounts.flatMap(account => {
    const top = tightest(account, now)
    return top ? [{ account, percent: top.percent }] : []
  })
  if (known.length < 2) return undefined
  const best = known.reduce((low, one) => (one.percent < low.percent ? one : low))
  return best.percent < WARN ? best.account : undefined
}
