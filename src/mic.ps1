# Windows: writes what the microphone hears to a file until another file appears. mic.ps1 <wav> <stop> <seconds>
param([string]$Wav, [string]$Stop, [int]$Longest)
Add-Type -Namespace LimitRelay -Name Mic -MemberDefinition @'
[DllImport("winmm.dll", CharSet = CharSet.Unicode)] public static extern int mciSendString(string command, System.Text.StringBuilder answer, int size, IntPtr window);
[DllImport("winmm.dll", CharSet = CharSet.Unicode)] public static extern bool mciGetErrorString(int error, System.Text.StringBuilder text, int size);
'@
function Send($command) {
  $error_ = [LimitRelay.Mic]::mciSendString($command, $null, 0, [IntPtr]::Zero)
  if ($error_ -ne 0) {
    $text = New-Object Text.StringBuilder 256
    [void][LimitRelay.Mic]::mciGetErrorString($error_, $text, 256)
    [Console]::Error.WriteLine($text.ToString()); exit 1
  }
}
Send 'open new type waveaudio alias said'
Send 'set said time format ms bitspersample 16 channels 1 samplespersec 16000 bytespersec 32000 alignment 2'
Send 'record said'
[Console]::Error.WriteLine('listening')
$until = (Get-Date).AddSeconds($Longest)
while ((Get-Date) -lt $until -and -not (Test-Path -LiteralPath $Stop)) { Start-Sleep -Milliseconds 50 }
Send 'stop said'
Send ('save said "' + $Wav + '"')
Send 'close said'
