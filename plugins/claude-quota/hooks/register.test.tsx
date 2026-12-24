import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

const NOW = Date.UTC(2026, 0, 10, 12)
const URL = 'http://127.0.0.1:9'
const KEY = 'test-key'
const CONNECTED = { options: { url: `${URL}/v1/`, key: KEY } }

const pane = (placement: 'dock' | 'widget' | 'full') =>
  ({
    plugin: 'agentsmon-quota',
    component: 'Pane',
    requestId: 'quota',
    props: { title: 'Quota', isFocused: false, bodyColumns: 48, placement, scroll: { offset: 0, bodyRows: 40 }, view: {} },
  }) as const

const row = (id: string, five: number) => ({
  account_id: id,
  vm_id: `vm-${id}`,
  email: `${id}@example.com`,
  utilization_5h: five / 100,
  utilization_7d: null,
  reset_5h: '2026-01-10T14:00:00Z',
  reset_7d: null,
})

const answer = (five: number) =>
  JSON.stringify({ ok: true, data: { accounts: [row('alpha', five), row('beta', 10)] } })

const SLOTS = JSON.stringify({
  ok: true,
  data: { items: ['alpha', 'beta'].map(id => ({ id: `vm-${id}`, platform: 'anthropic', account_tier: 'max' })) },
})

const engine = (on: On, store: Record<string, unknown> = {}, isPlaced = true, entrypoint = 'claude-desktop-3p') => {
  const open = new Set<string>()
  const seen = { fetches: 0, commands: 0, asked: [] as { url: string; init?: unknown }[], toasts: [] as string[], opened: [] as unknown[], reply: { status: 200, text: answer(20) } }
  const clock = mock.clock(on, { now: NOW })
  mock.store(on, store)
  mock.env(on, { CLAUDE_CODE_ENTRYPOINT: entrypoint })
  on('command.register', () => {
    seen.commands += 1
    return { value: { command: 'quota' } }
  })
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('ui.open', (_$, e) => {
    seen.opened.push(e)
    open.add(e.id)
    return { value: isPlaced ? { isPlaced } : { isPlaced, reason: 'no-surface' } }
  })
  on('ui.panes', () => ({
    value: [...open].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true })),
  }))
  on('ui.close', (_$, e) => {
    open.delete(e.id)
    return { value: undefined }
  })
  on('session.attach', (_$, e) => ({ clientId: e.clientId }))
  on('ui.toast', (_$, e) => {
    seen.toasts.push(e.text)
    return { value: undefined }
  })
  on('http.fetch', (_$, e) => {
    seen.asked.push({ url: e.url, init: e.init })
    if (e.url.endsWith('/vms')) return { value: { status: 200, ok: true, headers: {}, text: SLOTS } }
    seen.fetches += 1
    const { status, text } = seen.reply
    return { value: { status, ok: status === 200, headers: {}, text } }
  })
  return { seen, clock }
}

const footer = { plugin: 'agentsmon-quota', component: 'SessionMode', props: { modes: [] } } as const

const RUN = { command: 'quota', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 120 } } as const

const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const

// What sets the two limits on the button apart
const GAP = '\u00a0\u00a0'

test('without a server it says so, with no numbers, and asks nobody', async ($, on) => {
  const { seen, clock } = engine(on)
  await $.session.start(START)
  await clock.settle()
  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    for (const placement of ['dock', 'widget', 'full'] as const) {
      const ui = await $.ui.mount({ ...pane(placement), surface })
      expect(await ui.find({ type: 'Text', text: /^No server is set$/ })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /%/ })).toBeUndefined()
      await ui.unmount()
    }
  }
  const ui = await $.ui.mount({ ...footer, surface: 'desktop' })
  expect((await ui.find({ key: 'open' }))?.text).toBe(`Set up limits`)
  await ui.unmount()
  expect(seen.asked).toEqual([])
  expect(seen.toasts).toEqual([])
})

test('a sample account an earlier version stored is never shown', async ($, on) => {
  const window = { kind: 'five_hour', percent: 42, resetsAt: NOW + 3_600_000 }
  const sample = { source: '', readAt: NOW, triedAt: NOW, fault: null, accounts: [{ id: 'p', name: 'Personal', plan: 'Max', windows: [window] }] }
  const { clock } = engine(on, { 'snapshot-2': sample })
  await $.session.start(START)
  await clock.settle()
  const ui = await $.ui.mount({ ...pane('dock'), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Personal/ })).toBeUndefined()
  await ui.unmount()
})

test('asks the server once a minute, and at once when Refresh is pressed', CONNECTED, async ($, on) => {
  const { seen, clock } = engine(on)
  await $.session.start(START)
  await clock.settle()
  expect(seen.fetches).toBe(1)
  await clock.advance(30_000)
  expect(seen.fetches).toBe(1)
  await clock.advance(30_000)
  expect(seen.fetches).toBe(2)

  const ui = await $.ui.mount({ ...pane('dock'), surface: 'desktop' })
  await ui.press({ key: 'refresh' })
  expect(seen.fetches).toBe(3)
  await ui.unmount()
})

