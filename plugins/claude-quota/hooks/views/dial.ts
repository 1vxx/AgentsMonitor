import { levelOf } from '../quota.ts'
import type { Level } from '../quota.ts'

// The app hands a picture its text color and no other, so these two have to read on light and dark alike
const STROKE: Record<Level, string> = { ok: 'currentColor', warn: '#c98a1b', critical: '#d9534a' }

const SIDE = 100
const CENTER = SIDE / 2

type Shape = { ticks: number; perLong: number; length: number; stroke: number }

// Large, a tick is 2% and a long one 10%. Small, that many would run together
const LARGE: Shape = { ticks: 50, perLong: 5, length: 8, stroke: 1.3 }
const SMALL: Shape = { ticks: 20, perLong: 20, length: 17, stroke: 4 }

/** Ticks to light: at least one once anything is used, and all of them only when nothing is left. */
export const litOf = (percent: number, ticks: number): number =>
  percent <= 0 ? 0 : percent >= 100 ? ticks : Math.min(ticks - 1, Math.max(1, Math.round((percent / 100) * ticks)))

const point = (radius: number, turn: number): [string, string] => [
  (CENTER + radius * Math.sin(turn * 2 * Math.PI)).toFixed(2),
  (CENTER - radius * Math.cos(turn * 2 * Math.PI)).toFixed(2),
]

/** What a limit has used, as lit ticks around a dial; `label` is written in its middle. */
export const dial = (percent: number | undefined, label?: { value: string; unit: string; note: string }): string => {
  const { ticks, perLong, length, stroke } = label === undefined ? SMALL : LARGE
  const color = STROKE[levelOf(percent ?? 0)]
  const lit = litOf(percent ?? 0, ticks)
  const outer = CENTER - stroke / 2
  const lines = Array.from({ length: ticks }, (_, index) => {
    const isLong = perLong < ticks && index % perLong === 0
    const [x1, y1] = point(outer, index / ticks)
    const [x2, y2] = point(outer - length * (isLong ? 1.5 : 1), index / ticks)
    const ink = index < lit ? `stroke="${color}"` : `stroke="currentColor" stroke-opacity="${isLong ? 0.36 : 0.18}"`
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${ink}/>`
  })
  const text =
    label === undefined
      ? ''
      : `<g text-anchor="middle" font-family="system-ui, sans-serif"><text x="50" y="56" font-size="25" font-weight="500" letter-spacing="-0.6" fill="${percent === undefined ? 'currentColor' : color}">${label.value}<tspan font-size="13" dx="1">${label.unit}</tspan></text><text x="50" y="68" font-size="7.5" fill="currentColor" fill-opacity="0.6">${label.note}</text></g>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIDE} ${SIDE}" width="${SIDE}" height="${SIDE}"><g stroke-width="${stroke}" stroke-linecap="round">${lines.join('')}</g>${text}</svg>`
}
