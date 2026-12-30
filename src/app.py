"""LimitRelay as a Linux app: your chats in a window of its own, without a browser (the Mac has src/mac/app.swift).

app.py NODE CLI STATE [CHAT]: the window. It shows the page that LimitRelay serves on this computer alone; anything else opens
in your browser. app.py --figure STATE: the assistant's figure over your other windows, a program of its own because only X11
lets a window choose its place. Says "ready" once it is there, or "no" when this Linux has no web view: a browser is used then.
"""
import json
import os
import subprocess
import sys
import threading
from urllib.parse import urlsplit

FIGURE = sys.argv[1] == "--figure"
if FIGURE and os.environ.get("DISPLAY"):
    os.environ["GDK_BACKEND"] = "x11"
try:
    import gi
    gi.require_version("Gtk", "3.0")
    try:
        gi.require_version("WebKit2", "4.1")
    except ValueError:
        gi.require_version("WebKit2", "4.0")
    from gi.repository import Gdk, GLib, Gtk, WebKit2
    GLib.set_prgname("limitrelay")
    Gdk.set_program_class("limitrelay")
    if not Gtk.init_check(None)[0]:
        raise RuntimeError("no screen")
except Exception as e:
    print("no", e, flush=True)
    sys.exit(3)

STATE = sys.argv[2] if FIGURE else sys.argv[3]
HOSTS = ("127.0.0.1", "limitrelay.localhost")


def kept(name, want):
    """Where a window was, when that is still on a screen."""
    try:
        with open(os.path.join(STATE, name)) as fh:
            all_ = [int(x) for x in fh.read().split()]
        d = Gdk.Display.get_default()
        for i in range(d.get_n_monitors()):
            g = d.get_monitor(i).get_geometry()
            if len(all_) >= want and g.x - 40 <= all_[0] < g.x + g.width - 40 and g.y - 40 <= all_[1] < g.y + g.height - 40:
                return all_
    except (OSError, ValueError):
        pass
    return None


def keep(name, *all_):
    try:
        with open(os.path.join(STATE, name), "w") as fh:
            fh.write(" ".join(str(int(x)) for x in all_))
    except OSError:
        pass


def reads(result):
    """What a page said, as Python has it."""
    value = result.get_js_value() if hasattr(result, "get_js_value") else result
    try:
        return json.loads(value.to_json(0))
    except (TypeError, ValueError):
        return None


def tells(web, js):
    if hasattr(web, "evaluate_javascript"):
        web.evaluate_javascript(js, -1, None, None, None, None, None)
    else:
        web.run_javascript(js, None, None, None)


# ---- the figure ----

