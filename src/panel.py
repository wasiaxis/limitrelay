# The Linux panel: the same cards, accounts and history as on the Mac and Windows, drawn with GTK 3.
# Opened from the tray menu. `python3 panel.py --png out.png view.json [history]` draws it into a picture instead.
import calendar, datetime, json, math, os, shutil, subprocess, sys, threading, webbrowser

import gi
gi.require_version('Gtk', '3.0')
gi.require_version('Gdk', '3.0')
from gi.repository import Gdk, GdkPixbuf, GLib, Gtk, Pango

WIDTH = 360
BRAND = {'claude': (217, 119, 87), 'codex': (16, 163, 127), 'antigravity': (86, 120, 246), 'copilot': (137, 87, 229), 'deepseek': (77, 107, 254), 'opencode': (96, 104, 122), 'cursor': (72, 78, 92)}
MARKS = {'claude': 'Cl', 'codex': 'GP', 'antigravity': 'Ag', 'copilot': 'Cp', 'deepseek': 'Ds', 'opencode': 'Oc', 'cursor': 'Cu'}
LEVEL = {'ok': (58, 208, 118), 'warn': (250, 168, 40), 'crit': (255, 98, 98)}
DARK = {'back': '#202024', 'ink': '#f2f3f6', 'soft': '#b2b6c0', 'faint': '#92969f', 'tile': 'rgba(255,255,255,0.07)', 'track': (1, 1, 1, 0.16)}
LIGHT = {'back': '#f4f6fb', 'ink': '#11141c', 'soft': '#424858', 'faint': '#606778', 'tile': '#ffffff', 'track': (0.1, 0.18, 0.35, 0.13)}


def terminal(node, cli, *words):
    for emulator, flag in (('x-terminal-emulator', '-e'), ('gnome-terminal', '--'), ('konsole', '-e'), ('xterm', '-e')):
        if shutil.which(emulator):
            subprocess.Popen([emulator, flag, node, cli, *words])
            return


def dark(theme):
    if theme in ('dark', 'light'):
        return theme == 'dark'
    settings = Gtk.Settings.get_default()
    return bool(settings) and (settings.get_property('gtk-application-prefer-dark-theme') or 'dark' in str(settings.get_property('gtk-theme-name')).lower())


def style(colours, accent):
    r, g, b = accent
    css = f"""
    .lr {{ background: {colours['back']}; color: {colours['ink']}; font-size: 13px; }}
    .lr label {{ color: {colours['ink']}; }}
    .lr .title {{ font-size: 18px; font-weight: bold; }}
    .lr .soft {{ color: {colours['soft']}; font-size: 11px; }}
    .lr .faint {{ color: {colours['faint']}; font-size: 11px; }}
    .lr .head {{ color: {colours['faint']}; font-size: 11px; font-weight: bold; }}
    .lr .name {{ font-weight: bold; }}
    .lr .tile {{ background: {colours['tile']}; border-radius: 10px; padding: 8px 10px; }}
    .lr button {{ background: {colours['tile']}; background-image: none; border: 1px solid transparent; border-radius: 9px; box-shadow: none; padding: 4px 9px; text-shadow: none; }}
    .lr button:hover {{ background: rgba({r},{g},{b},0.24); border-color: rgb({r},{g},{b}); }}
    .lr button.on {{ background: rgba(58,208,118,0.16); border-color: rgb(58,208,118); }}
    .lr button.row {{ background: transparent; }}
    .lr button.row:hover {{ background: rgba({r},{g},{b},0.24); }}
    .lr button.sponsor {{ background: rgba(232,90,150,0.16); border-radius: 12px; padding: 1px 10px; }}
    .lr button.sponsor label {{ color: rgb(232,90,150); font-weight: bold; }}
    .lr button.ready {{ background: rgba(52,199,120,0.16); border-radius: 10px; padding: 4px 12px; }}
    .lr button.ready label {{ color: rgb(52,199,120); font-weight: bold; }}
    .lr button.primary {{ background: rgb(52,199,120); border-radius: 10px; padding: 6px 18px; }}
    .lr button.primary label {{ color: white; font-weight: bold; }}
    .lr .lead {{ font-size: 15px; font-weight: bold; }}
    .lr .time {{ font-size: 28px; font-weight: bold; }}
    .lr .date {{ color: rgb({r},{g},{b}); font-weight: bold; }}
    .lr .today {{ background: rgb({r},{g},{b}); color: white; border-radius: 14px; font-weight: bold; }}
    """
    provider = Gtk.CssProvider()
    provider.load_from_data(css.encode())
    Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)


def label(words, klass=None, wrap=False, end=False):
    one = Gtk.Label(label=str(words))
    one.set_xalign(1 if end else 0)
    if klass:
        one.get_style_context().add_class(klass)
    if wrap:
        one.set_line_wrap(True)
        one.set_max_width_chars(44)
    else:
        one.set_ellipsize(Pango.EllipsizeMode.END)
    return one


