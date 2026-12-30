import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Desk, Info, Open, Row, Win } from '../types'

const rows = atom({ plugin: 'limitrelay', key: 'rows' } as const, null as Row[] | null, { shape: 'rows-1' })
const open = atom({ plugin: 'limitrelay', key: 'open' } as const, {} as Open, { shape: 'open-1' })
// in a low window the panel is two lines, until all of it is asked for
const whole = atom({ plugin: 'limitrelay', key: 'whole' } as const, false, { shape: 'whole-1' })
const folded = atom({ plugin: 'limitrelay', key: 'folded' } as const, false, { shape: 'folded-1' })

const info = atom({ plugin: 'limitrelay', key: 'info' } as const, { warn: 70, crit: 90, targets: [] } as Info, { shape: 'info-1' })
const beat = atom({ plugin: 'limitrelay', key: 'beat' } as const, 0, { shape: 'beat-1' })
// the second being shown by the clock
const time = atom({ plugin: 'limitrelay', key: 'time' } as const, 0, { shape: 'time-1' })
// the live dot: it breathes, so that the account in use is found at a glance
const PULSE = ['●', '●', '◉', '○', '◉']
const hears = atom({ plugin: 'limitrelay', key: 'hears' } as const, { what: '' } as Desk, { shape: 'hears-1' })
const renewing = atom({ plugin: 'limitrelay', key: 'renewing' } as const, false, { shape: 'renewing-1' })
const said = atom({ plugin: 'limitrelay', key: 'said' } as const, '', { shape: 'said-1' })

const NAMES: { [k: string]: string } = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity', deepseek: 'DeepSeek', copilot: 'Copilot' }
const title = (r: Row) => [`${NAMES[r.provider] ?? r.provider} ${r.label}`.trim(), r.called].filter(Boolean).join(r.label ? ' · ' : ' ')
const shade = (at: Info) => (pct: number) => (pct >= at.crit ? 'error' : pct >= at.warn ? 'warning' : 'success')
const current = (w: Win) => (w.resets && w.resets * 1000 < Date.now() ? { pct: 0, resets: null } : w)
const when = (ts: number, withDate: boolean) => {
  const d = new Date(ts * 1000)
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' ', '').toLowerCase()
  return withDate ? `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')} ${time}` : time
}

// as short as it can be said: the day where it is this week, else the date
const brief = (ts: number) => {
  const away = ts - Date.now() / 1000, d = new Date(ts * 1000)
  if (d.toDateString() === new Date().toDateString()) return when(ts, false)
  return `${away < 6 * 86400 ? d.toLocaleDateString('en-GB', { weekday: 'short' }) : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${when(ts, false)}`
}

/** How the table fits a width: every column has its place, and what matters least goes first. */
const FULL = { bar: 12, times: true }
export const plan = (wide: number, ai: number, name: number) => {
  const rest = (p: { bar: number, times: boolean }) => wide - 5 - ai - 2 * (p.bar + 6) - (p.times ? 13 + 17 : 0) - 11 // "1: ▸ ", the AI, two limits, "switch"
  const p = [FULL, { bar: 10, times: true }, { bar: 8, times: true }, { bar: 6, times: true }, { bar: 4, times: true }, { bar: 8, times: false }, { bar: 4, times: false }].find(x => rest(x) >= Math.min(name, 16)) ?? { bar: 0, times: false }
  const most = Math.max(8, rest(p))
  return { ...p, name: Math.min(name, most), worked: most - name >= 23 }
}
const cut = (t: string, n: number) => ([...t].length > n ? `${[...t].slice(0, n - 1).join('')}…` : t).padEnd(n)

// when each AI last did something, and since when one is out of its limit
const past = (ts: number) => when(ts, new Date(ts * 1000).toDateString() !== new Date().toDateString())
const worked = (r: Row) => (!r.used ? '' : Date.now() / 1000 - r.used < 300 ? 'working now' : `last worked ${past(r.used)}`)