test('reads what another session just stored instead of asking again', CONNECTED, async ($, on) => {
  const other = {
    source: URL,
    readAt: NOW - 5_000,
    triedAt: NOW - 5_000,
    fault: null,
    accounts: [{ id: 'z', name: 'Zeta', plan: null, windows: [] }],
  }
  const { seen, clock } = engine(on, { 'snapshot-3': other })
  await $.session.start(START)
  await clock.settle()
  expect(seen.fetches).toBe(0)
  const ui = await $.ui.mount({ ...pane('dock'), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Zeta/ })).toBeDefined()
  await ui.unmount()
})

test('a failed read keeps the numbers and says what went wrong', CONNECTED, async ($, on) => {
  const { seen, clock } = engine(on)
  await $.session.start(START)
  await clock.settle()
  seen.reply = { status: 500, text: '' }
  await clock.advance(60_000)
  const ui = await $.ui.mount({ ...pane('dock'), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /answered with an error/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^20%$/ })).toBeDefined()
  await ui.unmount()
})

test('warns once when a limit is nearly used up, naming the freest account', CONNECTED, async ($, on) => {
  const { seen, clock } = engine(on)
  await $.session.start(START)
  await clock.settle()
  expect(seen.toasts).toEqual([])
  seen.reply = { status: 200, text: answer(96) }
  await clock.advance(60_000)
  await clock.advance(60_000)
  expect(seen.toasts).toEqual(['alpha@example.com has 4% of its 5h limit left; beta@example.com has the most room'])
})

for (const entrypoint of ['claude-desktop', 'cli']) {
  test(`stays out of a session that isn't Desktop through an API: ${entrypoint}`, CONNECTED, async ($, on) => {
    const { seen, clock } = engine(on, {}, true, entrypoint)
    await $.session.start(START)
    await clock.advance(120_000)
    const ui = await $.ui.mount({ ...footer, surface: 'desktop' })
    expect(await ui.find({ key: 'open' })).toBeUndefined()
    await ui.unmount()
    expect(seen).toMatchObject({ commands: 0, asked: [], toasts: [], opened: [] })
  })
}

test('a session nothing draws never asks the server', CONNECTED, async ($, on) => {
  const { seen, clock } = engine(on)
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  await clock.advance(120_000)
  expect(seen.fetches).toBe(0)
})

test('/quota opens the pane, /quota mini the widget', async ($, on) => {
  const { seen, clock } = engine(on)
  await $.session.start(START)
  await clock.settle()
  await $.command.run({ ...RUN, args: '' })
  await $.command.run({ ...RUN, args: 'mini' })
  expect(seen.opened).toMatchObject([{ id: 'quota' }, { id: 'quota', placement: 'widget' }])
})

test('the button under the message box has what is left of both limits and opens the pane', CONNECTED, async ($, on) => {
  const { seen, clock } = engine(on)
  seen.reply = {
    status: 200,
    text: JSON.stringify({ ok: true, data: { accounts: [{ ...row('alpha', 20), utilization_7d: 0.83, reset_7d: '2026-01-12T00:00:00Z' }] } }),
  }
  await $.session.start(START)
  await clock.settle()
  expect(seen.opened).toEqual([])
  const ui = await $.ui.mount({ ...footer, surface: 'desktop' })
  expect((await ui.find({ key: 'open' }))?.text).toBe(`5h 80%${GAP}7d 17%`)
  // Each value has ink of its own, as the model name beside them does
  expect((await ui.find({ type: 'Text', text: /^80%$/ }))?.props).toMatchObject({ color: 'text' })
  expect((await ui.find({ type: 'Text', text: /^17%$/ }))?.props).toMatchObject({ color: 'warning' })
  await ui.press({ key: 'open' })
  expect(seen.opened).toMatchObject([{ id: 'quota' }])
  await ui.unmount()
})

test('a limit unused since its reset is all there, though its reset time has passed', CONNECTED, async ($, on) => {
  const { seen, clock } = engine(on)
  const late = { reset_5h: '2026-01-10T07:00:00Z', utilization_7d: 0.07, reset_7d: '2026-01-12T00:00:00Z' }
  const reply = (five: number) => ({ status: 200, text: JSON.stringify({ ok: true, data: { accounts: [{ ...row('alpha', five), ...late }] } }) })
  seen.reply = reply(0)
  await $.session.start(START)
  await clock.settle()
  const button = await $.ui.mount({ ...footer, surface: 'desktop' })
  expect((await button.find({ key: 'open' }))?.text).toBe(`5h 100%${GAP}7d 93%`)
  await button.unmount()
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({ ...pane('dock'), surface })
    for (const text of [/^100% left$/, /^Unused since reset$/]) expect(await ui.find({ type: 'Text', text })).toBeDefined()
    await ui.unmount()
  }
  // What was used before the reset still says nothing
  seen.reply = reply(42)
  await clock.advance(60_000)
  const after = await $.ui.mount({ ...footer, surface: 'desktop' })
  expect((await after.find({ key: 'open' }))?.text).toBe(`5h –${GAP}7d 93%`)
  await after.unmount()
})

