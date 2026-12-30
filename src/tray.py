# The Linux tray indicator (AppIndicator, as used by Ubuntu and others). Exit 3 when the desktop libraries are missing.
import json, os, re, shutil, subprocess, sys, time, webbrowser

try:
    import gi
    gi.require_version('Gtk', '3.0')
    try:
        gi.require_version('AyatanaAppIndicator3', '0.1')
        from gi.repository import AyatanaAppIndicator3 as Indicator
    except (ValueError, ImportError):
        gi.require_version('AppIndicator3', '0.1')
        from gi.repository import AppIndicator3 as Indicator
    from gi.repository import GLib, Gtk
    sys.dont_write_bytecode = True
    from panel import Notice, Panel, terminal as open_terminal
except (ValueError, ImportError):
    sys.exit(3)

NODE, CLI = sys.argv[1], sys.argv[2]
DOTS = {'ok': '🟢', 'warn': '🟠', 'crit': '🔴'}


def view():
    try:
        return json.loads(subprocess.run([NODE, CLI, 'widget', 'data'], capture_output=True, text=True, timeout=60).stdout)
    except (ValueError, OSError, subprocess.SubprocessError):
        return {'left': None, 'level': 'ok', 'items': []}


def add(menu, text, action=None):
    item = Gtk.MenuItem(label=text)
    if action:
        item.connect('activate', action)
    else:
        item.set_sensitive(False)
    menu.append(item)


def terminal(*words):
    open_terminal(NODE, CLI, *words)


FOLDER = os.environ.get('LIMITRELAY_HOME') or os.path.join(os.path.expanduser('~'), '.limitrelay')
FIGURES = re.compile(r'(claude.*|rows|antigravity|copilot|accounts|look)\.json$')
shown = {'files': None, 'turn': None}  # what the figures on screen were read from, and when the next limit starts again


def figures():
    try:
        return sorted((f.name, f.stat().st_mtime_ns) for f in os.scandir(FOLDER) if FIGURES.match(f.name))
    except OSError:
        return None


def watch():
    if figures() != shown['files'] or (shown['turn'] and time.time() > shown['turn']):
        refresh()
    return True


def refresh(*_):
    shown['files'] = figures()
    data = view()
    shown['turn'] = data.get('turn')
    show(data)
    if panel.get_visible():
        panel.update(data)
    return True


offered = [None, None]  # the version the card was shown for, and the card


def announce(data):
    version = data.get('update') if data.get('nudge') else None
    # once for each version, and again when someone asks
    key = version and (version, (data.get('version') or {}).get('asked'))
    if version and offered[0] != key:
        if offered[1]:
            offered[1].destroy()
        offered[0], offered[1] = key, Notice(data, NODE, CLI)
    elif not version and offered[1]:
        offered[1].destroy()
        offered[1] = None


