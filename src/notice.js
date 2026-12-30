// The card in the corner that says an AI needs you (macOS). It does not take the keyboard from what is being typed.
// argv: the notice as JSON, and optionally a PNG path to draw it into instead. Prints "open" when it was clicked.
ObjC.import('AppKit');
const ANY = 4294967295; // every kind of event. $.NSUIntegerMax is undefined here: with it no click ever arrived
/** A small bar at the top, for as long as a phone uses this computer. Prints "open" when Stop was pressed. */
function pill(n, app, rgb) {
  const font = $.NSFont.systemFontOfSizeWeight(12, 0.3), text = $.NSTextField.labelWithString($(n.title)), H = 30;
  text.font = font; text.textColor = rgb(255, 255, 255); text.sizeToFit;
  const W = Math.min(420, text.frame.size.width + 100);
  const back = $.NSImage.alloc.initWithSize($.NSMakeSize(W, H)), round = (x, y, w, h, r) => $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius($.NSMakeRect(x, y, w, h), r, r);
  back.lockFocus;
  rgb(24, 30, 27).setFill; round(0, 0, W, H, 15).fill;
  rgb(255, 92, 82).setFill; round(13, 11, 8, 8, 4).fill;
  rgb(255, 255, 255, 0.18).setFill; round(W - 56, 4, 52, 22, 11).fill;
  back.unlockFocus;
  const box = $.NSImageView.alloc.initWithFrame($.NSMakeRect(0, 0, W, H));
  box.image = back;
  text.frame = $.NSMakeRect(29, 7, W - 92, 16); box.addSubview(text);
  const stop = $.NSTextField.labelWithString($('Stop')); stop.font = font; stop.textColor = rgb(255, 255, 255); stop.frame = $.NSMakeRect(W - 45, 7, 40, 16); box.addSubview(stop);
  const area = $.NSScreen.screens.objectAtIndex(0).visibleFrame;
  const panel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(area.origin.x + (area.size.width - W) / 2, area.origin.y + area.size.height - H - 4, W, H), 128, 2, false);
  panel.opaque = false; panel.backgroundColor = $.NSColor.clearColor; panel.hasShadow = true; panel.level = 101; panel.collectionBehavior = 1 | 256; panel.hidesOnDeactivate = false; panel.contentView = box;
  let said = '';
  ObjC.registerSubclass({ name: 'LimitRelayStop', methods: { 'stop:': { types: ['void', ['id']], implementation: () => { said = 'open'; } } } });
  const target = $.LimitRelayStop.alloc.init, b = $.NSButton.alloc.initWithFrame($.NSMakeRect(W - 58, 0, 58, H));
  b.title = 'Stop'; b.transparent = true; b.target = target; b.action = 'stop:'; box.addSubview(b);
  if (n.png) {
    const rep = box.bitmapImageRepForCachingDisplayInRect(box.bounds); box.cacheDisplayInRectToBitmapImageRep(box.bounds, rep);
    rep.representationUsingTypeProperties(4, $.NSDictionary.dictionary).writeToFileAtomically(n.png, true); return 'drawn';
  }
  panel.orderFrontRegardless;
  const end = $.NSDate.dateWithTimeIntervalSinceNow(n.seconds);
  while (!said && end.timeIntervalSinceNow > 0) {
    const e = app.nextEventMatchingMaskUntilDateInModeDequeue(ANY, $.NSDate.dateWithTimeIntervalSinceNow(0.5), $.NSDefaultRunLoopMode, true);
    if (!e.isNil()) app.sendEvent(e);
  }
  return said || 'late';
}
function run(argv) {
  const n = { ...JSON.parse(argv[0]), png: argv[1] }, asks = n.asks ?? n.seconds > 60, W = 344, H = 104, app = $.NSApplication.sharedApplication;
  app.setActivationPolicy(1);
  const dark = n.theme === 'dark' || (n.theme !== 'light' && /Dark/.test(app.effectiveAppearance.name.js));
  const rgb = (r, g, b, a = 1) => $.NSColor.colorWithSRGBRedGreenBlueAlpha(r / 255, g / 255, b / 255, a);
  const ink = dark ? rgb(240, 244, 241) : rgb(24, 30, 27), soft = dark ? rgb(165, 176, 170) : rgb(92, 102, 97);
  const label = (text, x, y, w, h, size, weight, colour, lines) => {
    const t = $.NSTextField.labelWithString($(text));
    t.frame = $.NSMakeRect(x, y, w, h); t.font = $.NSFont.systemFontOfSizeWeight(size, weight); t.textColor = colour;
    t.lineBreakMode = lines > 1 ? 0 : 4; t.maximumNumberOfLines = lines; t.cell.truncatesLastVisibleLine = true;
    return t;
  };
  // drawn as a picture: asking a colour for its CGColor ends a script like this one
  const back = $.NSImage.alloc.initWithSize($.NSMakeSize(W, H));
  back.lockFocus;
  const rounded = (x, y, w, h, r) => $.NSBezierPath.bezierPathWithRoundedRectXRadiusYRadius($.NSMakeRect(x, y, w, h), r, r);
  const ground = rounded(0.5, 0.5, W - 1, H - 1, 16);
  (dark ? rgb(24, 30, 27) : rgb(255, 255, 255)).setFill; ground.fill;
  (dark ? rgb(255, 255, 255, 0.14) : rgb(0, 0, 0, 0.12)).setStroke; ground.stroke;
  (asks ? rgb(245, 166, 35) : rgb(52, 199, 120)).setFill; rounded(14, 16, 4, H - 32, 2).fill;
  (dark ? rgb(255, 255, 255, 0.14) : rgb(0, 0, 0, 0.08)).setFill; rounded(W - 36, H - 36, 24, 24, 12).fill; rounded(W - 74, 11, 62, 26, 13).fill;
  back.unlockFocus;
  if (n.pill) return pill(n, app, rgb);
  const box = $.NSImageView.alloc.initWithFrame($.NSMakeRect(0, 0, W, H));
  box.image = back;
  box.addSubview(label(n.title, 30, H - 34, W - 74, 20, 14, 0.4, ink, 1));
  box.addSubview(label(n.folder, 30, H - 51, W - 74, 16, 11.5, 0.3, soft, 1));
  box.addSubview(label(n.text, 30, 14, W - 114, 31, 11.5, 0, ink, 2));
  box.addSubview(label('✕', W - 31, H - 32, 16, 16, 12, 0.3, ink, 1)); box.addSubview(label('Open', W - 60, 16, 40, 16, 12, 0.3, ink, 1));
  if (argv[1]) {
    const rep = box.bitmapImageRepForCachingDisplayInRect(box.bounds);
    box.cacheDisplayInRectToBitmapImageRep(box.bounds, rep);
    rep.representationUsingTypeProperties(4, $.NSDictionary.dictionary).writeToFileAtomically(argv[1], true);
    return 'drawn';
  }
  const area = $.NSScreen.screens.objectAtIndex(0).visibleFrame;
  // 128: does not make this program the active one
  const panel = $.NSPanel.alloc.initWithContentRectStyleMaskBackingDefer($.NSMakeRect(n.tap ? -5000 : area.origin.x + area.size.width - W - 14, area.origin.y + area.size.height - (H + 10) * (n.slot + 1), W, H), 128, 2, false);
  panel.opaque = false; panel.backgroundColor = $.NSColor.clearColor; panel.hasShadow = true;
  panel.level = 101; panel.collectionBehavior = 1 | 256; panel.hidesOnDeactivate = false;
  panel.contentView = box;
  let said = '';
  ObjC.registerSubclass({ name: 'LimitRelayNotice', methods: {
    'open:': { types: ['void', ['id']], implementation: () => { said = 'open'; } },
    'close:': { types: ['void', ['id']], implementation: () => { said = 'close'; } },
  } });
  const target = $.LimitRelayNotice.alloc.init;
  const button = (x, y, w, h, action, name) => {
    const b = $.NSButton.alloc.initWithFrame($.NSMakeRect(x, y, w, h));
    b.title = name; b.transparent = true; b.target = target; b.action = action; b.setAccessibilityLabel(name);
    box.addSubview(b);
  };
  button(0, 0, W, H, 'open:', `Open: ${n.title}, ${n.folder}`);
  button(W - 38, H - 38, 38, 38, 'close:', 'Close');
  panel.orderFrontRegardless;
  if (n.tap) for (const t of [2, 1]) app.postEventAtStart($.NSEvent.mouseEventWithTypeLocationModifierFlagsTimestampWindowNumberContextEventNumberClickCountPressure(t, $.NSMakePoint(...n.tap), 0, $.NSProcessInfo.processInfo.systemUptime, panel.windowNumber, null, 1, 1, 1), true); // for the tests
  if (n.sound) { const s = $.NSSound.soundNamed(asks ? 'Glass' : 'Pop'); if (!s.isNil()) s.play; }
  const end = $.NSDate.dateWithTimeIntervalSinceNow(Math.min(n.seconds, 30));
  while (!said && end.timeIntervalSinceNow > 0) {
    const e = app.nextEventMatchingMaskUntilDateInModeDequeue(ANY, $.NSDate.dateWithTimeIntervalSinceNow(0.5), $.NSDefaultRunLoopMode, true);
    if (!e.isNil()) app.sendEvent(e);
  }
  panel.orderOut(null);
  return said || 'late';
}
