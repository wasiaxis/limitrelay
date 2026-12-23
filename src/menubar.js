// The macOS menu bar item. Run by the system's own `osascript -l JavaScript`: nothing to install or compile.
ObjC.import('Cocoa');

const WIDTH = 340;
const rgb = (r, g, b, a) => $.NSColor.colorWithSRGBRedGreenBlueAlpha(r / 255, g / 255, b / 255, a === undefined ? 1 : a);
const LEVEL = { ok: () => rgb(48, 196, 108), warn: () => rgb(245, 159, 28), crit: () => rgb(240, 72, 72) };
const MARK = { claude: 'Cl', codex: 'Cx', antigravity: 'Ag', copilot: 'Cp', deepseek: 'Ds' };
const BRAND = { claude: [217, 119, 87], codex: [16, 163, 127], antigravity: [86, 120, 246], copilot: [137, 87, 229], deepseek: [77, 107, 254] };

const font = (size, weight) => $.NSFont.systemFontOfSizeWeight(size, weight || 0);
const digits = (size, weight) => $.NSFont.monospacedDigitSystemFontOfSizeWeight(size, weight || 0);
function attrs(f, colour) {
  const d = $.NSMutableDictionary.alloc.init;
  d.setObjectForKey(f, $.NSFontAttributeName);
  d.setObjectForKey(colour, $.NSForegroundColorAttributeName);
  return d;
}
const widthOf = (text, f) => $(text).sizeWithAttributes(attrs(f, $.NSColor.labelColor)).width;
const write = (text, x, y, f, colour) => $(text).drawAtPointWithAttributes($.NSMakePoint(x, y), attrs(f, colour));
const writeRight = (text, right, y, f, colour) => write(text, right - widthOf(text, f), y, f, colour);
function rounded(x, y, w, h, r, colour) {
  colour.setFill;
  $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius($.NSMakeRect(x, y, w, h), r, r).fill;
}
/** A circle that is filled as far as there is room left. */
function ring(cx, cy, radius, line, left, colour) {
  const arc = (to, c) => {
    const p = $.NSBezierPath.bezierPath;
    p.appendBezierPathWithArcWithCenterRadiusStartAngleEndAngleClockwise($.NSMakePoint(cx, cy), radius, 90, 90 - to, true);
    p.lineWidth = line;
    p.lineCapStyle = 1; // round
    c.setStroke;
    p.stroke;
  };
  arc(359.9, rgb(128, 128, 128, 0.25));
  if (left > 0) arc(Math.min(359.9, left * 3.6), colour);
}

function picture(width, height, draw) {
  const image = $.NSImage.alloc.initWithSize($.NSMakeSize(width, height));
  image.lockFocus;
  draw();
  image.unlockFocus;
  return image;
}

const header = (v) => picture(WIDTH, 62, () => {
  const colour = LEVEL[v.level]();
  ring(34, 31, 19, 5, v.left === null ? 0 : v.left, colour);
  const mid = v.left === null ? '–' : String(v.left);
  write(mid, 34 - widthOf(mid, digits(13, 0.4)) / 2, 23, digits(13, 0.4), $.NSColor.labelColor);
  write('LimitRelay', 66, 32, font(16, 0.4), $.NSColor.labelColor);
  writeRight('by WasiAxis', WIDTH - 16, 35, font(10), $.NSColor.tertiaryLabelColor);
  write(v.summary || 'Waiting for the first reading', 66, 14, font(11), $.NSColor.secondaryLabelColor);
});

