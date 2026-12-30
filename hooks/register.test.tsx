import { expect, mock, test } from 'claude-code/testing'

import { plan } from './register'

const INFO = JSON.stringify({ warn: 70, crit: 90, targets: [{ id: 'codex', name: 'Codex' }] })
const DATA = JSON.stringify([{ provider: 'claude', label: '', t: 1, note: '', windows: { five_hour: { pct: 6, resets: 4102444800 }, seven_day: { pct: 91, resets: 4102444800 } } }])

test('the panel draws limits, opens a row and hides', async ($, on) => {
  on('command.register', () => ({ value: { command: 'limits' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('process.run', (_, e) => ({ value: { exitCode: 0, stdout: e.argv.includes('models') ? 'model  replies' : e.argv.includes('panel-info') ? INFO : e.argv.includes('relay') ? 'Handoff written' : DATA, stderr: '' } }))
  on('session.id', () => ({ value: 'one' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.list', () => ({ value: [] }))
  on('clock.every', () => ({ value: {} }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await new Promise(r => setTimeout(r, 50))

  const ui = await $.ui.mount({ plugin: 'limitrelay', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false } } as any)
  expect(await ui.find({ type: 'Text', text: /91%/ })).toBeDefined()
  await ui.press({ key: 'claude|' })
  expect(await ui.find({ type: 'Text', text: /model  replies/ })).toBeDefined()
  await ui.press({ key: 'move:codex' })
  expect(await ui.find({ type: 'Text', text: /Handoff written/ })).toBeDefined()
  await ui.press({ key: 'fold' })
  expect(await ui.find({ type: 'Text', text: /AI limits/ })).toBeDefined()
  await ui.unmount()
})

test('a new reading in another window, or a reset, shows within a second', async ($, on) => {
  let pct = 80
  let changed = 1
  const resets = Date.now() / 1000 + 2
  const clock = mock.clock(on)
  on('command.register', () => ({ value: { command: 'limits' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('session.id', () => ({ value: 'one' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.list', () => ({ value: [{ name: 'claude.json', kind: 'file', size: 1, mtimeMs: changed, isLink: false }] }))
  on('process.run', (_, e) => ({ value: { exitCode: 0, stdout: e.argv.includes('panel-info') ? INFO : JSON.stringify([{ provider: 'claude', label: '', t: 1, note: '', windows: { five_hour: { pct, resets } } }]), stderr: '' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await new Promise(r => setTimeout(r, 50))
  const ui = await $.ui.mount({ plugin: 'limitrelay', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false } } as any)
  expect(await ui.find({ type: 'Text', text: /80%/ })).toBeDefined()
  const second = async () => { await clock.advance(1000); await new Promise(r => setTimeout(r, 100)) }
  await second()
  pct = 85
  changed = 2
  await second()
  expect(await ui.find({ type: 'Text', text: /85%/ })).toBeDefined()
  await new Promise(r => setTimeout(r, 2000))
  await second()
  expect(await ui.find({ type: 'Text', text: /85%/ })).toBeUndefined()
  await ui.unmount()
})

test('with two accounts the panel says which one this chat uses', async ($, on) => {
  const two = JSON.stringify(['main', 'work'].map(a => ({ provider: 'claude', label: a, account: a, active: a === 'work', t: 1, note: '', windows: { five_hour: { pct: 6, resets: 4102444800 } } })))
  on('command.register', () => ({ value: { command: 'limits' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('process.run', (_, e) => ({ value: { exitCode: 0, stdout: e.argv.includes('panel-info') ? INFO : two, stderr: '' } }))
  on('session.id', () => ({ value: 'one' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.list', () => ({ value: [] }))
  on('clock.every', () => ({ value: {} }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await new Promise(r => setTimeout(r, 50))

  const ui = await $.ui.mount({ plugin: 'limitrelay', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false } } as any)
  expect(await ui.find({ type: 'Text', text: /This chat uses/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^ work $/ })).toBeDefined()
  await ui.unmount()
})

test('when this account runs high, one press continues the chat on the other', async ($, on) => {
  const list = JSON.stringify([['main', 92], ['work', 12]].map(([a, pct]) => ({ provider: 'claude', label: a, account: a, active: a === 'main', t: 1, note: '', windows: { five_hour: { pct, resets: 4102444800 } } })))
  const MORE = JSON.stringify({ ...JSON.parse(INFO), elsewhere: [{ tool: 'copilot', title: 'Copilot', now: 'main', list: [{ name: 'office', label: 'office' }] }, { tool: 'antigravity', title: 'Antigravity', now: '', list: [] }] })
  const ran: string[][] = []
  on('command.register', () => ({ value: { command: 'limits' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('process.run', (_, e) => { ran.push(e.argv.slice(2)); return { value: { exitCode: 0, stdout: e.argv.includes('panel-info') ? MORE : e.argv.includes('switch') ? 'Switching' : list, stderr: '' } } })
  on('session.id', () => ({ value: 'chat-one' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.list', () => ({ value: [] }))
  on('clock.every', () => ({ value: {} }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await new Promise(r => setTimeout(r, 50))

  const ui = await $.ui.mount({ plugin: 'limitrelay', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false } } as any)
  expect(await ui.find({ type: 'Text', text: /main is 92% used/ })).toBeDefined()
  await ui.press({ key: 'better' })
  expect(ran.find(a => a[0] === 'switch')).toEqual(['switch', 'claude', 'work', '--chat=chat-one'])
  await ui.press({ key: 'other:copilot:office' })
  expect(ran.at(-1)?.[0] === 'switch' || ran.some(a => a.join(' ') === 'switch copilot office')).toBe(true)
  expect(await ui.find({ type: 'Text', text: /Antigravity is running high/ })).toBeUndefined()
  await ui.unmount()
})

test('a wide window has the large clock, a narrow one the small, and a used up AI says since when', async ($, on) => {
  const at = Date.now() / 1000
  let cols = 160
  const list = JSON.stringify([
    { provider: 'claude', label: '', active: true, t: 1, note: '', used: at - 10, windows: { five_hour: { pct: 6, resets: at + 9000 } } },
    { provider: 'codex', label: '', active: true, t: 1, note: '', used: at - 7200, stopped: { k: 'five_hour', at: at - 7200, resets: at + 3600 }, windows: { five_hour: { pct: 100, resets: at + 3600 } } }])
  const clock = mock.clock(on)
  on('command.register', () => ({ value: { command: 'limits' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('process.run', (_, e) => ({ value: { exitCode: 0, stdout: e.argv.includes('panel-info') ? JSON.stringify({ ...JSON.parse(INFO), clock: '24', cols }) : list, stderr: '' } }))
  on('session.id', () => ({ value: 'one' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.list', () => ({ value: [] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await new Promise(r => setTimeout(r, 50))
  const ui = await $.ui.mount({ plugin: 'limitrelay', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false } } as any)
  expect(await ui.find({ type: 'Text', text: /[┏╺╻┗]/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Codex: 5-hour limit reached .* back .*in 1h 0m/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /last worked/ })).toBeDefined()
  cols = 100
  for (let i = 0; i < 16; i++) await clock.advance(1000)
  await new Promise(r => setTimeout(r, 100))
  expect(await ui.find({ type: 'Text', text: /^[ \d]\d:\d\d:\d\d$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /[┏╺╻┗]/ })).toBeUndefined()
  await ui.unmount()
})

test('speak and picture are on the right; what was said goes into the message box, not to Claude', async ($, on) => {
  const list = JSON.stringify([{ provider: 'claude', label: '', active: true, t: 1, note: '', windows: { five_hour: { pct: 6, resets: 4102444800 } } }])
  const ran: string[][] = []
  const filled: any[] = []
  const clock = mock.clock(on)
  const second = async () => { await clock.advance(1000); await new Promise(r => setTimeout(r, 100)) }
  let now: any = { what: 'Listening', live: true, at: Date.now(), text: '' }
  on('command.register', () => ({ value: { command: 'limits' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('process.run', (_, e) => { const a = e.argv.slice(2); ran.push(a); return { value: { exitCode: 0, stdout: a[1]?.startsWith('--result') ? JSON.stringify(now) : a.includes('panel-info') ? INFO : list, stderr: '' } } })
  on('session.id', () => ({ value: 'chat-one' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.list', () => ({ value: [] }))
  on('prompt.fill', (_, e) => { filled.push(e); return { isFilled: true } as any })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await new Promise(r => setTimeout(r, 50))
  const ui = await $.ui.mount({ plugin: 'limitrelay', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false } } as any)
  expect(await ui.find({ type: 'Button', key: 'picture' })).toBeDefined()
  await ui.press({ key: 'speak' })
  expect(ran.some(a => a.join(' ') === 'speak --toggle --for=chat-one')).toBe(true)
  await second()
  expect(await ui.find({ type: 'Text', text: /● Listening/ })).toBeDefined()
  await ui.press({ key: 'speak' })
  expect(ran.some(a => a.join(' ') === 'speak --toggle')).toBe(true)
  now = { what: '', text: 'add a search box ' }
  await second()
  expect(filled.map(f => [f.text, f.mode])).toEqual([['add a search box ', 'insert']])
  await ui.press({ key: 'refresh' })
  expect(ran.some(a => a.join(' ') === 'refresh --now')).toBe(true)
  await ui.unmount()
})

test('in the full screen speak and picture are icons beside the prompt, not buttons in the panel', async ($, on) => {
  const list = JSON.stringify([{ provider: 'claude', label: '', active: true, t: 1, note: '', windows: { five_hour: { pct: 6, resets: null }, seven_day: { pct: 6, resets: null } } }])
  const ran: string[] = []
  let line = ''
  on('ui.render', { component: 'StatusLine' }, (_, e, next) => { line = e.props.text ?? ''; return next(e) })
  on('command.register', () => ({ value: { command: 'limits' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('process.run', (_, e) => { ran.push(e.argv.slice(2).join(' ')); return { value: { exitCode: 0, stdout: e.argv.includes('panel-info') ? JSON.stringify({ ...JSON.parse(INFO), cols: 176, keys: true }) : list, stderr: '' } } })
  on('session.id', () => ({ value: 'chat-one' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.list', () => ({ value: [] }))
  on('clock.every', () => ({ value: {} }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await new Promise(r => setTimeout(r, 50))
  const viewport = { columns: 176, rows: 42, isFullscreen: true }
  const panel = await $.ui.mount({ plugin: 'limitrelay', component: 'AbovePrompt', surface: 'terminal', viewport, props: { hasSurvey: false } } as any)
  expect(await panel.find({ type: 'Button', key: 'picture' })).toBeUndefined()
  expect(await panel.find({ type: 'Text', text: /not started $/ })).toBeDefined()
  await panel.unmount()
  const status = await $.ui.mount({ plugin: 'limitrelay', component: 'StatusLine', surface: 'terminal', viewport, props: { text: '\x1b[1mClaude 6%\x1b[0m', isManaged: false, isWorking: false, maxRows: 5, columns: 160 } } as any)
  expect(line.length - line.trimStart().length).toBe(149) // moved over to the buttons
  await status.unmount()
  const ui = await $.ui.mount({ plugin: 'limitrelay', component: 'BesidePrompt', surface: 'terminal', viewport, props: { maxColumns: 40, floatRows: 10, floatColumns: 100, isWorking: false } } as any)
  expect(JSON.stringify(await ui.drawn({ in: 'tools' }))).toMatch(/🎤.*📷/)
  expect(JSON.stringify(await ui.drawn({ in: 'tools' }))).toMatch(/F2 +F4/)
  await ui.pointer({ type: 'move', x: 7, y: 0 } as any)
  expect(JSON.stringify(await ui.drawn({ in: 'tools' }))).toMatch(/F4 picture/)
  await ui.pointer({ type: 'down', x: 7, y: 0, button: 'left' } as any)
  await new Promise(r => setTimeout(r, 50))
  expect(ran).toContain('picture --toggle --for=chat-one')
  await ui.unmount()
})

test('the table fits every width, and gives up the reset times and the bars before the names', async () => {
  for (let wide = 52; wide <= 200; wide++) {
    const p = plan(wide, 12, 28)
    expect(5 + 12 + p.name + 2 * (p.bar + 6) + (p.times ? 30 : 0) + 11 <= wide).toBe(true)
    expect(p.name >= 8).toBe(true)
  }
  expect(plan(168, 12, 28)).toEqual({ bar: 12, times: true, name: 28, worked: true })
  expect(plan(84, 12, 28).times).toBe(false)
  expect(plan(52, 12, 28).bar).toBe(0)
})

test('in a low window the panel is two lines, and all of it comes when asked for', async ($, on) => {
  on('command.register', () => ({ value: { command: 'limits' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('process.run', (_, e) => ({ value: { exitCode: 0, stdout: e.argv.includes('panel-info') ? INFO : DATA } }))
  on('session.id', () => ({ value: 'one' }))
  on('env.get', () => ({ value: '/home/me' }))
  on('fs.list', () => ({ value: [] }))
  on('clock.every', () => ({ value: {} }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await new Promise(r => setTimeout(r, 50))
  const ui = await $.ui.mount({ plugin: 'limitrelay', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false }, viewport: { columns: 98, rows: 22, isFullscreen: true } } as any)
  expect(await ui.find({ type: 'Text', text: /91%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /move this work to/ })).toBeUndefined()
  await ui.press({ key: 'whole' })
  expect(await ui.find({ type: 'Text', text: /move this work to/ })).toBeDefined()
  await ui.press({ key: 'fold' })
  expect(await ui.find({ type: 'Text', text: /move this work to/ })).toBeUndefined()
  await ui.unmount()
})
