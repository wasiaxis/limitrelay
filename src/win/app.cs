// LimitRelay as a Windows app: your chats in a window of its own, without a browser window (the Mac has src/mac/app.swift).
// It shows the page that LimitRelay serves on this computer alone; anything else opens in your browser. Compiled from this
// text by the PowerShell that comes with Windows (src/app.js); the web view is Microsoft's, part of Windows 11 and of Edge.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace LimitRelay
{
    static class Native
    {
        [DllImport("user32.dll")] public static extern bool ReleaseCapture();
        [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr w, int m, IntPtr a, IntPtr b);
        [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
        [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr w, int how);
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SetCurrentProcessExplicitAppUserModelID(string id);
        [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr w, int what, ref int v, int size);
    }

    /// What the taskbar keeps when you pin the window: LimitRelay, not the PowerShell that this window runs in.
    static class Pin
    {
        [StructLayout(LayoutKind.Sequential, Pack = 4)] struct Key { public Guid Of; public uint Id; public Key(uint id) { Of = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"); Id = id; } }
        [StructLayout(LayoutKind.Sequential)] struct Value { public ushort Kind, A, B, C; public IntPtr Text, Rest; }
        [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IStore { [PreserveSig] int GetCount(out uint n); [PreserveSig] int GetAt(uint i, out Key k); [PreserveSig] int GetValue(ref Key k, out Value v); [PreserveSig] int SetValue(ref Key k, ref Value v); [PreserveSig] int Commit(); }
        [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr w, ref Guid what, [MarshalAs(UnmanagedType.Interface)] out IStore s);
        [DllImport("ole32.dll")] static extern int PropVariantClear(ref Value v);
        static IStore Of(IntPtr w) { Guid g = typeof(IStore).GUID; IStore s; return SHGetPropertyStoreForWindow(w, ref g, out s) == 0 ? s : null; }
        static void Put(IStore s, uint id, string t) { Key k = new Key(id); Value v = new Value { Kind = 31, Text = Marshal.StringToCoTaskMemUni(t) }; try { s.SetValue(ref k, ref v); } finally { PropVariantClear(ref v); } }
        internal static string Read(IntPtr w, uint id) { IStore s = Of(w); if (s == null) return ""; Key k = new Key(id); Value v; if (s.GetValue(ref k, out v) != 0) return ""; string t = v.Kind == 31 ? Marshal.PtrToStringUni(v.Text) : ""; PropVariantClear(ref v); return t; }
        /// The name of the program comes last: it makes the others count.
        internal static void Set(IntPtr w, string starts, string icon) { try { IStore s = Of(w); if (s == null) return; if (starts != "") { Put(s, 2, starts); Put(s, 4, "LimitRelay"); if (File.Exists(icon)) Put(s, 3, icon + ",0"); } Put(s, 5, "WasiAxis.LimitRelay"); s.Commit(); } catch (Exception) { /* the plain pin */ } }
    }

    /// The figure of the assistant while you are in another window: above the others, dragged anywhere, where you left it.
    class Figure : Form
    {
        public Action<string> Act = delegate { };
        readonly WebView2 page = new WebView2(); readonly string place; bool there; string mood = "";
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams { get { CreateParams p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x80 | 0x8; return p; } } // never takes the keyboard, not in the taskbar, on top

        public Figure(CoreWebView2Environment env, string html, string state)
        {
            place = Path.Combine(state, "figure-place"); float k; using (Graphics g = CreateGraphics()) k = g.DpiX / 96f;
            FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; StartPosition = FormStartPosition.Manual; Text = "LimitRelay assistant"; BackColor = Color.FromArgb(10, 25, 19);
            ClientSize = new Size((int)(176 * k), (int)(208 * k)); MinimumSize = new Size((int)(124 * k), (int)(147 * k)); MaximumSize = new Size((int)(440 * k), (int)(520 * k)); round = (int)(52 * k);
            int[] had = App.Kept(place); if (had.Length > 3) Size = new Size(had[2], had[2] * 208 / 176);
            Rounded();
            Rectangle s = Screen.PrimaryScreen.WorkingArea; Location = new Point(s.Right - Width - 20, s.Bottom - Height - 24);
            int[] at = App.Kept(place); if (at.Length > 1 && Screen.AllScreens.Any(x => x.WorkingArea.IntersectsWith(new Rectangle(at[0], at[1], Width, Height)))) Location = new Point(at[0], at[1]);
            page.Dock = DockStyle.Fill; page.DefaultBackgroundColor = BackColor; Controls.Add(page); Begin(env, html);
        }
        int round;
        void Rounded() { int r = round; if (r < 1 || Width < r || Height < r) return; using (GraphicsPath p = new GraphicsPath()) { p.AddArc(0, 0, r, r, 180, 90); p.AddArc(Width - r, 0, r, r, 270, 90); p.AddArc(Width - r, Height - r, r, r, 0, 90); p.AddArc(0, Height - r, r, r, 90, 90); p.CloseFigure(); Region = new Region(p); } }
        protected override void OnResize(EventArgs e) { base.OnResize(e); Rounded(); }
        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x214) // while you pull an edge: always in its own shape. Left, top, right, bottom
            {
                int[] b = new int[4]; System.Runtime.InteropServices.Marshal.Copy(m.LParam, b, 0, 4); int side = m.WParam.ToInt32(); bool left = side == 1 || side == 4 || side == 7, top = side == 3 || side == 4 || side == 5;
                int w = side == 3 || side == 6 ? (b[3] - b[1]) * 176 / 208 : b[2] - b[0]; w = Math.Max(MinimumSize.Width, Math.Min(MaximumSize.Width, w)); int h = w * 208 / 176;
                if (left) b[0] = b[2] - w; else b[2] = b[0] + w; if (top) b[1] = b[3] - h; else b[3] = b[1] + h;
                System.Runtime.InteropServices.Marshal.Copy(b, 0, m.LParam, 4); m.Result = (IntPtr)1; return;
            }
            base.WndProc(ref m);
        }
        async void Begin(CoreWebView2Environment env, string html)
        {
            try
            {
                await page.EnsureCoreWebView2Async(env); CoreWebView2 c = page.CoreWebView2; App.Plain(c);
                // the figure itself is the handle; two clicks go back to the conversation. The buttons are below it
                await c.AddScriptToExecuteOnDocumentCreatedAsync("window.webkit={messageHandlers:{figure:{postMessage:m=>chrome.webview.postMessage(m)}}};let at=null;const side=e=>{const m=13,v=e.clientY<m?3:e.clientY>innerHeight-m?6:0,h=e.clientX<m?1:e.clientX>innerWidth-m?2:0;return e.target.closest('button')?0:v+h},cur={1:'ew',2:'ew',3:'ns',6:'ns',4:'nwse',8:'nwse',5:'nesw',7:'nesw'};addEventListener('pointermove',e=>{if(!e.buttons)document.documentElement.style.cursor=side(e)?cur[side(e)]+'-resize':'grab'});addEventListener('pointerdown',e=>{const s=side(e);if(s&&e.button===0){at=null;chrome.webview.postMessage('size'+s);return}at=e.target.closest('button')?null:[e.screenX,e.screenY]});addEventListener('pointermove',e=>{if(at&&e.buttons&1&&Math.hypot(e.screenX-at[0],e.screenY-at[1])>3){at=null;chrome.webview.postMessage('drag')}});addEventListener('dblclick',e=>{if(!e.target.closest('button'))chrome.webview.postMessage('large')})");
                c.WebMessageReceived += delegate(object o, CoreWebView2WebMessageReceivedEventArgs e)
                {
                    string a; try { a = e.TryGetWebMessageAsString(); } catch (ArgumentException) { return; }
                    if (a == "drag") BeginInvoke(new Action(() => { Native.ReleaseCapture(); Native.SendMessage(Handle, 0xA1, (IntPtr)2, IntPtr.Zero); App.Keep(place, Left, Top, Width, Height); }));
                    else if (a.Length == 5 && a.StartsWith("size") && a[4] >= '1' && a[4] <= '8') { int side = a[4] - '0'; BeginInvoke(new Action(() => { Native.ReleaseCapture(); Native.SendMessage(Handle, 0xA1, (IntPtr)(9 + side), IntPtr.Zero); App.Keep(place, Left, Top, Width, Height); })); } // 10 to 17: the sides and corners of a window
                    else if (a == "mute" || a == "sound" || a == "large" || a == "end") Act(a);
                };
                c.NavigationCompleted += delegate { there = true; if (mood != "") Mood(mood); };
                c.NavigateToString(html);
            }
            catch (Exception) { if (!IsDisposed) Close(); }
        }
        public void Mood(string json) { mood = json; if (there && !IsDisposed) App.Run(page, "window.mood && mood(" + json + ")"); }
    }

    public class App : Form
    {
        readonly string node, cli, state; readonly WebView2 web = new WebView2(); readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 8000000 };
        CoreWebView2Environment env; Figure figure; string wanted, mood = ""; bool asking, on; int tries, waits;

        /// The window, until it is closed. 3: this Windows has no web view, and a browser is to be used.
        public static int Start(string node, string cli, string state, string chat, string parts, string starts)
        {
            Native.SetProcessDPIAware(); Native.SetCurrentProcessExplicitAppUserModelID("WasiAxis.LimitRelay");
            try { CoreWebView2Environment.SetLoaderDllFolderPath(Path.Combine(parts, Kind())); if (string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString())) throw new Exception("no web view"); }
            catch (Exception e) { Say("no " + e.Message); return 3; }
            Application.EnableVisualStyles(); Application.Run(new App(node, cli, state, chat, starts)); return 0;
        }
        /// For the test: what a window keeps of a pin.
        public static string Pinned(string starts) { using (Form f = new Form()) { Pin.Set(f.Handle, starts, ""); return Pin.Read(f.Handle, 2) + "|" + Pin.Read(f.Handle, 4) + "|" + Pin.Read(f.Handle, 5); } }
        static string Kind() { return Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE") == "ARM64" ? "arm64" : IntPtr.Size == 8 ? "x64" : "x86"; }
        static void Say(string t) { Console.Out.WriteLine(t.Replace("\r", " ").Replace("\n", " ")); Console.Out.Flush(); }
        internal static int[] Kept(string file) { try { return File.ReadAllText(file).Split(' ').Select(int.Parse).ToArray(); } catch (Exception) { return new int[0]; } }
        internal static void Keep(string file, params int[] all) { try { File.WriteAllText(file, string.Join(" ", all)); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
        internal static async void Run(WebView2 w, string js) { try { await w.CoreWebView2.ExecuteScriptAsync(js); } catch (Exception) { /* it is closing */ } }
        internal static void Plain(CoreWebView2 c) { c.Settings.AreDevToolsEnabled = false; c.Settings.IsStatusBarEnabled = false; c.Settings.AreDefaultContextMenusEnabled = false; }

        App(string node, string cli, string state, string chat, string starts)
        {
            this.node = node; this.cli = cli; this.state = state; wanted = chat;
            Text = "LimitRelay"; MinimumSize = new Size(380, 420); StartPosition = FormStartPosition.Manual; KeyPreview = true;
            string icon = Path.Combine(state, "limitrelay.ico"); try { if (File.Exists(icon)) Icon = new Icon(icon); } catch (Exception) { /* the plain one */ }
            HandleCreated += delegate { Pin.Set(Handle, starts, icon); };
            Rectangle s = Screen.PrimaryScreen.WorkingArea; Bounds = new Rectangle(s.X + s.Width / 8, s.Y + s.Height / 10, s.Width * 3 / 4, s.Height * 4 / 5);
            // the first time it takes the whole screen; from then on it opens as you left it
            int[] at = Kept(Path.Combine(state, "app-place")); if (at.Length > 4 && Screen.AllScreens.Any(x => x.WorkingArea.IntersectsWith(new Rectangle(at[0] + 40, at[1] + 10, 200, 40)))) Bounds = new Rectangle(at[0], at[1], Math.Max(380, at[2]), Math.Max(420, at[3]));
            if (at.Length < 5 || at[4] == 1) WindowState = FormWindowState.Maximized;
            web.Dock = DockStyle.Fill; Controls.Add(web); Dress();
            Activated += delegate { on = true; Place(); }; Deactivate += delegate { on = false; Place(); }; Resize += delegate { Place(); };
            Timer t = new Timer { Interval = 300 }; t.Tick += delegate { Look(); }; t.Start();
            Shown += delegate { Native.ShowWindow(Handle, WindowState == FormWindowState.Maximized ? 3 : 1); Begin(); }; // the first showing of a program that was started hidden is ignored by Windows
        }
        void Dress()
        {
            int dark = 0; try { dark = (int)Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) == 0 ? 1 : 0; } catch (Exception) { }
            Native.DwmSetWindowAttribute(Handle, 20, ref dark, 4); BackColor = web.DefaultBackgroundColor = dark == 1 ? Color.FromArgb(17, 22, 20) : Color.FromArgb(247, 248, 247);
        }
        async void Begin()
        {
            try
            {
                CoreWebView2EnvironmentOptions o = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows"); // a conversation goes on behind other windows
                env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(state, "webview"), o); await web.EnsureCoreWebView2Async(env);
            }
            catch (Exception e) { Say("no " + e.Message); Environment.Exit(3); return; }
            CoreWebView2 c = web.CoreWebView2; c.Settings.AreDevToolsEnabled = false; c.Settings.IsStatusBarEnabled = false; c.Settings.UserAgent += " LimitRelayDesk/3";
            await c.AddScriptToExecuteOnDocumentCreatedAsync("window.webkit={messageHandlers:{app:{postMessage:m=>chrome.webview.postMessage(m)}}}");
            c.WebMessageReceived += Said; c.PermissionRequested += May; c.NavigationCompleted += Loaded;
            c.NavigationStarting += delegate(object x, CoreWebView2NavigationStartingEventArgs e) { if (Ours(e.Uri) || e.Uri.StartsWith("about:") || e.Uri.StartsWith("blob:") || e.Uri.StartsWith("data:")) return; e.Cancel = true; Out(e.Uri); };
            c.NewWindowRequested += delegate(object x, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; Out(e.Uri); };
            c.DocumentTitleChanged += delegate { Title_(); }; c.ProcessFailed += delegate(object x, CoreWebView2ProcessFailedEventArgs e) { if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) BeginInvoke(new Action(Load_)); else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) { Say("the web view ended"); Environment.Exit(1); } };
            c.ContainsFullScreenElementChanged += delegate { bool full = c.ContainsFullScreenElement; FormBorderStyle = full ? FormBorderStyle.None : FormBorderStyle.Sizable; if (full) WindowState = FormWindowState.Normal; WindowState = FormWindowState.Maximized; };
            File.WriteAllText(Path.Combine(state, "app-window.json"), "{\"pid\":" + Process.GetCurrentProcess().Id + "}"); Say("ready"); Load_();
        }

        // one window: a second start leaves word here
        void Look()
        {
            string go = Path.Combine(state, "app-window.go"), chat; if (env == null || !File.Exists(go)) return;
            try { chat = File.ReadAllText(go).Trim(); File.Delete(go); } catch (IOException) { return; }
            Front(); if (chat == "" || !chat.All(x => x >= '0' && x <= '9')) return;
            if (web.CoreWebView2 != null && !asking) Run(web, "location.hash = 'chat=" + chat + "'"); else wanted = chat;
        }
        void Front() { Show(); if (WindowState == FormWindowState.Minimized) WindowState = Kept(Path.Combine(state, "app-place")).ElementAtOrDefault(4) == 0 ? FormWindowState.Normal : FormWindowState.Maximized; TopMost = true; Activate(); TopMost = false; Native.SetForegroundWindow(Handle); }
        void Title_() { string t = web.CoreWebView2.DocumentTitle; if (string.IsNullOrEmpty(t)) t = "LimitRelay"; Text = waits > 0 ? "(" + waits + ") " + t : t; }

        // ---- the page ----
        async void Load_()
        {
            if (asking) return; asking = true; string chat = wanted; wanted = "";
            string[] r = await Task.Run(() => Ask()); asking = false; if (IsDisposed) return;
            if (Ours(r[0])) web.CoreWebView2.Navigate(r[0] + (chat == "" ? "" : "&chat=" + chat)); else Tell(r[1] == "" ? "LimitRelay did not answer. Try again." : r[1]);
        }
        /// Where the page is, with a key that works once.
        string[] Ask()
        {
            try
            {
                ProcessStartInfo i = new ProcessStartInfo(node, "\"" + cli + "\" chat address") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8 };
                using (Process p = Process.Start(i))
                {
                    Task<string> bad = p.StandardError.ReadToEndAsync(); string said = p.StandardOutput.ReadToEnd().Trim(); if (!p.WaitForExit(60000)) p.Kill();
                    string why = bad.Result.Trim(); return new[] { said.Split('\n').Last().Trim(), why.Length > 300 ? why.Substring(0, 300) : why };
                }
            }
            catch (Exception e) { return new[] { "", e.Message }; }
        }
        static bool Ours(string url) { Uri u; return Uri.TryCreate(url, UriKind.Absolute, out u) && u.Scheme == "http" && (u.Host == "127.0.0.1" || u.Host == "limitrelay.localhost"); }
        void Tell(string t) { web.CoreWebView2.NavigateToString("<style>:root{color-scheme:light dark}body{font:16px/1.6 'Segoe UI';display:grid;place-content:center;height:90vh;margin:0 40px;text-align:center}button{font:inherit;font-weight:600;padding:9px 22px;border:0;border-radius:12px;background:#0a8f4a;color:#fff;justify-self:center}</style><p>" + t.Replace("&", "&amp;").Replace("<", "&lt;") + "</p><button onclick='webkit.messageHandlers.app.postMessage({again:true})'>Try again</button>"); }
        void Loaded(object o, CoreWebView2NavigationCompletedEventArgs e)
        {
            if (e.IsSuccess) { tries = 0; return; } if (e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled || e.WebErrorStatus == CoreWebView2WebErrorStatus.ConnectionAborted) return;
            if (++tries < 3) { Timer t = new Timer { Interval = 600 }; t.Tick += delegate { t.Dispose(); Load_(); }; t.Start(); } else { tries = 0; Tell("The page could not be opened."); }
        }
        void May(object o, CoreWebView2PermissionRequestedEventArgs e) { bool ours = Ours(e.Uri); e.State = ours && (e.PermissionKind == CoreWebView2PermissionKind.Microphone || e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead) ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny; }
        /// A link of an answer, in your own browser or mail program. Nothing else is started from here.
        static void Out(string url) { Uri u; if (Ours(url) || !Uri.TryCreate(url, UriKind.Absolute, out u) || !new[] { "https", "http", "mailto", "tel" }.Contains(u.Scheme)) return; try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch (Exception) { /* no program for it */ } }

        // ---- what the page asks for ----
        void Said(object o, CoreWebView2WebMessageReceivedEventArgs e)
        {
            Dictionary<string, object> d; try { d = json.DeserializeObject(e.WebMessageAsJson) as Dictionary<string, object>; } catch (Exception) { return; } if (d == null) return;
            object v; if (d.TryGetValue("again", out v) && true.Equals(v)) Load_(); if (!Ours(e.Source)) return;
            if (d.TryGetValue("settings", out v) && "microphone".Equals(v)) try { Process.Start(new ProcessStartInfo("ms-settings:privacy-microphone") { UseShellExecute = true }); } catch (Exception) { }
            if (d.TryGetValue("mood", out v) && v is string) { try { mood = json.Serialize(json.DeserializeObject((string)v)); } catch (Exception) { return; } if (figure != null) figure.Mood(mood); }
            if (d.TryGetValue("figure", out v) && v is string) { string html = (string)v; BeginInvoke(new Action(() => Shows(html))); }
            if (d.TryGetValue("pin", out v) && true.Equals(v) && figure != null) WindowState = FormWindowState.Minimized;
            if (d.TryGetValue("asks", out v) && v is int && (int)v != waits) { waits = Math.Max(0, Math.Min(99, (int)v)); Title_(); }
        }

        // ---- the assistant's figure ----
        void Shows(string html)
        {
            if (figure != null) { figure.Dispose(); figure = null; } if (html == "") { if (!Visible) Close(); return; }
            figure = new Figure(env, html, state); IntPtr made = figure.Handle; if (mood != "") figure.Mood(mood); // its handle is needed before it is shown
            figure.Act = a => { if (a == "large") Front(); Run(web, "talk_.act('" + a + "')"); }; Place();
        }
        /// It is there whenever the conversation itself is not in front.
        void Place() { if (figure == null || figure.IsDisposed) return; bool want = !(on && Visible && WindowState != FormWindowState.Minimized); if (want && !figure.Visible) figure.Show(); else if (!want && figure.Visible) figure.Hide(); }
        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            Rectangle b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; Keep(Path.Combine(state, "app-place"), b.X, b.Y, b.Width, b.Height, WindowState == FormWindowState.Maximized ? 1 : 0);
            if (figure != null && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; on = false; Hide(); Place(); return; } // closing the window does not hang up: the figure stays, and ends it when you say so
            try { File.Delete(Path.Combine(state, "app-window.json")); } catch (Exception) { } base.OnFormClosing(e);
        }
    }
}
