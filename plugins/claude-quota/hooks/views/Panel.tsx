import type { RenderElement } from 'claude-code'

import type { QuotaView } from '../../types'
import { freest, ranked } from '../quota.ts'
import { words } from '../words.ts'
import { accountCard, card, dials, limit, planTag, rule } from './parts.tsx'
import type { Kit } from './parts.tsx'

// Past this the bars only get longer, not easier to read
const FULL_COLUMNS = 72

// The width of one dial, in pixels; a narrower pane shrinks it
const DIAL = { dock: 168, full: 208 }

export type PanelProps = {
  view: QuotaView
  isFull: boolean
  columns: number
  onRefresh: () => Promise<unknown>
}

/** A single account has the pane to itself: its name heads it, over a large dial for each limit. */
export const panel = (kit: Kit, { view, isFull, columns, onRefresh }: PanelProps): RenderElement => {
  const { Box, Text, Button, Svg, isTerminal } = kit
  const { snapshot, now } = view
  const accounts = snapshot === null ? [] : ranked(snapshot.accounts, now)
  const only = accounts.length === 1 ? accounts[0] : undefined
  const best = freest(accounts, now)
  const read = snapshot?.readAt ?? null
  const fault = snapshot?.fault ? words.fault[snapshot.fault] : undefined
  const status = read !== null ? words.updated(now - read) : fault === undefined ? words.loading : undefined
  const isEmpty = read !== null && accounts.length === 0

  const body = (
    <Box flexDirection="column" gap={isTerminal ? 1 : 'lg'} width={isFull ? Math.min(FULL_COLUMNS, columns) : '100%'}>
      <Box alignItems="center" gap="sm">
        <Box flexShrink={1} minWidth={0}>
          <Text size="title" weight="semibold" wrap="truncate">
            {only?.name ?? (accounts.length > 1 ? words.accounts(accounts.length) : words.title)}
          </Text>
        </Box>
        {typeof only?.plan === 'string' && planTag(kit, only.plan)}
      </Box>
      {fault !== undefined &&
        card(
          kit,
          <Box flexDirection="column" gap={isTerminal ? 0 : 'xs'}>
            <Text weight="semibold" color="warning">
              {fault.title}
            </Text>
            <Text size="footnote" dimColor>
              {fault.hint}
            </Text>
          </Box>,
        )}
      {isEmpty && fault === undefined && <Text dimColor>{words.empty}</Text>}
      {only === undefined
        ? accounts.map(account => accountCard(kit, account, account.id === best?.id, now))
        : Svg !== undefined
          ? dials(kit, Svg, only.windows, { size: isFull ? DIAL.full : DIAL.dock, now })
          : only.windows.map(window => card(kit, limit(kit, window, { isLarge: true, now })))}
      {accounts.length > 0 && !isTerminal && rule(kit)}
      <Box justifyContent="space-between" alignItems="center" gap="sm">
        <Text size="footnote" color="inactive">
          {status ?? ''}
        </Text>
        <Box flexShrink={0}>
          <Button key="refresh" label={words.refresh} onPress={onRefresh} />
        </Box>
      </Box>
    </Box>
  )
  return isFull ? <Box justifyContent="center">{body}</Box> : body
}
