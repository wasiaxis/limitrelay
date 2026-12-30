// The Windows twin of bridge.py: runs one CLI in a pseudo console a few lines shorter than the window and keeps the
// LimitRelay panel in those lines. Compiled on the spot by Windows PowerShell (C# 5), so users install nothing.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace LimitRelay
{
    public static class Bridge
    {
        [StructLayout(LayoutKind.Sequential)] struct COORD { public short X; public short Y; }
        [StructLayout(LayoutKind.Sequential)] struct RECT { public short Left, Top, Right, Bottom; }
        [StructLayout(LayoutKind.Sequential)] struct SCREEN { public COORD Size; public COORD Cursor; public short Attributes; public RECT Window; public COORD Max; }
        [StructLayout(LayoutKind.Sequential)] struct STARTUPINFO
        {
            public int cb; public IntPtr reserved, desktop, title; public int x, y, xSize, ySize, xChars, yChars, fill, flags;
            public short show, reserved2; public IntPtr reserved3, stdIn, stdOut, stdErr;
        }
        [StructLayout(LayoutKind.Sequential)] struct STARTUPINFOEX { public STARTUPINFO Info; public IntPtr Attributes; }
        [StructLayout(LayoutKind.Sequential)] struct PROCESS_INFORMATION { public IntPtr Process, Thread; public int ProcessId, ThreadId; }

        [DllImport("kernel32.dll", SetLastError = true)] static extern bool CreatePipe(out IntPtr read, out IntPtr write, IntPtr attributes, int size);
        [DllImport("kernel32.dll")] static extern int CreatePseudoConsole(COORD size, IntPtr input, IntPtr output, uint flags, out IntPtr console);
        [DllImport("kernel32.dll")] static extern int ResizePseudoConsole(IntPtr console, COORD size);
        [DllImport("kernel32.dll")] static extern void ClosePseudoConsole(IntPtr console);
        [DllImport("kernel32.dll", SetLastError = true)] static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
        [DllImport("kernel32.dll", SetLastError = true)] static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attribute, IntPtr value, IntPtr size, IntPtr previous, IntPtr returned);
        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool CreateProcessW(string application, StringBuilder commandLine, IntPtr process, IntPtr thread, bool inherit, uint flags, IntPtr environment, string directory, ref STARTUPINFOEX startup, out PROCESS_INFORMATION information);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
        [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr process, out uint code);
        [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr process, uint code);
        [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int which);
        [DllImport("kernel32.dll")] static extern bool GetConsoleMode(IntPtr handle, out uint mode);
        [DllImport("kernel32.dll")] static extern bool SetConsoleMode(IntPtr handle, uint mode);
        [DllImport("kernel32.dll")] static extern uint GetConsoleCP();
        [DllImport("kernel32.dll")] static extern uint GetConsoleOutputCP();
        [DllImport("kernel32.dll")] static extern bool SetConsoleCP(uint page);
        [DllImport("kernel32.dll")] static extern bool SetConsoleOutputCP(uint page);
        [DllImport("kernel32.dll")] static extern bool GetConsoleScreenBufferInfo(IntPtr handle, out SCREEN info);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool ReadConsoleW(IntPtr handle, [Out] char[] buffer, int count, out int read, IntPtr control);

        static readonly object Lock = new object();
        static Stream Screen;
        static Stream ToChild;
        static IntPtr Console_;
        static string Folder = "";
        static List<string> Lines = new List<string>();
        static List<string> Details = new List<string>();
        static List<string> More = new List<string>();
        static List<string[]> Keys = new List<string[]>(); // key, request, label
        static int Rows = 30, Cols = 100, Height = 28, Keep = 2, Wanted = 2;
        static bool Dirty = true, Overlay = false, IsConsole = false;
        static DateTime Armed = DateTime.MinValue, LastOutput = DateTime.MinValue;
        static string Request = "";
        static string[] Spot = null; // kind, line, column, columns, rows, 12 or 24
        static Dictionary<string, string[]> Glyphs = new Dictionary<string, string[]>();
        static List<string> Shown = new List<string>();
        static DateTime Ticked = DateTime.MinValue;
        static volatile bool Done = false;

        static void Out(string text)
        {
            byte[] data = Encoding.UTF8.GetBytes(text);
            Screen.Write(data, 0, data.Length);
            Screen.Flush();
        }

        // "/lmr ..." typed in the chat box is for LimitRelay. The line, as far as it can be known: null after a key that may
        // change it unseen. The same rules as in bridge.py.
        static readonly Regex Token = new Regex("\x1b\\][^\\x07\x1b]*(?:\\x07|\x1b\\\\)|\x1b[P_^][^\x1b]*\x1b\\\\|\x1b\\[M[\\s\\S]{3}|\x1b\\[[<=>?]?[0-9;:]*[ -/]*[@-~]|\x1bO.|\x1b[\\s\\S]|[\\s\\S]");
        static readonly Regex Key = new Regex("^\x1b\\[(\\d+)(?::(\\d*))?(?::\\d*)?(?:;(\\d*)(?::(\\d))?)?(?:;[\\d:]*)?u$");
        static readonly Regex Ours = new Regex("^\\w{0,3}(/(?:lmr|limitrelay)(?:\\s.*)?)$");
        static readonly Regex Mode = new Regex("\x1b\\[\\?([\\d;]+)([hl])");
        static readonly int[] InputModes = { 1, 1000, 1002, 1003, 1004, 1006, 1015, 2004, 2031 };
        static string Line = "";
        static bool Pasting = false;

        /// where Enter was pressed on such a line, or -1
        static int Feed(string data, out string command)
        {
            command = null;
            foreach (Match m in Token.Matches(data))
            {
                string t = m.Value;
                Match key = Key.Match(t);
                if (key.Success)
                {
                    int code = int.Parse(key.Groups[1].Value);
                    string mods = key.Groups[3].Value == "" ? "1" : key.Groups[3].Value;
                    if (key.Groups[4].Value == "3" || (code >= 57344 && code <= 63743)) continue;
                    if (mods == "5" && (code == 99 || code == 117)) t = "\x03";
                    else if ((code == 13 || code == 127) && mods == "1") t = ((char)code).ToString();
                    else if ((mods == "1" || mods == "2") && code >= 32 && code != 127 && code < 0xd800)
                        t = ((char)(mods == "2" && key.Groups[2].Value != "" ? int.Parse(key.Groups[2].Value) : code)).ToString();
                }
                if (t == "\x1b[200~" || t == "\x1b[201~") Pasting = t == "\x1b[200~";
                else if ((t == "\r" || t == "\n") && Pasting) Line = null;
                else if (t == "\r")
                {
                    Match hit = Ours.Match(Line ?? "");
                    Line = "";
                    if (hit.Success) { command = hit.Groups[1].Value; return m.Index; }
                }
                else if (t == "\x03" || t == "\x15") Line = "";
                else if (t == "\x7f" || t == "\b") { if (!string.IsNullOrEmpty(Line)) Line = Line.Substring(0, Line.Length - 1); }
                else if (t[0] == '\x1b')
                {
                    if (t.Length == 1 && Line == "") continue; // stops the AI
                    if (t.Length > 2 && ("]P_^".IndexOf(t[1]) >= 0 || (t[1] == '[' && ("cRnytIOMm".IndexOf(t[t.Length - 1]) >= 0 || "?<M".IndexOf(t[2]) >= 0 || (t[t.Length - 2] == '3' && t.IndexOf(':') >= 0))))) continue;
                    Line = null;
                }
                else if (t[0] < ' ') Line = null;
                else if (Line != null) Line += t;
            }
            return -1;
        }

        // The whole screen, lent to a LimitRelay command. The CLI goes on meanwhile; what it writes is shown afterwards.
        [DllImport("kernel32.dll")] static extern bool SetConsoleCtrlHandler(CtrlHandler handler, bool add);
        [DllImport("kernel32.dll")] static extern bool FlushConsoleInputBuffer(IntPtr handle);
        delegate bool CtrlHandler(uint kind);
        static readonly CtrlHandler KeepOn = kind => Lent && kind < 2; // Ctrl+C is for the command there
        static readonly Dictionary<int, bool> Modes = new Dictionary<int, bool>();
        static readonly StringBuilder Held = new StringBuilder();
        static volatile bool Lent = false;
        static bool Alternate = false;
        static string Inside = null, InsideArgs = "";
        static System.Diagnostics.Process Command = null;
        static uint OldIn, OldOut, RawIn, RawOut;

        static void Show(string data)
        {
            foreach (Match m in Mode.Matches(data))
                foreach (string n in m.Groups[1].Value.Split(';')) { int mode; if (int.TryParse(n, out mode)) Modes[mode] = m.Groups[2].Value == "h"; }
            if (Lent) Held.Append(data); else Out(data);
        }

        static bool On(int mode) { bool on; return Modes.TryGetValue(mode, out on) && on; }
        static bool Off(int mode) { bool on; return Modes.TryGetValue(mode, out on) && !on; }

        /// runs on the thread that reads the keys, so that nothing else reads them meanwhile
        static void Lend(string line)
        {
            lock (Lock)
            {
                Alternate = On(47) || On(1047) || On(1049);
                var b = new StringBuilder(Alternate ? "" : "\x1b[?1049h");
                foreach (int n in InputModes) if (On(n)) b.Append("\x1b[?" + n + "l");
                Out(b.Append("\x1b[r\x1b[?7h\x1b[?25h\x1b[0m\x1b[2J\x1b[H").ToString());
                Lent = true;
                if (IsConsole) { SetConsoleMode(GetStdHandle(-10), OldIn); SetConsoleMode(GetStdHandle(-11), OldOut | 0x1 | 0x4); }
            }
            try
            {
                var start = new System.Diagnostics.ProcessStartInfo(Inside, InsideArgs);
                start.UseShellExecute = false;
                start.EnvironmentVariables["LIMITRELAY_LINE"] = line;
                Command = System.Diagnostics.Process.Start(start);
                Command.WaitForExit();
            }
            catch (Exception) { }
            lock (Lock) Back();
        }

        static void Back()
        {
            if (!Lent) return;
            Lent = false;
            Command = null;
            if (IsConsole) { SetConsoleMode(GetStdHandle(-10), RawIn); SetConsoleMode(GetStdHandle(-11), RawOut); FlushConsoleInputBuffer(GetStdHandle(-10)); }
            var b = new StringBuilder("\x1b[0m" + (Alternate ? "\x1b[2J" : "\x1b[?1049l"));
            foreach (int n in InputModes) if (On(n)) b.Append("\x1b[?" + n + "h");
            if (Off(7)) b.Append("\x1b[?7l");
            if (Off(25)) b.Append("\x1b[?25l");
            Measure();
            b.Append(Keep > 0 ? "\x1b\x37\x1b[1;" + Height + "r\x1b\x38" : "\x1b\x37\x1b[r\x1b\x38");
            Out(b.ToString() + (Alternate ? "" : Held.ToString()));
            Held.Length = 0;
            Repaint();
        }

        static bool Hosted = false; // the chat is in the LimitRelay window alone, which says how large it is
        static void Measure()
        {
            if (Hosted)
            {
                try
                {
                    var p = File.ReadAllText(Request + ".size").Trim().Split(' ');
                    Cols = Math.Max(20, Math.Min(500, int.Parse(p[0]))); Rows = Math.Max(5, Math.Min(300, int.Parse(p[1])));
                }
                catch (Exception) { }
                Keep = 0; Height = Rows;
                return;
            }
            SCREEN info;
            if (IsConsole && GetConsoleScreenBufferInfo(GetStdHandle(-11), out info))
            {
                Cols = info.Window.Right - info.Window.Left + 1;
                Rows = info.Window.Bottom - info.Window.Top + 1;
            }
            // the full panel only where the CLI still has 18 lines; else the two-line one
            Keep = Rows >= Wanted + 18 ? Wanted : Rows >= 10 ? Math.Min(Wanted, 2) : 0;
            Height = Rows - Keep;
        }

        static COORD Size(int rows) { COORD c = new COORD(); bool less = !Hosted && WantCols > 0; c.X = (short)(less ? Math.Min(Cols, WantCols) : Cols); c.Y = (short)(less ? Math.Max(1, Math.Min(Height, WantRows) - (Height - rows)) : rows); return c; }

        // columns and rows of the LimitRelay window, while its Terminal tab is open: the AI writes as large as that
        static int WantCols = 0, WantRows = 0;
        static bool Wants()
        {
            int cols = 0, rows = 0;
            try
            {
                string f = Request + ".size";
                if (!Hosted && File.Exists(f) && (DateTime.UtcNow - File.GetLastWriteTimeUtc(f)).TotalSeconds < 5)
                {
                    var p = File.ReadAllText(f).Trim().Split(' ');
                    cols = Math.Max(40, int.Parse(p[0])); rows = Math.Max(10, int.Parse(p[1]));
                }
            }
            catch (Exception) { cols = WantCols; rows = WantRows; }
            if (cols == WantCols && rows == WantRows) return false;
            WantCols = cols; WantRows = rows;
            return true;
        }

        static string Menu()
        {
            var items = new List<string>();
            foreach (var k in Keys) items.Add(k[0] + " " + k[2]);
            string text = " LimitRelay: " + (items.Count > 0 ? string.Join(" · ", items.ToArray()) : "nothing to switch to yet") + " · any other key cancels ";
            return "\x1b[7m" + text.Substring(0, Math.Min(text.Length, Math.Max(Cols - 1, 20)));
        }

        static void Draw()
        {
            var b = new StringBuilder("\x1b\x37");
            if (Keep > 0)
            {
                b.Append("\x1b[1;" + Height + "r");
                for (int i = 0; i < Keep; i++)
                {
                    string line = i < Lines.Count ? Lines[i] : "";
                    if (Armed != DateTime.MinValue && i == Keep - 1) line = Menu();
                    b.Append("\x1b[" + (Height + 1 + i) + ";1H\x1b[0m\x1b[2K" + line + "\x1b[0m");
                }
            }
            else if (Armed != DateTime.MinValue) b.Append("\x1b[" + Rows + ";1H\x1b[0m\x1b[2K" + Menu() + "\x1b[0m");
            Shown = new List<string>();
            Out(b.Append("\x1b\x38").ToString());
            Tick();
        }

        /// the time as the lines to draw: one, or three lines of large digits with the rest beside them
        static List<string> Clock(DateTime at)
        {
            var plain = System.Globalization.CultureInfo.InvariantCulture;
            bool all = Spot[5] == "24";
            string said = (all ? at.Hour : at.Hour % 12 == 0 ? 12 : at.Hour % 12).ToString(plain).PadLeft(2) + ":" + at.Minute.ToString("00", plain) + ":" + at.Second.ToString("00", plain);
            string part = "." + (at.Millisecond / 10).ToString("00", plain);
            string half = all ? "" : at.Hour < 12 ? "AM" : "PM";
            var lines = new List<string>();
            if (Spot[0] == "small")
            {
                lines.Add("\x1b[1;36m" + said + "\x1b[22;35m" + part + "\x1b[2;39m" + (half == "" ? "" : " " + half));
                return lines;
            }
            for (int i = 0; i < 3; i++)
            {
                var left = new List<string>(); var right = new List<string>();
                for (int n = 0; n < said.Length; n++) (n < 6 ? left : right).Add(Glyphs[said.Substring(n, 1)][i]);
                string beside = i == 0 ? "\x1b[1m" + (half == "" ? "   " : half) + "\x1b[22;35m" + part + " "
                    : "\x1b[2m" + at.ToString(i == 1 ? "ddd" : "d MMM", plain).PadRight(6);
                lines.Add("\x1b[1;36m" + string.Join(" ", left.ToArray()) + " \x1b[35m" + string.Join(" ", right.ToArray()) + "\x1b[0m  " + beside);
            }
            return lines;
        }

        /// writes only the lines of the clock that changed
        static void Tick()
        {
            Ticked = DateTime.Now;
            // lines made for another size of window: the clock waits for the next ones
            if (Spot == null || Keep == 0 || Spot[3] != Cols.ToString() || Spot[4] != Keep.ToString()) return;
            var lines = Clock(DateTime.Now);
            var b = new StringBuilder();
            for (int i = 0; i < lines.Count; i++)
                if (i >= Shown.Count || Shown[i] != lines[i]) b.Append("\x1b[" + (Height + 1 + int.Parse(Spot[1]) + i) + ";" + Spot[2] + "H\x1b[0m" + lines[i] + "\x1b[0m");
            Shown = lines;
            if (b.Length > 0) Out("\x1b[?2026h\x1b\x37" + b + "\x1b\x38\x1b[?2026l");
        }

        static void ShowList(List<string> list)
        {
            var b = new StringBuilder("\x1b\x37");
            for (int i = 0; i < Height; i++)
                b.Append("\x1b[" + (i + 1) + ";1H\x1b[0m\x1b[2K" + (i < list.Count ? " " + list[i] : ""));
            b.Append("\x1b[" + Height + ";1H\x1b[7m press any key to go back \x1b[0m\x1b\x38");
            Out(b.ToString());
        }

        // a size change makes the CLI paint its screen again after we drew over it
        static void Repaint()
        {
            ResizePseudoConsole(Console_, Size(Math.Max(Height - 1, 1)));
            Thread.Sleep(60);
            ResizePseudoConsole(Console_, Size(Height));
            Dirty = true;
        }

        static void Send(string text)
        {
            byte[] data = Encoding.UTF8.GetBytes(text);
            ToChild.Write(data, 0, data.Length);
            ToChild.Flush();
        }

        /// the LimitRelay command that was typed, if any
        static string Typed(string data)
        {
            lock (Typing) lock (Lock)
            {
                if (Overlay) { Overlay = false; Out("\x1b[2J"); Repaint(); return null; }
                if (Armed != DateTime.MinValue)
                {
                    Armed = DateTime.MinValue;
                    if (data == "\x1d") Send(data);
                    else if (data == "h" && Inside != null) { if (Keep == 0) Repaint(); return "/lmr keys"; }
                    else if (data == "o" && Inside != null) { if (Keep == 0) Repaint(); return "/lmr model"; }
                    else
                    {
                        foreach (var k in Keys)
                        {
                            if (data.Length == 0 || k[0] != data.Substring(0, 1)) continue;
                            if (k[0] == "l") { if (Keep == 0) Repaint(); return Inside == null ? null : ""; }
                            if (k[0] == "v" || k[0] == "p" || k[0] == "s" || k[0] == "f" || k[0] == "w") { Desk(k[0] == "w" ? "\"chat\"" : k[0] == "s" ? "\"listen\" \"--toggle\"" : k[0] == "v" ? "\"speak\" \"--toggle\"" : k[0] == "p" ? "\"picture\" \"--toggle\"" : "\"refresh\" \"--now\""); break; }
                            if (k[0] == "d" || k[0] == "m") { Overlay = true; ShowList(k[0] == "d" ? Details : More); return null; }
                            File.WriteAllText(Request, k[1], new UTF8Encoding(false));
                        }
                    }
                    Dirty = true;
                    if (Keep == 0) Repaint();
                    return null;
                }
                // F2 speaks, F3 reads the last answer aloud, F4 adds pictures: every way terminals write the keys
                string direct = data == "\x1bOQ" || data == "\x1b[12~" || data == "\x1b[Q" || data == "\x1b[1;1Q" ? "speak" : data == "\x1bOR" || data == "\x1b[13~" ? "listen" : data == "\x1bOS" || data == "\x1b[14~" || data == "\x1b[S" || data == "\x1b[1;1S" ? "picture" : null;
                if (Inside != null && direct != null && Desk("\"" + direct + "\" \"--toggle\"")) return null;
                // paste: src/desk.js puts in the pictures that were copied, or gives the key back when none were
                if (Inside != null && (data == "\x1b[17~" || data == "\x1b[17;1~") && Desk("\"chat\"")) return null;
                // and words with tabs in them, as copied from a table: it looks whether it was one
                if (Inside != null && (data == "\x16" || data == "\x1bv" || data == "\x1b[200~\x1b[201~" || (data.StartsWith("\x1b[200~", StringComparison.Ordinal) && data.EndsWith("\x1b[201~", StringComparison.Ordinal) && data.IndexOf('\t') > 0 && data.Length < 3000)))
                {
                    var hex = new StringBuilder();
                    foreach (byte c in new UTF8Encoding(false).GetBytes(data)) hex.Append(c.ToString("x2"));
                    if (Desk("\"picture\" \"--paste=" + hex + "\"")) return null;
                }
                int at = data.IndexOf('\x1d');
                string command;
                int ours = Feed(at < 0 ? data : data.Substring(0, at), out command);
                if (ours >= 0 && Inside != null)
                {
                    Send(data.Substring(0, ours));
                    // one by one: some CLIs take several at once for one key
                    foreach (char c in command) { Thread.Sleep(8); Send("\x7f"); }
                    return command;
                }
                if (at < 0) { Send(data); return null; }
                if (at > 0) Send(data.Substring(0, at));
                Armed = DateTime.Now;
                Dirty = true;
                LastOutput = DateTime.MinValue;
                return null;
            }
        }

        static void ReadKeys()
        {
            IntPtr input = GetStdHandle(-10);
            var chars = new char[4096];
            var bytes = new byte[4096];
            Stream pipe = IsConsole ? null : System.Console.OpenStandardInput();
            var decoder = Encoding.UTF8.GetDecoder();
            while (!Done)
            {
                int count;
                if (IsConsole) { if (!ReadConsoleW(input, chars, chars.Length, out count, IntPtr.Zero)) break; }
                else
                {
                    int n = pipe.Read(bytes, 0, bytes.Length);
                    if (n <= 0) break;
                    count = decoder.GetChars(bytes, 0, n, chars, 0);
                }
                if (count > 0) try { string command = Typed(new string(chars, 0, count)); if (command != null) Lend(command); } catch (IOException) { break; }
            }
        }

        // Remote control and alerts, only while one is on: what the CLI writes is kept in a file in the user's own folder, and what was
        // typed on the phone comes in another. src/remote.js is at the other end.
        static FileStream Far = null;

        static bool Fresh(string name) { return (DateTime.UtcNow - File.GetLastWriteTimeUtc(Path.Combine(Folder, name))).TotalSeconds < 30; }

        static void Forget()
        {
            if (Far != null) { Far.Dispose(); Far = null; }
            foreach (string f in Done ? new[] { Request + ".out", Request + ".keys", Request + ".said", Request + ".put" } : new[] { Request + ".out", Request + ".keys", Request + ".said" }) { try { File.Delete(f); } catch (Exception) { } }
        }

        /// from the start, on an empty screen: the CLI is asked to paint itself again
        static void Record()
        {
            Forget();
            try
            {
                Far = new FileStream(Request + ".out", FileMode.Create, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete, 1);
                byte[] head = Encoding.ASCII.GetBytes(Size(Height).X + " " + Size(Height).Y + " say fit\n");
                Far.Write(head, 0, head.Length);
                Far.Flush();
                Repaint();
            }
            catch (Exception) { Far = null; }
        }

        // A whole message from the phone. What is half written in the box here is taken out first and put back afterwards;
        // keys pressed here wait for that long. The same steps as in bridge.py.
        static readonly object Typing = new object();
        static volatile bool Delivering = false;

        static void Deliver(string text)
        {
            string word = "ok";
            lock (Typing)
            {
                string draft = Line;
                if (draft == null || draft.Length > 500 || (draft != "" && text.StartsWith("/", StringComparison.Ordinal))) word = "draft";
                else
                {
                    foreach (char c in draft) { Send("\x7f"); Thread.Sleep(10); }
                    Thread.Sleep(100);
                    Send(text);
                    Thread.Sleep(text.IndexOf("\x1b[200~", StringComparison.Ordinal) >= 0 ? 1500 : 250); // a picture takes a moment to be read
                    Send("\r");
                    Thread.Sleep(400);
                    if (draft != "") Send(On(2004) ? "\x1b[200~" + draft + "\x1b[201~" : draft);
                }
            }
            File.WriteAllText(Request + ".said.new", word, new UTF8Encoding(false));
            File.Delete(Request + ".said");
            File.Move(Request + ".said.new", Request + ".said");
        }

        /// speech or a picture, asked for at this computer: src/desk.js does it, in the background
        static bool Desk(string what)
        {
            int at = InsideArgs.LastIndexOf("\"inside\"", StringComparison.Ordinal);
            if (Inside == null || at < 0) return false;
            try
            {
                var info = new System.Diagnostics.ProcessStartInfo(Inside, InsideArgs.Substring(0, at) + what);
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                System.Diagnostics.Process.Start(info);
                return true;
            }
            catch (Exception) { return false; }
        }

        /// what came of it goes into the box, for you to send
        static void Put()
        {
            string file = Request + ".put";
            if (Lent || Overlay || Delivering || First.Length > 0 || !File.Exists(file)) return;
            try
            {
                string text = File.ReadAllText(file, Encoding.UTF8);
                File.Delete(file);
                lock (Typing)
                {
                    string command;
                    Feed(text, out command);
                    if (text.IndexOf("pictures", StringComparison.Ordinal) >= 0) Line = null; // shown as something else: its length is not known
                    Send(On(2004) ? text : text.Replace("\x1b[200~", "").Replace("\x1b[201~", ""));
                }
            }
            catch (IOException) { }
        }

        static DateTime Quick = DateTime.MinValue; // until when keys from elsewhere are looked for more often
        static void Remote()
        {
            Put();
            // kept fresh by the server, so that nothing is recorded after a crash
            bool wanted = Folder.Length > 0 && (Fresh("remote.on") || Fresh("alerts.on"));
            if (wanted != (Far != null)) { if (wanted) Record(); else Forget(); }
            else if (Far != null && Far.Length > 2000000) Record();
            if (Far == null || Delivering || !File.Exists(Request + ".keys")) return;
            try
            {
                string typed = File.ReadAllText(Request + ".keys", Encoding.UTF8);
                File.Delete(Request + ".keys");
                if (!typed.StartsWith("\0say\n", StringComparison.Ordinal)) { string c; Quick = DateTime.Now.AddSeconds(20); lock (Typing) { Feed(typed, out c); Send(typed); } return; }
                Delivering = true;
                Start(new Thread(() => { try { Deliver(typed.Substring(5)); } catch (Exception) { } finally { Delivering = false; } }));
            }
            catch (IOException) { }
        }

        // a first message for a CLI that takes none when it starts: typed once its message box is there
        static string First = "", Ready = "", Tail = "";

        static void Say()
        {
            if (First.Length == 0 || Lent || (DateTime.Now - LastOutput).TotalMilliseconds < 700 || Tail.IndexOf(Ready, StringComparison.Ordinal) < 0) return;
            if (First == "\r") { Send(First); First = ""; return; }
            Send(On(2004) ? "\x1b[200~" + First + "\x1b[201~" : First.Replace("\n", " "));
            First = "\r";
            LastOutput = DateTime.Now;
        }

        static void ReadOutput(Stream from)
        {
            var bytes = new byte[65536];
            var chars = new char[65536];
            var decoder = Encoding.UTF8.GetDecoder();
            var unfinished = new Regex("\x1b(\\[[0-9;?<>=:]*)?$");
            string carry = "";
            while (true)
            {
                int n;
                try { n = from.Read(bytes, 0, bytes.Length); } catch (IOException) { break; }
                if (n <= 0) break;
                string data = carry + new string(chars, 0, decoder.GetChars(bytes, 0, n, chars, 0));
                carry = "";
                Match part = unfinished.Match(data); // never split an escape sequence
                if (part.Success) { carry = data.Substring(part.Index); data = data.Substring(0, part.Index); }
                // win32-input-mode would turn Ctrl+] into a sequence we cannot see
                data = data.Replace("\x1b[?9001h", "");
                lock (Lock)
                {
                    if (Far != null) { try { byte[] copy = Encoding.UTF8.GetBytes(data); Far.Write(copy, 0, copy.Length); Far.Flush(); } catch (Exception) { Far = null; } }
                    if (Keep > 0) data = Regex.Replace(data, "\x1b\\[(0?;0?)?r", "\x1b[1;" + Height + "r");
                    Show(data);
                    if (First.Length > 0) { Tail += data; if (Tail.Length > 8192) Tail = Tail.Substring(Tail.Length - 8192); }
                    LastOutput = DateTime.Now;
                    Dirty = true;
                }
            }
        }

        static double Now() { return (DateTime.UtcNow - new DateTime(1970, 1, 1)).TotalSeconds; }

        /// changes whenever any window stores a new reading
        static string Figures()
        {
            var all = new StringBuilder();
            try
            {
                if (Folder.Length > 0) foreach (string f in Directory.GetFiles(Folder, "*.json"))
                    if (Regex.IsMatch(Path.GetFileName(f), @"^(claude.*|rows|antigravity|copilot|accounts|profiles|desk)\.json$")) all.Append(f).Append(File.GetLastWriteTimeUtc(f).Ticks);
            }
            catch (Exception) { }
            return all.ToString();
        }

        static void Fetch(string file, string arguments)
        {
            double turn = 0;
            while (!Done)
            {
                string seen = Figures();
                try
                {
                    var info = new ProcessStartInfo(file, arguments + " --cols=" + Cols + " --height=" + Keep);
                    info.UseShellExecute = false;
                    info.CreateNoWindow = true;
                    info.RedirectStandardOutput = true;
                    info.RedirectStandardInput = true;
                    info.StandardOutputEncoding = Encoding.UTF8;
                    using (var p = Process.Start(info))
                    {
                        p.StandardInput.Close();
                        var lines = new List<string>(); var details = new List<string>(); var more = new List<string>(); var keys = new List<string[]>();
                        string[] spot = null; var glyphs = new Dictionary<string, string[]>();
                        string row;
                        while ((row = p.StandardOutput.ReadLine()) != null)
                        {
                            string[] f = row.Split('\t');
                            if (f[0] == "L" && f.Length > 1) lines.Add(f[1]);
                            else if (f[0] == "D" && f.Length > 1) details.Add(f[1]);
                            else if (f[0] == "M" && f.Length > 1) more.Add(f[1]);
                            else if (f[0] == "T" && f.Length > 1) double.TryParse(f[1], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out turn);
                            else if (f[0] == "C" && f.Length > 6) spot = new[] { f[1], f[2], f[3], f[4], f[5], f[6] };
                            else if (f[0] == "G" && f.Length > 4) glyphs[f[1]] = new[] { f[2], f[3], f[4] };
                            else if (f[0] == "K" && f.Length > 3) keys.Add(new[] { f[1], f[2], f[3] });
                        }
                        p.WaitForExit();
                        if (lines.Count > 0) lock (Lock) { Lines = lines; Details = details; More = more; Keys = keys; Spot = spot; Glyphs = glyphs; Dirty = true; }
                    }
                }
                catch (Exception) { }
                // sooner when a reading is stored anywhere, or a limit starts again
                for (int i = 0; i < 15 && !Done && Figures() == seen && !(turn > 0 && Now() > turn); i++) Thread.Sleep(200);
            }
        }

        static string Text(string b64) { return Encoding.UTF8.GetString(Convert.FromBase64String(b64)); }

        static void Start(Thread t) { t.IsBackground = true; t.Start(); }

        /// options: rows, request file, bar program, bar arguments, command line to run (each base64)
        public static int Run(string[] o)
        {
            Wanted = int.Parse(Text(o[0]));
            Request = Text(o[1]);
            string barFile = Text(o[2]), barArgs = Text(o[3]), command = Text(o[4]);
            if (o.Length > 5) Folder = Text(o[5]);
            if (o.Length > 7) { Inside = Text(o[6]); InsideArgs = Text(o[7]); }
            First = Environment.GetEnvironmentVariable("LIMITRELAY_SAY") ?? "";
            Ready = Environment.GetEnvironmentVariable("LIMITRELAY_READY") ?? "";
            Environment.SetEnvironmentVariable("LIMITRELAY_SAY", null);
            Hosted = !string.IsNullOrEmpty(Environment.GetEnvironmentVariable("LIMITRELAY_HOSTED"));
            Environment.SetEnvironmentVariable("LIMITRELAY_HOSTED", null);
            string stopFile = Request + ".stop";
            Screen = System.Console.OpenStandardOutput();

            IntPtr stdIn = GetStdHandle(-10), stdOut = GetStdHandle(-11);
            uint inMode, outMode;
            IsConsole = GetConsoleMode(stdIn, out inMode) && GetConsoleMode(stdOut, out outMode);
            GetConsoleMode(stdOut, out outMode);
            uint inPage = GetConsoleCP(), outPage = GetConsoleOutputCP();
            string fixedSize = Environment.GetEnvironmentVariable("LIMITRELAY_SIZE"); // columns x rows, for tests
            if (!string.IsNullOrEmpty(fixedSize)) { var p = fixedSize.Split('x'); Cols = int.Parse(p[0]); Rows = int.Parse(p[1]); }
            Measure();

            IntPtr childRead, ourWrite, ourRead, childWrite;
            CreatePipe(out childRead, out ourWrite, IntPtr.Zero, 0);
            CreatePipe(out ourRead, out childWrite, IntPtr.Zero, 0);
            int failed = CreatePseudoConsole(Size(Height), childRead, childWrite, 0, out Console_);
            if (failed != 0) { System.Console.Error.WriteLine("LimitRelay: Windows would not open a pseudo console (" + failed + ")."); return 127; }

            var startup = new STARTUPINFOEX();
            startup.Info.cb = Marshal.SizeOf(typeof(STARTUPINFOEX));
            startup.Info.flags = 0x100; // empty standard handles, so the child uses the pseudo console and not ours
            IntPtr size = IntPtr.Zero;
            InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref size);
            startup.Attributes = Marshal.AllocHGlobal(size);
            InitializeProcThreadAttributeList(startup.Attributes, 1, 0, ref size);
            UpdateProcThreadAttribute(startup.Attributes, 0, (IntPtr)0x00020016, Console_, (IntPtr)IntPtr.Size, IntPtr.Zero, IntPtr.Zero);

            if (IsConsole)
            {
                SetConsoleCP(65001);
                SetConsoleOutputCP(65001);
                SetConsoleMode(stdIn, (inMode & ~(uint)(0x1 | 0x2 | 0x4 | 0x40)) | 0x200 | 0x80); // raw keys as escape sequences
                SetConsoleMode(stdOut, outMode | 0x1 | 0x4 | 0x8);
                OldIn = inMode; OldOut = outMode;
                GetConsoleMode(stdIn, out RawIn); GetConsoleMode(stdOut, out RawOut);
                SetConsoleCtrlHandler(KeepOn, true);
            }
            int code = 127;
            try
            {
                if (Keep > 0) Out(new string('\n', Rows) + "\x1b[H\x1b[1;" + Height + "r");
                PROCESS_INFORMATION child;
                if (!CreateProcessW(null, new StringBuilder(command), IntPtr.Zero, IntPtr.Zero, false, 0x00080000, IntPtr.Zero, null, ref startup, out child))
                {
                    System.Console.Error.WriteLine("LimitRelay could not start the program (" + Marshal.GetLastWin32Error() + ").");
                    return 127;
                }
                CloseHandle(childRead);
                CloseHandle(childWrite);
                ToChild = new FileStream(new SafeFileHandle(ourWrite, true), FileAccess.Write, 1);
                var fromChild = new FileStream(new SafeFileHandle(ourRead, true), FileAccess.Read, 4096);
                var reader = new Thread(() => ReadOutput(fromChild)); Start(reader);
                Start(new Thread(ReadKeys));
                Start(new Thread(() => Fetch(barFile, barArgs)));

                int looked = 0;
                while (WaitForSingleObject(child.Process, DateTime.Now < Quick ? 15u : 50u) != 0)
                {
                    if (File.Exists(stopFile)) { TerminateProcess(child.Process, 1); continue; }
                    lock (Lock)
                    {
                        if (++looked % 3 == 0 || DateTime.Now < Quick) Remote();
                        Say();
                        if (Lent) continue;
                        int rows = Rows, cols = Cols;
                        Measure();
                        bool wants = looked % 3 == 0 && Wants();
                        if (rows != Rows || cols != Cols || wants)
                        {
                            if (wants) Out("\x1b\x37\x1b[H" + string.Concat(System.Linq.Enumerable.Repeat("\x1b[2K\x1b[1B", Height)) + "\x1b\x38");
                            Out(Keep > 0 ? "\x1b\x37\x1b[1;" + Height + "r\x1b\x38" : "\x1b\x37\x1b[r\x1b\x38");
                            ResizePseudoConsole(Console_, Size(Height));
                            Dirty = true;
                            if (Far != null) Record();
                        }
                        if (Armed != DateTime.MinValue && (DateTime.Now - Armed).TotalSeconds > 8) { Armed = DateTime.MinValue; Dirty = true; }
                        if (Dirty && !Overlay && (DateTime.Now - LastOutput).TotalMilliseconds > 40) { Dirty = false; Draw(); }
                        else if (!Overlay && (DateTime.Now - LastOutput).TotalMilliseconds > 40 && (DateTime.Now - Ticked).TotalMilliseconds >= 95) Tick();
                    }
                }
                uint exit;
                GetExitCodeProcess(child.Process, out exit);
                code = (int)exit;
                ClosePseudoConsole(Console_);
                reader.Join(2000);
                CloseHandle(child.Process);
                CloseHandle(child.Thread);
            }
            finally
            {
                Done = true;
                var last = Command;
                if (last != null) try { last.Kill(); } catch (Exception) { }
                lock (Lock) { Back(); Forget(); }
                var tail = new StringBuilder("\x1b\x37\x1b[r");
                for (int i = 0; i < Keep; i++) tail.Append("\x1b[" + (Height + 1 + i) + ";1H\x1b[2K");
                Out(tail.Append("\x1b\x38").ToString());
                if (File.Exists(stopFile)) File.Delete(stopFile);
                if (IsConsole)
                {
                    SetConsoleMode(stdIn, inMode);
                    SetConsoleMode(stdOut, outMode);
                    SetConsoleCP(inPage);
                    SetConsoleOutputCP(outPage);
                }
            }
            return code;
        }
    }
}
