// A new tab in macOS Terminal's front window: osascript -l JavaScript tab.js <command>. Says "ok", or why it could not.
// Terminal has no command for a new tab, so its own Cmd+T is pressed. That needs the Accessibility permission; without it,
// or when anything is unclear, nothing is typed and the caller opens a window. The command only ever goes to a tab that was not there before.
ObjC.import('AppKit');
ObjC.import('ApplicationServices');
function run([command]) {
  if (!$.AXIsProcessTrusted()) return 'permission';
  const app = $.NSRunningApplication.runningApplicationsWithBundleIdentifier('com.apple.Terminal');
  if (!Number(app.count)) return 'closed';
  const pid = app.objectAtIndex(0).processIdentifier;
  const T = Application('Terminal');
  const front = () => { for (const w of T.windows()) { try { if (w.visible() && !w.miniaturized() && w.tabs.length) return w; } catch (e) { /* a closed one */ } } return null; };
  const ttys = () => { const all = []; for (const w of T.windows()) { try { for (const t of w.tabs()) all.push(t.tty()); } catch (e) { /* a closed one */ } } return all; };
  const press = (code) => { for (const down of [true, false]) { const e = $.CGEventCreateKeyboardEvent(null, code, down); $.CGEventSetFlags(e, $.kCGEventFlagMaskCommand); $.CGEventPostToPid(pid, e); } };
  const inFront = () => { for (let i = 0; i < 20 && $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier !== pid; i++) delay(0.05); return $.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier === pid; };
  if (!front()) return 'no window';
  const old = ttys();
  T.activate();
  if (!inFront()) return 'not in front';
  press(17);
  for (let i = 0; i < 40; i++) {
    delay(0.05);
    const w = front();
    try {
      const t = w && w.selectedTab();
      if (t && t.tty() && !old.includes(t.tty())) { T.doScript(command, { in: t }); return 'ok'; }
    } catch (e) { /* not there yet */ }
  }
  return 'no tab';
}