def box(vertical=True, gap=0, klass=None):
    one = Gtk.Box(orientation=Gtk.Orientation.VERTICAL if vertical else Gtk.Orientation.HORIZONTAL, spacing=gap)
    if klass:
        one.get_style_context().add_class(klass)
    return one


MONTHS = ('January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December')
DAYS = ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')


def button(child, action, klass=None):
    one = Gtk.Button()
    one.add(label(child) if isinstance(child, str) else child)
    if isinstance(child, str):
        one.get_child().set_xalign(0.5)
        one.get_child().set_ellipsize(Pango.EllipsizeMode.NONE)
    if klass:
        one.get_style_context().add_class(klass)
    one.connect('clicked', lambda w: action(w))
    return one


def canvas(width, height, draw):
    area = Gtk.DrawingArea()
    area.set_size_request(width, height)
    area.set_valign(Gtk.Align.CENTER)
    area.connect('draw', lambda w, cr: draw(cr, w.get_allocated_width(), w.get_allocated_height()) or False)
    return area


def paint(cr, colour, alpha=1):
    cr.set_source_rgba(colour[0] / 255, colour[1] / 255, colour[2] / 255, alpha)


def rounded(cr, x, y, w, h, r):
    r = min(r, w / 2, h / 2)
    cr.new_sub_path()
    for cx, cy, a in ((x + w - r, y + r, -90), (x + w - r, y + h - r, 0), (x + r, y + h - r, 90), (x + r, y + r, 180)):
        cr.arc(cx, cy, r, math.radians(a), math.radians(a + 90))
    cr.close_path()


def centred(cr, words, x, y, size):
    cr.select_font_face('Sans', 0, 1)
    cr.set_font_size(size)
    e = cr.text_extents(words)
    cr.move_to(x - e.width / 2 - e.x_bearing, y - e.height / 2 - e.y_bearing)
    cr.show_text(words)