def figure():
    html = json.loads(sys.stdin.readline())
    w = Gtk.Window(type=Gtk.WindowType.TOPLEVEL, title="LimitRelay assistant", decorated=False)
    w.set_type_hint(Gdk.WindowTypeHint.UTILITY)
    w.set_keep_above(True)
    w.stick()
    w.set_accept_focus(False)
    w.set_skip_taskbar_hint(True)
    w.set_skip_pager_hint(True)
    w.set_default_size(176, 208)
    seen = w.get_screen().get_rgba_visual()
    if seen and w.get_screen().is_composited():
        w.set_visual(seen)
        w.set_app_paintable(True)
    m = WebKit2.UserContentManager()
    act = lambda a: print(a, flush=True)
    m.connect("script-message-received::figure", lambda _, r: act(reads(r)) if reads(r) in ("mute", "sound", "large", "end") else None)
    m.register_script_message_handler("figure")
    web = WebKit2.WebView(user_content_manager=m)
    web.set_size_request(124, 147)
    shape = Gdk.Geometry()
    shape.min_width, shape.min_height, shape.max_width, shape.max_height = 124, 147, 440, 520
    shape.min_aspect = shape.max_aspect = 176 / 208
    w.set_geometry_hints(None, shape, Gdk.WindowHints.MIN_SIZE | Gdk.WindowHints.MAX_SIZE | Gdk.WindowHints.ASPECT)
    web.set_background_color(Gdk.RGBA(0, 0, 0, 0))
    web.connect("context-menu", lambda *_: True)

    def edge(e):  # the corners and sides make it larger or smaller
        a, b, m = *w.get_size(), 13
        v = "NORTH" if e.y < m else "SOUTH" if e.y > b - m else ""
        h = "WEST" if e.x < m else "EAST" if e.x > a - m else ""
        return getattr(Gdk.WindowEdge, v + ("_" if v and h else "") + h) if v or h else None

    def moved(_, e):
        side = edge(e)
        web.get_window().set_cursor(Gdk.Cursor.new_from_name(w.get_display(), side.value_nick.replace("north", "n").replace("south", "s").replace("west", "w").replace("east", "e").replace("-", "") + "-resize") if side is not None else None)
        return False

    def pressed(_, e):  # everything but its buttons is the handle; two clicks go back to the conversation
        a, b = w.get_size()
        k = a / 176
        if e.button != 1 or (e.y > b - 50 * k and abs(e.x - a / 2) < 66 * k):
            return False
        side = edge(e)
        if side is not None and e.type == Gdk.EventType.BUTTON_PRESS:
            w.begin_resize_drag(side, e.button, int(e.x_root), int(e.y_root), e.time)
            return True
        if e.type == Gdk.EventType.DOUBLE_BUTTON_PRESS:
            act("large")
        elif e.type == Gdk.EventType.BUTTON_PRESS:
            w.begin_move_drag(e.button, int(e.x_root), int(e.y_root), e.time)
        return True
    web.connect("button-press-event", pressed)
    web.connect("motion-notify-event", moved)
    w.add(web)
    web.load_html(html, None)
    at = kept("figure-place", 2)
    g = (Gdk.Display.get_default().get_primary_monitor() or Gdk.Display.get_default().get_monitor(0)).get_workarea()
    if at and len(at) > 3:
        w.set_default_size(at[2], at[3])
    w.move(*(at[:2] if at else (g.x + g.width - 196, g.y + g.height - 232)))
    w.connect("configure-event", lambda *_: keep("figure-place", *w.get_position(), *w.get_size()) if w.get_visible() else None)

    def listen():
        for line in sys.stdin:
            GLib.idle_add(does, line)
        GLib.idle_add(Gtk.main_quit)

    def does(line):
        d = json.loads(line)
        if "show" in d:
            w.show_all() if d["show"] else w.hide()
            if d["show"]:
                w.set_keep_above(True)
        if "mood" in d:
            tells(web, "window.mood && mood(%s)" % json.dumps(d["mood"]))
    threading.Thread(target=listen, daemon=True).start()
    Gtk.main()


# ---- the window ----

