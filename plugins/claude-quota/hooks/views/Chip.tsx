import type { RenderElement } from 'claude-code'

import type { QuotaView } from '../../types'
import { isCurrent, leftOf, roomiest } from '../quota.ts'
import { words } from '../words.ts'
import { inkOf } from './parts.tsx'
import type { Kit } from './parts.tsx'

// The app gives this spot 24 characters, and the limits need most of them
const NAME_MOST = 7

// Between the two limits, wider than the space inside each
const GAP = '\u00a0\u00a0'

/**
 * The button under the message box: what is left of both limits, for the account with the most room. It opens the pane.
 * Inked like the model name beside it, the values bright and the rest dim; the app sets the button's own look.
 */
export const chip = ({ Text, Button }: Kit, { snapshot, now }: QuotaView, onOpen: () => Promise<unknown>): RenderElement => {
  const accounts = snapshot?.accounts ?? []
  const first = roomiest(accounts, now) ?? accounts[0]
  const fault = snapshot?.fault ?? null
  if (first === undefined) {
    const label = fault === null ? words.short : words.fault[fault].short
    return (
      <Button key="open" label={label} onPress={onOpen}>
        <Text color={fault === null ? 'inactive' : 'warning'}>{label}</Text>
      </Button>
    )
  }
  const [short = first.name] = first.name.split('@')
  const name = short.length > NAME_MOST ? `${short.slice(0, NAME_MOST - 1).trimEnd()}…` : short
  const limits = first.windows.map(window => ({
    name: words.window(window.kind),
    value: isCurrent(window, now) ? `${leftOf(window.percent)}%` : words.none,
    color: isCurrent(window, now) ? inkOf(window.percent) : ('inactive' as const),
  }))
  const label = [
    ...(fault === null ? [] : [words.failed]),
    ...(accounts.length > 1 ? [name] : []),
    ...limits.map(limit => `${limit.name} ${limit.value}`),
    words.remaining,
  ].join(' ')
  return (
    <Button key="open" label={label} onPress={onOpen}>
      {fault !== null && <Text color="warning">{`${words.failed} `}</Text>}
      {accounts.length > 1 && <Text dimColor>{`${name} `}</Text>}
      {limits.flatMap((limit, index) => [
        <Text dimColor>{`${index > 0 ? GAP : ''}${limit.name} `}</Text>,
        <Text color={limit.color}>{limit.value}</Text>,
      ])}
    </Button>
  )
}
