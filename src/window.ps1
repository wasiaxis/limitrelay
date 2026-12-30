# LimitRelay's own pop-up on Windows. The dialog arrives as JSON in LIMITRELAY_DIALOG; the answer goes out as JSON.
param([string]$Png)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace LimitRelay -Name Screen -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[void][LimitRelay.Screen]::SetProcessDPIAware()
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }
$spec = $env:LIMITRELAY_DIALOG | ConvertFrom-Json

$light = if ($spec.theme -eq 'light') { $true } elseif ($spec.theme -eq 'dark') { $false } else { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -ErrorAction SilentlyContinue).AppsUseLightTheme -ne 0 }
function Rgb($r, $g, $b) { [System.Drawing.Color]::FromArgb($r, $g, $b) }
$back = if ($light) { Rgb 255 255 255 } else { Rgb 32 32 36 }
$tile = if ($light) { Rgb 242 243 246 } else { Rgb 48 49 55 }
$ink = if ($light) { Rgb 24 27 34 } else { Rgb 240 241 244 }
$soft = if ($light) { Rgb 98 104 116 } else { Rgb 160 164 174 }
$accent = if ($spec.accent) { Rgb $spec.accent[0] $spec.accent[1] $spec.accent[2] } else { Rgb 66 133 244 }
$picked = if ($light) { Rgb 225 236 253 } else { Rgb 38 58 92 }
$red = Rgb 224 82 82
$hot = if ($light) { Rgb 208 224 252 } else { Rgb 50 76 122 }
$hotRed = if ($light) { Rgb 252 220 220 } else { Rgb 92 42 46 }
$brands = @{ 'Claude Code' = Rgb 217 119 87 }
$brands["ChatGPT $([char]0x00B7) Codex"] = Rgb 16 163 127
# Segoe MDL2 glyphs for the names the other side uses
$glyphs = @{ 'checkmark.circle' = 0xE73E; 'macwindow' = 0xE8A7; 'pin' = 0xE718; 'pencil' = 0xE70F; 'arrow.clockwise' = 0xE72C; 'rectangle.portrait.and.arrow.right' = 0xF3B1; 'trash' = 0xE74D; 'message' = 0xE8BD; 'envelope' = 0xE715; 'heart' = 0xEB52; 'key' = 0xE8D7; 'folder' = 0xE8B7; 'creditcard' = 0xE8C7; 'doc.on.doc' = 0xE8C8; 'iphone' = 0xE8EA; 'terminal' = 0xE756; 'desktopcomputer' = 0xE7F4 }

$scale = [System.Drawing.Graphics]::FromHwnd([IntPtr]::Zero).DpiX / 96
function S($n) { [int]($n * $scale) }
function Font-Of($size, $style = 'Regular') { New-Object System.Drawing.Font 'Segoe UI', $size, ([System.Drawing.FontStyle]::$style) }
function Round($control, $radius) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = (S $radius) * 2; $w = $control.Width; $h = $control.Height
  $path.AddArc(0, 0, $d, $d, 180, 90); $path.AddArc($w - $d, 0, $d, $d, 270, 90)
  $path.AddArc($w - $d, $h - $d, $d, $d, 0, 90); $path.AddArc(0, $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  $control.Region = New-Object System.Drawing.Region $path
}

$form = New-Object System.Windows.Forms.Form
$form.Text = 'LimitRelay'; $form.FormBorderStyle = 'None'; $form.StartPosition = 'CenterScreen'; $form.TopMost = $true
$form.BackColor = $back; $form.KeyPreview = $true
$script:answer = $null
$script:box = $null

