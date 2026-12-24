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
DisableWelcomePage=no
WizardImageFile=wizard.bmp
WizardSmallImageFile=wizard-small.bmp
WizardSizePercent=110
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
UninstallDisplayIcon={app}\LimitRelay.exe

[Messages]
WelcomeLabel1=Welcome to LimitRelay
WelcomeLabel2=Your AI coding limits by the clock, and your work moves on when one runs out.%n%nVersion [ver] installs for you only: no administrator, and nothing else to install first.
FinishedHeadingLabel=LimitRelay is ready
FinishedLabel=Your limits are on the taskbar. If you like it, please consider sponsoring the project.

[Tasks]
Name: "desktop"; Description: "Add a LimitRelay icon to the desktop"
Name: "login"; Description: "Start LimitRelay when I sign in"

[InstallDelete]
; a new version has its own files: none of the old ones may stay behind
Type: filesandordirs; Name: "{app}\app"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
; an app of its own, with its own identity: a shortcut to node.exe is listed by Windows as Node.js
Name: "{userprograms}\LimitRelay"; Filename: "{app}\LimitRelay.exe"; WorkingDir: "{app}"; AppUserModelID: "WasiAxis.LimitRelay"
Name: "{userdesktop}\LimitRelay"; Filename: "{app}\LimitRelay.exe"; WorkingDir: "{app}"; AppUserModelID: "WasiAxis.LimitRelay"; Tasks: desktop

[Run]
Filename: "{app}\node\node.exe"; Parameters: """{app}\app\bin\limitrelay.js"" widget login"; Flags: runhidden; Tasks: login; Check: not WizardSilent
Filename: "{app}\LimitRelay.exe"; Flags: nowait postinstall skipifsilent; Description: "Show my limits on the taskbar now"
Filename: "https://github.com/wasiaxis/limitrelay/blob/main/SPONSORS.md"; Flags: shellexec nowait postinstall skipifsilent unchecked; Description: "Sponsor LimitRelay (opens a web page)"
; an update runs without the wizard: put the widget back
Filename: "{app}\node\node.exe"; Parameters: """{app}\app\bin\limitrelay.js"" widget start"; Flags: runhidden nowait; Check: IsUpdate

[UninstallRun]
Filename: "{app}\node\node.exe"; Parameters: """{app}\app\bin\limitrelay.js"" uninstall"; Flags: runhidden; RunOnceId: "limitrelay"

[Code]
var Updating: Boolean;

// run by hand over a copy that is already there: say so first
function InitializeSetup: Boolean;
var Have, Question: String;
begin
  Result := True;
  if WizardSilent then Exit;
  if not RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{7C1B0B2E-5B0E-4E0A-9D2B-5C9B7E3A1F4D}_is1', 'DisplayVersion', Have) then Exit;
  if Have = '{#Version}' then
    Question := 'LimitRelay ' + Have + ' is already installed.' + #13#10#13#10 + 'Install it again?'
  else
    Question := 'LimitRelay ' + Have + ' is installed.' + #13#10#13#10 + 'Replace it with version {#Version}? Your settings are kept.';
  Result := MsgBox(Question, mbConfirmation, MB_YESNO) = IDYES;
end;

// the progress page says what is happening, not the name of every file
procedure CurPageChanged(Page: Integer);
begin
  if Page <> wpInstalling then Exit;
  WizardForm.FilenameLabel.Visible := False;
  WizardForm.StatusLabel.Caption := 'Installing LimitRelay and the Node.js it runs on...';
end;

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

procedure CurInstallProgressChanged(Progress, Max: Integer);
begin
  WizardForm.StatusLabel.Caption := 'Installing LimitRelay and the Node.js it runs on...';
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if Step <> usPostUninstall then Exit;
  SetPath(ExpandConstant('{app}\bin'), False);
  SetPath(ExpandConstant('{app}\node'), False);
end;
