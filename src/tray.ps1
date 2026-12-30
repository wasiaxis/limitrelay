# LimitRelay by the Windows clock: the tightest figure drawn on the icon, everything else in its menu.
param([Parameter(Mandatory)][string]$Node, [Parameter(Mandatory)][string]$Cli, [switch]$Once, [string]$Png, [string]$Ready, [string]$Log)
# whatever stops it is written down, so that `widget start` can say why
trap { if ($Log) { "$_`n$($_.ScriptStackTrace)" | Set-Content $Log }; exit 1 }
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace LimitRelay -Name Native -MemberDefinition '[DllImport("user32.dll")] public static extern bool DestroyIcon(System.IntPtr handle);'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { } # there may be no console
$colours = @{ ok = [System.Drawing.Color]::FromArgb(34, 160, 90); warn = [System.Drawing.Color]::FromArgb(230, 145, 20); crit = [System.Drawing.Color]::FromArgb(215, 55, 55) }
$tray = New-Object System.Windows.Forms.NotifyIcon
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$menu.ShowImageMargin = $false
$tray.ContextMenuStrip = $menu
$script:handle = [IntPtr]::Zero

function Get-View { try { (& $Node $Cli widget data) -join '' | ConvertFrom-Json } catch { $null } }

# theme and colour, as chosen in Customize
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System.Drawing; using System.Windows.Forms;
public class LimitRelayColours : ProfessionalColorTable {
  public Color Back, Hover, Line;
  public override Color ToolStripDropDownBackground { get { return Back; } }
  public override Color ImageMarginGradientBegin { get { return Back; } }
  public override Color ImageMarginGradientMiddle { get { return Back; } }
  public override Color ImageMarginGradientEnd { get { return Back; } }
  public override Color MenuItemSelected { get { return Hover; } }
  public override Color MenuItemSelectedGradientBegin { get { return Hover; } }
  public override Color MenuItemSelectedGradientEnd { get { return Hover; } }
  public override Color MenuItemPressedGradientBegin { get { return Hover; } }
  public override Color MenuItemPressedGradientEnd { get { return Hover; } }
  public override Color MenuItemBorder { get { return Hover; } }
  public override Color SeparatorDark { get { return Line; } }
  public override Color SeparatorLight { get { return Back; } }
  public override Color MenuBorder { get { return Line; } }
}
'@
function Set-Theme($view) {
  $choice = if ($view) { $view.look.theme } else { 'system' }
  $light = if ($choice -eq 'light') { $true } elseif ($choice -eq 'dark') { $false } else { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -ErrorAction SilentlyContinue).AppsUseLightTheme -ne 0 }
  $rgb = if ($view -and $view.look.rgb) { $view.look.rgb } else { @(66, 133, 244) }
  function C($r, $g, $b) { [System.Drawing.Color]::FromArgb($r, $g, $b) }
  $script:back = if ($light) { C 255 255 255 } else { C 32 32 36 }
  $script:tile = if ($light) { C 243 244 247 } else { C 48 49 55 }
  $script:ink = if ($light) { C 25 28 35 } else { C 240 241 244 }
  $script:soft = if ($light) { C 70 76 90 } else { C 162 166 176 }
  $script:track = if ($light) { C 214 217 224 } else { C 72 74 82 }
  $script:accent = C $rgb[0] $rgb[1] $rgb[2]
  # figures deeper on white, brighter on dark
  $script:colours = if ($light) { @{ ok = C 17 128 68; warn = C 166 92 0; crit = C 196 34 34 } } else { @{ ok = C 58 208 118; warn = C 250 168 40; crit = C 255 98 98 } }
  $table = New-Object LimitRelayColours
  $table.Back = $back; $table.Line = $track; $table.Hover = [System.Drawing.Color]::FromArgb(70, $accent)
  $menu.Renderer = New-Object System.Windows.Forms.ToolStripProfessionalRenderer $table
  $menu.BackColor = $back; $menu.ForeColor = $ink
}

