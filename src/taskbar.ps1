# LimitRelay on the Windows taskbar: the figures sit beside the clock, and a click opens the same panel macOS has.
# Windows has no way to put words inside the taskbar, so a small window of our own is kept over it.
# ASCII only: Windows PowerShell reads a script without a byte order mark in the local code page.
param([Parameter(Mandatory)][string]$Node, [Parameter(Mandatory)][string]$Cli, [switch]$Once, [string]$Png, [string]$View, [string]$Ready, [string]$Log)
trap { if ($Log) { "$_`n$($_.ScriptStackTrace)" | Set-Content $Log }; exit 1 }
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Xaml
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class LimitRelayWin {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder name, int max);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int index);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int index, int value);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
}
'@

$script:v = $null
$script:tab = 'desktop'
$script:shownAt = [DateTime]::MinValue

function Get-Mode($name) { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -ErrorAction SilentlyContinue).$name }

function Paint($r, $g, $b, $a = 255) { New-Object Windows.Media.SolidColorBrush ([Windows.Media.Color]::FromArgb($a, $r, $g, $b)) }

function Set-Palette {
  $choice = if ($script:v) { $script:v.look.theme } else { 'system' }
  $light = ($choice -eq 'light') -or (($choice -ne 'dark') -and ((Get-Mode 'AppsUseLightTheme') -ne 0))
  $rgb = if ($script:v -and $script:v.look.rgb) { $script:v.look.rgb } else { @(30, 158, 98) }
  $script:light = $light
  $script:rgb = $rgb
  if ($light) {
    $script:P = @{ back = (Paint 246 247 249); tile = (Paint 255 255 255); edge = (Paint 222 225 231); ink = (Paint 24 27 34); soft = (Paint 72 78 92); faint = (Paint 108 114 128); track = (Paint 218 221 228); ok = (Paint 17 128 68); warn = (Paint 166 92 0); crit = (Paint 196 34 34) }
  } else {
    $script:P = @{ back = (Paint 28 28 31); tile = (Paint 42 42 46); edge = (Paint 58 58 64); ink = (Paint 242 243 246); soft = (Paint 170 174 184); faint = (Paint 128 132 144); track = (Paint 66 68 76); ok = (Paint 52 199 100); warn = (Paint 250 168 40); crit = (Paint 255 98 98) }
  }
  $script:P.accent = Paint $rgb[0] $rgb[1] $rgb[2]
  $script:P.wash = Paint $rgb[0] $rgb[1] $rgb[2] 56
}

$brands = @{ claude = @(217, 119, 87); codex = @(16, 163, 127); antigravity = @(86, 120, 246); copilot = @(137, 87, 229); deepseek = @(77, 107, 254); opencode = @(96, 104, 122) }
$marks = @{ claude = 'Cl'; codex = 'GP'; antigravity = 'Ag'; copilot = 'Cp'; deepseek = 'Ds'; opencode = 'Oc' }

# ---- small building blocks ----

function Thick($l, $t = $l, $r = $l, $b = $t) { New-Object Windows.Thickness $l, $t, $r, $b }

function Text($words, $size = 12, $brush = $script:P.ink, $weight = 'Normal') {
  $t = New-Object Windows.Controls.TextBlock
  $t.Text = [string]$words; $t.FontSize = $size; $t.Foreground = $brush; $t.FontWeight = $weight
  $t.TextTrimming = 'CharacterEllipsis'; $t.VerticalAlignment = 'Center'
  $t
}

function Box($child, $fill, $radius = 10, $pad = 0) {
  $b = New-Object Windows.Controls.Border
  $b.Background = $fill; $b.CornerRadius = New-Object Windows.CornerRadius $radius; $b.Padding = Thick $pad
  if ($child) { $b.Child = $child }
  $b
}

function Stack($way = 'Vertical') { $s = New-Object Windows.Controls.StackPanel; $s.Orientation = $way; $s }

function Even($columns) { $g = New-Object Windows.Controls.Primitives.UniformGrid; $g.Columns = [Math]::Max(1, $columns); $g }

# a row: the named column takes what is left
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