function Add-Label($text, $size, $style, $colour, $x, $y, $width, $behind) {
  $l = New-Object System.Windows.Forms.Label
  $l.UseMnemonic = $false; $l.Text = $text; $l.Font = Font-Of $size $style; $l.ForeColor = $colour
  $l.MaximumSize = New-Object System.Drawing.Size $width, 0; $l.AutoSize = $true
  $l.Location = New-Object System.Drawing.Point $x, $y
  $(if ($behind) { $behind } else { $form }).Controls.Add($l)
  $l
}
# everything that can be chosen, in the order the keys walk it. One highlight, moved by mouse or keys.
$script:targets = New-Object System.Collections.ArrayList
$script:current = 0
$script:list = $null # the rows, when there are any; they scroll when the screen is too low for them
function Light($at, $seen) {
  $n = $script:targets.Count
  if (-not $n) { return }
  $script:current = (($at % $n) + $n) % $n
  for ($k = 0; $k -lt $n; $k++) {
    $t = $script:targets[$k]
    $t.panel.BackColor = if ($k -eq $script:current) { $t.hover } else { $t.fill }
    $t.panel.Invalidate()
  }
  $t = $script:targets[$script:current]
  if ($seen -and $script:list -and $null -ne $t.index) { $script:list.ScrollControlIntoView($t.panel) }
}
function Take($t) {
  $script:answer = if ($null -ne $t.index) { @{ index = $t.index } } else { @{ button = $t.button; text = $(if ($script:box) { $script:box.Text }) } }
  $form.Close()
}
function Watch($control) {
  $control.add_MouseEnter({ param($c) $at = if ($null -ne $c.Tag) { $c.Tag } else { $c.Parent.Tag }; if ($at -ne $script:current) { Light $at } })
  $control.add_Click({ param($c) $at = if ($null -ne $c.Tag) { $c.Tag } else { $c.Parent.Tag }; Take $script:targets[$at] })
  foreach ($child in $control.Controls) { Watch $child }
}
function Add-Target($panel, $fill, $hover, $index, $button) {
  $panel.Tag = $script:targets.Count
  $panel.BackColor = $fill; $panel.Cursor = 'Hand'
  [void]$script:targets.Add(@{ panel = $panel; fill = $fill; hover = $hover; index = $index; button = $button })
  $panel.add_Paint({ param($c, $e)
    if ($c.Tag -ne $script:current) { return }
    $e.Graphics.SmoothingMode = 'AntiAlias'
    $d = (S 9) * 2; $w = $c.Width - 2; $h = $c.Height - 2
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path.AddArc(1, 1, $d, $d, 180, 90); $path.AddArc($w - $d, 1, $d, $d, 270, 90)
    $path.AddArc($w - $d, $h - $d, $d, $d, 0, 90); $path.AddArc(1, $h - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    $e.Graphics.DrawPath((New-Object System.Drawing.Pen $accent, (S 2)), $path)
  })
}

$width = S 460; $pad = S 26
$lines = ([string]$spec.text).Split([char]10)
$heading = $lines[0]
$body = if ($lines.Count -gt 1) { ($lines[1..($lines.Count - 1)] -join "`n").Trim() } else { '' }

$mark = Add-Label ([string][char]0x25C6) 15 'Bold' ([System.Drawing.Color]::White) 0 0 (S 40) $null
$mark.AutoSize = $false; $mark.BackColor = $accent; $mark.TextAlign = 'MiddleCenter'; $mark.SetBounds($pad, (S 24), (S 40), (S 40)); Round $mark 11
$textX = $pad + (S 54); $textW = $width - $textX - $pad
$title = Add-Label $heading 12 'Bold' $ink $textX (S 24) $textW $null
$y = $title.Bottom + (S 6)
if ($body) { $y = (Add-Label $body 9.5 'Regular' $soft $textX $y $textW $null).Bottom }
$y = [Math]::Max($y, (S 64)) + (S 20)

if ($spec.input) {
  $holder = New-Object System.Windows.Forms.Panel
  $holder.SetBounds($pad, $y, $width - 2 * $pad, (S 40)); $holder.BackColor = $tile; Round $holder 9
  $script:box = New-Object System.Windows.Forms.TextBox
  $script:box.BorderStyle = 'None'; $script:box.BackColor = $tile; $script:box.ForeColor = $ink; $script:box.Font = Font-Of 11
  $script:box.SetBounds((S 12), (S 10), $holder.Width - (S 24), (S 22))
  $holder.Controls.Add($script:box); $form.Controls.Add($holder)
  $y += (S 56)
}

$i = 0
$from = $y
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
if (@($spec.items | Where-Object { $_ }).Count) { $script:list = New-Object System.Windows.Forms.Panel; $script:list.BackColor = $back; $form.Controls.Add($script:list); $y = 0 }
foreach ($item in @($spec.items | Where-Object { $_ })) {
  $first = [string]$item[0]
  $marked = $first -eq [string][char]0x25CF
  $add = $first -eq [string][char]0xFF0B
  $parts = ([string]$item -replace "^[$([char]0x25CF)$([char]0x25CB)$([char]0xFF0B)] ", '') -split "  $([char]0x2014)  "
  $two = $parts.Count -gt 1
  $icon = @($spec.icons)[$i]
  $danger = @($spec.danger) -contains $i
  $row = New-Object System.Windows.Forms.Panel
  $row.SetBounds($pad, $y, $width - 2 * $pad, (S $(if ($two) { 56 } else { 42 })))
  Round $row 11
  $x = S 14
  $brand = $brands[$parts[0]]
  if ($two -and $brand) {
    $letter = if ($parts[0].StartsWith('Ch')) { 'G' } else { $parts[0].Substring(0, 1) }
    $avatar = Add-Label $letter 11 'Bold' ([System.Drawing.Color]::White) $x (S 13) (S 40) $row
    $avatar.AutoSize = $false; $avatar.TextAlign = 'MiddleCenter'; $avatar.BackColor = $brand; $avatar.Size = New-Object System.Drawing.Size (S 30), (S 30); Round $avatar 15
    $x += S 42
  } elseif ($add -or $icon) {
    $code = if ($add) { 0xE710 } else { $glyphs[[string]$icon] }
    if ($code) {
      $g = Add-Label ([string][char]$code) 11 'Regular' $(if ($danger) { $red } elseif ($add) { $soft } else { $accent }) $x (S 11) (S 30) $row
      $g.Font = New-Object System.Drawing.Font 'Segoe MDL2 Assets', 11
    }
    $x += S 32
  }
  $name = if ($two) { "$($parts[0])  $([char]0x00B7)  $($parts[1])" } else { $parts[0] }
  [void](Add-Label $name 10 'Bold' $(if ($danger) { $red } elseif ($add) { $soft } else { $ink }) $x (S $(if ($two) { 9 } else { 11 })) ($row.Width - $x - (S 74)) $row)
  if ($two) { [void](Add-Label (($parts[2..($parts.Count - 1)]) -join ' ') 8.5 'Regular' $soft $x (S 31) ($row.Width - $x - (S 20)) $row) }
  if ($marked) { [void](Add-Label "in use $([char]0x2713)" 8 'Bold' $accent ($row.Width - (S 70)) (S 11) (S 64) $row) }
  Add-Target $row $(if ($marked) { $picked } else { $tile }) $(if ($danger) { $hotRed } else { $hot }) $i $null
  Watch $row
  $script:list.Controls.Add($row)
  $y += $row.Height + (S 7)
  $i++
}
if ($i) {
  $fits = [Math]::Max((S 150), $(if ($spec.tall) { S $spec.tall } else { $area.Height }) - $from - (S 150))
  $script:list.SetBounds(0, $from, $width, [Math]::Min($y, $fits))
  if ($y -gt $fits) { $script:list.AutoScroll = $true; $script:list.HorizontalScroll.Visible = $false }
  $y = $from + $script:list.Height + (S 8)
}

$buttons = @($spec.buttons)
$widths = @($buttons | ForEach-Object { [Math]::Max((S 96), [System.Windows.Forms.TextRenderer]::MeasureText($_, (Font-Of 9.75 'Bold')).Width + (S 36)) })
$stacked = (($widths | Measure-Object -Sum).Sum + (S 10) * $buttons.Count) -gt ($width - 2 * $pad)
if ($i) {
  $arrows = "$([char]0x2191)$([char]0x2193)"
  [void](Add-Label "$arrows move    Enter choose    Esc $(([string]$buttons[0]).ToLower())" 8.5 'Regular' $soft ($pad + (S 2)) ($y + (S 9)) (S 300) $null)
}
$right = $width - $pad
$made = @{}
for ($n = $buttons.Count - 1; $n -ge 0; $n--) {
  $primary = ($n -eq $buttons.Count - 1) -and ($i -eq 0)
  $danger = $primary -and (@('Remove', 'Sign out') -contains $buttons[$n])
  $w = if ($stacked) { $width - 2 * $pad } else { $widths[$n] }
  $x = if ($stacked) { $pad } else { $right - $w }
  $b = New-Object System.Windows.Forms.Panel
  $b.SetBounds($x, $y, $w, (S 36)); Round $b 9
  $caption = Add-Label $buttons[$n] 9.75 'Bold' $(if ($primary) { [System.Drawing.Color]::White } else { $ink }) 0 0 $w $b
  $caption.AutoSize = $false; $caption.UseMnemonic = $false; $caption.TextAlign = 'MiddleCenter'; $caption.BackColor = [System.Drawing.Color]::Transparent; $caption.Dock = 'Fill'
  $form.Controls.Add($b)
  $made[$n] = @($b, $primary, $danger)
  if ($stacked) { $y += (S 44) } else { $right -= $w + (S 10) }
}
for ($n = 0; $n -lt $buttons.Count; $n++) {
  $b, $primary, $danger = $made[$n]
  $main = if ($danger) { $red } else { $accent }
  Add-Target $b $(if ($primary) { $main } else { $tile }) $(if ($primary) { [System.Windows.Forms.ControlPaint]::Light($main, 0.2) } else { $hot }) $null $buttons[$n]
  Watch $b
}
if (-not $stacked -and $buttons.Count) { $y += (S 36) }
# the credit, under a hair line
$links = @($spec.links | Where-Object { $_ })
if ($links.Count) {
  $y += (S 16)
  $line = New-Object System.Windows.Forms.Panel
  $line.SetBounds($pad, $y, $width - 2 * $pad, 1); $line.BackColor = $tile
  $form.Controls.Add($line)
  $y += (S 9)
  $labels = @($links | ForEach-Object { $l = Add-Label $_[0] 8.5 'Regular' $soft 0 $y $width $null; $l.Cursor = 'Hand'; $l.Tag = [string]$_[1]; $l.add_Click({ param($c) Start-Process $c.Tag }); $l })
  $x = ($width - ($labels | ForEach-Object { $_.PreferredWidth } | Measure-Object -Sum).Sum - (S 16) * ($labels.Count - 1)) / 2
  foreach ($l in $labels) { $l.Left = $x; $x += $l.PreferredWidth + (S 16) }
  $y += $labels[0].PreferredHeight
}
$form.ClientSize = New-Object System.Drawing.Size $width, ($y + $(if ($links.Count) { S 14 } else { S 22 }))
Round $form 14
# a box out of sight holds the keys, so that arrows and Tab arrive here instead of moving Windows' own focus
if (-not $script:box) {
  $sink = New-Object System.Windows.Forms.TextBox
  $sink.Multiline = $true; $sink.ReadOnly = $true; $sink.AcceptsTab = $true; $sink.AcceptsReturn = $true; $sink.TabStop = $false
  $sink.SetBounds(-200, -200, 10, 10)
  $form.Controls.Add($sink)
  $sink.add_MouseWheel({ param($c, $e) if ($script:list -and $script:list.AutoScroll) { $script:list.AutoScrollPosition = New-Object System.Drawing.Point 0, (-$script:list.AutoScrollPosition.Y - $e.Delta) } })
}
$form.add_KeyDown({ param($sender, $key)
  $code = [string]$key.KeyCode
  if ($code -eq 'Escape') { $form.Close(); return }
  if ($script:box) {
    if ($code -eq 'Return') { $key.SuppressKeyPress = $true; Take $script:targets[$script:targets.Count - 1] }
    return
  }
  $key.SuppressKeyPress = $true
  if ($code -in 'Down', 'Right' -or ($code -eq 'Tab' -and -not $key.Shift)) { Light ($script:current + 1) $true }
  elseif ($code -in 'Up', 'Left' -or $code -eq 'Tab') { Light ($script:current - 1) $true }
  elseif ($code -in 'Return', 'Space') { Take $script:targets[$script:current] }
  elseif ($code -eq 'Back') { $form.Close() }
  elseif ($code -match '^(D|NumPad)([1-9])$' -and [int]$Matches[2] -le $i) { Take $script:targets[[int]$Matches[2] - 1] }
})
$form.add_Shown({ if (-not $spec.aside) { $form.Activate() }; if ($script:box) { $script:box.Focus() } else { $sink.Focus() } })
# start on the account in use, or on the button to press
$start = $script:targets.Count - 1
# never on a button that removes or signs out: a stray Enter must not do that
if (@('Remove', 'Sign out') -contains $buttons[-1]) { $start = 0 }
if ($i -and -not $script:box) {
  $start = 0
  $k = 0
  foreach ($item in @($spec.items)) { if ([string]$item[0] -eq [string][char]0x25CF) { $start = $k; break }; $k++ }
  if ($null -ne $spec.start) { $start = [int]$spec.start }
}
Light $start $true
# the same top edge every time, so that going from one screen to the next does not jump
$form.StartPosition = 'Manual'
$form.Location = New-Object System.Drawing.Point ($area.X + ($area.Width - $form.Width) / 2), ($area.Y + [Math]::Max(8, [Math]::Min($area.Height * 0.15, $area.Height - $form.Height - 8)))
# beside the browser's sign-in page, never on top of it: the top right corner
if ($spec.aside) { $form.Location = New-Object System.Drawing.Point ($area.Right - $form.Width - 12), ($area.Y + 12) }

if ($Png) {
  $form.Show()
  $bmp = New-Object System.Drawing.Bitmap $form.Width, $form.Height
  $form.DrawToBitmap($bmp, (New-Object System.Drawing.Rectangle 0, 0, $form.Width, $form.Height))
  $bmp.Save($Png); $form.Close(); exit 0
}
[void]$form.ShowDialog()
if ($script:answer) { $script:answer | ConvertTo-Json -Compress }