function Set-Icon($view) {
  $bmp = New-Object System.Drawing.Bitmap 32, 32
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $level = if ($view) { $view.level } else { 'ok' }
  $choice = if ($view) { [string]$view.look.icon } else { 'dot' }
  $left = if ($view -and $null -ne $view.left) { [int]$view.left } else { $null }
  $text = if ($null -ne $left) { [string]$left } else { '-' }
  $size = if ($text.Length -ge 3) { 13 } else { 18 }
  $ink32 = [System.Drawing.Brushes]::White
  $fill = New-Object System.Drawing.SolidBrush $colours[$level]
  $limits = @(if ($view -and $view.bar) { $view.bar.limits })
  if ($choice -eq 'bars' -and $limits.Count -gt 1) {
    # two figures, one above the other: the 5-hour limit, then the week
    $g.FillRectangle((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(32, 32, 36))), 0, 0, 32, 32)
    $text = ''
    $small = New-Object System.Drawing.Font 'Segoe UI', 15, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
    $centre = New-Object System.Drawing.StringFormat; $centre.Alignment = 'Center'
    for ($n = 0; $n -lt 2; $n++) { $g.DrawString([string]$limits[$n].left, $small, (New-Object System.Drawing.SolidBrush $colours[$limits[$n].level]), (New-Object System.Drawing.RectangleF -4, ($n * 15 - 1), 40, 18), $centre) }
  } elseif ($choice -eq 'ring') {
    $g.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(40, 40, 44))), 0, 0, 31, 31)
    if ($left -gt 0) { $g.DrawArc((New-Object System.Drawing.Pen $colours[$level], 4), 2, 2, 27, 27, -90, [single](3.6 * $left)) }
    $size -= 3
  } elseif ($choice -eq 'battery') {
    $g.FillRectangle((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(60, 60, 66))), 0, 6, 29, 20)
    $g.FillRectangle($fill, 0, 6, [int](29 * [Math]::Max(0, $left) / 100), 20)
    $g.FillRectangle([System.Drawing.Brushes]::Gray, 29, 12, 3, 8)
    $size -= 2
  } elseif ($choice -eq 'badge' -and $view.bar) {
    $c = $brands[$view.bar.provider]; if (-not $c) { $c = @(120,120,130) }
    Fill-Round $g (Brush $c[0] $c[1] $c[2]) 0 0 31 31 8
  } elseif ($choice -eq 'none') {
    $ink32 = $fill
    $size += 3
  } else { $g.FillEllipse($fill, 0, 0, 31, 31) }
  $font = New-Object System.Drawing.Font 'Segoe UI', $size, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $format = New-Object System.Drawing.StringFormat
  $format.Alignment = 'Center'; $format.LineAlignment = 'Center'
  $g.DrawString($text, $font, $ink32, (New-Object System.Drawing.RectangleF -2, 1, 36, 32), $format)
  $g.Dispose()
  $new = $bmp.GetHicon()
  $tray.Icon = [System.Drawing.Icon]::FromHandle($new)
  if ($script:handle -ne [IntPtr]::Zero) { [void][LimitRelay.Native]::DestroyIcon($script:handle) }
  $script:handle = $new
  $bmp.Dispose()
}

function Add-Row($text, $colour, $size) {
  $item = $menu.Items.Add($text)
  $item.Font = New-Object System.Drawing.Font 'Segoe UI', $size
  if ($colour) { $item.ForeColor = $colour }
  $item
}

$brands = @{ claude = @(217,119,87); codex = @(16,163,127); antigravity = @(86,120,246); copilot = @(137,87,229); deepseek = @(77,107,254) }
$marks = @{ claude = 'Cl'; codex = 'GP'; antigravity = 'Ag'; copilot = 'Cp'; deepseek = 'Ds' }
function Brush($r, $g, $b, $a = 255) { New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb($a, $r, $g, $b)) }
function Font-Of($size, $style = 'Regular') { New-Object System.Drawing.Font 'Segoe UI', $size, ([System.Drawing.FontStyle]::$style), ([System.Drawing.GraphicsUnit]::Pixel) }
function Fill-Round($g, $brush, $x, $y, $w, $h, $r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90); $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90); $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure(); $g.FillPath($brush, $path); $path.Dispose()
}
function Write-Right($g, $text, $font, $brush, $right, $y) { $g.DrawString($text, $font, $brush, [single]($right - $g.MeasureString($text, $font).Width), [single]$y) }

