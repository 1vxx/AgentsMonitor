import type { Color, Elements, RenderElement } from 'claude-code'

import type { QuotaAccount, QuotaWindow } from '../../types'
import { isCurrent, isOver, leftOf, levelOf, tightest, untilReset } from '../quota.ts'
import type { Level } from '../quota.ts'
import { words } from '../words.ts'
import { dial } from './dial.ts'

/** What every surface draws, so one tree serves them all. With `Svg`, limits are dials instead of bars. */
export type Kit = Pick<Elements['terminal'], 'Box' | 'Text' | 'Button'> &
  Partial<Pick<Elements['desktop'], 'Svg'>> & { isTerminal: boolean }

// Ink carries the numbers; color is kept for the ones that need attention
const INK: Record<Level, Color> = { ok: 'text', warn: 'warning', critical: 'error' }

export const inkOf = (percent: number): Color => INK[levelOf(percent)]

/** Rounded down, so 100% is only said of a limit that is used up. */
export const percentText = (percent: number): string => `${Math.floor(percent)}%`

const bar = ({ Box, isTerminal }: Kit, percent: number, color: Color, height: number): RenderElement => {
  const filled = percent > 0 ? Math.max(2, Math.round(percent)) : 0
  if (isTerminal) {
    return (
      <Box width="100%" height={1} backgroundColor="userMessageBackground">
        {filled > 0 && <Box width={`${filled}%`} height={1} backgroundColor={color} />}
      </Box>
    )
  }
  // Only a bordered Box has round ends, so the border takes the color of what it holds
  return (
    <Box
      width="100%"
      height={height}
      padding={0}
      borderStyle="round"
      borderColor="promptBorderShimmer"
      backgroundColor="promptBorderShimmer"
      overflow="hidden"
    >
      {filled > 0 && (
        <Box
          width={`${filled}%`}
          height="100%"
          padding={0}
          borderStyle="round"
          borderColor={color}
          backgroundColor={color}
        />
      )}
    </Box>
  )
}

/** A framed group; the terminal has no room to spare for frames. */
export const card = ({ Box, isTerminal }: Kit, children: RenderElement): RenderElement =>
  isTerminal ? (
    <Box flexDirection="column">{children}</Box>
  ) : (
    <Box flexDirection="column" borderStyle="round" paddingX="lg" paddingY="lg">
      {children}
    </Box>
  )

/** When it resets; one that has, and is unused since, has no time to give. */
const resetOf = (window: QuotaWindow, now: number): string => {
  const left = untilReset(window, now)
  return left !== null ? words.resetIn(left) : window.resetsAt === null ? words.resetUnknown : words.unused
}

/** One limit: its name, how much is used, a bar, and what is left until when. */
export const limit = (
  kit: Kit,
  window: QuotaWindow,
  { isLarge, now }: { isLarge: boolean; now: number },
): RenderElement => {
  const { Box, Text, isTerminal } = kit
  const known = isCurrent(window, now) ? window.percent : undefined
  const isPast = isOver(window, now)
  const color = known === undefined ? 'inactive' : inkOf(known)
  const name = words.limit(window.kind)
  const value = (
    <Box alignItems="flex-end" gap="xs" flexShrink={0}>
      <Text size={isLarge ? 'title' : 'footnote'} weight="semibold" tabular color={color}>
        {known !== undefined ? percentText(known) : isPast ? words.none : words.unknown}
      </Text>
      {isLarge && known !== undefined && (
        <Text size="footnote" dimColor>
          {words.used}
        </Text>
      )}
    </Box>
  )
  const small = (text: string) => (
    <Text size={isLarge ? 'footnote' : 'caption'} dimColor tabular wrap="truncate">
      {text}
    </Text>
  )
  const reset = isPast ? words.isReset : resetOf(window, now)
  return (
    <Box flexDirection="column" gap={isTerminal ? 0 : isLarge ? 'sm' : 'xs'}>
      {isLarge ? (
        <Box flexDirection="column" gap={isTerminal ? 0 : 'sm'}>
          <Text dimColor wrap="truncate">
            {name}
          </Text>
          {value}
        </Box>
      ) : (
        <Box justifyContent="space-between" alignItems="center" gap="sm">
          <Box flexShrink={1} minWidth={0}>
            <Text size="footnote" wrap="truncate">
              {name}
            </Text>
          </Box>
          {value}
        </Box>
      )}
      {bar(kit, known ?? 0, color, isLarge ? 0.45 : 0.3)}
      <Box justifyContent="space-between" gap="sm">
        {small(known === undefined ? '' : words.left(leftOf(known)))}
        {small(reset)}
      </Box>
    </Box>
  )
}

/** What a dial has beside or under it: how much is left, and when there is more. */
const notesOf = (window: QuotaWindow, now: number): string[] => {
  if (isOver(window, now)) return [words.isReset]
  const known = isCurrent(window, now) ? words.left(leftOf(window.percent)) : words.unknown
  return window.resetsAt === null ? [known] : [known, resetOf(window, now)]
}

const altOf = (window: QuotaWindow, known: number | undefined): string =>
  `${words.limit(window.kind)}: ${known === undefined ? words.unknown : `${percentText(known)} ${words.used}`}`

