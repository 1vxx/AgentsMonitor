import { expect, test } from 'claude-code/testing'

import type { QuotaAccount, QuotaSnapshot } from '../types'
import { due } from './alerts.ts'
import { freest, leftOf, levelOf, ranked, roomiest, tightest } from './quota.ts'
import { parse, rootOf } from './source.ts'
import { dial, litOf } from './views/dial.ts'
import { words } from './words.ts'

const NOW = Date.UTC(2026, 0, 10, 12)
const HOUR = 3_600_000

const account = (id: string, five: number | null, seven: number | null, more: Partial<QuotaAccount> = {}): QuotaAccount => ({
  id,
  name: id,
  plan: null,
  windows: [
    { kind: 'five_hour', percent: five, resetsAt: NOW + HOUR },
    { kind: 'seven_day', percent: seven, resetsAt: NOW + 48 * HOUR },
  ],
  ...more,
})

const snapshot = (...accounts: QuotaAccount[]): QuotaSnapshot => ({
  source: 'http://x',
  accounts,
  readAt: NOW,
  triedAt: NOW,
  fault: null,
})

test('levels start at 80 and 95', () => {
  expect([79.9, 80, 94.9, 95].map(levelOf)).toEqual(['ok', 'warn', 'warn', 'critical'])
})

test('what is left is 0 only once a limit is used up', () => {
  expect([0, 43.6, 99.5, 100].map(leftOf)).toEqual([100, 57, 1, 0])
})

test('the account closest to a limit comes first, unknown ones last', () => {
  const list = [account('low', 5, 10), account('unknown', null, null), account('high', 20, 90)]
  expect(ranked(list, NOW).map(one => one.id)).toEqual(['high', 'low', 'unknown'])
  expect(freest(list, NOW)?.id).toBe('low')
})

test('a window past its reset no longer counts', () => {
  const one = account('a', 97, 30)
  expect(tightest(one, NOW)?.kind).toBe('five_hour')
  expect(tightest(one, NOW + 2 * HOUR)?.kind).toBe('seven_day')
})

test('no account is called free when all are nearly used up, or when there is one', () => {
  expect(freest([account('a', 85, 10), account('b', 90, 10)], NOW)).toBeUndefined()
  expect(freest([account('a', 5, 10)], NOW)).toBeUndefined()
})

test('room counts the plan: a little of a large one is more than all of a small one', () => {
  const pro = account('pro', 0, 10, { plan: 'Pro' })
  const max = account('max', 70, 10, { plan: 'Max' })
  const ultra = account('ultra', 85, 10, { plan: 'Ultra' })
  const order = (...list: QuotaAccount[]) => roomiest(list, NOW)?.id
  expect(order(pro, max)).toBe('max')
  expect(order(pro, max, ultra)).toBe('ultra')
  // The limit that runs out first decides, however much the other has
  expect(order(pro, account('spent', 0, 100, { plan: 'Ultra' }))).toBe('pro')
  // Same plan: the numbers alone. No plan: as Pro
  expect(order(account('a', 50, 0), account('b', 40, 0))).toBe('b')
  expect(order(account('unknown', null, null, { plan: 'Ultra' }), pro)).toBe('pro')
  expect(order(account('unknown', null, null))).toBeUndefined()
  expect(freest([pro, ultra], NOW)?.id).toBe('ultra')
})

test('the plan comes from the rate limit first, which alone tells Ultra from Max', () => {
  const plan = (slot: object) => parse(reply([FIRST]), slots({ id: 'vm-01', platform: 'anthropic', ...slot }))?.[0]?.plan
  expect(plan({ rate_limit_tier: 'default_claude_max_20x', subscription_type: 'max', account_tier: 'max' })).toBe('Ultra')
  expect(plan({ rate_limit_tier: 'default_claude_max_5x', account_tier: 'max' })).toBe('Max')
  expect(plan({ rate_limit_tier: null, subscription_type: 'max', account_tier: 'pro' })).toBe('Max')
  expect(plan({ rate_limit_tier: 'default_claude_ai', account_tier: 'pro' })).toBe('Pro')
  expect(plan({ account_tier: 'ultra' })).toBe('Ultra')
  expect(plan({ account_tier: 'none' })).toBeNull()
})

const RESET = Date.UTC(2030, 0, 7)
const reply = (accounts: unknown[]) => ({ ok: true, data: { accounts } })
const slots = (...items: unknown[]) => ({ ok: true, data: { items } })
const CLAUDE = slots({ id: 'vm-01', platform: 'anthropic', account_tier: 'max' }, { id: 'vm-02', family: 'claude' })

const FIRST = {
  account_id: 'acct-a',
  vm_id: 'vm-01',
  email: 'alice@example.com',
  utilization_5h: 0.2,
  utilization_7d: 0.63,
  reset_5h: '2030-01-01T00:00:00Z',
  reset_7d: RESET / 1000,
}
const SECOND = {
  account_id: 'acct-b',
  vm_id: 'vm-02',
  email: null,
  utilization_5h: null,
  utilization_7d: 1,
  reset_5h: null,
  reset_7d: RESET,
}

