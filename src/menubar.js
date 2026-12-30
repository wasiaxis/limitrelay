// The macOS menu bar item. Run by the system's own `osascript -l JavaScript`: nothing to install or compile.
ObjC.import('Cocoa');
ObjC.import('QuartzCore');

const WIDTH = 340;
let ACCENT = [66, 133, 244];
const rgb = (r, g, b, a) => $.NSColor.colorWithSRGBRedGreenBlueAlpha(r / 255, g / 255, b / 255, a === undefined ? 1 : a);
const MARK = { claude: 'Cl', codex: 'GP', antigravity: 'Ag', copilot: 'Cp', deepseek: 'Ds', opencode: 'Oc', cursor: 'Cu' };
const BRAND = { claude: [217, 119, 87], codex: [16, 163, 127], antigravity: [86, 120, 246], copilot: [137, 87, 229], deepseek: [77, 107, 254], opencode: [96, 104, 122], cursor: [72, 78, 92] };

/** Every colour for one theme. Light has darker figures and labels, so that all of it reads on white. */
const palette = (dark) => (dark ? {
  dark, back: rgb(32, 32, 36), ink: rgb(242, 243, 246), soft: rgb(178, 182, 192), faint: rgb(146, 150, 162),
  tile: rgb(255, 255, 255, 0.07), edge: rgb(255, 255, 255, 0), track: rgb(255, 255, 255, 0.16), ok: rgb(58, 208, 118), warn: rgb(250, 168, 40), crit: rgb(255, 98, 98),
  bar: { ok: rgb(58, 208, 118), warn: rgb(250, 168, 40), crit: rgb(255, 98, 98) },
} : {
  dark, back: rgb(244, 246, 251), ink: rgb(17, 20, 28), soft: rgb(66, 72, 88), faint: rgb(96, 103, 120),
  tile: rgb(255, 255, 255), edge: rgb(30, 45, 90, 0.11), track: rgb(30, 45, 90, 0.13), ok: rgb(10, 128, 66), warn: rgb(168, 94, 0), crit: rgb(200, 30, 40),
  bar: { ok: rgb(28, 184, 98), warn: rgb(240, 150, 16), crit: rgb(232, 62, 68) },
});
let P = palette(true);
const LEVEL = { ok: () => P.ok, warn: () => P.warn, crit: () => P.crit }; // figures
const METER = { ok: () => P.bar.ok, warn: () => P.bar.warn, crit: () => P.bar.crit }; // bars and rings
/** A brand's colour as text or an icon: deeper on white. */
const tone = (c) => (P.dark ? rgb(c[0], c[1], c[2]) : rgb(c[0] * 0.7, c[1] * 0.7, c[2] * 0.7));
const systemDark = () => ObjC.unwrap($.NSUserDefaults.standardUserDefaults.stringForKey('AppleInterfaceStyle')) === 'Dark';

