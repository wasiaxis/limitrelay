export type Win = { pct: number; resets: number | null; full?: number | null }
export type Row = { provider: string; label: string; windows: { five_hour?: Win; seven_day?: Win; month?: Win }; t: number | null; note: string; account?: string; called?: string; active?: boolean; selected?: boolean; used?: number | null; stopped?: { k: string; at: number; resets: number | null } | null }
export type Info = { warn: number; crit: number; offer?: number; thin?: boolean; keys?: boolean; clock?: '12' | '24' | null; cols?: number | null; update?: string | null; version?: string; desk?: { what: string; live?: boolean } | null; elsewhere?: { tool: string; title: string; now: string; list: { name: string; label: string }[] }[]; targets: { id: string; name: string }[] }
/** Speaking, or choosing a picture: what is going on, and since when when the microphone is open. */
export type Desk = { what: string; live?: boolean; at?: number }
export type Open = { [id: string]: string[] }

declare module 'claude-code' {
  interface PluginState {
    limitrelay: { rows: Shaped<Row[] | null>; open: Shaped<Open>; folded: Shaped<boolean>; whole: Shaped<boolean>; info: Shaped<Info>; said: Shaped<string>; beat: Shaped<number>; time: Shaped<number>; hears: Shaped<Desk>; renewing: Shaped<boolean> }
  }
}