test("reads the server's accounts, a missing number staying unknown", () => {
  expect(parse(reply([FIRST, SECOND]), CLAUDE)).toEqual([
    {
      id: 'acct-a/vm-01',
      name: 'alice@example.com',
      plan: 'Max',
      windows: [
        { kind: 'five_hour', percent: 20, resetsAt: Date.UTC(2030, 0, 1) },
        { kind: 'seven_day', percent: 63, resetsAt: RESET },
      ],
    },
    {
      id: 'acct-b/vm-02',
      name: 'vm-02',
      plan: null,
      windows: [
        { kind: 'five_hour', percent: null, resetsAt: null },
        { kind: 'seven_day', percent: 100, resetsAt: RESET },
      ],
    },
  ])
})

test('zero is a reading, and shares become whole percents', () => {
  const [read] = parse(reply([{ ...FIRST, utilization_5h: 0, utilization_7d: 0.29, reset_5h: String(RESET) }]), CLAUDE) ?? []
  expect(read?.windows.map(window => window.percent)).toEqual([0, 29])
  expect(read?.windows[0]?.resetsAt).toBe(RESET)
})

test('other platforms are left out, a slot nobody lists is kept', () => {
  const listed = slots({ id: 'vm-01', platform: 'openai', family: 'claude' }, { id: 'vm-02', platform: 'anthropic' })
  const names = parse(reply([FIRST, SECOND, { vm_id: 'vm-09' }]), listed)?.map(one => one.name)
  expect(names).toEqual(['vm-02', 'vm-09'])
})

test('one address in two slots is told apart by slot', () => {
  const names = parse(reply([FIRST, { ...FIRST, vm_id: 'vm-02' }]), CLAUDE)?.map(one => one.name)
  expect(names).toEqual(['alice@example.com (vm-01)', 'alice@example.com (vm-02)'])
})

test('an answer in another shape is a fault, an empty list is not', () => {
  expect(parse([], CLAUDE)).toBeNull()
  expect(parse({ ok: false, error: 'no' }, CLAUDE)).toBeNull()
  expect(parse(reply([FIRST]), { ok: true, data: {} })).toBeNull()
  expect(parse(reply([]), slots())).toEqual([])
})

test("finds the server's root in any address of it", () => {
  const typed = ['https://x.dev', ' https://x.dev/ ', 'https://x.dev/v1/', 'https://x.dev/#/usage', 'https://x.dev/api/panel/usage?refresh=1']
  expect(typed.map(rootOf)).toEqual(typed.map(() => 'https://x.dev'))
  expect(rootOf('https://x.dev/proxy/v1')).toBe('https://x.dev/proxy')
  expect(rootOf('')).toBe('')
})

test('each threshold is said once per window, and again after a reset', () => {
  const first = due(snapshot(account('a', 82, 10)), {}, NOW)
  expect(first.alerts).toEqual([{ name: 'a', kind: 'five_hour', percent: 82 }])
  expect(due(snapshot(account('a', 88, 10)), first.said, NOW).alerts).toEqual([])
  // A dip and a return within the window says nothing new
  const dipped = due(snapshot(account('a', 70, 10)), first.said, NOW)
  expect(due(snapshot(account('a', 82, 10)), dipped.said, NOW).alerts).toEqual([])
  expect(due(snapshot(account('a', 96, 10)), first.said, NOW).alerts.length).toBe(1)

  const later = NOW + 2 * HOUR
  const next = account('a', 81, 10)
  next.windows[0]!.resetsAt = later + HOUR
  expect(due(snapshot(next), first.said, later).alerts.length).toBe(1)
  expect(due(snapshot(account('a', null, null)), {}, NOW).alerts).toEqual([])
})

test('spans read in the largest units', () => {
  expect(words.resetIn(38 * 60_000)).toBe('Resets in 38m')
  expect(words.resetIn(5 * HOUR)).toBe('Resets in 5h')
  expect(words.resetIn(50 * HOUR)).toBe('Resets in 2d 2h')
  expect(words.updated(20_000)).toBe('Updated just now')
  expect(words.resetIn(2 * HOUR + 5 * 60_000)).toBe('Resets in 2h 5m')
  expect(['five_hour', 'seven_day_opus', 'extra_usage'].map(words.limit)).toEqual(['5-hour limit', '7-day limit · Opus', 'Extra usage'])
  expect(['five_hour', 'seven_day_opus', 'extra_usage'].map(words.window)).toEqual(['5h', '7d Opus', 'Extra usage'])
})

test('a dial never looks empty once used, nor full while something is left', () => {
  expect([0, 0.4, 5, 50, 99.6, 100].map(percent => litOf(percent, 50))).toEqual([0, 1, 3, 25, 49, 50])
  expect(dial(undefined)).not.toMatch(/stroke="currentColor"\/>/)
  expect(dial(50)).toMatch(/stroke="currentColor"\/>/)
  expect(dial(85)).toMatch(/#c98a1b/)
  expect(dial(97)).toMatch(/#d9534a/)
})