const font = (size, weight) => $.NSFont.systemFontOfSizeWeight(size, weight || 0);
const digits = (size, weight) => $.NSFont.monospacedDigitSystemFontOfSizeWeight(size, weight || 0);
function attrs(f, colour) {
  const d = $.NSMutableDictionary.alloc.init;
  d.setObjectForKey(f, $.NSFontAttributeName);
  d.setObjectForKey(colour, $.NSForegroundColorAttributeName);
  return d;
}
const widthOf = (text, f) => $(text).sizeWithAttributes(attrs(f, $.NSColor.blackColor)).width;
/** Text cut to a width, with … where it was. */
const fit = (text, f, width) => {
  if (widthOf(text, f) <= width) return text;
  let cut = text;
  while (cut && widthOf(`${cut}…`, f) > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
};
const write = (text, x, y, f, colour) => $(text).drawAtPointWithAttributes($.NSMakePoint(x, y), attrs(f, colour));
const writeRight = (text, right, y, f, colour) => write(text, right - widthOf(text, f), y, f, colour);
function rounded(x, y, w, h, r, colour) {
  colour.setFill;
  $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius($.NSMakeRect(x, y, w, h), r, r).fill;
}
/** A circle that is filled as far as there is room left. */
/** The ground of a card: on light, white with a fine edge. */
function plate(x, y, w, h, r) {
  rounded(x, y, w, h, r, P.tile);
  P.edge.setStroke;
  const line = $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius($.NSMakeRect(x + 0.5, y + 0.5, w - 1, h - 1), r, r);
  line.lineWidth = 1;
  line.stroke;
}
function ring(cx, cy, radius, line, left, colour) {
  const arc = (to, c) => {
    const p = $.NSBezierPath.bezierPath;
    p.appendBezierPathWithArcWithCenterRadiusStartAngleEndAngleClockwise($.NSMakePoint(cx, cy), radius, 90, 90 - to, true);
    p.lineWidth = line;
    p.lineCapStyle = 1; // round
    c.setStroke;
    p.stroke;
  };
  arc(359.9, P.track);
  if (left > 0) arc(Math.min(359.9, left * 3.6), colour);
}

function picture(width, height, draw) {
  const image = $.NSImage.alloc.initWithSize($.NSMakeSize(width, height));
  image.lockFocus;
  draw();
  image.unlockFocus;
  return image;
}

const PINK = [232, 90, 150];
const PILL = 84;
const asks = (v) => v.look.links === 'shown' && Boolean(v.links.support);
const header = (v, width = WIDTH) => picture(width, 62, () => {
  const colour = METER[v.level]();
  ring(34, 31, 19, 5, v.left === null ? 0 : v.left, colour);
  const mid = v.left === null ? '–' : String(v.left);
  write(mid, 34 - widthOf(mid, digits(13, 0.4)) / 2, 23, digits(13, 0.4), P.ink);
  write('LimitRelay', 66, 32, font(16, 0.4), P.ink);
  write(v.look.figures === 'used' ? 'used' : 'room left', 72 + widthOf('LimitRelay', font(16, 0.4)), 33, font(10), P.faint);
  if (asks(v)) {
    // a soft pink pill: a heart and a word, out of the way of the figures
    rounded(width - PILL - 14, 31, PILL, 23, 11.5, rgb(...PINK, 0.16));
    write('♥', width - PILL - 2, 35.5, font(12.5, 0.4), rgb(...PINK));
    write('Sponsor', width - PILL + 13, 36, font(11.5, 0.3), rgb(...PINK));
  }
  const said = v.summary || 'Waiting for the first reading';
  // when both halves do not fit, keep the one that is about to matter
  const short = widthOf(said, font(11)) > width - 82 ? said.split('  ·  ').pop() : said;
  write(fit(short, font(11), width - 82), 66, 14, font(11), P.soft);
});

const NEW = [52, 199, 120];
const CARD = { w: 344, h: 156 };
const releasePage = (v) => `https://github.com/wasiaxis/limitrelay/releases/tag/v${v.update}`;
/** The card that says a new version is out. Its buttons are laid over the shapes drawn here. */
const updateCard = (v, icon) => picture(CARD.w, CARD.h, () => {
  rounded(0, 0, CARD.w, CARD.h, 16, P.back);
  [NEW, [245, 166, 35], PINK].forEach((c, n) => rounded(20 + n * 24, CARD.h - 13, 18, 3, 1.5, rgb(...c)));
  if (icon) icon.drawInRect($.NSMakeRect(20, 72, 52, 52));
  write(`LimitRelay ${v.update} is ready`, 86, 102, font(15, 0.4), P.ink);
  write(`You have ${v.current}. Your settings are kept.`, 86, 83, font(11), P.soft);
  rounded(20, 20, 148, 34, 10, rgb(...NEW));
  write('⬆  Update now', 94 - widthOf('⬆  Update now', font(12.5, 0.4)) / 2, 29, font(12.5, 0.4), $.NSColor.whiteColor);
  rounded(176, 20, 72, 34, 10, P.track.colorWithAlphaComponent(P.dark ? 0.14 : 0.1));
  write('Later', 212 - widthOf('Later', font(12.5, 0.3)) / 2, 29, font(12.5, 0.3), P.ink);
  writeRight("What's new", CARD.w - 20, 29, font(11.5, 0.3), P.soft);
});
/** Where the three buttons are, in the card. */
const CARD_BUTTONS = [['updateNow:', 20, 20, 148], ['updateLater:', 176, 20, 72], ['updateNotes:', CARD.w - 92, 20, 76]];

const cardHeight = (i) => 36 + i.windows.length * 18;
const card = (i) => picture(WIDTH, cardHeight(i), () => {
  const h = cardHeight(i);
  plate(8, 3, WIDTH - 16, h - 6, 10);
  const brand = BRAND[i.provider] || [120, 120, 130];
  rounded(18, h - 29, 20, 20, 6, rgb(brand[0], brand[1], brand[2]));
  const initial = MARK[i.provider] || i.name.slice(0, 2);
  write(initial, 28 - widthOf(initial, font(11, 0.5)) / 2, h - 26, font(11, 0.5), $.NSColor.whiteColor);
  write(i.name, 46, h - 27, font(13, 0.3), P.ink);
  // an old figure says how old, so that it is not taken for now
  if (i.old) write(i.old, 52 + widthOf(i.name, font(13, 0.3)), h - 26, font(10), P.faint);
  writeRight(`${i.left}%`, WIDTH - 18, h - 29, digits(17, 0.5), LEVEL[i.level]());
  i.windows.forEach((w, n) => {
    const y = h - 47 - n * 18;
    write(w.tag, 46, y, font(10), P.soft);
    rounded(96, y + 4, 112, 6, 3, P.track);
    if (w.left > 0) rounded(96, y + 4, Math.max(6, (112 * w.left) / 100), 6, 3, METER[w.level]());
    // where an even pace would have brought the bar by now
    if (w.mark !== null && w.mark !== undefined) rounded(95 + (112 * w.mark) / 100, y + 2, 2, 10, 1, P.ink);
    write(`${w.left}%`, 216, y, digits(10, 0.2), P.ink);
    if (w.out) writeRight(`out in ${w.out}`, WIDTH - 18, y, digits(10, 0.3), LEVEL.warn());
    else writeRight(w.resets ? `↻ ${w.resets}` : '', WIDTH - 18, y, digits(10), P.soft);
  });
});

/** One line for an AI, for the compact layout. */
const line = (i) => picture(WIDTH, 34, () => {
  plate(8, 2, WIDTH - 16, 30, 9);
  const brand = BRAND[i.provider] || [120, 120, 130];
  rounded(16, 8, 18, 18, 5, rgb(brand[0], brand[1], brand[2]));
  const initial = MARK[i.provider] || i.name.slice(0, 2);
  write(initial, 25 - widthOf(initial, font(10, 0.5)) / 2, 11, font(10, 0.5), $.NSColor.whiteColor);
  const whole = widthOf(i.name, font(12, 0.3)) > 190 ? i.name.replace(' · Codex', '') : i.name;
  write(fit(whole, font(12, 0.3), 190), 42, 10, font(12, 0.3), P.ink);
  rounded(238, 14, 42, 6, 3, P.track);
  if (i.left > 0) rounded(238, 14, Math.max(6, (42 * i.left) / 100), 6, 3, METER[i.level]());
  writeRight(`${i.left}%`, WIDTH - 16, 9, digits(13, 0.5), LEVEL[i.level]());
});

/** A battery filled as far as there is room left. */
const battery = (v) => picture(24, 14, () => {
  rounded(0, 1, 21, 12, 3.5, rgb(128, 128, 128, 0.45));
  rounded(21.5, 5, 2, 4, 1, rgb(128, 128, 128, 0.45));
  if (v.left > 0) rounded(2, 3, Math.max(3, (17 * v.left) / 100), 8, 2, METER[v.level]());
});
/** The AI's own mark, so that it is clear whose figure this is. */
const badge = (v) => picture(18, 16, () => {
  const c = BRAND[v.bar && v.bar.provider] || ACCENT;
  rounded(0, 0, 18, 16, 4.5, rgb(c[0], c[1], c[2]));
  const mark = (v.bar && MARK[v.bar.provider]) || '◆';
  write(mark, 9 - widthOf(mark, font(10, 0.5)) / 2, 2, font(10, 0.5), $.NSColor.whiteColor);
});
const dot = (v) => picture(10, 10, () => rounded(0, 0, 10, 10, 5, LEVEL[v.level]()));
/** One small line for each limit: its short name, a meter and what is left. */
const meters = (v, ink) => {
  const limits = v.bar.limits.slice(0, 2);
  const row = limits.length > 1 ? 10 : 12;
  return picture(80, 20, () => limits.forEach((w, n) => {
    const y = limits.length > 1 ? 10 - n * row : 4;
    if (!n) {
      const c = BRAND[v.bar.provider] || [120, 120, 130];
      rounded(0, 2, 17, 16, 4.5, rgb(c[0], c[1], c[2]));
      const mark = MARK[v.bar.provider] || '◆';
      write(mark, 8.5 - widthOf(mark, font(10, 0.5)) / 2, 4, font(10, 0.5), $.NSColor.whiteColor);
    }
    write(w.short, 34 - widthOf(w.short, font(8.5, 0.4)), y, font(8.5, 0.4), ink.colorWithAlphaComponent(0.7));
    rounded(37, y + 3, 24, 4, 2, ink.colorWithAlphaComponent(0.25));
    if (w.left > 0) rounded(37, y + 3, Math.max(4, (24 * w.left) / 100), 4, 2, METER[w.level]());
    writeRight(String(w.left), 79, y, digits(9, 0.4), ink);
  }));
};
const ICONS = { ring: (v) => gauge(v), battery, badge, dot };

/** © year, maker and version, at the foot of the drop-down. */
const foot = (v, width = WIDTH) => picture(width, 22, () => write(v.credit, (width - widthOf(v.credit, font(10))) / 2, 5, font(10), P.faint));

/** The little gauge in the menu bar itself. */
const gauge = (v) => picture(18, 18, () => ring(9, 9, 6.5, 3, v.left === null ? 0 : v.left, METER[v.level]()));

/** Half a width each: a big number with its bar, or a dial. */
const HALF = 162;
const soonest = (i) => (i.windows.find((w) => w.left === i.left) || {}).resets;
const stat = (i) => picture(HALF, 84, () => {
  plate(3, 3, HALF - 6, 78, 11);
  const brand = BRAND[i.provider] || [120, 120, 130];
  rounded(12, 56, 18, 18, 5, rgb(brand[0], brand[1], brand[2]));
  const initial = MARK[i.provider] || i.name.slice(0, 2);
  write(initial, 21 - widthOf(initial, font(10, 0.5)) / 2, 59, font(10, 0.5), $.NSColor.whiteColor);
  write(fit(i.name, font(11, 0.3), HALF - 46), 36, 58, font(11, 0.3), P.ink);
  write(`${i.left}%`, 12, 24, digits(22, 0.5), LEVEL[i.level]());
  writeRight(soonest(i) ? `↻ ${soonest(i)}` : '', HALF - 12, 28, digits(10), P.soft);
  rounded(12, 13, HALF - 24, 6, 3, P.track);
  if (i.left > 0) rounded(12, 13, Math.max(6, ((HALF - 24) * i.left) / 100), 6, 3, METER[i.level]());
});
const dial = (i) => picture(HALF, 128, () => {
  plate(3, 3, HALF - 6, 122, 11);
  ring(HALF / 2, 80, 30, 7, i.left, METER[i.level]());
  const mid = `${i.left}%`;
  write(mid, HALF / 2 - widthOf(mid, digits(15, 0.5)) / 2, 71, digits(15, 0.5), P.ink);
  const centred = (words, y, f, colour) => { const t = fit(words, f, HALF - 18); write(t, HALF / 2 - widthOf(t, f) / 2, y, f, colour); };
  centred(i.name, 25, font(11, 0.3), P.ink);
  centred(soonest(i) ? `↻ ${soonest(i)}` : ' ', 10, digits(10), P.soft);
});

/** The links in one row, each an icon with a word under it. */
const LINKS = [['support', 'heart.fill', 'Support', [235, 72, 140]], ['star', 'star.fill', 'Star', [240, 180, 30]], ['feedback', 'face.smiling', 'Feedback', [160, 110, 240]], ['site', 'globe', 'WasiAxis', [70, 140, 250]], ['whatsapp', 'message.fill', 'WhatsApp', [37, 190, 100]]];

const appName = (a) => (a.tool === 'codex' ? 'ChatGPT · Codex' : a.name);
const word = (w) => w[0].toUpperCase() + w.slice(1);
const SETTINGS = [['clock', 'Clock and calendar', 'clock'], ['tools', 'Focus and tasks', 'timer'], ['figures', 'Figures show', 'percent'], ['theme', 'Theme', 'circle.lefthalf.filled'], ['accent', 'Colour', 'paintpalette'], ['layout', 'Layout', 'rectangle.3.group'],
  ['order', 'Card order', 'arrow.up.arrow.down'], ['links', 'Links row', 'link'], ['accounts', 'Accounts shown', 'person.2'],
  ['border', 'Moving border', 'sparkles']];
const BESIDE = [['icon', 'Icon', 'menubar.rectangle'], ['text', 'Text', 'textformat']];

// ---- the pages behind a row. Each draws itself from the latest figures, so a change shows where it was made.
const offered = (o) => (o === 'always' ? 'Always' : o === 'never' ? 'Never' : `At ${o}% used`);
const offerPage = { title: 'Offer to switch', rows: (v) => [50, 70, 80, 90, 'always', 'never']
  .map((o) => ({ title: offered(o), on: v.offer === o, run: ['offer', String(o)] })) };
// other computers, used from this one: for supporters
const pcsPage = { title: 'Computers', rows: (v) => (v.pcs || []).map((c) => ({ title: c.name, sub: 'Use it from here', icon: 'desktopcomputer', run: ['behind', `pc ${c.id}`] })).concat([
  { title: (v.pcs || []).length ? 'All computers, or add one…' : 'Add a computer…', sub: 'Its screen in a window, with your mouse and keyboard', icon: 'plus.circle', run: ['behind', 'pc'] },
  { title: 'Let another PC use this one…', sub: 'Shows a line of words to type there', icon: 'rectangle.connected.to.line.below', run: ['terminal', ' pc share'] },
]) };
// what supporters get: an open one is used, a locked one says what it is and how to ask for it
const supporterPage = { title: 'For supporters', rows: (v) => (v.supporters.on ? [] : [
  { title: v.supporters.left ? 'One step left: the app file…' : 'I have a key…', sub: v.supporters.left ? 'Your key is in' : 'Put it in here, and everything opens', icon: 'key', run: ['behind', 'unlock key'] },
  { title: 'How to pay', sub: 'Bank details to copy, and where to send the receipt', icon: 'creditcard', run: ['behind', 'unlock pay'] },
]).concat(v.supporters.items.map((o) => ({ title: o.title, sub: o.does, icon: o.locked ? 'lock.fill' : 'checkmark.circle.fill',
  run: o.locked ? ['behind', `unlock ${o.id}`] : o.id === 'pc' ? ['page', pcsPage] : ['terminal', ' remote'] }))) };
let CHECKING = false; // while GitHub is being asked
let READING = false; // while the limits are being read
const settingsPage = { title: 'Settings', rows: (v) => [
  { title: `Offer to switch:  ${offered(v.offer)}`, icon: 'arrow.left.arrow.right', more: true, run: ['page', offerPage] },
  { title: 'Start at login', icon: 'power', on: v.atLogin, run: ['login'] },
  { title: 'Refresh now', icon: 'arrow.clockwise', run: ['refresh'] },
  { title: v.version.title, sub: CHECKING ? 'Asking GitHub…' : v.version.sub, icon: 'arrow.down.circle', run: v.version.ready ? ['terminal', ' update --close'] : ['check'] },
  { title: 'Control from your phone', sub: 'See and answer your open chats, anywhere', icon: 'iphone', run: ['terminal', ' remote'] },
  { title: 'Listen', sub: 'Language, voice and speed of answers read aloud', icon: 'speaker.wave.2', run: ['behind', 'listen settings'] },
  ...(v.pcs ? [{ title: 'Computers', sub: 'Use your other PCs from here', icon: 'desktopcomputer', more: true, run: ['page', pcsPage] }] : []),
  { title: 'For supporters', sub: v.supporters.sub, icon: v.supporters.on ? 'heart.fill' : 'lock.fill', more: true, run: ['page', supporterPage] },
  { title: 'Restart the widget', sub: 'If something looks wrong or stuck', icon: 'arrow.triangle.2.circlepath', run: ['behind', 'restart'] },
  { title: 'Quit LimitRelay', icon: 'xmark.circle', run: ['quit'] },
] };
const LAYOUTS = { tall: 'rectangle.portrait', wide: 'rectangle', compact: 'list.bullet', tiles: 'square.grid.2x2', rings: 'circle.grid.2x2', mini: 'minus.rectangle' };
const choicePage = ([key, title, icon]) => ({ title, rows: (v) => v.choices[key].map((c) => ({
  title: word(c), on: v.look[key] === c, run: ['set', [key, c]],
  icon: key === 'accent' ? 'circle.fill' : key === 'layout' ? LAYOUTS[c] : null, tint: key === 'accent' ? v.accents[c] : null,
})).concat(key !== 'accent' ? [] : [v.choices.accent.includes(v.look.accent)
  ? { title: 'Custom colour code…', icon: 'eyedropper', run: ['behind', 'color'] }
  : { title: `Custom:  ${v.look.accent}`, icon: 'circle.fill', tint: v.look.rgb, on: true, run: ['behind', 'color'] }]) });
/** The last 24 hours and 7 days of one account, a bar for each. Heights are how much was used. */
const chart = (c, width, warn, crit) => picture(width, 84, () => {
  plate(8, 3, width - 16, 78, 10);
  write(fit(c.name, font(12, 0.3), width - 110), 18, 62, font(12, 0.3), P.ink);
  const bars = (values, x, wide, words) => {
    const step = wide / values.length;
    values.forEach((v, n) => {
      const has = v !== null && v !== undefined;
      const tall = has ? Math.max(2, (34 * v) / 100) : 2;
      rounded(x + n * step, 22, Math.max(2, step - 2), tall, 1.5, has ? METER[v >= crit ? 'crit' : v >= warn ? 'warn' : 'ok']() : P.track);
    });
    write(words, x, 8, font(9.5), P.faint);
  };
  const short = Math.round((width - 52) * 0.68);
  bars(c.day, 18, short, 'last 24 hours');
  bars(c.week, 34 + short, width - 52 - short, 'last 7 days');
  const peak = Math.max(...c.day.filter((v) => v !== null), 0);
  if (c.day.some((v) => v !== null)) writeRight(`peak ${Math.round(peak)}%`, width - 18, 62, digits(10), P.soft);
});
const historyPage = {
  title: 'History and usage', single: true, rows: (v) => {
    const charted = v.items.filter((i) => (i.day || []).some((n) => n !== null));
    const u = v.usage || {};
    const line = (r) => ({ title: r.title, sub: r.sub, plain: true });
    return (charted.length ? charted.map((i) => ({ chart: { name: i.name.replace('  ✓', ''), day: i.day, week: i.week } })) : [{ title: 'The charts fill in as you use your AIs', plain: true }])
      .concat(!u.ready ? [{ head: 'Usage' }, { title: 'Counting the last 7 days…', plain: true }]
        : [{ head: `Projects, last 7 days · ${u.total} tokens` }].concat((u.projects || []).map(line))
          .concat((u.accounts || []).length ? [{ head: 'Claude accounts, chats active this week' }].concat(u.accounts.map(line)) : []));
  },
};
// ---- the clock at the top of the drop-down, and the calendar behind its date
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CLOCK_HIGH = 72;
// the focus timer, as last read
let running = null;
const secondsLeft = (f) => Math.max(0, f.paused ? f.left : f.until - Date.now() / 1000);
let counting = null; // the figure on the timer bar
const leftWords = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** The time as the system writes it, so a 24-hour Mac gets 24 hours. */
const timeNow = () => {
  const f = $.NSDateFormatter.alloc.init;
  f.dateStyle = 0;
  f.timeStyle = 1; // short
  return String(ObjC.unwrap(f.stringFromDate($.NSDate.date)));
};
/** A dial with hands, the time beside it, and the date that opens the calendar. */
const clockPicture = (width) => picture(width, CLOCK_HIGH, () => {
  const d = new Date();
  plate(8, 4, width - 16, CLOCK_HIGH - 8, 14);
  const [cx, cy, r] = [44, CLOCK_HIGH / 2, 25];
  rounded(cx - r, cy - r, r * 2, r * 2, r, rgb(...ACCENT, 0.14));
  const hand = (turn, from, to, wide, colour) => {
    const angle = turn * 2 * Math.PI;
    const path = $.NSBezierPath.bezierPath;
    path.moveToPoint($.NSMakePoint(cx + Math.sin(angle) * from, cy + Math.cos(angle) * from));
    path.lineToPoint($.NSMakePoint(cx + Math.sin(angle) * to, cy + Math.cos(angle) * to));
    path.lineWidth = wide;
    path.lineCapStyle = 1; // round
    colour.setStroke;
    path.stroke;
  };
  for (let n = 0; n < 12; n++) hand(n / 12, r - (n % 3 ? 4 : 6), r - 2, n % 3 ? 1 : 2, n % 3 ? P.faint : P.soft);
  hand(((d.getHours() % 12) + d.getMinutes() / 60) / 12, -3, r * 0.5, 3.5, P.ink);
  hand((d.getMinutes() + d.getSeconds() / 60) / 60, -4, r * 0.74, 2.5, P.ink);
  hand(d.getSeconds() / 60, -7, r * 0.8, 1, rgb(...ACCENT));
  rounded(cx - 2.5, cy - 2.5, 5, 5, 2.5, rgb(...ACCENT));
  const said = timeNow();
  const [, digit = said, half = ''] = /^(.*?)\s*([AP]M)$/i.exec(said) || [];
  write(digit, 82, 28, digits(27, 0.35), P.ink);
  if (half) write(half, 86 + widthOf(digit, digits(27, 0.35)), 33, font(12, 0.3), P.soft);
  write(fit(`${DAY[d.getDay()]}, ${d.getDate()} ${MONTH[d.getMonth()]}`, font(13, 0.3), width - 112), 82, 12, font(12.5, 0.3), rgb(...ACCENT));
  writeRight('›', width - 22, 26, font(20, 0.2), P.faint);
});

// months away from this one, on the calendar page
let CAL = 0;
const monthPicture = (width) => {
  const today = new Date();
  const first = new Date(today.getFullYear(), today.getMonth() + CAL, 1);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const start = Number($.NSCalendar.currentCalendar.firstWeekday) - 1; // the system's first day of the week
  const lead = (first.getDay() - start + 7) % 7;
  const weeks = Math.ceil((lead + days) / 7);
  const cell = Math.min(46, (width - 32) / 7);
  const high = 58 + weeks * 32;
  const left = (width - cell * 7) / 2;
  return picture(width, high, () => {
    plate(8, 2, width - 16, high - 4, 14);
    const title = `${MONTH[first.getMonth()]} ${first.getFullYear()}`;
    write(title, width / 2 - widthOf(title, font(14, 0.4)) / 2, high - 28, font(14, 0.4), P.ink);
    const centred = (words, col, y, f, colour) => write(words, left + col * cell + cell / 2 - widthOf(words, f) / 2, y, f, colour);
    for (let n = 0; n < 7; n++) centred(DAY[(start + n) % 7].slice(0, 2), n, high - 48, font(10, 0.3), P.faint);
    for (let n = 0; n < days; n++) {
      const [col, row] = [(lead + n) % 7, Math.floor((lead + n) / 7)];
      const y = high - 78 - row * 32;
      const is = !CAL && n + 1 === today.getDate();
      const weekday = (start + col) % 7;
      if (is) rounded(left + col * cell + cell / 2 - 14, y - 4, 28, 28, 14, rgb(...ACCENT));
      centred(String(n + 1), col, y + 3, digits(12.5, is ? 0.5 : 0.1), is ? $.NSColor.whiteColor : weekday === 0 || weekday === 6 ? P.faint : P.ink);
    }
  });
};
const calendarPage = {
  title: 'Calendar',
  single: true,
  rows: () => {
    const d = new Date();
    // the ISO week: the one that holds this week's Thursday
    const thursday = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7) + 3));
    const week = Math.floor((thursday - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / 604800000) + 1;
    return [{ title: `${DAY[d.getDay()]}, ${d.getDate()} ${MONTH[d.getMonth()]} ${d.getFullYear()}`, plain: true },
      { title: `${timeNow()}  ·  week ${week}`, plain: true },
      { month: true },
      { title: 'Previous month', icon: 'chevron.left', run: ['month', -1] },
      { title: 'Next month', icon: 'chevron.right', run: ['month', 1] },
    ].concat(CAL ? [{ title: 'Back to today', icon: 'calendar', run: ['month', 0] }] : []);
  },
};