const cardHeight = (i) => 36 + i.windows.length * 18;
const card = (i) => picture(WIDTH, cardHeight(i), () => {
  const h = cardHeight(i);
  rounded(8, 3, WIDTH - 16, h - 6, 10, rgb(128, 128, 128, 0.13));
  const brand = BRAND[i.provider] || [120, 120, 130];
  rounded(18, h - 29, 20, 20, 6, rgb(brand[0], brand[1], brand[2]));
  const initial = MARK[i.provider] || i.name.slice(0, 2);
  write(initial, 28 - widthOf(initial, font(11, 0.5)) / 2, h - 26, font(11, 0.5), $.NSColor.whiteColor);
  write(i.name, 46, h - 27, font(13, 0.3), $.NSColor.labelColor);
  writeRight('left', WIDTH - 18, h - 26, font(10), $.NSColor.secondaryLabelColor);
  writeRight(`${i.left}%`, WIDTH - 40, h - 29, digits(17, 0.5), LEVEL[i.level]());
  i.windows.forEach((w, n) => {
    const y = h - 47 - n * 18;
    write(w.tag, 46, y, font(10), $.NSColor.secondaryLabelColor);
    rounded(96, y + 4, 130, 6, 3, rgb(128, 128, 128, 0.28));
    if (w.left > 0) rounded(96, y + 4, Math.max(6, (130 * w.left) / 100), 6, 3, LEVEL[w.level]());
    write(`${w.left}%`, 234, y, digits(10, 0.2), $.NSColor.labelColor);
    if (w.out) writeRight(`out in ${w.out}`, WIDTH - 18, y, digits(10, 0.3), LEVEL.warn());
    else writeRight(w.resets ? `↻ ${w.resets}` : '', WIDTH - 18, y, digits(10), $.NSColor.secondaryLabelColor);
  });
});

/** The little gauge in the menu bar itself. */
const gauge = (v) => picture(18, 18, () => ring(9, 9, 6.5, 3, v.left === null ? 0 : v.left, LEVEL[v.level]()));

/** The links in one row, each an icon with a word under it. */
const LINKS = [['support:', 'heart.fill', 'Support', [235, 72, 140]], ['star:', 'star.fill', 'Star', [240, 180, 30]], ['site:', 'globe', 'WasiAxis', [70, 140, 250]], ['whatsapp:', 'message.fill', 'WhatsApp', [37, 190, 100]]];
function linkRow(target) {
  const view = $.NSView.alloc.initWithFrame($.NSMakeRect(0, 0, WIDTH, 56));
  const each = (WIDTH - 16) / LINKS.length;
  LINKS.forEach(([action, symbol, word, c], n) => {
    const tile = $.NSView.alloc.initWithFrame($.NSMakeRect(8 + n * each + 3, 4, each - 6, 48));
    tile.wantsLayer = true;
    tile.layer.cornerRadius = 8;
    tile.layer.backgroundColor = rgb(128, 128, 128, 0.13).CGColor;
    view.addSubview(tile);
    const button = $.NSButton.alloc.initWithFrame($.NSMakeRect(8 + n * each + 3, 10, each - 6, 36));
    button.image = $.NSImage.imageWithSystemSymbolNameAccessibilityDescription(symbol, word);
    button.imagePosition = 5; // picture above the word
    button.title = word;
    button.font = font(10.5, 0.2);
    button.bordered = false;
    button.contentTintColor = rgb(c[0], c[1], c[2]);
    button.target = target;
    button.action = action;
    view.addSubview(button);
  });
  return view;
}