// digits three lines high, the same as in src/clock.js
const GLYPHS: { [sign: string]: string[] } = {
  0: ['┏━┓', '┃ ┃', '┗━┛'], 1: ['  ╻', '  ┃', '  ╹'], 2: ['╺━┓', '┏━┛', '┗━╸'], 3: ['╺━┓', ' ━┫', '╺━┛'], 4: ['╻ ╻', '┗━┫', '  ╹'],
  5: ['┏━╸', '┗━┓', '╺━┛'], 6: ['┏━╸', '┣━┓', '┗━┛'], 7: ['╺━┓', '  ┃', '  ╹'], 8: ['┏━┓', '┣━┫', '┗━┛'], 9: ['┏━┓', '┗━┫', '╺━┛'],
  ':': ['╻', ' ', '╹'], ' ': ['   ', '   ', '   '],
}
const clockNow = (h24: boolean) => {
  const d = new Date()
  const hour = h24 ? d.getHours() : d.getHours() % 12 || 12
  return { said: `${String(hour).padStart(2)}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`, half: h24 ? '' : d.getHours() < 12 ? 'AM' : 'PM', day: d.toLocaleDateString('en-GB', { weekday: 'short' }), date: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }
}

// the same two facts the terminal dashboard ends with
const until = (ts: number) => {
  const m = Math.max(0, Math.round((ts - Date.now() / 1000) / 60))
  return m >= 1440 ? `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h` : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}
const summary = (list: Row[]) => {
  const open = list.filter(r => r.active !== false).map(r => ({ r, each: Object.entries(r.windows).map(([k, w]) => ({ tag: k === 'month' ? 'monthly' : k === 'five_hour' ? '5-hour' : k === 'month' ? 'monthly' : 'weekly', ...current(w!) })) })).filter(x => x.each.length)
  if (!open.length) return []
  const room = open.map(({ r, each }) => [title(r), 100 - Math.max(...each.map(w => w.pct))] as const).sort((a, b) => b[1] - a[1])[0]!
  const reset = open.flatMap(({ r, each }) => each.filter(w => w.resets && w.pct > 0).map(w => [`${title(r)} ${w.tag}`, w.resets!] as const)).sort((a, b) => a[1] - b[1])[0]
  return [`Most room now: ${room[0]} (${Math.round(room[1])}% left)`, ...(reset ? [`Next reset: ${reset[0]} in ${until(reset[1])}`] : [])]
}

async function cli($: any, args: string[]) {
  try {
    const ran = await $.process.run(['node', `${$.plugin.root}/bin/limitrelay.js`, ...args], { timeoutMs: 90000 })
    return ran.exitCode === 0 ? (ran.stdout as string) : null
  } catch {
    return null
  }
}

// what the panel shows was read from: this chat's own limits, and the files every other window stores its readings in
let own = ''
let seen = ''
let last = 0
async function figures($: any): Promise<string> {
  try {
    const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
    const files = await $.fs.list((await $.env.get('LIMITRELAY_HOME')) ?? `${home}/.limitrelay`)
    return files.filter((f: any) => /^(claude.*|rows|antigravity|copilot|accounts|profiles|desk)\.json$/.test(f.name)).map((f: any) => f.name + f.mtimeMs).join()
  } catch {
    return ''
  }
}

// which chat is speaking, so that an idle one cannot bring back old figures; older versions do not say
const chat = async ($: any): Promise<string[]> => {
  try { return [`--chat=${await $.session.id()}`] } catch { return [] }
}

// every second: anything new, or a limit that started again since the last look, is shown at once
async function watch($: any) {
  if (busy) return
  const since = last || Date.now()
  last = Date.now()
  const over = (await read($, rows))?.some(r => Object.values(r.windows).some(w => w?.resets && w.resets * 1000 >= since && w.resets * 1000 < last))
  if (over) await update($, beat, n => (n + 1) % PULSE.length) // draws the empty window before anything is asked
  if (over || (await figures($)) !== seen || JSON.stringify((await $.session.usage()).rateLimits) !== own) void tick($)
}