const focusPage = { title: 'Focus timer', single: true, rows: (v) => (v.focus
  ? [{ title: `${v.focus.mode === 'break' ? 'Break' : 'Focus'} ${v.focus.paused ? 'paused' : 'running'}: ${leftWords(secondsLeft(v.focus))} left`, plain: true },
    { title: v.focus.paused ? 'Resume' : 'Pause', icon: v.focus.paused ? 'play.circle' : 'pause.circle', run: ['doing', `focus ${v.focus.paused ? 'resume' : 'pause'}`] },
    { title: 'Add 5 minutes', icon: 'plus.circle', run: ['doing', 'focus add 5'] },
    { title: 'Stop the timer', icon: 'stop.circle', run: ['doing', 'focus stop'] }]
  : [{ title: 'Focus for 25 minutes', sub: 'then a 5 minute break', icon: 'timer', run: ['doing', 'focus focus 25'] },
    { title: 'Focus for 50 minutes', icon: 'timer', run: ['doing', 'focus focus 50'] },
    { title: 'Break for 5 minutes', icon: 'cup.and.saucer', run: ['doing', 'focus break 5'] }]) };
const taskPage = (id) => ({ title: 'Task', single: true, rows: (v) => {
  const t = (v.tasks || []).find((x) => x.id === id);
  if (!t) return [];
  return [{ title: t.text, plain: true },
    { title: t.done ? 'Open it again' : 'Mark as done', icon: 'checkmark.circle', run: ['did', `task done ${id}`] },
    { title: 'Give it to an AI…', sub: 'the one with the most room, in a project you pick', icon: 'paperplane', run: ['behind', `task go ${id}`] },
    { title: 'Remove', icon: 'trash', run: ['did', `task remove ${id}`] }];
} });
const tasksPage = { title: 'Tasks', single: true, rows: (v) => [{ title: 'Add a task…', icon: 'plus.circle', run: ['behind', 'task add'] }]
  .concat((v.tasks || []).map((t) => ({ title: t.text, icon: t.done ? 'checkmark.circle.fill' : 'circle', more: true, run: ['page', taskPage(t.id)] })))
  .concat((v.tasks || []).some((t) => t.done) ? [{ title: 'Clear finished tasks', icon: 'trash', run: ['doing', 'task clear'] }] : []) };

const remindPage = { title: 'Tell me when it is back', single: true, rows: (v) => ((v.reminders || []).length
  ? [{ title: 'Pick one for a note when it starts again', plain: true }].concat(v.reminders.map((r) => ({ title: r.title, sub: r.sub, icon: r.on ? 'checkmark.circle.fill' : 'bell', run: ['doing', `remind '${r.key.replace(/'/g, '')}'`] })))
  : [{ title: 'Every limit has room right now', plain: true }]) };
const cardsPage = { title: 'Which cards show', rows: (v) => v.cards.map((c) => ({ title: c.name, icon: c.shown ? 'eye' : 'eye.slash', on: c.shown, run: ['card', c.id] })) };
const green = [46, 184, 98];
// which of the two account lists the card shows; it lasts as long as the widget runs
let TAB = 'desktop';
/** An account's own limits, at the top of its page. */
const usageRows = (u) => (!u ? [] : (u.limits || []).reduce((all, l, n) => all
  .concat(l.group && (!n || u.limits[n - 1].group !== l.group) ? [{ head: l.group }] : [], [{ limit: l }]), [])
  .concat(u.note || u.from ? [{ note: [u.note, (u.limits || []).length ? u.from : ''].filter(Boolean) }] : [], [{ rule: true }]));
const usageFor = (list, tool, name) => { const a = (list || []).find((x) => x.tool === tool); return a && (a.usage || [])[a.names.indexOf(name)]; };

/** What the account card lists: per app or tool, a chip for each account. */
function accountLists(v) {
  const desktop = (v.desktop || []).map((a) => ({
    id: a.id, title: a.title,
    chips: a.profiles.map((p) => ({ words: p.label, use: p.usage, on: p.open, faded: !p.open && !p.ready, state: p.open ? 'live' : p.ready ? 'ready' : 'off', run: ['page', appPage(a, p.name)] })),
  }));
  const terminal = (v.accounts || []).map((a) => ({
    id: a.tool, title: a.tool === 'codex' ? 'ChatGPT' : 'Claude',
    chips: a.names.map((n, i) => {
      // the dot is the account in use now, as on its card; the green edge is where new windows start
      const card = (v.items || []).find((x) => x.id === `${a.tool}|${a.names.length > 1 ? a.labels[i] : ''}`);
      return { words: a.labels[i], use: (a.usage || [])[i], on: n === a.selected, state: card && card.live ? 'live' : '', run: ['page', accountPage(a.tool, n)] };
    }),
  })).concat((v.profiles || []).map((p) => ({
    id: p.tool, title: p.title,
    chips: p.names.map((n) => ({ words: calledOf(p, n) || 'main', use: usageFor([p], p.tool, n), run: ['page', profilePage(p, n)] })),
  })));
  return { desktop, terminal };
}