# whatever can be chosen: a hand, a light under the pointer, and Enter or Space from the keyboard
function Press($box, $what, $hover = $script:P.wash) {
  $box.Cursor = [Windows.Input.Cursors]::Hand
  $box.Focusable = $true
  $box.Tag = @{ what = $what; fill = $box.Background; hover = $hover }
  $box.Add_MouseEnter({ param($s) $s.Background = $s.Tag.hover })
  $box.Add_MouseLeave({ param($s) $s.Background = $s.Tag.fill })
  $box.Add_GotKeyboardFocus({ param($s) $s.Background = $s.Tag.hover })
  $box.Add_LostKeyboardFocus({ param($s) $s.Background = $s.Tag.fill })
  $box.Add_MouseLeftButtonUp({ param($s, $e) $e.Handled = $true; Invoke-Choice $s.Tag.what $s })
  $box.Add_KeyDown({ param($s, $e) if ($e.Key -eq 'Return' -or $e.Key -eq 'Space') { $e.Handled = $true; Invoke-Choice $s.Tag.what $s } })
  $box
}

function Badge($provider, $name, $size = 22) {
  $c = $brands[$provider]; if (-not $c) { $c = @(120, 120, 130) }
  $mark = $marks[$provider]; if (-not $mark) { $mark = ([string]$name).Substring(0, 2) }
  $t = Text $mark ($size * 0.48) (Paint 255 255 255) 'Bold'
  $t.HorizontalAlignment = 'Center'
  $b = Box $t (Paint $c[0] $c[1] $c[2]) ($size * 0.28)
  $b.Width = $size; $b.Height = $size
  $b
}

function Meter($left, $level, $high = 6) {
  $g = New-Object Windows.Controls.Grid
  $g.Height = $high; $g.VerticalAlignment = 'Center'
  $full = [Math]::Max(0, [Math]::Min(100, [double]$left))
  foreach ($part in $full, (100 - $full)) {
    $c = New-Object Windows.Controls.ColumnDefinition
    $c.Width = New-Object Windows.GridLength $part, 'Star'
    $g.ColumnDefinitions.Add($c)
  }
  $back = Box $null $script:P.track ($high / 2)
  [Windows.Controls.Grid]::SetColumnSpan($back, 2); [void]$g.Children.Add($back)
  if ($full -gt 0) { [void]$g.Children.Add((Box $null $script:P[$level] ($high / 2))) }
  $g
}

# a dial with the figure in the middle
function Dial($left, $level, $size = 56, $line = 6) {
  $g = New-Object Windows.Controls.Grid
  $g.Width = $size; $g.Height = $size
  $back = New-Object Windows.Shapes.Ellipse
  $back.Stroke = $script:P.track; $back.StrokeThickness = $line
  [void]$g.Children.Add($back)
  $to = [Math]::Max(0, [Math]::Min(99.9, [double]$left)) * 3.6 * [Math]::PI / 180
  if ($left -gt 0) {
    $r = ($size - $line) / 2; $mid = $size / 2
    $figure = New-Object Windows.Media.PathFigure
    $figure.StartPoint = New-Object Windows.Point $mid, ($mid - $r)
    $arc = New-Object Windows.Media.ArcSegment
    $arc.Point = New-Object Windows.Point ($mid + $r * [Math]::Sin($to)), ($mid - $r * [Math]::Cos($to))
    $arc.Size = New-Object Windows.Size $r, $r
    $arc.IsLargeArc = $to -gt [Math]::PI
    $arc.SweepDirection = 'Clockwise'
    $figure.Segments.Add($arc)
    $geometry = New-Object Windows.Media.PathGeometry
    $geometry.Figures.Add($figure)
    $path = New-Object Windows.Shapes.Path
    $path.Data = $geometry; $path.Stroke = $script:P[$level]; $path.StrokeThickness = $line
    $path.StrokeStartLineCap = 'Round'; $path.StrokeEndLineCap = 'Round'
    [void]$g.Children.Add($path)
  }
  $t = Text $(if ($null -eq $left) { '-' } else { [string]$left }) ($size * 0.27) $script:P.ink 'Bold'
  $t.HorizontalAlignment = 'Center'
  [void]$g.Children.Add($t)
  $g
}

# ---- what is chosen ----

