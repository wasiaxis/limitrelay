# LimitRelay on the Windows taskbar: the figures sit beside the clock, and a click opens the drop-down.
# Windows has no way to put words inside the taskbar, so a small window of our own is kept over it.
# The drop-down follows src/menubar.js, the macOS one: change the two together.
# ASCII only: Windows PowerShell reads a script without a byte order mark in the local code page.
param([Parameter(Mandatory)][string]$Node, [Parameter(Mandatory)][string]$Cli, [switch]$Once, [switch]$Roll, [string]$Png, [string]$View, [string]$Show, [string]$Half, [string]$Layout, [int]$Tall, [string]$Fit, [string]$Ready, [string]$Log)
$ErrorActionPreference = 'Stop'
$script:cal = 0 # months away from this one, on the calendar page
$script:clock = $null
trap { if ($Log) { "$_`n$($_.ScriptStackTrace)" | Set-Content $Log } else { [Console]::Error.WriteLine("$_`n$($_.ScriptStackTrace)") }; exit 1 }
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Xaml, UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class LimitRelayWin {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder name, int max);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int index);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int index, int value);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
}
'@

$script:v = $null
$script:tab = '' # until one is clicked: the one with the account in use
$script:pages = @()      # where we are in the drop-down, deepest last
$script:targets = @()    # everything that can be chosen, in the order the keys walk it
$script:current = -1     # the one that is lit
$script:asked = $null
$script:face = $null
$script:places = @{}       # how far down each page is, by how deep it lies
$script:wheeled = [DateTime]::MinValue; $script:late = $false
$script:scrolled = 0.0     # how far down the cards are, kept when new figures are drawn
$script:who = $null         # who the usual login of a tool is; kept here only, never written down
$script:whoText = ''
$script:whoAsked = $null
$script:whoAt = [DateTime]::MinValue
$script:room = $null
$script:roomAt = [DateTime]::MinValue
$script:small = $false     # only the icon, when the taskbar is crowded
$script:shown = ''
$script:closedAt = [DateTime]::MinValue
$script:peek = $false      # open because the pointer rests on the figures, not because of a click
$script:awaySince = $null
$MARGIN = 14               # around the drop-down, for its shadow

# ---- colours ----

function Get-Mode($name) { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -ErrorAction SilentlyContinue).$name }

function Paint($r, $g, $b, $a = 1) { New-Object Windows.Media.SolidColorBrush ([Windows.Media.Color]::FromArgb([byte][Math]::Round($a * 255), [byte]$r, [byte]$g, [byte]$b)) }
function Tint($c, $a = 1) { Paint $c[0] $c[1] $c[2] $a }
$CLEAR = Paint 0 0 0 0
$WHITE = Paint 255 255 255

# every colour for one theme; light has darker figures and labels, so that all of it reads on white
function Get-Colours([bool]$dark) {
  if ($dark) {
    @{ dark = $true; back = (Paint 32 32 36); ink = (Paint 242 243 246); soft = (Paint 178 182 192); faint = (Paint 146 150 162)
      tile = (Paint 255 255 255 0.07); edge = $CLEAR; track = (Paint 255 255 255 0.16); wash = (Paint 255 255 255 0.1); chip = (Paint 255 255 255 0.02)
      ok = (Paint 58 208 118); warn = (Paint 250 168 40); crit = (Paint 255 98 98)
      bar = @{ ok = (Paint 58 208 118); warn = (Paint 250 168 40); crit = (Paint 255 98 98) }; on = (Paint 58 208 118 0.16) }
  } else {
    @{ dark = $false; back = (Paint 244 246 251); ink = (Paint 17 20 28); soft = (Paint 66 72 88); faint = (Paint 96 103 120)
      tile = $WHITE; edge = (Paint 30 45 90 0.11); track = (Paint 30 45 90 0.13); wash = (Paint 30 45 90 0.08); chip = (Paint 30 45 90 0.04)
      ok = (Paint 10 128 66); warn = (Paint 168 94 0); crit = (Paint 200 30 40)
      bar = @{ ok = (Paint 28 184 98); warn = (Paint 240 150 16); crit = (Paint 232 62 68) }; on = (Paint 28 184 98 0.16) }
  }
}

function Set-Palette {
  $choice = if ($script:v) { $script:v.look.theme } else { 'system' }
  $script:C = Get-Colours (($choice -eq 'dark') -or (($choice -ne 'light') -and ((Get-Mode 'AppsUseLightTheme') -eq 0)))
  $script:accent = if ($script:v -and $script:v.look.rgb) { @($script:v.look.rgb) } else { @(66, 133, 244) }
}

# a brand's colour as text or an icon: deeper on white
function Tone($c) { if ($script:C.dark) { Tint $c } else { Paint ($c[0] * 0.7) ($c[1] * 0.7) ($c[2] * 0.7) } }

$BRAND = @{ claude = @(217, 119, 87); codex = @(16, 163, 127); antigravity = @(86, 120, 246); copilot = @(137, 87, 229); deepseek = @(77, 107, 254); opencode = @(96, 104, 122); cursor = @(72, 78, 92) }
$MARKS = @{ claude = 'Cl'; codex = 'GP'; antigravity = 'Ag'; copilot = 'Cp'; deepseek = 'Ds'; opencode = 'Oc'; cursor = 'Cu' }
$DOT = [string][char]0x00B7
$RELOAD = [string][char]0x21BB

# symbols from Windows' own font, by what they are for
$ICON = @{ play = 0xE768; open = 0xE8A7; people = 0xE716; palette = 0xE790; gear = 0xE713; up = 0xE74A; warning = 0xE7BA; back = 0xE76B; more = 0xE76C; check = 0xE73E
  power = 0xE7E8; download = 0xE896; refresh = 0xE72C; quit = 0xE711; eye = 0xE7B3; hidden = 0xED1A; dot = 0xEA3B; circle = 0xEA3A; done = 0xEC61; add = 0xECC8; pin = 0xE718; pencil = 0xE70F; lock = 0xE72E; pay = 0xE8C7; key = 0xE8D7
  trash = 0xE74D; terminal = 0xE756; desktop = 0xE7F4; figures = 0xE9D2; theme = 0xE793; accent = 0xE790; layout = 0xF0E2; order = 0xE8CB; links = 0xE71B; accounts = 0xE716
  border = 0xE945; taskbar = 0xE75B; picture = 0xE91B; text = 0xE8D2; gauge = 0xEC4A; grid = 0xF0E2; undo = 0xE7A7; dropper = 0xEF3C
  support = 0xEB52; feedback = 0xE76E; star = 0xE735; site = 0xE774; whatsapp = 0xE8BD
  tall = 0xE7F8; wide = 0xE7F4; compact = 0xE8FD; tiles = 0xF0E2; rings = 0xEA3A; mini = 0xE949 ; chart = 0xE9D2; swap = 0xE8AB; clock = 0xE823; move = 0xE72A; calendar = 0xE787}

# ---- small building blocks ----

function Thick($l, $t = $l, $r = $l, $b = $t) { New-Object Windows.Thickness $l, $t, $r, $b }

function Text($words, $size = 12, $brush = $script:C.ink, $weight = 'Normal', $align = 'Left') {
  $t = New-Object Windows.Controls.TextBlock
  $t.Text = [string]$words; $t.FontSize = $size; $t.Foreground = $brush; $t.FontWeight = $weight
  $t.TextTrimming = 'CharacterEllipsis'; $t.VerticalAlignment = 'Center'; $t.TextAlignment = $align
  $t
}

# a dot that breathes before the words, for the account in use; it stays still when Windows' animations are off
function Add-Pulse($t) {
  $words = $t.Text
  $dot = New-Object Windows.Shapes.Ellipse
  $dot.Width = 7; $dot.Height = 7; $dot.Fill = $script:C.ok; $dot.Margin = Thick 0 0 5 0
  if ([Windows.SystemParameters]::ClientAreaAnimation) {
    $a = New-Object Windows.Media.Animation.DoubleAnimation 1, 0.2, ([Windows.Duration][TimeSpan]::FromSeconds(0.9))
    $a.RepeatBehavior = [Windows.Media.Animation.RepeatBehavior]::Forever
    $a.AutoReverse = $true
    [Windows.Media.Animation.Timeline]::SetDesiredFrameRate($a, 20)
    $dot.BeginAnimation([Windows.UIElement]::OpacityProperty, $a)
  }
  $holder = New-Object Windows.Documents.InlineUIContainer $dot
  $holder.BaselineAlignment = 'Center'
  $t.Text = ''
  $t.Inlines.Add($holder)
  $t.Inlines.Add((New-Object Windows.Documents.Run $words))
  $t
}

# the name on a card
function Title($i, $size, $align = 'Left') {
  $t = Text $i.name $size $script:C.ink 'SemiBold' $align
  if ($i.live) { Add-Pulse $t } else { $t }
}

function Symbol($name, $brush, $size = 15) {
  $g = Text ([string][char]$script:ICON[$name]) $size $brush 'Normal' 'Center'
  $g.FontFamily = New-Object Windows.Media.FontFamily 'Segoe Fluent Icons, Segoe MDL2 Assets'
  $g
}

function Box($child, $fill, $radius = 10, $pad = 0) {
  $b = New-Object Windows.Controls.Border
  $b.Background = $fill; $b.CornerRadius = New-Object Windows.CornerRadius $radius; $b.Padding = Thick $pad
  if ($child) { $b.Child = $child }
  $b
}

# the ground of a card: on light, white with a fine edge
function Plate($child, $radius = 10) {
  $b = Box $child $script:C.tile $radius
  $b.BorderThickness = Thick 1; $b.BorderBrush = $script:C.edge
  $b
}

function Stack($way = 'Vertical') { $s = New-Object Windows.Controls.StackPanel; $s.Orientation = $way; $s }

function Even($columns) { $g = New-Object Windows.Controls.Primitives.UniformGrid; $g.Columns = [Math]::Max(1, $columns); $g }

# a row: the '*' column takes what is left
function Row($widths, $children) {
  $g = New-Object Windows.Controls.Grid
  for ($n = 0; $n -lt $widths.Count; $n++) {
    $c = New-Object Windows.Controls.ColumnDefinition
    $c.Width = if ($widths[$n] -eq '*') { New-Object Windows.GridLength 1, 'Star' } elseif ($widths[$n] -eq 'auto') { [Windows.GridLength]::Auto } else { New-Object Windows.GridLength ([double]$widths[$n]) }
    $g.ColumnDefinitions.Add($c)
    if ($children[$n]) { [Windows.Controls.Grid]::SetColumn($children[$n], $n); [void]$g.Children.Add($children[$n]) }
  }
  $g
}

function Separator {
  $line = Box $null $script:C.track 0
  $line.Height = 1; $line.Margin = Thick 16 5 16 6
  $line
}

function Badge($provider, $name, $size = 20) {
  $c = $BRAND[[string]$provider]; if (-not $c) { $c = @(120, 120, 130) }
  $mark = $MARKS[[string]$provider]; if (-not $mark) { $mark = ([string]$name + '  ').Substring(0, 2) }
  $b = Box (Text $mark ($size * 0.52) $WHITE 'SemiBold' 'Center') (Tint $c) ($size * 0.28)
  $b.Width = $size; $b.Height = $size; $b.VerticalAlignment = 'Center'
  $b
}

function Meter($left, $brush, $high = 6, $track = $script:C.track) {
  $g = New-Object Windows.Controls.Grid
  $g.Height = $high; $g.VerticalAlignment = 'Center'
  $full = [Math]::Max(0, [Math]::Min(100, [double]$left))
  foreach ($part in $full, (100 - $full)) {
    $c = New-Object Windows.Controls.ColumnDefinition
    $c.Width = New-Object Windows.GridLength $part, 'Star'
    $g.ColumnDefinitions.Add($c)
  }
  $under = Box $null $track ($high / 2)
  [Windows.Controls.Grid]::SetColumnSpan($under, 2); [void]$g.Children.Add($under)
  if ($full -gt 0) { $over = Box $null $brush ($high / 2); $over.MinWidth = $high; [void]$g.Children.Add($over) }
  $g
}

# a circle that is filled as far as there is room left
function Ring($left, $brush, $radius, $line, $words = '', $size = 13) {
  $side = 2 * $radius + $line
  $g = New-Object Windows.Controls.Grid
  $g.Width = $side; $g.Height = $side
  $under = New-Object Windows.Shapes.Ellipse
  $under.Stroke = $script:C.track; $under.StrokeThickness = $line
  [void]$g.Children.Add($under)
  if ($left -gt 0) {
    $to = [Math]::Min(359.9, [double]$left * 3.6) * [Math]::PI / 180
    $mid = $side / 2
    $figure = New-Object Windows.Media.PathFigure
    $figure.StartPoint = New-Object Windows.Point $mid, ($mid - $radius)
    $arc = New-Object Windows.Media.ArcSegment
    $arc.Point = New-Object Windows.Point ($mid + $radius * [Math]::Sin($to)), ($mid - $radius * [Math]::Cos($to))
    $arc.Size = New-Object Windows.Size $radius, $radius
    $arc.IsLargeArc = $to -gt [Math]::PI
    $arc.SweepDirection = 'Clockwise'
    $figure.Segments.Add($arc)
    $geometry = New-Object Windows.Media.PathGeometry
    $geometry.Figures.Add($figure)
    $path = New-Object Windows.Shapes.Path
    $path.Data = $geometry; $path.Stroke = $brush; $path.StrokeThickness = $line
    $path.StrokeStartLineCap = 'Round'; $path.StrokeEndLineCap = 'Round'
    [void]$g.Children.Add($path)
  }
  if ($words) { [void]$g.Children.Add((Text $words $size $script:C.ink 'SemiBold' 'Center')) }
  $g
}

# ---- one highlight, moved by the mouse or the keys ----

function Target($box, $run, $key = '', $line = $null, $hover = $null) {
  if (-not $line) { $line = $CLEAR }
  if (-not $hover) { $hover = Tint $script:accent 0.24 }
  $box.BorderThickness = Thick 1; $box.BorderBrush = $line
  $box.Cursor = [Windows.Input.Cursors]::Hand
  $box.Tag = $script:targets.Count
  $script:targets += @{ box = $box; run = $run; key = $key; fill = $box.Background; hover = $hover; line = $line }
  $box.Add_MouseEnter({ param($s) Set-Light $s.Tag })
  $box.Add_MouseLeave({ Set-Light -1 })
  $box.Add_MouseLeftButtonUp({ param($s, $e) $e.Handled = $true; Invoke-Choice $script:targets[$s.Tag].run })
  $box
}

function Set-Light([int]$at) {
  $n = $script:targets.Count
  $script:current = if ($at -lt 0 -or -not $n) { -1 } else { $at % $n }
  for ($i = 0; $i -lt $n; $i++) {
    $t = $script:targets[$i]
    $t.box.Background = if ($i -eq $script:current) { $t.hover } else { $t.fill }
    $t.box.BorderBrush = if ($i -eq $script:current) { Tint $script:accent } else { $t.line }
  }
}

# ---- doing what was chosen ----

function Quote($words) { "'" + ([string]$words).Replace("'", "''") + "'" }