function run(argv) {
  const [node, cli, preview] = argv;
  const shell = Application.currentApplication();
  shell.includeStandardAdditions = true;
  const quote = (s) => `'${s.replace(/'/g, "'\\''")}'`;
  const read = () => JSON.parse(shell.doShellScript(`${quote(node)} ${quote(cli)} widget data`, { alteringLineEndings: false }));
  const app = $.NSApplication.sharedApplication;

  if (preview) { // the whole drop-down drawn into a PNG, to check the design
    const v = read();
    const row = linkRow($());
    const rep0 = row.bitmapImageRepForCachingDisplayInRect(row.bounds);
    row.cacheDisplayInRectToBitmapImageRep(row.bounds, rep0);
    const linked = $.NSImage.alloc.initWithSize(row.bounds.size);
    linked.addRepresentation(rep0);
    const parts = [header(v)].concat(v.items.map(card), [linked]);
    const height = parts.reduce((n, p) => n + p.size.height, 16);
    const sheet = picture(WIDTH, height, () => {
      rounded(0, 0, WIDTH, height, 14, $.NSColor.windowBackgroundColor);
      let y = height - 8;
      parts.forEach((p) => { y -= p.size.height; p.drawInRectFromRectOperationFraction($.NSMakeRect(0, y, WIDTH, p.size.height), $.NSZeroRect, 2, 1); });
    });
    const rep = $.NSBitmapImageRep.imageRepWithData(sheet.TIFFRepresentation);
    rep.representationUsingTypeProperties(4, $.NSDictionary.dictionary).writeToFileAtomically(preview, true);
    return 'drawn';
  }

  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  const item = $.NSStatusBar.systemStatusBar.statusItemWithLength($.NSVariableStatusItemLength);
  let target;
  let links;
  let atLogin;
  let troubles = [];
  const inTerminal = (words) => {
    const terminal = Application('Terminal');
    terminal.activate();
    terminal.doScript(`${quote(node)} ${quote(cli)}${words}`);
  };
  const visit = (url) => {
    item.menu.cancelTracking; // a button does not close the menu by itself
    $.NSWorkspace.sharedWorkspace.openURL($.NSURL.URLWithString(url));
  };

  const show = (menu, image) => {
    const view = $.NSImageView.alloc.initWithFrame($.NSMakeRect(0, 0, image.size.width, image.size.height));
    view.image = image;
    const entry = $.NSMenuItem.alloc.init;
    entry.view = view;
    menu.addItem(entry);
  };
  const choice = (menu, text, action, key) => {
    const entry = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(text, action, key);
    entry.target = target;
    menu.addItem(entry);
  };

  const refresh = () => {
    let v;
    try { v = read(); } catch (e) { item.button.title = '◆ !'; return; }
    item.button.image = gauge(v);
    item.button.imagePosition = 2; // picture, then text
    item.button.font = digits(12, 0.3);
    item.button.title = `${v.left === null ? ' –' : ` ${v.left}%`}${v.update ? ' ⬆' : ''}`;
    const menu = $.NSMenu.alloc.init;
    menu.autoenablesItems = false;
    show(menu, header(v));
    (v.problems || []).forEach((p, n) => {
      const entry = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(`⚠  ${p.name}: ${p.text}`, 'problem:', '');
      entry.target = target;
      entry.tag = n;
      menu.addItem(entry);
    });
    troubles = v.problems || [];
    if (v.update) {
      const entry = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent('', 'update:', 'u');
      entry.title = `⬆  Update to ${v.update}`;
      entry.target = target;
      menu.addItem(entry);
    }
    v.items.forEach((i) => show(menu, card(i)));
    menu.addItem($.NSMenuItem.separatorItem);
    if (v.best) choice(menu, `▶  Start work in ${v.best}`, 'startWork:', 's');
    choice(menu, 'Open LimitRelay', 'openFull:', 'o');
    choice(menu, 'Refresh', 'refresh:', 'r');
    menu.addItem($.NSMenuItem.separatorItem);
    links = v.links;
    const entry = $.NSMenuItem.alloc.init;
    entry.view = linkRow(target);
    menu.addItem(entry);
    menu.addItem($.NSMenuItem.separatorItem);
    choice(menu, 'Start at login', 'toggleLogin:', '');
    menu.itemArray.lastObject.state = v.atLogin ? 1 : 0;
    atLogin = v.atLogin;
    choice(menu, 'Quit', 'quit:', 'q');
    item.menu = menu;
  };

  ObjC.registerSubclass({
    name: 'LimitRelayTarget',
    methods: {
      'support:': { types: ['void', ['id']], implementation: () => visit(links.support) },
      'star:': { types: ['void', ['id']], implementation: () => visit(links.star) },
      'site:': { types: ['void', ['id']], implementation: () => visit(links.site) },
      'whatsapp:': { types: ['void', ['id']], implementation: () => visit(links.whatsapp) },
      'refresh:': { types: ['void', ['id']], implementation: () => refresh() },
      'quit:': { types: ['void', ['id']], implementation: () => app.terminate(null) },
      'update:': { types: ['void', ['id']], implementation: () => inTerminal(' update') },
      'problem:': { types: ['void', ['id']], implementation: (sender) => visit(troubles[sender.tag].url) },
      'openFull:': { types: ['void', ['id']], implementation: () => inTerminal('') },
      'startWork:': { types: ['void', ['id']], implementation: () => inTerminal(' go') },
      'toggleLogin:': {
        types: ['void', ['id']],
        implementation: () => {
          // `widget login` also starts a widget, which answers that one is already running
          shell.doShellScript(`${quote(node)} ${quote(cli)} widget ${atLogin ? 'logout' : 'login'}`);
          refresh();
        },
      },
    },
  });
  target = $.LimitRelayTarget.alloc.init;
  refresh();
  $.NSTimer.scheduledTimerWithTimeIntervalTargetSelectorUserInfoRepeats(30, target, 'refresh:', null, true);
  app.run;
}
