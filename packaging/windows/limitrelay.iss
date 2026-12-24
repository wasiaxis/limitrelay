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
WelcomeLabel2=Your AI coding limits by the clock, and your work moves on when one runs out.%n%nVersion {#Version} installs for you only: no administrator, and nothing else to install first.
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
Source: "uninstall.bmp"; DestDir: "{app}"; Flags: ignoreversion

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
  if Step = ssDone then
    RegWriteStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{7C1B0B2E-5B0E-4E0A-9D2B-5C9B7E3A1F4D}_is1', 'UninstallString',
      '"' + ExpandConstant('{uninstallexe}') + '" /SILENT /FEEDBACK');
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

// ---- removing: one window of our own that asks why; nothing is sent unless the person submits it ----

var Reasons: array[0..5] of TNewRadioButton;
    Note: TNewEdit;
    Share: TNewCheckBox;
    Feedback: String;

function Hex(B: Integer): String;
begin
  Result := '%' + Copy('0123456789ABCDEF', B div 16 + 1, 1) + Copy('0123456789ABCDEF', B mod 16 + 1, 1);
end;

function Encode(S: String): String;
var N, C: Integer;
begin
  Result := '';
  for N := 1 to Length(S) do begin
    C := Ord(S[N]);
    if ((C >= 48) and (C <= 57)) or ((C >= 65) and (C <= 90)) or ((C >= 97) and (C <= 122)) then Result := Result + S[N]
    else if C < 128 then Result := Result + Hex(C)
    else if C < 2048 then Result := Result + Hex(192 + C div 64) + Hex(128 + C mod 64)
    else Result := Result + Hex(224 + C div 4096) + Hex(128 + (C div 64) mod 64) + Hex(128 + C mod 64);
  end;
end;

function Line(Form: TSetupForm; Words: String; Top, Size: Integer; Bold: Boolean): TNewStaticText;
begin
  Result := TNewStaticText.Create(Form);
  Result.Parent := Form;
  Result.Left := ScaleX(28);
  Result.Top := ScaleY(Top);
  Result.AutoSize := False;
  Result.Width := Form.ClientWidth - ScaleX(56);
  Result.Height := ScaleY(Size * 2 + 2);
  Result.WordWrap := True;
  Result.Font.Size := Size;
  if Bold then Result.Font.Style := [fsBold];
  Result.Caption := Words;
end;

procedure Place(Control: TControl; Left, Top, Width, Height: Integer);
begin
  Control.SetBounds(ScaleX(Left), ScaleY(Top), ScaleX(Width), ScaleY(Height));
end;

function AskWhy: Boolean;
var Form: TSetupForm; Banner: TBitmapImage; Foot: TPanel; Go, Keep: TNewButton; N: Integer; Words: array[0..5] of String;
begin
  Words[0] := 'It was hard to set up';
  Words[1] := 'My limits did not show, or were wrong';
  Words[2] := 'The widget looks or behaves badly';
  Words[3] := 'I do not need it now';
  Words[4] := 'Another tool does it better';
  Words[5] := 'Something else';
#if Ver >= EncodeVer(6,6,0)
  Form := CreateCustomForm(ScaleX(480), ScaleY(502), True, True);
#else
  Form := CreateCustomForm;
  Form.ClientWidth := ScaleX(480);
  Form.ClientHeight := ScaleY(502);
#endif
  try
    Form.Caption := 'Uninstall LimitRelay';
    Form.Color := clWindow;
    Form.Font.Name := 'Segoe UI';
    Form.Position := poScreenCenter;

    Banner := TBitmapImage.Create(Form);
    Banner.Parent := Form;
    Place(Banner, 0, 0, 480, 112);
    Banner.Stretch := True;
    Banner.Bitmap.LoadFromFile(ExpandConstant('{app}\uninstall.bmp'));

    Line(Form, 'What made you decide?', 130, 11, True);
    for N := 0 to 5 do begin
      Reasons[N] := TNewRadioButton.Create(Form);
      Reasons[N].Parent := Form;
      Place(Reasons[N], 30, 162 + N * 28, 420, 22);
      Reasons[N].Caption := Words[N];
    end;
    Line(Form, 'Anything else we should know? (optional)', 338, 9, False);
    Note := TNewEdit.Create(Form);
    Note.Parent := Form;
    Place(Note, 28, 360, 424, 24);
    Share := TNewCheckBox.Create(Form);
    Share.Parent := Form;
    Place(Share, 28, 394, 424, 22);
    Share.Caption := 'Open a public GitHub page with my answer, for me to send';
    Share.Checked := True;

    // a quiet strip along the bottom for the buttons, as Windows' own windows have
    Foot := TPanel.Create(Form);
    Foot.Parent := Form;
    Place(Foot, 0, 434, 480, 68);
    Foot.BevelOuter := bvNone;
    Foot.ParentBackground := False;
    Foot.Color := clBtnFace;
    Keep := TNewButton.Create(Form);
    Keep.Parent := Foot;
    Place(Keep, 204, 18, 140, 32);
    Keep.Caption := 'Keep LimitRelay';
    Keep.ModalResult := mrCancel;
    Keep.Default := True;
    Keep.Cancel := True;
    Go := TNewButton.Create(Form);
    Go.Parent := Foot;
    Place(Go, 354, 18, 100, 32);
    Go.Caption := 'Uninstall';
    Go.ModalResult := mrOk;

    Form.ActiveControl := Keep;
    Result := Form.ShowModal = mrOk;
    Feedback := '';
    if Result and Share.Checked then begin
      for N := 0 to 5 do if Reasons[N].Checked then Feedback := Words[N];
      if Trim(Note.Text) <> '' then Feedback := Feedback + #10 + Trim(Note.Text);
    end;
  finally
    Form.Free;
  end;
end;

// Settings runs the uninstaller with /FEEDBACK; scripts and updates do not, and see no window
function Asked: Boolean;
var N: Integer;
begin
  Result := False;
  for N := 1 to ParamCount do
    if CompareText(ParamStr(N), '/FEEDBACK') = 0 then Result := True;
end;

function InitializeUninstall: Boolean;
begin
  Result := True;
  if Asked then Result := AskWhy;
end;

procedure DeinitializeUninstall;
var Code: Integer;
begin
  if Feedback <> '' then
    ShellExec('open', 'https://github.com/wasiaxis/limitrelay/issues/new?title=' + Encode('Why I uninstalled (Windows {#Version})') + '&body=' + Encode(Feedback), '', '', SW_SHOWNORMAL, ewNoWait, Code);
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if Step <> usPostUninstall then Exit;
  SetPath(ExpandConstant('{app}\bin'), False);
  SetPath(ExpandConstant('{app}\node'), False);
end;