# one card per AI: a badge, the room left, and a bar for each limit
function New-Card($i) {
  $h = 40 + @($i.windows).Count * 20
  $bmp = New-Object System.Drawing.Bitmap 340, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'ClearTypeGridFit'
  $g.Clear($back)
  Fill-Round $g (New-Object System.Drawing.SolidBrush $tile) 6 3 328 ($h - 6) 10
  $c = $brands[$i.provider]; if (-not $c) { $c = @(120,120,130) }
  Fill-Round $g (Brush $c[0] $c[1] $c[2]) 16 11 22 22 6
  $mark = $marks[$i.provider]; if (-not $mark) { $mark = $i.name.Substring(0, 2) }
  $g.DrawString($mark, (Font-Of 11 'Bold'), (Brush 255 255 255), 18, 14)
  $g.DrawString($i.name, (Font-Of 14 'Bold'), (New-Object System.Drawing.SolidBrush $ink), 46, 13)
  Write-Right $g "$($i.left)%" (Font-Of 19 'Bold') (New-Object System.Drawing.SolidBrush $colours[$i.level]) 328 9
  $y = 38
  foreach ($w in $i.windows) {
    $g.DrawString($w.tag, (Font-Of 11), (New-Object System.Drawing.SolidBrush $soft), 44, $y)
    Fill-Round $g (New-Object System.Drawing.SolidBrush $track) 100 ($y + 5) 120 7 3
    if ($w.left -gt 0) { Fill-Round $g (New-Object System.Drawing.SolidBrush $colours[$w.level]) 100 ($y + 5) ([Math]::Max(7, [int](1.2 * $w.left))) 7 3 }
    $g.DrawString("$($w.left)%", (Font-Of 11 'Bold'), (New-Object System.Drawing.SolidBrush $ink), 226, $y)
    if ($w.out) { Write-Right $g "out in $($w.out)" (Font-Of 10 'Bold') (New-Object System.Drawing.SolidBrush $colours['warn']) 328 $y }
    elseif ($w.resets) { Write-Right $g "resets $($w.resets)" (Font-Of 10) (New-Object System.Drawing.SolidBrush $soft) 328 $y }
    $y += 20
  }
  $g.Dispose()
  $bmp
}

# one line for an AI, for the compact layout
function New-Line($i) {
  $bmp = New-Object System.Drawing.Bitmap 340, 34
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'ClearTypeGridFit'
  $g.Clear($back)
  Fill-Round $g (New-Object System.Drawing.SolidBrush $tile) 6 2 328 30 9
  $c = $brands[$i.provider]; if (-not $c) { $c = @(120,120,130) }
  Fill-Round $g (Brush $c[0] $c[1] $c[2]) 14 8 18 18 5
  $mark = $marks[$i.provider]; if (-not $mark) { $mark = $i.name.Substring(0, 2) }
  $g.DrawString($mark, (Font-Of 10 'Bold'), (Brush 255 255 255), 15, 10)
  $trim = New-Object System.Drawing.StringFormat; $trim.Trimming = 'EllipsisCharacter'; $trim.FormatFlags = 'NoWrap'
  $g.DrawString($i.name, (Font-Of 12 'Bold'), (New-Object System.Drawing.SolidBrush $ink), (New-Object System.Drawing.RectangleF 40, 9, 160, 18), $trim)
  Fill-Round $g (New-Object System.Drawing.SolidBrush $track) 206 14 70 6 3
  if ($i.left -gt 0) { Fill-Round $g (New-Object System.Drawing.SolidBrush $colours[$i.level]) 206 14 ([Math]::Max(6, [int](0.7 * $i.left))) 6 3 }
  Write-Right $g "$($i.left)%" (Font-Of 13 'Bold') (New-Object System.Drawing.SolidBrush $colours[$i.level]) 328 8
  $g.Dispose()
  $bmp
}

