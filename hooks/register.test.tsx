import { expect, test } from 'claude-code/testing'

const INFO = JSON.stringify({ warn: 70, crit: 90, targets: [{ id: 'codex', name: 'Codex' }] })
const DATA = JSON.stringify([{ provider: 'claude', label: '', t: 1, note: '', windows: { five_hour: { pct: 6, resets: 4102444800 }, seven_day: { pct: 91, resets: 4102444800 } } }])

test('the panel draws limits, opens a row and hides', async ($, on) => {
  on('command.register', () => ({ value: { command: 'limits' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('process.run', (_, e) => ({ value: { exitCode: 0, stdout: e.argv.includes('models') ? 'model  replies' : e.argv.includes('panel-info') ? INFO : e.argv.includes('relay') ? 'Handoff written' : DATA, stderr: '' } }))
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

test('with two accounts the panel says which one this chat uses', async ($, on) => {
  const two = JSON.stringify(['main', 'work'].map(a => ({ provider: 'claude', label: a, account: a, active: a === 'work', t: 1, note: '', windows: { five_hour: { pct: 6, resets: 4102444800 } } })))
  on('command.register', () => ({ value: { command: 'limits' } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('process.run', (_, e) => ({ value: { exitCode: 0, stdout: e.argv.includes('panel-info') ? INFO : two, stderr: '' } }))
  on('clock.every', () => ({ value: {} }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await new Promise(r => setTimeout(r, 50))

  const ui = await $.ui.mount({ plugin: 'limitrelay', component: 'AbovePrompt', surface: 'terminal', props: { hasSurvey: false } } as any)
  expect(await ui.find({ type: 'Text', text: /This chat uses/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^ work $/ })).toBeDefined()
  await ui.unmount()
})
