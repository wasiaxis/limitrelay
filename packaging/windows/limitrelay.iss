; The Windows installer. Built by packaging/windows/build.ps1; installs for one person, no administrator needed.
#define App "LimitRelay"

[Setup]
AppId={{7C1B0B2E-5B0E-4E0A-9D2B-5C9B7E3A1F4D}
AppName={#App}
AppVersion={#Version}
AppPublisher=WasiAxis
AppPublisherURL=https://github.com/wasiaxis/limitrelay
AppSupportURL=https://github.com/wasiaxis/limitrelay/issues
DefaultDirName={localappdata}\Programs\LimitRelay
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
LicenseFile={#Stage}\app\LICENSE
InfoBeforeFile=privacy.txt
SetupIconFile=limitrelay.ico
VersionInfoVersion={#Version}
VersionInfoProductName={#App}
VersionInfoProductVersion={#Version}
VersionInfoCompany=WasiAxis
VersionInfoDescription=LimitRelay setup
OutputDir={#Out}
OutputBaseFilename=LimitRelay-Setup-x64
ArchitecturesAllowed=x64compatible
ChangesEnvironment=yes
CloseApplications=force
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName={#App}
UninstallDisplayIcon={app}\limitrelay.ico

[Tasks]
Name: "login"; Description: "Start the widget when I sign in"

[InstallDelete]
; a new version has its own files: none of the old ones may stay behind
Type: filesandordirs; Name: "{app}\app"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
Source: "limitrelay.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
; conhost --headless: no console window flashes up
Name: "{userprograms}\LimitRelay"; Filename: "{sys}\conhost.exe"; Parameters: "--headless ""{app}\node\node.exe"" ""{app}\app\bin\limitrelay.js"" widget launch"; WorkingDir: "{%USERPROFILE}"; IconFilename: "{app}\limitrelay.ico"

[Run]
Filename: "{app}\node\node.exe"; Parameters: """{app}\app\bin\limitrelay.js"" widget login"; Flags: runhidden; Tasks: login; Check: not WizardSilent
Filename: "{app}\node\node.exe"; Parameters: """{app}\app\bin\limitrelay.js"" widget launch"; Flags: runhidden nowait postinstall skipifsilent; Description: "Show my limits on the taskbar now"
; an update runs without the wizard: put the widget back
Filename: "{app}\node\node.exe"; Parameters: """{app}\app\bin\limitrelay.js"" widget start"; Flags: runhidden nowait; Check: IsUpdate

[UninstallRun]
Filename: "{app}\node\node.exe"; Parameters: """{app}\app\bin\limitrelay.js"" uninstall"; Flags: runhidden; RunOnceId: "limitrelay"

[Code]
var Updating: Boolean;

function IsUpdate: Boolean;
begin
  Result := Updating and WizardSilent;
end;

// the running widget holds node.exe open
function PrepareToInstall(var NeedsRestart: Boolean): String;
var Code: Integer;
begin
  Updating := FileExists(ExpandConstant('{app}\app\bin\limitrelay.js'));
  if Updating then
    Exec(ExpandConstant('{app}\node\node.exe'), '"' + ExpandConstant('{app}\app\bin\limitrelay.js') + '" widget stop', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Result := '';
end;

procedure SetPath(Folder: String; Add: Boolean);
var Path: String; P: Integer;
begin
  if not RegQueryStringValue(HKCU, 'Environment', 'Path', Path) then Path := '';
  Path := ';' + Path + ';';
  P := Pos(';' + Lowercase(Folder) + ';', Lowercase(Path));
  if P > 0 then Delete(Path, P, Length(Folder) + 1);
  // at the end, so it never comes before anything already there
  if Add then Path := Path + Folder + ';';
  RegWriteExpandStringValue(HKCU, 'Environment', 'Path', Copy(Path, 2, Length(Path) - 2));
end;

// a copy installed from a terminal would still answer `limitrelay`: say where it is and how to remove it
procedure TellOtherCopy;
var Code, N: Integer; List: String; Found: TArrayOfString; Others: String;
begin
  List := ExpandConstant('{tmp}\copies.txt');
  Exec(ExpandConstant('{cmd}'), '/c where limitrelay > "' + List + '"', '', SW_HIDE, ewWaitUntilTerminated, Code);
  if not LoadStringsFromFile(List, Found) then Exit;
  Others := '';
  for N := 0 to GetArrayLength(Found) - 1 do
    if Pos(Lowercase(ExpandConstant('{app}')), Lowercase(Found[N])) = 0 then Others := Others + #13#10 + '   ' + Found[N];
  if Others <> '' then
    MsgBox('LimitRelay is also installed another way on this computer:' + Others + #13#10#13#10 +
      'The widget now runs from this setup, and both use the same settings and figures. To keep one copy only, remove the other with the tool that installed it, for example:' + #13#10 +
      '   npm uninstall -g limitrelay' + #13#10 + '   scoop uninstall limitrelay' + #13#10 +
      'For the PowerShell install command, delete the folder %LOCALAPPDATA%\limitrelay.', mbInformation, MB_OK);
end;

procedure CurStepChanged(Step: TSetupStep);
var Code: Integer;
begin
  if Step <> ssPostInstall then Exit;
  SetPath(ExpandConstant('{app}\bin'), True);
  // hooks and panels call `node`: offer ours only when there is none
  if not (Exec(ExpandConstant('{cmd}'), '/c where node', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0)) then
    SetPath(ExpandConstant('{app}\node'), True);
  if not WizardSilent then TellOtherCopy;
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if Step <> usPostUninstall then Exit;
  SetPath(ExpandConstant('{app}\bin'), False);
  SetPath(ExpandConstant('{app}\node'), False);
end;
