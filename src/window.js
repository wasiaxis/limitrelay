// LimitRelay's own pop-up on macOS, run by the system's `osascript -l JavaScript`: nothing to install.
// argv: the dialog as JSON, and optionally a PNG path to draw it into instead of showing it.
ObjC.import('Cocoa');

const WIDTH = 460;
const PAD = 26;
const rgb = (r, g, b, a) => $.NSColor.colorWithSRGBRedGreenBlueAlpha(r / 255, g / 255, b / 255, a === undefined ? 1 : a);
const font = (size, weight) => $.NSFont.systemFontOfSizeWeight(size, weight || 0);
const RED = [224, 82, 82];
const BRANDS = { 'Claude Code': [217, 119, 87], 'ChatGPT · Codex': [16, 163, 127] };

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
  const spec = JSON.parse(argv[0]);
  const ACCENT = spec.accent || [66, 133, 244];
  const app = $.NSApplication.sharedApplication;
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);
  if (spec.theme === 'light' || spec.theme === 'dark') app.appearance = $.NSAppearance.appearanceNamed(spec.theme === 'dark' ? 'NSAppearanceNameDarkAqua' : 'NSAppearanceNameAqua');

  // without a menu, a window like this cannot paste
  const main = $.NSMenu.alloc.init;
  const editItem = $.NSMenuItem.alloc.init;
  const edit = $.NSMenu.alloc.initWithTitle('Edit');
  [['Cut', 'cut:', 'x'], ['Copy', 'copy:', 'c'], ['Paste', 'paste:', 'v'], ['Select All', 'selectAll:', 'a']].forEach(([t, a, k]) => edit.addItem($.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(t, a, k)));
  editItem.submenu = edit;
  main.addItem(editItem);
  app.mainMenu = main;

  let input = null;
  let answer = null;
  // everything that can be chosen, in the order the keys walk it. One highlight, moved by mouse or keys.
  const targets = [];
  const spots = []; // where the pointer is a hand: every target and footer link
  let content = null;
  let current = 0;
  let scroll = null; // the list, when it is longer than the screen
  let doc = null;
  const light = (at, seen) => {
    current = (at + targets.length) % targets.length;
    targets.forEach((t, i) => {
      t.box.fillColor = i === current ? t.hover : t.fill;
      t.box.borderWidth = i === current ? 2 : 0;
    });
    const t = targets[current];
    if (seen && doc && t.listed) doc.scrollRectToVisible($.NSMakeRect(t.x, t.y - 5, t.w, t.h + 10));
  };
  const take = (tag) => {
    // a footer link opens its page and leaves the window where it is
    if (tag >= 2000) return $.NSWorkspace.sharedWorkspace.openURL($.NSURL.URLWithString(spec.links[tag - 2000][1]));
    answer = tag >= 1000 ? { index: tag - 1000 } : { button: spec.buttons[tag], text: input ? ObjC.unwrap(input.stringValue) : undefined };
    app.stopModal;
  };
  const hovered = (event) => {
    const p = event.locationInWindow;
    if (scroll) { // a row moves with the list, and is there only where the list is
      const q = doc.convertPointFromView(p, $());
      const f = scroll.frame;
      if (p.y >= f.origin.y && p.y <= f.origin.y + f.size.height) return targets.findIndex((t) => t.listed && q.x >= t.x && q.x <= t.x + t.w && q.y >= t.y && q.y <= t.y + t.h);
      return targets.findIndex((t) => !t.listed && p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h);
    }
    return targets.findIndex((t) => p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h);
  };
  ObjC.registerSubclass({
    name: 'LimitRelayKeys',
    superclass: 'NSView',
    methods: {
      acceptsFirstResponder: { types: [BOOL, []], implementation: () => yes(true) },
      resetCursorRects: {
        types: ['void', []],
        implementation: () => spots.forEach(([x, y, w, h]) => content.addCursorRectCursor($.NSMakeRect(x, y, w, h), $.NSCursor.pointingHandCursor)),
      },
      'keyDown:': {
        types: ['void', ['id']],
        implementation: (event) => {
          const key = Number(event.keyCode);
          const shift = Number(event.modifierFlags) & (1 << 17);
          const digit = Number(ObjC.unwrap(event.charactersIgnoringModifiers));
          if (key === 125 || key === 124 || (key === 48 && !shift)) light(current + 1, true);
          else if (key === 126 || key === 123 || (key === 48 && shift)) light(current - 1, true);
          else if (key === 36 || key === 76 || key === 49) take(targets[current].tag);
          else if (key === 53 || key === 51) app.stopModal; // esc, delete: back
          else if (digit >= 1 && digit <= (spec.items || []).length) take(999 + digit);
        },
      },
    },
  });
  ObjC.registerSubclass({
    name: 'LimitRelayDialog',
    methods: {
      'press:': { types: ['void', ['id']], implementation: (sender) => take(Number(sender.tag)) },
      // Enter and Esc while typing
      'control:textView:doCommandBySelector:': {
        types: [BOOL, ['id', 'id', 'selector']],
        implementation: (control, view, selector) => {
          const name = ObjC.unwrap($.NSStringFromSelector(selector));
          if (name === 'insertNewline:') take(spec.buttons.length - 1);
          else if (name === 'cancelOperation:') take(0);
          else return yes(false);
          return yes(true);
        },
      },
      'mouseMoved:': {
        types: ['void', ['id']],
        implementation: (event) => {
          const at = hovered(event);
          if (at >= 0 && at !== current) light(at);
          const p = event.locationInWindow;
          const over = spots.some(([x, y, w, h]) => p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h);
          (over ? $.NSCursor.pointingHandCursor : input && p.y > input.frame.origin.y - 8 && p.y < input.frame.origin.y + 28 ? $.NSCursor.IBeamCursor : $.NSCursor.arrowCursor).set;
        },
      },
    },
  });
  const target = $.LimitRelayDialog.alloc.init;
  const isDark = ObjC.unwrap(app.effectiveAppearance.name).includes('Dark');

  const lines = String(spec.text).split('\n');
  const heading = lines[0];
  const body = lines.slice(1).join('\n').trim();
  const places = []; // [view, x, top, width, height]
  const rows = []; // the same, for the list
  let into = places;
  let top = 24;
  const put = (view, x, width, height, at) => into.push([view, x, at === undefined ? top : at, width, height]);

  const label = (text, size, weight, colour, width) => {
    const l = $.NSTextField.wrappingLabelWithString(text);
    l.font = font(size, weight);
    l.textColor = colour;
    l.selectable = false;
    const h = Math.ceil(l.cell.cellSizeForBounds($.NSMakeRect(0, 0, width, 10000)).height);
    return [l, h];
  };
  const tile = (fill, radius) => {
    const box = $.NSBox.alloc.initWithFrame($.NSMakeRect(0, 0, 10, 10));
    box.boxType = 4; // custom
    box.borderWidth = 0;
    box.cornerRadius = radius;
    box.fillColor = fill;
    box.titlePosition = 0;
    return box;
  };
  const button = (title, tag, colour, size, weight) => {
    const b = $.NSButton.alloc.initWithFrame($.NSMakeRect(0, 0, 10, 10));
    b.bordered = false;
    b.title = title;
    b.font = font(size, weight);
    b.contentTintColor = colour;
    b.tag = tag;
    b.target = target;
    b.action = 'press:';
    return b;
  };

  // header: the mark, the title, the explanation
  put(tile(rgb(...ACCENT), 11), PAD, 40, 40);
  put(button('◆', -1, $.NSColor.whiteColor, 19, 0.5), PAD, 40, 38);
  places[places.length - 1][0].enabled = true;
  places[places.length - 1][0].target = null;
  const textX = PAD + 54;
  const textW = WIDTH - textX - PAD;
  const [h1, h1h] = label(heading, 16, 0.4, $.NSColor.labelColor, textW);
  put(h1, textX, textW, h1h, top + (body ? 0 : 9));
  let under = top + h1h + 6;
  if (body) {
    const [p, ph] = label(body, 12.5, 0, $.NSColor.secondaryLabelColor, textW);
    put(p, textX, textW, ph, under);
    under += ph;
  }
  top = Math.max(under, top + 40) + 20;

  if (spec.input) {
    put(tile(rgb(128, 128, 128, 0.16), 9), PAD, WIDTH - 2 * PAD, 38);
    input = $.NSTextField.alloc.initWithFrame($.NSMakeRect(0, 0, 10, 10));
    input.bordered = false;
    input.drawsBackground = false;
    input.focusRingType = 1; // none
    input.font = font(14, 0);
    input.delegate = target;
    put(input, PAD + 12, WIDTH - 2 * PAD - 24, 20, top + 9);
    top += 56;
  }

  const choosable = (box, tag, x, w, h, fill, hover, at) => {
    box.borderColor = rgb(...ACCENT);
    box.fillColor = fill;
    targets.push({ box, tag, x, w, h, at, fill, hover, listed: into === rows });
  };
  const symbol = (name, colour, x, size, at) => {
    const image = $.NSImage.imageWithSystemSymbolNameAccessibilityDescription(name, name);
    if (image.isNil()) return;
    const view = $.NSImageView.imageViewWithImage(image);
    view.contentTintColor = colour;
    put(view, x, size, size, at);
  };

  const from = top;
  into = rows;
  (spec.items || []).forEach((item, i) => {
    const marked = item.startsWith('● ');
    const add = item.startsWith('＋ ');
    const parts = item.replace(/^[●○＋] /, '').split('  —  ');
    const two = parts.length > 1;
    const icon = (spec.icons || [])[i];
    const danger = (spec.danger || []).includes(i);
    const height = two ? 54 : 42;
    const box = tile(rgb(0, 0, 0, 0), 11);
    put(box, PAD, WIDTH - 2 * PAD, height);
    choosable(box, 1000 + i, PAD, WIDTH - 2 * PAD, height,
      marked ? rgb(...ACCENT, 0.16) : rgb(128, 128, 128, add ? 0.06 : 0.12),
      danger ? rgb(...RED, 0.2) : rgb(...ACCENT, 0.27), top);
    let x = PAD + 14;
    const brand = BRANDS[parts[0]];
    if (two && brand) {
      put(tile(rgb(...brand), 15), x, 30, 30, top + 12);
      const [letter, lh] = label(parts[0][0] === 'C' && parts[0][1] === 'h' ? 'G' : parts[0][0], 14, 0.5, $.NSColor.whiteColor, 30);
      letter.alignment = 1; // centre
      put(letter, x, 30, lh, top + 12 + (30 - lh) / 2);
      x += 42;
    } else if (add || icon) {
      symbol(add ? 'plus.circle.fill' : icon, danger ? rgb(...RED) : add ? $.NSColor.secondaryLabelColor : rgb(...ACCENT), x, 18, top + (height - 18) / 2);
      x += 30;
    }
    const [t, th] = label(two ? `${parts[0]}  ·  ${parts[1]}` : parts[0], 13, 0.3, danger ? rgb(...RED) : add ? $.NSColor.secondaryLabelColor : $.NSColor.labelColor, WIDTH - x - PAD - 70);
    put(t, x, WIDTH - x - PAD - 70, th, top + (two ? 9 : (height - th) / 2));
    if (two) {
      const [s, sh] = label(parts.slice(2).join(' '), 11, 0, $.NSColor.secondaryLabelColor, WIDTH - x - PAD - 20);
      put(s, x, WIDTH - x - PAD - 20, sh, top + 30);
    }
    if (marked) {
      const [u, uh] = label('in use ✓', 10.5, 0.3, isDark ? rgb(...ACCENT) : rgb(...ACCENT.map((n) => n * 0.66)), 62);
      put(u, WIDTH - PAD - 70, 62, uh, top + 10);
    }
    // the whole row is the button
    put(button('', 1000 + i, $.NSColor.clearColor, 1, 0), PAD, WIDTH - 2 * PAD, height);
    top += height + 7;
  });
  const listed = (spec.items || []).length;
  into = places;
  const screen = $.NSScreen.mainScreen.visibleFrame;
  const long = top - from;
  const fits = Math.max(150, Math.floor((spec.tall || screen.size.height) - from - 140));
  if (long > fits) top = from + fits; else places.push(...rows);
  if (listed) top += 8;

  // buttons: the last is the one to press. Long ones are stacked, short ones sit in a row at the right.
  const buttons = spec.buttons || [];
  const widths = buttons.map((b) => Math.max(92, Math.ceil($(b).sizeWithAttributes($({ NSFont: font(13, 0.3) })).width) + 36));
  const stacked = widths.reduce((a, b) => a + b + 10, 0) > WIDTH - 2 * PAD;
  if (listed) {
    const [hint, hh] = label('↑↓ move    ↵ choose    esc ' + String(buttons[0] || 'close').toLowerCase(), 11, 0, $.NSColor.secondaryLabelColor, 260);
    put(hint, PAD + 2, 260, hh, top + (34 - hh) / 2);
  }
  let right = WIDTH - PAD;
  const placed = [];
  buttons.map((b, i) => [b, i]).reverse().forEach(([text, i]) => {
    const primary = i === buttons.length - 1 && !listed;
    const danger = primary && ['Remove', 'Sign out'].includes(text);
    const colour = danger ? RED : ACCENT;
    const w = stacked ? WIDTH - 2 * PAD : widths[i];
    const x = stacked ? PAD : right - w;
    const box = tile(rgb(0, 0, 0, 0), 9);
    put(box, x, w, 34);
    placed[i] = [box, i, x, w, 34, primary ? rgb(...colour) : rgb(128, 128, 128, 0.18), primary ? rgb(...colour, 0.85) : rgb(128, 128, 128, 0.34), top];
    const b = button(text, i, primary ? $.NSColor.whiteColor : $.NSColor.labelColor, 13, 0.3);
    put(b, x, w, 34);
    if (stacked) top += 42;
    else right -= w + 10;
  });
  placed.forEach((args) => choosable(...args));
  if (!stacked && buttons.length) top += 34;
  // the credit, under a hair line
  const links = spec.links || [];
  const linked = [];
  if (links.length) {
    top += 16;
    put(tile(rgb(128, 128, 128, 0.22), 0), PAD, WIDTH - 2 * PAD, 1);
    top += 9;
    const sizes = links.map(([text]) => Math.ceil($(text).sizeWithAttributes($({ NSFont: font(11, 0) })).width) + 14);
    let x = (WIDTH - sizes.reduce((a, b) => a + b, 0) - 12 * (links.length - 1)) / 2;
    links.forEach(([text], i) => {
      put(button(text, 2000 + i, $.NSColor.secondaryLabelColor, 11, 0), x, sizes[i], 20);
      linked.push([x, sizes[i], top, 20]);
      x += sizes[i] + 12;
    });
    top += 20;
  }
  const height = top + (links.length ? 12 : 22);
  const rolls = long > fits;
  targets.forEach((t) => {
    if (rolls && t.listed) { t.y = long - (t.at - from) - t.h; return; }
    t.y = height - t.at - t.h; spots.push([t.x, t.y, t.w, t.h]);
  });
  if (rolls) spots.push([PAD, height - from - fits, WIDTH - 2 * PAD, fits]);
  linked.forEach(([x, w, at, h]) => spots.push([x, height - at - h, w, h]));

  const window = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(0, 0, WIDTH, height), 1 | 32768, 2, false);
  window.titlebarAppearsTransparent = true;
  window.titleVisibility = 1;
  window.movableByWindowBackground = true;
  window.level = 3; // above other windows
  content = $.LimitRelayKeys.alloc.initWithFrame($.NSMakeRect(0, 0, WIDTH, height));
  window.contentView = content;
  window.acceptsMouseMovedEvents = true;
  // moved, active even before a click, and over the whole view
  content.addTrackingArea($.NSTrackingArea.alloc.initWithRectOptionsOwnerUserInfo(content.bounds, 0x02 | 0x80 | 0x200, target, $()));
  const back = tile($.NSColor.windowBackgroundColor, 0);
  back.frame = $.NSMakeRect(0, 0, WIDTH, height);
  content.addSubview(back);
  places.forEach(([view, x, at, w, h]) => {
    view.frame = $.NSMakeRect(x, height - at - h, w, h);
    content.addSubview(view);
  });
  if (rolls) {
    scroll = $.NSScrollView.alloc.initWithFrame($.NSMakeRect(0, height - from - fits, WIDTH, fits));
    doc = $.NSView.alloc.initWithFrame($.NSMakeRect(0, 0, WIDTH, long));
    rows.forEach(([view, x, at, w, h]) => {
      view.frame = $.NSMakeRect(x, long - (at - from) - h, w, h);
      doc.addSubview(view);
    });
    scroll.drawsBackground = false;
    scroll.borderType = 0;
    scroll.hasVerticalScroller = true;
    scroll.scrollerStyle = 1; // over the list, not beside it
    scroll.documentView = doc;
    content.addSubview(scroll);
    doc.scrollPoint($.NSMakePoint(0, long - fits));
  }
  // start on the account in use, or on the button to press
  const inUse = (spec.items || []).findIndex((t) => t.startsWith('● '));
  // never on a button that removes or signs out: a stray Enter must not do that
  const risky = ['Remove', 'Sign out'].includes(buttons[buttons.length - 1]);
  light(listed ? (spec.start ?? Math.max(0, inUse)) : risky ? 0 : targets.length - 1, true);
  // the same top edge every time, so that going from one screen to the next does not jump
  window.setFrameTopLeftPoint($.NSMakePoint(screen.origin.x + (screen.size.width - WIDTH) / 2, screen.origin.y + Math.min(screen.size.height - 8, Math.max(screen.size.height * 0.85, height + 8))));
  // beside the browser's sign-in page, never on top of it: the top right corner
  if (spec.aside) window.setFrameTopLeftPoint($.NSMakePoint(screen.origin.x + screen.size.width - WIDTH - 12, screen.origin.y + screen.size.height - 12));

  if (argv[1]) {
    const rep = content.bitmapImageRepForCachingDisplayInRect(content.bounds);
    content.cacheDisplayInRectToBitmapImageRep(content.bounds, rep);
    rep.representationUsingTypeProperties(4, $.NSDictionary.dictionary).writeToFileAtomically(argv[1], true);
    return '';
  }
  // a waiting window leaves the keyboard with the browser
  if (!spec.aside) app.activateIgnoringOtherApps(true);
  window.makeKeyAndOrderFront(null);
  window.makeFirstResponder(input || content);
  app.runModalForWindow(window);
  return JSON.stringify(answer);
}
