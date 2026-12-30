// LimitRelay as a Mac app: your chats in a window of its own, with its own icon, menu and place in the Dock. It shows the
// page that LimitRelay serves on this Mac alone; anything else opens in your browser. Built by src/app.js.
import AVFoundation
import Cocoa
import WebKit

/// The figure of the assistant while you are in another app: on every desktop, dragged anywhere, where you left it last time.
final class Figure: NSPanel, WKScriptMessageHandler {
    var act: (String) -> Void = { _ in }; private var page: WKWebView!
    init(_ html: String) {
        super.init(contentRect: NSRect(x: 0, y: 0, width: 176, height: 208), styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        let c = WKWebViewConfiguration(); c.userContentController.add(self, name: "figure")
        page = WKWebView(frame: NSRect(x: 0, y: 0, width: 176, height: 208), configuration: c); page.setValue(false, forKey: "drawsBackground")
        contentView = page; page.autoresizingMask = [.width, .height]; let grip = Grip(frame: page.bounds); grip.autoresizingMask = [.width, .height]; page.addSubview(grip)
        isOpaque = false; backgroundColor = .clear; hasShadow = true; level = .floating; hidesOnDeactivate = false; isReleasedWhenClosed = false
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]; isExcludedFromWindowsMenu = true
        page.loadHTMLString(html, baseURL: nil)
        let known = setFrameUsingName("figure", force: true); sized(frame.width, false)
        if !known, let s = NSScreen.main?.visibleFrame { setFrameOrigin(NSPoint(x: s.maxX - 196, y: s.minY + 24)) }
        if !NSScreen.screens.contains(where: { $0.visibleFrame.intersects(frame) }), let s = NSScreen.main?.visibleFrame { setFrameOrigin(NSPoint(x: s.maxX - 196, y: s.minY + 24)) } // that screen is not connected now
        setFrameAutosaveName("figure")
    }
    override var canBecomeKey: Bool { false }
    /// As wide as asked, from thumb to large, always in its own shape. The corner that you do not hold stays where it is.
    func sized(_ width: CGFloat, _ show: Bool = true, right: Bool = false, up: Bool = false) {
        let w = min(440, max(124, width)).rounded(), h = (w * 208 / 176).rounded(), f = frame
        setFrame(NSRect(x: right ? f.maxX - w : f.minX, y: up ? f.minY : f.maxY - h, width: w, height: h), display: show)
    }
    /// The same, but it grows around its middle and never leaves the screen.
    func grown(_ width: CGFloat) {
        let was = frame; sized(width); var o = NSPoint(x: was.midX - frame.width / 2, y: was.midY - frame.height / 2)
        if let s = screen?.visibleFrame { o.x = min(max(o.x, s.minX), s.maxX - frame.width); o.y = min(max(o.y, s.minY), s.maxY - frame.height) }; setFrameOrigin(o)
    }
    func mood(_ json: String) { page.evaluateJavaScript("window.mood && mood(\(json))") }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { if let a = m.body as? String, ["mute", "sound", "large", "end"].contains(a) { act(a) } }
    /// Everything but the buttons is the handle; the edges make it larger or smaller, and so does a pinch; two clicks go back to the conversation.
    final class Grip: NSView {
        override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
        private var held: (left: Bool, up: Bool, from: NSPoint, width: CGFloat)?
        private var over = false { didSet { needsDisplay = true } }
        private var buttons: NSRect { let k = bounds.width / 176; return NSRect(x: bounds.midX - 66 * k, y: 4 * k, width: 132 * k, height: 46 * k) }
        override func hitTest(_ p: NSPoint) -> NSView? { let q = convert(p, from: superview); return bounds.contains(q) && !buttons.contains(q) ? self : nil }
        private func edge(_ q: NSPoint) -> Bool { let m: CGFloat = 13; return !bounds.insetBy(dx: m, dy: m).contains(q) || hypot(q.x - bounds.maxX, q.y) < 26 }
        override func mouseDown(with e: NSEvent) {
            let q = convert(e.locationInWindow, from: nil); if e.clickCount == 2 { (window as? Figure)?.act("large"); return }
            if edge(q), let w = window { held = (q.x < bounds.midX, q.y > bounds.midY, NSEvent.mouseLocation, w.frame.width) } else { window?.performDrag(with: e) }
        }
        override func mouseDragged(with e: NSEvent) {
            guard let h = held, let f = window as? Figure else { return }; let p = NSEvent.mouseLocation, dx = (p.x - h.from.x) * (h.left ? -1 : 1), dy = (p.y - h.from.y) * (h.up ? 1 : -1) * 176 / 208
            f.sized(h.width + (abs(dx) > abs(dy) ? dx : dy), right: h.left, up: h.up)
        }
        override func mouseUp(with e: NSEvent) { held = nil }
        override func magnify(with e: NSEvent) { if let f = window as? Figure { f.grown(f.frame.width * (1 + e.magnification)) } }
        override func menu(for e: NSEvent) -> NSMenu? {
            let m = NSMenu(); for (name, w) in [("Small", 132), ("Medium", 176), ("Large", 260), ("Extra large", 360)] { let i = NSMenuItem(title: name, action: #selector(pick(_:)), keyEquivalent: ""); i.target = self; i.tag = w; i.state = abs((window?.frame.width ?? 0) - CGFloat(w)) < 6 ? .on : .off; m.addItem(i) }
            m.addItem(.separator()); let b = NSMenuItem(title: "Back to the conversation", action: #selector(back), keyEquivalent: ""); b.target = self; m.addItem(b); return m
        }
        @objc private func pick(_ i: NSMenuItem) { (window as? Figure)?.grown(CGFloat(i.tag)) }
        @objc private func back() { (window as? Figure)?.act("large") }
        override func updateTrackingAreas() { super.updateTrackingAreas(); trackingAreas.forEach(removeTrackingArea); addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .mouseMoved, .activeAlways], owner: self)) }
        override func mouseEntered(with e: NSEvent) { over = true }
        override func mouseExited(with e: NSEvent) { over = false; NSCursor.arrow.set() }
        override func mouseMoved(with e: NSEvent) { let q = convert(e.locationInWindow, from: nil); (buttons.contains(q) ? NSCursor.pointingHand : edge(q) ? NSCursor.crosshair : NSCursor.openHand).set() }
        override func draw(_ r: NSRect) { // two short lines in the corner, while the pointer is on it
            guard over else { return }; NSColor.white.withAlphaComponent(0.65).setStroke(); let b = NSBezierPath(); b.lineWidth = 1.8; b.lineCapStyle = .round
            for d in [CGFloat(9), 14] { b.move(to: NSPoint(x: bounds.maxX - 8 - d, y: 9)); b.line(to: NSPoint(x: bounds.maxX - 9, y: 8 + d)) }; b.stroke()
        }
    }
}

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandler {
    private var figure: Figure?, mood = ""
    private var window: NSWindow!, web: WKWebView!, wanted = "", asking = false, tries = 0, colour: NSKeyValueObservation?, name: NSKeyValueObservation?, saved: [ObjectIdentifier: URL] = [:]
    private let bundle = App.stamp()
    /// Which copy of the app this is. macOS trusts one that was changed while it was open no longer: it opens itself anew.
    private static func stamp() -> String { let a = Bundle.main.executablePath.flatMap { try? FileManager.default.attributesOfItem(atPath: $0) }; return a.map { "\($0[.systemFileNumber] ?? 0) \($0[.modificationDate] ?? 0)" } ?? "" }
    private func renew() {
        let s = App.stamp(); guard figure == nil, !s.isEmpty, s != bundle, !renewing else { return }; renewing = true
        let c = NSWorkspace.OpenConfiguration(); c.createsNewApplicationInstance = true
        NSWorkspace.shared.openApplication(at: Bundle.main.bundleURL, configuration: c) { a, _ in DispatchQueue.main.async { if a != nil { NSApp.terminate(nil) } else { self.renewing = false } } }
    }
    private var renewing = false
    private var state: URL { ProcessInfo.processInfo.environment["LIMITRELAY_HOME"].map { URL(fileURLWithPath: $0) } ?? FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".limitrelay") }

    func applicationDidFinishLaunching(_ n: Notification) {
        menu()
        let c = WKWebViewConfiguration()
        c.mediaTypesRequiringUserActionForPlayback = []
        c.preferences.isElementFullscreenEnabled = true
        c.applicationNameForUserAgent = "LimitRelayMac/3"
        c.userContentController.add(self, name: "app")
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self; web.uiDelegate = self; web.allowsMagnification = false
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1080, height: 820), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "LimitRelay"; window.titlebarAppearsTransparent = true; window.titleVisibility = .hidden; window.minSize = NSSize(width: 380, height: 420)
        window.contentView = web; window.delegate = self; window.isReleasedWhenClosed = false; window.collectionBehavior.insert(.fullScreenPrimary)
        // the first time it takes the whole screen; from then on it opens as you left it
        if !window.setFrameUsingName("window"), let s = NSScreen.main?.visibleFrame { window.setFrame(s, display: false) }
        window.setFrameAutosaveName("window")
        // the title bar has the colour of the page, light or dark
        colour = web.observe(\.underPageBackgroundColor, options: [.initial, .new]) { [weak self] w, _ in self?.dress(w.underPageBackgroundColor) }
        name = web.observe(\.title) { [weak self] w, _ in if let t = w.title, !t.isEmpty { self?.window.title = t } }
        window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.activeSpaceDidChangeNotification, object: nil, queue: .main) { [weak self] _ in self?.settles() }
        load(); Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in self?.renew() }
    }
    private func dress(_ c: NSColor?) {
        guard let c = c?.usingColorSpace(.sRGB) else { return }
        window.backgroundColor = c; window.appearance = NSAppearance(named: c.brightnessComponent < 0.5 ? .darkAqua : .aqua)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { figure == nil }
    /// While you talk, closing the window does not hang up: the figure stays, and ends it when you say so.
    func windowShouldClose(_ w: NSWindow) -> Bool { if figure == nil { return true }; w.orderOut(nil); place(); return false }
    func applicationDidResignActive(_ n: Notification) { place() }
    func applicationDidBecomeActive(_ n: Notification) { place() }
    func windowDidMiniaturize(_ n: Notification) { place() }
    func windowDidDeminiaturize(_ n: Notification) { place() }
    /// It is there whenever the conversation itself is not in front.
    private func place() {
        guard let f = figure else { return }
        if NSApp.isActive && window.isVisible && !window.isMiniaturized { f.orderOut(nil) } else { f.orderFrontRegardless() }
    }
    private func shows(_ html: String) {
        figure?.close(); figure = nil; if html.isEmpty { if window != nil, !window.isVisible, !window.isMiniaturized { NSApp.terminate(nil) }; return }
        let f = Figure(html); figure = f
        f.act = { [weak self] a in if a == "large" { self?.front() }; self?.web.evaluateJavaScript("talk_.act('\(a)')") }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { if !self.mood.isEmpty { f.mood(self.mood) } }
        place()
    }
    func applicationSupportsSecureRestorableState(_ a: NSApplication) -> Bool { true }
    func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows: Bool) -> Bool { front(); return true }
    /// limitrelay-app://chat?id=123, from LimitRelay itself: only ever a chat that is open, by its number
    func application(_ a: NSApplication, open urls: [URL]) {
        guard let u = urls.last, let id = URLComponents(url: u, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "id" })?.value, !id.isEmpty, id.allSatisfy({ $0.isASCII && $0.isNumber }) else { if window != nil { front() }; return }
        wanted = id; guard window != nil else { return }
        front(); if web.url?.host != nil, !asking { web.evaluateJavaScript("location.hash = 'chat=\(id)'"); wanted = "" }
    }
    /// The window comes to where you are: to this desktop, over a full-screen app too, and to this screen. You are never taken to another one.
    private func front() {
        if window.styleMask.contains(.fullScreen), !window.isOnActiveSpace { leaving = true; window.toggleFullScreen(nil); return } // it has a desktop of its own then: it leaves that one first
        let here = NSScreen.screens.first(where: { $0.frame.contains(NSEvent.mouseLocation) }) ?? NSScreen.main
        if !window.isOnActiveSpace, App.overFull() { // macOS lets only a helper program stand over another one's full screen: it is one until you go elsewhere
            window.orderOut(nil); NSApp.setActivationPolicy(.accessory); helper = true
        }
        if !window.isOnActiveSpace || !window.isVisible { window.collectionBehavior.remove(.fullScreenPrimary); window.collectionBehavior.insert([.moveToActiveSpace, .fullScreenAuxiliary]); visiting = true }
        if window.isMiniaturized { window.deminiaturize(nil) }
        if let s = here, !window.styleMask.contains(.fullScreen), let was = window.screen ?? NSScreen.main, was != s {
            let a = s.visibleFrame, w = min(window.frame.width, a.width), h = min(window.frame.height, a.height); window.setFrame(NSRect(x: a.midX - w / 2, y: a.midY - h / 2, width: w, height: h), display: false)
        }
        if helper { DispatchQueue.main.asyncAfter(deadline: .now() + 0.12) { self.window.orderFrontRegardless(); self.window.makeKey(); NSApp.activate(ignoringOtherApps: true); self.place() }; return }
        window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
    }
    private var leaving = false, visiting = false, helper = false
    /// Is another program in full screen here? Then its window covers the screen from edge to edge, the place of the menu bar too.
    private static func overFull() -> Bool {
        let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
        return all.contains { w in
            guard (w[kCGWindowLayer as String] as? Int) == 0, (w[kCGWindowOwnerPID as String] as? Int32) != getpid(), let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b) else { return false }
            return NSScreen.screens.contains { abs(r.width - $0.frame.width) < 1 && r.height >= $0.frame.height - $0.safeAreaInsets.top - 1 }
        }
    }
    func windowDidExitFullScreen(_ n: Notification) { if leaving { leaving = false; front() } }
    /// Once you go to another desktop it is a window like any other again, with its green button.
    private func settles() { guard visiting else { return }; visiting = false; if helper { helper = false; NSApp.setActivationPolicy(.regular) }; window.collectionBehavior.remove([.moveToActiveSpace, .fullScreenAuxiliary]); window.collectionBehavior.insert(.fullScreenPrimary) }

    // ---- the page ----
    @objc func load() {
        if asking { return }; asking = true
        let id = wanted; wanted = ""
        DispatchQueue.global(qos: .userInitiated).async {
            let (address, why) = self.ask()
            DispatchQueue.main.async {
                self.asking = false
                if let u = address { self.web.load(URLRequest(url: URL(string: u + (id.isEmpty ? "" : "&chat=" + id)) ?? URL(string: u)!)) } else { self.say(why) }
            }
        }
    }
    /// Where the page is, with a key that works once. LimitRelay tells it; app.json says where that is.
    private func ask() -> (String?, String) {
        let none = "LimitRelay is not on this Mac yet, or it was moved. In Terminal, type:  limitrelay chat icon"
        let p = Process(), out = Pipe(), bad = Pipe(), files = FileManager.default
        if let d = try? Data(contentsOf: state.appendingPathComponent("app.json")), let j = try? JSONSerialization.jsonObject(with: d) as? [String: Any], let node = j["node"] as? String, let cli = j["cli"] as? String, files.isExecutableFile(atPath: node), files.fileExists(atPath: cli) {
            p.executableURL = URL(fileURLWithPath: node); p.arguments = [cli, "chat", "address"]
            if let path = j["path"] as? String { p.environment = ProcessInfo.processInfo.environment.merging(["PATH": path]) { $1 } } // the AI programs are found where your terminal finds them
        } else { // it moved with an update: your terminal knows where to
            p.executableURL = URL(fileURLWithPath: "/bin/zsh"); p.arguments = ["-lic", "limitrelay chat address"]
        }
        p.standardOutput = out; p.standardError = bad; p.standardInput = FileHandle.nullDevice
        p.currentDirectoryURL = files.homeDirectoryForCurrentUser
        do { try p.run() } catch { return (nil, none) }
        let said = String(decoding: out.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self).split(separator: "\n").last.map(String.init)?.trimmingCharacters(in: .whitespaces) ?? "", why = String(decoding: bad.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
        p.waitUntilExit()
        if let u = URL(string: said), ours(u) { return (said, "") }
        return (nil, why.isEmpty ? "LimitRelay did not answer. Try again." : why.contains("not found") ? none : why.contains("EPERM") || why.lowercased().contains("operation not permitted") ? App.drive : String(why.prefix(300)))
    }
    private static let drive = "Your Mac does not let LimitRelay read the drive it is on yet. Press Open Settings, find LimitRelay there, switch on Removable Volumes, and come back."
    private func ours(_ u: URL?) -> Bool { u?.scheme == "http" && ["127.0.0.1", "limitrelay.localhost"].contains(u?.host ?? "") }
    private func say(_ t: String) {
        let safe = t.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
        web.loadHTMLString("<meta name=viewport content='width=device-width'><style>:root{color-scheme:light dark}body{font:16px/1.6 -apple-system;display:grid;place-content:center;height:90vh;margin:0 40px;text-align:center;background:light-dark(#f7f8f7,#111614)}button{font:inherit;font-weight:600;padding:9px 22px;border:0;border-radius:12px;background:#0a8f4a;color:#fff;justify-self:center}</style><p>\(safe)</p><button onclick='webkit.messageHandlers.app.postMessage({again:true})'>Try again</button>" + (t == App.drive ? "<button style='margin-top:12px' onclick='webkit.messageHandlers.app.postMessage({settings:\"files\"})'>Open Settings</button>" : ""), baseURL: nil)
    }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let d = m.body as? [String: Any] else { return }
        if d["again"] as? Bool == true { load() }
        if d["settings"] as? String == "microphone", let u = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone") { NSWorkspace.shared.open(u) }
        if d["settings"] as? String == "files", let u = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders") { NSWorkspace.shared.open(u) }
        if let h = d["figure"] as? String, !h.isEmpty || figure != nil { shows(h) }
        if let s = d["mood"] as? String, let j = s.data(using: .utf8), (try? JSONSerialization.jsonObject(with: j)) is [String: Any] { mood = s; figure?.mood(s) }
        if d["pin"] as? Bool == true, figure != nil { window.miniaturize(nil) }
        if let n = d["asks"] as? Int { NSApp.dockTile.badgeLabel = n > 0 ? String(min(n, 99)) : nil } // chats that wait for your answer
    }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) { tries = 0 }
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
        if (e as NSError).code == NSURLErrorCancelled || (e as NSError).code == 102 { return }
        tries += 1; if tries < 3 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { self.load() } } else { tries = 0; say("The page could not be opened. " + e.localizedDescription) }
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { load() }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler done: @escaping (WKNavigationActionPolicy) -> Void) {
        let u = a.request.url
        if a.shouldPerformDownload { return done(.download) }
        if ours(u) || ["about", "blob"].contains(u?.scheme ?? "") { return done(.allow) }
        done(.cancel); out(u)
    }
    func webView(_ w: WKWebView, decidePolicyFor r: WKNavigationResponse, decisionHandler done: @escaping (WKNavigationResponsePolicy) -> Void) { done(r.canShowMIMEType ? .allow : .download) }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? { if !ours(a.request.url) { out(a.request.url) }; return nil }
    /// A link of an answer, in your own browser or mail program. Nothing else is started from here.
    private func out(_ u: URL?) { if let u = u, ["https", "http", "mailto", "tel"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u) } }
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler done: @escaping (WKPermissionDecision) -> Void) { 
        guard type == .microphone, ["127.0.0.1", "limitrelay.localhost"].contains(o.host), f.isMainFrame else { return done(.deny) }
        // macOS asks you itself, the first time; the page hears of a no and shows the way to the switch
        AVCaptureDevice.requestAccess(for: .audio) { ok in DispatchQueue.main.async { done(ok ? .grant : .deny) } }
    }
    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping ([URL]?) -> Void) {
        let o = NSOpenPanel(); o.allowsMultipleSelection = p.allowsMultipleSelection; o.canChooseDirectories = p.allowsDirectories
        o.beginSheetModal(for: window) { done($0 == .OK ? o.urls : nil) }
    }
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping () -> Void) { let a = NSAlert(); a.messageText = m; a.beginSheetModal(for: window) { _ in done() } }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping (Bool) -> Void) { let a = NSAlert(); a.messageText = m; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel"); a.beginSheetModal(for: window) { done($0 == .alertFirstButtonReturn) } }

    // ---- files it saves: into Downloads, never over one that is there ----
    func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func webView(_ w: WKWebView, navigationResponse: WKNavigationResponse, didBecome d: WKDownload) { d.delegate = self }
    func download(_ d: WKDownload, decideDestinationUsing r: URLResponse, suggestedFilename f: String, completionHandler done: @escaping (URL?) -> Void) {
        let at = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0], one = URL(fileURLWithPath: f).lastPathComponent, base = (one as NSString).deletingPathExtension, ext = (one as NSString).pathExtension
        var to = at.appendingPathComponent(one), n = 2
        while FileManager.default.fileExists(atPath: to.path) { to = at.appendingPathComponent("\(base) \(n)" + (ext.isEmpty ? "" : ".\(ext)")); n += 1 }
        saved[ObjectIdentifier(d)] = to; done(to)
    }
    func downloadDidFinish(_ d: WKDownload) { if let u = saved.removeValue(forKey: ObjectIdentifier(d)) { DistributedNotificationCenter.default().post(name: .init("com.apple.DownloadFileFinished"), object: u.path) } } // the Dock shows it arriving

    // ---- the menu ----
    private func menu() {
        let bar = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) -> NSMenu { let m = NSMenu(title: title), i = NSMenuItem(); items.forEach(m.addItem); i.submenu = m; bar.addItem(i); return m }
        func one(_ t: String, _ s: Selector?, _ k: String = "", _ mods: NSEvent.ModifierFlags = .command, _ to: AnyObject? = nil) -> NSMenuItem { let i = NSMenuItem(title: t, action: s, keyEquivalent: k); i.keyEquivalentModifierMask = mods; i.target = to; return i }
        _ = add("LimitRelay", [one("About LimitRelay", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(), one("Hide LimitRelay", #selector(NSApplication.hide(_:)), "h"), one("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), one("Show All", #selector(NSApplication.unhideAllApplications(_:))), .separator(), one("Quit LimitRelay", #selector(NSApplication.terminate(_:)), "q")])
        _ = add("Edit", [one("Undo", Selector(("undo:")), "z"), one("Redo", Selector(("redo:")), "z", [.command, .shift]), .separator(), one("Cut", #selector(NSText.cut(_:)), "x"), one("Copy", #selector(NSText.copy(_:)), "c"), one("Paste", #selector(NSText.paste(_:)), "v"), one("Paste as Plain Text", #selector(NSTextView.pasteAsPlainText(_:)), "v", [.command, .shift]), one("Select All", #selector(NSText.selectAll(_:)), "a")])
        _ = add("View", [one("Reload", #selector(load), "r", .command, self), one("Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
        NSApp.windowsMenu = add("Window", [one("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), one("Zoom", #selector(NSWindow.performZoom(_:))), one("Close", #selector(NSWindow.performClose(_:)), "w")])
        NSApp.mainMenu = bar
    }
}
let app = NSApplication.shared, delegate = App()
app.delegate = delegate; app.setActivationPolicy(.regular); app.run()
