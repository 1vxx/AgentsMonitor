import type { RenderElement } from 'claude-code'

import type { QuotaView } from '../../types'
import { freest, ranked } from '../quota.ts'
import { words } from '../words.ts'
import { accountCard, card, limit } from './parts.tsx'
import type { Kit } from './parts.tsx'

// Past this the bars only get longer, not easier to read
const FULL_COLUMNS = 72

export type PanelProps = {
  view: QuotaView
  isFull: boolean
  columns: number
  onRefresh: () => Promise<unknown>
}

/** A single account has the pane to itself: its name heads it, and each limit gets a card. */
export const panel = (kit: Kit, { view, isFull, columns, onRefresh }: PanelProps): RenderElement => {
  const { Box, Text, Button, isTerminal } = kit
  const { snapshot, now } = view
  const accounts = snapshot === null ? [] : ranked(snapshot.accounts, now)
  const only = accounts.length === 1 ? accounts[0] : undefined
  const best = freest(accounts, now)
  const read = snapshot?.readAt ?? null
  const fault = snapshot?.fault ? words.fault[snapshot.fault] : undefined
  const status = [
    only?.plan ?? undefined,
    read !== null ? words.updated(now - read) : undefined,
  ].filter(part => part !== undefined)
  if (read === null && fault === undefined) status.push(words.loading)
  const isEmpty = read !== null && accounts.length === 0

  const body = (
    <Box flexDirection="column" gap={isTerminal ? 1 : 'md'} width={isFull ? Math.min(FULL_COLUMNS, columns) : '100%'}>
      <Box justifyContent="space-between" alignItems="flex-start" gap="sm">
        <Box flexDirection="column" flexShrink={1} minWidth={0}>
          <Text size="title" weight="semibold" wrap="truncate">
            {only?.name ?? (accounts.length > 1 ? words.accounts(accounts.length) : words.title)}
          </Text>
          {status.length > 0 && (
            <Text size="footnote" color="inactive">
              {status.join(' · ')}
            </Text>
          )}
        </Box>
        <Box flexShrink={0}>
          <Button key="refresh" label={words.refresh} onPress={onRefresh} />
        </Box>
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
      {only !== undefined
        ? only.windows.map(window => card(kit, limit(kit, window, { isLarge: true, now })))
        : accounts.map(account => accountCard(kit, account, account.id === best?.id, now))}
    </Box>
  )
  return isFull ? <Box justifyContent="center">{body}</Box> : body
}