function Invoke-Node($words) { Start-Process -FilePath $Node -ArgumentList "`"$Cli`" $words" -WindowStyle Hidden }
function Invoke-Terminal($words) { Start-Process powershell -ArgumentList '-NoExit', '-Command', "& '$Node' '$Cli' $words" }

function Invoke-Choice($what, $from) {
  switch ($what[0]) {
    'tab' { $script:tab = $what[1]; Show-Content }
    'visit' { $script:panel.Hide(); Start-Process $what[1] }
    'behind' { $script:panel.Hide(); Invoke-Node "widget $($what[1])" }
    'terminal' { $script:panel.Hide(); Invoke-Terminal $what[1] }
    'use' { Invoke-Node "use $($what[1])"; Request-View }
    'settings' { $script:menu.PlacementTarget = $from; $script:menu.IsOpen = $true }
    'refresh' { Request-View }
    'login' { Invoke-Node "widget $(if ($script:v.atLogin) { 'logout' } else { 'login' })"; Request-View }
    'quit' { $script:pill.Close(); $script:panel.Close(); $script:app.Shutdown() }
  }
}

function Set-Menu {
  $script:menu = New-Object Windows.Controls.ContextMenu
  $rows = @()
  if ($script:v -and $script:v.update) { $rows += , @("Update to $($script:v.update)", @('terminal', 'update')) }
  $rows += , @('Refresh', @('refresh'))
  $rows += , @($(if ($script:v.atLogin) { 'Stop starting at login' } else { 'Start at login' }), @('login'))
  $rows += , @('Terminal accounts...', @('behind', 'manage'))
  if ($script:v.desktop) { $rows += , @('Desktop apps...', @('behind', 'apps')) }
  $rows += , @('Customize...', @('behind', 'customize'))
  $rows += , @('Quit', @('quit'))
  foreach ($r in $rows) {
    $item = New-Object Windows.Controls.MenuItem
    $item.Header = $r[0]; $item.Tag = $r[1]
    $item.Add_Click({ param($s) Invoke-Choice $s.Tag $s })
    [void]$script:menu.Items.Add($item)
  }
}

# ---- the usage cards ----

function Card($i, $layout) {
  if ($layout -in 'compact', 'mini') {
    $meter = Meter $i.left $i.level
    $meter.Margin = Thick 8 0 8 0
    $figure = Text "$($i.left)%" 13 $script:P[$i.level] 'Bold'
    $figure.HorizontalAlignment = 'Right'
    $name = Text $i.name 12 $script:P.ink 'SemiBold'
    $name.Margin = Thick 8 0 0 0
    $inside = Row @('auto', '*', '70', '46') @((Badge $i.provider $i.name 18), $name, $meter, $figure)
  } elseif ($layout -in 'tiles', 'rings') {
    $inside = Stack
    $reset = @($i.windows | Where-Object { $_.left -eq $i.left })[0].resets
    if ($layout -eq 'rings') {
      [void]$inside.Children.Add((Dial $i.left $i.level 64 7))
      $name = Text $i.name 11 $script:P.ink 'SemiBold'
      $name.HorizontalAlignment = 'Center'; $name.Margin = Thick 0 6 0 0
      [void]$inside.Children.Add($name)
    } else {
      $name = Text $i.name 12 $script:P.ink 'SemiBold'
      $name.Margin = Thick 8 0 0 0
      [void]$inside.Children.Add((Row @('auto', '*') @((Badge $i.provider $i.name 20), $name)))
      [void]$inside.Children.Add((Row @('*', 'auto') @((Text "$($i.left)%" 22 $script:P[$i.level] 'Bold'), (Text $reset 10 $script:P.faint))))
      [void]$inside.Children.Add((Meter $i.left $i.level))
    }
  } else {
    $inside = Stack
    $name = Text $i.name 13 $script:P.ink 'SemiBold'
    $name.Margin = Thick 8 0 6 0
    [void]$inside.Children.Add((Row @('auto', '*', 'auto') @((Badge $i.provider $i.name), $name, (Text "$($i.left)%" 18 $script:P[$i.level] 'Bold'))))
    foreach ($w in @($i.windows)) {
      $note = if ($w.out) { Text "out in $($w.out)" 10 $script:P.warn 'SemiBold' } else { Text $w.resets 10 $script:P.faint }
      $note.HorizontalAlignment = 'Right'
      $meter = Meter $w.left $w.level
      $meter.Margin = Thick 0 0 8 0
      $line = Row @('54', '*', '40', '74') @((Text $w.tag 11 $script:P.soft), $meter, (Text "$($w.left)%" 11 $script:P.ink 'SemiBold'), $note)
      $line.Margin = Thick 30 5 0 0
      [void]$inside.Children.Add($line)
    }
  }
  $box = Box $inside $script:P.tile 10 8
  $box.Margin = Thick 3; $box.BorderThickness = Thick 1; $box.BorderBrush = $script:P.edge
  if ($i.old) { $box.ToolTip = "read $($i.old)" }
  $box
}

# ---- accounts: desktop windows or terminal logins ----

function Get-Lists {
  $desktop = @(foreach ($a in @($script:v.desktop | Where-Object { $_ })) {
    @{ id = $a.id; title = $a.title; chips = @(foreach ($p in @($a.profiles)) { @{ words = $p.label; on = [bool]$p.open; mark = $(if ($p.open) { 0x25CF } elseif ($p.ready) { 0x2713 } else { 0x25CB }); run = @('behind', "app $($a.id) $($p.name)") } }) }
  })
  $terminal = @(foreach ($a in @($script:v.accounts | Where-Object { $_ })) {
    $names = @($a.names); $labels = @($a.labels)
    @{ id = $a.tool; title = $(if ($a.tool -eq 'codex') { 'ChatGPT' } else { 'Claude' }); chips = @(for ($n = 0; $n -lt $names.Count; $n++) { @{ words = $labels[$n]; on = $names[$n] -eq $a.selected; mark = $(if ($names[$n] -eq $a.selected) { 0x25CF } else { 0 }); run = @('use', "$($a.tool) $($names[$n])") } }) }
  })
  $terminal += @(foreach ($p in @($script:v.profiles | Where-Object { $_ })) {
    @{ id = $p.tool; title = $p.title; chips = @(foreach ($n in @($p.names)) { @{ words = $(if ($n -eq 'main') { 'usual' } else { $n }); on = $false; mark = 0; run = @('behind', "profile $($p.tool) $n open") } }) }
  })
  @{ desktop = $desktop; terminal = $terminal }
}

function Switcher($tabs) {
  $row = Even $tabs.Count
  foreach ($k in $tabs) {
    $on = $k -eq $script:tab
    $t = Text $(if ($k -eq 'desktop') { 'Desktop apps' } else { 'Terminal' }) 12 $(if ($on) { $script:P.ink } else { $script:P.soft }) $(if ($on) { 'SemiBold' } else { 'Normal' })
    $t.HorizontalAlignment = 'Center'
    $half = Box $t $(if ($on) { $script:P.wash } else { Paint 0 0 0 0 }) 12 4
    [void]$row.Children.Add((Press $half @('tab', $k)))
  }
  $all = Box $row $script:P.track 14 2
  $all.Margin = Thick 3 6 3 6
  $all
}

function Accounts-Card($list) {
  $inside = Stack
  $title = Text $(if ($script:tab -eq 'desktop') { 'Desktop apps' } else { 'Terminal accounts' }) 11 $script:P.faint 'SemiBold'
  $manage = Box (Text 'Manage  >' 11 $script:P.soft 'SemiBold') (Paint 0 0 0 0) 8 4
  [void]$inside.Children.Add((Row @('*', 'auto') @($title, (Press $manage @('behind', $(if ($script:tab -eq 'desktop') { 'apps' } else { 'manage' }))))))
  foreach ($a in $list) {
    $chips = Even ([Math]::Max(2, [Math]::Min(3, $a.chips.Count)))
    foreach ($c in $a.chips) {
      $mark = if ($c.mark) { "$([char]$c.mark) " } else { '' }
      $t = Text "$mark$($c.words)" 11 $(if ($c.on) { $script:P.accent } else { $script:P.ink }) 'SemiBold'
      $t.HorizontalAlignment = 'Center'
      $chip = Box $t $(if ($c.on) { $script:P.wash } else { $script:P.back }) 13 5
      $chip.Margin = Thick 3; $chip.BorderThickness = Thick 1
      $chip.BorderBrush = if ($c.on) { $script:P.accent } else { $script:P.edge }
      [void]$chips.Children.Add((Press $chip $c.run))
    }
    $name = Text $a.title 12 $script:P.ink 'SemiBold'
    $name.Margin = Thick 8 0 0 0
    [void]$inside.Children.Add((Row @('auto', '84', '*') @((Badge $a.id $a.title 20), $name, $chips)))
  }
  $legend = if ($script:tab -eq 'desktop') { "$([char]0x25CF) open    $([char]0x2713) signed in    $([char]0x25CB) not yet" } else { "$([char]0x25CF) used for new windows    click to switch or open" }
  $l = Text $legend 10 $script:P.faint
  $l.Margin = Thick 2 6 0 0
  [void]$inside.Children.Add($l)
  $box = Box $inside $script:P.tile 12 10
  $box.Margin = Thick 3 6 3 3; $box.BorderThickness = Thick 1; $box.BorderBrush = $script:P.edge
  $box
}

# ---- buttons with an icon from Windows' own symbol font ----

function Tile($code, $words, $colour, $what) {
  $s = Stack
  $g = Text ([string][char]$code) 16 $colour
  $g.FontFamily = New-Object Windows.Media.FontFamily 'Segoe MDL2 Assets'
  $g.HorizontalAlignment = 'Center'
  $t = Text $words 11 $script:P.ink 'SemiBold'
  $t.HorizontalAlignment = 'Center'; $t.Margin = Thick 0 4 0 0
  [void]$s.Children.Add($g); [void]$s.Children.Add($t)
  $b = Box $s $script:P.tile 10 8
  $b.Margin = Thick 3; $b.BorderThickness = Thick 1; $b.BorderBrush = $script:P.edge
  Press $b $what
}

# ---- the panel ----

function New-Content {
  Set-Palette
  Set-Menu
  $v = $script:v
  $all = @($v.items | Where-Object { $_ })
  $layout = if ($v) { [string]$v.look.layout } else { 'tall' }
  $lists = Get-Lists
  $tabs = @('desktop', 'terminal' | Where-Object { @($lists[$_]).Count })
  if ($tabs.Count -and $script:tab -notin $tabs) { $script:tab = $tabs[0] }
  # Copilot and DeepSeek have no desktop app, so they belong to the terminal only
  $apps = @($v.desktop | ForEach-Object { $_.id })
  $items = if ($tabs.Count -and $script:tab -eq 'desktop') { @($all | Where-Object { $_.id.Split('|')[0] -in $apps }) } else { $all }
  $halves = $layout -in 'tiles', 'rings'
  $columns = if ($halves) { 2 } elseif ($layout -eq 'wide' -or ($layout -ne 'mini' -and $all.Count -gt 6)) { 2 } else { 1 }
  $wide = if ($halves) { 360 } else { 360 * $columns }

  $page = Stack
  $page.Width = $wide

  $head = Stack
  [void]$head.Children.Add((Text 'LimitRelay' 17 $script:P.ink 'Bold'))
  $summary = Text $(if ($v) { $v.summary } else { 'Reading your limits...' }) 11 $script:P.soft
  [void]$head.Children.Add($summary)
  $head.Margin = Thick 10 0 8 0; $head.VerticalAlignment = 'Center'
  $dir = Text $(if ($v.look.figures -eq 'left') { 'left' } else { 'used' }) 11 $script:P.faint
  $dir.VerticalAlignment = 'Top'
  $top = Row @('auto', '*', 'auto') @((Dial $v.left $(if ($v) { $v.level } else { 'ok' }) 48 5), $head, $dir)
  $top.Margin = Thick 4 2 4 4
  [void]$page.Children.Add($top)

  if ($v.update) {
    $u = Box (Text "Update to $($v.update)" 12 $script:P.ok 'Bold') $script:P.tile 10 8
    $u.Margin = Thick 3
    [void]$page.Children.Add((Press $u @('terminal', 'update')))
  }
  foreach ($p in @($v.problems | Where-Object { $_ })) {
    $b = Box (Text "$($p.name): $($p.text)" 11 $script:P.crit 'SemiBold') $script:P.tile 10 8
    $b.Margin = Thick 3
    [void]$page.Children.Add((Press $b @('visit', $p.url)))
  }
  if ($tabs.Count -gt 1) { [void]$page.Children.Add((Switcher $tabs)) }

  $cards = Even $columns
  foreach ($i in $items) { $c = Card $i $layout; $c.VerticalAlignment = 'Top'; [void]$cards.Children.Add($c) }
  [void]$page.Children.Add($cards)
  if ($tabs.Count) { [void]$page.Children.Add((Accounts-Card @($lists[$script:tab]))) }

  $actions = @()
  if ($v.best) { $actions += , @(0xE768, 'Start', @('terminal', 'go')) }
  $actions += , @(0xE8A7, 'Open', @('terminal', ''))
  $actions += , @(0xE716, 'Accounts', @('behind', $(if ($script:tab -eq 'desktop' -and $v.desktop) { 'apps' } else { 'manage' })))
  $actions += , @(0xE790, 'Style', @('behind', 'customize'))
  $actions += , @(0xE713, 'Settings', @('settings'))
  $row = Even $actions.Count
  foreach ($a in $actions) { [void]$row.Children.Add((Tile $a[0] $a[1] $script:P.accent $a[2])) }
  $row.Margin = Thick 0 6 0 0
  [void]$page.Children.Add($row)

  if ($v.look.links -eq 'shown' -and $layout -ne 'mini') {
    $links = Even 4
    [void]$links.Children.Add((Tile 0xEB52 'Support' (Paint 235 72 140) @('visit', $v.links.support)))
    [void]$links.Children.Add((Tile 0xE735 'Star' (Paint 214 150 0) @('visit', $v.links.star)))
    [void]$links.Children.Add((Tile 0xE774 $v.owner (Paint 40 110 225) @('visit', $v.links.site)))
    [void]$links.Children.Add((Tile 0xE8BD 'WhatsApp' (Paint 30 160 85) @('visit', $v.links.whatsapp)))
    [void]$page.Children.Add($links)
  }
  if ($v.credit) {
    $foot = Text $v.credit 10 $script:P.faint
    $foot.HorizontalAlignment = 'Center'; $foot.Margin = Thick 0 6 0 0
    [void]$page.Children.Add($foot)
  }

  $scroll = New-Object Windows.Controls.ScrollViewer
  $scroll.VerticalScrollBarVisibility = 'Auto'
  $scroll.MaxHeight = [Windows.SystemParameters]::WorkArea.Height - 40
  $scroll.Content = $page
  $card = Box $scroll $script:P.back 14 10
  $card.BorderThickness = Thick 1; $card.BorderBrush = $script:P.edge
  $script:count = $items.Count
  $card
}

# ---- the figures on the taskbar ----

function New-Pill {
  Set-Palette
  # its words follow the taskbar's own colour, which Windows sets apart from the colour of apps
  $dark = (Get-Mode 'SystemUsesLightTheme') -ne 1
  $ink = if ($dark) { Paint 255 255 255 } else { Paint 20 22 28 }
  $level = if ($dark) { @{ ok = (Paint 74 222 128); warn = (Paint 251 191 36); crit = (Paint 255 112 112) } } else { @{ ok = (Paint 17 128 68); warn = (Paint 166 92 0); crit = (Paint 196 34 34) } }
  $v = $script:v
  $row = Stack 'Horizontal'
  if ($v -and $v.bar) { [void]$row.Children.Add((Badge $v.bar.provider $v.bar.name 20)) }
  $limits = @(if ($v -and $v.bar) { $v.bar.limits })
  if (-not $limits.Count) {
    $t = Text 'LimitRelay' 12 $ink 'SemiBold'
    $t.Margin = Thick 6 0 0 0
    [void]$row.Children.Add($t)
  }
  foreach ($w in ($limits | Select-Object -First 2)) {
    $s = Stack
    $s.Margin = Thick 8 0 0 0; $s.VerticalAlignment = 'Center'
    $words = Stack 'Horizontal'
    [void]$words.Children.Add((Text "$($w.short) " 11 $ink))
    [void]$words.Children.Add((Text "$($w.left)%" 12 $level[$w.level] 'Bold'))
    [void]$s.Children.Add($words)
    $m = Meter $w.left $w.level 3
    $m.Margin = Thick 0 1 0 0
    [void]$s.Children.Add($m)
    [void]$row.Children.Add($s)
  }
  if ($v -and $v.update) { $u = Text ([string][char]0x2B06) 12 $level.ok 'Bold'; $u.Margin = Thick 8 0 0 0; [void]$row.Children.Add($u) }
  # all but invisible, not fully: a see-through window takes no clicks
  $b = Box $row (Paint 128 128 128 1) 6 8
  $b.Height = 36
  $b.Tag = @{ fill = $b.Background; hover = (Paint 128 128 128 48) }
  $b
}

function Show-Pill {
  $b = New-Pill
  $b.Cursor = [Windows.Input.Cursors]::Hand
  $b.Add_MouseEnter({ param($s) $s.Background = $s.Tag.hover })
  $b.Add_MouseLeave({ param($s) $s.Background = $s.Tag.fill })
  $b.Add_MouseLeftButtonUp({ Switch-Panel })
  $b.Add_MouseRightButtonUp({ param($s) $script:menu.PlacementTarget = $s; $script:menu.IsOpen = $true })
  $script:pill.Content = $b
  if ($script:v) { $script:pill.ToolTip = $script:v.title }
}

# beside the clock, over the taskbar; out of the way of anything filling the screen
function Move-Pill {
  if (-not $script:pillHandle) { return }
  $screenW = [LimitRelayWin]::GetSystemMetrics(0); $screenH = [LimitRelayWin]::GetSystemMetrics(1)
  $front = [LimitRelayWin]::GetForegroundWindow()
  if ($front -ne [IntPtr]::Zero) {
    $name = New-Object Text.StringBuilder 64
    [void][LimitRelayWin]::GetClassName($front, $name, 64)
    $r = New-Object 'LimitRelayWin+RECT'
    [void][LimitRelayWin]::GetWindowRect($front, [ref]$r)
    if ($name.ToString() -notin 'Progman', 'WorkerW', 'Shell_TrayWnd' -and $r.Left -le 0 -and $r.Top -le 0 -and $r.Right -ge $screenW -and $r.Bottom -ge $screenH) { $script:pill.Visibility = 'Hidden'; return }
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
    $x = $c.Left - $w - 6
    $y = $b.Top + [int](($b.Bottom - $b.Top - $h) / 2)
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

function Set-Place {
  $script:panel.UpdateLayout()
  $area = [Windows.SystemParameters]::WorkArea
  $script:panel.Left = $area.Right - $script:panel.ActualWidth - 4
  $script:panel.Top = if ($area.Top -gt 0) { $area.Top + 4 } else { $area.Bottom - $script:panel.ActualHeight - 4 }
}

function Show-Content {
  $script:panel.Content = New-Content
  if ($script:panel.IsVisible) { Set-Place }
}

function Switch-Panel {
  if ($script:panel.IsVisible) { $script:panel.Hide(); return }
  Show-Content
  $script:panel.Show()
  Set-Place
  [void]$script:panel.Activate()
  [void][LimitRelayWin]::SetForegroundWindow((New-Object Windows.Interop.WindowInteropHelper $script:panel).Handle)
  Request-View
}

function New-Window {
  $w = New-Object Windows.Window
  $w.WindowStyle = 'None'; $w.AllowsTransparency = $true; $w.Background = Paint 0 0 0 0
  $w.ShowInTaskbar = $false; $w.Topmost = $true; $w.SizeToContent = 'WidthAndHeight'; $w.ResizeMode = 'NoResize'
  $w.FontFamily = New-Object Windows.Media.FontFamily 'Segoe UI'
  $w.Title = 'LimitRelay'
  $w
}

# figures are asked for beside the window, so that it never stands still while Node starts
function Request-View {
  if ($script:asked) { return }
  $start = New-Object Diagnostics.ProcessStartInfo $Node, "`"$Cli`" widget data"
  $start.UseShellExecute = $false; $start.CreateNoWindow = $true; $start.RedirectStandardOutput = $true
  $start.StandardOutputEncoding = [Text.Encoding]::UTF8
  $p = [Diagnostics.Process]::Start($start)
  $script:asked = @{ process = $p; words = $p.StandardOutput.ReadToEndAsync(); at = [DateTime]::Now }
  $script:wait.Start()
}

