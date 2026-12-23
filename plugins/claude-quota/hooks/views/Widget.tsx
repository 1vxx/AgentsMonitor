import type { RenderElement } from 'claude-code'

import type { QuotaView } from '../../types'
import { ranked } from '../quota.ts'
import { words } from '../words.ts'
import { accountLine } from './parts.tsx'
import type { Kit } from './parts.tsx'

const MOST = 5

/** Display only: a widget may not receive clicks. */
export const widget = (kit: Kit, { snapshot, now }: QuotaView): RenderElement => {
  const { Box, Text } = kit
  const accounts = snapshot === null ? [] : ranked(snapshot.accounts, now)
  const hidden = accounts.length - MOST
  const note = snapshot?.fault
    ? words.fault[snapshot.fault].title
    : snapshot === null || snapshot.readAt === null
      ? words.loading
      : accounts.length === 0
        ? words.empty
        : hidden > 0
          ? words.more(hidden)
          : undefined
  return (
    <Box flexDirection="column" gap={kit.isTerminal ? 0 : 0.4}>
      {accounts.slice(0, MOST).map(account => accountLine(kit, account, now))}
      {note !== undefined && (
        <Text size="caption" dimColor>
          {note}
        </Text>
      )}
    </Box>
  )
}
