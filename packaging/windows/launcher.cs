// LimitRelay.exe: what Windows lists and draws as the app. It only starts the widget, with no console window.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;

[assembly: AssemblyTitle("LimitRelay")]
[assembly: AssemblyProduct("LimitRelay")]
[assembly: AssemblyCompany("WasiAxis")]
[assembly: AssemblyDescription("Your AI coding limits, by the clock")]

static class Launcher
{
    // no argument: the widget with its panel open; --quiet: the widget only, as at sign-in
    static void Main(string[] args)
    {
        string at = AppDomain.CurrentDomain.BaseDirectory;
        string what = args.Length > 0 && args[0] == "--quiet" ? "start" : "launch";
        var start = new ProcessStartInfo(Path.Combine(at, @"node\node.exe"), "\"" + Path.Combine(at, @"app\bin\limitrelay.js") + "\" widget " + what);
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.WorkingDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        Process.Start(start);
    }
}