function Start-Node($words, [switch]$Read) {
  $start = New-Object Diagnostics.ProcessStartInfo $Node, "`"$Cli`" $words"
  $start.UseShellExecute = $false; $start.CreateNoWindow = $true
  if ($Read) { $start.RedirectStandardOutput = $true; $start.StandardOutputEncoding = [Text.Encoding]::UTF8 }
  [Diagnostics.Process]::Start($start)
}
# for a choice that has to be saved before the figures are read again
function Wait-Node($words) { [void](Start-Node $words).WaitForExit(20000) }

function Hide-Panel {
  if (-not $script:panel.IsVisible) { return }
  $script:closedAt = [DateTime]::Now
  $script:panel.Hide()
  $script:panel.Content = $null # nothing keeps moving in a window out of sight
}

function Invoke-Choice($run) {
  $kind = $run[0]; $value = $run[1]
  switch ($kind) {
    'tab' { $script:tab = $value; $script:scrolled = 0; $script:current = -1; Show-Content }
    # nothing is lit on arriving: the same place in another list is another action
    'page' { $script:pages += , $value; $script:places[$script:pages.Count] = 0; $script:current = -1; Show-Content }
    'back' { $script:pages = @($script:pages | Select-Object -SkipLast 1); $script:current = -1; Show-Content }
    'visit' { Hide-Panel; Start-Process $value }
    'terminal' { Hide-Panel; Start-Process powershell -ArgumentList '-NoExit', '-Command', "& $(Quote $Node) $(Quote $Cli) $value$(if ($value -like '* --close') { '; if ($LASTEXITCODE -eq 0) { exit }' })" }
    'behind' { Hide-Panel; [void](Start-Node "widget $value") }
    'set' {
      $key, $choice = $value
      # theme, colour, layout and links are drawn from here, so they change before anything is read again
      $script:v.look.$key = $choice
      $script:scrolled = 0
      if ($key -eq 'accent') { $script:v.look.rgb = $script:v.accents.$choice }
      Show-Content
      Show-Pill
      $script:pill.UpdateLayout()
      Move-Pill
      Wait-Node "widget $key `"$choice`""
      $script:stamp = Get-Stamp
      Request-View -Again
    }
    'shows' { Wait-Node "widget shows `"$value`""; Request-View -Again }
    'card' { Wait-Node "widget card `"$value`""; Request-View -Again }
    'reset' { Wait-Node 'widget reset'; Request-View -Again }
    'use' { Wait-Node "use $value"; Request-View -Again }
    # `widget login` also starts a widget, which answers that one is already running
    'login' { Wait-Node "widget $(if ($script:v.atLogin) { 'logout' } else { 'login' })"; Request-View -Again }
    'refresh' {
      $script:reading = $true
      if ($script:panel -and $script:panel.IsVisible) { Show-Content }
      Wait-Node 'refresh --behind'
      Request-View -Again
    }
    'check' {
      if ($script:checking) { return }
      $script:checking = $true
      $here = $script:panel -and $script:panel.IsVisible
      if ($here) { Show-Content; $script:panel.Dispatcher.Invoke([Action] {}, [Windows.Threading.DispatcherPriority]::Background) } # shown before the wait
      try { Wait-Node "update --check $value" } finally { $script:checking = $false }
      Request-View -Again
      if ($here) { Show-Content }
    }
    'offer' { Wait-Node "widget offer $value"; Request-View -Again }
    'doing' { Wait-Node "widget $value"; Request-View -Again }
    'did' { Wait-Node "widget $value"; $script:pages = @($script:pages | Select-Object -SkipLast 1); $script:current = -1; Request-View -Again; Show-Content }
    'calendar' { $script:cal = 0; $script:pages += , @('calendar'); $script:places[$script:pages.Count] = 0; $script:current = -1; Show-Content }
    'month' { $script:cal = if ($value) { $script:cal + $value } else { 0 }; $script:current = -1; Show-Content }
    'quit' { $script:pill.Close(); $script:panel.Close(); $script:app.Shutdown() }
  }
}

# ---- the usage cards ----

function Soonest($i) { @($i.windows | Where-Object { $_.left -eq $i.left })[0].resets }

# a whole card, with a line for each limit
function New-Card($i) {
  $inside = Stack
  $name = Stack 'Horizontal'
  $name.Margin = Thick 8 0 6 0
  [void]$name.Children.Add((Title $i 13))
  # an old figure says how old, so that it is not taken for now
  if ($i.old) { $old = Text $i.old 10 $script:C.faint; $old.Margin = Thick 6 1 0 0; [void]$name.Children.Add($old) }
  [void]$inside.Children.Add((Row @('auto', '*', 'auto') @((Badge $i.provider $i.name), $name, (Text "$($i.left)%" 17 $script:C[$i.level] 'SemiBold'))))
  foreach ($w in @($i.windows | Where-Object { $_ })) {
    $note = if ($w.out) { Text "out in $($w.out)" 10 $script:C.warn 'SemiBold' 'Right' } else { Text $(if ($w.resets) { "$RELOAD $($w.resets)" }) 10 $script:C.soft 'Normal' 'Right' }
    $meter = Meter $w.left $script:C.bar[$w.level]
    if ($null -ne $w.mark) {
      # where an even pace would have brought the bar by now
      $tick = New-Object Windows.Controls.Grid
      foreach ($part in [double]$w.mark, (100 - [double]$w.mark)) { $c = New-Object Windows.Controls.ColumnDefinition; $c.Width = New-Object Windows.GridLength $part, 'Star'; $tick.ColumnDefinitions.Add($c) }
      $at = Box $null $script:C.ink 1
      $at.Width = 2; $at.Height = 10; $at.HorizontalAlignment = 'Left'; $at.Margin = Thick -1 0 0 0
      [Windows.Controls.Grid]::SetColumn($at, 1); [void]$tick.Children.Add($at)
      [Windows.Controls.Grid]::SetColumnSpan($tick, 2); [void]$meter.Children.Add($tick)
    }
    $meter.Margin = Thick 0 0 8 0
    $line = Row @('50', '*', '34', '74') @((Text $w.tag 10 $script:C.soft), $meter, (Text "$($w.left)%" 10 $script:C.ink 'Medium'), $note)
    $line.Margin = Thick 28 0 0 0; $line.Height = 18
    [void]$inside.Children.Add($line)
  }
  $box = Plate $inside
  $box.Padding = Thick 9 6 9 5; $box.Margin = Thick 8 3 8 3
  $box
}

# one line for an AI, for the compact layout
function New-Line($i) {
  $name = Title $i 12
  $name.Margin = Thick 8 0 8 0
  $meter = Meter $i.left $script:C.bar[$i.level]
  $meter.Margin = Thick 0 0 8 0
  $box = Plate (Row @('auto', '*', '78', '40') @((Badge $i.provider $i.name 18), $name, $meter, (Text "$($i.left)%" 13 $script:C[$i.level] 'SemiBold' 'Right'))) 9
  $box.Padding = Thick 7 0 8 0; $box.Margin = Thick 8 2 8 2; $box.Height = 30
  $box
}

# half a width: a big number with its bar
function New-Stat($i) {
  $name = Title $i 11
  $name.Margin = Thick 6 0 0 0
  $inside = Stack
  [void]$inside.Children.Add((Row @('auto', '*') @((Badge $i.provider $i.name 18), $name)))
  $reset = Soonest $i
  [void]$inside.Children.Add((Row @('*', 'auto') @((Text "$($i.left)%" 22 $script:C[$i.level] 'SemiBold'), (Text $(if ($reset) { "$RELOAD $reset" }) 10 $script:C.soft))))
  [void]$inside.Children.Add((Meter $i.left $script:C.bar[$i.level]))
  $box = Plate $inside 11
  $box.Padding = Thick 8 7 8 8; $box.Margin = Thick 3; $box.Width = 156; $box.Height = 78
  $box
}

# half a width: a dial
function New-Dial($i) {
  $inside = Stack
  $ring = Ring $i.left $script:C.bar[$i.level] 30 7 "$($i.left)%" 15
  $ring.Margin = Thick 0 6 0 5
  [void]$inside.Children.Add($ring)
  [void]$inside.Children.Add((Title $i 11 'Center'))
  $reset = Soonest $i
  [void]$inside.Children.Add((Text $(if ($reset) { "$RELOAD $reset" } else { ' ' }) 10 $script:C.soft 'Normal' 'Center'))
  $box = Plate $inside 11
  $box.Margin = Thick 3; $box.Width = 156; $box.Height = 122
  $box
}

# ---- accounts: desktop windows or terminal logins ----

# the email, '' when nobody is signed in, or nothing when the tool does not say
function Get-Who($tool, $name) { if ($name -eq 'main' -and $script:who) { $script:who.$tool } }

# what an account is called: the name it was given, else its email's first part; '' when neither is known
function Get-Called($tool, $name) {
  $given = @($tool.labels)[[Array]::IndexOf(@($tool.names), $name)]
  if ($given) { return $given }
  $mail = Get-Who $tool.tool $name
  if ($mail) { $mail.Split('@')[0] } elseif ($name -ne 'main') { $name } else { '' }
}

# what renames, signs in and out or removes an account that Claude and Codex keep in the terminal
function Get-Changes($tool, $name) {
  $id = "$tool $name"
  @{ title = "Rename$([char]0x2026)"; icon = 'pencil'; run = @('behind', "change $id rename") }
  @{ title = "Sign in again$([char]0x2026)"; icon = 'refresh'; run = @('behind', "change $id signin") }
  if ($name -eq 'main') { @{ title = "Sign out$([char]0x2026)"; icon = 'quit'; run = @('behind', "change $id signout") } }
  else { @{ title = "Remove$([char]0x2026)"; icon = 'trash'; run = @('behind', "change $id remove") } }
}

# an account's own limits, at the top of its page
function Get-Usage($u) {
  if (-not $u) { return }
  $group = ''
  foreach ($l in @($u.limits | Where-Object { $_ })) {
    if ($l.group -and $l.group -ne $group) { @{ head = $l.group } }
    $group = $l.group
    @{ limit = $l }
  }
  foreach ($said in @($u.note, $(if (@($u.limits | Where-Object { $_ }).Count) { $u.from })) | Where-Object { $_ }) { @{ note = $said } }
  @{ rule = $true }
}

function Get-Lists {
  $desktop = @(foreach ($a in @($script:v.desktop | Where-Object { $_ })) {
    @{ id = $a.id; title = $a.title; chips = @(foreach ($one in @($a.profiles)) { @{ words = $one.label; use = $one.usage; on = [bool]$one.open; faded = (-not $one.open -and -not $one.ready); live = [bool]$one.open; mark = $(if ($one.open) { 0 } elseif ($one.ready) { 0x2713 } else { 0x25CB }); run = @('page', @('app', $a.id, $one.name)) } }) }
  })
  $terminal = @(foreach ($a in @($script:v.accounts | Where-Object { $_ })) {
    $names = @($a.names); $labels = @($a.labels)
    @{ id = $a.tool; title = $(if ($a.tool -eq 'codex') { 'ChatGPT' } else { 'Claude' }); chips = @(for ($n = 0; $n -lt $names.Count; $n++) { @{ words = $labels[$n]; use = @($a.usage)[$n]; on = $names[$n] -eq $a.selected; live = [bool]@($script:v.items | Where-Object { $_.live -and $_.id -eq "$($a.tool)|$(if ($names.Count -gt 1) { $labels[$n] })" }).Count; mark = 0; run = @('page', @('account', $a.tool, $names[$n])) } }) }
  })
  $terminal += @(foreach ($tool in @($script:v.profiles | Where-Object { $_ })) {
    @{ id = $tool.tool; title = $tool.title; chips = @(foreach ($n in @($tool.names)) { $mail = Get-Who $tool.tool $n; $called = Get-Called $tool $n; @{ words = $(if ($mail -eq '') { 'sign in' } elseif ($called) { $called } else { 'main' }); use = @($tool.usage)[[Array]::IndexOf(@($tool.names), $n)]; on = $false; mark = 0; run = @('page', @('profile', $tool.tool, $n, $tool.title)) } }) }
  })
  @{ desktop = $desktop; terminal = $terminal }
}

# two halves of one pill, across the whole drop-down
function New-Switcher($tabs, $shownTab) {
  $row = Even $tabs.Count
  foreach ($k in $tabs) {
    $on = $k -eq $shownTab
    $t = Text $(if ($k -eq 'desktop') { 'Desktop apps' } else { 'Terminal' }) 11.5 $(if ($on) { $script:C.ink } else { $script:C.soft }) $(if ($on) { 'SemiBold' } else { 'Medium' }) 'Center'
    $half = Box $t $(if ($on) { Tint $script:accent 0.28 } else { $CLEAR }) 12
    $half.Height = 24
    [void]$row.Children.Add((Target $half @('tab', $k)))
  }
  $all = Box $row $script:C.wash 14 2
  $all.Margin = Thick 8 0 8 6
  $all
}

function New-Accounts($list, $shownTab, $width) {
  $inside = Stack
  $title = Text $(if ($shownTab -eq 'desktop') { 'Desktop apps' } else { 'Terminal accounts' }) 11 $script:C.faint 'SemiBold'
  $manage = Box (Text "Manage  $([char]0x203A)" 11 $script:C.soft 'Medium' 'Center') $CLEAR 11
  $manage.Width = 72; $manage.Height = 22
  # the way to everything else about these accounts
  [void]$inside.Children.Add((Row @('*', 'auto') @($title, (Target $manage @('page', @($shownTab))))))
  $from = 86
  $columns = [int][Math]::Max(1, [Math]::Floor(($width - 34 - $from) / 200))
  foreach ($a in $list) {
    $chips = @($a.chips)
    if ($chips.Count -gt 5) { $chips = @($chips | Select-Object -First 4) + @{ words = "+$($a.chips.Count - 4) more"; run = @('page', @($shownTab)) } }
    # each account is a line of its own: its name, and what is used of each limit with when it starts again
    $grid = Even $columns
    foreach ($c in $chips) {
      $mark = if ($c.mark -and -not $c.live) { "$([char]$c.mark) " } else { '' }
      $t = Text "$mark$($c.words)" 11.5 $(if ($c.on) { $script:C.ok } elseif ($c.faded) { $script:C.faint } else { $script:C.ink }) $(if ($c.on) { 'SemiBold' } else { 'Medium' })
      if ($c.live) { $t = Add-Pulse $t; $t.HorizontalAlignment = 'Left' }
      $said = Stack
      $said.VerticalAlignment = 'Center'
      $lines = @($c.use.short | Where-Object { $_ })
      foreach ($l in $lines) { [void]$said.Children.Add((Text $l 10 $script:C.soft)) }
      $chip = Box $(if ($lines.Count) { Row @('74', '*') @($t, $said) } else { $t }) $(if ($c.on) { $script:C.on } else { $script:C.chip }) 9
      $chip.Height = $(if ($lines.Count) { 36 } else { 28 }); $chip.Margin = Thick 0 0 4 4; $chip.Padding = Thick 7 0 4 0
      [void]$grid.Children.Add((Target $chip $c.run '' $(if ($c.on) { $script:C.bar.ok } else { $script:C.track })))
    }
    $name = Text $a.title 12 $script:C.ink 'SemiBold'
    $name.Margin = Thick 6 0 0 0
    $badge = Badge $a.id $a.title
    $badge.VerticalAlignment = 'Top'; $badge.Margin = Thick 0 5 0 0
    $name.VerticalAlignment = 'Top'; $name.Margin = Thick 6 7 0 0
    $line = Row @('20', ($from - 20), '*') @($badge, $name, $grid)
    $line.Margin = Thick 0 0 0 4
    [void]$inside.Children.Add($line)
  }
  $legend = Text $(if ($shownTab -eq 'desktop') { "$([char]0x25CF) Open now    $([char]0x2713) Signed in    $([char]0x25CB) Not signed in" } else { "$([char]0x25CF) In use now    Green edge: new windows    Click for options" }) 10 $script:C.faint
  $legend.Margin = Thick 0 4 0 0
  [void]$inside.Children.Add($legend)
  $box = Plate $inside
  $box.Padding = Thick 9 7 9 7; $box.Margin = Thick 8 2 8 0
  $box
}