function Receive-View {
  if (-not $script:asked) { $script:wait.Stop(); return }
  if (-not $script:asked.words.IsCompleted) {
    if (([DateTime]::Now - $script:asked.at).TotalSeconds -gt 60) { try { $script:asked.process.Kill() } catch { } $script:asked = $null }
    return
  }
  $words = $script:asked.words.Result
  $script:asked = $null
  $script:wait.Stop()
  if (-not $words) { return }
  try { $script:v = $words | ConvertFrom-Json } catch { return }
  Show-Pill
  if ($script:panel.IsVisible) { Show-Content }
}

# ---- checking the design: draw both into PNG files and leave ----

function Save-Png($element, $file) {
  $element.Measure((New-Object Windows.Size ([double]::PositiveInfinity), ([double]::PositiveInfinity)))
  $element.Arrange((New-Object Windows.Rect $element.DesiredSize))
  $element.UpdateLayout()
  $bmp = New-Object Windows.Media.Imaging.RenderTargetBitmap ([int]($element.ActualWidth * 2)), ([int]($element.ActualHeight * 2)), 192, 192, ([Windows.Media.PixelFormats]::Pbgra32)
  $bmp.Render($element)
  $png = New-Object Windows.Media.Imaging.PngBitmapEncoder
  $png.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bmp))
  $out = [IO.File]::Create($file)
  $png.Save($out)
  $out.Close()
}

