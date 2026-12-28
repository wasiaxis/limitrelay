# The card in the corner that says an AI needs you (Windows), and the way to that very window.
#   (no arguments)  shows the notice in LIMITRELAY_NOTICE; prints "open" when it was clicked
#   -Go <pid>       brings the window of that chat to the front     -Front <pid>  says whether it is there now
param([string]$Png = '', [int]$Go = 0, [int]$Front = 0)
$ErrorActionPreference = 'Stop'
Add-Type -Namespace LimitRelay -Name Chat -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern bool FreeConsole();
[DllImport("kernel32.dll")] public static extern bool AttachConsole(int pid);
[DllImport("kernel32.dll")] public static extern System.IntPtr GetConsoleWindow();
[DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern int GetConsoleTitle(System.Text.StringBuilder text, int size);
[DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern bool SetConsoleTitle(string text);
[DllImport("user32.dll")] public static extern System.IntPtr GetAncestor(System.IntPtr h, uint what);
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int how);
[DllImport("user32.dll")] public static extern bool IsIconic(System.IntPtr h);
[DllImport("user32.dll")] public static extern int GetWindowLong(System.IntPtr h, int index);
[DllImport("user32.dll")] public static extern int SetWindowLong(System.IntPtr h, int index, int value);
'@

# The window around a chat. In Windows Terminal the console's own window is hidden and belongs to the real one.
function Join-Chat([int]$id) {
  [void][LimitRelay.Chat]::FreeConsole()
  if (-not [LimitRelay.Chat]::AttachConsole($id)) { return [IntPtr]::Zero }
  [LimitRelay.Chat]::GetAncestor([LimitRelay.Chat]::GetConsoleWindow(), 3)
}

function Show-Chat([int]$id) {
  $window = Join-Chat $id
  if ($window -eq [IntPtr]::Zero) { return $false }
  if ([LimitRelay.Chat]::IsIconic($window)) { [void][LimitRelay.Chat]::ShowWindow($window, 9) }
  [void][LimitRelay.Chat]::SetForegroundWindow($window)
  # its tab: given a name of its own for a moment, found by that, and named as before
  try {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $was = New-Object Text.StringBuilder 1024
    [void][LimitRelay.Chat]::GetConsoleTitle($was, 1024)
    $mark = "LimitRelay $id"
    $kind = New-Object Windows.Automation.PropertyCondition ([Windows.Automation.AutomationElement]::ControlTypeProperty), ([Windows.Automation.ControlType]::TabItem)
    $tabs = [Windows.Automation.AutomationElement]::FromHandle($window).FindAll('Descendants', $kind)
    if ($tabs.Count -gt 1) {
      try {
        for ($i = 0; $i -lt 10; $i++) {
          [void][LimitRelay.Chat]::SetConsoleTitle($mark)
          Start-Sleep -Milliseconds 60
          $tab = $tabs | Where-Object { $_.Current.Name -like "*$mark*" } | Select-Object -First 1
          if ($tab) { $tab.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); break }
        }
      } finally { [void][LimitRelay.Chat]::SetConsoleTitle($was.ToString()) }
    }
  } catch { }
  $true
}