# half a width each: a big number with its bar, or a dial
function New-Half($i, [bool]$ring) {
  $h = if ($ring) { 128 } else { 84 }
  $bmp = New-Object System.Drawing.Bitmap 170, $h
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'ClearTypeGridFit'
  $g.Clear($back)
  Fill-Round $g (New-Object System.Drawing.SolidBrush $tile) 3 3 164 ($h - 6) 11
  $level = New-Object System.Drawing.SolidBrush $colours[$i.level]
  $inkBrush = New-Object System.Drawing.SolidBrush $ink
  $softBrush = New-Object System.Drawing.SolidBrush $soft
  $mid = New-Object System.Drawing.StringFormat; $mid.Alignment = 'Center'; $mid.Trimming = 'EllipsisCharacter'; $mid.FormatFlags = 'NoWrap'
  $reset = @($i.windows | Where-Object { $_.left -eq $i.left })[0].resets
  if ($ring) {
    $g.DrawArc((New-Object System.Drawing.Pen $track, 7), 55, 14, 60, 60, 0, 360)
    if ($i.left -gt 0) { $g.DrawArc((New-Object System.Drawing.Pen $colours[$i.level], 7), 55, 14, 60, 60, -90, [single](3.6 * $i.left)) }
    $g.DrawString("$($i.left)%", (Font-Of 14 'Bold'), $inkBrush, (New-Object System.Drawing.RectangleF 3, 36, 164, 20), $mid)
    $g.DrawString($i.name, (Font-Of 11 'Bold'), $inkBrush, (New-Object System.Drawing.RectangleF 8, 86, 154, 18), $mid)
    if ($reset) { $g.DrawString("resets $reset", (Font-Of 10), $softBrush, (New-Object System.Drawing.RectangleF 3, 104, 164, 16), $mid) }
  } else {
    $c = $brands[$i.provider]; if (-not $c) { $c = @(120,120,130) }
    Fill-Round $g (Brush $c[0] $c[1] $c[2]) 12 10 18 18 5
    $mark = $marks[$i.provider]; if (-not $mark) { $mark = $i.name.Substring(0, 2) }
    $g.DrawString($mark, (Font-Of 10 'Bold'), (Brush 255 255 255), 13, 12)
    $trim = New-Object System.Drawing.StringFormat; $trim.Trimming = 'EllipsisCharacter'; $trim.FormatFlags = 'NoWrap'
    $g.DrawString($i.name, (Font-Of 11 'Bold'), $inkBrush, (New-Object System.Drawing.RectangleF 35, 12, 126, 16), $trim)
    $g.DrawString("$($i.left)%", (Font-Of 22 'Bold'), $level, 10, 34)
    if ($reset) { Write-Right $g $reset (Font-Of 10) $softBrush 158 46 }
    Fill-Round $g (New-Object System.Drawing.SolidBrush $track) 12 66 146 6 3
    if ($i.left -gt 0) { Fill-Round $g $level 12 66 ([Math]::Max(6, [int](1.46 * $i.left))) 6 3 }
  }
  $g.Dispose()
  $bmp
}

# cards side by side, each into the column that is shortest so far
function Add-Grid($bitmaps, $columns = 0) {
  if (-not $columns) { $columns = if ($bitmaps.Count -gt 6) { 3 } else { [Math]::Max(1, [Math]::Min(2, $bitmaps.Count)) } }
  $wide = $bitmaps[0].Width
  $panel = New-Object System.Windows.Forms.Panel
  $panel.BackColor = $back
  $ends = @(0) * $columns
  foreach ($bmp in $bitmaps) {
    $col = [Array]::IndexOf($ends, ($ends | Measure-Object -Minimum).Minimum -as [int])
    $box = New-Object System.Windows.Forms.PictureBox
    $box.Image = $bmp; $box.Size = $bmp.Size; $box.Location = New-Object System.Drawing.Point ($wide * $col), $ends[$col]
    $panel.Controls.Add($box)
    $ends[$col] += $bmp.Height
  }
  $panel.Size = New-Object System.Drawing.Size ($wide * $columns), (($ends | Measure-Object -Maximum).Maximum)
  $item = New-Object System.Windows.Forms.ToolStripControlHost $panel
  $item.Margin = 0; $item.Padding = 0; $item.AutoSize = $false; $item.Size = $panel.Size
  [void]$menu.Items.Add($item)
}

function Add-Card($bmp) {
  $box = New-Object System.Windows.Forms.PictureBox
  $box.Image = $bmp; $box.Size = $bmp.Size
  $item = New-Object System.Windows.Forms.ToolStripControlHost $box
  $item.Margin = 0; $item.Padding = 0; $item.AutoSize = $false; $item.Size = $bmp.Size
  [void]$menu.Items.Add($item)
}

