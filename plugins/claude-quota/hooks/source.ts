import type { EngineInterface } from 'claude-code'

import type { QuotaAccount, QuotaFault, QuotaWindow } from '../types'
import { words } from './words.ts'

// The one file that knows VM2API's panel interface (written against v2.0.253)

const TIMEOUT_MS = 10_000

export type Source = { url: string; key: string }

type Fields = Record<string, unknown>
type Answer = { body: unknown } | { fault: QuotaFault }

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)

/** The server's root, from whatever page or path of it was pasted. */
export const rootOf = (address: string): string =>
  address
    .trim()
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
    .replace(/\/(?:v1|api\/panel(?:\/.*)?)$/, '')

/** Seconds or milliseconds since the epoch, as a number or in a string, or an ISO date. */
const time = (value: unknown): number | null => {
  if (typeof value !== 'number' && text(value) === null) return null
  const number = Number(value)
  const ms = Number.isFinite(number) ? (number < 1e10 ? number * 1000 : number) : Date.parse(String(value))
  return ms > 0 ? ms : null
}

/** A share of the limit, 1 being all of it. Rounded, since 0.29 * 100 falls just short of 29. */
const percentOf = (share: unknown): number | null =>
  typeof share === 'number' && Number.isFinite(share) && share >= 0 ? Math.min(100, Math.round(share * 10_000) / 100) : null

const windowOf = (kind: string, share: unknown, reset: unknown): QuotaWindow => ({
  kind,
  percent: percentOf(share),
  resetsAt: time(reset),
})

const PLANS: [RegExp, string][] = [
  [/20x|ultra/, 'Ultra'],
  [/(?:^|_)(?:5x|max)(?:_|$)/, 'Max'],
  [/(?:^|_)pro(?:_|$)/, 'Pro'],
  [/(?:^|_)team(?:_|$)/, 'Team'],
  [/(?:^|_)enterprise(?:_|$)/, 'Enterprise'],
]

/** The plan by the first of these names that tells. Only the rate limit's, given first, tells Ultra (Max 20x) from Max. */
const planOf = (...names: unknown[]): string | null => {
  for (const name of names) {
    const plain = text(name)?.toLowerCase().replace(/[- ]/g, '_') ?? ''
    const plan = PLANS.find(([pattern]) => pattern.test(plain))?.[1]
    if (plan !== undefined) return plan
  }
  return null
}

const listIn = (body: unknown, name: string): Fields[] | null => {
  const list = isFields(body) && body.ok === true && isFields(body.data) ? body.data[name] : undefined
  return Array.isArray(list) ? list.filter(isFields) : null
}

const isClaude = (slot: Fields): boolean => (text(slot.platform) ?? text(slot.family)?.replace('claude', 'anthropic')) === 'anthropic'

/**
 * The Claude accounts among the answers of `/usage` and `/vms`, or null when either has another shape.
 * An account whose slot isn't listed is kept, as nothing says it is another platform's.
 */
export const parse = (usage: unknown, slots: unknown): QuotaAccount[] | null => {
  const rows = listIn(usage, 'accounts')
  const listed = listIn(slots, 'items')
  if (rows === null || listed === null) return null

  const accounts = rows.flatMap(row => {
    const slotId = text(row.vm_id)
    const accountId = text(row.account_id)
    const slot = slotId === null ? undefined : listed.find(one => one.id === slotId)
    if (slot !== undefined && !isClaude(slot)) return []
    const name = text(row.email) ?? slotId ?? accountId ?? words.unnamed
    return [
      {
        id: [accountId, slotId].filter(part => part !== null).join('/') || name,
        name,
        slotId,
        plan: planOf(slot?.rate_limit_tier, slot?.subscription_type, slot?.account_tier ?? row.account_tier),
        windows: [
          windowOf('five_hour', row.utilization_5h, row.reset_5h),
          windowOf('seven_day', row.utilization_7d, row.reset_7d),
        ],
      },
    ]
  })
  // One address can be signed in to several slots
  return accounts.map(({ slotId, ...account }) => {
    const isShared = accounts.filter(other => other.name === account.name).length > 1
    return isShared && slotId !== null && slotId !== account.name
      ? { ...account, name: `${account.name} (${slotId})` }
      : account
  })
}

async function ask($: EngineInterface, { url, key }: Source, path: string): Promise<Answer> {
  try {
    const answer = await $.http.fetch(`${url}/api/panel/${path}`, {
      headers: { accept: 'application/json', authorization: `Bearer ${key}` },
      timeoutMs: TIMEOUT_MS,
      // A redirect could take the key to another server
      redirect: 'manual',
    })
    if (answer.status === 401 || answer.status === 403) return { fault: 'access' }
    if (!answer.ok) return { fault: 'status' }
    try {
      return { body: JSON.parse(answer.text) }
    } catch {
      return { fault: 'format' }
    }
  } catch {
    return { fault: 'network' }
  }
}

/** `isFresh` asks the server to skip its own short-lived copy. */
export async function load(
  $: EngineInterface,
  source: Source,
  isFresh: boolean,
): Promise<{ accounts: QuotaAccount[] } | { fault: QuotaFault }> {
  if (source.url === '') return { fault: 'setup' }
  if (source.key === '') return { fault: 'key' }
  const [usage, slots] = await Promise.all([ask($, source, isFresh ? 'usage?refresh=1' : 'usage'), ask($, source, 'vms')])
  if ('fault' in usage) return usage
  if ('fault' in slots) return slots
  const accounts = parse(usage.body, slots.body)
  return accounts === null ? { fault: 'format' } : { accounts }
}