def show(data):
    announce(data)
    look = data.get('look', {})
    parts = [DOTS[data['level']] if look.get('icon') != 'none' else '']
    if look.get('text') == 'name and percent' and data.get('bar'):
        parts.append(data['bar']['name'])
    limits = (data.get('bar') or {}).get('limits', [])
    if look.get('text') == 'both limits' and limits:
        parts.append(' · '.join(f"{w['short']} {w['left']}%" for w in limits))
    elif look.get('text') != 'none' or look.get('icon') == 'none':
        tight = next((w['short'] + ' ' for w in limits if w['left'] == data['left']), '') if look.get('text') == 'limit and percent' else ''
        parts.append(f"{tight}{data['left']}%")
    indicator.set_label(' '.join(p for p in parts if p) if data['left'] is not None else 'LimitRelay', '🟢 100%')
    menu = Gtk.Menu()
    opener = Gtk.MenuItem(label='Open panel')
    opener.connect('activate', lambda *_: panel.open(data))
    menu.append(opener)
    add(menu, 'Open your chats', lambda *_: subprocess.Popen([NODE, CLI, 'widget', 'chats']))
    add(menu, f"LimitRelay · {'used' if data.get('look', {}).get('figures') == 'used' else 'room left'}")
    for p in data.get('problems', []):
        add(menu, f"⚠  {p['name']}: {p['text']}", lambda _, u=p['url']: webbrowser.open(u))
    if data.get('update'):
        add(menu, f"⬆  Update to {data['update']}", lambda *_: terminal('update', '--close'))
    for i in data['items']:
        add(menu, f"{DOTS[i['level']]} {i['name']}   {i['bar']}  {i['left']}%")
        add(menu, f"      {i['detail']}")
        for w in i.get('windows', []):
            if w.get('out'):
                add(menu, f"      ⚠ {w['tag']} runs out in {w['out']} at this pace")
    menu.append(Gtk.SeparatorMenuItem())
    for a in data.get('accounts', []):
        parent = Gtk.MenuItem(label=f"{a['name']} account: {a['selected']}")
        sub = Gtk.Menu()
        def run(*words):
            subprocess.Popen([NODE, CLI, *words])
        for n in a['names']:
            one = Gtk.MenuItem(label=('✓  ' if n == a['selected'] else '     ') + a['labels'][a['names'].index(n)])
            own = Gtk.Menu()
            add(own, 'Open a window with it…', lambda _, t=a['tool'], n=n: run('widget', 'open', t, n))
            add(own, 'Switch to it', lambda _, t=a['tool'], n=n: run('widget', 'switch', t, n))
            add(own, 'Always use for a project…', lambda _, t=a['tool'], n=n: run('widget', 'pin', t, n))
            add(own, 'Rename, sign in or remove…', lambda _, t=a['tool'], n=n: run('widget', 'change', t, n) if shutil.which('zenity') else terminal('accounts'))
            one.set_submenu(own)
            sub.append(one)
        add(sub, 'Add another account…', lambda _, t=a['tool']: run('widget', 'add', t) if shutil.which('zenity') else terminal('accounts', 'add', t))
        parent.set_submenu(sub)
        menu.append(parent)
    if data.get('accounts'):
        add(menu, 'Manage accounts…', lambda *_: subprocess.Popen([NODE, CLI, 'widget', 'manage']) if shutil.which('zenity') else terminal('accounts'))
    for s in data.get('switches', []):
        add(menu, f"⇄  {s['title']}", lambda *_, s=s: subprocess.Popen([NODE, CLI, 'widget', 'switch', s['tool'], s['account']]))
    if data.get('move') and shutil.which('zenity'):
        add(menu, '➜  Move work to another AI…', lambda *_: subprocess.Popen([NODE, CLI, 'widget', 'move']))
    if data.get('resume') and shutil.which('zenity'):
        tool = data['resume']['tool']
        add(menu, f"◷  {data['resume']['title']}", lambda *_: subprocess.Popen([NODE, CLI, 'widget', 'continue', tool]))
    if data.get('best'):
        add(menu, f"▶  Start work in {data['best']}", lambda *_: terminal('go'))
    if shutil.which('zenity'):
        if data.get('desktop'):
            add(menu, 'Desktop apps…', lambda *_: subprocess.Popen([NODE, CLI, 'widget', 'apps']))
        add(menu, 'Customize…', lambda *_: subprocess.Popen([NODE, CLI, 'widget', 'customize']))
    at = Gtk.MenuItem(label='Offer to switch')
    levels = Gtk.Menu()
    for value in (50, 70, 80, 90, 'always', 'never'):
        words = f'At {value}% used' if isinstance(value, int) else value.title()
        add(levels, ('✓  ' if data.get('offer') == value else '     ') + words, lambda _, v=value: (subprocess.run([NODE, CLI, 'widget', 'offer', str(v)], timeout=60), refresh()))
    at.set_submenu(levels)
    menu.append(at)
    add(menu, 'Refresh', refresh)
    add(menu, 'Control from your phone', lambda *_: terminal('remote'))
    extra = data.get('supporters') or {}
    if extra and not extra.get('on'):
        at = Gtk.MenuItem(label='🔒  For supporters')
        rows = Gtk.Menu()
        add(rows, 'One step left: the app file…' if extra.get('left') else 'I have a key…', lambda *_: subprocess.Popen([NODE, CLI, 'widget', 'unlock', 'key']) if shutil.which('zenity') else terminal('supporter'))
        for o in extra['items']:
            add(rows, o['title'], lambda *_, o=o: subprocess.Popen([NODE, CLI, 'widget', 'unlock', o['id']]) if shutil.which('zenity') else terminal('supporter'))
        add(rows, 'How to pay', lambda *_: subprocess.Popen([NODE, CLI, 'widget', 'unlock', 'pay']) if shutil.which('zenity') else terminal('supporter', 'pay'))
        at.set_submenu(rows)
        menu.append(at)
    if data.get('pcs') is not None:
        at = Gtk.MenuItem(label='Computers')
        rows = Gtk.Menu()
        for c in data['pcs']:
            add(rows, c['name'], lambda *_, c=c: subprocess.Popen([NODE, CLI, 'widget', 'pc', c['id']]))
        add(rows, 'All computers, or add one…', lambda *_: subprocess.Popen([NODE, CLI, 'widget', 'pc']))
        add(rows, 'Let another PC use this one…', lambda *_: terminal('pc', 'share'))
        at.set_submenu(rows)
        menu.append(at)
    add(menu, 'Restart the widget', lambda *_: subprocess.Popen([NODE, CLI, 'widget', 'restart'], start_new_session=True))
    if not data.get('update'):
        add(menu, 'Check for updates', lambda *_: subprocess.Popen([NODE, CLI, 'update', '--check', '--notify']))
    add(menu, ('✓  ' if data.get('atLogin') else '') + 'Start at login', lambda *_, on=data.get('atLogin'): (subprocess.run([NODE, CLI, 'widget', 'logout' if on else 'login'], timeout=60), refresh()))
    for text, key in (('♥  Support LimitRelay', 'support'), ('★  Star on GitHub', 'star'), ('☺  Send feedback', 'feedback'), ('More from WasiAxis', 'site'), ('WhatsApp us', 'whatsapp')):
        url = data.get('links', {}).get(key) if data.get('look', {}).get('links') != 'hidden' else None
        if url:
            add(menu, f"More from {data.get('owner', 'WasiAxis')}" if key == 'site' else text, lambda _, u=url: webbrowser.open(u))
    add(menu, 'Quit', lambda *_: Gtk.main_quit())
    if data.get('credit'):
        add(menu, data['credit'])
    menu.show_all()
    indicator.set_menu(menu)
    # a middle click on the icon opens the panel straight away
    indicator.set_secondary_activate_target(opener)


indicator = Indicator.Indicator.new('limitrelay', 'utilities-system-monitor', Indicator.IndicatorCategory.APPLICATION_STATUS)
indicator.set_status(Indicator.IndicatorStatus.ACTIVE)
panel = Panel(NODE, CLI, view, show)
refresh()
GLib.timeout_add_seconds(30, refresh)
GLib.timeout_add_seconds(1, watch)
Gtk.main()