# the links in one row, each an icon with a word under it
$tiles = @(@('support', 0xEB52, 'Support', 235, 72, 140), @('star', 0xE735, 'Star', 214, 150, 0), @('feedback', 0xE76E, 'Feedback', 130, 80, 215), @('site', 0xE774, 'WasiAxis', 40, 110, 225), @('whatsapp', 0xE8BD, 'WhatsApp', 30, 160, 85))
function Add-Links {
  $panel = New-Object System.Windows.Forms.Panel
  $panel.Size = New-Object System.Drawing.Size 340, 58
  $panel.BackColor = $back
  $x = 8
  foreach ($l in $tiles) {
    $colour = [System.Drawing.Color]::FromArgb($l[3], $l[4], $l[5])
    $glyph = New-Object System.Drawing.Bitmap 22, 22
    $g = [System.Drawing.Graphics]::FromImage($glyph)
    $g.TextRenderingHint = 'AntiAliasGridFit'
    $g.DrawString([string][char]$l[1], (New-Object System.Drawing.Font 'Segoe MDL2 Assets', 18, ([System.Drawing.GraphicsUnit]::Pixel)), (New-Object System.Drawing.SolidBrush $colour), 0, 1)
    $g.Dispose()
    $b = New-Object System.Windows.Forms.Button
    $b.SetBounds($x, 3, 62, 52)
    $b.Image = $glyph; $b.Text = $(if ($l[0] -eq 'site') { $view.owner } else { $l[2] }); $b.TextImageRelation = 'ImageAboveText'
    $b.FlatStyle = 'Flat'; $b.FlatAppearance.BorderSize = 0
    $b.BackColor = $tile
    $b.Font = New-Object System.Drawing.Font 'Segoe UI', 8
    $b.Tag = $script:links.($l[0])
    $b.add_Click({ param($button) $menu.Close(); Start-Process $button.Tag })
    $b.Cursor = 'Hand'; $b.FlatAppearance.MouseOverBackColor = [System.Drawing.Color]::FromArgb(48, $l[3], $l[4], $l[5])
    $panel.Controls.Add($b)
    $x += 65
  }
  $item = New-Object System.Windows.Forms.ToolStripControlHost $panel
  $item.Margin = 0; $item.Padding = 0; $item.AutoSize = $false; $item.Size = $panel.Size
  [void]$menu.Items.Add($item)
}

# the same icons as the pop-ups, from Windows' own symbol font
function Glyph($code) {
  $bmp = New-Object System.Drawing.Bitmap 16, 16
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.DrawString([string][char]$code, (New-Object System.Drawing.Font 'Segoe MDL2 Assets', 13, ([System.Drawing.GraphicsUnit]::Pixel)), (New-Object System.Drawing.SolidBrush $accent), -1, 1)
  $g.Dispose()
  $bmp
}
$icons = @{ 'Open a window' = 0xE8A7; 'Use for new' = 0xE73E; 'Always use' = 0xE718; 'Rename' = 0xE70F; 'Add another' = 0xE710; 'Manage accounts' = 0xE716; 'Customize' = 0xE790; 'Start work' = 0xE768; 'Open LimitRelay' = 0xE8A7; 'Refresh' = 0xE72C; 'Quit' = 0xE7E8 }

# a hand and an icon on whatever can be chosen, submenus included
function Set-Feel($items) {
  foreach ($item in @($items)) {
    if (-not ($item -is [System.Windows.Forms.ToolStripMenuItem])) { continue }
    foreach ($word in $icons.Keys) { if ($item.Text.Contains($word)) { $item.Image = Glyph $icons[$word] } }
    if ($item.ForeColor.ToArgb() -eq [System.Drawing.SystemColors]::ControlText.ToArgb()) { $item.ForeColor = $ink }
    $item.add_MouseEnter({ param($i) if ($i.Enabled -and $i.Owner) { $i.Owner.Cursor = 'Hand' } })
    $item.add_MouseLeave({ param($i) if ($i.Owner) { $i.Owner.Cursor = 'Default' } })
    if ($item.HasDropDownItems) { Set-Feel $item.DropDownItems }
  }
}