const desktopPage = {
  title: 'Desktop apps', rows: (v) => (v.desktop || []).flatMap((a) => [{ head: a.title }].concat(a.profiles.map((p) => ({
    title: p.label, icon: p.open ? 'circle.fill' : 'circle', tint: p.open ? green : null, more: true, run: ['page', appPage(a, p.name)],
    sub: [p.open ? 'Open now' : p.ready ? 'Signed in' : 'Not signed in yet', p.email].filter(Boolean).join('  ·  '), lines: (p.usage || {}).lines,
  })), [{ title: `Add ${/^[AEIOU]/.test(a.title) ? 'an' : 'a'} ${a.title} account…`, icon: 'plus.circle', run: ['behind', `app ${a.id} - add`] }]))
    .concat((v.missing || []).length ? [{ head: 'Not found on this computer' }] : [], (v.missing || []).map((a) => ({ title: `Get ${a.title}`, icon: 'arrow.down.circle', run: ['visit', a.url] }))),
};
// the two kinds of account are kept apart, on two pages of the same shape
const terminalPage = {
  title: 'Terminal accounts', rows: (v) => (v.accounts || []).flatMap((a) => [{ head: appName(a) }]
    .concat(a.names.map((n, i) => ({
      title: a.labels[i], icon: n === a.selected ? 'checkmark.circle.fill' : 'circle', tint: n === a.selected ? green : null, more: true, run: ['page', accountPage(a.tool, n)],
      sub: [n === a.selected ? 'In use' : '', (a.emails || [])[i] || 'Click to manage'].filter(Boolean).join('  ·  '), lines: ((a.usage || [])[i] || {}).lines,
    })))
    .concat([{ title: `Add a ${appName(a)} account…`, icon: 'plus.circle', run: ['behind', `add ${a.tool}`] }]))
    .concat((v.profiles || []).flatMap((p) => [{ head: p.title }]
      .concat(p.names.map((n) => ({ title: calledOf(p, n) || 'Your usual login', lines: (usageFor([p], p.tool, n) || {}).lines, icon: 'circle', more: true, run: ['page', profilePage(p, n)] })))
      .concat([p.more === false ? { title: 'Sign in with another account…', icon: 'plus.circle', run: ['behind', `profile ${p.tool} main switch`] } : { title: `Add ${/^[aeiou]/i.test(p.title) ? 'an' : 'a'} ${p.title} account…`, icon: 'plus.circle', run: ['behind', `profile ${p.tool} - add`] }]))),
};
const calledOf = (p, name) => (p.labels || [])[p.names.indexOf(name)] || (name === 'main' ? '' : name);
const changes = (tool, name) => [
  { title: 'Rename…', icon: 'pencil', run: ['behind', `change ${tool} ${name} rename`] },
  { title: 'Sign in again…', icon: 'arrow.clockwise', run: ['behind', `change ${tool} ${name} signin`] },
  name === 'main' ? { title: 'Sign out…', icon: 'xmark.circle', run: ['behind', `change ${tool} ${name} signout`] } : { title: 'Remove…', icon: 'trash', run: ['behind', `change ${tool} ${name} remove`] },
];
const appPage = (app, name) => ({
  title: `${app.title} · ${(app.profiles.find((p) => p.name === name) || { label: name }).label}`, single: true, rows: (v) => {
    const a = (v.desktop || []).find((x) => x.id === app.id) || app;
    const one = a.profiles.find((p) => p.name === name) || {};
    const id = `${a.id} ${name}`;
    // an account shared with the terminal is renamed and signed in there, for both
    const own = a.tool ? changes(a.tool, name)
      : [{ title: 'Rename…', icon: 'pencil', run: ['behind', `app ${id} rename`] }].concat(name === 'main' ? ((v.profiles || []).some((p) => p.tool === a.id && p.app) ? [
        { title: 'Sign in with another account…', icon: 'person.2', run: ['behind', `profile ${a.id} main switch`] }, { title: 'Sign out…', icon: 'xmark.circle', run: ['behind', `profile ${a.id} main logout`] }] : []) : [ { title: 'Remove…', icon: 'trash', run: ['behind', `app ${id} remove`] }]);
    return usageRows(one.usage).concat([{ title: one.ready || one.open ? 'Open its window' : 'Open its window and sign in…', icon: 'macwindow', run: ['behind', `app ${id}`] }])
      .concat(own, [{ title: 'Add another account…', icon: 'plus.circle', run: ['behind', `app ${a.id} - add`] }]);
  },
});
const profilePage = (p, name) => {
  const id = `${p.tool} ${name}`;
  return {
    title: `${p.title} · ${calledOf(p, name) || 'your usual login'}`, single: true, rows: (v) => usageRows(usageFor(v.profiles, p.tool, name)).concat([
      { title: 'Open a window with it', icon: 'macwindow', run: ['behind', `profile ${id} open`] },
    ]).concat(p.more === false ? [
      { title: 'Sign in with another account…', icon: 'person.2', run: ['behind', `profile ${id} switch`] }, { title: 'Sign out…', icon: 'xmark.circle', run: ['behind', `profile ${id} logout`] },
    ] : [{ title: 'Sign in…', icon: 'arrow.clockwise', run: ['behind', `profile ${id} login`] }])
      .concat([{ title: 'Rename…', icon: 'pencil', run: ['behind', `profile ${id} rename`] }])
      .concat(name === 'main' ? [] : [{ title: 'Remove…', icon: 'trash', run: ['behind', `profile ${id} remove`] }]),
  };
};
/** Every AI and its accounts: a click changes over. */
const switchPage = {
  title: 'Switch account', rows: (v) => (v.switcher || []).flatMap((g) => [{ head: g.title }].concat(g.rows.map((r) => ({
    title: r.title, sub: r.sub, icon: r.add ? 'plus.circle' : r.on ? 'checkmark.circle.fill' : 'circle', tint: r.on ? green : null, run: r.on ? ['back'] : ['behind', r.run],
  })))),
};
const everyAccountPage = {
  title: 'Accounts', rows: (v) => ((v.accounts || []).length ? [{ title: 'Terminal', icon: 'terminal', more: true, sub: 'Claude, ChatGPT and others on the command line', run: ['page', terminalPage] }] : [])
    .concat((v.desktop || []).length ? [{ title: 'Desktop apps', icon: 'desktopcomputer', more: true, sub: 'The Claude, ChatGPT and Antigravity windows', run: ['page', desktopPage] }] : []),
};
const figurePage = { title: 'Whose figure', rows: (v) => [['in use', 'The chat in use'], ['lowest', 'Least room'], ['highest', 'Most room']].concat(v.cards.map((c) => [c.id, c.name]))
  .map(([id, title]) => ({ title, on: v.look.shows === id, run: ['shows', id] })) };
const barPage = { title: 'Menu bar item', rows: (v) => BESIDE.map((s) => ({ title: `${s[1]}:  ${word(v.look[s[0]])}`, icon: s[2], more: true, run: ['page', choicePage(s)] }))
  .concat([{ title: 'Whose figure', icon: 'gauge', more: true, run: ['page', figurePage] }]) };
const customizePage = { title: 'Customize', rows: (v) => SETTINGS.map((s) => ({ title: `${s[1]}:  ${word(v.look[s[0]])}`, icon: s[2], more: true, run: ['page', choicePage(s)] })).concat([
  { title: 'Menu bar item', icon: 'menubar.rectangle', more: true, run: ['page', barPage] },
  { title: 'Which cards show', icon: 'square.grid.2x2', more: true, run: ['page', cardsPage] },
  { title: 'Put everything back', icon: 'arrow.uturn.backward', run: ['reset'] },
]) };
const accountPage = (tool, name) => ({
  title: 'Account', single: true, named: (v) => { const a = v.accounts.find((x) => x.tool === tool); return a && `${appName(a)} · ${a.labels[a.names.indexOf(name)]}`; }, rows: (v) => {
    const a = v.accounts.find((x) => x.tool === tool);
    const id = `${tool} ${name}`; // tool and account names hold only letters, digits, - and _
    return usageRows(usageFor(v.accounts, tool, name)).concat([
      { title: 'Open a window with it…', icon: 'macwindow', run: ['behind', `open ${id}`] },
      a.selected === name ? { title: 'In use for new windows', icon: 'checkmark.circle', on: true, run: ['back'] } : { title: 'Switch to it', icon: 'arrow.left.arrow.right', run: ['behind', `switch ${id}`] },
      { title: 'Always use for a project…', icon: 'pin', run: ['behind', `pin ${id}`] },
    ]).concat(changes(tool, name));
  },
});

/**
 * The whole drop-down as one view: pictures, rows that light up, and a clear layer on top that takes the
 * mouse and the keys. `run` is told what was chosen. Returns what the panel needs to size and drive itself.
 */