class View:
    """Everything inside the panel, made afresh from the figures each time they change."""

    def __init__(self, data, run, show, page, month=0, shift=None):
        self.v, self.run, self.show, self.page = data, run, show, page
        self.month, self.shift = month, shift
        look = data.get('look', {})
        self.colours = DARK if dark(look.get('theme')) else LIGHT
        self.accent = look.get('rgb') or (30, 158, 98)
        style(self.colours, self.accent)

    def widget(self):
        page = box(gap=6)
        page.set_size_request(WIDTH, -1)
        page.set_border_width(10)
        pages = {'history': self.history, 'switch': self.switch, 'calendar': self.calendar, 'focus': self.focus, 'tasks': self.tasks, 'remind': self.reminders, 'account': self.account}
        if self.page.startswith('task:'):
            self.task(page, int(self.page[5:]))
        else:
            pages.get(self.page, self.main)(page)
        if self.v.get('credit'):
            page.pack_start(label(self.v['credit'], 'faint'), False, False, 2)
        outer = box(klass='lr')
        outer.add(page)
        return outer

    def meter(self, left, level, width=84):
        def draw(cr, w, h):
            cr.set_source_rgba(*self.colours['track'])
            rounded(cr, 0, 0, w, h, 3)
            cr.fill()
            if left > 0:
                paint(cr, LEVEL[level])
                rounded(cr, 0, 0, max(6, w * min(100, left) / 100), h, 3)
                cr.fill()
        return canvas(width, 6, draw)

    def badge(self, provider, live=False):
        def draw(cr, w, h):
            paint(cr, BRAND.get(provider, (96, 104, 122)))
            rounded(cr, 0, 3, 22, 22, 6)
            cr.fill()
            paint(cr, (255, 255, 255))
            centred(cr, MARKS.get(provider, provider[:2].title()), 11, 14, 10)
            if live:
                paint(cr, LEVEL['ok'])
                cr.arc(22, 5, 4, 0, 2 * math.pi)
                cr.fill()
        return canvas(27, 28, draw)

    def ink(self, key):
        code = self.colours[key]
        return tuple(int(code[i:i + 2], 16) for i in (1, 3, 5)) if isinstance(code, str) else None

    def clock(self, page):
        """A dial with hands, the time and the date. Pressing it opens the calendar."""
        def dial(cr, w, h):
            now = datetime.datetime.now()
            paint(cr, self.accent, 0.14)
            cr.arc(30, 30, 29, 0, 2 * math.pi)
            cr.fill()

            def hand(turn, start, end, wide, colour):
                angle = turn * 2 * math.pi
                paint(cr, colour)
                cr.set_line_width(wide)
                cr.set_line_cap(1)  # round
                cr.move_to(30 + math.sin(angle) * start, 30 - math.cos(angle) * start)
                cr.line_to(30 + math.sin(angle) * end, 30 - math.cos(angle) * end)
                cr.stroke()

            ink = self.ink('ink') or (128, 128, 128)
            for n in range(12):
                hand(n / 12, 23 if n % 3 == 0 else 25, 27, 2 if n % 3 == 0 else 1, (140, 140, 150))
            hand((now.hour % 12 + now.minute / 60) / 12, -3, 15, 3.5, ink)
            hand((now.minute + now.second / 60) / 60, -4, 22, 2.5, ink)
            hand(now.second / 60, -7, 24, 1, self.accent)

        face = canvas(60, 60, dial)
        time = label('', 'time')
        date = label('', 'date')
        words = box()
        words.set_valign(Gtk.Align.CENTER)
        words.pack_start(time, False, False, 0)
        words.pack_start(date, False, False, 0)
        row = box(False, 14)
        row.pack_start(face, False, False, 0)
        row.pack_start(words, True, True, 0)
        row.pack_end(label('›', 'title'), False, False, 0)

        def tick():
            if not face.get_parent():
                return False  # drawn again since: this one is gone
            now = datetime.datetime.now()
            time.set_text(now.strftime('%H:%M'))
            date.set_text(f'{DAYS[now.weekday()]}, {now.day} {MONTHS[now.month - 1]}')
            face.queue_draw()
            return True

        tick()
        GLib.timeout_add_seconds(1, tick)
        page.pack_start(button(row, lambda _: self.show('calendar')), False, False, 0)

    def calendar(self, page):
        today = datetime.date.today()
        year, month = divmod(today.year * 12 + today.month - 1 + self.month, 12)
        month += 1
        page.pack_start(label('Calendar', 'title'), False, False, 0)
        self.action(page, '‹  Back', None, lambda _: self.show('main'))
        page.pack_start(label(f'{DAYS[today.weekday()]}, {today.day} {MONTHS[today.month - 1]} {today.year}', 'name'), False, False, 0)
        page.pack_start(label(f"{datetime.datetime.now().strftime('%H:%M')}  ·  week {today.isocalendar()[1]}", 'soft'), False, False, 0)
        card = box(gap=6, klass='tile')
        card.pack_start(label(f'{MONTHS[month - 1]} {year}', 'name'), False, False, 0)
        grid = Gtk.Grid(column_homogeneous=True, row_spacing=4)
        for col, day in enumerate(DAYS):
            head = label(day[:2], 'head')
            head.set_xalign(0.5)
            grid.attach(head, col, 0, 1, 1)
        for row, week in enumerate(calendar.monthcalendar(year, month)):
            for col, day in enumerate(week):
                if not day:
                    continue
                cell = label(day, 'faint' if col > 4 else None)
                cell.set_xalign(0.5)
                cell.set_size_request(28, 26)
                cell.set_halign(Gtk.Align.CENTER)
                if (year, month, day) == (today.year, today.month, today.day):
                    cell.get_style_context().add_class('today')
                grid.attach(cell, col, row + 1, 1, 1)
        card.pack_start(grid, False, False, 0)
        page.pack_start(card, False, False, 0)
        if self.shift:
            self.action(page, '‹  Previous month', None, lambda _: self.shift(-1))
            self.action(page, '›  Next month', None, lambda _: self.shift(1))
            if self.month:
                self.action(page, 'Back to today', None, lambda _: self.shift(0))

    def heading(self, page, title, back='main'):
        page.pack_start(label(title, 'title'), False, False, 0)
        self.action(page, '‹  Back', None, lambda _: self.show(back))

    def timer(self, page):
        """The running timer, with its controls."""
        f = self.v['focus']

        def words():
            left = f['left'] if f.get('paused') else max(0, f['until'] - datetime.datetime.now().timestamp())
            return f'{int(left) // 60}:{int(left) % 60:02d}'

        row = box(False, 6, 'tile')
        row.pack_start(label('Paused' if f.get('paused') else 'Break' if f['mode'] == 'break' else 'Focus', 'soft'), False, False, 0)
        count = label(words(), 'name')
        row.pack_start(count, True, True, 0)
        for said, how in (('Resume' if f.get('paused') else 'Pause', ('resume' if f.get('paused') else 'pause',)), ('+5 min', ('add', '5')), ('Stop', ('stop',))):
            row.pack_start(button(said, lambda _, h=how: self.run(['widget', 'focus', *h])), False, False, 0)

        def tick():
            if not count.get_parent():
                return False
            count.set_text(words())
            return True

        GLib.timeout_add_seconds(1, tick)
        page.pack_start(row, False, False, 0)

    def tools(self, page):
        v = self.v
        focus = v.get('focus')
        waiting = sum(1 for r in v.get('reminders') or [] if r['on'])
        left = sum(1 for t in v.get('tasks') or [] if not t['done'])
        row = box(False, 4)
        row.set_homogeneous(True)
        for words, where in ((('Break' if focus['mode'] == 'break' else 'Focusing') if focus else 'Focus', 'focus'),
                             (f'Tasks · {left}' if left else 'Tasks', 'tasks'),
                             (f'Alerts · {waiting}' if waiting else 'Alerts', 'remind')):
            row.pack_start(button(words, lambda _, w=where: self.show(w)), True, True, 0)
        page.pack_start(row, False, False, 0)

    def focus(self, page):
        self.heading(page, 'Focus timer')
        focus = self.v.get('focus')
        if focus:
            self.timer(page)
            return
        for words, sub, how in (('Focus for 25 minutes', 'then a 5 minute break', ('focus', '25')), ('Focus for 50 minutes', None, ('focus', '50')), ('Break for 5 minutes', None, ('break', '5'))):
            self.action(page, words, sub, lambda _, h=how: self.run(['widget', 'focus', *h]))

    def tasks(self, page):
        self.heading(page, 'Tasks')
        every = self.v.get('tasks') or []
        if shutil.which('zenity'):
            self.action(page, '+  Add a task…', None, lambda _: self.run(['widget', 'task', 'add']))
        else:
            page.pack_start(label('Add one in a terminal: limitrelay task add "..."', 'soft', wrap=True), False, False, 4)
        for t in every:
            self.action(page, f"{'✓' if t['done'] else '○'}  {t['text']}", None, lambda _, t=t: self.show(f"task:{t['id']}"))
        if any(t['done'] for t in every):
            self.action(page, 'Clear finished tasks', None, lambda _: self.run(['widget', 'task', 'clear']))

    def task(self, page, number):
        self.heading(page, 'Task', 'tasks')
        one = next((t for t in self.v.get('tasks') or [] if t['id'] == number), None)
        if not one:
            return
        page.pack_start(label(one['text'], 'name', wrap=True), False, False, 4)
        self.action(page, 'Open it again' if one['done'] else 'Mark as done', None, lambda _: self.run(['widget', 'task', 'done', str(number)]))
        if shutil.which('zenity'):
            self.action(page, 'Give it to an AI…', 'the one with the most room, in a project you pick', lambda _: self.run(['widget', 'task', 'go', str(number)]))

        def remove(_):
            self.run(['widget', 'task', 'remove', str(number)])
            self.show('tasks')
        self.action(page, 'Remove', None, remove)

    def reminders(self, page):
        self.heading(page, 'Tell me when it is back')
        every = self.v.get('reminders') or []
        page.pack_start(label('Pick one for a note when it starts again' if every else 'Every limit has room right now', 'soft'), False, False, 4)
        for r in every:
            self.action(page, f"{'✓' if r['on'] else '○'}  {r['title']}", r['sub'], lambda _, key=r['key']: self.run(['widget', 'remind', key]))

    def header(self, page):
        v = self.v

        def ring(cr, w, h):
            cr.set_line_width(5)
            cr.set_source_rgba(*self.colours['track'])
            cr.arc(25, 25, 21, 0, 2 * math.pi)
            cr.stroke()
            if v.get('left') is not None:
                paint(cr, LEVEL[v.get('level', 'ok')])
                cr.arc(25, 25, 21, -math.pi / 2, -math.pi / 2 + 2 * math.pi * min(100, v['left']) / 100)
                cr.stroke()
                ink = self.colours['ink'].lstrip('#')
                paint(cr, tuple(int(ink[i:i + 2], 16) for i in (0, 2, 4)))
                centred(cr, str(v['left']), 25, 25, 15)

        row = box(False, 12)
        row.pack_start(canvas(50, 50, ring), False, False, 0)
        words = box(gap=2)
        words.set_valign(Gtk.Align.CENTER)
        named = box(False, 6)
        named.pack_start(label('LimitRelay', 'title'), False, False, 0)
        kind = label('used' if v.get('look', {}).get('figures') == 'used' else 'left', 'faint')
        kind.set_valign(Gtk.Align.CENTER)
        named.pack_start(kind, False, False, 0)
        url = v.get('links', {}).get('support')
        if url and v.get('look', {}).get('links') == 'shown':
            ask = button('♥ Sponsor', lambda _: webbrowser.open(url), 'sponsor')
            named.pack_end(ask, False, False, 0)
        words.pack_start(named, False, False, 0)
        words.pack_start(label(v.get('summary') or v.get('title') or '', 'soft'), False, False, 0)
        row.pack_start(words, True, True, 0)
        page.pack_start(row, False, False, 0)
        # until it is installed, a new version has its own line under the name
        if v.get('update'):
            page.pack_start(button(f"⬆  LimitRelay {v['update']} is ready  ·  Update now", lambda _: self.run(['update', '--close'], True), 'ready'), False, False, 0)
        elif v.get('version'):
            # always in sight: read the limits again, and ask for a new version
            line = box(False, 6)
            line.set_homogeneous(True)
            said = label(v['version'].get('line') or '', 'faint')

            def press(pressed, words, command):
                pressed.set_label(words)
                pressed.set_sensitive(False)
                self.run(command)

            line.pack_start(button('⟳ Refresh', lambda b: press(b, 'Refreshing…', None)), True, True, 0)
            line.pack_start(button('⬇ Check for updates', lambda b: (said.set_text('Asking GitHub…'), press(b, 'Checking…', ['update', '--check']))), True, True, 0)
            page.pack_start(line, False, False, 0)
            page.pack_start(said, False, False, 0)

    def card(self, item, compact):
        card = box(gap=3, klass='tile')
        top = box(False, 8)
        top.pack_start(self.badge(item['provider'], item.get('live')), False, False, 0)
        top.pack_start(label(item['name'], 'name'), True, True, 0)
        figure = label(f"{item['left']}%", 'name', end=True)
        figure.set_size_request(42, -1)
        top.pack_end(figure, False, False, 0)
        top.pack_end(self.meter(item['left'], item['level']), False, False, 0)
        card.pack_start(top, False, False, 0)
        for w in [] if compact else item.get('windows', []):
            said = f"{w['tag']}  {w['left']}%" + (f"  ·  resets in {w['resets']}" if w.get('resets') else '') + (f"  ·  runs out in {w['out']}" if w.get('out') else '')
            card.pack_start(label(said, 'soft'), False, False, 0)
        if item.get('old'):
            card.pack_start(label(item['old'], 'faint'), False, False, 0)
        return card

    def chips(self, title, provider, chips):
        card = box(False, 8)
        name = box(False, 6)
        name.pack_start(self.badge(provider), False, False, 0)
        name.pack_start(label(title, 'name'), False, False, 0)
        name.set_size_request(100, -1)
        name.set_valign(Gtk.Align.START)
        card.pack_start(name, False, False, 0)
        # each account is a line of its own: its name, and what is used of each limit with when it starts again
        flow = box(gap=4)
        for words, on, action, usage in chips:
            one = button('', action, 'on' if on else None)
            line = box(False, 8)
            line.pack_start(label(words, 'name'), True, True, 0)
            said = box()
            said.set_valign(Gtk.Align.CENTER)
            for text in (usage or {}).get('short', []):
                said.pack_start(label(text, 'soft'), False, False, 0)
            line.pack_end(said, False, False, 0)
            if one.get_child():
                one.remove(one.get_child())
            one.add(line)
            flow.pack_start(one, False, False, 0)
        card.pack_start(flow, True, True, 0)
        return card

    one = None  # the account whose page is open; kept while the page is drawn again with new figures

    def open_account(self, title, find, rows):
        View.one = (title, find, rows)
        self.show('account')

    def account(self, page):
        """An account's own page: its limits and their resets, then what can be done with it."""
        title, find, rows = View.one
        usage = find(self.v) or {}
        self.heading(page, title)
        group = ''
        for limit in usage.get('limits', []):
            if limit['group'] and limit['group'] != group:
                page.pack_start(label(limit['group'], 'head'), False, False, 0)
            group = limit['group']
            line = box(False, 8)
            tag = label(limit['tag'], 'soft')
            tag.set_size_request(48, -1)
            line.pack_start(tag, False, False, 0)
            line.pack_start(self.meter(limit['left'], limit['level'], 52), False, False, 0)
            line.pack_start(label(f"{limit['left']}%", 'name'), False, False, 0)
            line.pack_end(label((f"↻ {limit['resets']}  ·  " if limit['resets'] else '') + limit['at'], 'soft', end=True), False, False, 0)
            page.pack_start(line, False, False, 2)
        for said in (usage.get('note'), usage.get('from') if usage.get('limits') else None):
            if said:
                page.pack_start(label(said, 'faint'), False, False, 0)
        for words, action in rows:
            self.action(page, words, None, lambda _, a=action: a())

    def accounts(self, page):
        if not self.v.get('accounts'):
            return
        section = box(gap=6, klass='tile')
        section.pack_start(label('Terminal', 'head'), False, False, 0)
        zenity = shutil.which('zenity')
        for a in self.v['accounts']:
            tool = a['tool']

            def options(name, title, tool=tool):
                def find(v):
                    own = next((x for x in v.get('accounts', []) if x['tool'] == tool), None)
                    return own['usage'][own['names'].index(name)] if own and own.get('usage') and name in own['names'] else None
                self.open_account(title, find, [
                    ('Open a window with it…', lambda: self.run(['widget', 'open', tool, name])),
                    ('Switch to it', lambda: self.run(['widget', 'switch', tool, name])),
                    ('Always use for a project…', lambda: self.run(['widget', 'pin', tool, name])),
                    ('Rename, sign in or remove…', lambda: self.run(['widget', 'change', tool, name] if zenity else ['accounts'], not zenity)),
                ])

            of = 'ChatGPT' if tool == 'codex' else 'Claude'
            used = a.get('usage') or [None] * len(a['names'])
            chips = [(('✓ ' if n == a['selected'] else '') + a['labels'][i], n == a['selected'],
                      lambda _, n=n, o=options, t=f"{of} · {a['labels'][i]}": o(n, t), used[i]) for i, n in enumerate(a['names'])]
            chips.append(('+ Add', False, lambda _, t=tool: self.run(['widget', 'add', t] if zenity else ['accounts', 'add', t], not zenity), None))
            section.pack_start(self.chips('ChatGPT' if tool == 'codex' else 'Claude', tool, chips), False, False, 0)
        page.pack_start(section, False, False, 0)

    def computers(self, page):
        """Other computers, used from this one: for supporters."""
        if self.v.get('pcs') is None:
            return
        section = box(gap=6, klass='tile')
        section.pack_start(label('Computers', 'head'), False, False, 0)
        chips = [(c['name'], False, lambda _, c=c: self.run(['widget', 'pc', c['id']]), None) for c in self.v['pcs']]
        chips += [('+ Add', False, lambda _: self.run(['widget', 'pc']), None), ('Share this one', False, lambda _: self.run(['pc', 'share'], True), None)]
        section.pack_start(self.chips('Use from here', 'pc', chips), False, False, 0)
        page.pack_start(section, False, False, 0)

    def desktop(self, page):
        apps = self.v.get('desktop') or []
        if not apps:
            return
        section = box(gap=6, klass='tile')
        section.pack_start(label('Desktop apps', 'head'), False, False, 0)
        for app in apps:
            chips = [(('● ' if p.get('open') else '✓ ' if p.get('ready') else '○ ') + p['label'], p.get('open'), lambda _, p=p, app=app: self.open_account(f"{app['title']} · {p['label']}", lambda v: next((x.get('usage') for d in v.get('desktop', []) if d['id'] == app['id'] for x in d['profiles'] if x['name'] == p['name']), None), [
                ('Open its window', lambda: self.run(['widget', 'app', app['id'], p['name']])), ('Desktop apps…', lambda: self.run(['widget', 'apps']))]), p.get('usage')) for p in app.get('profiles', [])]
            section.pack_start(self.chips(app['title'], app['id'], chips), False, False, 0)
        page.pack_start(section, False, False, 0)

    def action(self, page, title, sub, action):
        words = box()
        words.pack_start(label(title, 'name'), False, False, 0)
        if sub:
            words.pack_start(label(sub, 'faint'), False, False, 0)
        page.pack_start(button(words, action, 'row'), False, False, 0)

    def main(self, page):
        v = self.v
        layout = v.get('look', {}).get('layout')
        if v.get('look', {}).get('clock') != 'hidden':
            self.clock(page)
        if v.get('look', {}).get('tools') != 'hidden':
            if v.get('focus'):
                self.timer(page)
            self.tools(page)
        self.header(page)
        for p in v.get('problems', []):
            self.action(page, f"⚠  {p['name']}", p['text'], lambda _, u=p['url']: webbrowser.open(u))
        for item in v.get('items', []):
            page.pack_start(self.card(item, layout in ('compact', 'mini')), False, False, 0)
        if not v.get('items'):
            page.pack_start(label('No AI has reported a limit yet. Chat once, then look again.', 'soft', wrap=True), False, False, 8)
        for s in v.get('switches', []):
            self.action(page, f"⇄  {s['title']}", s['sub'], lambda _, s=s: self.run(['widget', 'switch', s['tool'], s['account']]))
        if v.get('switcher'):
            self.action(page, '⇄  Switch account', None, lambda _: self.show('switch'))
        if v.get('move') and shutil.which('zenity'):
            self.action(page, '➜  Move work to another AI…', None, lambda _: self.run(['widget', 'move']))
        if v.get('resume') and shutil.which('zenity'):
            tool = v['resume']['tool']
            self.action(page, f"◷  {v['resume']['title']}", v['resume']['sub'], lambda _: self.run(['widget', 'continue', tool]))
        self.desktop(page)
        self.accounts(page)
        self.computers(page)
        extra = v.get('supporters') or {}
        if extra and not extra.get('on'):
            self.action(page, f"🔒  {extra.get('title', 'For supporters')}", extra['sub'], lambda _: self.run(['widget', 'unlock', *(['key'] if extra.get('left') else [])]) if shutil.which('zenity') else self.run(['supporter'], True))

        row = box(False, 4)
        row.set_homogeneous(True)
        buttons = [('Start', lambda _: self.run(['go'], True))] if v.get('best') else []
        buttons += [('Open', lambda _: self.run(['widget', 'chats'])), ('History', lambda _: self.show('history'))]
        if shutil.which('zenity'):
            buttons.append(('Style', lambda _: self.run(['widget', 'customize'])))
        for words, action in buttons:
            row.pack_start(button(words, action), True, True, 0)
        page.pack_start(row, False, False, 0)

        if v.get('look', {}).get('links') == 'shown' and layout != 'mini':
            links = box(False, 4)
            links.set_homogeneous(True)
            for key, words in (('support', '♥ Support'), ('star', '★ Star'), ('feedback', '☺ Feedback'), ('site', v.get('owner', 'WasiAxis')), ('whatsapp', 'WhatsApp')):
                url = v.get('links', {}).get(key)
                if url:
                    links.pack_start(button(words, lambda _, u=url: webbrowser.open(u)), True, True, 0)
            page.pack_start(links, False, False, 0)

    def chart(self, item):
        v, warn, crit = self.v, self.v.get('warn', 70), self.v.get('crit', 90)
        card = box(gap=4, klass='tile')
        seen = [n for n in item.get('day', []) if n is not None]
        top = box(False, 8)
        top.pack_start(label(item['name'].replace('  ✓', ''), 'name'), True, True, 0)
        if seen:
            top.pack_end(label(f'peak {round(max(seen))}%', 'soft', end=True), False, False, 0)
        card.pack_start(top, False, False, 0)

        def draw(cr, w, h):
            short = round((w - 16) * 0.68)
            for values, x, wide in ((item.get('day', []), 0, short), (item.get('week', []), short + 16, w - short - 16)):
                step = wide / max(1, len(values))
                for n, value in enumerate(values):
                    tall = 2 if value is None else max(2, h * value / 100)
                    if value is None:
                        cr.set_source_rgba(*self.colours['track'])
                    else:
                        paint(cr, LEVEL['crit' if value >= crit else 'warn' if value >= warn else 'ok'])
                    rounded(cr, x + n * step, h - tall, max(2, step - 2), tall, 1.5)
                    cr.fill()

        card.pack_start(canvas(WIDTH - 40, 34, draw), False, False, 0)
        words = box(False)
        words.pack_start(label('last 24 hours', 'faint'), True, True, 0)
        words.pack_end(label('last 7 days', 'faint', end=True), False, False, 0)
        card.pack_start(words, False, False, 0)
        return card

    def switch(self, page):
        page.pack_start(label('Switch account', 'title'), False, False, 0)
        self.action(page, '‹  Back', None, lambda _: self.show('main'))
        for group in self.v.get('switcher') or []:
            page.pack_start(label(group['title'], 'head'), False, False, 0)
            for r in group['rows']:
                mark = '+' if r['add'] else '✓' if r['on'] else '○'
                words = ['widget', *r['run'].split(' ')]
                self.action(page, f"{mark}  {r['title']}", r['sub'] or None, (lambda _: self.show('main')) if r['on'] else (lambda _, w=words, add=r['add'], t=group['tool']: self.start(w, add, t)))

    def start(self, words, add, tool):
        # adding needs a window to type in: without one it is asked in a terminal
        self.show('main')
        if add and not shutil.which('zenity'):
            self.run(['profile', tool, 'main', 'switch'] if words[-1] == 'switch' else ['switch', 'add', tool], True)
        else:
            self.run(words)

    def history(self, page):
        v = self.v
        page.pack_start(label('History and usage', 'title'), False, False, 0)
        self.action(page, '‹  Back', None, lambda _: self.show('main'))
        charted = [i for i in v.get('items', []) if any(n is not None for n in i.get('day', []))]
        for item in charted:
            page.pack_start(self.chart(item), False, False, 0)
        if not charted:
            page.pack_start(label('The charts fill in as you use your AIs', 'soft'), False, False, 6)
        u = v.get('usage') or {}
        if not u.get('ready'):
            page.pack_start(label('Counting the last 7 days…', 'soft'), False, False, 6)
            return
        for head, rows in ((f"Projects, last 7 days · {u.get('total')} tokens", u.get('projects', [])), ('Claude accounts, chats active this week', u.get('accounts', []))):
            if not rows:
                continue
            page.pack_start(label(head, 'head'), False, False, 4)
            for r in rows:
                line = box()
                line.pack_start(label(r['title'], 'name'), False, False, 0)
                line.pack_start(label(r['sub'], 'faint'), False, False, 0)
                page.pack_start(line, False, False, 0)