$folder = if ($env:LIMITRELAY_HOME) { $env:LIMITRELAY_HOME } else { Join-Path $HOME '.limitrelay' }
# the files readings are written to: a new reading in any window shows within a second
function Get-Figures {
  -join @(Get-ChildItem $folder -Filter *.json -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(claude.*|rows|antigravity|copilot|accounts|profiles)\.json$' } | ForEach-Object { "$($_.Name)$($_.LastWriteTimeUtc.Ticks)" })
}

function Update-View {
  $script:seen = Get-Figures
  $view = Get-View
  $script:turn = if ($view -and $view.turn) { [double]$view.turn } else { 0 }
  Set-Icon $view
  $tip = if ($view) { "LimitRelay: $($view.title)" } else { 'LimitRelay: no reading yet' }
  if ($view -and $view.bar) { $tip = "$($view.bar.name): " + (@($view.bar.limits | ForEach-Object { "$($_.short) $($_.left)%" }) -join ', ') + " $($view.look.figures)" }
  if ($view -and $view.update) { $tip += " - update $($view.update) ready" }
  $tray.Text = $tip.Substring(0, [Math]::Min(63, $tip.Length))
  $menu.Items.Clear()
  Set-Theme $view
  [void](Add-Row "LimitRelay  $(if ($view -and $view.look.figures -eq 'used') { 'used' } else { 'room left' })" $accent 11)
  [void]$menu.Items.Add('-')
  foreach ($p in @($view.problems | Where-Object { $_ })) {
    $row = Add-Row "$([char]0x26A0)  $($p.name): $($p.text)" ([System.Drawing.Color]::FromArgb(200, 40, 40)) 10
    $row.Tag = $p.url
    $row.add_Click({ param($item) Start-Process $item.Tag })
  }
  if ($view -and $view.update) {
    (Add-Row "$([char]0x2B06)  Update to $($view.update)" ([System.Drawing.Color]::FromArgb(30, 140, 80)) 11).add_Click({ Start-Process powershell -ArgumentList '-NoExit', '-Command', "& '$Node' '$Cli' update --close; if (`$LASTEXITCODE -eq 0) { exit }" })
  }
  $layout = if ($view) { $view.look.layout } else { 'tall' }
  $script:cards = @($view.items | Where-Object { $_ } | ForEach-Object {
    if ($layout -in 'compact', 'mini') { New-Line $_ } elseif ($layout -in 'tiles', 'rings') { New-Half $_ ($layout -eq 'rings') } else { New-Card $_ } })
  if ($layout -in 'tiles', 'rings' -and $script:cards.Count) { Add-Grid $script:cards 2 }
  elseif ($layout -eq 'wide' -and $script:cards.Count -gt 1) { Add-Grid $script:cards }
  else { foreach ($bmp in $script:cards) { Add-Card $bmp } }
  [void]$menu.Items.Add('-')
  foreach ($a in @($view.accounts | Where-Object { $_ })) {
    $parent = Add-Row "$($a.name) account: $($a.selected)" $null 10
    foreach ($n in @($a.names)) {
      $one = $parent.DropDownItems.Add(@($a.labels)[[array]::IndexOf(@($a.names), $n)])
      $one.Checked = $n -eq $a.selected
      $words = [ordered]@{ 'Open a window with it...' = 'open'; 'Switch to it' = 'switch'; 'Always use for a project...' = 'pin' }
      $words['Rename, sign in or remove...'] = 'change'
      foreach ($label in $words.Keys) {
        $act = $one.DropDownItems.Add($label)
        $act.Tag = @($words[$label], $a.tool, $n)
        $act.add_Click({ param($item) Start-Process -FilePath $Node -ArgumentList "`"$Cli`" widget $($item.Tag[0]) $($item.Tag[1]) $($item.Tag[2])" -WindowStyle Hidden })
      }
    }
    $new = $parent.DropDownItems.Add('Add another account...')
    $new.Tag = $a.tool
    $new.add_Click({ param($item) Start-Process -FilePath $Node -ArgumentList "`"$Cli`" widget add $($item.Tag)" -WindowStyle Hidden })
  }
  if (@($view.accounts | Where-Object { $_ }).Count) {
    (Add-Row 'Manage accounts...' $null 10).add_Click({ Start-Process -FilePath $Node -ArgumentList "`"$Cli`" widget manage" -WindowStyle Hidden })
  }
  if ($view -and $view.best) {
    (Add-Row "$([char]0x25B6)  Start work in $($view.best)" $null 10).add_Click({ Start-Process powershell -ArgumentList '-NoExit', '-Command', "& '$Node' '$Cli' go" })
  }
  (Add-Row 'Open LimitRelay' $null 10).add_Click({ Start-Process -FilePath $Node -ArgumentList "`"$Cli`" widget chats" -WindowStyle Hidden })
  if ($view -and $view.desktop) { (Add-Row 'Desktop apps...' $null 10).add_Click({ Start-Process -FilePath $Node -ArgumentList "`"$Cli`" widget apps" -WindowStyle Hidden }) }
  if ($view -and $null -ne $view.pcs) { (Add-Row 'Computers...' $null 10).add_Click({ Start-Process -FilePath $Node -ArgumentList "`"$Cli`" widget pc" -WindowStyle Hidden }) }
  if ($view -and $view.supporters -and -not $view.supporters.on) { (Add-Row 'For supporters...' $null 10).add_Click({ Start-Process -FilePath $Node -ArgumentList "`"$Cli`" widget unlock" -WindowStyle Hidden }) }
  (Add-Row 'Customize...' $null 10).add_Click({ Start-Process -FilePath $Node -ArgumentList "`"$Cli`" widget customize" -WindowStyle Hidden })
  (Add-Row 'Refresh' $null 10).add_Click({ Update-View })
  if ($view -and -not $view.update) { (Add-Row 'Check for updates' $null 10).add_Click({ Start-Process -FilePath $Node -ArgumentList "`"$Cli`" update --check --notify" -WindowStyle Hidden }) }
  [void]$menu.Items.Add('-')
  if ($view -and $view.look.links -eq 'shown' -and $view.look.layout -ne 'mini') {
    $script:links = $view.links
    Add-Links
  }
  if ($view) {
    $foot = New-Object System.Windows.Forms.ToolStripLabel $view.credit
    $foot.ForeColor = [System.Drawing.Color]::FromArgb(140, 144, 154); $foot.Font = New-Object System.Drawing.Font 'Segoe UI', 8
    $foot.AutoSize = $false; $foot.Size = New-Object System.Drawing.Size 340, 22; $foot.TextAlign = 'MiddleCenter'
    [void]$menu.Items.Add($foot)
    [void]$menu.Items.Add('-')
  }
  $login = Add-Row 'Start at login' $null 10
  if ($view -and $view.atLogin) { $login.Text = "$([char]0x2713)  Start at login" }
  $script:atLogin = [bool]($view -and $view.atLogin)
  $login.add_Click({ $word = if ($script:atLogin) { 'logout' } else { 'login' }; & $Node $Cli widget $word | Out-Null; Update-View })
  (Add-Row 'Quit' $null 10).add_Click({ $tray.Visible = $false; [System.Windows.Forms.Application]::Exit() })
  Set-Feel $menu.Items
}

Update-View
if ($Once -and $Png -and $script:cards) { $script:cards[0].Save($Png) }
if ($Once) { Write-Output $tray.Text; Write-Output "rows=$($menu.Items.Count)"; $tray.Dispose(); exit 0 }
$tray.Visible = $true
if ($Ready) { Set-Content $Ready $PID }
$tray.ShowBalloonTip(8000, 'LimitRelay is here', 'Click this icon for your limits. Hidden? Open the ^ arrow by the clock and drag it onto the taskbar.', 'Info')
$tray.add_MouseClick({ if ($_.Button -eq 'Left') { $m = [System.Windows.Forms.NotifyIcon].GetMethod('ShowContextMenu', [System.Reflection.BindingFlags]'Instance,NonPublic'); $m.Invoke($tray, $null) } })
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 30000
$timer.add_Tick({ Update-View })
$timer.Start()
# a choice made in Customize shows at once
$lookFile = Join-Path $folder 'look.json'
function Stamp {
  $mode = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -ErrorAction SilentlyContinue).AppsUseLightTheme
  "$mode $(if (Test-Path $lookFile) { (Get-Item $lookFile).LastWriteTimeUtc.Ticks })"
}
$script:stamp = Stamp
$watch = New-Object System.Windows.Forms.Timer
$watch.Interval = 1000
$watch.add_Tick({
  $now = Stamp
  $over = $script:turn -and ([DateTime]::UtcNow - [DateTime]'1970-01-01').TotalSeconds -gt $script:turn
  if ($now -ne $script:stamp) { $script:stamp = $now; Update-View }
  # not while the menu is open, which would close it under the pointer
  elseif (-not $menu.Visible -and ($over -or (Get-Figures) -ne $script:seen)) { Update-View }
})
$watch.Start()
[System.Windows.Forms.Application]::Run()
$tray.Dispose()