// the clock on screen, so that its hands can move without drawing everything again
let clock = null;
function build(v, tallest, page, wideAs, tight = 0) {
  if (!page) clock = null;
  running = v.focus;
  // `tight` rises when the drop-down would not fit the screen: first smaller links and rows, then one-line cards
  const mine = v.look;
  ACCENT = mine.rgb;
  const mini = mine.layout === 'mini';
  const compact = mini || mine.layout === 'compact';
  const halves = { tiles: stat, rings: dial }[mine.layout];
  // desktop or terminal, one at a time: the switch decides both the usage cards and the accounts shown
  const lists = page ? {} : accountLists(v);
  const tabs = Object.keys(lists).filter((k) => lists[k].length);
  const shownTab = tabs.includes(TAB) ? TAB : tabs[0];
  // Copilot and DeepSeek have no desktop app here, so they belong to the terminal only
  const apps = (v.desktop || []).map((a) => a.id);
  const items = shownTab === 'desktop' ? v.items.filter((i) => apps.includes(i.id.split('|')[0])) : v.items;
  const size = (i) => (compact ? 34 : cardHeight(i));
  // how it is arranged comes from every card and the longer list, so that switching never changes the width
  const all = v.items;
  const stack = all.reduce((n, i) => n + size(i), 0);
  // tiles sit two to a line, or four when two would not fit the screen
  const longest = tabs.length ? Math.max(...tabs.map((k) => lists[k].length)) : 0;
  const across = 2;
  const columns = page || halves || mine.layout !== 'wide' ? 1 : Math.min(all.length > 6 ? 3 : 2, Math.max(1, all.length));
  // the main actions are always one row of buttons
  const iconRow = !page;
  const width = page ? wideAs : halves ? 16 + HALF * across : WIDTH * columns;
  // each account is a line of its own: its name, and what is used of each limit with when it starts again
  const chipHigh = (c) => (c.use && c.use.short && c.use.short.length ? 36 : 28);
  const accountsAcross = Math.max(1, Math.floor((width - 116) / 200));
  const linesOf = (a) => {
    const chips = a.chips.length > 5 ? a.chips.slice(0, 4).concat([{ words: `+${a.chips.length - 4} more`, run: ['page', shownTab === 'desktop' ? desktopPage : terminalPage] }]) : a.chips;
    const lines = [];
    for (let n = 0; n < chips.length; n += accountsAcross) lines.push(chips.slice(n, n + accountsAcross));
    return lines.map((l) => ({ chips: l, high: Math.max(...l.map(chipHigh)) }));
  };
  const strip = tabs.length ? 68 + lists[shownTab].reduce((sum, a) => sum + linesOf(a).reduce((n, l) => n + l.high + 4, 4), 0) : 0;
  const places = [];
  const targets = [];
  let top = 8;
  const put = (view, x, at, w, h) => places.push([view, x, at, w, h]);
  const image = (img, x, at) => {
    const view = $.NSImageView.alloc.initWithFrame($.NSMakeRect(0, 0, img.size.width, img.size.height));
    view.image = img;
    put(view, x, at, img.size.width, img.size.height);
  };
  const tile = (colour, radius) => {
    const box = $.NSBox.alloc.initWithFrame($.NSMakeRect(0, 0, 10, 10));
    box.boxType = 4;
    box.borderWidth = 0;
    box.borderColor = rgb(...ACCENT);
    box.cornerRadius = radius;
    box.fillColor = colour;
    box.titlePosition = 0;
    return box;
  };
  const text = (words, f, colour, x, at, w) => {
    const l = $.NSTextField.labelWithString(words);
    l.font = f;
    l.textColor = colour;
    l.lineBreakMode = 4; // … at the end
    put(l, x, at, w, 18);
  };
  const symbol = (name, colour, x, at, side) => {
    const img = $.NSImage.imageWithSystemSymbolNameAccessibilityDescription(name, name);
    if (img.isNil()) return;
    const view = $.NSImageView.imageViewWithImage(img);
    view.contentTintColor = colour;
    put(view, x, at, side, side);
  };
  const edged = (box) => {
    box.borderWidth = 1;
    box.borderColor = P.edge;
    return box;
  };
  const separator = () => {
    top += 5;
    put(tile(P.track, 0), 16, top, width - 32, 1);
    top += 6;
  };

  let rows = [];
  if (page) {
    // a page of its own: its name, its choices, and the way back
    text((page.named && page.named(v)) || page.title, font(16, 0.4), P.ink, 18, top + 8, width - 36);
    top += 36;
    separator();
    rows = [{ title: 'Back', icon: 'chevron.left', run: ['back'] }].concat(page.rows(v));
  } else {
    if (mine.clock !== 'hidden') {
      const view = $.NSImageView.alloc.initWithFrame($.NSMakeRect(0, 0, width, CLOCK_HIGH));
      view.image = clockPicture(width);
      put(view, 0, top, width, CLOCK_HIGH);
      clock = { view, width };
      const box = tile(rgb(0, 0, 0, 0), 14);
      put(box, 8, top + 4, width - 16, CLOCK_HIGH - 8);
      targets.push({ box, x: 8, at: top + 4, w: width - 16, h: CLOCK_HIGH - 8, framed: false, fill: rgb(0, 0, 0, 0), hover: rgb(...ACCENT, 0.16), run: ['page', calendarPage], key: 'd' });
      top += CLOCK_HIGH;
    }
    counting = null;
    if (mine.tools !== 'hidden' && v.focus) {
      // the running timer, with its controls
      const f = v.focus;
      put(edged(tile(P.tile, 8)), 8, top, width - 16, 40);
      text(f.paused ? 'Paused' : f.mode === 'break' ? 'Break' : 'Focus', font(12, 0.3), P.soft, 20, top + 12, 52);
      counting = text(leftWords(secondsLeft(f)), digits(19, 0.4), rgb(...ACCENT), 74, top + 7, 70);
      [[f.paused ? 'Resume' : 'Pause', `focus ${f.paused ? 'resume' : 'pause'}`], ['+5 min', 'focus add 5'], ['Stop', 'focus stop']].forEach(([words, command], n) => {
        const x = width - 16 - (3 - n) * 62;
        const box = edged(tile(P.tile, 7));
        put(box, x, top + 7, 58, 26);
        text(words, font(11.5, 0.3), P.ink, x + (58 - widthOf(words, font(11.5, 0.3))) / 2 - 2, top + 12, 56);
        targets.push({ box, x, at: top + 7, w: 58, h: 26, framed: true, fill: P.tile, hover: rgb(...ACCENT, 0.24), run: ['doing', command] });
      });
      top += 46;
    }
    if (mine.tools !== 'hidden') {
      const open = (v.tasks || []).filter((t) => !t.done).length;
      const waiting = (v.reminders || []).filter((r) => r.on).length;
      const three = [['timer', v.focus ? (v.focus.mode === 'break' ? 'Break' : 'Focusing') : 'Focus', focusPage], ['checklist', open ? `Tasks · ${open}` : 'Tasks', tasksPage], [waiting ? 'bell.fill' : 'bell', waiting ? `Alerts · ${waiting}` : 'Alerts', remindPage]];
      const each = (width - 16) / 3;
      three.forEach(([icon, words, next], n) => {
        const x = 8 + n * each + (n ? 1 : 0);
        const box = edged(tile(P.tile, 8));
        put(box, x, top, each - 3, 32);
        symbol(icon, rgb(...ACCENT), x + 10, top + 8, 16);
        text(words, font(12, 0.3), P.ink, x + 32, top + 7, each - 40);
        targets.push({ box, x, at: top, w: each - 3, h: 32, framed: true, fill: P.tile, hover: rgb(...ACCENT, 0.24), run: ['page', next] });
      });
      top += 38;
    }
    image(header(v, width), 0, top);
    const newAt = top + 62;
    if (asks(v)) {
      const box = tile(rgb(0, 0, 0, 0), 11.5);
      put(box, width - PILL - 14, top + 8, PILL, 23);
      targets.push({ box, x: width - PILL - 14, at: top + 8, w: PILL, h: 23, framed: false, fill: rgb(0, 0, 0, 0), hover: rgb(...PINK, 0.2), run: ['visit', v.links.support] });
    }
    top += 62;
    // until it is installed, a new version has its own line under the name
    if (v.update) {
      const box = tile(rgb(...NEW, 0.16), 10);
      put(box, 8, newAt, width - 16, 30);
      text(`⬆  LimitRelay ${v.update} is ready`, font(12, 0.4), rgb(...NEW), 20, newAt + 7, width - 130);
      text('Update now', font(11.5, 0.4), P.ink, width - 94, newAt + 7, 84);
      targets.push({ box, key: 'u', x: 8, at: newAt, w: width - 16, h: 30, framed: false, fill: rgb(...NEW, 0.16), hover: rgb(...NEW, 0.3), run: ['terminal', ' update --close'] });
      top += 36;
    } else if (v.version) {
      // always in sight: read the limits again, and ask for a new version
      const first = 104;
      [['arrow.clockwise', READING ? 'Refreshing…' : 'Refresh', v.read ? `Read ${v.read}` : '', 8, first, ['refresh'], 'r'],
        ['arrow.down.circle', CHECKING ? 'Checking…' : 'Check for updates', CHECKING ? 'Asking GitHub…' : v.version.line || '', 8 + first + 4, width - 20 - first, ['check'], 'u']].forEach(([icon, words, sub, x, w, run, key]) => {
        const box = edged(tile(P.tile, 8));
        put(box, x, top, w, 38);
        symbol(icon, rgb(...ACCENT), x + 9, top + 11, 15);
        text(words, font(11.5, 0.35), P.ink, x + 30, top + 4, w - 32);
        text(sub, font(9.5, 0.2), P.soft, x + 30, top + 19, w - 32);
        targets.push({ box, key, x, at: top, w, h: 38, framed: true, fill: P.tile, hover: rgb(...ACCENT, 0.24), run });
      });
      top += 44;
    }
    if (tabs.length > 1) {
      // two halves of one pill, across the whole drop-down
      const half = (width - 20) / 2;
      image(picture(width - 16, 28, () => rounded(0, 0, width - 16, 28, 14, P.track.colorWithAlphaComponent(P.dark ? 0.1 : 0.08))), 8, top);
      tabs.forEach((k, n) => {
        const on = k === shownTab;
        const x = 10 + n * half;
        const fill = on ? rgb(...ACCENT, 0.28) : rgb(0, 0, 0, 0);
        const box = tile(fill, 12);
        put(box, x, top + 2, half, 24);
        const l = $.NSTextField.labelWithString(k === 'desktop' ? 'Desktop apps' : 'Terminal');
        l.font = font(11.5, on ? 0.4 : 0.2);
        l.textColor = on ? P.ink : P.soft;
        l.alignment = 1;
        put(l, x, top + 6, half, 16);
        targets.push({ box, x, at: top + 2, w: half, h: 24, framed: false, fill, hover: rgb(...ACCENT, 0.24), run: ['tab', k] });
      });
      top += 34;
    }
    // where each layout has room for the dot: by the AI's mark
    const spot = halves ? (mine.layout === 'rings' ? [10, 10] : [25, 7]) : compact ? [29, 5] : [33, 6];
    const mark = (i, x, at) => { if (i.live) put(liveDot(), x + spot[0], at + spot[1], 9, 9); };
    // cards, each into the column that is shortest so far
    const ends = Array(columns).fill(top);
    if (halves) {
      let bottom = top;
      items.forEach((i, n) => {
        const img = halves(i);
        const at = top + Math.floor(n / across) * img.size.height;
        image(img, 8 + (n % across) * HALF, at);
        if (i.other && !i.live) places[places.length - 1][0].alphaValue = 0.55;
        mark(i, 8 + (n % across) * HALF, at);
        bottom = at + img.size.height;
      });
      ends.fill(bottom);
    } else items.forEach((i) => {
      const col = ends.indexOf(Math.min(...ends));
      const img = compact ? line(i) : card(i);
      image(img, col * WIDTH, ends[col]);
      if (i.other && !i.live) places[places.length - 1][0].alphaValue = 0.55;
      mark(i, col * WIDTH, ends[col]);
      ends[col] += img.size.height;
    });
    top = Math.max(...ends);
    separator();
    if (shownTab) {
      const list = lists[shownTab];
      const tall = strip - 4;
      image(picture(width, tall, () => plate(8, 2, width - 16, tall - 4, 10)), 0, top);
      text(shownTab === 'desktop' ? 'Desktop apps' : 'Terminal accounts', font(11, 0.3), P.faint, 18, top + 13, 160);
      // the way to everything else about these accounts
      const manage = tile(rgb(0, 0, 0, 0), 11);
      put(manage, width - 90, top + 11, 72, 22);
      text('Manage  ›', font(11, 0.2), P.soft, width - 82, top + 14, 66);
      targets.push({ box: manage, x: width - 90, at: top + 11, w: 72, h: 22, framed: false, fill: rgb(0, 0, 0, 0), hover: rgb(...ACCENT, 0.24), run: ['page', shownTab === 'desktop' ? desktopPage : terminalPage] });

      const from = 104;
      const wide = (width - from - 12) / accountsAcross;
      let y = top + 40;
      list.forEach((a) => {
        const c = BRAND[a.id] || [120, 120, 130];
        const lines = linesOf(a);
        image(picture(20, 20, () => {
          rounded(0, 0, 20, 20, 6, rgb(c[0], c[1], c[2]));
          const mark = MARK[a.id] || a.title.slice(0, 2);
          write(mark, 10 - widthOf(mark, font(10, 0.5)) / 2, 4, font(10, 0.5), $.NSColor.whiteColor);
        }), 18, y + 5);
        text(a.title, font(12, 0.3), P.ink, 44, y + 7, from - 46);
        lines.forEach((line) => {
          line.chips.forEach((chip, n) => {
            const x = from + n * wide;
            const h = line.high;
            const fill = chip.on ? P.bar.ok.colorWithAlphaComponent(0.16) : P.track.colorWithAlphaComponent(P.dark ? 0.08 : 0.06);
            const edgeOf = chip.on ? P.bar.ok : P.track;
            const box = tile(fill, 9);
            box.borderWidth = 1;
            box.borderColor = edgeOf;
            put(box, x, y, wide - 4, h);
            const said = (chip.use && chip.use.short) || [];
            const sidesAt = said.length ? 78 : wide - 12;
            const lead = chip.state ? 14 : 0;
            if (chip.state) put(stateMark(chip.state), x + 8, y + h / 2 - 5, 9, 9);
            const l = $.NSTextField.labelWithString(chip.words);
            l.font = font(11.5, chip.on ? 0.35 : 0.2);
            l.textColor = chip.on ? P.ok : chip.faded ? P.faint : P.ink;
            l.lineBreakMode = 4;
            put(l, x + 6 + lead, y + h / 2 - 8, sidesAt - lead - 4, 16);
            said.forEach((words, k) => text(words, digits(10), P.soft, x + sidesAt + 4, y + (said.length > 1 ? 3 + k * 15 : 10), wide - sidesAt - 10));
            targets.push({ box, x, at: y, w: wide - 4, h, framed: true, line: edgeOf, fill, hover: rgb(...ACCENT, 0.24), run: chip.run });
          });
          y += line.high + 4;
        });
        y += 4;
      });
      // the key to the marks, drawn with the marks themselves
      let kx = 18;
      const ky = top + tall - 19;
      const key = (mark, words, size) => {
        put(mark, kx, ky + 2, size, 9);
        const w = Math.ceil(widthOf(words, font(10, 0.2))) + 6;
        text(words, font(10, 0.2), P.soft, kx + size + 3, ky - 1, w);
        kx += size + w + 14;
      };
      if (shownTab === 'desktop') {
        key(stateMark('live'), 'Open now', 9);
        key(stateMark('ready'), 'Signed in', 9);
        key(stateMark('off'), 'Not signed in', 9);
      } else {
        key(stateMark('live'), 'In use now', 9);
        const edge_ = tile(P.bar.ok.colorWithAlphaComponent(0.16), 4.5);
        edge_.borderWidth = 1;
        edge_.borderColor = P.bar.ok;
        key(edge_, 'New windows', 16);
        text('Click for options', font(10, 0.2), P.faint, width - 112, ky - 1, 96);
      }
      top += tall;
      separator();
    }
    (v.switches || []).forEach((s) => rows.push({ title: s.title, sub: s.sub, icon: 'arrow.left.arrow.right', run: ['behind', `switch ${s.tool} ${s.account}`] }));
    if ((v.switcher || []).length) rows.push({ title: 'Switch account', icon: 'person.crop.circle', run: ['page', switchPage], more: true });
    if (v.move) rows.push({ title: 'Move work to another AI…', icon: 'arrowshape.turn.up.right', run: ['behind', 'move'] });
    if (v.resume) rows.push({ title: v.resume.title, sub: v.resume.sub, icon: 'clock.arrow.circlepath', run: ['behind', `continue ${v.resume.tool}`] });
    rows.push({ title: 'History and usage', icon: 'chart.bar', run: ['page', historyPage], more: true });
    if (!v.supporters.on) rows.push({ title: v.supporters.title, sub: v.supporters.sub, icon: 'lock.fill', run: v.supporters.left ? ['behind', 'unlock key'] : ['page', supporterPage], more: !v.supporters.left });
    (v.problems || []).forEach((p) => rows.push({ title: `${p.name}: ${p.text}`, icon: 'exclamationmark.triangle.fill', run: ['visit', p.url] }));
    if (v.best) rows.push({ title: `Start work in ${v.best}`, icon: 'play.fill', run: ['terminal', ' go'], key: 's' });
    rows.push({ title: 'Open LimitRelay', icon: 'macwindow', run: ['behind', 'chats'], key: 'o' });
    if ((v.accounts || []).length || (v.desktop || []).length) rows.push({ title: 'Accounts', icon: 'person.2', run: ['page', everyAccountPage], key: 'm', more: true });
    if (v.pcs) rows.push({ title: 'Computers', icon: 'desktopcomputer', run: ['page', pcsPage], more: true });
    rows.push({ title: 'Customize', icon: 'paintpalette', run: ['page', customizePage], key: ',', more: true });
    rows.push({ title: 'Settings', icon: 'gearshape', run: ['page', settingsPage], more: true });
  }

  // the main actions are one row of buttons; anything that needs saying stays a line of its own above it
  if (iconRow) {
    const short = { 'Open LimitRelay': 'Open', Accounts: 'Accounts', Computers: 'PCs', Customize: 'Style', Settings: 'Settings' };
    const few = rows.filter((r) => short[r.title] || r.key === 's' || r.key === 'u');
    const wide = (width - 16) / few.length;
    few.forEach((r, n) => {
      const x = 8 + n * wide + 2;
      const box = edged(tile(P.tile, 8));
      put(box, x, top, wide - 4, 44);
      symbol(r.icon, rgb(...ACCENT), x + (wide - 4) / 2 - 8, top + 7, 16);
      const l = $.NSTextField.labelWithString(short[r.title] || (r.key === 's' ? 'Start' : 'Update'));
      l.font = font(10, 0.2);
      l.textColor = P.ink;
      l.alignment = 1;
      put(l, x, top + 26, wide - 4, 14);
      targets.push({ box, x, at: top, w: wide - 4, h: 44, fill: P.tile, hover: rgb(...ACCENT, 0.24), run: r.run, key: r.key });
    });
    top += 48;
    rows = rows.filter((r) => ['exclamationmark.triangle.fill', 'arrow.left.arrow.right', 'clock.arrow.circlepath', 'arrowshape.turn.up.right', 'person.crop.circle', 'chart.bar', 'lock.fill'].includes(r.icon));
  }
  const per = !page && width > WIDTH ? 2 : 1;
  const single = page && page.single;
  const each = (width - 16) / per;
  rows.forEach((r, n) => {
    const x = 8 + (n % per) * each;
    if (r.head) { // a section's name, not something to press
      text(r.head, font(11, 0.3), P.faint, x + 9, top + 6, each - 18);
      top += 24;
      return;
    }
    if (r.chart) {
      image(chart(r.chart, width, v.warn, v.crit), 0, top);
      top += 84;
      return;
    }
    if (r.rule) { separator(); return; }
    if (r.note) {
      r.note.forEach((words) => { text(words, font(11), P.soft, x + 10, top + 2, width - 36); top += 17; });
      top += 2;
      return;
    }
    if (r.limit) { // one limit of this account: its bar, its figure and its reset
      const l = r.limit;
      image(picture(width, 24, () => {
        write(l.tag, 18, 6, font(11.5, 0.2), P.soft);
        const end = `${l.resets ? `↻ ${l.resets}  ·  ` : ''}${l.at}`;
        const long = width - 122 - 48 - widthOf(end, digits(10.5)) - 26;
        const bar = Math.max(40, Math.min(180, long));
        rounded(78, 9, bar, 7, 3.5, P.track);
        if (l.left > 0) rounded(78, 9, Math.max(7, (bar * l.left) / 100), 7, 3.5, METER[l.level]());
        write(`${l.left}%`, 86 + bar, 5, digits(12.5, 0.45), LEVEL[l.level]());
        writeRight(end, width - 18, 6, digits(10.5), P.soft);
      }), 0, top);
      top += 24;
      return;
    }
    if (r.month) {
      const grid = monthPicture(width);
      image(grid, 0, top);
      top += grid.size.height + 4;
      return;
    }
    if (r.plain) { // to be read, not pressed
      text(r.title, font(12.5, 0.2), P.ink, x + 9, top + 3, each - 18);
      if (r.sub) text(r.sub, font(11), P.faint, x + 9, top + 20, each - 18);
      top += r.sub ? 39 : 26;
      return;
    }
    const more = (r.lines || []).slice(0, 2);
    const tall = (r.sub ? 40 : 28) + more.length * 15 + (more.length && !r.sub ? 2 : 0);
    const box = tile(rgb(0, 0, 0, 0), 7);
    put(box, x, top, each, tall);
    if (r.icon) symbol(r.icon, r.tint ? rgb(...r.tint) : rgb(...ACCENT), x + 9, top + 6, 16);
    text(r.title, font(13), P.ink, x + 34, top + (r.sub ? 3 : 5), each - 74);
    if (r.sub) text(r.sub, font(11), P.faint, x + 34, top + 20, each - 60);
    more.forEach((l, k) => text(l, digits(11), P.soft, x + 34, top + (r.sub ? 35 : 20) + k * 15, each - 60));
    if (r.on) symbol('checkmark', rgb(...ACCENT), x + each - 24, top + 8, 13);
    else if (r.more) symbol('chevron.right', P.faint, x + each - 20, top + 9, 10);
    else if (r.key) text(`⌘${r.key.toUpperCase()}`, font(12), P.faint, x + each - 34, top + 5, 30);
    targets.push({ box, x, at: top, w: each, h: tall, fill: rgb(0, 0, 0, 0), hover: rgb(...ACCENT, 0.24), run: r.run, key: r.key });
    if (n % per === per - 1 || n === rows.length - 1) top += tall + 1;
  });

  if (!page && !mini && mine.links === 'shown' && tight) {
    // one slim line instead of tiles
    separator();
    const wide = (width - 16) / LINKS.length;
    LINKS.forEach(([name, , word, c], n) => {
      const x = 8 + n * wide + 3;
      const box = edged(tile(P.tile, 8));
      put(box, x, top, wide - 6, 24);
      const l = $.NSTextField.labelWithString(name === 'site' ? v.owner : word);
      l.font = font(10.5, 0.3);
      l.textColor = tone(c);
      l.alignment = 1;
      put(l, x, top + 5, wide - 6, 15);
      targets.push({ box, x, at: top, w: wide - 6, h: 24, framed: true, fill: P.tile, hover: rgb(...c, 0.24), run: ['visit', v.links[name]], key: String(n + 1) });
    });
    top += 28;
  } else if (!page && !mini && mine.links === 'shown') {
    separator();
    const wide = (width - 16) / LINKS.length;
    LINKS.forEach(([name, glyph, word, c], n) => {
      const x = 8 + n * wide + 3;
      const box = edged(tile(P.tile, 8));
      put(box, x, top, wide - 6, 48);
      symbol(glyph, tone(c), x + (wide - 6) / 2 - 9, top + 7, 18);
      const l = $.NSTextField.labelWithString(name === 'site' ? v.owner : word);
      l.font = font(10.5, 0.2);
      l.textColor = tone(c);
      l.alignment = 1;
      put(l, x, top + 28, wide - 6, 15);
      targets.push({ box, x, at: top, w: wide - 6, h: 48, fill: P.tile, hover: rgb(...c, 0.24), run: ['visit', v.links[name]], key: String(n + 1) });
    });
    top += 52;
  }
  image(foot(v, width), 0, top);
  top += 26;
  if (!page && tight < 1 && top > tallest) return build(v, tallest, page, wideAs, tight + 1);
  if (single && tight < 2 && top > tallest) {
    const fewer = { ...v, usage: { ...v.usage, projects: (v.usage.projects || []).slice(0, tight ? 2 : 4) }, items: tight ? v.items.slice(0, 4) : v.items };
    return build(fewer, tallest, page, wideAs, tight + 1);
  }
  return { width, height: top, places, targets };
}