def update_card(data, now, later, notes):
    """The card that says a new version is out: the logo, the version, and what to do about it."""
    card = box(gap=14, klass='lr')
    for side in ('set_margin_start', 'set_margin_end'):
        getattr(card, side)(0)
    inside = box(gap=14)
    inside.set_border_width(18)
    top = box(False, 14)
    icon = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'icon.png')
    if os.path.exists(icon):
        top.pack_start(Gtk.Image.new_from_pixbuf(GdkPixbuf.Pixbuf.new_from_file_at_size(icon, 52, 52)), False, False, 0)
    words = box(gap=3)
    words.set_valign(Gtk.Align.CENTER)
    words.pack_start(label(f"LimitRelay {data['update']} is ready", 'lead'), False, False, 0)
    words.pack_start(label(f"You have {data.get('current', '')}. Your settings are kept.", 'soft'), False, False, 0)
    top.pack_start(words, True, True, 0)
    inside.pack_start(top, False, False, 0)
    row = box(False, 8)
    row.pack_start(button('⬆  Update now', now, 'primary'), False, False, 0)
    row.pack_start(button('Later', later), False, False, 0)
    row.pack_end(button("What's new", notes), False, False, 0)
    inside.pack_start(row, False, False, 0)
    card.pack_start(inside, False, False, 0)
    card.set_size_request(350, -1)
    return card