if ($Go) { if (Show-Chat $Go) { [Console]::Out.Write('ok') } else { [Console]::Out.Write('no') }; exit 0 }
if ($Front) {
  $window = Join-Chat $Front
  if ($window -ne [IntPtr]::Zero -and $window -eq [LimitRelay.Chat]::GetForegroundWindow()) { [Console]::Out.Write('app') } else { [Console]::Out.Write('no') }
  exit 0
}

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
$n = $env:LIMITRELAY_NOTICE | ConvertFrom-Json
$dark = $n.theme -eq 'dark'
if ($n.theme -ne 'dark' -and $n.theme -ne 'light') {
  try { $dark = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize').AppsUseLightTheme -eq 0 } catch { }
}
function Paint([string]$c) { (New-Object Windows.Media.BrushConverter).ConvertFromString($c) }
if ($dark) { $back = '#181E1B'; $ink = Paint '#F0F4F1'; $soft = Paint '#A5B0AA'; $edge = '#2F3833' } else { $back = '#FFFFFF'; $ink = Paint '#181E1B'; $soft = Paint '#5C6661'; $edge = '#D9DEDB' }
function Words([string]$text, [double]$size, $brush, [string]$weight) {
  $t = New-Object Windows.Controls.TextBlock
  $t.Text = $text; $t.FontSize = $size; $t.Foreground = $brush; $t.FontWeight = $weight; $t.TextTrimming = 'CharacterEllipsis'
  $t
}
$script:said = 'late'
$face = New-Object Windows.Controls.Border
$face.Background = Paint $back; $face.BorderBrush = Paint $edge; $face.BorderThickness = 1; $face.CornerRadius = 14; $face.Padding = '14,12,12,12'; $face.Cursor = 'Hand'
$grid = New-Object Windows.Controls.DockPanel
$bar = New-Object Windows.Controls.Border
$bar.Width = 4; $bar.CornerRadius = 2; $bar.Margin = '0,2,12,2'; $bar.Background = Paint $(if ($n.seconds -gt 60) { '#F5A623' } else { '#34C778' })
[Windows.Controls.DockPanel]::SetDock($bar, 'Left'); [void]$grid.Children.Add($bar)
$close = Words ([string][char]0x2715) 12 $soft 'Normal'
$close.Padding = '10,2,4,10'; $close.VerticalAlignment = 'Top'
$close.Add_MouseLeftButtonUp({ param($s, $e) $e.Handled = $true; $script:said = 'close'; $script:w.Close() })
[Windows.Controls.DockPanel]::SetDock($close, 'Right'); [void]$grid.Children.Add($close)
$stack = New-Object Windows.Controls.StackPanel
[void]$stack.Children.Add((Words $n.title 14 $ink 'SemiBold'))
[void]$stack.Children.Add((Words $n.folder 11.5 $soft 'Medium'))
$text = Words $n.text 12 $ink 'Normal'
$text.TextWrapping = 'Wrap'; $text.MaxHeight = 34; $text.Margin = '0,5,0,0'
[void]$stack.Children.Add($text); [void]$grid.Children.Add($stack)
$face.Child = $grid

if ($n.pill) { # a small bar at the top while a phone uses this computer; only Stop can be pressed
  $row = New-Object Windows.Controls.StackPanel; $row.Orientation = 'Horizontal'
  $dot = New-Object Windows.Shapes.Ellipse; $dot.Width = 8; $dot.Height = 8; $dot.Fill = Paint '#FF5C52'; $dot.Margin = '12,0,8,0'; $dot.VerticalAlignment = 'Center'; [void]$row.Children.Add($dot)
  $what = Words $n.title 12 (Paint '#FFFFFF') 'Medium'; $what.VerticalAlignment = 'Center'; $what.MaxWidth = 320; [void]$row.Children.Add($what)
  $stop = New-Object Windows.Controls.Border; $stop.Background = Paint '#3A423E'; $stop.CornerRadius = 11; $stop.Margin = '12,4,4,4'; $stop.Padding = '12,2,12,3'; $stop.Cursor = 'Hand'; $stop.Child = Words 'Stop' 12 (Paint '#FFFFFF') 'Medium'
  $stop.Add_MouseLeftButtonUp({ $script:said = 'open'; $script:w.Close() }); [void]$row.Children.Add($stop)
  $face = New-Object Windows.Controls.Border; $face.Background = Paint '#181E1B'; $face.CornerRadius = 15; $face.Child = $row
}
$script:w = New-Object Windows.Window
$w.WindowStyle = 'None'; $w.AllowsTransparency = $true; $w.Background = 'Transparent'; $w.ShowInTaskbar = $false; $w.Topmost = $true
$w.ShowActivated = $false; $w.ResizeMode = 'NoResize'; $w.Width = 348; $w.Height = 104; $w.FontFamily = 'Segoe UI'; $w.Title = "$($n.title), $($n.folder)"; $w.Content = $face
$area = [Windows.SystemParameters]::WorkArea
$w.Left = $area.Right - $w.Width - 12; $w.Top = $area.Bottom - ($w.Height + 10) * ($n.slot + 1)
if ($n.pill) { $w.Height = 30; $w.SizeToContent = 'Width'; $w.MinWidth = 0; $w.Width = [double]::NaN; $w.Top = $area.Top + 4; $w.Add_ContentRendered({ $script:w.Left = $area.Left + ($area.Width - $script:w.ActualWidth) / 2 }) }
if ($Png) {
  $w.Show(); $w.UpdateLayout()
  $shot = New-Object Windows.Media.Imaging.RenderTargetBitmap ([int][Math]::Ceiling($face.ActualWidth)), ([int][Math]::Ceiling($face.ActualHeight)), 96, 96, ([Windows.Media.PixelFormats]::Pbgra32)
  $shot.Render($face)
  $png_ = New-Object Windows.Media.Imaging.PngBitmapEncoder
  $png_.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($shot))
  $out = [IO.File]::Create($Png); $png_.Save($out); $out.Close(); $w.Close()
  [Console]::Out.Write('drawn'); exit 0
}
$w.Add_SourceInitialized({
  # not in Alt+Tab, and the keyboard stays where it is
  $h = (New-Object Windows.Interop.WindowInteropHelper $script:w).Handle
  [void][LimitRelay.Chat]::SetWindowLong($h, -20, ([LimitRelay.Chat]::GetWindowLong($h, -20) -bor 0x80 -bor 0x08000000))
})
# right on the click, while Windows lets this program change the window in front
if (-not $n.pill) { $face.Add_MouseLeftButtonUp({ $script:said = 'open'; [void](Show-Chat ([int]$n.pid)); $script:w.Close() }) }
$timer = New-Object Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromSeconds([double]$n.seconds)
$timer.Add_Tick({ $script:w.Close() }); $timer.Start()
if ($n.sound) { if ($n.seconds -gt 60) { [Media.SystemSounds]::Exclamation.Play() } else { [Media.SystemSounds]::Asterisk.Play() } }
[void]$w.ShowDialog()
[Console]::Out.Write($script:said)