/** Puts what `build` made into a view, with the layer for mouse and keys on top. */
function fill(content, built, layer) {
  const { width, height, places, targets } = built;
  places.forEach(([view, x, at, w, h]) => {
    view.frame = $.NSMakeRect(x, height - at - h, w, h);
    content.addSubview(view);
  });
  targets.forEach((t) => { t.y = height - t.at - t.h; });
  if (layer) {
    layer.frame = $.NSMakeRect(0, 0, width, height);
    content.addSubview(layer);
  }
}

/** Takes the colours for the chosen theme, and tells the window, for the parts the system draws. */
function themed(window, theme) {
  P = palette(theme === 'dark' || (theme === 'system' && systemDark()));
  if (window) window.appearance = $.NSAppearance.appearanceNamed(P.dark ? 'NSAppearanceNameDarkAqua' : 'NSAppearanceNameAqua');
}

/**
 * Life on the edge of the drop-down, drawn by the system's own animation so it costs next to nothing.
 * relay: a light running round, as a baton does. code: marching dashes. pulse: breathing in the colour of the
 * figure shown, so amber and red are felt before they are read.
 */
function edge(view, width, height, style, colour) {
  if (style === 'none' || $.NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion) return;
  const box = $.NSMakeRect(0, 0, width, height);
  // Layers are given pictures, never colour values: asking a colour for its CGColor ended this script in testing.
  const sheet = (frame, contents) => {
    const l = $.CALayer.layer;
    l.frame = frame;
    if (contents) l.contents = contents;
    return l;
  };
  /** Nothing but the rounded border, in one colour. */
  const rim = (c) => sheet(box, picture(width, height, () => {
    c.setStroke;
    const line = $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius($.NSMakeRect(1.25, 1.25, width - 2.5, height - 2.5), 13, 13);
    line.lineWidth = 2.5;
    line.stroke;
  }));
  const move = (layer, key, from, to, seconds, back) => {
    const a = $.CABasicAnimation.animationWithKeyPath(key);
    a.fromValue = $.NSNumber.numberWithDouble(from);
    a.toValue = $.NSNumber.numberWithDouble(to);
    a.duration = seconds;
    a.repeatCount = 1e9;
    a.autoreverses = Boolean(back);
    layer.addAnimationForKey(a, key);
  };
  if (style === 'pulse') {
    const l = rim(colour);
    view.layer.addSublayer(l);
    return move(l, 'opacity', 0.1, 1, 1.6, true);
  }
  // a wheel of light, turned behind the border: only what falls on the border is seen
  const side = Math.ceil(Math.hypot(width, height));
  const alpha = style === 'relay' ? (turn) => Math.max(0, 1 - turn * 3) ** 1.5 : (turn) => (Math.floor(turn * 36) % 2 ? 0.1 : 0.85);
  const wheel = picture(side, side, () => {
    for (let deg = 0; deg < 360; deg += 2) {
      const wedge = $.NSBezierPath.bezierPath;
      wedge.moveToPoint($.NSMakePoint(side / 2, side / 2));
      wedge.appendBezierPathWithArcWithCenterRadiusStartAngleEndAngle($.NSMakePoint(side / 2, side / 2), side / 2, deg, deg + 2.12);
      wedge.closePath;
      colour.colorWithAlphaComponent(alpha(deg / 360)).setFill;
      wedge.fill;
    }
  });
  const window_ = sheet(box);
  window_.mask = rim($.NSColor.blackColor);
  const turning = sheet($.NSMakeRect((width - side) / 2, (height - side) / 2, side, side), wheel);
  window_.addSublayer(turning);
  view.layer.addSublayer(window_);
  move(turning, 'transform.rotation.z', 0, style === 'relay' ? 2 * Math.PI : -2 * Math.PI, style === 'relay' ? 5 : 18);
}

