/** One limit of an account, such as the five-hour window. Times are milliseconds since the epoch. */
export type QuotaWindow = {
  /** `five_hour` or `seven_day` */
  kind: string
  /** 0 to 100, or null when the server doesn't know */
  percent: number | null
  resetsAt: number | null
}

export type QuotaAccount = {
  id: string
  name: string
  plan: string | null
  windows: QuotaWindow[]
}

export type QuotaFault = 'setup' | 'key' | 'access' | 'network' | 'status' | 'format'

export type QuotaSnapshot = {
  /** The server it came from; empty when none is set */
  source: string
  accounts: QuotaAccount[]
  /** The last read that worked, or null before the first */
  readAt: number | null
  /** The last time any session tried: what keeps the others from asking too */
  triedAt: number
  fault: QuotaFault | null
}

export type QuotaView = { snapshot: QuotaSnapshot | null; now: number }

declare module 'claude-code' {
  interface PluginState {
    'agentsmon-quota': { view: Shaped<QuotaView> }
  }
}