if ($Once) {
  $script:v = if ($View) { Get-Content $View -Raw -Encoding UTF8 | ConvertFrom-Json } else { (& $Node $Cli widget data) -join '' | ConvertFrom-Json }
  $content = New-Content
  $pill = New-Pill
  if ($Png) {
    Save-Png $content $Png
    $strip = Box $pill $(if ((Get-Mode 'SystemUsesLightTheme') -eq 1) { Paint 238 238 238 } else { Paint 32 32 32 }) 0 4
    Save-Png $strip ($Png -replace '\.png$', '-taskbar.png')
  }
  Write-Output "cards=$script:count"
  exit 0
}

$script:app = New-Object Windows.Application
$script:app.ShutdownMode = 'OnExplicitShutdown'
$script:panel = New-Window
$script:panel.Add_Deactivated({ if (-not ($script:menu -and $script:menu.IsOpen)) { $script:panel.Hide() } })
$script:panel.Add_PreviewKeyDown({ param($s, $e) if ($e.Key -eq 'Escape') { $script:panel.Hide() } })
$script:pill = New-Window
$script:pill.ShowActivated = $false
Set-Menu
Show-Pill
$script:pill.Left = -2000; $script:pill.Top = -2000
$script:pill.Show()
$script:pillHandle = (New-Object Windows.Interop.WindowInteropHelper $script:pill).Handle
# a tool window that never takes the keyboard: no place in Alt+Tab, and typing stays where it was
$style = [LimitRelayWin]::GetWindowLong($script:pillHandle, -20)
[void][LimitRelayWin]::SetWindowLong($script:pillHandle, -20, ($style -bor 0x80 -bor 0x08000000))
Move-Pill