/** One account's limits as large dials, two to a row. */
export const dials = (
  { Box, Text }: Kit,
  Svg: NonNullable<Kit['Svg']>,
  windows: readonly QuotaWindow[],
  { size, now }: { size: number; now: number },
): RenderElement => (
  <Box flexWrap="wrap" rowGap="xl">
    {windows.map(window => {
      const known = isCurrent(window, now) ? window.percent : undefined
      const label =
        known === undefined
          ? { value: words.none, unit: '', note: '' }
          : { value: String(Math.floor(known)), unit: '%', note: words.used }
      return (
        <Box
          width={windows.length > 1 ? '50%' : '100%'}
          flexDirection="column"
          alignItems="center"
          gap="md"
          paddingX="sm"
        >
          <Svg source={dial(known, label)} alt={altOf(window, known)} width={size} />
          <Box flexDirection="column" alignItems="center" width="100%">
            <Text weight="medium" wrap="truncate">
              {words.limit(window.kind)}
            </Text>
            {notesOf(window, now).map(note => (
              <Text size="footnote" dimColor tabular wrap="truncate">
                {note}
              </Text>
            ))}
          </Box>
        </Box>
      )
    })}
  </Box>
)

/** A limit in a list: a small dial with its numbers beside it. */
const smallDial = ({ Box, Text }: Kit, Svg: NonNullable<Kit['Svg']>, window: QuotaWindow, now: number): RenderElement => {
  const known = isCurrent(window, now) ? window.percent : undefined
  const notes = notesOf(window, now)
  return (
    <Box width="50%" alignItems="center" gap="sm">
      <Box flexShrink={0}>
        <Svg source={dial(known)} alt={altOf(window, known)} width={44} />
      </Box>
      <Box flexDirection="column" flexShrink={1} minWidth={0}>
        <Box alignItems="flex-end" gap="xs">
          <Text weight="semibold" tabular color={known === undefined ? 'inactive' : inkOf(known)}>
            {known === undefined ? words.none : percentText(known)}
          </Text>
          {known !== undefined && (
            <Text size="caption" dimColor>
              {words.used}
            </Text>
          )}
        </Box>
        <Text size="caption" wrap="truncate">
          {words.limit(window.kind)}
        </Text>
        <Text size="caption" dimColor tabular wrap="truncate">
          {notes[notes.length - 1]}
        </Text>
      </Box>
    </Box>
  )
}

/** The plan beside a name. */
export const planTag = ({ Box, Text, isTerminal }: Kit, plan: string): RenderElement =>
  isTerminal ? (
    <Text dimColor>{plan}</Text>
  ) : (
    <Box flexShrink={0} borderStyle="round" paddingX="sm" paddingY={0}>
      <Text size="caption" weight="medium" color="inactive">
        {plan}
      </Text>
    </Box>
  )

/** A hairline; the terminal gets by on the space between. */
export const rule = ({ Box }: Kit): RenderElement => (
  <Box width="100%" height={0.05} flexShrink={0} backgroundColor="promptBorderShimmer" />
)

/** One account among several. */
export const accountCard = (kit: Kit, account: QuotaAccount, isFreest: boolean, now: number): RenderElement => {
  const { Box, Text, Svg, isTerminal } = kit
  const body = (
    <Box flexDirection="column" gap={isTerminal ? 0 : 'md'}>
      <Box justifyContent="space-between" alignItems="center" gap="sm">
        <Box alignItems="center" gap="sm" flexShrink={1} minWidth={0}>
          <Text size="heading" weight="semibold" wrap="truncate">
            {account.name}
          </Text>
          {account.plan !== null && planTag(kit, account.plan)}
        </Box>
        {isFreest && (
          <Box flexShrink={0}>
            <Text size="caption" dimColor>
              {words.freest}
            </Text>
          </Box>
        )}
      </Box>
      {Svg !== undefined ? (
        <Box flexWrap="wrap" rowGap="md">
          {account.windows.map(window => smallDial(kit, Svg, window, now))}
        </Box>
      ) : (
        account.windows.map(window => limit(kit, window, { isLarge: false, now }))
      )}
    </Box>
  )
  if (Svg === undefined) return card(kit, body)
  return (
    <Box flexDirection="column" gap="lg">
      {rule(kit)}
      {body}
    </Box>
  )
}

/** One account on one line: its name and the limit it will reach first. */
export const accountLine = (kit: Kit, account: QuotaAccount, now: number): RenderElement => {
  const { Box, Text } = kit
  const top = tightest(account, now)
  return (
    <Box justifyContent="space-between" alignItems="center" gap="sm">
      <Box flexShrink={1} minWidth={0}>
        <Text size="footnote" wrap="truncate">
          {account.name}
        </Text>
      </Box>
      <Box alignItems="center" gap="xs" flexShrink={0}>
        {top !== undefined && (
          <Text size="caption" dimColor>
            {words.window(top.kind)}
          </Text>
        )}
        <Box width={5} justifyContent="flex-end">
          <Text
            size="footnote"
            weight="medium"
            tabular
            color={top === undefined ? 'inactive' : inkOf(top.percent)}
          >
            {top === undefined ? words.none : percentText(top.percent)}
          </Text>
        </Box>
      </Box>
    </Box>
  )
}