# ---- the pages behind a row. Each draws itself from the latest figures, so a change shows where it was made ----

function Capital($words) { if ($words) { $words.Substring(0, 1).ToUpper() + $words.Substring(1) } }
function App-Name($a) { if ($a.tool -eq 'codex') { "ChatGPT $DOT Codex" } else { $a.name } }

$SETTINGS = @(@('clock', 'Clock and calendar'), @('tools', 'Focus and tasks'), @('figures', 'Figures show'), @('theme', 'Theme'), @('accent', 'Colour'), @('layout', 'Layout'), @('order', 'Card order'), @('links', 'Links row'), @('accounts', 'Accounts shown'), @('border', 'Moving border'))
$BESIDE = @(@('icon', 'Icon', 'picture'), @('text', 'Text', 'text'), @('place', 'Position', 'taskbar'))

# a page is @(name, more...); what comes back is its title and its rows
function Get-History {
  $v = $script:v
  $line = { param($r) @{ title = $r.title; sub = $r.sub; plain = $true } }
  $rows = @(foreach ($i in @($v.items | Where-Object { $_ })) {
      if (@($i.day | Where-Object { $null -ne $_ }).Count) { @{ chart = @{ name = ([string]$i.name).Replace("  $([char]0x2713)", ''); day = @($i.day); week = @($i.week) } } }
    })
  if (-not $rows.Count) { $rows = @(@{ title = 'The charts fill in as you use your AIs'; plain = $true }) }
  $u = $v.usage
  if (-not $u -or -not $u.ready) { $rows += @{ head = 'Usage' }; $rows += @{ title = "Counting the last 7 days$([char]0x2026)"; plain = $true } }
  else {
    $rows += @{ head = "Projects, last 7 days $DOT $($u.total) tokens" }
    $rows += @($u.projects | Where-Object { $_ } | ForEach-Object { & $line $_ })
    $accounts = @($u.accounts | Where-Object { $_ })
    if ($accounts.Count) { $rows += @{ head = 'Claude accounts, chats active this week' }; $rows += @($accounts | ForEach-Object { & $line $_ }) }
  }
  @{ title = 'History and usage'; single = $true; rows = $rows }
}

function Get-Offered($o) { if ("$o" -eq 'always') { 'Always' } elseif ("$o" -eq 'never') { 'Never' } else { "At $o% used" } }

# ---- the clock at the top of the drop-down, and the calendar behind its date

$EN = [Globalization.CultureInfo]::InvariantCulture

function New-Line-Shape($x1, $y1, $x2, $y2, $brush, $thick) {
  $l = New-Object Windows.Shapes.Line
  $l.X1 = $x1; $l.Y1 = $y1; $l.X2 = $x2; $l.Y2 = $y2; $l.Stroke = $brush; $l.StrokeThickness = $thick
  $l.StrokeStartLineCap = 'Round'; $l.StrokeEndLineCap = 'Round'
  $l
}

function Set-Hand($hand, $turn, $from, $to) {
  $angle = $turn * 2 * [Math]::PI
  $hand.X1 = 30 + [Math]::Sin($angle) * $from; $hand.Y1 = 30 - [Math]::Cos($angle) * $from
  $hand.X2 = 30 + [Math]::Sin($angle) * $to; $hand.Y2 = 30 - [Math]::Cos($angle) * $to
}

# the hands and the words move on their own, without drawing the panel again
function Update-Clock {
  $c = $script:clock
  if (-not $c) { return }
  $d = [DateTime]::Now
  Set-Hand $c.hour ((($d.Hour % 12) + $d.Minute / 60) / 12) -3 15
  Set-Hand $c.minute (($d.Minute + $d.Second / 60) / 60) -4 22
  Set-Hand $c.second ($d.Second / 60) -7 24
  $said = $d.ToString('t') # as the system writes it, 12 or 24 hours
  if ($said -match '^(.*?)\s*([AaPp]\.?[Mm]\.?)$') { $c.time.Text = $Matches[1]; $c.half.Text = $Matches[2].ToUpper() } else { $c.time.Text = $said; $c.half.Text = '' }
  $c.date.Text = $d.ToString('dddd, d MMMM', $EN)
}

function New-Clock {
  $dial = New-Object Windows.Controls.Canvas
  $dial.Width = 60; $dial.Height = 60; $dial.Margin = Thick 12 0 14 0; $dial.VerticalAlignment = 'Center'
  $face = New-Object Windows.Shapes.Ellipse
  $face.Width = 60; $face.Height = 60; $face.Fill = Tint $script:accent 0.14
  [void]$dial.Children.Add($face)
  foreach ($n in 0..11) {
    $long = $n % 3 -eq 0
    $tick = New-Line-Shape 0 0 0 0 $(if ($long) { $script:C.soft } else { $script:C.faint }) $(if ($long) { 2 } else { 1 })
    Set-Hand $tick ($n / 12) $(if ($long) { 23 } else { 25 }) 27
    [void]$dial.Children.Add($tick)
  }
  $hour = New-Line-Shape 30 30 30 15 $script:C.ink 3.5
  $minute = New-Line-Shape 30 30 30 8 $script:C.ink 2.5
  $second = New-Line-Shape 30 30 30 6 (Tint $script:accent) 1
  $pin = New-Object Windows.Shapes.Ellipse
  $pin.Width = 5; $pin.Height = 5; $pin.Fill = Tint $script:accent
  [Windows.Controls.Canvas]::SetLeft($pin, 27.5); [Windows.Controls.Canvas]::SetTop($pin, 27.5)
  foreach ($part in $hour, $minute, $second, $pin) { [void]$dial.Children.Add($part) }

  $time = Text '' 30 $script:C.ink 'SemiBold'
  $half = Text '' 13 $script:C.soft 'SemiBold'
  $half.Margin = Thick 5 8 0 0
  $now = Stack 'Horizontal'
  [void]$now.Children.Add($time); [void]$now.Children.Add($half)
  $date = Text '' 13 (Tint $script:accent) 'SemiBold'
  $words = Stack
  $words.VerticalAlignment = 'Center'
  [void]$words.Children.Add($now); [void]$words.Children.Add($date)
  $end = Text ([string][char]0x203A) 20 $script:C.faint
  $script:clock = @{ hour = $hour; minute = $minute; second = $second; time = $time; half = $half; date = $date }
  Update-Clock
  $box = Box (Row @('auto', '*', '24') @($dial, $words, $end)) $script:C.tile 14
  $box.Height = 78; $box.Margin = Thick 8 6 8 4
  Target $box @('calendar') 'd' $script:C.edge
}

function New-Month($width) {
  $today = [DateTime]::Today
  $first = (New-Object DateTime $today.Year, $today.Month, 1).AddMonths($script:cal)
  $start = [int][Globalization.CultureInfo]::CurrentCulture.DateTimeFormat.FirstDayOfWeek
  $lead = (([int]$first.DayOfWeek) - $start + 7) % 7
  $grid = Even 7
  $grid.Width = 7 * [Math]::Min(46, [Math]::Floor(($width - 40) / 7))
  foreach ($n in 0..6) {
    $head = Text ($EN.DateTimeFormat.DayNames[($start + $n) % 7].Substring(0, 2)) 10 $script:C.faint 'SemiBold' 'Center'
    $head.Height = 20
    [void]$grid.Children.Add($head)
  }
  for ($n = 0; $n -lt $lead; $n++) { [void]$grid.Children.Add((Text '')) }
  foreach ($n in 1..[DateTime]::DaysInMonth($first.Year, $first.Month)) {
    $day = $first.AddDays($n - 1)
    $is = $day -eq $today
    $ink = if ($is) { $WHITE } elseif ($day.DayOfWeek -in 'Saturday', 'Sunday') { $script:C.faint } else { $script:C.ink }
    $mark = Box (Text "$n" 12.5 $ink $(if ($is) { 'Bold' } else { 'Normal' }) 'Center') $(if ($is) { Tint $script:accent } else { $CLEAR }) 14
    $mark.Width = 28; $mark.Height = 28; $mark.Margin = Thick 0 2 0 2
    [void]$grid.Children.Add($mark)
  }
  $title = Text $first.ToString('MMMM yyyy', $EN) 14 $script:C.ink 'SemiBold' 'Center'
  $title.Margin = Thick 0 2 0 6
  $all = Stack
  [void]$all.Children.Add($title); [void]$all.Children.Add($grid)
  $box = Plate $all 14
  $box.Width = $width - 16; $box.Padding = Thick 8; $box.Margin = Thick 0 4 0 4
  $box
}

function Get-Calendar {
  $d = [DateTime]::Now
  $week = $EN.Calendar.GetWeekOfYear($d.AddDays(3 - ((([int]$d.DayOfWeek) + 6) % 7)), [Globalization.CalendarWeekRule]::FirstFourDayWeek, [DayOfWeek]::Monday)
  $rows = @(
    @{ title = $d.ToString('dddd, d MMMM yyyy', $EN); plain = $true }
    @{ title = "$($d.ToString('t'))  $DOT  week $week"; plain = $true }
    @{ month = $true }
    @{ title = 'Previous month'; icon = 'back'; run = @('month', -1) }
    @{ title = 'Next month'; icon = 'more'; run = @('month', 1) })
  if ($script:cal) { $rows += @{ title = 'Back to today'; icon = 'calendar'; run = @('month', 0) } }
  @{ title = 'Calendar'; single = $true; rows = $rows }
}

# ---- the focus timer, the task list and the reminders

function Get-Focus {
  $f = $script:v.focus
  $rows = if ($f) {
    $name = if ($f.mode -eq 'break') { 'Break' } else { 'Focus' }
    @(@{ title = "$name $(if ($f.paused) { 'paused' } else { 'running' }): $(Say-Left $f) left"; plain = $true }
      @{ title = $(if ($f.paused) { 'Resume' } else { 'Pause' }); icon = 'clock'; run = @('doing', $(if ($f.paused) { 'focus resume' } else { 'focus pause' })) }
      @{ title = 'Add 5 minutes'; icon = 'clock'; run = @('doing', 'focus add 5') }
      @{ title = 'Stop the timer'; icon = 'back'; run = @('doing', 'focus stop') })
  } else {
    @(@{ title = 'Focus for 25 minutes'; sub = 'then a 5 minute break'; icon = 'clock'; run = @('doing', 'focus focus 25') }
      @{ title = 'Focus for 50 minutes'; icon = 'clock'; run = @('doing', 'focus focus 50') }
      @{ title = 'Break for 5 minutes'; icon = 'clock'; run = @('doing', 'focus break 5') })
  }
  @{ title = 'Focus timer'; single = $true; rows = @($rows) }
}

function Get-Tasks {
  $all = @($script:v.tasks | Where-Object { $_ })
  $rows = @(@{ title = 'Add a task...'; icon = 'swap'; run = @('behind', 'task add') })
  foreach ($t in $all) { $rows += @{ title = $(if ($t.done) { "$([char]0x2713)  $($t.text)" } else { $t.text }); icon = 'more'; run = @('page', @('task', $t.id)) } }
  if (@($all | Where-Object { $_.done }).Count) { $rows += @{ title = 'Clear finished tasks'; icon = 'back'; run = @('doing', 'task clear') } }
  @{ title = 'Tasks'; single = $true; rows = $rows }
}

function Get-Task($id) {
  $t = @($script:v.tasks | Where-Object { $_.id -eq $id })[0]
  $rows = @(if ($t) {
      @{ title = $t.text; plain = $true }
      @{ title = $(if ($t.done) { 'Open it again' } else { 'Mark as done' }); icon = 'more'; run = @('did', "task done $id") }
      @{ title = 'Give it to an AI...'; sub = 'the one with the most room, in a project you pick'; icon = 'move'; run = @('behind', "task go $id") }
      @{ title = 'Remove'; icon = 'back'; run = @('did', "task remove $id") }
    })
  @{ title = 'Task'; single = $true; rows = $rows }
}

