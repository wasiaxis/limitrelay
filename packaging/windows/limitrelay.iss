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
; nothing is closed: what is in use is moved aside instead, see PrepareToInstall
CloseApplications=no
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName={#App}
UninstallDisplayIcon={app}\LimitRelay.exe

[Messages]
WelcomeLabel1=Welcome to LimitRelay
WelcomeLabel2=Your AI coding limits by the clock, and your work moves on when one runs out.%n%nVersion {#Version} installs for you only: no administrator, and nothing else to install first.
FinishedHeadingLabel=LimitRelay is ready
FinishedLabel=Your limits are on the taskbar; click them for everything.%n%n1. Close and reopen any AI session or terminal already open.%n2. In Codex, type /statusline once and pick LimitRelay limits.%n%nIf you like it, please consider sponsoring.

[Tasks]
Name: "desktop"; Description: "Add a LimitRelay icon to the desktop"
Name: "login"; Description: "Start LimitRelay when I sign in"
Name: "connect"; Description: "Show my limits inside Claude Code, Codex, OpenCode, Antigravity and under them in the terminal"
Name: "counts"; Description: "Share anonymous feature counts to help decide what to build (no names, accounts, chats or files)"; Flags: unchecked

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
var Updating, Aside, Installed: Boolean;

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

// what an earlier update moved aside; a program still running keeps its own until the next one
procedure Sweep;
var Found: TFindRec;
begin
  if not FindFirst(ExpandConstant('{app}\node\old-*.exe'), Found) then Exit;
  try
    repeat DeleteFile(ExpandConstant('{app}\node\') + Found.Name); until not FindNext(Found);
  finally
    FindClose(Found);
  end;
end;

// The old version is moved aside, never deleted first: if setup stops halfway it is put back.
// Windows lets a running program be renamed but not replaced, so open chats and the widget may go on.
function PrepareToInstall(var NeedsRestart: Boolean): String;
var Code, N: Integer; Old, Node: String;
begin
  Old := ExpandConstant('{app}\app');
  Node := ExpandConstant('{app}\node\node.exe');
  // also when an earlier update lost the program folder: the widget is still to be put back
  Updating := FileExists(Node);
  if FileExists(Old + '\bin\limitrelay.js') then
    Exec(ExpandConstant('{app}\node\node.exe'), '"' + ExpandConstant('{app}\app\bin\limitrelay.js') + '" widget stop', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Sweep;
  if FileExists(Node) then
    RenameFile(Node, ExpandConstant('{app}\node\old-') + GetDateTimeString('yyyymmddhhnnss', #0, #0) + '.exe');
  if FileExists(Old + '\bin\limitrelay.js') then begin
    DelTree(Old + '.old', True, True, True);
    // a file being read at this moment holds the folder for an instant
    for N := 1 to 20 do begin
      Aside := RenameFile(Old, Old + '.old');
      if Aside then Break;
      Sleep(500);
    end;
  end;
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
// ---- what is already here: one page that asks what to do with it ----

const UninstallKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{7C1B0B2E-5B0E-4E0A-9D2B-5C9B7E3A1F4D}_is1';

var
  Choices: TWizardPage;
  Have, Here: String;                     // the version and folder this setup installed before
  Folders, Kinds: TArrayOfString;         // other copies, and the tool each came from
  Repair, Remove, Replace, Keep: TNewRadioButton;
  Leaving: Boolean;

procedure FindCopies;
var Code, N, M, Count: Integer; List, Folder, Low, Kind: String; Found: TArrayOfString; Seen: Boolean;
begin
  List := ExpandConstant('{tmp}\copies.txt');
  Exec(ExpandConstant('{cmd}'), '/c where limitrelay > "' + List + '"', '', SW_HIDE, ewWaitUntilTerminated, Code);
  if not LoadStringsFromFile(List, Found) then Exit;
  for N := 0 to GetArrayLength(Found) - 1 do begin
    Folder := ExtractFileDir(Found[N]);
    Low := Lowercase(Folder) + '\';
    if (Folder = '') or ((Here <> '') and (Pos(Lowercase(Here), Low) = 1)) or (Pos(Lowercase(ExpandConstant('{localappdata}\Programs\LimitRelay\')), Low) = 1) then Continue;
    Seen := False;
    for M := 0 to GetArrayLength(Folders) - 1 do
      if CompareText(Folders[M], Folder) = 0 then Seen := True;
    if Seen then Continue;
    if Pos('\scoop\', Low) > 0 then Kind := 'Scoop'
    else if Pos('\pnpm\', Low) > 0 then Kind := 'pnpm'
    else if Pos('\.bun\', Low) > 0 then Kind := 'Bun'
    else if Pos('\yarn\', Low) > 0 then Kind := 'Yarn'
    else if CompareText(Folder, ExpandConstant('{localappdata}\limitrelay\bin')) = 0 then Kind := 'the PowerShell command'
    else if FileExists(Folder + '\node_modules\limitrelay\package.json') then Kind := 'npm'
    else Kind := 'another tool';
    Count := GetArrayLength(Folders);
    SetArrayLength(Folders, Count + 1);
    SetArrayLength(Kinds, Count + 1);
    Folders[Count] := Folder;
    Kinds[Count] := Kind;
  end;
end;

function Say(Parent: TWinControl; Text: String; Top, Height: Integer; Bold: Boolean): TNewStaticText;
begin
  Result := TNewStaticText.Create(Choices);
  Result.Parent := Parent;
  Result.AutoSize := False;
  Result.WordWrap := True;
  Result.SetBounds(0, ScaleY(Top), Parent.Width, ScaleY(Height));
  if Bold then Result.Font.Style := [fsBold];
  Result.Caption := Text;
end;

// a panel of its own for each question, so that their round buttons do not switch each other off
function Question(Title: String; Top: Integer; var First, Second: TNewRadioButton; FirstText, SecondText: String): TPanel;
begin
  Result := TPanel.Create(Choices);
  Result.Parent := Choices.Surface;
  Result.SetBounds(0, ScaleY(Top), Choices.SurfaceWidth, ScaleY(78));
  Result.BevelOuter := bvNone;
  Result.ParentBackground := False;
  Result.Color := Choices.Surface.Color;
  Say(Result, Title, 0, 20, True);
  First := TNewRadioButton.Create(Choices);
  First.Parent := Result;
  First.SetBounds(ScaleX(8), ScaleY(24), Result.Width - ScaleX(8), ScaleY(22));
  First.Caption := FirstText;
  First.Checked := True;
  Second := TNewRadioButton.Create(Choices);
  Second.Parent := Result;
  Second.SetBounds(ScaleX(8), ScaleY(48), Result.Width - ScaleX(8), ScaleY(22));
  Second.Caption := SecondText;
end;

procedure InitializeWizard;
var Top, N: Integer; Doing, Names, Where: String;
begin
  if not RegQueryStringValue(HKCU, UninstallKey, 'DisplayVersion', Have) then Have := '';
  if not RegQueryStringValue(HKCU, UninstallKey, 'InstallLocation', Here) then Here := '';
  FindCopies;
  if (Have = '') and (GetArrayLength(Folders) = 0) then Exit;
  Choices := CreateCustomPage(wpWelcome, 'LimitRelay is already on this computer', 'Choose what to do, then press Next.');
  Top := 0;
  if Have <> '' then begin
    if Have = '{#Version}' then Doing := 'Repair it (your settings are kept)'
    else Doing := 'Update it to {#Version} (your settings are kept)';
    Question('Version ' + Have + ' is installed by this setup.', Top, Repair, Remove, Doing, 'Uninstall it');
    Top := Top + 92;
  end;
  if GetArrayLength(Folders) > 0 then begin
    Names := '';
    Where := '';
    for N := 0 to GetArrayLength(Folders) - 1 do begin
      if Pos(Kinds[N], Names) = 0 then begin
        if Names <> '' then Names := Names + ' and ';
        Names := Names + Kinds[N];
      end;
      Where := Where + Folders[N] + #13#10;
    end;
    Question('Another copy, installed with ' + Names + ', is here too.', Top, Replace, Keep,
      'Replace it: move everything to this setup, then remove that one', 'Keep both (they share your settings)');
    Say(Choices.Surface, Where, Top + 84, 48, False).Font.Color := clGray;
  end;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var Code: Integer;
begin
  Result := True;
  if (Choices = nil) or (CurPageID <> Choices.ID) or (Remove = nil) then Exit;
  if not Remove.Checked then Exit;
  // the uninstaller asks in its own window; this one steps aside
  if Exec(Here + 'unins000.exe', '/SILENT /FEEDBACK', '', SW_SHOWNORMAL, ewNoWait, Code) then begin
    Leaving := True;
    WizardForm.Close;
  end else
    MsgBox('The uninstaller could not be started. Remove LimitRelay from Windows Settings, Apps.', mbError, MB_OK);
  Result := False;
end;

procedure CancelButtonClick(CurPageID: Integer; var Cancel, Confirm: Boolean);
begin
  if Leaving then Confirm := False;
end;

// run by hand, the page decides; scripts and updates leave other copies alone unless told /OTHER=replace
function Replacing: Boolean;
begin
  if WizardSilent then Result := CompareText(ExpandConstant('{param:other|keep}'), 'replace') = 0
  else Result := (Replace <> nil) and Replace.Checked;
end;

procedure MoveOver;
var Code, N: Integer; Tool, Command, Failed: String;
begin
  Tool := ExpandConstant('{app}\node\node.exe');
  // nothing to move when both are kept, or when an update runs on its own
  if (GetArrayLength(Folders) > 0) and not Replacing then Exit;
  if WizardSilent and not Replacing then Exit;
  WizardForm.StatusLabel.Caption := 'Pointing your status lines and sign-in at this copy...';
  Exec(Tool, '"' + ExpandConstant('{app}\app\bin\limitrelay.js') + '" adopt', '', SW_HIDE, ewWaitUntilTerminated, Code);
  if GetArrayLength(Folders) = 0 then Exit;
  Exec(Tool, '"' + ExpandConstant('{app}\app\bin\limitrelay.js') + '" widget stop', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Failed := '';
  for N := 0 to GetArrayLength(Folders) - 1 do begin
    WizardForm.StatusLabel.Caption := 'Removing the copy installed with ' + Kinds[N] + '...';
    Command := '';
    if Kinds[N] = 'npm' then Command := 'npm uninstall -g limitrelay'
    else if Kinds[N] = 'pnpm' then Command := 'pnpm remove -g limitrelay'
    else if Kinds[N] = 'Bun' then Command := 'bun remove -g limitrelay'
    else if Kinds[N] = 'Yarn' then Command := 'yarn global remove limitrelay'
    else if Kinds[N] = 'Scoop' then Command := 'scoop uninstall limitrelay';
    if Command <> '' then Exec(ExpandConstant('{cmd}'), '/c ' + Command, '', SW_HIDE, ewWaitUntilTerminated, Code)
    else if (Kinds[N] = 'the PowerShell command') and FileExists(ExpandConstant('{localappdata}\limitrelay\current\bin\limitrelay.js')) then begin
      DelTree(ExpandConstant('{localappdata}\limitrelay'), True, True, True);
      SetPath(Folders[N], False);
    end;
    if FileExists(Folders[N] + '\limitrelay.cmd') then Failed := Failed + #13#10 + '   ' + Folders[N];
  end;
  if Failed <> '' then
    SuppressibleMsgBox('This copy could not be removed. Remove it with the tool that installed it:' + Failed, mbInformation, MB_OK, IDOK);
end;

// connect the AI tools; an update on its own leaves them as the person left them
procedure Connect;
var Code: Integer;
begin
  if not WizardIsTaskSelected('connect') or IsUpdate then Exit;
  WizardForm.StatusLabel.Caption := 'Connecting your AI tools...';
  Exec(ExpandConstant('{app}\node\node.exe'), '"' + ExpandConstant('{app}\app\bin\limitrelay.js') + '" setup --quiet', '', SW_HIDE, ewWaitUntilTerminated, Code);
  if Code = 3 then
    SuppressibleMsgBox('PowerShell on this computer does not load profile scripts, so the panel under your tools is left off.' + #13#10#13#10 +
      'To turn it on, open PowerShell and run:' + #13#10#13#10 + '   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned' + #13#10 + '   limitrelay setup shell', mbInformation, MB_OK, IDOK);
end;

// anonymous feature counts follow the tick box; an update nobody watches changes nothing
procedure Counts;
var Code: Integer; Answer: String;
begin
  if WizardSilent then Exit;
  if WizardIsTaskSelected('counts') then Answer := 'on' else Answer := 'off';
  Exec(ExpandConstant('{app}\node\node.exe'), '"' + ExpandConstant('{app}\app\bin\limitrelay.js') + '" counts ' + Answer, '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

procedure CurStepChanged(Step: TSetupStep);
var Code: Integer;
begin
  if Step = ssDone then
    RegWriteStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{7C1B0B2E-5B0E-4E0A-9D2B-5C9B7E3A1F4D}_is1', 'UninstallString',
      '"' + ExpandConstant('{uninstallexe}') + '" /SILENT /FEEDBACK');
  if Step <> ssPostInstall then Exit;
  Installed := True;
  DelTree(ExpandConstant('{app}\app.old'), True, True, True);
  Sweep;
  SetPath(ExpandConstant('{app}\bin'), True);
  // hooks and panels call `node`: offer ours only when there is none
  if not (Exec(ExpandConstant('{cmd}'), '/c where node', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0)) then
    SetPath(ExpandConstant('{app}\node'), True);
  MoveOver;
  Connect;
  Counts;
end;

// stopped before the new version was in place: the one that worked comes back
procedure DeinitializeSetup;
var Found: TFindRec; Node: String;
begin
  if Installed or not Updating then Exit;
  if Aside then begin
    DelTree(ExpandConstant('{app}\app'), True, True, True);
    RenameFile(ExpandConstant('{app}\app.old'), ExpandConstant('{app}\app'));
  end;
  Node := ExpandConstant('{app}\node\');
  if not FileExists(Node + 'node.exe') and FindFirst(Node + 'old-*.exe', Found) then begin
    RenameFile(Node + Found.Name, Node + 'node.exe');
    FindClose(Found);
  end;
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

// everything is placed as a share of the window there really is, however Windows scaled it
function Across(Form: TSetupForm; N: Integer): Integer;
begin
  Result := N * Form.ClientWidth div 480;
end;

function Down(Form: TSetupForm; N: Integer): Integer;
begin
  Result := N * Form.ClientHeight div 502;
end;

function Line(Form: TSetupForm; Words: String; Top, Size: Integer; Bold: Boolean): TNewStaticText;
begin
  Result := TNewStaticText.Create(Form);
  Result.Parent := Form;
  Result.Left := Across(Form, 28);
  Result.Top := Down(Form, Top);
  Result.AutoSize := False;
  Result.Width := Form.ClientWidth - Across(Form, 56);
  Result.Height := Down(Form, Size * 2 + 2);
  Result.WordWrap := True;
  Result.Font.Size := Size;
  if Bold then Result.Font.Style := [fsBold];
  Result.Caption := Words;
end;

procedure Place(Form: TSetupForm; Control: TControl; Left, Top, Width, Height: Integer);
begin
  Control.SetBounds(Across(Form, Left), Down(Form, Top), Across(Form, Width), Down(Form, Height));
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
  // Inno Setup scales these for the screen itself: scaled here as well, they leave an empty margin
  Form := CreateCustomForm(480, 502, True, True);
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
    Place(Form, Banner, 0, 0, 480, 112);
    Banner.Stretch := True;
    Banner.Bitmap.LoadFromFile(ExpandConstant('{app}\uninstall.bmp'));

    Line(Form, 'What made you decide?', 130, 11, True);
    for N := 0 to 5 do begin
      Reasons[N] := TNewRadioButton.Create(Form);
      Reasons[N].Parent := Form;
      Place(Form, Reasons[N], 30, 162 + N * 28, 420, 22);
      Reasons[N].Caption := Words[N];
    end;
    Line(Form, 'Anything else we should know? (optional)', 338, 9, False);
    Note := TNewEdit.Create(Form);
    Note.Parent := Form;
    Place(Form, Note, 28, 360, 424, 24);
    Share := TNewCheckBox.Create(Form);
    Share.Parent := Form;
    Place(Form, Share, 28, 394, 424, 22);
    Share.Caption := 'Open a public GitHub page with my answer, for me to send';
    Share.Checked := True;

    // a quiet strip along the bottom for the buttons, as Windows' own windows have
    Foot := TPanel.Create(Form);
    Foot.Parent := Form;
    Place(Form, Foot, 0, 434, 480, 68);
    Foot.BevelOuter := bvNone;
    Foot.ParentBackground := False;
    Foot.Color := clBtnFace;
    Keep := TNewButton.Create(Form);
    Keep.Parent := Foot;
    Place(Form, Keep, 204, 18, 140, 32);
    Keep.Caption := 'Keep LimitRelay';
    Keep.ModalResult := mrCancel;
    Keep.Default := True;
    Keep.Cancel := True;
    Go := TNewButton.Create(Form);
    Go.Parent := Foot;
    Place(Form, Go, 354, 18, 100, 32);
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
  DelTree(ExpandConstant('{app}\node'), True, True, True);
end;
