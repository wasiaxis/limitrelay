# The Linux tray indicator (AppIndicator, as used by Ubuntu and others). Exit 3 when the desktop libraries are missing.
import json, shutil, subprocess, sys, webbrowser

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


def terminal(word):
    for emulator, flag in (('x-terminal-emulator', '-e'), ('gnome-terminal', '--'), ('konsole', '-e'), ('xterm', '-e')):
        if shutil.which(emulator):
            subprocess.Popen([emulator, flag, NODE, CLI, word])
            return


def refresh(*_):
    data = view()
    indicator.set_label(f"{DOTS[data['level']]} {data['left']}%" if data['left'] is not None else 'LimitRelay', '🟢 100%')
    menu = Gtk.Menu()
    add(menu, 'LimitRelay · room left')
    for p in data.get('problems', []):
        add(menu, f"⚠  {p['name']}: {p['text']}", lambda _, u=p['url']: webbrowser.open(u))
    if data.get('update'):
        add(menu, f"⬆  Update to {data['update']}", lambda *_: terminal('update'))
    for i in data['items']:
        add(menu, f"{DOTS[i['level']]} {i['name']}   {i['bar']}  {i['left']}%")
        add(menu, f"      {i['detail']}")
        for w in i.get('windows', []):
            if w.get('out'):
                add(menu, f"      ⚠ {w['tag']} runs out in {w['out']} at this pace")
    menu.append(Gtk.SeparatorMenuItem())
    if data.get('best'):
        add(menu, f"▶  Start work in {data['best']}", lambda *_: terminal('go'))
    add(menu, 'Refresh', refresh)
    add(menu, ('✓  ' if data.get('atLogin') else '') + 'Start at login', lambda *_, on=data.get('atLogin'): (subprocess.run([NODE, CLI, 'widget', 'logout' if on else 'login'], timeout=60), refresh()))
    for text, key in (('♥  Support LimitRelay', 'support'), ('★  Star on GitHub', 'star'), ('More from WasiAxis', 'site'), ('WhatsApp us', 'whatsapp')):
        url = data.get('links', {}).get(key)
        if url:
            add(menu, text, lambda _, u=url: webbrowser.open(u))
    add(menu, 'Quit', lambda *_: Gtk.main_quit())
    menu.show_all()
    indicator.set_menu(menu)
    return True


indicator = Indicator.Indicator.new('limitrelay', 'utilities-system-monitor', Indicator.IndicatorCategory.APPLICATION_STATUS)
indicator.set_status(Indicator.IndicatorStatus.ACTIVE)
refresh()
GLib.timeout_add_seconds(30, refresh)
Gtk.main()
