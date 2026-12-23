# LimitRelay by the Windows clock: the tightest figure drawn on the icon, everything else in its menu.
param([Parameter(Mandatory)][string]$Node, [Parameter(Mandatory)][string]$Cli, [switch]$Once, [string]$Png)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace LimitRelay -Name Native -MemberDefinition '[DllImport("user32.dll")] public static extern bool DestroyIcon(System.IntPtr handle);'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$colours = @{ ok = [System.Drawing.Color]::FromArgb(34, 160, 90); warn = [System.Drawing.Color]::FromArgb(230, 145, 20); crit = [System.Drawing.Color]::FromArgb(215, 55, 55) }
$tray = New-Object System.Windows.Forms.NotifyIcon
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$menu.ShowImageMargin = $false
$tray.ContextMenuStrip = $menu
$script:handle = [IntPtr]::Zero

function Get-View { try { (& $Node $Cli widget data) -join '' | ConvertFrom-Json } catch { $null } }

function Set-Icon($view) {
  $bmp = New-Object System.Drawing.Bitmap 32, 32
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $level = if ($view) { $view.level } else { 'ok' }
  $g.FillEllipse((New-Object System.Drawing.SolidBrush $colours[$level]), 0, 0, 31, 31)
  $text = if ($view -and $null -ne $view.left) { [string]$view.left } else { '-' }
  $size = if ($text.Length -ge 3) { 13 } else { 18 }
  $font = New-Object System.Drawing.Font 'Segoe UI', $size, ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $format = New-Object System.Drawing.StringFormat
  $format.Alignment = 'Center'; $format.LineAlignment = 'Center'
  $g.DrawString($text, $font, [System.Drawing.Brushes]::White, (New-Object System.Drawing.RectangleF 0, 1, 32, 32), $format)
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
$marks = @{ claude = 'Cl'; codex = 'Cx'; antigravity = 'Ag'; copilot = 'Cp'; deepseek = 'Ds' }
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
  $g.Clear([System.Drawing.Color]::White)
  Fill-Round $g (Brush 243 244 247) 6 3 328 ($h - 6) 10
  $c = $brands[$i.provider]; if (-not $c) { $c = @(120,120,130) }
  Fill-Round $g (Brush $c[0] $c[1] $c[2]) 16 11 22 22 6
  $mark = $marks[$i.provider]; if (-not $mark) { $mark = $i.name.Substring(0, 2) }
  $g.DrawString($mark, (Font-Of 11 'Bold'), (Brush 255 255 255), 18, 14)
  $g.DrawString($i.name, (Font-Of 14 'Bold'), (Brush 25 28 35), 46, 13)
  Write-Right $g 'left' (Font-Of 11) (Brush 120 124 134) 328 16
  Write-Right $g "$($i.left)%" (Font-Of 19 'Bold') (New-Object System.Drawing.SolidBrush $colours[$i.level]) 302 9
  $y = 38
  foreach ($w in $i.windows) {
    $g.DrawString($w.tag, (Font-Of 11), (Brush 110 114 124), 44, $y)
    Fill-Round $g (Brush 214 217 224) 100 ($y + 5) 120 7 3
    if ($w.left -gt 0) { Fill-Round $g (New-Object System.Drawing.SolidBrush $colours[$w.level]) 100 ($y + 5) ([Math]::Max(7, [int](1.2 * $w.left))) 7 3 }
    $g.DrawString("$($w.left)%", (Font-Of 11 'Bold'), (Brush 25 28 35), 226, $y)
    if ($w.out) { Write-Right $g "out in $($w.out)" (Font-Of 10 'Bold') (New-Object System.Drawing.SolidBrush $colours['warn']) 328 $y }
    elseif ($w.resets) { Write-Right $g "resets $($w.resets)" (Font-Of 10) (Brush 140 144 154) 328 $y }
    $y += 20
  }
  $g.Dispose()
  $bmp
}

function Add-Card($bmp) {
  $box = New-Object System.Windows.Forms.PictureBox
  $box.Image = $bmp; $box.Size = $bmp.Size
  $item = New-Object System.Windows.Forms.ToolStripControlHost $box
  $item.Margin = 0; $item.Padding = 0; $item.AutoSize = $false; $item.Size = $bmp.Size
  [void]$menu.Items.Add($item)
}