$script:wait = New-Object Windows.Threading.DispatcherTimer
$script:wait.Interval = [TimeSpan]::FromMilliseconds(100)
$script:wait.Add_Tick({ Receive-View })
$keep = New-Object Windows.Threading.DispatcherTimer
$keep.Interval = [TimeSpan]::FromMilliseconds(500)
$keep.Add_Tick({ Move-Pill })
$keep.Start()
# new figures every half minute; a choice made in Customize or a change of Windows mode at once
$lookFile = Join-Path $(if ($env:LIMITRELAY_HOME) { $env:LIMITRELAY_HOME } else { Join-Path $HOME '.limitrelay' }) 'look.json'
function Stamp { "$(Get-Mode 'AppsUseLightTheme') $(Get-Mode 'SystemUsesLightTheme') $(if (Test-Path $lookFile) { (Get-Item $lookFile).LastWriteTimeUtc.Ticks })" }
$script:stamp = Stamp
$script:ticks = 0
$watch = New-Object Windows.Threading.DispatcherTimer
$watch.Interval = [TimeSpan]::FromSeconds(1)
$watch.Add_Tick({
  $script:ticks++
  $now = Stamp
  if ($now -ne $script:stamp -or $script:ticks % 30 -eq 0) { $script:stamp = $now; Request-View }
})
$watch.Start()
Request-View
if ($Ready) { Set-Content $Ready $PID }
[void]$script:app.Run()
