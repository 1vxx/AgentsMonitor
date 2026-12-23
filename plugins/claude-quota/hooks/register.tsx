import { atom, read } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { QuotaView } from '../types'
import { alert } from './alerts.ts'
import { refresh } from './refresh.ts'
import { rootOf } from './source.ts'
import type { Source } from './source.ts'
import { chip } from './views/Chip.tsx'
import { panel } from './views/Panel.tsx'
import { widget } from './views/Widget.tsx'
import { words } from './words.ts'

const PANE = 'quota'
// Often enough for the countdowns; refresh() decides when the server is asked
const TICK_MS = 30_000

const VIEW = { plugin: 'agentsmon-quota', key: 'view' } as const
const empty: QuotaView = { snapshot: null, now: 0 }
const view = atom(VIEW, empty, { shape: 'view-3' })

let isTicking = false

// Claude Desktop marks the sessions it runs through an API with this. In any other the plugin stays out of sight and asks nothing
const isApi = async ($: EngineInterface) => (await $.env.get('CLAUDE_CODE_ENTRYPOINT')) === 'claude-desktop-3p'

const sync = async ($: EngineInterface, source: Source, isForced: boolean) => {
  const snapshot = await refresh($, source, isForced)
  await $.state.set(VIEW, { shape: 'view-3', value: { snapshot, now: await $.clock.now() } })
  await alert($, snapshot)
}

// Sessions nothing draws (a -p run, a spare one the app keeps warm) never ask the server
const begin = ($: EngineInterface, source: Source) => {
  if (isTicking) return
  isTicking = true
  $.clock.after(0, () => sync($, source, false))
  $.clock.every(TICK_MS, async () => {
    if ((await $.session.surfaces()).length > 0) await sync($, source, false)
  })
}

// An open pane keeps the size it has, and may be out of sight, so asking for it starts a fresh one
const show = async ($: EngineInterface, isMini: boolean) => {
  if ((await $.ui.panes()).some(pane => pane.id === PANE)) await $.ui.close({ id: PANE })
  return $.ui.open({ id: PANE, title: words.title, columns: 48, ...(isMini && { placement: 'widget' as const }) })
}

export const register: Register = (on, options) => {
  const source: Source = {
    url: typeof options.url === 'string' ? rootOf(options.url) : '',
    key: typeof options.key === 'string' ? options.key.trim() : '',
  }

  on('session.start', async ($, e, next) => {
    if (!(await isApi($))) return next(e)
    await $.command.register({ name: 'quota', description: words.about })
    if (e.surface !== null) begin($, source)
    return next(e)
  })

  on('session.attach', async ($, e, next) => {
    if (await isApi($)) begin($, source)
    return next(e)
  })

  on('command.run', { command: 'quota' }, async ($, e, next) => {
    if (!(await isApi($))) return next(e)
    begin($, source)
    const { isPlaced } = await show($, e.args.trim() === 'mini')
    return { text: isPlaced ? words.opened : words.unseated, isTextDisplayOnly: true }
  })

  // The one place in the desktop app's own controls that takes a plugin's button
  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || !(await isApi($))) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    return (
      <Box gap="xs">
        {await next(e)}
        {chip({ Box, Text, Button, isTerminal: false }, await read($, view), () => show($, false))}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    // Only the desktop app is known to draw a picture in the text's own color
    const Svg = e.surface === 'desktop' ? $.ui.resolve(e).Svg : undefined
    const kit = { Box, Text, Button, Svg, isTerminal: e.surface === 'terminal' }
    const current = await read($, view)
    if (e.props.placement === 'widget') return widget(kit, current)
    return panel(kit, {
      view: current,
      isFull: e.props.placement === 'full',
      columns: e.props.bodyColumns,
      onRefresh: () => sync($, source, true),
    })
  })
}