class App:
    def __init__(self, node, cli, chat):
        self.node, self.cli, self.wanted = node, cli, chat
        self.asking, self.tries, self.child, self.mood, self.over, self.told = False, 0, None, None, False, False
        self.go, self.mine = os.path.join(STATE, "app-window.go"), os.path.join(STATE, "app-window.json")
        m = WebKit2.UserContentManager()
        m.connect("script-message-received::app", lambda _, r: self.said(reads(r)))
        m.register_script_message_handler("app")
        data = WebKit2.WebsiteDataManager(base_data_directory=os.path.join(STATE, "webview"), base_cache_directory=os.path.join(STATE, "webview", "cache"))
        ctx = WebKit2.WebContext(website_data_manager=data)
        ctx.connect("download-started", self.download)
        self.web = web = WebKit2.WebView(web_context=ctx, user_content_manager=m)
        s = web.get_settings()
        s.set_user_agent_with_application_details("LimitRelayDesk", "3")
        s.set_enable_media_stream(True)
        s.set_enable_developer_extras(False)
        s.set_media_playback_requires_user_gesture(False)
        for name in ("enable-webrtc", "enable-mediasource"):
            if s.find_property(name):
                s.set_property(name, True)
        web.connect("permission-request", self.may)
        web.connect("decide-policy", self.policy)
        web.connect("create", lambda _, a: self.out(a.get_request().get_uri()))
        web.connect("load-changed", self.loaded)
        web.connect("load-failed", self.failed)
        web.connect("web-process-terminated", lambda *_: self.load())
        web.connect("notify::title", lambda *_: self.title())
        self.waits = 0
        self.window = w = Gtk.Window(title="LimitRelay")
        w.set_size_request(380, 420)
        icon = os.path.join(os.path.dirname(os.path.abspath(__file__)), "icon.png")
        if os.path.exists(icon):
            w.set_icon_from_file(icon)
        at = kept("app-place", 5)
        if at:
            w.set_default_size(at[2], at[3])
            w.move(at[0], at[1])
        else:
            w.set_default_size(1080, 820)
        if not at or at[4]:
            w.maximize()
        w.add(web)
        w.connect("delete-event", self.closes)
        w.connect("destroy", lambda *_: self.quit())
        w.connect("window-state-event", lambda *_: bool(GLib.idle_add(self.place)) and False)  # not True: GTK is to see it too
        w.connect("notify::is-active", lambda *_: GLib.timeout_add(150, self.place))
        w.connect("key-press-event", self.key)
        w.show_all()
        w.present()
        with open(self.mine, "w") as fh:
            json.dump({"pid": os.getpid()}, fh)
        print("ready", flush=True)
        GLib.timeout_add(300, self.look)
        self.load()

    def title(self):
        name = self.web.get_title() or "LimitRelay"
        self.window.set_title("(%d) %s" % (self.waits, name) if self.waits else name)

    def key(self, _, e):
        ctrl, k = e.state & Gdk.ModifierType.CONTROL_MASK, Gdk.keyval_name(e.keyval)
        if k == "F11":
            full = self.window.get_window().get_state() & Gdk.WindowState.FULLSCREEN
            self.window.unfullscreen() if full else self.window.fullscreen()
        elif ctrl and k in ("q", "Q"):
            self.quit()
        elif ctrl and k in ("plus", "equal", "KP_Add"):
            self.web.set_zoom_level(min(3, self.web.get_zoom_level() + 0.1))
        elif ctrl and k in ("minus", "KP_Subtract"):
            self.web.set_zoom_level(max(0.5, self.web.get_zoom_level() - 0.1))
        elif ctrl and k in ("0", "KP_0"):
            self.web.set_zoom_level(1)
        else:
            return False
        return True

    # one window: a second start leaves word here
    def look(self):
        try:
            with open(self.go) as fh:
                chat = fh.read().strip()
            os.unlink(self.go)
        except OSError:
            return True
        self.front()
        if chat.isdigit():
            if self.web.get_uri() and not self.asking:
                tells(self.web, "location.hash = 'chat=%s'" % chat)
            else:
                self.wanted = chat
        return True

    def front(self):
        self.window.deiconify()
        self.window.show()
        self.window.present_with_time(Gtk.get_current_event_time() or Gdk.CURRENT_TIME)
        self.place()

    # ---- the page ----
    def load(self):
        if self.asking:
            return
        self.asking = True
        chat, self.wanted = self.wanted, ""

        def ask():
            env = dict(os.environ)
            try:
                with open(os.path.join(STATE, "app.json")) as fh:
                    env["PATH"] = json.load(fh).get("path") or env.get("PATH", "")  # the AI programs are found where your terminal finds them
            except (OSError, ValueError):
                pass
            try:
                r = subprocess.run([self.node, self.cli, "chat", "address"], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=60, env=env)
                url, why = (r.stdout.strip().split("\n") or [""])[-1], r.stderr.strip()[:300]
            except (OSError, subprocess.SubprocessError) as e:
                url, why = "", str(e)[:300]
            GLib.idle_add(answer, url, why)

        def answer(url, why):
            self.asking = False
            if self.ours(url):
                self.web.load_uri(url + ("&chat=" + chat if chat.isdigit() else ""))
            else:
                self.say(why or "LimitRelay did not answer. Try again.")
        threading.Thread(target=ask, daemon=True).start()

    @staticmethod
    def ours(url):
        u = urlsplit(url or "")
        return u.scheme == "http" and u.hostname in HOSTS

    def say(self, text):
        self.web.load_html("<style>:root{color-scheme:light dark}body{font:16px/1.6 system-ui;display:grid;place-content:center;height:90vh;margin:0 40px;text-align:center}button{font:inherit;font-weight:600;padding:9px 22px;border:0;border-radius:12px;background:#0a8f4a;color:#fff;justify-self:center}</style><p>%s</p><button onclick='webkit.messageHandlers.app.postMessage({again:true})'>Try again</button>" % GLib.markup_escape_text(text), None)

    def loaded(self, _, how):
        if how == WebKit2.LoadEvent.FINISHED:
            self.tries = 0

    def failed(self, _, how, url, error):
        if error.matches(WebKit2.network_error_quark(), WebKit2.NetworkError.CANCELLED) or error.matches(WebKit2.policy_error_quark(), WebKit2.PolicyError.FRAME_LOAD_INTERRUPTED_BY_POLICY_CHANGE):
            return True
        self.tries += 1
        if self.tries < 3:
            GLib.timeout_add(600, lambda: self.load())
        else:
            self.tries = 0
            self.say("The page could not be opened. " + error.message)
        return True

    def may(self, _, r):
        if isinstance(r, WebKit2.UserMediaPermissionRequest) and WebKit2.user_media_permission_is_for_audio_device(r) and not WebKit2.user_media_permission_is_for_video_device(r) and self.ours(self.web.get_uri()):
            r.allow()
        else:
            r.deny()
        return True

    def policy(self, _, d, kind):
        if kind == WebKit2.PolicyDecisionType.RESPONSE:
            if d.is_mime_type_supported():
                return False
            d.download()
            return True
        url = d.get_navigation_action().get_request().get_uri()
        if kind == WebKit2.PolicyDecisionType.NAVIGATION_ACTION and (self.ours(url) or urlsplit(url).scheme in ("about", "blob", "data")):
            return False
        d.ignore()
        self.out(url)
        return True

    def out(self, url):
        """A link of an answer, in your own browser or mail program. Nothing else is started from here."""
        if urlsplit(url or "").scheme in ("https", "http", "mailto", "tel") and not self.ours(url):
            try:
                Gtk.show_uri_on_window(self.window, url, Gdk.CURRENT_TIME)
            except GLib.Error as e:
                print(e.message, file=sys.stderr)

    def download(self, _, d):
        def where(d, name):
            top = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD) or os.path.expanduser("~")
            os.makedirs(top, exist_ok=True)
            base, ext = os.path.splitext(os.path.basename(name or "") or "file")
            to, n = os.path.join(top, base + ext), 2
            while os.path.exists(to):  # never over one that is there
                to, n = os.path.join(top, "%s %d%s" % (base, n, ext)), n + 1
            d.set_destination(GLib.filename_to_uri(to, None))
            return True
        d.connect("decide-destination", where)

    # ---- what the page asks for ----
    def said(self, d):
        if not isinstance(d, dict) or not (self.ours(self.web.get_uri()) or d.get("again")):
            return
        if d.get("again") is True:
            self.load()
        if d.get("settings") == "microphone":
            for cmd in (["gnome-control-center", "microphone"], ["gnome-control-center", "sound"], ["systemsettings", "kcm_pulseaudio"], ["pavucontrol"]):
                try:
                    subprocess.Popen(cmd, start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    break
                except OSError:
                    continue
        if isinstance(d.get("figure"), str):
            self.shows(d["figure"])
        if isinstance(d.get("mood"), str):
            try:
                self.mood = json.loads(d["mood"])
                self.tell(mood=self.mood)
            except ValueError:
                pass
        if d.get("pin") is True and self.child:
            self.window.iconify()
        if isinstance(d.get("asks"), int) and d["asks"] != self.waits:
            self.waits = max(0, min(99, d["asks"]))
            self.window.set_urgency_hint(self.waits > 0 and not self.window.is_active())
            self.title()

    # ---- the assistant's figure ----
    def tell(self, **what):
        if self.child:
            try:
                self.child.stdin.write(json.dumps(what) + "\n")
                self.child.stdin.flush()
            except OSError:
                self.child = None

    def shows(self, html):
        old, self.child = self.child, None
        if old:
            old.stdin.close()
        if not html:
            if not self.window.get_visible():
                self.quit()
            return
        self.child = child = subprocess.Popen([sys.executable, "-I", os.path.abspath(__file__), "--figure", STATE], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.told = None
        try:
            child.stdin.write(json.dumps(html) + "\n")
            child.stdin.flush()
        except OSError:
            self.child = None
            return

        def listen():
            for line in child.stdout:
                GLib.idle_add(self.act, line.strip())
            child.wait()
        threading.Thread(target=listen, daemon=True).start()
        if self.mood:
            GLib.timeout_add(700, lambda: self.tell(mood=self.mood))
        self.place()

    def act(self, a):
        if a not in ("mute", "sound", "large", "end"):
            return
        if a == "large":
            self.front()
        tells(self.web, "talk_.act('%s')" % a)

    def place(self):
        """The figure is there whenever the conversation itself is not in front."""
        w = self.window.get_window()
        small = bool(w and w.get_state() & Gdk.WindowState.ICONIFIED)
        want = not (self.window.is_active() and self.window.get_visible() and not small)
        if self.child and want != self.told:
            self.told = want
            self.tell(show=want)
        return False

    def closes(self, *_):
        if self.child:  # closing the window does not hang up: the figure stays, and ends it when you say so
            self.window.hide()
            self.place()
            return True
        self.quit()
        return True

    def quit(self):
        w = self.window
        if self.over:
            return
        self.over = True
        if w.get_window() and w.get_visible():
            keep("app-place", *w.get_position(), *w.get_size(), w.is_maximized())
        if self.child:
            self.child.stdin.close()
        try:
            os.unlink(self.mine)
        except OSError:
            pass
        Gtk.main_quit()


if FIGURE:
    figure()
else:
    app = App(sys.argv[1], sys.argv[2], sys.argv[4] if len(sys.argv) > 4 else "")
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, 15, lambda: app.quit())
    Gtk.main()