test('the button says when reading fails, before and after the first numbers', CONNECTED, async ($, on) => {
  const { seen, clock } = engine(on)
  seen.reply = { status: 500, text: '' }
  await $.session.start(START)
  await clock.settle()
  const text = async () => {
    const ui = await $.ui.mount({ ...footer, surface: 'desktop' })
    const found = (await ui.find({ key: 'open' }))?.text
    await ui.unmount()
    return found
  }
  expect(await text()).toBe(`Limits: error`)
  seen.reply = { status: 200, text: answer(20) }
  await clock.advance(60_000)
  expect(await text()).toBe(`beta 5h 90%${GAP}7d –`)
  seen.reply = { status: 500, text: '' }
  await clock.advance(60_000)
  expect(await text()).toBe(`! beta 5h 90%${GAP}7d –`)
})

test('with several accounts the button names the one with the most room', CONNECTED, async ($, on) => {
  const { clock } = engine(on)
  await $.session.start(START)
  await clock.settle()
  const ui = await $.ui.mount({ ...footer, surface: 'desktop' })
  expect((await ui.find({ key: 'open' }))?.text).toBe(`beta 5h 90%${GAP}7d –`)
  await ui.unmount()
})

test('one account heads the pane by name, several are counted', CONNECTED, async ($, on) => {
  const { seen, clock } = engine(on)
  await $.session.start(START)
  await clock.settle()
  const ui = await $.ui.mount({ ...pane('dock'), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^2 accounts$/ })).toBeDefined()
  seen.reply = { status: 200, text: JSON.stringify({ ok: true, data: { accounts: [row('alpha', 20)] } }) }
  await ui.press({ key: 'refresh' })
  expect(await ui.find({ type: 'Text', text: /accounts$/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^alpha@example.com$/ })).toBeDefined()
  for (const text of [/^Max$/, /^Updated just now$/, /^5-hour limit$/, /^80% left$/, /^Resets in 2h$/, /^Unknown$/]) {
    expect(await ui.find({ type: 'Text', text })).toBeDefined()
  }
  const drawn = await ui.find({ type: 'Svg' })
  expect(drawn?.props).toMatchObject({ alt: '5-hour limit: 20% used' })
  await ui.unmount()
  // Without pictures the same numbers are in the text
  const plain = await $.ui.mount({ ...pane('dock'), surface: 'terminal' })
  for (const text of [/^20%$/, /^80% left$/]) expect(await plain.find({ type: 'Text', text })).toBeDefined()
  await plain.unmount()
})

test('/quota says so where no pane can be shown', async ($, on) => {
  engine(on, {}, false)
  expect((await $.command.run({ ...RUN, args: '' })).text).toBe('Account limits will open once a window can show them.')
})

test('sends the key to the server alone, following no redirect', CONNECTED, async ($, on) => {
  const { seen, clock } = engine(on)
  await $.session.start(START)
  await clock.settle()
  expect(seen.asked.map(one => one.url).sort()).toEqual([`${URL}/api/panel/usage`, `${URL}/api/panel/vms`])
  for (const { init } of seen.asked) {
    expect(init).toMatchObject({ redirect: 'manual', headers: { authorization: `Bearer ${KEY}` } })
  }
})

test('without the key it asks nothing and says what is missing', { options: { url: URL } }, async ($, on) => {
  const { seen, clock } = engine(on)
  await $.session.start(START)
  await clock.settle()
  expect(seen.asked).toEqual([])
  const ui = await $.ui.mount({ ...pane('dock'), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /Master Key isn't set/ })).toBeDefined()
  await ui.unmount()
})

test('a refused key is told apart from a server error, and is never stored', CONNECTED, async ($, on) => {
  // Ahead of the store engine() mocks, which answers without passing on
  const stored: unknown[] = []
  on('store.set', { key: 'snapshot-3' }, (_$, e, next) => {
    stored.push(e)
    return next(e)
  })
  const { seen, clock } = engine(on)
  seen.reply = { status: 401, text: '' }
  await $.session.start(START)
  await clock.settle()
  const ui = await $.ui.mount({ ...pane('dock'), surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /refused the Master Key/ })).toBeDefined()
  expect(stored.length > 0).toBe(true)
  expect(JSON.stringify(stored)).not.toContain(KEY)
  await ui.unmount()
})