/** The dot of an account in use: it breathes, and stays still when macOS is asked to reduce motion. */
function liveDot() {
  const view = $.NSView.alloc.initWithFrame($.NSMakeRect(0, 0, 9, 9));
  view.wantsLayer = true;
  const dot = $.CALayer.layer;
  dot.frame = $.NSMakeRect(0, 0, 9, 9);
  dot.contents = picture(9, 9, () => {
    rounded(0, 0, 9, 9, 4.5, P.back);
    rounded(1.5, 1.5, 6, 6, 3, P.bar.ok);
  });
  view.layer.addSublayer(dot);
  if (!$.NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion) {
    const a = $.CABasicAnimation.animationWithKeyPath('opacity');
    a.fromValue = $.NSNumber.numberWithDouble(1);
    a.toValue = $.NSNumber.numberWithDouble(0.35);
    a.duration = 0.9;
    a.autoreverses = true;
    a.repeatCount = 1e9;
    a.timeOffset = (Date.now() / 1000) % 1.8; // a redraw carries on where the last one was
    dot.addAnimationForKey(a, 'opacity');
  }
  return view;
}

/** A chip's state at a glance: live breathes, signed in is ticked, not signed in is an empty ring. */
function stateMark(state) {
  if (state === 'live') return liveDot();
  const view = $.NSImageView.alloc.initWithFrame($.NSMakeRect(0, 0, 9, 9));
  view.image = picture(9, 9, () => {
    const path = $.NSBezierPath.bezierPath;
    if (state === 'ready') {
      path.moveToPoint($.NSMakePoint(1, 4.6));
      path.lineToPoint($.NSMakePoint(3.6, 2));
      path.lineToPoint($.NSMakePoint(8.2, 7.4));
      P.ok.setStroke;
    } else {
      path.appendBezierPathWithOvalInRect($.NSMakeRect(1.2, 1.2, 6.6, 6.6));
      P.faint.setStroke;
    }
    path.lineWidth = 1.6;
    path.stroke;
  });
  return view;
}

/** Objective-C's yes/no is a signed char on Intel Macs and a bool on Apple silicon, and the wrong one is refused,
 *  so a throwaway class is used to ask which this is. */
function boolType() {
  try {
    ObjC.registerSubclass({ name: 'LimitRelayProbe', superclass: 'NSView', methods: { acceptsFirstResponder: { types: ['bool', []], implementation: () => true } } });
    return 'bool';
  } catch (error) {
    return 'char';
  }
}