class Notice(Gtk.Window):
    """The card in the top corner. It does not take the keyboard from what is being typed."""

    def __init__(self, data, node, cli):
        super().__init__(title='LimitRelay update')
        self.set_decorated(False)
        self.set_skip_taskbar_hint(True)
        self.set_keep_above(True)
        self.set_focus_on_map(False)
        self.set_type_hint(Gdk.WindowTypeHint.NOTIFICATION)
        look = data.get('look', {})
        style(DARK if dark(look.get('theme')) else LIGHT, look.get('rgb') or (58, 208, 118))

        def put_off():
            subprocess.run([node, cli, 'update', '--later'], capture_output=True, timeout=60)
            self.destroy()

        def update(*_):
            put_off()
            terminal(node, cli, 'update', '--close')

        page = f"https://github.com/wasiaxis/limitrelay/releases/tag/v{data['update']}"
        self.add(update_card(data, update, lambda *_: put_off(), lambda *_: webbrowser.open(page)))
        screen = Gdk.Display.get_default()
        area = (screen.get_primary_monitor() or screen.get_monitor(0)).get_workarea()
        self.show_all()
        self.move(area.x + area.width - 362, area.y + 12)


class Panel(Gtk.Window):
    """The window by the tray. It closes on Escape or a click elsewhere."""

    def __init__(self, node, cli, read, changed):
        super().__init__(title='LimitRelay')
        self.node, self.cli, self.read, self.changed = node, cli, read, changed
        self.data, self.page, self.month = None, 'main', 0
        self.set_decorated(False)
        self.set_skip_taskbar_hint(True)
        self.set_keep_above(True)
        self.set_type_hint(Gdk.WindowTypeHint.DIALOG)
        self.scroll = Gtk.ScrolledWindow()
        self.scroll.set_policy(Gtk.PolicyType.NEVER, Gtk.PolicyType.AUTOMATIC)
        self.limit = 800
        self.add(self.scroll)
        self.connect('key-press-event', lambda _, e: e.keyval == Gdk.KEY_Escape and self.hide())
        self.connect('focus-out-event', lambda *_: GLib.timeout_add(150, self.leave) and False)
        self.connect('delete-event', lambda *_: self.hide() or True)

    def leave(self):
        # a menu of our own takes the focus too: stay while one is open
        if not self.is_active() and not Gtk.grab_get_current():
            self.hide()
        return False

    def open(self, data):
        self.page = 'main'
        screen = Gdk.Display.get_default()
        area = (screen.get_primary_monitor() or screen.get_monitor(0)).get_workarea()
        self.limit = area.height - 40
        self.update(data)
        self.show_all()
        self.move(area.x + area.width - WIDTH - 12, area.y + 8)
        self.present()

    def update(self, data):
        self.data = data
        old = self.scroll.get_child()
        if old:
            self.scroll.remove(old)
            old.destroy()
        inside = View(data, self.run, self.show_page, self.page, self.month, self.shift).widget()
        self.scroll.add(inside)
        self.scroll.show_all()
        # as tall as what is in it, and no taller than the screen: what is over scrolls
        self.scroll.set_min_content_height(min(inside.get_preferred_height_for_width(WIDTH)[1], self.limit))
        self.resize(WIDTH, 1)

    def shift(self, step):
        self.month = self.month + step if step else 0
        self.update(self.data)

    def show_page(self, page):
        self.page, self.month = page, 0
        self.update(self.data)

    def run(self, words, in_terminal=False):
        """Does one command, then reads the figures again without holding up the window. None only reads."""
        if in_terminal:
            self.hide()
            terminal(self.node, self.cli, *words)
            return

        def work():
            # the windows that ask for a name or a folder stay open as long as they are wanted
            if words and words[0] == 'widget':
                subprocess.Popen([self.node, self.cli, *words])
            elif words:
                subprocess.run([self.node, self.cli, *words], capture_output=True, timeout=60)
            data = self.read()
            GLib.idle_add(lambda: (self.update(data), self.changed(data)) and False)

        threading.Thread(target=work, daemon=True).start()


def picture(out, source, page):
    data = json.load(open(source, encoding='utf-8'))
    holder = Gtk.OffscreenWindow()
    nothing = lambda *_: None
    if page == 'update':
        look = data.get('look', {})
        style(DARK if dark(look.get('theme')) else LIGHT, look.get('rgb') or (58, 208, 118))
        holder.add(update_card({**data, 'update': data.get('update') or '9.9.9'}, nothing, nothing, nothing))
    else:
        if page == 'account':
            one = data['accounts'][0]
            View.one = (f"Claude · {one['labels'][0]}", lambda v: v['accounts'][0]['usage'][0], [('Open a window with it…', nothing), ('Switch to it', nothing), ('Always use for a project…', nothing), ('Rename, sign in or remove…', nothing)])
        holder.add(View(data, nothing, nothing, page).widget())
    holder.show_all()
    for _ in range(40):
        while Gtk.events_pending():
            Gtk.main_iteration()
        GLib.usleep(10000)
    holder.get_pixbuf().savev(out, 'png', [], [])
    print('drawn')


if __name__ == '__main__' and sys.argv[1:2] == ['--png']:
    picture(sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else 'main')