function Get-Reminders {
  $all = @($script:v.reminders | Where-Object { $_ })
  $rows = if ($all.Count) {
    @(@{ title = 'Pick one for a note when it starts again'; plain = $true }) + @($all | ForEach-Object { @{ title = $(if ($_.on) { "$([char]0x2713)  $($_.title)" } else { $_.title }); sub = $_.sub; icon = 'clock'; run = @('doing', "remind `"$($_.key)`"") } })
  } else { @(@{ title = 'Every limit has room right now'; plain = $true }) }
  @{ title = 'Tell me when it is back'; single = $true; rows = @($rows) }
}

function Get-Left($f) { if ($f.paused) { $f.left } else { [Math]::Max(0, $f.until - [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) } }

function Say-Left($f) { $s = [int][Math]::Floor((Get-Left $f)); '{0}:{1:00}' -f [int][Math]::Floor($s / 60), ($s % 60) }

# the running timer, with its controls
function New-Timer {
  $f = $script:v.focus
  $name = Text $(if ($f.paused) { 'Paused' } elseif ($f.mode -eq 'break') { 'Break' } else { 'Focus' }) 12 $script:C.soft
  $name.Margin = Thick 12 0 8 0
  $script:counting = Text (Say-Left $f) 19 (Tint $script:accent) 'SemiBold'
  $buttons = Even 3
  $buttons.Width = 186
  foreach ($one in @(@($(if ($f.paused) { 'Resume' } else { 'Pause' }), $(if ($f.paused) { 'focus resume' } else { 'focus pause' })), @('+5 min', 'focus add 5'), @('Stop', 'focus stop'))) {
    $b = Box (Text $one[0] 11.5 $script:C.ink 'SemiBold' 'Center') $script:C.tile 7
    $b.Height = 26; $b.Margin = Thick 2 0 2 0
    [void]$buttons.Children.Add((Target $b @('doing', $one[1]) $null $script:C.edge))
  }
  $line = Box (Row @('auto', '*', 'auto') @($name, $script:counting, $buttons)) $script:C.tile 8
  $line.Height = 40; $line.Margin = Thick 8 0 8 6
  $line
}

function New-Tools($width) {
  $v = $script:v
  $open = @($v.tasks | Where-Object { $_ -and -not $_.done }).Count
  $waiting = @($v.reminders | Where-Object { $_ -and $_.on }).Count
  $three = @(
    @($(if ($v.focus) { if ($v.focus.mode -eq 'break') { 'Break' } else { 'Focusing' } } else { 'Focus' }), 'focus', 'f'),
    @($(if ($open) { "Tasks $DOT $open" } else { 'Tasks' }), 'tasks', 'k'),
    @($(if ($waiting) { "Alerts $DOT $waiting" } else { 'Alerts' }), 'remind', 'n'))
  $grid = Even 3
  $grid.Margin = Thick 5 0 5 4
  foreach ($one in $three) {
    $b = Box (Text $one[0] 12 $script:C.ink 'SemiBold' 'Center') $script:C.tile 8
    $b.Height = 30; $b.Margin = Thick 3 0 3 0
    [void]$grid.Children.Add((Target $b @('page', @($one[1])) $one[2] $script:C.edge))
  }
  $grid
}

function Get-Page($where) {
  $v = $script:v
  $name = $where[0]
  switch ($name) {
    'history' { Get-History }
    'calendar' { Get-Calendar }
    'focus' { Get-Focus }
    'tasks' { Get-Tasks }
    'remind' { Get-Reminders }
    'task' { Get-Task $where[1] }
    'settings' {
      @{ title = 'Settings'; rows = @(
          @{ title = "Offer to switch:  $(Get-Offered $v.offer)"; icon = 'swap'; more = $true; run = @('page', @('offer')) }
          @{ title = 'Start at login'; icon = 'power'; on = [bool]$v.atLogin; run = @('login') }
          @{ title = 'Refresh now'; icon = 'refresh'; run = @('refresh') }
          @{ title = $v.version.title; sub = $(if ($script:checking) { "Asking GitHub$([char]0x2026)" } else { $v.version.sub }); icon = 'download'; run = $(if ($v.version.ready) { @('terminal', 'update --close') } else { @('check', '') }) }
          @{ title = 'Control from your phone'; sub = 'See and answer your open chats, anywhere'; icon = 'terminal'; run = @('terminal', 'remote') }
          @{ title = 'Listen'; sub = 'Language, voice and speed of answers read aloud'; icon = 'terminal'; run = @('behind', 'listen settings') }
          $(if ($null -ne $v.pcs) { @{ title = 'Computers'; sub = 'Use your other PCs from here'; icon = 'desktop'; more = $true; run = @('page', @('pcs')) } })
          @{ title = 'For supporters'; sub = $v.supporters.sub; icon = $(if ($v.supporters.on) { 'support' } else { 'lock' }); more = $true; run = @('page', @('supporters')) }
          @{ title = 'Restart the widget'; sub = 'If something looks wrong or stuck'; icon = 'refresh'; run = @('behind', 'restart') }
          @{ title = 'Quit LimitRelay'; icon = 'quit'; run = @('quit') }) }
    }
    'pcs' {
      $rows = @(foreach ($c in @($v.pcs | Where-Object { $_ })) { @{ title = $c.name; sub = 'Use it from here'; icon = 'desktop'; run = @('behind', "pc $($c.id)") } })
      $rows += @{ title = $(if ($rows.Count) { "All computers, or add one$([char]0x2026)" } else { "Add a computer$([char]0x2026)" }); sub = 'Its screen in a window, with your mouse and keyboard'; icon = 'add'; run = @('behind', 'pc') }
      $rows += @{ title = "Let another PC use this one$([char]0x2026)"; sub = 'Shows a line of words to type there'; icon = 'terminal'; run = @('terminal', 'pc share') }
      @{ title = 'Computers'; rows = $rows }
    }
    'supporters' {
      $rows = @()
      if (-not $v.supporters.on) {
        $rows += @{ title = $(if ($v.supporters.left) { "One step left: the app file$([char]0x2026)" } else { "I have a key$([char]0x2026)" }); sub = $(if ($v.supporters.left) { 'Your key is in' } else { 'Put it in here, and everything opens' }); icon = 'key'; run = @('behind', 'unlock key') }
        $rows += @{ title = 'How to pay'; sub = 'Bank details to copy, and where to send the receipt'; icon = 'pay'; run = @('behind', 'unlock pay') }
      }
      $rows += @(foreach ($o in @($v.supporters.items | Where-Object { $_ })) {
          @{ title = $o.title; sub = $o.does; icon = $(if ($o.locked) { 'lock' } else { 'check' }); run = $(if ($o.locked) { @('behind', "unlock $($o.id)") } elseif ($o.id -eq 'pc') { @('page', @('pcs')) } else { @('terminal', 'remote') }) }
        })
      @{ title = 'For supporters'; rows = $rows }
    }
    'offer' {
      @{ title = 'Offer to switch'; rows = @(foreach ($o in @(50, 70, 80, 90, 'always', 'never')) { @{ title = (Get-Offered $o); on = "$($v.offer)" -eq "$o"; run = @('offer', "$o") } }) }
    }
    'choice' {
      $key = $where[1]
      $rows = @(foreach ($c in @($v.choices.$key)) {
          @{ title = (Capital $c); on = $v.look.$key -eq $c; run = @('set', @($key, $c)); icon = $(if ($key -eq 'accent') { 'dot' } elseif ($key -eq 'layout') { $c }); tint = $(if ($key -eq 'accent') { @($v.accents.$c) }) }
        })
      if ($key -eq 'accent') {
        $rows += if (@($v.choices.accent) -contains $v.look.accent) { @{ title = "Custom colour code$([char]0x2026)"; icon = 'dropper'; run = @('behind', 'color') } }
        else { @{ title = "Custom:  $($v.look.accent)"; icon = 'dot'; tint = @($v.look.rgb); on = $true; run = @('behind', 'color') } }
      }
      @{ title = $where[2]; rows = $rows }
    }
    'cards' { @{ title = 'Which cards show'; rows = @(foreach ($c in @($v.cards | Where-Object { $_ })) { @{ title = $c.name; icon = $(if ($c.shown) { 'eye' } else { 'hidden' }); on = [bool]$c.shown; run = @('card', $c.id) } }) } }
    'figure' {
      $all = @(@('in use', 'The chat in use'), @('lowest', 'Least room'), @('highest', 'Most room')) + @(foreach ($c in @($v.cards | Where-Object { $_ })) { , @($c.id, $c.name) })
      @{ title = 'Whose figure'; rows = @(foreach ($f in $all) { @{ title = $f[1]; on = $v.look.shows -eq $f[0]; run = @('shows', $f[0]) } }) }
    }
    'bar' {
      $rows = @(foreach ($s in $BESIDE) { @{ title = "$($s[1]):  $(Capital $v.look.($s[0]))"; icon = $s[2]; more = $true; run = @('page', @('choice', $s[0], $s[1])) } })
      $rows += @{ title = 'Whose figure'; icon = 'gauge'; more = $true; run = @('page', @('figure')) }
      @{ title = 'Taskbar item'; rows = $rows }
    }
    'customize' {
      $rows = @(foreach ($s in $SETTINGS) { @{ title = "$($s[1]):  $(Capital $v.look.($s[0]))"; icon = $s[0]; more = $true; run = @('page', @('choice', $s[0], $s[1])) } })
      $rows += @{ title = 'Taskbar item'; icon = 'taskbar'; more = $true; run = @('page', @('bar')) }
      $rows += @{ title = 'Which cards show'; icon = 'grid'; more = $true; run = @('page', @('cards')) }
      $rows += @{ title = 'Put everything back'; icon = 'undo'; run = @('reset') }
      @{ title = 'Customize'; rows = $rows }
    }
    'everyone' {
      $rows = @()
      if (@($v.accounts | Where-Object { $_ }).Count) { $rows += @{ title = 'Terminal'; icon = 'terminal'; more = $true; sub = 'Claude, ChatGPT and others on the command line'; run = @('page', @('terminal')) } }
      if (@(@($v.desktop) + @($v.missing) | Where-Object { $_ }).Count) { $rows += @{ title = 'Desktop apps'; icon = 'desktop'; more = $true; sub = 'The Claude, ChatGPT, Antigravity and Cursor windows'; run = @('page', @('desktop')) } }
      @{ title = 'Accounts'; rows = $rows }
    }
    'desktop' {
      $rows = @(foreach ($a in @($v.desktop | Where-Object { $_ })) {
          @{ head = $a.title }
          foreach ($one in @($a.profiles)) {
            $said = if ($one.open) { 'Open now' } elseif ($one.ready) { 'Signed in' } else { 'Not signed in yet' }
            @{ title = $one.label; icon = $(if ($one.open) { 'dot' } else { 'circle' }); tint = $(if ($one.open) { @(46, 184, 98) }); more = $true; run = @('page', @('app', $a.id, $one.name)); lines = @($one.usage.lines); sub = (@($said, $one.email) | Where-Object { $_ }) -join "  $DOT  " }
          }
          @{ title = "Add $(if ($a.title -match '^[aeiou]') { 'an' } else { 'a' }) $($a.title) account$([char]0x2026)"; icon = 'add'; run = @('behind', "app $($a.id) - add") }
        })
      $away = @($v.missing | Where-Object { $_ })
      if ($away.Count) { $rows += @{ head = 'Not found on this computer' } }
      foreach ($a in $away) { $rows += @{ title = "Get $($a.title)"; icon = 'download'; run = @('visit', $a.url) } }
      @{ title = 'Desktop apps'; rows = $rows }
    }
    'switch' {
      $rows = @(foreach ($g in @($v.switcher | Where-Object { $_ })) {
          @{ head = $g.title }
          foreach ($r in @($g.rows)) {
            @{ title = $r.title; sub = $r.sub; icon = $(if ($r.add) { 'add' } elseif ($r.on) { 'done' } else { 'circle' }); tint = $(if ($r.on) { @(46, 184, 98) }); run = $(if ($r.on) { @('back') } else { @('behind', $r.run) }) }
          }
        })
      @{ title = 'Switch account'; rows = $rows }
    }
    'terminal' {
      $rows = @(foreach ($a in @($v.accounts | Where-Object { $_ })) {
          @{ head = (App-Name $a) }
          $names = @($a.names); $labels = @($a.labels); $emails = @($a.emails)
          for ($n = 0; $n -lt $names.Count; $n++) {
            $used = $names[$n] -eq $a.selected
            @{ title = $labels[$n]; icon = $(if ($used) { 'done' } else { 'circle' }); tint = $(if ($used) { @(46, 184, 98) }); more = $true; run = @('page', @('account', $a.tool, $names[$n])); sub = (@($(if ($used) { 'In use' }), $(if ($emails[$n]) { $emails[$n] } else { 'Click to manage' })) | Where-Object { $_ }) -join "  $DOT  "; lines = @(@($a.usage)[$n].lines) }
          }
          @{ title = "Add a $(App-Name $a) account$([char]0x2026)"; icon = 'add'; run = @('behind', "add $($a.tool)") }
        })
      $rows += @(foreach ($tool in @($v.profiles | Where-Object { $_ })) {
          @{ head = $tool.title }
          foreach ($n in @($tool.names)) { $mail = Get-Who $tool.tool $n; $called = Get-Called $tool $n; @{ title = $(if ($called) { $called } else { 'Your usual login' }); sub = $(if ($mail) { $mail } elseif ($mail -eq '') { 'Not signed in yet' }); icon = 'circle'; more = $true; lines = @(@($tool.usage)[[Array]::IndexOf(@($tool.names), $n)].lines); run = @('page', @('profile', $tool.tool, $n, $tool.title)) } }
          if ($tool.more -eq $false) { @{ title = "Sign in with another account$([char]0x2026)"; icon = 'add'; run = @('behind', "profile $($tool.tool) main switch") } }
          else { @{ title = "Add $(if ($tool.title -match '^[aeiou]') { 'an' } else { 'a' }) $($tool.title) account$([char]0x2026)"; icon = 'add'; run = @('behind', "profile $($tool.tool) - add") } }
        })
      @{ title = 'Terminal accounts'; rows = $rows }
    }
    'app' {
      $a = @($v.desktop | Where-Object { $_.id -eq $where[1] })[0]
      $one = @($a.profiles | Where-Object { $_.name -eq $where[2] })[0]
      $id = "$($where[1]) $($where[2])"
      $rows = @(Get-Usage $one.usage)
      $rows += @(@{ title = $(if ($one.ready -or $one.open) { 'Open its window' } else { "Open its window and sign in$([char]0x2026)" }); icon = 'open'; run = @('behind', "app $id") })
      # an account shared with the terminal is renamed and signed in there, for both
      if ($a.tool) { $rows += @(Get-Changes $a.tool $where[2]) }
      else { $rows += @{ title = "Rename$([char]0x2026)"; icon = 'pencil'; run = @('behind', "app $id rename") } }
      # its terminal tool can sign in and out for the app as well: they share one sign-in
      if (-not $a.tool -and $where[2] -eq 'main' -and @($v.profiles | Where-Object { $_.tool -eq $a.id -and $_.app }).Count) {
        $rows += @{ title = "Sign in with another account$([char]0x2026)"; icon = 'people'; run = @('behind', "profile $($a.id) main switch") }
        $rows += @{ title = "Sign out$([char]0x2026)"; icon = 'quit'; run = @('behind', "profile $($a.id) main logout") }
      }
      if (-not $a.tool -and $where[2] -ne 'main') {
        $rows += @{ title = "Remove$([char]0x2026)"; icon = 'trash'; run = @('behind', "app $id remove") }
      }
      $rows += @{ title = "Add another account$([char]0x2026)"; icon = 'add'; run = @('behind', "app $($a.id) - add") }
      @{ title = "$($a.title) $DOT $($one.label)"; single = $true; rows = $rows }
    }
    'profile' {
      $mail = Get-Who $where[1] $where[2]
      $tool = @($v.profiles | Where-Object { $_.tool -eq $where[1] })[0]
      $single = $tool.more -eq $false
      $called = Get-Called $tool $where[2]
      $id = "$($where[1]) $($where[2])"
      $rows = @(
        @{ title = 'Open a window with it'; icon = 'open'; run = @('behind', "profile $id open") }
        $(if ($single -and $mail) { @{ title = "Sign in with another account$([char]0x2026)"; icon = 'people'; run = @('behind', "profile $id switch") } }
          else { @{ title = "Sign in$([char]0x2026)"; icon = 'refresh'; run = @('behind', "profile $id login") } }))
      # the only account there can be is the one every window uses
      if ($single -and $mail) { $rows = @($rows[0], @{ title = 'Used for new windows and all projects'; icon = 'done'; on = $true; run = @('back') }) + @($rows | Select-Object -Skip 1) }
      $rows += @{ title = "Rename$([char]0x2026)"; icon = 'pencil'; run = @('behind', "profile $id rename") }
      if ($single -and $mail) { $rows += @{ title = "Sign out$([char]0x2026)"; icon = 'quit'; run = @('behind', "profile $id logout") } }
      if ($where[2] -ne 'main') { $rows += @{ title = "Remove$([char]0x2026)"; icon = 'trash'; run = @('behind', "profile $id remove") } }
      @{ title = "$($where[3]) $DOT $(if ($called) { $called } else { 'your usual login' })"; single = $true; rows = @(Get-Usage @($tool.usage)[[Array]::IndexOf(@($tool.names), $where[2])]) + $rows }
    }
    'account' {
      $a = @($v.accounts | Where-Object { $_.tool -eq $where[1] })[0]
      $id = "$($where[1]) $($where[2])" # tool and account names hold only letters, digits, - and _
      @{ title = "$(App-Name $a) $DOT $(@($a.labels)[[Array]::IndexOf(@($a.names), $where[2])])"; single = $true; rows = @(
          Get-Usage @($a.usage)[[Array]::IndexOf(@($a.names), $where[2])]
          @{ title = "Open a window with it$([char]0x2026)"; icon = 'open'; run = @('behind', "open $id") }
          $(if ($a.selected -eq $where[2]) { @{ title = 'In use for new windows'; icon = 'done'; on = $true; run = @('back') } } else { @{ title = 'Switch to it'; icon = 'swap'; run = @('behind', "switch $id") } })
          @{ title = "Always use for a project$([char]0x2026)"; icon = 'pin'; run = @('behind', "pin $id") }
          Get-Changes $where[1] $where[2]) }
    }
  }
}

# The last 24 hours and 7 days of one account, a bar for each. Heights are how much was used.
function New-Chart($c, $width, $warn, $crit) {
  $all = New-Object Windows.Controls.Canvas
  $all.Width = $width - 32; $all.Height = 66
  $place = { param($what, $x, $y) [Windows.Controls.Canvas]::SetLeft($what, $x); [Windows.Controls.Canvas]::SetTop($what, $y); [void]$all.Children.Add($what) }
  $name = Text $c.name 12 $script:C.ink 'SemiBold'
  $name.Width = $width - 120
  & $place $name 0 0
  $seen = @($c.day | Where-Object { $null -ne $_ })
  if ($seen.Count) {
    $peak = Text "peak $([Math]::Round(($seen | Measure-Object -Maximum).Maximum))%" 10 $script:C.soft 'Normal' 'Right'
    $peak.Width = 80
    & $place $peak ($width - 112) 2
  }
  $short = [Math]::Round(($width - 52) * 0.68)
  foreach ($part in @(@($c.day, 0, $short, 'last 24 hours'), @($c.week, ($short + 16), ($width - 52 - $short), 'last 7 days'))) {
    $values, $x, $wide, $words = $part
    $values = @($values)
    $step = $wide / [Math]::Max(1, $values.Count)
    for ($n = 0; $n -lt $values.Count; $n++) {
      $v = $values[$n]
      $tall = if ($null -ne $v) { [Math]::Max(2, 30 * $v / 100) } else { 2 }
      $fill = if ($null -eq $v) { $script:C.track } elseif ($v -ge $crit) { $script:C.bar.crit } elseif ($v -ge $warn) { $script:C.bar.warn } else { $script:C.bar.ok }
      $bar = Box $null $fill 1.5
      $bar.Width = [Math]::Max(2, $step - 2); $bar.Height = $tall
      & $place $bar ($x + $n * $step) (50 - $tall)
    }
    & $place (Text $words 9.5 $script:C.faint) $x 52
  }
  $box = Box $all $script:C.tile 10
  $box.Padding = Thick 8 6 8 4; $box.Margin = Thick 0 0 0 4; $box.Width = $width - 16
  $box
}

function New-Page($where, $width) {
  $shape = Get-Page $where
  $all = Stack
  $title = Text $shape.title 16 $script:C.ink 'SemiBold'
  $title.Margin = Thick 18 8 18 4
  [void]$all.Children.Add($title)
  [void]$all.Children.Add((Separator))
  $rows = @(@{ title = 'Back'; icon = 'back'; run = @('back') }) + @($shape.rows)
  $per = if ($width -gt 340 -and -not $shape.single) { 2 } else { 1 }
  $each = [Math]::Floor(($width - 16) / $per)
  $flow = New-Object Windows.Controls.WrapPanel
  $flow.Margin = Thick 8 0 8 0; $flow.Width = $each * $per
  foreach ($r in $rows) {
    if ($r.head) { # a section's name, not something to press
      $head = Text $r.head 11 $script:C.faint 'SemiBold'
      $head.Margin = Thick 9 4 9 2; $head.Width = $each * $per - 18
      [void]$flow.Children.Add($head)
      continue
    }
    if ($r.chart) { [void]$flow.Children.Add((New-Chart $r.chart ($each * $per + 16) $script:v.warn $script:v.crit)); continue }
    if ($r.rule) { $rule = Separator; $rule.Width = $each * $per - 16; $rule.Margin = Thick 8 5 8 6; [void]$flow.Children.Add($rule); continue }
    if ($r.note) { $said = Text $r.note 11 $script:C.soft; $said.Width = $each * $per - 20; $said.Margin = Thick 10 2 10 1; [void]$flow.Children.Add($said); continue }
    if ($r.limit) { # one limit of this account: its bar, its figure and its reset
      $l = $r.limit
      $meter = Meter $l.left $script:C.bar[$l.level] 7
      $meter.Margin = Thick 0 0 8 0
      $back = "$(if ($l.resets) { "$RELOAD $($l.resets)  $DOT  " })$($l.at)"
      $line = Row @('58', '*', '42', 'auto') @((Text $l.tag 11.5 $script:C.soft), $meter, (Text "$($l.left)%" 12.5 $script:C[$l.level] 'SemiBold'), (Text $back 10.5 $script:C.soft 'Normal' 'Right'))
      $line.Width = $each * $per - 20; $line.Height = 24; $line.Margin = Thick 10 0 10 0
      [void]$flow.Children.Add($line)
      continue
    }
    if ($r.month) { [void]$flow.Children.Add((New-Month ($each * $per + 16))); continue }
    if ($r.plain) { # to be read, not pressed
      $said = Stack
      $said.Width = $each * $per - 18; $said.Margin = Thick 9 2 9 3
      [void]$said.Children.Add((Text $r.title 12.5))
      if ($r.sub) { [void]$said.Children.Add((Text $r.sub 11 $script:C.faint)) }
      [void]$flow.Children.Add($said)
      continue
    }
    $glyph = if ($r.icon) { Symbol $r.icon $(if ($r.tint) { Tint $r.tint } else { Tint $script:accent }) 14 }
    $words = Stack
    $words.VerticalAlignment = 'Center'
    [void]$words.Children.Add((Text $r.title 13))
    if ($r.sub) { [void]$words.Children.Add((Text $r.sub 11 $script:C.faint)) }
    $figures = @($r.lines | Where-Object { $_ } | Select-Object -First 2)
    foreach ($l in $figures) { [void]$words.Children.Add((Text $l 11 $script:C.soft)) }
    $end = if ($r.on) { Symbol 'check' (Tint $script:accent) 12 } elseif ($r.more) { Symbol 'more' $script:C.faint 10 }
    $box = Box (Row @('34', '*', '26') @($glyph, $words, $end)) $CLEAR 7
    $box.Width = $each; $box.Height = $(if ($r.sub) { 40 } else { 29 }) + 15 * $figures.Count; $box.Margin = Thick 0 0 0 1
    [void]$flow.Children.Add((Target $box $r.run))
  }
  # a long page scrolls rather than leave the screen
  $high = $(if ($Tall) { $Tall } else { [Windows.SystemParameters]::WorkArea.Height }) - 2 * $MARGIN - 90
  [void]$all.Children.Add($(if ($shape.single -and (Get-Height $flow) -gt $high) { New-Scroller $flow $high } else { $flow }))
  $all
}

# ---- the drop-down ----

function New-Button($symbol, $words, $run, $key) {
  $s = Stack
  $s.VerticalAlignment = 'Center'
  [void]$s.Children.Add((Symbol $symbol (Tint $script:accent) 15))
  $t = Text $words 10 $script:C.ink 'Medium' 'Center'
  $t.Margin = Thick 0 3 0 0
  [void]$s.Children.Add($t)
  $b = Box $s $script:C.tile 8
  $b.Height = 44; $b.Margin = Thick 2 0 2 0
  Target $b $run $key $script:C.edge
}

# `tight` rises when the drop-down would not fit the screen: first smaller links and rows, then one-line cards
# $tight: slimmer rows and links. $cap: how high the cards may be; what is over scrolls, so that the layout
# somebody chose is the one they see, on a small screen too
function New-Main($tallest, $tight, $cap) {
  $v = $script:v
  $layout = if ($v) { [string]$v.look.layout } else { 'tall' }
  $mini = $layout -eq 'mini'
  $compact = $mini -or $layout -eq 'compact'
  $halves = if ($layout -in 'tiles', 'rings') { $layout } else { '' }
  # desktop or terminal, one at a time: the switch decides both the usage cards and the accounts shown
  $lists = Get-Lists
  $tabs = @('desktop', 'terminal' | Where-Object { @($lists[$_]).Count })
  $shownTab = if ($tabs -contains $script:tab) { $script:tab } elseif ($tabs -contains 'terminal' -and @($v.items | Where-Object { $_.live -and @($v.desktop | ForEach-Object { $_.id }) -notcontains $_.provider }).Count) { 'terminal' } else { $tabs[0] }
  # Copilot and DeepSeek have no desktop app, so they belong to the terminal only
  $apps = @($v.desktop | Where-Object { $_ } | ForEach-Object { $_.id })
  $every = @($v.items | Where-Object { $_ })
  $items = @(if ($shownTab -eq 'desktop') { $every | Where-Object { $_.id.Split('|')[0] -in $apps } } else { $every })
  # how it is arranged comes from every card and the longer list, so that switching never changes the width
  $half = if ($layout -eq 'rings') { 128 } else { 84 }
  $longest = if ($tabs.Count) { ($tabs | ForEach-Object { $sum = 0; foreach ($a in @($lists[$_])) { $sum += 4 + 40 * [Math]::Min(5, @($a.chips).Count) }; $sum } | Measure-Object -Maximum).Maximum } else { 0 }
  $clockShown = -not ($v -and $v.look.clock -eq 'hidden')
  $shortRoom = $tallest - 260 - $(if ($clockShown) { 88 } else { 0 }) - $(if ($v -and $v.look.tools -ne 'hidden') { 34 } else { 0 }) - $(if ($v -and $v.focus) { 46 } else { 0 }) - $(if ($tabs.Count) { 102 + $longest } else { 0 })
  $across = 2 # the cards scroll when they do not fit, so the layout chosen stays
  $columns = if ($halves) { 1 } elseif ($layout -eq 'wide') { [Math]::Min($(if ($every.Count -gt 6) { 3 } else { 2 }), [Math]::Max(1, $every.Count)) } else { 1 }
  $width = if ($halves) { 16 + 162 * $across } else { 340 * $columns }

  $page = Stack
  $left = if ($v) { $v.left } else { $null }
  $level = if ($v) { $v.level } else { 'ok' }
  $ring = Ring $left $script:C.bar[$level] 19 5 $(if ($null -eq $left) { [string][char]0x2013 } else { "$left" }) 13
  $ring.Margin = Thick 13 0 11 0
  $head = Stack
  $head.VerticalAlignment = 'Center'; $head.Margin = Thick 0 0 16 0
  $direction = Text $(if ($v.look.figures -eq 'used') { 'used' } else { 'room left' }) 10 $script:C.faint
  $named = Stack 'Horizontal'
  $direction.Margin = Thick 7 4 0 0
  [void]$named.Children.Add((Text 'LimitRelay' 16 $script:C.ink 'SemiBold')); [void]$named.Children.Add($direction)
  $ask = $null
  if ($v -and $v.look.links -ne 'hidden') {
    # a soft pink pill: a heart and a word, out of the way of the figures
    $pink = Paint 232 90 150
    $said = Stack 'Horizontal'
    $said.HorizontalAlignment = 'Center'
    $heart = Text ([string][char]0x2665) 13 $pink; $heart.Margin = Thick 0 0 5 0
    [void]$said.Children.Add($heart); [void]$said.Children.Add((Text 'Sponsor' 11.5 $pink 'SemiBold'))
    $soft = $pink.Clone(); $soft.Opacity = 0.16
    $pill = Box $said $soft 12
    $pill.Height = 24; $pill.Width = 86
    $ask = Target $pill @('visit', $v.links.support) $null $script:C.edge
  }
  [void]$head.Children.Add($(if ($ask) { Row @('*', 'auto') @($named, $ask) } else { $named }))
  [void]$head.Children.Add((Text $(if (-not $v) { "Reading your limits$([char]0x2026)" } elseif ($v.summary) { $v.summary } else { 'Waiting for the first reading' }) 11 $script:C.soft))
  $top = Row @('auto', '*') @($ring, $head)
  $top.Height = 62
  $script:clock = $null
  if ($clockShown) { [void]$page.Children.Add((New-Clock)) }
  $script:counting = $null
  if ($v -and $v.look.tools -ne 'hidden') {
    if ($v.focus) { [void]$page.Children.Add((New-Timer)) }
    [void]$page.Children.Add((New-Tools $width))
  }
  [void]$page.Children.Add($top)
  # until it is installed, a new version has its own line under the name
  if ($v -and $v.update) {
    $green = Paint 52 199 120
    $soft = Paint 52 199 120 0.16
    $ready = Box (Row @('*', 'auto') @((Text "$([char]0x2B06)  LimitRelay $($v.update) is ready" 12 $green 'SemiBold'), (Text 'Update now' 11.5 $script:C.ink 'SemiBold'))) $soft 10
    $ready.Padding = Thick 12 7 12 7; $ready.Margin = Thick 8 0 8 6
    [void]$page.Children.Add((Target $ready @('terminal', 'update --close') 'u' $script:C.edge))
  } elseif ($v -and $v.version) {
    # always in sight: read the limits again, and ask for a new version
    $dots = [string][char]0x2026
    $tiles = @(foreach ($one in @(
          @('refresh', $(if ($script:reading) { "Refreshing$dots" } else { 'Refresh' }), $(if ($v.read) { "Read $($v.read)" }), @('refresh'), 'r'),
          @('download', $(if ($script:checking) { "Checking$dots" } else { 'Check for updates' }), $(if ($script:checking) { "Asking GitHub$dots" } else { $v.version.line }), @('check', ''), 'u'))) {
        $words = Stack
        [void]$words.Children.Add((Text $one[1] 11.5 $script:C.ink 'SemiBold'))
        [void]$words.Children.Add((Text $one[2] 9.5 $script:C.soft))
        $look = Box (Row @('24', '*') @((Symbol $one[0] (Tint $script:accent) 14), $words)) $script:C.tile 9
        $look.Padding = Thick 9 4 6 4; $look.Margin = Thick 0 0 4 0
        Target $look $one[3] $one[4] $script:C.edge
      })
    $line = Row @('112', '*') $tiles
    $line.Margin = Thick 8 0 4 6
    [void]$page.Children.Add($line)
  }

  if ($tabs.Count -gt 1) { [void]$page.Children.Add((New-Switcher $tabs $shownTab)) }

  $make = { param($i) if ($halves -eq 'tiles') { New-Stat $i } elseif ($halves -eq 'rings') { New-Dial $i } elseif ($compact) { New-Line $i } else { New-Card $i } }
  if ($halves) {
    $grid = New-Object Windows.Controls.WrapPanel
    $grid.Width = 162 * $across; $grid.Margin = Thick 8 0 8 0
    foreach ($i in $items) { $card = & $make $i; if ($i.other -and -not $i.live) { $card.Opacity = 0.55 }; [void]$grid.Children.Add($card) }
  } else {
    # each card goes into the column that is shortest so far
    $grid = Even $columns
    $piles = @(for ($n = 0; $n -lt $columns; $n++) { $s = Stack; [void]$grid.Children.Add($s); $s })
    $ends = @(0) * $columns
    foreach ($i in $items) {
      $at = [Array]::IndexOf($ends, ($ends | Measure-Object -Minimum).Minimum -as [int])
      $card = & $make $i
      if ($i.other -and -not $i.live) { $card.Opacity = 0.55 }
      [void]$piles[$at].Children.Add($card)
      $ends[$at] += $(if ($compact) { 34 } else { 36 + @($i.windows).Count * 18 })
    }
  }
  $script:cards = $grid
  [void]$page.Children.Add($(if ($cap) { New-Scroller $grid $cap } else { $grid }))
  [void]$page.Children.Add((Separator))
  if ($shownTab) {
    [void]$page.Children.Add((New-Accounts @($lists[$shownTab]) $shownTab $width))
    [void]$page.Children.Add((Separator))
  }

  # anything that needs saying is a line of its own above the buttons
  foreach ($trouble in @($v.problems | Where-Object { $_ })) {
    $box = Box (Row @('34', '*') @((Symbol 'warning' $script:C.crit 14), (Text "$($trouble.name): $($trouble.text)" 12))) $CLEAR 7
    $box.Height = 29; $box.Margin = Thick 8 0 8 2
    [void]$page.Children.Add((Target $box @('visit', $trouble.url)))
  }
  $buttons = @()
  if ($v.best) { $buttons += , @('play', 'Start', @('terminal', 'go'), 's') }
  $buttons += , @('open', 'Open', @('behind', 'chats'), 'o')
  if (@($v.accounts | Where-Object { $_ }).Count -or $apps.Count) { $buttons += , @('people', 'Accounts', @('page', @('everyone')), 'm') }
  if ($v -and $null -ne $v.pcs) { $buttons += , @('desktop', 'PCs', @('page', @('pcs')), '') }
  $buttons += , @('palette', 'Style', @('page', @('customize')), ',')
  $buttons += , @('gear', 'Settings', @('page', @('settings')), '')
  $row = Even $buttons.Count
  $row.Margin = Thick 8 0 8 4
  foreach ($b in $buttons) { [void]$row.Children.Add((New-Button $b[0] $b[1] $b[2] $b[3])) }
  [void]$page.Children.Add($row)

  $more = @()
  foreach ($s in @($v.switches | Where-Object { $_ })) { $more += @{ icon = 'swap'; title = $s.title; sub = $s.sub; run = @('behind', "switch $($s.tool) $($s.account)") } }
  if (@($v.switcher | Where-Object { $_ }).Count) { $more += @{ icon = 'people'; title = 'Switch account'; run = @('page', @('switch')) } }
  if ($v.move) { $more += @{ icon = 'move'; title = "Move work to another AI$([char]0x2026)"; run = @('behind', 'move') } }
  if ($v.resume) { $more += @{ icon = 'clock'; title = $v.resume.title; sub = $v.resume.sub; run = @('behind', "continue $($v.resume.tool)") } }
  if ($v) { $more += @{ icon = 'chart'; title = 'History and usage'; run = @('page', @('history')) } }
  if ($v.supporters -and -not $v.supporters.on) { $more += @{ icon = $(if ($v.supporters.left) { 'key' } else { 'lock' }); title = $v.supporters.title; sub = $v.supporters.sub; run = $(if ($v.supporters.left) { @('behind', 'unlock key') } else { @('page', @('supporters')) }) } }
  foreach ($m in $more) {
    $words = Stack
    $words.VerticalAlignment = 'Center'
    [void]$words.Children.Add((Text $m.title 12.5))
    if ($m.sub) { [void]$words.Children.Add((Text $m.sub 10.5 $script:C.faint)) }
    $box = Box (Row @('34', '*', '26') @((Symbol $m.icon (Tint $script:accent) 14), $words, (Symbol 'more' $script:C.faint 10))) $CLEAR 7
    $box.Height = $(if ($m.sub) { 40 } else { 29 }); $box.Margin = Thick 8 0 8 2
    [void]$page.Children.Add((Target $box $m.run))
  }

  if ($v -and -not $mini -and $v.look.links -eq 'shown') {
    [void]$page.Children.Add((Separator))
    $links = Even 5
    $links.Margin = Thick 8 0 8 4
    $n = 0
    foreach ($l in @(@('support', 'Support', @(235, 72, 140)), @('star', 'Star', @(240, 180, 30)), @('feedback', 'Feedback', @(160, 110, 240)), @('site', $v.owner, @(70, 140, 250)), @('whatsapp', 'WhatsApp', @(37, 190, 100)))) {
      $n++
      $word = Text $l[1] 10.5 (Tone $l[2]) 'Medium' 'Center'
      # tight: one slim line instead of tiles
      $inside = if ($tight) { $word } else { $s = Stack; $s.VerticalAlignment = 'Center'; [void]$s.Children.Add((Symbol $l[0] (Tone $l[2]) 16)); $word.Margin = Thick 0 3 0 0; [void]$s.Children.Add($word); $s }
      $b = Box $inside $script:C.tile 8
      $b.Height = $(if ($tight) { 24 } else { 48 }); $b.Margin = Thick 3 0 3 0
      [void]$links.Children.Add((Target $b @('visit', $v.links.($l[0])) "$n" $script:C.edge (Tint $l[2] 0.24)))
    }
    [void]$page.Children.Add($links)
  }
  if ($v.credit) {
    $foot = Text $v.credit 10 $script:C.faint 'Normal' 'Center'
    $foot.Margin = Thick 0 2 0 8
    [void]$page.Children.Add($foot)
  }
  $page.Width = $width
  $page
}

# the wheel moves it; a thin line at the side says that there is more
function New-Scroller($inside, $high) {
  $total = Get-Height $inside
  if ($total -le $high) { return $inside } # all of it fits, or there is nothing yet
  $scroll = New-Object Windows.Controls.ScrollViewer
  $scroll.VerticalScrollBarVisibility = 'Hidden'; $scroll.Focusable = $false
  $scroll.Height = $high; $scroll.Content = $inside
  $line = Box $null $script:C.faint 1.5
  $line.Width = 3; $line.HorizontalAlignment = 'Right'; $line.VerticalAlignment = 'Top'; $line.IsHitTestVisible = $false
  $line.Height = [Math]::Max(16, $high * $high / $total)
  $line.Margin = Thick 0 0 2 0
  $scroll.Tag = @{ line = $line; ratio = ($high - $line.Height) / [Math]::Max(1, $total - $high) }
  $scroll.Add_ScrollChanged({ param($s, $e)
      if ($e.VerticalChange -eq 0) { return }
      $script:scrolled = $s.VerticalOffset
      $s.Tag.line.Margin = Thick 0 ($s.VerticalOffset * $s.Tag.ratio) 2 0
    })
  $scroll.ScrollToVerticalOffset($script:scrolled)
  $all = New-Object Windows.Controls.Grid
  [void]$all.Children.Add($scroll); [void]$all.Children.Add($line)
  $all
}

function Get-Height($element) {
  $element.Measure((New-Object Windows.Size ([double]::PositiveInfinity), ([double]::PositiveInfinity)))
  $element.DesiredSize.Height
}

function Get-Wide($element) { [void](Get-Height $element); $element.DesiredSize.Width }

# the drop-down as one element: the main view, or the page we are on
function New-Content {
  Set-Palette
  $tallest = $(if ($Tall) { $Tall } else { [Windows.SystemParameters]::WorkArea.Height }) - 2 * $MARGIN
  $cap = 0
  foreach ($tight in 0, 1, 1) {
    $script:targets = @(); $script:current = -1
    $body = New-Main $tallest $tight $cap
    $over = (Get-Height $body) - ($tallest - 4)
    if ($over -le 0) { break }
    if ($tight) { $cap = [Math]::Max(180, [Math]::Floor($script:cards.DesiredSize.Height - $over)) }
  }
  # a page behind a row is as wide as the drop-down it came from, so nothing jumps sideways
  if ($script:pages.Count) {
    $width = $body.Width
    $script:targets = @(); $script:current = -1
    $body = New-Page $script:pages[-1] $width
    $body.Width = $width
    $body.Margin = Thick 0 0 0 8
  }
  $scroll = New-Object Windows.Controls.ScrollViewer
  $scroll.VerticalScrollBarVisibility = 'Auto'; $scroll.Focusable = $false
  $scroll.MaxHeight = $tallest - 2
  $scroll.Content = $body
  # new figures are drawn every few seconds: it stays where it was
  $scroll.Tag = $script:pages.Count
  $scroll.Add_ScrollChanged({ param($s, $e) if ($e.OriginalSource -eq $s -and $e.VerticalChange -ne 0) { $script:places[$s.Tag] = $s.VerticalOffset } })
  if ($script:places[$scroll.Tag]) { $scroll.ScrollToVerticalOffset($script:places[$scroll.Tag]) }
  $script:paper = $scroll

  # solid, not see-through: what is behind must not decide whether its words can be read
  $card = Box $scroll $script:C.back 14
  $card.BorderThickness = Thick 1; $card.BorderBrush = $script:C.track
  $shade = Box $null $script:C.back 14
  $shadow = New-Object Windows.Media.Effects.DropShadowEffect
  $shadow.BlurRadius = 18; $shadow.ShadowDepth = 4; $shadow.Direction = 270; $shadow.Opacity = 0.32
  $shade.Effect = $shadow
  $all = New-Object Windows.Controls.Grid
  $all.Margin = Thick $MARGIN
  [void]$all.Children.Add($shade)
  [void]$all.Children.Add($card)
  $all
}

# ---- life on the edge of the drop-down ----

# relay: a light running round, as a baton does. code: marching dashes. pulse: breathing in the colour of the figure shown
function Add-Edge($all) {
  $style = if ($script:v) { [string]$script:v.look.border } else { 'none' }
  if ($style -eq 'none' -or -not $style -or -not [Windows.SystemParameters]::ClientAreaAnimation) { return }
  $all.UpdateLayout()
  $width = $all.ActualWidth; $height = $all.ActualHeight
  $line = 2.5; $radius = 13
  if ($width -lt 40 -or $height -lt 40) { return }
  # the way round, measured in the width of the line, which is how dashes are counted
  $round = (2 * ($width - $line + $height - $line) - (8 - 2 * [Math]::PI) * $radius) / $line
  $edge = {
    param($brush, $opacity)
    $r = New-Object Windows.Shapes.Rectangle
    $r.RadiusX = $radius; $r.RadiusY = $radius; $r.StrokeThickness = $line; $r.Stroke = $brush; $r.Opacity = $opacity
    $r.IsHitTestVisible = $false
    [void]$all.Children.Add($r)
    $r
  }
  $move = {
    param($element, $property, $from, $to, $seconds, $back)
    $a = New-Object Windows.Media.Animation.DoubleAnimation $from, $to, ([Windows.Duration][TimeSpan]::FromSeconds($seconds))
    $a.RepeatBehavior = [Windows.Media.Animation.RepeatBehavior]::Forever
    $a.AutoReverse = [bool]$back
    [Windows.Media.Animation.Timeline]::SetDesiredFrameRate($a, 30)
    $element.BeginAnimation($property, $a)
  }
  if ($style -eq 'pulse') {
    $r = & $edge $script:C.bar[$script:v.level] 1
    & $move $r ([Windows.UIElement]::OpacityProperty) 0.1 1 1.6 $true
  } elseif ($style -eq 'code') {
    $dash = $round / 36
    $r = & $edge (Tint $script:accent) 0.85
    $r.StrokeDashArray = [Windows.Media.DoubleCollection][double[]]@($dash, $dash)
    & $move $r ([Windows.Shapes.Shape]::StrokeDashOffsetProperty) 0 (2 * $dash) 1 $false
  } else {
    # short and long dashes with their heads together: bright at the front, fading behind
    foreach ($k in 1..6) {
      $length = $round * $k / 18
      $r = & $edge (Tint $script:accent) 0.3
      $r.StrokeDashArray = [Windows.Media.DoubleCollection][double[]]@($length, ($round - $length))
      & $move $r ([Windows.Shapes.Shape]::StrokeDashOffsetProperty) $length ($length - $round) 5 $false
    }
  }
}

# ---- the figures on the taskbar, as chosen: an icon, words, or both ----

# -Slim is the icon alone: a ring with its figure, for a taskbar with little room
function New-Pill([switch]$Slim) {
  Set-Palette
  # its colours follow the taskbar, which Windows sets apart from the colour of apps
  $dark = (Get-Mode 'SystemUsesLightTheme') -ne 1
  $t = Get-Colours $dark
  $track = if ($dark) { Paint 255 255 255 0.25 } else { Paint 0 0 0 0.2 }
  $v = $script:v
  $row = Stack 'Horizontal'
  $limits = @(if ($v -and $v.bar) { $v.bar.limits | Where-Object { $_ } })
  $kind = if ($v) { [string]$v.look.icon } else { 'ring' }
  $words = if ($v) { [string]$v.look.text } else { 'none' }
  $left = if ($v) { $v.left } else { $null }
  $percent = if ($null -eq $left) { [string][char]0x2013 } else { "$left%" }
  $bars = $kind -eq 'bars' -and $limits.Count
  $tight = @($limits | Where-Object { $_.left -eq $left })[0]
  $said = switch ($words) {
    'none' { '' }
    'limit and percent' { if ($tight) { "$($tight.short) $percent" } else { $percent } }
    'both limits' { if ($limits.Count) { ($limits | ForEach-Object { "$($_.short) $($_.left)%" }) -join " $DOT " } else { $percent } }
    'name and percent' { "$(if ($v.bar) { $v.bar.name } else { 'LimitRelay' }) $percent" }
    default { $percent }
  }
  if ($Slim) {
    $said = ''
    $script:C = $t
    $figure = if ($null -eq $left) { [string][char]0x2013 } else { [string]$left }
    [void]$row.Children.Add((Ring $left $t.bar[$(if ($v) { $v.level } else { 'ok' })] 12 3 $figure 9.5))
    Set-Palette
  } elseif ($bars) {
    # the meters already carry the figures: only a name is worth adding
    $said = if ($words -eq 'name and percent') { $v.bar.name } else { '' }
    [void]$row.Children.Add((Badge $v.bar.provider $v.bar.name 22))
    $pile = Stack
    $pile.VerticalAlignment = 'Center'; $pile.Margin = Thick 6 0 0 0
    foreach ($w in ($limits | Select-Object -First 2)) {
      $short = Text $w.short 9.5 $t.soft 'SemiBold' 'Center'
      $meter = Meter $w.left $t.bar[$w.level] 4 $track
      $meter.Margin = Thick 3 1 3 0
      $line = Row @('18', '34', '22') @($short, $meter, (Text "$($w.left)" 10.5 $t.ink 'SemiBold' 'Right'))
      $line.Height = 14
      [void]$pile.Children.Add($line)
    }
    [void]$row.Children.Add($pile)
  } else {
    $mark = if ($v -and $v.bar) { $MARKS[[string]$v.bar.provider] } else { '' }
    # a figure with no owner reads as whichever AI one has in mind
    if ($said -and $kind -ne 'badge' -and $words -ne 'name and percent' -and $mark) { $said = "$mark $said" }
    $level = if ($v) { $v.level } else { 'ok' }
    $script:C = $t # the ring's ground is the taskbar's, not the drop-down's
    $picture = switch ($kind) {
      'battery' {
        $g = Stack 'Horizontal'
        $body = Box (Meter $left $t.bar[$level] 8 $CLEAR) $track 3 2
        $body.Width = 22; $body.Height = 12
        $nub = Box $null $track 1
        $nub.Width = 2; $nub.Height = 4
        [void]$g.Children.Add($body); [void]$g.Children.Add($nub)
        $g
      }
      'badge' { Badge $(if ($v.bar) { $v.bar.provider }) $(if ($v.bar) { $v.bar.name } else { [string][char]0x25C6 }) 20 }
      'dot' { $d = Box $null $t[$level] 5; $d.Width = 10; $d.Height = 10; $d }
      'none' { if (-not $said) { Ring $left $t.bar[$level] 7 3 } }
      default { Ring $left $t.bar[$level] 7 3 }
    }
    Set-Palette
    if ($picture) { $picture.VerticalAlignment = 'Center'; [void]$row.Children.Add($picture) }
  }
  if (-not $v -and -not $Slim) { $said = 'LimitRelay' }
  if ($said) {
    $label = Text $said 12 $t.ink 'SemiBold'
    if ($row.Children.Count) { $label.Margin = Thick 6 0 0 0 }
    [void]$row.Children.Add($label)
  }
  if ($v -and $v.update) { $up = Text ([string][char]0x2B06) $(if ($Slim) { 10 } else { 12 }) $t.ok 'Bold'; $up.Margin = Thick $(if ($Slim) { 2 } else { 7 }) 0 0 0; [void]$row.Children.Add($up) }
  # all but invisible, not fully: a see-through window takes no clicks
  $b = Box $row (Paint 128 128 128 0.004) 6
  $side = if ($Slim) { 4 } else { 8 }
  $b.Padding = Thick $side 0 $side 0; $b.Height = 36
  $b.Tag = @{ fill = $b.Background; hover = (Paint 128 128 128 0.19) }
  $b
}

# ---- a new version: a card in the corner, without taking the keyboard from what is being typed ----

function New-UpdateCard {
  $green = Paint 52 199 120
  $page = Stack
  $lines = Stack 'Horizontal'
  foreach ($c in @(@(52, 199, 120), @(245, 166, 35), @(232, 90, 150))) {
    $bar = New-Object Windows.Controls.Border
    $bar.Width = 20; $bar.Height = 3; $bar.CornerRadius = New-Object Windows.CornerRadius 1.5; $bar.Margin = Thick 0 0 5 0
    $bar.Background = Paint $c[0] $c[1] $c[2]
    [void]$lines.Children.Add($bar)
  }
  [void]$page.Children.Add($lines)
  $logo = New-Object Windows.Controls.Image
  $file = Join-Path $PSScriptRoot 'icon.png'
  if (Test-Path $file) { $logo.Source = New-Object Windows.Media.Imaging.BitmapImage (New-Object Uri $file) }
  $logo.Width = 52; $logo.Height = 52; $logo.Margin = Thick 0 0 14 0
  $words = Stack
  $words.VerticalAlignment = 'Center'
  [void]$words.Children.Add((Text "LimitRelay $($script:v.update) is ready" 16 $script:C.ink 'SemiBold'))
  [void]$words.Children.Add((Text "You have $($script:v.current). Your settings are kept." 11.5 $script:C.soft))
  $top = Row @('auto', '*') @($logo, $words)
  $top.Margin = Thick 0 14 0 16
  [void]$page.Children.Add($top)
  $soft = $script:C.track
  $now = Box (Text "$([char]0x2B06)  Update now" 13 (Paint 255 255 255) 'SemiBold') $green 10
  $now.Width = 148; $now.Height = 34; $now.Tag = 'now'
  $no = Box (Text 'Later' 13 $script:C.ink) $soft 10
  $no.Width = 72; $no.Height = 34; $no.Margin = Thick 8 0 0 0; $no.Tag = 'later'
  $new = Box (Text "What's new" 12 $script:C.soft) (Paint 128 128 128 0.004) 10
  $new.Height = 34; $new.HorizontalAlignment = 'Right'; $new.Tag = 'notes'
  foreach ($b in $now, $no, $new) {
    $b.Child.HorizontalAlignment = 'Center'; $b.Child.VerticalAlignment = 'Center'
    $b.Cursor = [Windows.Input.Cursors]::Hand
    $b.Add_MouseLeftButtonUp({ param($s) Invoke-Card $s.Tag })
  }
  $left = Stack 'Horizontal'
  [void]$left.Children.Add($now); [void]$left.Children.Add($no)
  [void]$page.Children.Add((Row @('auto', '*') @($left, $new)))
  $card = Box $page $script:C.back 16
  $card.Width = 344; $card.Padding = Thick 20 14 20 18
  $card.BorderThickness = Thick 1; $card.BorderBrush = $script:C.edge
  $card
}

function Close-UpdateCard { if ($script:notice) { $script:notice.Close(); $script:notice = $null } }

function Invoke-Card($what) {
  if ($what -eq 'notes') { Start-Process "https://github.com/wasiaxis/limitrelay/releases/tag/v$($script:v.update)"; return }
  Wait-Node 'update --later'
  Close-UpdateCard
  if ($what -eq 'now') { Invoke-Choice @('terminal', 'update --close') }
}

function Show-UpdateCard {
  if (-not $script:v.update -or -not $script:v.nudge) { Close-UpdateCard; return }
  # once for each version, and again when someone asks
  $round = "$($script:v.update) $($script:v.version.asked)"
  if ($script:offered -eq $round) { return }
  $script:offered = $round
  Close-UpdateCard
  Set-Palette
  $w = New-Object Windows.Window
  $w.WindowStyle = 'None'; $w.AllowsTransparency = $true; $w.Background = [Windows.Media.Brushes]::Transparent
  $w.ShowInTaskbar = $false; $w.Topmost = $true; $w.ShowActivated = $false; $w.SizeToContent = 'WidthAndHeight'
  $w.FontFamily = New-Object Windows.Media.FontFamily 'Segoe UI'
  $w.Content = New-UpdateCard
  # bottom right, above the taskbar, where Windows puts its own notices
  $w.Add_ContentRendered({ param($s) $area = [Windows.SystemParameters]::WorkArea; $s.Left = $area.Right - $s.ActualWidth - 12; $s.Top = $area.Bottom - $s.ActualHeight - 12 })
  $script:notice = $w
  $w.Show()
}

function Set-Menu {
  $script:menu = New-Object Windows.Controls.ContextMenu
  $rows = @()
  if ($script:v -and $script:v.update) { $rows += , @("Update to $($script:v.update)", @('terminal', 'update --close')) }
  else { $rows += , @('Check for updates', @('check', '--notify')) }
  $rows += , @('Refresh', @('refresh'))
  if ($script:v) { $rows += , @($(if ($script:v.atLogin) { 'Stop starting at login' } else { 'Start at login' }), @('login')) }
  if ($script:v -and $script:v.supporters -and -not $script:v.supporters.on) { $rows += , @($(if ($script:v.supporters.left) { "One step left: the app file$([char]0x2026)" } else { "I have a supporter key$([char]0x2026)" }), @('behind', 'unlock key')) }
  $rows += , @('Quit', @('quit'))
  foreach ($r in $rows) {
    $item = New-Object Windows.Controls.MenuItem
    $item.Header = $r[0]; $item.Tag = $r[1]
    $item.Add_Click({ param($s) Invoke-Choice $s.Tag })
    [void]$script:menu.Items.Add($item)
  }
}

# one element takes the clicks for as long as the widget runs, and only what is drawn in it changes:
# a click that lands while new figures are being drawn is not lost
function Show-Pill {
  if (-not $script:face) {
    $script:face = New-Pill
    $script:face.Child = $null
    $script:face.Cursor = [Windows.Input.Cursors]::Hand
    $script:face.Add_MouseEnter({ param($s) $s.Background = $s.Tag.hover; $script:rest.Start() })
    $script:face.Add_MouseLeave({ param($s) $s.Background = $s.Tag.fill; $script:rest.Stop() })
    $script:face.Add_MouseLeftButtonUp({ Switch-Panel })
    $script:face.Add_MouseRightButtonUp({ param($s) $script:rest.Stop(); Hide-Panel; Set-Menu; $script:menu.PlacementTarget = $s; $script:menu.IsOpen = $true })
    $script:pill.Content = $script:face
  }
  # both sizes are kept ready, so that Move-Pill can choose by the room there is
  $script:forms = @{}
  foreach ($slim in $false, $true) {
    $new = New-Pill -Slim:$slim
    $new.Measure((New-Object Windows.Size ([double]::PositiveInfinity), ([double]::PositiveInfinity)))
    $form = @{ wide = $new.DesiredSize.Width; pad = $new.Padding; row = $new.Child }
    $new.Child = $null
    $script:forms[$slim] = $form
  }
  Set-Form $script:small
}

function Set-Form([bool]$small) {
  $script:small = $small
  $script:face.Padding = $script:forms[$small].pad
  $script:face.Child = $script:forms[$small].row
}

# where the taskbar's own buttons are, as Windows tells screen readers: the only way to know what room is left
function Get-Room($bar, $clockLeft) {
  if (([DateTime]::Now - $script:roomAt).TotalSeconds -lt 2) { return $script:room }
  $script:roomAt = [DateTime]::Now
  try {
    $button = New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ControlTypeProperty), ([Windows.Automation.ControlType]::Button)
    $room = @{ weather = $null; first = [int]::MaxValue; last = 0 }
    foreach ($e in [Windows.Automation.AutomationElement]::FromHandle($bar).FindAll([Windows.Automation.TreeScope]::Descendants, $button)) {
      $is = $e.Current
      $r = $is.BoundingRectangle
      if ($r.IsEmpty -or $is.ClassName -like 'SystemTray.*' -or $r.Left -ge $clockLeft) { continue }
      if ($is.AutomationId -eq 'WidgetsButton') { $room.weather = @([int]$r.Left, [int]$r.Right); continue }
      $room.first = [Math]::Min($room.first, [int]$r.Left); $room.last = [Math]::Max($room.last, [int]$r.Right)
    }
    $script:room = $room
  } catch { $script:room = $null } # no answer: beside the clock
  $script:room
}

# where to sit, and whether as the icon alone. The chosen side is kept for as long as the icon fits there:
# a change of scaling or one more app must not send the figures across the screen
function Get-Spot($room, $barLeft, $clockLeft, $wide, $slim, $place) {
  $gap = 6
  if (-not $room) { return @{ x = $clockLeft - $wide - $gap; small = $false; above = $false } }
  $from = $barLeft; $to = $clockLeft
  # the weather is at the far left, or by the clock when the taskbar's icons start at the left
  if ($room.weather) { if ($room.weather[1] -le $room.first) { $from = $room.weather[1] } else { $to = [Math]::Min($to, $room.weather[0]) } }
  foreach ($side in $(if ($place -eq 'right') { 'right', 'left' } else { 'left', 'right' })) {
    foreach ($small in $false, $true) {
      $w = if ($small) { $slim } else { $wide }
      $x = if ($side -eq 'left') { $from + $gap } else { $to - $w - $gap }
      if ($(if ($side -eq 'left') { $x + $w -le $room.first } else { $x -ge $room.last })) { return @{ x = $x; small = $small; above = $false } }
    }
  }
  # no room at all: just above the taskbar, never over its icons
  @{ x = $(if ($place -eq 'right') { $clockLeft - $slim - $gap } else { $barLeft + $gap }); small = $true; above = $true }
}

# Windows' scaling as the taskbar has it now; ours is fixed when we start
function Get-Scaling { try { [LimitRelayWin]::GetDpiForWindow([LimitRelayWin]::FindWindow('Shell_TrayWnd', $null)) } catch { 0 } }

# after a change of scaling we would be blurred and measure wrongly, so a fresh widget takes over
function Test-Scaling {
  $now = Get-Scaling
  if (-not $now -or -not $script:scaling -or $now -eq $script:scaling) { return $true }
  $script:pill.Visibility = 'Hidden'
  Hide-Panel
  if (([DateTime]::Now - $script:renewedAt).TotalSeconds -gt 40) { $script:renewedAt = [DateTime]::Now; [void](Start-Node 'widget restart') }
  $false
}

# over the taskbar; out of the way of anything filling the screen
function Move-Pill {
  if (-not $script:pillHandle) { return }
  $screenW = [LimitRelayWin]::GetSystemMetrics(0); $screenH = [LimitRelayWin]::GetSystemMetrics(1)
  $front = [LimitRelayWin]::GetForegroundWindow()
  if ($front -ne [IntPtr]::Zero -and -not [LimitRelayWin]::IsZoomed($front)) {
    $name = New-Object Text.StringBuilder 64
    [void][LimitRelayWin]::GetClassName($front, $name, 64)
    $r = New-Object 'LimitRelayWin+RECT'
    [void][LimitRelayWin]::GetWindowRect($front, [ref]$r)
    # the desktop, the taskbar and Windows' own overlays cover the screen without being "full screen"
    $windows = 'Progman', 'WorkerW', 'Shell_TrayWnd', 'Windows.UI.Core.CoreWindow', 'XamlExplorerHostIslandWindow'
    if ($name.ToString() -notin $windows -and $r.Left -le 0 -and $r.Top -le 0 -and $r.Right -ge $screenW -and $r.Bottom -ge $screenH) { $script:pill.Visibility = 'Hidden'; return }
  }
  $script:pill.Visibility = 'Visible'
  $mine = New-Object 'LimitRelayWin+RECT'
  [void][LimitRelayWin]::GetWindowRect($script:pillHandle, [ref]$mine)
  $w = $mine.Right - $mine.Left; $h = $mine.Bottom - $mine.Top
  $bar = [LimitRelayWin]::FindWindow('Shell_TrayWnd', $null)
  $b = New-Object 'LimitRelayWin+RECT'
  [void][LimitRelayWin]::GetWindowRect($bar, [ref]$b)
  $clock = [LimitRelayWin]::FindWindowEx($bar, [IntPtr]::Zero, 'TrayNotifyWnd', $null)
  $c = New-Object 'LimitRelayWin+RECT'
  $across = ($b.Right - $b.Left) -gt ($b.Bottom - $b.Top)
  $onScreen = $b.Top -lt ($screenH - 8) -and $b.Bottom -gt 8
  if ($bar -ne [IntPtr]::Zero -and $across -and $onScreen -and $clock -ne [IntPtr]::Zero -and [LimitRelayWin]::GetWindowRect($clock, [ref]$c)) {
    $scale = $screenW / [Windows.SystemParameters]::PrimaryScreenWidth
    $spot = Get-Spot (Get-Room $bar $c.Left) $b.Left $c.Left ([Math]::Ceiling($script:forms[$false].wide * $scale)) ([Math]::Ceiling($script:forms[$true].wide * $scale)) $(if ($script:v) { [string]$script:v.look.place })
    if ($spot.small -ne $script:small) { Set-Form $spot.small; $script:pill.UpdateLayout() }
    $x = [int]$spot.x
    $y = if ($spot.above) { $b.Top - $h } else { $b.Top + [int](($b.Bottom - $b.Top - $h) / 2) }
  } else {
    # a taskbar at the side or hidden away: sit in the corner of the desktop
    $area = [Windows.SystemParameters]::WorkArea
    $scale = $screenW / [Windows.SystemParameters]::PrimaryScreenWidth
    $x = [int]($area.Right * $scale) - $w - 8
    $y = [int]($area.Bottom * $scale) - $h - 8
  }
  # on top again each time: clicking the taskbar puts it in front of us
  [void][LimitRelayWin]::SetWindowPos($script:pillHandle, [IntPtr](-1), $x, $y, 0, 0, 0x0011)
}

# ---- showing it ----

# over the figures on the taskbar, and never off the screen
function Set-Place {
  $script:panel.UpdateLayout()
  $area = [Windows.SystemParameters]::WorkArea
  $wide = $script:panel.ActualWidth; $high = $script:panel.ActualHeight
  $scale = [LimitRelayWin]::GetSystemMetrics(0) / [Windows.SystemParameters]::PrimaryScreenWidth
  $mine = New-Object 'LimitRelayWin+RECT'
  [void][LimitRelayWin]::GetWindowRect($script:pillHandle, [ref]$mine)
  $middle = ($mine.Left + $mine.Right) / 2 / $scale
  $gap = $MARGIN - 6
  $script:panel.Left = [Math]::Max($area.Left - $gap, [Math]::Min($middle - $wide / 2, $area.Right - $wide + $gap))
  $script:panel.Top = if ($area.Top -gt 0) { $area.Top - $gap } else { [Math]::Max($area.Top - $gap, $area.Bottom - $high + $gap) }
}

# new figures wait while the wheel is turning
function Show-Fresh {
  if (([DateTime]::Now - $script:wheeled).TotalMilliseconds -lt 1200) { $script:late = $true } else { Show-Content }
}

function Show-Content {
  $script:late = $false
  # the row under the pointer stays lit
  $at = $script:current
  $content = New-Content
  $script:panel.Content = $content
  if ($script:panel.IsVisible) {
    Set-Place
    Add-Edge $content
    if ($at -ge 0) { Set-Light $at }
  }
}

# -Peek is for a resting pointer: the same drop-down, but what one is typing in keeps the keyboard
function Open-Panel([switch]$Peek) {
  $script:pages = @()
  $script:places = @{}
  $script:peek = [bool]$Peek
  $script:awaySince = $null
  $script:scrolled = 0
  $content = New-Content
  $script:panel.Content = $content
  $script:panel.ShowActivated = -not $Peek
  $script:panel.Show()
  Set-Place
  Add-Edge $content
  if ($Peek) { $script:away.Start() } else { Set-Front }
  if (([DateTime]::Now - $script:whoAt).TotalSeconds -gt 60) { Request-Who }
  Request-View -Again
}

function Set-Front {
  [void]$script:panel.Activate()
  [void][LimitRelayWin]::SetForegroundWindow((New-Object Windows.Interop.WindowInteropHelper $script:panel).Handle)
}

function Switch-Panel {
  $script:rest.Stop()
  # a click on the figures keeps open what the pointer had opened
  if ($script:panel.IsVisible -and $script:peek) { $script:peek = $false; Set-Front; return }
  if ($script:panel.IsVisible) { Hide-Panel; return }
  # the click that has just closed it, by taking the focus, must not open it again
  if (([DateTime]::Now - $script:closedAt).TotalMilliseconds -lt 300) { return }
  Open-Panel
}

# closes what the pointer opened once it has left; the moment's grace is for crossing the gap between the two
function Test-Away {
  if (-not $script:peek -or -not $script:panel.IsVisible) { $script:away.Stop(); return }
  if ($script:face.IsMouseOver -or $script:panel.IsMouseOver) { $script:awaySince = $null; return }
  if (-not $script:awaySince) { $script:awaySince = [DateTime]::Now }
  elseif (([DateTime]::Now - $script:awaySince).TotalMilliseconds -gt 400) { $script:away.Stop(); Hide-Panel }
}

function Invoke-Key($e) {
  $key = [string]$e.Key
  $shift = [bool]([Windows.Input.Keyboard]::Modifiers -band [Windows.Input.ModifierKeys]::Shift)
  $letter = if ($key -match '^[A-Z]$') { $key.ToLower() } elseif ($key -match '^(D|NumPad)(\d)$') { $Matches[2] } elseif ($key -eq 'OemComma') { ',' } else { '' }
  $e.Handled = $true
  if (($key -in 'Escape', 'Back', 'Left') -and $script:pages.Count) { Invoke-Choice @('back') }
  elseif ($key -eq 'Escape') { Hide-Panel }
  elseif ($key -in 'Up', 'Left' -or ($key -eq 'Tab' -and $shift)) { Set-Light $(if ($script:current -le 0) { $script:targets.Count - 1 } else { $script:current - 1 }) }
  elseif ($key -in 'Down', 'Right', 'Tab') { Set-Light ($script:current + 1) }
  elseif ($key -in 'Return', 'Space') { if ($script:current -ge 0) { Invoke-Choice $script:targets[$script:current].run } }
  elseif ($letter -eq 'q') { Invoke-Choice @('quit') }
  elseif ($letter -eq 'r') { Invoke-Choice @('refresh') }
  elseif ($letter -eq 'w') { Hide-Panel }
  else {
    $found = @($script:targets | Where-Object { $letter -and $_.key -eq $letter })[0]
    if ($found) { Invoke-Choice $found.run } else { $e.Handled = $false }
  }
}

function New-Window {
  $w = New-Object Windows.Window
  $w.WindowStyle = 'None'; $w.AllowsTransparency = $true; $w.Background = $CLEAR
  $w.ShowInTaskbar = $false; $w.Topmost = $true; $w.SizeToContent = 'WidthAndHeight'; $w.ResizeMode = 'NoResize'
  $w.FontFamily = New-Object Windows.Media.FontFamily 'Segoe UI'
  $w.UseLayoutRounding = $true
  [Windows.Media.TextOptions]::SetTextFormattingMode($w, 'Display')
  $w.Title = 'LimitRelay'
  $w
}

# ---- figures, asked for beside the window so that it never stands still while Node starts ----

# -Again: something was just changed, so an answer already on its way is out of date
function Request-View([switch]$Again) {
  # the program behind the figures is gone: say so rather than show old figures for ever (an update takes seconds)
  if (Test-Path -LiteralPath $Cli) { $script:goneAt = $null }
  elseif (-not $script:goneAt) { $script:goneAt = [DateTime]::Now; return }
  elseif (([DateTime]::Now - $script:goneAt).TotalMinutes -lt 3) { return }
  else {
    [void][Windows.MessageBox]::Show("LimitRelay's files are missing, so your limits cannot be read.`n`nInstall it again to repair it. Your settings and accounts are kept.`ngithub.com/wasiaxis/limitrelay/releases/latest", 'LimitRelay')
    [Environment]::Exit(0)
  }
  if ($script:asked) {
    if (-not $Again) { return }
    try { $script:asked.process.Kill() } catch { }
  }
  # an open drop-down asks for newer figures than the taskbar needs
  $p = Start-Node "widget data$(if ($script:panel.IsVisible) { ' --fresh' })" -Read
  $script:asked = @{ process = $p; words = $p.StandardOutput.ReadToEndAsync(); at = [DateTime]::Now }
  $script:wait.Start()
}

# asked apart from the figures, because it takes a second; looked at by the clock below
function Request-Who {
  if ($script:whoAsked) { return }
  $script:whoAt = [DateTime]::Now
  $p = Start-Node 'widget who' -Read
  $script:whoAsked = @{ process = $p; words = $p.StandardOutput.ReadToEndAsync() }
}

function Receive-Who {
  if (-not $script:whoAsked -or -not $script:whoAsked.words.IsCompleted) { return }
  $words = $script:whoAsked.words.Result
  $script:whoAsked = $null
  if (-not $words -or $words -eq $script:whoText) { return }
  try { $script:who = $words | ConvertFrom-Json } catch { return }
  $script:whoText = $words
  if ($script:panel.IsVisible) { Show-Fresh }
}

function Receive-View {
  if (-not $script:asked) { $script:wait.Stop(); return }
  if (-not $script:asked.words.IsCompleted) {
    if (([DateTime]::Now - $script:asked.at).TotalSeconds -gt 60) { try { $script:asked.process.Kill() } catch { } $script:asked = $null; $script:reading = $false }
    return
  }
  $words = $script:asked.words.Result
  $script:asked = $null
  $pressed = $script:reading
  $script:reading = $false
  $script:wait.Stop()
  $script:seen = Get-Figures
  # drawn again only when something differs
  if (-not $words -or $words -eq $script:shown) { if ($pressed -and $script:panel.IsVisible) { Show-Content }; return }
  try { $script:v = $words | ConvertFrom-Json } catch { return }
  $script:shown = $words
  Show-Pill
  if ($script:panel.IsVisible) { Show-Fresh }
  Show-UpdateCard
}

# ---- checking the design: draw both into PNG files and leave ----

function Save-Png($element, $file) {
  $element.Measure((New-Object Windows.Size ([double]::PositiveInfinity), ([double]::PositiveInfinity)))
  $element.Arrange((New-Object Windows.Rect $element.DesiredSize))
  $element.UpdateLayout()
  $size = $element.DesiredSize
  $bmp = New-Object Windows.Media.Imaging.RenderTargetBitmap ([int]($size.Width * 2)), ([int]($size.Height * 2)), 192, 192, ([Windows.Media.PixelFormats]::Pbgra32)
  $bmp.Render($element)
  $encoder = New-Object Windows.Media.Imaging.PngBitmapEncoder
  $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bmp))
  $out = [IO.File]::Create($file)
  $encoder.Save($out)
  $out.Close()
}

# -Fit "weatherLeft,weatherRight,first,last,clock,wide,slim,side" answers where the figures would sit
if ($Fit) {
  $f = $Fit.Split(',')
  $n = @($f[0..6] | ForEach-Object { [int]$_ })
  $spot = Get-Spot @{ weather = $(if ($n[1]) { @($n[0], $n[1]) }); first = $n[2]; last = $n[3] } 0 $n[4] $n[5] $n[6] $f[7]
  Write-Output "x=$($spot.x) small=$($spot.small) above=$($spot.above)"
  exit 0
}

if ($Once) {
  $script:v = if ($View) { Get-Content $View -Raw -Encoding UTF8 | ConvertFrom-Json } else { (& $Node $Cli widget data) -join '' | ConvertFrom-Json }
  if (-not $View) { $script:who = (& $Node $Cli widget who) -join '' | ConvertFrom-Json }
  # -Show customize, or choice:accent:Colour, or account:claude:work
  if ($Show) { $script:pages = @(, @($Show.Split(':'))) }
  # -Half terminal, -Layout wide, -Tall 600: as on a screen that high
  if ($Half) { $script:tab = $Half }
  if ($Layout) { $script:v.look.layout = $Layout }
  # -Roll: moved down, then drawn again as for new figures; says where it is then
  if ($Roll) {
    foreach ($again in 0, 1) {
      $c = New-Content
      $c.Measure((New-Object Windows.Size 900, 2000)); $c.Arrange((New-Object Windows.Rect 0, 0, $c.DesiredSize.Width, $c.DesiredSize.Height)); $c.UpdateLayout()
      if (-not $again) { $script:paper.ScrollToVerticalOffset(60); $c.UpdateLayout() }
    }
    Write-Output "rolled=$([int]$script:paper.VerticalOffset)"
    exit 0
  }
  $content = New-Content
  $drawn = "$([int](Get-Wide $script:cards))x$([int](Get-Height $script:cards))"
  $pill = New-Pill
  if ($Png) {
    $holder = New-Object Windows.Controls.Border
    $holder.Child = $content
    [Windows.Media.TextOptions]::SetTextFormattingMode($holder, 'Display')
    Save-Png $holder $Png
    if ($script:v.update) { Save-Png (New-UpdateCard) ($Png -replace '\.png$', '-update.png') }
    $strip = Box $pill $(if ((Get-Mode 'SystemUsesLightTheme') -eq 1) { Paint 238 238 238 } else { Paint 32 32 32 }) 0 4
    Save-Png $strip ($Png -replace '\.png$', '-taskbar.png')
    Save-Png (Box (New-Pill -Slim) $strip.Background 0 4) ($Png -replace '\.png$', '-icon.png')
  }
  $cards = @($script:v.items | Where-Object { $_ })
  $apps = @($script:v.desktop | Where-Object { $_ } | ForEach-Object { $_.id })
  if ($apps.Count) { $cards = @($cards | Where-Object { $_.id.Split('|')[0] -in $apps }) }
  Write-Output "cards=$($cards.Count) choices=$($script:targets.Count) size=$([int](Get-Wide $content))x$([int](Get-Height $content)) drawn=$drawn"
  exit 0
}

$script:scaling = Get-Scaling
$script:renewedAt = [DateTime]::MinValue
$script:app = New-Object Windows.Application
$script:app.ShutdownMode = 'OnExplicitShutdown'
# one choice that goes wrong is written down, not a reason to leave the taskbar
$script:app.Add_DispatcherUnhandledException({ param($s, $e) $e.Handled = $true; if ($Log) { "$($e.Exception.Message)" | Add-Content $Log } })
$script:panel = New-Window
# a click inside it, too, keeps it open
$script:panel.Add_Activated({ $script:peek = $false })
$script:rest = New-Object Windows.Threading.DispatcherTimer
$script:rest.Interval = [TimeSpan]::FromMilliseconds(350)
$script:rest.Add_Tick({ $script:rest.Stop(); if (-not $script:panel.IsVisible -and -not ($script:menu -and $script:menu.IsOpen)) { Open-Panel -Peek } })
$script:away = New-Object Windows.Threading.DispatcherTimer
$script:away.Interval = [TimeSpan]::FromMilliseconds(100)
$script:away.Add_Tick({ Test-Away })
$script:panel.Add_Deactivated({ if (-not ($script:menu -and $script:menu.IsOpen)) { Hide-Panel } })
$script:panel.Add_PreviewMouseWheel({ $script:wheeled = [DateTime]::Now })
$script:panel.Add_PreviewKeyDown({ param($s, $e) Invoke-Key $e })
$script:pill = New-Window
$script:pill.ShowActivated = $false
Show-Pill
$script:pill.Left = -2000; $script:pill.Top = -2000
$script:pill.Show()
$script:pillHandle = (New-Object Windows.Interop.WindowInteropHelper $script:pill).Handle
# a tool window that never takes the keyboard: no place in Alt+Tab, and typing stays where it was
$style = [LimitRelayWin]::GetWindowLong($script:pillHandle, -20)
[void][LimitRelayWin]::SetWindowLong($script:pillHandle, -20, ($style -bor 0x80 -bor 0x08000000))
Move-Pill

$folder = if ($env:LIMITRELAY_HOME) { $env:LIMITRELAY_HOME } else { Join-Path $HOME '.limitrelay' }
# what was chosen, and Windows' own mode: either one changing redraws at once
function Get-Stamp {
  $file = Join-Path $folder 'look.json'
  "$(Get-Mode 'AppsUseLightTheme') $(Get-Mode 'SystemUsesLightTheme') $(if (Test-Path $file) { (Get-Item $file).LastWriteTimeUtc.Ticks })"
}
# the files readings are written to: a new reply in a chat shows within a second
function Get-Figures {
  -join @(Get-ChildItem $folder -Filter *.json -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(claude.*|rows|antigravity|copilot|accounts|profiles)\.json$' } | ForEach-Object { "$($_.Name)$($_.LastWriteTimeUtc.Ticks)" })
}

# a limit started again since the figures were read
function Test-Turn {
  $script:v -and $script:v.turn -and ([DateTime]::UtcNow - [DateTime]'1970-01-01').TotalSeconds -gt [double]$script:v.turn
}

$script:wait = New-Object Windows.Threading.DispatcherTimer
$script:wait.Interval = [TimeSpan]::FromMilliseconds(100)
$script:wait.Add_Tick({ Receive-View })
$keep = New-Object Windows.Threading.DispatcherTimer
$keep.Interval = [TimeSpan]::FromMilliseconds(500)
$keep.Add_Tick({ if (Test-Scaling) { Move-Pill } })
$keep.Start()
$script:stamp = Get-Stamp
$script:seen = Get-Figures
$script:ticks = 0
$watch = New-Object Windows.Threading.DispatcherTimer
$watch.Interval = [TimeSpan]::FromSeconds(1)
$watch.Add_Tick({
  $script:ticks++
  if ($script:panel.IsVisible) { Update-Clock }
  if ($script:late -and $script:panel.IsVisible) { Show-Fresh }
  if ($script:panel.IsVisible -and $script:counting -and $script:v.focus) { $script:counting.Text = Say-Left $script:v.focus }
  Receive-Who
  # the Start menu asked for the panel to be seen
  $asked = Join-Path $folder 'widget.show'
  if (Test-Path $asked) { Remove-Item $asked -Force; if (-not $script:panel.IsVisible) { $script:closedAt = [DateTime]::MinValue; Switch-Panel } }
  $now = Get-Stamp
  # at once when a choice or a reading changes; every few seconds while open, and every half minute
  if ($now -ne $script:stamp -or (Get-Figures) -ne $script:seen -or (Test-Turn) -or ($script:panel.IsVisible -and $script:ticks % 5 -eq 0) -or $script:ticks % 30 -eq 0) {
    if ($now -ne $script:stamp) { $script:stamp = $now; $script:shown = '' }
    Request-View
  }
})
$watch.Start()
Request-View
Request-Who
if ($Ready) { Set-Content $Ready $PID }
[void]$script:app.Run()