function run(argv) {
  const BOOL = boolType();
  const yes = (v) => (BOOL === 'char' ? Number(v) : v);
  const [node, cli, preview] = argv;
  const shell = Application.currentApplication();
  shell.includeStandardAdditions = true;
  const quote = (s) => `'${s.replace(/'/g, "'\\''")}'`;
  let shown = '';
  const read = (more = '') => JSON.parse(shell.doShellScript(`${quote(node)} ${quote(cli)} widget data${more}`, { alteringLineEndings: false }));
  const app = $.NSApplication.sharedApplication;

  const icon = $.NSImage.alloc.initWithContentsOfFile(cli.replace(/bin\/[^/]+$/, 'src/icon.png'));
  if (preview) { // the whole drop-down drawn into a PNG, to check the design
    const v = read();
    if (argv[3] === 'update') {
      themed(null, v.look.theme);
      const card = updateCard({ ...v, update: v.update || '9.9.9' }, icon);
      const rep = $.NSBitmapImageRep.imageRepWithData(card.TIFFRepresentation);
      rep.representationUsingTypeProperties(4, $.NSDictionary.dictionary).writeToFileAtomically(preview, true);
      return 'drawn';
    }
    themed(null, v.look.theme);
    const main = build(v, 2000);
    const behindIt = { history: historyPage, calendar: calendarPage, focus: focusPage, tasks: tasksPage, remind: remindPage, switch: switchPage, settings: settingsPage, pcs: pcsPage, supporters: supporterPage, account: v.accounts[0] && accountPage(v.accounts[0].tool, v.accounts[0].names[0]), terminal: terminalPage, desktop: desktopPage }[argv[3]];
    const built = behindIt ? build(v, 1100, behindIt, main.width) : main;
    const content = $.NSBox.alloc.initWithFrame($.NSMakeRect(0, 0, built.width, built.height));
    content.boxType = 4;
    content.borderWidth = 0;
    content.cornerRadius = 14;
    content.titlePosition = 0;
    content.contentViewMargins = $.NSMakeSize(0, 0);
    content.fillColor = P.back;
    fill(content.contentView, built);
    const rep = content.bitmapImageRepForCachingDisplayInRect(content.bounds);
    content.cacheDisplayInRectToBitmapImageRep(content.bounds, rep);
    rep.representationUsingTypeProperties(4, $.NSDictionary.dictionary).writeToFileAtomically(preview, true);
    return 'drawn';
  }

  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  const item = $.NSStatusBar.systemStatusBar.statusItemWithLength($.NSVariableStatusItemLength);
  let target;
  let panel = null;
  let layer;
  let built;
  let current = -1;
  let closed = 0;
  let v = null;
  let scroller = null;
  let drawnPage;
  let below = 0;
  let stamp = '';
  let ticks = 0;
  const lookFile = () => `${ObjC.unwrap($.NSProcessInfo.processInfo.environment.objectForKey('LIMITRELAY_HOME')) || `${ObjC.unwrap($.NSHomeDirectory())}/.limitrelay`}/look.json`;
  // what was chosen, and the system's own mode: either one changing redraws at once
  const changed = () => `${systemDark()} ${when(lookFile())}`;
  // the files readings are written to: a new reply in a chat shows within a second
  const figures = () => {
    const dir = lookFile().replace(/look\.json$/, '');
    const names = ObjC.deepUnwrap($.NSFileManager.defaultManager.contentsOfDirectoryAtPathError(dir, $())) || [];
    return names.filter((n) => /^(claude.*|rows|antigravity|copilot|accounts|profiles)\.json$/.test(n)).sort().map((n) => `${n}${when(dir + n)}`).join();
  };
  let seen = '';
  const when = (file) => {
    const a = $.NSFileManager.defaultManager.attributesOfItemAtPathError(file, $());
    // to the millisecond: two readings can land in the same second
    return a.isNil() ? '' : String(a.objectForKey($.NSFileModificationDate).timeIntervalSince1970);
  };

  const behind = (words) => shell.doShellScript(`${quote(node)} ${quote(cli)} widget ${words} >/dev/null 2>&1 &`);
  const inTerminal = (words) => {
    const terminal = Application('Terminal');
    terminal.activate();
    terminal.doScript(`${quote(node)} ${quote(cli)}${words}`);
  };

  const close = () => {
    if (!panel) return;
    const gone = panel;
    panel = null;
    closed = Date.now();
    gone.orderOut(null);
    $.NSCursor.arrowCursor.set;
  };
  const light = (at) => {
    current = at < 0 ? -1 : at % built.targets.length;
    built.targets.forEach((t, i) => {
      const framed = t.framed ?? (t.h > 44 || t.h === 44); // the tiles and chips; rows are bare until pointed at
      t.box.fillColor = i === current ? t.hover : t.fill;
      t.box.borderColor = i === current ? rgb(...ACCENT) : (t.line ?? P.edge);
      t.box.borderWidth = i === current ? 1.5 : framed ? 1 : 0;
    });
  };
  const hit = (event) => {
    const p = layer.convertPointFromView(event.locationInWindow, $()); // right when scrolled, too
    return built.targets.findIndex((t) => p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h);
  };

  let pages = []; // where we are, deepest last
  const cli_ = (words) => shell.doShellScript(`${quote(node)} ${quote(cli)} ${words}`);
  const does = {
    visit: (url) => { close(); $.NSWorkspace.sharedWorkspace.openURL($.NSURL.URLWithString(url)); },
    terminal: (words) => { close(); inTerminal(words); },
    behind: (words) => { close(); behind(words); },
    page: (next) => { pages.push(next); draw(); },
    back: () => { pages.pop(); draw(); },
    tab: (which) => { TAB = which; draw(); },
    set: ([key, value]) => {
      // theme, colour, layout and links are drawn from here, so they change before anything is read again
      v.look[key] = value;
      if (key === 'accent') v.look.rgb = v.accents[value];
      beside();
      draw();
      cli_(`widget ${key} ${quote(value)}`);
      if (key === 'order' || key === 'accounts' || key === 'figures') refresh();
      else stamp = changed();
    },
    shows: (id) => { cli_(`widget shows ${quote(id)}`); refresh(); },
    card: (id) => { cli_(`widget card ${quote(id)}`); refresh(); },
    reset: () => { cli_('widget reset'); refresh(); },
    use: (id) => { cli_(`use ${id}`); refresh(); },
    // `widget login` also starts a widget, which answers that one is already running
    login: () => { cli_(`widget ${v.atLogin ? 'logout' : 'login'}`); refresh(); },
    refresh: () => {
      if (READING) return;
      READING = true;
      draw();
      $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.25)); // seen, even when the answer is quick
      READING = false;
      cli_('refresh --behind'); // accounts no chat is using take a few seconds; the panel redraws when they are in
      refresh();
      draw();
    },
    check: () => {
      if (CHECKING) return;
      CHECKING = true;
      draw();
      $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.05)); // shown before the wait
      try { cli_('update --check'); } catch (e) { /* the line says what is known */ }
      CHECKING = false;
      refresh();
      draw();
    },
    offer: (value) => { cli_(`widget offer ${value}`); refresh(); },
    month: (step) => { CAL = step ? CAL + step : 0; draw(); },
    doing: (words) => { cli_(`widget ${words}`); refresh(); },
    did: (words) => { cli_(`widget ${words}`); pages.pop(); refresh(); draw(); },
    quit: () => app.terminate(null),
  };
  const choose = (at) => {
    const [kind, value] = built.targets[at].run;
    does[kind](value);
  };

  /** Puts the page we are on into the panel, under the menu bar item. */
  const draw = () => {
    const frame = item.button.window.frame;
    // an icon pushed out of a full menu bar is on no screen: use the main one
    const on = item.button.window.screen;
    const screen = (on.isNil() ? $.NSScreen.screens.objectAtIndex(0) : on).visibleFrame;
    const page = pages[pages.length - 1];
    themed(panel, v.look.theme);
    // a page behind a row is as wide as the drop-down it came from, so nothing jumps sideways
    const wideAs = page ? build(v, screen.size.height).width : 0;
    built = build(v, screen.size.height, page, wideAs);
    const x = Math.max(screen.origin.x + 8, Math.min(frame.origin.x + frame.size.width / 2 - built.width / 2, screen.origin.x + screen.size.width - built.width - 8));
    const high = Math.min(built.height, screen.size.height - 8);
    // how far down it was scrolled, kept while the same page is drawn again
    if (scroller && drawnPage === page) below = scroller.documentView.frame.size.height - scroller.contentView.bounds.origin.y - scroller.frame.size.height;
    else if (drawnPage !== page) below = 0;
    drawnPage = page;
    scroller = null;
    panel.setFrameDisplay($.NSMakeRect(x, frame.origin.y - high - 4, built.width, high), true);
    // solid, not see-through: what is behind the panel must not decide whether its words can be read
    const back = $.NSBox.alloc.initWithFrame($.NSMakeRect(0, 0, built.width, high));
    back.boxType = 4;
    back.borderWidth = 1;
    back.borderColor = P.track;
    back.cornerRadius = 14;
    back.titlePosition = 0;
    back.contentViewMargins = $.NSMakeSize(0, 0);
    back.fillColor = P.back;
    panel.contentView = back;
    layer = $.LimitRelayLayer.alloc.initWithFrame($.NSMakeRect(0, 0, built.width, built.height));
    const glow = $.NSView.alloc.initWithFrame($.NSMakeRect(0, 0, built.width, high));
    glow.wantsLayer = true;
    back.contentView.addSubview(glow); // added first, so it stays under the layer that takes the clicks
    if (built.height > high) {
      scroller = $.NSScrollView.alloc.initWithFrame($.NSMakeRect(0, 2, built.width, high - 4));
      scroller.drawsBackground = false;
      scroller.hasVerticalScroller = true;
      scroller.scrollerStyle = 1; // over the content, not beside it
      const all = $.NSView.alloc.initWithFrame($.NSMakeRect(0, 0, built.width, built.height));
      fill(all, built, layer);
      scroller.documentView = all;
      back.contentView.addSubview(scroller);
      all.scrollPoint($.NSMakePoint(0, built.height - (high - 4) - below));
    } else fill(back.contentView, built, layer);
    edge(glow, built.width, high, v.look.border, v.look.border === 'pulse' ? METER[v.level]() : rgb(...ACCENT));
    layer.addTrackingArea($.NSTrackingArea.alloc.initWithRectOptionsOwnerUserInfo(layer.bounds, 0x01 | 0x02 | 0x80 | 0x200, target, $()));
    light(-1);
    panel.makeFirstResponder(layer);
  };

  const open = () => {
    if (!v) return;
    pages = [];
    CAL = 0;
    // 128: takes the keys without waiting to be let in front
    panel = $.LimitRelayPanel.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(0, 0, WIDTH, 100), 128, 2, false);
    panel.opaque = false;
    panel.backgroundColor = $.NSColor.clearColor;
    panel.level = 101;
    panel.hasShadow = true;
    panel.collectionBehavior = 1 | 256; // every space, over full screen too
    panel.delegate = target;
    panel.acceptsMouseMovedEvents = true;
    draw();
    // the app has to be the one in front for the pointer to become a hand
    app.activateIgnoringOtherApps(true);
    panel.makeKeyAndOrderFront(null);
    panel.makeFirstResponder(layer);
  };

  /** The item beside the clock, as chosen: an icon, words, or both. */
  const beside = () => {
    const percent = v.left === null ? '–' : `${v.left}%`;
    const limits = (v.bar && v.bar.limits) || [];
    const tight = limits.find((w) => w.left === v.left);
    // drawn into a picture, so the colours have to follow the menu bar, not the chosen theme
    const dark = ObjC.unwrap(item.button.effectiveAppearance.name).includes('Dark');
    const before = P;
    P = palette(dark);
    const bars = v.look.icon === 'bars' && limits.length > 0;
    let words = {
      none: '', percent,
      'limit and percent': tight ? `${tight.short} ${percent}` : percent,
      'both limits': limits.length ? limits.map((w) => `${w.short} ${w.left}%`).join(' · ') : percent,
      'name and percent': `${v.bar ? v.bar.name : 'LimitRelay'} ${percent}`,
    }[v.look.text];
    // the meters already carry the figures: only a name is worth adding
    if (bars) words = v.look.text === 'name and percent' ? v.bar.name : '';
    // a figure with no owner reads as whichever AI one has in mind
    else if (words && v.bar && v.look.icon !== 'badge' && v.look.text !== 'name and percent') words = `${MARK[v.bar.provider] || ''} ${words}`;
    // with neither icon nor words there would be nothing to click
    const icon = bars ? (x) => meters(x, dark ? $.NSColor.whiteColor : $.NSColor.blackColor) : ICONS[v.look.icon === 'bars' ? 'ring' : v.look.icon] || (words ? null : ICONS.ring);
    item.button.image = icon ? icon(v) : $();
    item.button.imagePosition = !icon ? 0 : words ? 2 : 1;
    P = before;
    item.button.font = digits(12, 0.3);
    item.button.title = `${words ? `${icon ? ' ' : ''}${words}` : ''}${v.update ? ' ⬆' : ''}`;
  };

  let notice = null;
  let offered = '';
  const dismiss = () => { if (notice) notice.orderOut(null); notice = null; };
  const putOff = () => { cli_('update --later'); dismiss(); };
  /** The card, in the top corner, without taking the keyboard from what is being typed. */
  const announce = () => {
    if (!v.update || !v.nudge) return dismiss();
    // once for each version, and again when someone asks
    const round = `${v.update} ${v.version.asked}`;
    if (offered === round) return null;
    offered = round;
    dismiss();
    themed(null, v.look.theme);
    const area = $.NSScreen.screens.objectAtIndex(0).visibleFrame;
    notice = $.LimitRelayPanel.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(area.origin.x + area.size.width - CARD.w - 14, area.origin.y + area.size.height - CARD.h - 10, CARD.w, CARD.h), 128, 2, false);
    notice.opaque = false;
    notice.backgroundColor = $.NSColor.clearColor;
    notice.level = 101;
    notice.hasShadow = true;
    notice.collectionBehavior = 1 | 256;
    const face = $.NSImageView.alloc.initWithFrame($.NSMakeRect(0, 0, CARD.w, CARD.h));
    face.image = updateCard(v, icon);
    notice.contentView = face;
    CARD_BUTTONS.forEach(([action, x, y, w]) => {
      const button = $.NSButton.alloc.initWithFrame($.NSMakeRect(x, y, w, 34));
      button.transparent = true;
      button.target = target;
      button.action = action;
      face.addSubview(button);
    });
    notice.orderFrontRegardless;
    return null;
  };

  const refresh = () => {
    stamp = changed();
    try { v = read(panel ? ' --fresh' : ''); } catch (e) { item.button.title = '◆ !'; return; }
    seen = figures();
    beside();
    // drawn again only when something differs, and the row under the pointer stays lit
    const next = JSON.stringify(v);
    if (panel && next !== shown) {
      const at = current;
      draw();
      light(at);
    }
    shown = next;
    announce();
  };

  ObjC.registerSubclass({
    name: 'LimitRelayPanel',
    superclass: 'NSPanel',
    methods: { canBecomeKeyWindow: { types: [BOOL, []], implementation: () => yes(true) } },
  });
  ObjC.registerSubclass({
    name: 'LimitRelayLayer',
    superclass: 'NSView',
    methods: {
      acceptsFirstResponder: { types: [BOOL, []], implementation: () => yes(true) },
      'acceptsFirstMouse:': { types: [BOOL, ['id']], implementation: () => yes(true) },
      resetCursorRects: {
        types: ['void', []],
        implementation: () => built.targets.forEach((t) => layer.addCursorRectCursor($.NSMakeRect(t.x, t.y, t.w, t.h), $.NSCursor.pointingHandCursor)),
      },
      'mouseUp:': { types: ['void', ['id']], implementation: (event) => { const at = hit(event); if (at >= 0) choose(at); } },
      'keyDown:': {
        types: ['void', ['id']],
        implementation: (event) => {
          const code = Number(event.keyCode);
          const back = code === 126 || code === 123 || (code === 48 && Number(event.modifierFlags) & (1 << 17));
          const letter = String(ObjC.unwrap(event.charactersIgnoringModifiers)).toLowerCase();
          const at = built.targets.findIndex((t) => t.key === letter);
          if ((code === 53 || code === 51 || code === 123) && pages.length) does.back();
          else if (code === 53) close();
          else if (back) light(current <= 0 ? built.targets.length - 1 : current - 1);
          else if (code === 125 || code === 124 || code === 48) light(current + 1);
          else if ((code === 36 || code === 76 || code === 49) && current >= 0) choose(current);
          else if (letter === 'q') app.terminate(null);
          else if (letter === 'r') refresh();
          else if (at >= 0) choose(at);
          // the keys can reach a row that is scrolled out of sight
          const lit = scroller && built.targets[current];
          if (lit) layer.scrollRectToVisible($.NSMakeRect(lit.x, lit.y, lit.w, lit.h));
        },
      },
      // ⌘ and a letter arrives here, not at keyDown
      'performKeyEquivalent:': {
        types: [BOOL, ['id']],
        implementation: (event) => {
          const letter = String(ObjC.unwrap(event.charactersIgnoringModifiers)).toLowerCase();
          const at = built.targets.findIndex((t) => t.key === letter);
          if (!(Number(event.modifierFlags) & (1 << 20))) return yes(false);
          if (letter === 'q') app.terminate(null);
          else if (letter === 'r') refresh();
          else if (letter === 'w') close();
          else if (at >= 0) choose(at);
          else return yes(false);
          return yes(true);
        },
      },
    },
  });
  ObjC.registerSubclass({
    name: 'LimitRelayTarget',
    methods: {
      'toggle:': {
        types: ['void', ['id']],
        implementation: () => {
          if (panel) return close();
          // the click that just closed it, by taking the focus, must not open it again
          if (Date.now() - closed > 300) open();
        },
      },
      'windowDidResignKey:': { types: ['void', ['id']], implementation: () => close() },
      'mouseMoved:': {
        types: ['void', ['id']],
        implementation: (event) => {
          if (!panel) return;
          const at = hit(event);
          if (at !== current) light(at);
          (at >= 0 ? $.NSCursor.pointingHandCursor : $.NSCursor.arrowCursor).set;
        },
      },
      'mouseExited:': { types: ['void', ['id']], implementation: () => { if (panel) light(-1); } },
      'mouseEntered:': { types: ['void', ['id']], implementation: () => {} },
      'refresh:': { types: ['void', ['id']], implementation: () => refresh() },
      'updateNow:': { types: ['void', ['id']], implementation: () => { putOff(); inTerminal(' update --close'); } },
      'updateLater:': { types: ['void', ['id']], implementation: () => putOff() },
      'updateNotes:': { types: ['void', ['id']], implementation: () => $.NSWorkspace.sharedWorkspace.openURL($.NSURL.URLWithString(releasePage(v))) },
      // a choice made in Customize shows at once
      'watch:': {
        types: ['void', ['id']],
        implementation: () => {
          ticks += 1;
          // at once when a choice or a reading changes; every few seconds while open
          if (changed() !== stamp || figures() !== seen || (v && v.turn && Date.now() / 1000 > v.turn) || (panel && ticks % 5 === 0)) refresh();
          if (panel && clock && !pages.length) clock.view.image = clockPicture(clock.width);
          if (panel && counting && running && !pages.length) counting.stringValue = leftWords(secondsLeft(running));
          if (running && Date.now() / 1000 > running.until) { running = null; refresh(); }
        },
      },
    },
  });
  target = $.LimitRelayTarget.alloc.init;
  item.button.target = target;
  item.button.action = 'toggle:';
  refresh();
  $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(30, target, 'refresh:', null, true);
  $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(1, target, 'watch:', null, true);
  app.run;
}