# the links in one row, each an icon with a word under it
$links = @(@('support', 0xEB52, 'Support', 235, 72, 140), @('star', 0xE735, 'Star', 214, 150, 0), @('site', 0xE774, 'WasiAxis', 40, 110, 225), @('whatsapp', 0xE8BD, 'WhatsApp', 30, 160, 85))
function Add-Links {
  $panel = New-Object System.Windows.Forms.Panel
  $panel.Size = New-Object System.Drawing.Size 340, 58
  $panel.BackColor = [System.Drawing.Color]::White
  $x = 8
  foreach ($l in $links) {
    $colour = [System.Drawing.Color]::FromArgb($l[3], $l[4], $l[5])
    $glyph = New-Object System.Drawing.Bitmap 22, 22
    $g = [System.Drawing.Graphics]::FromImage($glyph)
    $g.TextRenderingHint = 'AntiAliasGridFit'
    $g.DrawString([string][char]$l[1], (New-Object System.Drawing.Font 'Segoe MDL2 Assets', 18, ([System.Drawing.GraphicsUnit]::Pixel)), (New-Object System.Drawing.SolidBrush $colour), 0, 1)
    $g.Dispose()
    $b = New-Object System.Windows.Forms.Button
    $b.SetBounds($x, 3, 78, 52)
    $b.Image = $glyph; $b.Text = $l[2]; $b.TextImageRelation = 'ImageAboveText'
    $b.FlatStyle = 'Flat'; $b.FlatAppearance.BorderSize = 0
    $b.BackColor = [System.Drawing.Color]::FromArgb(243, 244, 247)
    $b.Font = New-Object System.Drawing.Font 'Segoe UI', 8
    $b.Tag = $script:links.($l[0])
    $b.add_Click({ param($button) $menu.Close(); Start-Process $button.Tag })
    $panel.Controls.Add($b)
    $x += 82
  }
  $item = New-Object System.Windows.Forms.ToolStripControlHost $panel
  $item.Margin = 0; $item.Padding = 0; $item.AutoSize = $false; $item.Size = $panel.Size
  [void]$menu.Items.Add($item)
}

function Update-View {
  $view = Get-View
  Set-Icon $view
  $tip = if ($view) { "LimitRelay: $($view.title) left" } else { 'LimitRelay: no reading yet' }
  if ($view -and $view.update) { $tip += " - update $($view.update) ready" }
  $tray.Text = $tip.Substring(0, [Math]::Min(63, $tip.Length))
  $menu.Items.Clear()
  [void](Add-Row 'LimitRelay  room left' ([System.Drawing.Color]::FromArgb(30, 110, 220)) 11)
  [void]$menu.Items.Add('-')
  foreach ($p in @($view.problems | Where-Object { $_ })) {
    $row = Add-Row "$([char]0x26A0)  $($p.name): $($p.text)" ([System.Drawing.Color]::FromArgb(200, 40, 40)) 10
    $row.Tag = $p.url
    $row.add_Click({ param($item) Start-Process $item.Tag })
  }
  if ($view -and $view.update) {
    (Add-Row "$([char]0x2B06)  Update to $($view.update)" ([System.Drawing.Color]::FromArgb(30, 140, 80)) 11).add_Click({ Start-Process powershell -ArgumentList '-NoExit', '-Command', "& '$Node' '$Cli' update" })
  }
  $script:cards = @($view.items | Where-Object { $_ } | ForEach-Object { New-Card $_ })
  foreach ($bmp in $script:cards) { Add-Card $bmp }
  [void]$menu.Items.Add('-')
  if ($view -and $view.best) {
    (Add-Row "$([char]0x25B6)  Start work in $($view.best)" $null 10).add_Click({ Start-Process powershell -ArgumentList '-NoExit', '-Command', "& '$Node' '$Cli' go" })
  }
  (Add-Row 'Open LimitRelay' $null 10).add_Click({ Start-Process powershell -ArgumentList '-NoExit', '-Command', "& '$Node' '$Cli'" })
  (Add-Row 'Refresh' $null 10).add_Click({ Update-View })
  [void]$menu.Items.Add('-')
  if ($view) {
    $script:links = $view.links
    Add-Links
    [void]$menu.Items.Add('-')
  }
  $login = Add-Row 'Start at login' $null 10
  if ($view -and $view.atLogin) { $login.Text = "$([char]0x2713)  Start at login" }
  $script:atLogin = [bool]($view -and $view.atLogin)
  $login.add_Click({ $word = if ($script:atLogin) { 'logout' } else { 'login' }; & $Node $Cli widget $word | Out-Null; Update-View })
  (Add-Row 'Quit' $null 10).add_Click({ $tray.Visible = $false; [System.Windows.Forms.Application]::Exit() })
}

Update-View
if ($Once -and $Png -and $script:cards) { $script:cards[0].Save($Png) }
if ($Once) { Write-Output $tray.Text; Write-Output "rows=$($menu.Items.Count)"; $tray.Dispose(); exit 0 }
$tray.Visible = $true
$tray.add_MouseClick({ if ($_.Button -eq 'Left') { $m = [System.Windows.Forms.NotifyIcon].GetMethod('ShowContextMenu', [System.Reflection.BindingFlags]'Instance,NonPublic'); $m.Invoke($tray, $null) } })
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 30000
$timer.add_Tick({ Update-View })
$timer.Start()
[System.Windows.Forms.Application]::Run()
$tray.Dispose()