// Claude Code gives this session's own limits straight to the panel; the tool keeps them for the terminal too
async function refresh($: any) {
  const usage = await $.session.usage()
  const mine: { [k: string]: Win } = {}
  own = JSON.stringify(usage.rateLimits)
  seen = await figures($)
  for (const l of usage.rateLimits) {
    mine[l.kind] = { pct: l.percentUsed, resets: l.resetsAt ? Date.parse(l.resetsAt) / 1000 : null }
  }
  const out = await cli($, ['--json', `--claude=${JSON.stringify(mine)}`, ...(await chat($)), `--mark=${usage.cost?.usd ?? 0}`])
  if (out) await update($, rows, () => JSON.parse(out) as Row[])
  const about = await cli($, ['panel-info'])
  if (about?.startsWith('{')) {
    const found = JSON.parse(about) as Info
    started ||= found.version ?? ''
    await update($, info, () => found)
  }
}

// this chat reopens on the other account; in a window LimitRelay did not start, it opens in a new one
const change = async ($: any, account: string) => act($, ['switch', 'claude', account, ...(await chat($))])

// switching and moving are done by the command line tool; what it answers is shown under the panel
async function act($: any, args: string[]) {
  const out = await cli($, args)
  await update($, said, () => out?.trim() || `could not do that; run: limitrelay ${args.join(' ')}`)
  void tick($)
  return out
}

// Speak and Picture: the command line tool does them in the background. In a window opened through LimitRelay it types what
// came of it into the box itself; elsewhere it is asked for here every second and put there.
let asked = ''
let since = 0
async function desk($: any, kind: 'speak' | 'picture') {
  const now = await read($, hears)
  if (now.what || (await read($, info)).desk?.what) {
    if (kind === 'speak') await cli($, ['speak', '--toggle'])
    return
  }
  await update($, hears, () => ({ what: kind === 'speak' ? 'Opening the microphone…' : 'Choosing a picture…' }))
  asked = (await chat($))[0]?.slice(7) || 'here'
  since = Date.now()
  await cli($, [kind, '--toggle', `--for=${asked}`])
}
let looking = false
async function answer($: any) {
  if (!asked || looking) return
  looking = true
  try {
    const out = await cli($, ['speak', `--result=${asked}`])
    if (!out?.startsWith('{')) return
    const now = JSON.parse(out) as { what: string; live?: boolean; at?: number; text: string }
    if (!now.what && !now.text && Date.now() - since < 3000) return // it is only starting
    await update($, hears, () => ({ what: now.what, live: now.live, at: now.at }))
    if (now.what) return
    asked = ''
    if (now.text) await $.prompt.fill({ text: now.text, mode: 'insert' })
  } finally {
    looking = false
  }
}

// every account is asked now, also those no chat is using
async function again($: any) {
  if (await read($, renewing)) return
  await update($, renewing, () => true)
  try {
    await cli($, ['refresh', '--now'])
    await tick($)
  } finally {
    await update($, renewing, () => false)
  }
}

async function toggle($: any, r: Row) {
  const id = `${r.provider}|${r.label}`
  if ((await read($, open))[id]) {
    await update($, open, o => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id)))
    return
  }
  await update($, open, o => ({ ...o, [id]: ['reading…'] }))
  const out = await cli($, ['models', r.provider])
  await update($, open, o => ({ ...o, [id]: out ? out.trimEnd().split('\n').filter(Boolean) : ['could not read the figures'] }))
}

// room for the two icons at the bottom right: only the full screen has that place
const beside = (e: any, about: Info) => e.viewport?.isFullscreen === true && (e.viewport.columns ?? about.cols ?? 0) >= 90

