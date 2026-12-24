import type { QuotaFault } from '../types'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** The two largest units that fit, rounded down; under a minute counts as one. */
const spanLong = (ms: number): string => {
  const [big, small] = ms >= DAY ? [DAY, HOUR] : [HOUR, MINUTE]
  const rest = ms < HOUR ? 0 : Math.floor((ms % big) / small)
  return rest === 0 ? span(ms) : `${span(ms)} ${rest}${small === HOUR ? 'h' : 'm'}`
}

/** The largest unit that fits, rounded down; under a minute counts as one. */
const span = (ms: number): string =>
  ms >= DAY
    ? `${Math.floor(ms / DAY)}d`
    : ms >= HOUR
      ? `${Math.floor(ms / HOUR)}h`
      : `${Math.max(1, Math.floor(ms / MINUTE))}m`

/** `five_hour` is 5h, `seven_day_opus` 7d Opus; any other name is shown as it came. */
const windowName = (kind: string): string => {
  const [, length, rest] = /^(five_hour|seven_day)(?:_(.+))?$/.exec(kind) ?? []
  const spaced = (length === undefined ? kind : (rest ?? '')).replaceAll('_', ' ')
  const named = spaced.charAt(0).toUpperCase() + spaced.slice(1)
  return length === undefined ? named : `${length === 'five_hour' ? '5h' : '7d'} ${named}`.trim()
}

/** The same in full, for where there is room. */
const limitName = (kind: string): string => {
  const [, length, rest] = /^(five_hour|seven_day)(?:_(.+))?$/.exec(kind) ?? []
  if (length === undefined) return windowName(kind)
  const name = length === 'five_hour' ? '5-hour limit' : '7-day limit'
  return rest === undefined ? name : `${name} · ${windowName(rest)}`
}

export const words = {
  title: 'Account limits',
  about: 'Show the limits of your Claude accounts (/quota mini for the widget)',
  short: 'Limits',
  accounts: (count: number) => `${count} accounts`,
  window: windowName,
  limit: limitName,
  used: 'used',
  resetIn: (ms: number) => `Resets in ${spanLong(ms)}`,
  resetUnknown: 'Reset time unknown',
  isReset: 'Awaiting new numbers',
  unused: 'Unused since reset',
  left: (percent: number) => `${percent}% left`,
  remaining: 'left',
  unknown: 'Unknown',
  none: '–',
  failed: '!',
  unnamed: 'Unnamed account',
  updated: (ms: number) => (ms < MINUTE ? 'Updated just now' : `Updated ${span(ms)} ago`),
  freest: 'Most room',
  refresh: 'Refresh',
  loading: 'Reading…',
  empty: 'The server has no Claude accounts',
  more: (count: number) => `${count} more`,
  /** `short` is for the button, `hint` says what to do about it. */
  fault: {
    setup: {
      short: 'Set up limits',
      title: 'No server is set',
      hint: "Add your VM2API address and Master Key, then restart Claude. The plugin's README has the commands.",
    },
    key: {
      short: 'Set up limits',
      title: "The Master Key isn't set",
      hint: "Add the server's VM2API_API_KEY, then restart Claude. The plugin's README has the commands.",
    },
    access: {
      short: 'Limits: key refused',
      title: 'The server refused the Master Key',
      hint: "Use the server's VM2API_API_KEY. An sk-vm key can't read limits.",
    },
    network: {
      short: 'Limits: offline',
      title: "Can't reach the server",
      hint: 'Check the address and that the server is running. Trying again every minute.',
    },
    status: {
      short: 'Limits: error',
      title: 'The server answered with an error',
      hint: 'Trying again every minute. If it stays, check the address.',
    },
    format: {
      short: 'Limits: error',
      title: "The server's answer isn't in the expected format",
      hint: 'Check that the address is that of a VM2API server.',
    },
  } satisfies Record<QuotaFault, { short: string; title: string; hint: string }>,
  opened: 'Account limits opened.',
  unseated: 'Account limits will open once a window can show them.',
  alert: (name: string, window: string, percent: number, freest: string | undefined) =>
    `${name} has ${percent}% of its ${window} limit left${freest === undefined ? '' : `; ${freest} has the most room`}`,
}