let busy = false
// the version this window's panel started with: after an update it keeps the old drawing until restarted
let started = ''
async function tick($: any) {
  if (busy) return
  busy = true
  try {
    await refresh($)
  } finally {
    busy = false
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'limits', description: 'Show or hide the AI limits panel' })
    await $.command.register({ name: 'switch', description: 'Continue this chat on another Claude account: /switch work' })
    await $.command.register({ name: 'lmr', description: 'Any LimitRelay command: /lmr remote, /lmr best, /lmr help' })
    await $.command.register({ name: 'relay', description: 'Move this work to another AI: /relay codex' })
    void tick($)
    $.clock.every(15000, () => void tick($))
    $.clock.every(1000, () => void watch($))
    await update($, hears, () => ({ what: '' }))
    await update($, renewing, () => false)
    $.clock.every(1000, () => void answer($))
    $.clock.every(1000, () => void (async () => {
      if ((await read($, info)).clock && (await read($, rows))?.length) await update($, time, () => Math.floor(Date.now() / 1000))
    })())
    // redraw for the dot only when there is more than one account to tell apart, and the panel is open
    $.clock.every(600, () => void (async () => {
      const list = await read($, rows)
      if (list?.some(r => r.label) && !(await read($, folded))) await update($, beat, n => (n + 1) % PULSE.length)
    })())
    return next(e)
  })

  on('command.run', { command: 'limits' }, async $ => {
    await update($, folded, f => !f)
    return { text: 'Limits panel toggled.' }
  })

  on('command.run', { command: 'switch' }, async ($, e) => {
    const to = String((e as any).args ?? '').trim().split(/\s+/)[0]
    const out = await act($, to ? ['switch', 'claude', to, ...(await chat($))] : ['switch', 'claude', ...(await chat($))])
    return { text: out?.trim() || 'No other Claude account to switch to. Add one: limitrelay switch add claude' }
  })

  // in a window opened through LimitRelay the terminal panel takes these before Claude sees them; this is for the others
  on('command.run', { command: 'lmr' }, async ($, e) => {
    const words = String((e as any).args ?? '').trim().split(/\s+/).filter(Boolean)
    const out = await act($, words.length ? words : ['help'])
    return { text: out?.trim() || 'Done.' }
  })

  on('command.run', { command: 'relay' }, async ($, e) => {
    const to = String((e as any).args ?? '').trim().split(/\s+/)[0]
    const out = await act($, to ? ['relay', to] : ['relay'])
    return { text: out?.trim() || 'LimitRelay could not move the work.' }
  })

  on('turn.complete', async ($, e, next) => {
    void tick($)
    return next(e)
  })

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    const about = await read($, info)
    const mic = await read($, hears)
    const words = Boolean(about.thin)
    const wide = words ? 18 : 11
    if (!beside(e, about) || !(await read($, rows))?.length) return next(e)
    const doing = mic.what ? mic : about.desk
    if (doing?.live) await read($, time)
    const { Client } = $.ui.resolve(e)
    const tools = <Client key="tools" module="./tools.tsx" width={wide} height={2} props={{ live: Boolean(doing?.live), busy: Boolean(doing?.what), time: doing?.live && mic.at ? `${Math.max(0, Math.round((Date.now() - mic.at) / 1000))}s` : '', words, keys: Boolean(about.keys) }} />
    return e.props.maxColumns < wide ? next(e) : tools
  })

  // the line of limits moves over to the two buttons: that line takes no buttons, and nothing floats further than 40 columns in
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const about = await read($, info)
    const text = e.props.text?.trimEnd()
    if (!text || e.props.isManaged || text.includes('\n') || !beside(e, about) || !(await read($, rows))?.length) return next(e)
    const long = [...text.replace(/\x1b\[[0-9;:]*m|\x1b\]8;[^\x07\x1b]*(?:\x07|\x1b\\)/g, '')].length
    const room = e.props.columns - long - 2
    return next(room > 0 ? { ...e, props: { ...e.props, text: '\u00a0'.repeat(room) + text } } : e)
  })

  on('ui.message', async ($, e, next) => {
    const press = (e as any).data?.press
    if (press !== 'speak' && press !== 'picture') return next(e)
    void desk($, press)
    return {}
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const list = await read($, rows)
    if (e.props.hasSurvey || !list?.length) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    const shown = await read($, open)
    const about = await read($, info)
    const message = await read($, said)
    const mic = await read($, hears)
    const await_ = await read($, renewing)
    const colour = shade(about)
    const many = (r: Row) => !!r.account && list.some(o => o.provider === r.provider && o.account !== r.account)
    const mine = list.find(r => r.provider === 'claude' && r.active && many(r))
    // once this chat's account runs high, the way out is spelled out: the account with most room, or adding one
    const fullest = (r?: Row) => (r && Object.values(r.windows).length ? Math.round(Math.max(...Object.values(r.windows).map(w => current(w!).pct))) : null)
    const self = list.find(r => r.provider === 'claude' && r.active)
    const high = (fullest(self) ?? 0) >= (about.offer ?? 50)
    const spare = list.filter(r => r.provider === 'claude' && r.account && !r.active).sort((a, b) => (fullest(a) ?? 101) - (fullest(b) ?? 101))[0]
    const better = spare && (fullest(spare) ?? 0) < (fullest(self) ?? 0) ? spare : undefined
    const dot = PULSE[await read($, beat)]!

    await read($, time)
    const now = about.clock ? clockNow(about.clock === '24') : null
    const small = now && <Text><Text color="claude" bold>{now.said}</Text><Text dimColor>{now.half ? ` ${now.half}` : ''}</Text></Text>

    if (await read($, folded)) {
      return (
        <Box flexDirection="row" gap={2}>
          <Button key="unfold" plain onPress={() => update($, folded, () => false)}>
            <Text bold>▸ AI limits</Text>
          </Button>
          {list.filter(r => r.windows.seven_day && r.active !== false).map(r => (
            <Text dimColor>
              {title(r)} <Text color={colour(current(r.windows.seven_day!).pct)}>{Math.round(current(r.windows.seven_day!).pct)}%</Text>
            </Text>
          ))}
          {small}
        </Box>
      )
    }

    // the window as it is now; the border, and the corner Claude Code keeps for itself, take eight columns
    const cols = (e as any).viewport?.columns ?? about.cols ?? 100
    const used = (r: Row) => (many(r) && r.active ? ` ${r === mine ? dot : '●'}` : '')
    const account = (r: Row) => [r.label, r.called].filter(Boolean).join(' · ')
    const ai = 1 + Math.max(...list.map(r => (NAMES[r.provider] ?? r.provider).length))
    const table = plan(cols - 8, ai, 2 + Math.max(...list.map(r => (account(r) + used(r)).length)))
    const cell = (w: Win | undefined, room: number, near = false) => {
      if (!w) return <Text dimColor>{'–'.padEnd(table.bar + 6 + (table.times ? room : 0))}</Text>
      const c = current(w)
      const full = Math.min(table.bar, Math.max(c.pct >= 1 ? 1 : 0, Math.round(c.pct / 100 * table.bar)))
      return (
        <Text>
          <Text color={colour(c.pct)}>{'━'.repeat(full)}</Text>
          <Text dimColor>{(about.thin ? '─' : '╌').repeat(table.bar - full)}</Text>
          <Text color={colour(c.pct)} bold={c.pct >= about.warn}>{`${String(Math.round(c.pct)).padStart(4)}%`}</Text>
          <Text dimColor>{table.times ? ` ${c.resets ? '↻ ' + (near ? when(c.resets, false) : brief(c.resets)) : 'not started'}`.padEnd(room + 1) : ' '}</Text>
        </Text>
      )
    }
    // the AI is named once, above its accounts
    const named = (r: Row, i: number) => cut(list[i - 1]?.provider === r.provider ? '' : NAMES[r.provider] ?? r.provider, ai)

    const facts = summary(list).join('   ·   ')
    // Claude Code cuts a panel that a low window has no room for, and only its head would be left
    const lines = (e as any).viewport?.rows as number | undefined
    const all = await read($, whole)
    if (lines && !all && lines < 2 * (list.length + 12)) {
      const say = self ?? list.find(r => r.active !== false) ?? list[0]!
      const wide = cols - 4 - [...title(say)].length - 2 - 10
      const bar = Math.max(0, Math.min(14, Math.floor((wide - 2 * 28) / 2)))
      const one = (tag: string, w?: Win, near = false) => {
        if (!w) return null
        const c = current(w), full = Math.min(bar, Math.max(c.pct >= 1 && bar ? 1 : 0, Math.round(c.pct / 100 * bar)))
        return (
          <Text wrap="truncate"><Text dimColor>{`${tag} `}</Text><Text color={colour(c.pct)}>{'━'.repeat(full)}</Text><Text dimColor>{(about.thin ? '─' : '╌').repeat(bar - full)}</Text><Text color={colour(c.pct)} bold>{` ${Math.round(c.pct)}%`}</Text><Text dimColor>{wide >= 52 && c.resets ? ` ↻ ${near ? when(c.resets, false) : brief(c.resets)}` : ''}</Text></Text>
        )
      }
      // the others, as many as fit in one line
      let left = cols - 4 - 14
      const others = list.filter(r => r !== say && Object.keys(r.windows).length).filter(r => (left -= [...title(r)].length + 8) >= 0)
      return (
        <Box flexDirection="column" paddingX={1}>
          <Box flexDirection="row" justifyContent="space-between" gap={2}>
            <Box flexDirection="row" gap={2}>
              <Text wrap="truncate"><Text color="success" bold>{dot}</Text><Text bold>{` ${title(say)}`}</Text></Text>
              {say.note ? <Text dimColor>{say.note}</Text> : one('5h', say.windows.five_hour, true)}
              {say.note ? null : one(say.windows.month ? 'month' : 'week', say.windows.month ?? say.windows.seven_day)}
            </Box>
            <Button key="whole" plain onPress={() => update($, whole, () => true)}><Text color="claude">all ▾</Text></Button>
          </Box>
          {high && better ? (
            <Box flexDirection="row" gap={1}>
              <Text color="warning">{`${fullest(self)}% used`}</Text>
              <Button key="better" onPress={() => change($, better.account!)}><Text>{`continue as ${better.label}${fullest(better) === null ? '' : ` (${fullest(better)}% used)`}`}</Text></Button>
            </Box>
          ) : mic.what || about.desk?.what ? <Text color="warning" wrap="truncate">{mic.what || about.desk!.what}</Text> : (
            <Box flexDirection="row" gap={2}>
              {others.map(r => <Text dimColor>{title(r)} <Text color={colour(fullest(r) ?? 0)}>{`${fullest(r)}%`}</Text></Text>)}
            </Box>
          )}
          {message && <Text dimColor wrap="truncate">{message.split('\n')[0]}</Text>}
        </Box>
      )
    }
    // large digits beside the first three lines, where the window is known to be wide enough for both
    const large = Boolean(now && cols >= Math.max(facts.length, 62) + 35 + 8)
    const heading = (
      <Box flexDirection="row" gap={2}>
        <Text bold color="claude">LimitRelay <Text dimColor>{cols >= 90 ? 'by WasiAxis · used % and reset time' : 'used %'}</Text></Text>
        <Button key="fold" plain onPress={() => (all ? update($, whole, () => false) : update($, folded, () => true))}>
          <Text dimColor>{all ? 'less ▴' : 'hide ▴'}</Text>
        </Button>
        <Button key="refresh" plain onPress={() => again($)}>
          <Text dimColor>{(await_ ? 'asking…' : '↻ refresh')}</Text>
        </Button>
      </Box>
    )
    const using = mine && (
      <Box flexDirection="row" gap={1}>
        <Text color="success" bold>{dot}</Text>
        <Text>This chat uses</Text>
        <Text color="success" bold inverse>{` ${mine.label} `}</Text>
        {worked(mine) && <Text dimColor>{worked(mine)}</Text>}
      </Box>
    )

    // on the right of the head, but the buttons only where the icons beside the prompt are not drawn
    const doing = mic.what ? mic : about.desk
    const icons = beside(e, about)
    const tools = doing?.what ? (
      <Box flexDirection="row" gap={1} flexShrink={0}>
        <Text color={doing.live ? 'error' : 'warning'} bold>{`${doing.live ? '● ' : ''}${doing.what}${doing.live && mic.at ? ` ${Math.max(0, Math.round((Date.now() - mic.at) / 1000))}s` : ''}`}</Text>
        {doing.live && !icons && <Button key="speak" onPress={() => desk($, 'speak')}><Text>done</Text></Button>}
      </Box>
    ) : icons ? null : (
      <Box flexDirection="row" gap={1} flexShrink={0}>
        <Button key="speak" onPress={() => desk($, 'speak')}><Text>speak</Text></Button>
        <Button key="picture" onPress={() => desk($, 'picture')}><Text>picture</Text></Button>
      </Box>
    )

    return (
      <Box flexDirection="column" borderStyle="round" borderColor="promptBorder" paddingX={1}>
        {large ? (
          <Box flexDirection="row" justifyContent="space-between" gap={3}>
            <Box flexDirection="column" flexGrow={1}>
              {heading}
              <Box flexDirection="row" justifyContent="space-between" gap={2}>
                {using ?? <Text dimColor>{self ? worked(self) || ' ' : ' '}</Text>}
                {tools}
              </Box>
              <Text dimColor>{facts}</Text>
            </Box>
            <Box flexDirection="column" flexShrink={0}>
              {[0, 1, 2].map(i => (
                <Text>
                  <Text color="claude" bold>{[...now!.said].map(c => GLYPHS[c]![i]).join(' ')}</Text>
                  {i === 0 ? <Text bold>{`  ${now!.half.padEnd(6)}`}</Text> : <Text dimColor>{`  ${(i === 1 ? now!.day : now!.date).padEnd(6)}`}</Text>}
                </Text>
              ))}
            </Box>
          </Box>
        ) : (
          <Box flexDirection="row" justifyContent="space-between">
            {heading}
            {small}
          </Box>
        )}
        {!large && (
          <Box flexDirection="row" justifyContent="space-between" gap={2}>
            {using ?? <Text> </Text>}
            {tools}
          </Box>
        )}
        <Text dimColor>{`     ${''.padEnd(ai + table.name)}${(table.bar ? '5 hours' : '  5h').padEnd(table.bar + 6 + (table.times ? 13 : 0))}${table.bar ? 'week' : 'week'.padStart(5)}`}</Text>
        {list.map((r, i) => {
          const id = `${r.provider}|${r.label}`
          return (
            <Box flexDirection="column">
              <Box flexDirection="row" gap={1}>
                <Button key={id} plain hotkey={String(i + 1)} onPress={() => toggle($, r)}>
                  <Text dimColor={!shown[id]}>{shown[id] ? '▾ ' : '▸ '}</Text>
                  <Text dimColor>{named(r, i)}</Text>
                  <Text bold={r === mine} color={r === mine ? 'success' : undefined}>{cut(`${cut(account(r), Math.min([...account(r)].length || 1, table.name - 1 - used(r).length)).trimEnd()}${used(r)}`, table.name)}</Text>
                  {r.note ? <Text dimColor>{r.note}</Text> : r.windows.month ? <Text dimColor>{'monthly'.padEnd(table.bar + 6 + (table.times ? 13 : 0))}</Text> : cell(r.windows.five_hour, 12, true)}
                  {r.note ? null : cell(r.windows.month ?? r.windows.seven_day, 16)}
                </Button>
                {r.account && many(r) && !r.active && (
                  <Button key={`use:${id}`} onPress={() => (r.provider === 'claude' ? change($, r.account!) : act($, ['switch', r.provider, r.account!]))}>
                    <Text>switch</Text>
                  </Button>
                )}
                {table.worked && r !== mine && worked(r) && <Text dimColor>{worked(r)}</Text>}
              </Box>
              {shown[id] && (
                <Box flexDirection="column" marginLeft={4} marginBottom={1}>
                  {worked(r) && <Text>{worked(r)}</Text>}
                  {!table.times && Object.entries(r.windows).filter(([, w]) => current(w!).resets).map(([k, w]) => <Text>{`${k === 'five_hour' ? '5 hours' : k === 'month' ? 'month' : 'week'} ↻ ${when(w!.resets!, k !== 'five_hour')}`}</Text>)}
                  {shown[id]!.map(line => <Text dimColor>{line}</Text>)}
                </Box>
              )}
            </Box>
          )
        })}
        {!large && (facts.length <= cols - 8 ? [facts] : summary(list)).filter(Boolean).map(f => <Text dimColor>{cut(f, Math.max(20, cols - 8)).trimEnd()}</Text>)}
        {list.filter(r => r.active !== false && r.stopped).map(r => (
          <Text color="error">{`${about.thin ? '▲' : '⚠'} ${title(r)}: ${r.stopped!.k === 'five_hour' ? '5-hour' : r.stopped!.k === 'month' ? 'monthly' : 'weekly'} limit reached ${past(r.stopped!.at)}${r.stopped!.resets ? ` · back ${when(r.stopped!.resets, r.stopped!.resets - Date.now() / 1000 > 72000)} (in ${until(r.stopped!.resets)})` : ''}`}</Text>
        ))}
        {list.filter(r => r.active !== false).flatMap(r =>
          Object.entries(r.windows)
            .filter(([, w]) => w!.full && w!.full * 1000 > Date.now())
            .map(([k, w]) => (
              <Text color="warning">{`${about.thin ? '▲' : '⚠'} ${title(r)} ${k === 'five_hour' ? '5-hour' : k === 'month' ? 'monthly' : 'weekly'} limit full around ${when(w!.full!, w!.full! * 1000 - Date.now() > 86400000)} at this pace`}</Text>
            )),
        )}
        {high && (better || !spare) && (
          <Box flexDirection="row" gap={1}>
            <Text color="warning">{`${mine ? mine.label : 'this account'} is ${fullest(self)}% used`}</Text>
            {better
              ? <Button key="better" onPress={() => change($, better.account!)}><Text>{`continue as ${better.label}${fullest(better) === null ? '' : ` (${fullest(better)}% used)`}`}</Text></Button>
              : <Button key="another" onPress={() => act($, ['switch', 'add', 'claude'])}><Text>add a second Claude account</Text></Button>}
          </Box>
        )}
        {(about.elsewhere ?? []).filter(o => o.list.length && !list.some(r => r.provider === o.tool && many(r))).map(o => (
          <Box flexDirection="row" gap={1}>
            <Text dimColor>{`${o.title} uses ${o.now} · switch to`}</Text>
            {o.list.slice(0, 4).map(a => (
              <Button key={`other:${o.tool}:${a.name}`} onPress={() => act($, ['switch', o.tool, a.name])}><Text>{a.label}</Text></Button>
            ))}
          </Box>
        ))}
        {(about.elsewhere ?? []).filter(o => !o.list.length && list.some(r => r.provider === o.tool && (fullest(r) ?? 0) >= (about.offer ?? 50))).map(o => (
          <Box flexDirection="row" gap={1}>
            <Text dimColor>{`${o.title} is running high`}</Text>
            <Button key={`other:${o.tool}`} onPress={() => act($, ['switch', o.tool])}><Text>sign in with another account</Text></Button>
          </Box>
        ))}
        {about.targets.some(t => t.id !== 'claude') && (
          <Box flexDirection="row" gap={1}>
            <Text dimColor>move this work to</Text>
            {about.targets.filter(t => t.id !== 'claude').map(t => (
              <Button key={`move:${t.id}`} onPress={() => act($, ['relay', t.id])}>
                <Text>{t.name}</Text>
              </Button>
            ))}
          </Box>
        )}
        {started && about.version && started !== about.version && <Text color="warning">{`LimitRelay was updated to ${about.version} · restart this window to get the new panel`}</Text>}
        {about.update && <Text color="success">{`⬆ LimitRelay ${about.update} is out · run: limitrelay update`}</Text>}
        <Box flexDirection="row" gap={3}>
          <Button key="support" plain onPress={() => act($, ['support', '--open'])}>
            <Text dimColor>♥ support us</Text>
          </Button>
          <Button key="suggest" plain onPress={() => act($, ['suggest', '--open'])}>
            <Text dimColor>suggest a feature</Text>
          </Button>
          <Button key="more" plain onPress={() => act($, ['tools'])}>
            <Text dimColor>more AIs</Text>
          </Button>
        </Box>
        {message && <Text dimColor>{message}</Text>}
      </Box>
    )
  })
}
