#!/usr/bin/env python3
"""Titel und Tabfarbe des Windows-Terminal-Fensters setzen, in dem diese WSL-Sitzung läuft.

Ein per Escape-Sequenz gesetzter Titel wird bei suppressApplicationTitle
ignoriert, und eine per Escape-Sequenz (OSC 4;264 / DECAC) gesetzte Tabfarbe
verliert gegen eine per Kontextmenü gesetzte. Das Script trägt deshalb zwei
Aktionen (setTabColor, renameTab) mit den gewünschten Werten in die
settings.json ein und löst sie per Tastenkürzel aus.

Damit das richtige Fenster getroffen wird (nicht das gerade aktive), schreibt
das Script eine Markierung als Konsolentitel in die eigene Sitzung, sucht auf
Windows-Seite die Konsole mit dieser Markierung und darüber das zugehörige
Terminalfenster. Dieses wird kurz nach vorn geholt, bekommt das Tastenkürzel,
danach ist das vorher aktive Fenster wieder vorn.

Die Tabfarben aller offenen Fenster liest das Script aus einem Abbild der
Fenster (PrintWindow), denn Windows Terminal meldet sie nirgends – so werden
auch per Kontextmenü gesetzte Farben erkannt. Nur für minimierte Fenster gibt
es kein Abbild; dafür merkt es sich selbst vergebene Farben in
~/.local/state/rename-terminal/. Eine Farbe, die einer schon vergebenen zu
ähnlich ist, wird ohne --force abgelehnt.

  rename_terminal.py --info                 Lage als JSON (eigenes Fenster, Sitzungsname, freie Farben)
  rename_terminal.py -t "Projekt X" -c blau
  rename_terminal.py -c auto                erste freie Farbe
  rename_terminal.py --reset                Titel und Farbe zurücksetzen
"""
import argparse
import base64
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import uuid
from datetime import datetime, timedelta

SETTINGS_GLOB = "/mnt/c/Users/*/AppData/Local/Packages/Microsoft.WindowsTerminal*/LocalState/settings.json"
STATE_FILE = os.path.expanduser("~/.local/state/rename-terminal/windows.json")
SESSIONS_FILE = os.path.expanduser("~/.local/state/rename-terminal/sessions.json")
SESSION_MEMORY_DAYS = 180  # so lange bleibt das Design einer Sitzung gemerkt

COLOR_ID = "User.renameTerminal.color"
TITLE_ID = "User.renameTerminal.title"
OLD_IDS = {"User.wtTab.color", "User.wtTab.title"}
COLOR_KEYS = "ctrl+alt+shift+f11"
TITLE_KEYS = "ctrl+alt+shift+f12"
VK_F11, VK_F12 = 0x7A, 0x7B

# Reihenfolge = Vergabereihenfolge bei "auto": benachbarte Farben kontrastieren.
# Die 16 Vorgaben aus dem Farbmenü von Windows Terminal.
PALETTE = [
    ("blau", "#1e90ff"), ("orange", "#ff8c00"), ("grün", "#32cd32"), ("lila", "#8a2be2"),
    ("rot", "#dc143c"), ("türkis", "#00ffff"), ("gelb", "#ffff00"), ("pink", "#c71585"),
    ("sand", "#d2b48c"), ("schieferblau", "#6a5acd"), ("limette", "#00ff00"), ("hellblau", "#87ceeb"),
    ("magenta", "#ff00ff"), ("seegrün", "#3cb371"), ("stahlblau", "#4682b4"), ("grau", "#a9a9a9"),
]
ALIASES = {
    "dodgerblue": "blau", "blue": "blau", "darkorange": "orange", "limegreen": "grün", "green": "grün",
    "gruen": "grün", "blueviolet": "lila", "purple": "lila", "violett": "lila", "crimson": "rot",
    "red": "rot", "cyan": "türkis", "teal": "türkis", "tuerkis": "türkis", "yellow": "gelb",
    "mediumvioletred": "pink", "tan": "sand", "slateblue": "schieferblau", "lime": "limette",
    "skyblue": "hellblau", "lightblue": "hellblau", "mediumseagreen": "seegrün", "seegruen": "seegrün",
    "steelblue": "stahlblau", "darkgray": "grau", "grey": "grau", "gray": "grau",
    # Namen der früheren Palette
    "braun": "sand", "brown": "sand", "indigo": "schieferblau", "dunkelrot": "rot", "darkred": "rot",
}
NAME_BY_HEX = {hex_: name for name, hex_ in PALETTE}
SIMILAR = 150      # Farbabstand (Redmean), unter dem zwei Tabfarben als "dieselbe" gelten
NO_COLOR = 12      # Tab ≈ Terminalhintergrund → Tab hat keine eigene Farbe

# Läuft als ein PowerShell-Prozess, gesteuert über stdin/stdout:
#   -> READY                     Konsolentitel aller WSL-Sitzungen gemerkt
#   <- MARKER <m>                Python hat <m> als eigenen Konsolentitel gesetzt
#   -> OWN {json}                eigenes Fenster, vorheriger Konsolentitel, alle Fenster
#   <- KEYS 122,123 | DONE       Tastenkürzel an das eigene Fenster senden oder beenden
#   -> OK                        erledigt, vorheriges Fenster wieder vorn
POWERSHELL = r"""
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$in = [Console]::In; $out = [Console]::Out
Add-Type @"
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public class RT {
  public delegate bool EnumCb(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumCb cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("kernel32.dll")] public static extern bool FreeConsole();
  [DllImport("kernel32.dll")] public static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] public static extern uint GetConsoleTitle(StringBuilder s, uint n);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);

  public static string Text(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
  public static List<IntPtr> TerminalWindows() {
    var r = new List<IntPtr>();
    EnumWindows((h, l) => {
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      if (c.ToString() == "CASCADIA_HOSTING_WINDOW_CLASS" && IsWindowVisible(h)) r.Add(h);
      return true; }, IntPtr.Zero);
    return r;
  }
  public static bool Focus(IntPtr h) {
    IntPtr fg = GetForegroundWindow();
    uint me = GetCurrentThreadId(), other = GetWindowThreadProcessId(fg, IntPtr.Zero);
    AttachThreadInput(me, other, true);
    if (IsIconic(h)) ShowWindow(h, 9);
    BringWindowToTop(h); SetForegroundWindow(h);
    AttachThreadInput(me, other, false);
    for (int i = 0; i < 20 && GetForegroundWindow() != h; i++) System.Threading.Thread.Sleep(25);
    return GetForegroundWindow() == h;
  }
  public static void Chord(byte fkey) {
    byte[] mods = { 0x11, 0x12, 0x10 };  // Ctrl, Alt, Shift
    foreach (byte m in mods) keybd_event(m, 0, 0, UIntPtr.Zero);
    keybd_event(fkey, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(30);
    keybd_event(fkey, 0, 2, UIntPtr.Zero);
    Array.Reverse(mods);
    foreach (byte m in mods) keybd_event(m, 0, 2, UIntPtr.Zero);
    System.Threading.Thread.Sleep(80);
  }
}
"@
Add-Type -AssemblyName System.Drawing, UIAutomationClient, UIAutomationTypes
[void][RT]::SetProcessDPIAware()  # UIA- und Fensterkoordinaten in echten Pixeln

# Windows Terminal meldet die Tabfarbe nirgends – also aus einem Abbild des Fensters lesen
# (PrintWindow klappt auch bei verdeckten Fenstern, nicht bei minimierten). Gelesen wird die
# Farbe des aktiven Tabs und der Terminalhintergrund darunter: gleich = Tab hat keine Farbe.
function Get-ActiveTabSample([IntPtr]$h, $tab) {
  $r = New-Object RT+RECT; [void][RT]::GetWindowRect($h, [ref]$r)
  $bmp = New-Object Drawing.Bitmap ($r.Right - $r.Left), ($r.Bottom - $r.Top)
  $g = [Drawing.Graphics]::FromImage($bmp); $dc = $g.GetHdc()
  $ok = [RT]::PrintWindow($h, $dc, 2); $g.ReleaseHdc($dc); $g.Dispose()
  if (-not $ok) { $bmp.Dispose(); return $null }
  $b = $tab.Current.BoundingRectangle
  $x = [int]($b.X - $r.Left); $y = [int]($b.Y - $r.Top); $hgt = [int]$b.Height
  $hex = { param($c) '#{0:x2}{1:x2}{2:x2}' -f $c.R, $c.G, $c.B }
  $samples = @((& $hex $bmp.GetPixel($x + 4, $y + [int]($hgt / 2))), (& $hex $bmp.GetPixel($x + 6, $y + 5)), (& $hex $bmp.GetPixel($x + 6, $y + $hgt - 5)))
  $tabColor = ($samples | Group-Object | Sort-Object Count -Descending | Select-Object -First 1).Name
  $bg = & $hex $bmp.GetPixel($x + [int]($b.Width / 2), $y + $hgt + 3)
  $bmp.Dispose()
  return [pscustomobject]@{ tab = $tabColor; background = $bg }
}

# Inaktive Tabs zeigen nur eine abgedunkelte Mischfarbe. Deshalb jeden Tab kurz per UI Automation
# aktivieren (holt das Fenster nicht nach vorn), auslesen und danach den vorher aktiven Tab
# wiederherstellen. Minimierte Fenster haben kein Abbild: sie werden kurz ohne Fokus
# wiederhergestellt (SW_SHOWNOACTIVATE) und danach wieder minimiert (SW_SHOWMINNOACTIVE).
function Get-TabColors([IntPtr]$h) {
  $result = @()
  $wasMinimized = [RT]::IsIconic($h)
  if ($wasMinimized) {
    [void][RT]::ShowWindow($h, 4)
    for ($i = 0; $i -lt 20 -and [RT]::IsIconic($h); $i++) { Start-Sleep -Milliseconds 25 }
    Start-Sleep -Milliseconds 300  # Wiederherstell-Animation und erstes Zeichnen abwarten
  }
  $SIP = [Windows.Automation.SelectionItemPattern]::Pattern
  $A = [Windows.Automation.AutomationElement]
  $isTab = New-Object Windows.Automation.PropertyCondition($A::ControlTypeProperty, [Windows.Automation.ControlType]::TabItem)
  try {
    $original = $null
    $tabs = @($A::FromHandle($h).FindAll([Windows.Automation.TreeScope]::Descendants, $isTab))
    $original = $tabs | Where-Object { $_.GetCurrentPattern($SIP).Current.IsSelected } | Select-Object -First 1
    foreach ($t in $tabs) {
      $pattern = $t.GetCurrentPattern($SIP)
      $wasActive = [bool]($original -and [Windows.Automation.Automation]::Compare($t, $original))
      if (-not $pattern.Current.IsSelected) { $pattern.Select(); Start-Sleep -Milliseconds 200 }
      $s = Get-ActiveTabSample $h $t
      if ($s) { $result += [pscustomobject]@{ name = $t.Current.Name; active = $wasActive; tab = $s.tab; background = $s.background } }
    }
  } catch { }
  finally {
    if ($original -and -not $original.GetCurrentPattern($SIP).Current.IsSelected) {
      $original.GetCurrentPattern($SIP).Select(); Start-Sleep -Milliseconds 100
    }
    if ($wasMinimized) { [void][RT]::ShowWindow($h, 7) }
  }
  return ,$result
}

$wsl = @(Get-CimInstance Win32_Process -Filter "Name='wsl.exe'" | ForEach-Object { $_.ProcessId })
function Get-Consoles {
  $list = @()
  foreach ($id in $wsl) {
    [void][RT]::FreeConsole()
    if (-not [RT]::AttachConsole($id)) { continue }
    $sb = New-Object Text.StringBuilder 1024
    [void][RT]::GetConsoleTitle($sb, 1024)
    $list += [pscustomobject]@{ pid = $id; title = "$sb"; owner = [int64][RT]::GetWindow([RT]::GetConsoleWindow(), 4) }
  }
  [void][RT]::FreeConsole()
  return $list
}

$before = Get-Consoles
$out.WriteLine('READY'); $out.Flush()
$marker = $in.ReadLine() -replace '^MARKER ', ''
# Claude Code animiert den Titel (Spinner) – die Markierung ist nur kurz sichtbar, also mehrfach nachsehen.
$mine = $null
for ($i = 0; $i -lt 60 -and -not $mine; $i++) {
  $mine = Get-Consoles | Where-Object { $_.title -eq $marker } | Select-Object -First 1
  if (-not $mine) { Start-Sleep -Milliseconds 50 }
}
if (-not $mine -or $mine.owner -eq 0) { $out.WriteLine('ERR eigenes Terminalfenster nicht gefunden'); $out.Flush(); exit 2 }
$prevTitle = ($before | Where-Object { $_.pid -eq $mine.pid } | Select-Object -First 1).title
$windows = @([RT]::TerminalWindows() | ForEach-Object {
  [pscustomobject]@{ hwnd = [int64]$_; title = [RT]::Text($_); minimized = [RT]::IsIconic($_); tabs = (Get-TabColors $_) } })
$own = [pscustomobject]@{ hwnd = $mine.owner; consoleTitle = $prevTitle; windows = $windows }
$out.WriteLine('OWN ' + ($own | ConvertTo-Json -Compress -Depth 6)); $out.Flush()

$cmd = $in.ReadLine()
if ($cmd -notmatch '^KEYS ') { exit 0 }
$target = [IntPtr][int64]$mine.owner
$previous = [RT]::GetForegroundWindow()
if ($previous -ne $target -and -not [RT]::Focus($target)) {
  $out.WriteLine('ERR Terminalfenster ließ sich nicht nach vorn holen, keine Tasten gesendet'); $out.Flush(); exit 3
}
foreach ($k in ($cmd -replace '^KEYS ', '').Split(',')) { [RT]::Chord([byte][int]$k) }
if ($previous -ne $target -and $previous -ne [IntPtr]::Zero) { [void][RT]::Focus($previous) }
$out.WriteLine('OK'); $out.Flush()
"""


def fail(msg):
    sys.exit(f"rename-terminal: {msg}")


def find_tty():
    """Terminal-Gerät der Sitzung – auch wenn stdin/stdout umgeleitet sind (z. B. im Bash-Tool)."""
    pid = os.getpid()
    while pid > 1:
        for fd in (0, 1, 2):
            try:
                target = os.readlink(f"/proc/{pid}/fd/{fd}")
            except OSError:
                continue
            if target.startswith("/dev/pts/"):
                return target
        with open(f"/proc/{pid}/stat") as f:
            pid = int(f.read().rsplit(")", 1)[1].split()[1])
    fail("kein Terminal (/dev/pts/*) in der Prozesskette gefunden")


def set_console_title(tty, title):
    with open(tty, "w") as f:
        f.write(f"\033]2;{title}\007")


def clean_console_title(title):
    """Claude Code stellt dem Titel einen Status-Glyph voran (✳, Spinner) – weg damit."""
    return re.sub(r"^[^\w\"'(]+\s*", "", title or "").strip()


def current_session_id(read_hook_input=False):
    """Sitzungs-ID aus der Umgebung; als SessionStart-Hook aus dem JSON auf stdin."""
    session_id = os.environ.get("CLAUDE_CODE_SESSION_ID")
    if session_id or not read_hook_input or sys.stdin.isatty():
        return session_id
    try:
        return json.load(sys.stdin).get("session_id")
    except (json.JSONDecodeError, AttributeError, OSError):
        return None


def session_names():
    session_id = current_session_id()
    names = {"session_id": session_id, "custom_title": None, "ai_title": None}
    if not session_id:
        return names
    for path in glob.glob(os.path.expanduser(f"~/.claude/projects/*/{session_id}.jsonl")):
        with open(path, encoding="utf-8", errors="replace") as f:
            for line in f:
                if '"custom-title"' not in line and '"ai-title"' not in line:
                    continue
                try:
                    entry = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if entry.get("type") == "custom-title":
                    names["custom_title"] = entry.get("customTitle")
                elif entry.get("type") == "ai-title":
                    names["ai_title"] = entry.get("aiTitle")
    return names


def parse_color(value):
    value = value.strip().lower()
    value = ALIASES.get(value, value)
    for name, hex_ in PALETTE:
        if value == name:
            return hex_
    if re.fullmatch(r"#?[0-9a-f]{6}", value):
        return "#" + value.lstrip("#")
    fail(f"unbekannte Farbe '{value}' – Name ({', '.join(n for n, _ in PALETTE)}), #RRGGBB oder auto")


def color_label(hex_):
    return NAME_BY_HEX.get(hex_, hex_) if hex_ else None


def color_distance(a, b):
    """Redmean-Abstand: grob, aber gut genug für "sieht gleich aus"."""
    (r1, g1, b1), (r2, g2, b2) = (tuple(int(h.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)) for h in (a, b))
    rm = (r1 + r2) / 2
    return ((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2) ** 0.5


def window_tabs(window, state):
    """Tabs eines Fensters mit Farbe: aus dem Abbild; scheitert das, aus dem Gedächtnis
    (dann nur der aktive Tab). color_source ist gelesen/gemerkt/unbekannt."""
    samples = window.get("tabs") or []
    if isinstance(samples, dict):
        samples = [samples]
    if samples and isinstance(samples[0], list):  # PowerShell verschachtelt Arrays gern doppelt
        samples = [t for inner in samples for t in inner]
    tabs = []
    for t in samples:
        no_color = color_distance(t["tab"], t["background"]) < NO_COLOR
        tabs.append({"name": t["name"], "active": t["active"],
                     "color": None if no_color else t["tab"], "color_source": "gelesen"})
    if not tabs:
        remembered = state.get(str(window["hwnd"]), {}).get("color")
        tabs.append({"name": window["title"], "active": True, "color": remembered,
                     "color_source": "gemerkt" if remembered else "unbekannt"})
    for t in tabs:
        t["window"] = window["title"]
    return tabs


def where(tab):
    """Lesbare Ortsangabe eines Tabs für Meldungen."""
    if tab["name"] == tab["window"]:
        return f"Fenster '{tab['window']}'"
    return f"Tab '{tab['name']}' im Fenster '{tab['window']}'"


def find_conflict(color, others):
    """Erster andere Tab, dessen Farbe `color` zu ähnlich ist."""
    return next((o for o in others if color_distance(color, o["color"]) < SIMILAR), None)


def load_state(open_hwnds):
    try:
        with open(STATE_FILE, encoding="utf-8") as f:
            state = json.load(f)
    except (OSError, json.JSONDecodeError):
        state = {}
    return {h: v for h, v in state.items() if h in open_hwnds}  # geschlossene Fenster vergessen


def save_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    os.replace(tmp, path)


def save_state(state):
    save_json(STATE_FILE, state)


def load_sessions():
    """Gemerktes Design je Sitzung: {session_id: {title, color, updated}}."""
    try:
        with open(SESSIONS_FILE, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return {}


def remember_session(session_id, entry):
    """Merkt das Design der Sitzung (leeres `entry` vergisst es) und räumt alte Sitzungen ab."""
    if not session_id:
        return
    oldest = (datetime.now() - timedelta(days=SESSION_MEMORY_DAYS)).isoformat(timespec="seconds")
    sessions = {s: e for s, e in load_sessions().items() if e.get("updated", "") >= oldest}
    if entry:
        sessions[session_id] = entry
    else:
        sessions.pop(session_id, None)
    save_json(SESSIONS_FILE, sessions)


def design_of_earlier_session(name, own_session_id):
    """Die Sitzung heißt jetzt `name`: trägt sie selbst ein Design, wird der Name dazu gemerkt.
    Zurück kommt das jüngste Design einer anderen Sitzung, die so hieß oder deren Tab so hieß."""
    sessions = load_sessions()
    own = sessions.get(own_session_id or "")
    if own and own.get("session_name") != name:
        remember_session(own_session_id, {**own, "session_name": name})
    wanted = name.strip().casefold()
    earlier = [e for s, e in sessions.items() if s != own_session_id
               and wanted in ((e.get("session_name") or "").casefold(), (e.get("title") or "").casefold())]
    if not earlier:
        return None
    newest = max(earlier, key=lambda e: e.get("updated", ""))
    return {"title": newest.get("title"), "color": newest.get("color"),
            "color_name": color_label(newest.get("color"))}


def update_settings(color_cmd, title_cmd):
    matches = glob.glob(SETTINGS_GLOB)
    if not matches:
        fail("settings.json von Windows Terminal nicht gefunden")
    path = matches[0]
    with open(path, encoding="utf-8-sig") as f:
        text = f.read()
    try:
        settings = json.loads(text)
    except json.JSONDecodeError as e:
        fail(f"settings.json ist kein reines JSON (Kommentare?), breche ab: {e}")
    backup = path + ".bak-rename-terminal"
    if not os.path.exists(backup):
        shutil.copy2(path, backup)

    actions = settings.setdefault("actions", [])
    bindings = settings.setdefault("keybindings", [])
    for action_id, keys, command in ((COLOR_ID, COLOR_KEYS, color_cmd), (TITLE_ID, TITLE_KEYS, title_cmd)):
        if command is None:
            continue
        drop = OLD_IDS | {action_id}
        actions[:] = [a for a in actions if a.get("id") not in drop]
        actions.append({"command": command, "id": action_id})
        bindings[:] = [b for b in bindings if b.get("id") not in drop and b.get("keys") != keys]
        bindings.append({"id": action_id, "keys": keys})

    new_text = json.dumps(settings, indent=4, ensure_ascii=False) + "\n"
    if new_text != text:
        with open(path, "w", encoding="utf-8") as f:
            f.write(new_text)
        time.sleep(0.6)  # Windows Terminal lädt die Datei selbständig neu


class Helper:
    def __init__(self):
        encoded = base64.b64encode(POWERSHELL.encode("utf-16-le")).decode()
        self.proc = subprocess.Popen(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", errors="replace", bufsize=1,
        )

    def send(self, line):
        self.proc.stdin.write(line + "\n")
        self.proc.stdin.flush()

    def expect(self, prefix):
        line = self.proc.stdout.readline().lstrip("﻿").rstrip("\r\n")
        if line.startswith(prefix):
            return line[len(prefix):].strip()
        if line.startswith("ERR"):
            fail(line[3:].strip())
        err = self.proc.stderr.read().strip()
        fail(f"unerwartete Antwort von PowerShell: {line or err or 'keine'}")

    def close(self):
        try:
            self.send("DONE")
        except (BrokenPipeError, OSError):
            pass
        try:
            self.proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.proc.kill()


def main():
    parser = argparse.ArgumentParser(description="Titel und Tabfarbe des eigenen Windows-Terminal-Fensters setzen")
    parser.add_argument("-t", "--title", help="neuer Tabtitel")
    parser.add_argument("-c", "--color", help="Tabfarbe: Name, #RRGGBB oder auto (erste freie)")
    parser.add_argument("--reset", action="store_true", help="Titel und Farbe zurücksetzen")
    parser.add_argument("--info", action="store_true", help="Lage als JSON ausgeben, nichts ändern")
    parser.add_argument("--force", action="store_true", help="Farbe auch vergeben, wenn ein anderes Fenster sie hat")
    parser.add_argument("--restore", action="store_true",
                        help="gemerktes Design dieser Sitzung wiederherstellen (für den SessionStart-Hook)")
    parser.add_argument("--renamed", metavar="NAME",
                        help="die Sitzung heißt jetzt NAME: gemerktes Design einer früheren Sitzung "
                             "dieses Namens als JSON ausgeben, nichts ändern")
    args = parser.parse_args()
    if not (args.title or args.color or args.reset or args.info or args.restore or args.renamed):
        parser.error("mindestens --title, --color, --reset, --info, --restore oder --renamed angeben")

    session_id = current_session_id(read_hook_input=args.restore)
    if args.renamed:
        design = design_of_earlier_session(args.renamed, session_id)
        if design:
            print(json.dumps(design, ensure_ascii=False))
        return
    if args.restore:
        remembered = load_sessions().get(session_id or "")
        if not remembered:
            return  # für diese Sitzung wurde nie ein Design gesetzt
        args.title, args.color = remembered.get("title"), remembered.get("color")

    tty = find_tty()
    helper = Helper()
    prev_console_title = None
    marker_set = False
    try:
        helper.expect("READY")
        marker = f"rename-terminal-{uuid.uuid4().hex}"
        marker_set = True
        stop = threading.Event()

        def keep_marker():  # gegen den Titel-Spinner von Claude Code anschreiben
            while not stop.is_set():
                set_console_title(tty, marker)
                stop.wait(0.03)

        writer = threading.Thread(target=keep_marker, daemon=True)
        writer.start()
        try:
            time.sleep(0.1)
            helper.send(f"MARKER {marker}")
            own = json.loads(helper.expect("OWN "))
        finally:
            stop.set()
            writer.join()
        prev_console_title = own.get("consoleTitle") or ""

        windows = own["windows"] if isinstance(own["windows"], list) else [own["windows"]]
        own_hwnd = str(own["hwnd"])
        state = load_state({str(w["hwnd"]) for w in windows})
        for w in windows:
            w["tab_list"] = window_tabs(w, state)
        # Eigener Tab = aktiver Tab des eigenen Fensters (dorthin gehen die Tastenkürzel).
        own_tabs = next(w["tab_list"] for w in windows if str(w["hwnd"]) == own_hwnd)
        own_tab = next((t for t in own_tabs if t["active"]), own_tabs[0])
        own_color = own_tab["color"]
        all_tabs = [t for w in windows for t in w["tab_list"]]
        others = [t for t in all_tabs if t is not own_tab and t["color"]]
        free = [(n, h) for n, h in PALETTE if not find_conflict(h, others)]

        if args.info:
            names = session_names()
            cwd = os.getcwd()
            print(json.dumps({
                "own_window": {
                    "hwnd": own["hwnd"],
                    "tab_title": next((w["title"] for w in windows if str(w["hwnd"]) == own_hwnd), None),
                    "color": color_label(own_color),
                },
                "session": {**names, "console_title": clean_console_title(prev_console_title)},
                "cwd": cwd,
                "project_folder": None if cwd == os.path.expanduser("~") else os.path.basename(cwd),
                "windows": [{
                    "hwnd": w["hwnd"], "title": w["title"], "own": str(w["hwnd"]) == own_hwnd,
                    "minimized": w.get("minimized", False),
                    "tabs": [{"name": t["name"], "active": t["active"], "color": color_label(t["color"]),
                              "color_source": t["color_source"]} for t in w["tab_list"]],
                } for w in windows],
                "colors_in_use_by_others": [f"{color_label(o['color'])} ({where(o)})" for o in others],
                "free_colors": [n for n, _ in free],
                "unknown_colors": [where(t) for t in all_tabs if t["color_source"] == "unbekannt"],
            }, indent=2, ensure_ascii=False))
            return

        if args.restore:
            args.force = True  # die gemerkte Farbe bleibt, auch wenn sie inzwischen ein anderes Fenster hat
            if args.color and own_color and color_distance(args.color, own_color) < NO_COLOR:
                args.color = None  # steht schon
            if args.title == own_tab["name"]:
                args.title = None
            if not (args.title or args.color):
                return

        color_cmd = title_cmd = None
        keys = []
        entry = state.get(own_hwnd, {})
        if args.reset:
            color_cmd, title_cmd = {"action": "setTabColor"}, {"action": "renameTab"}
            entry = {}
        if args.color:
            if args.color.strip().lower() == "auto":
                if own_color and not find_conflict(own_color, others):
                    color = own_color  # eigene Farbe ist schon eindeutig – behalten
                elif free:
                    color = free[0][1]
                else:
                    fail("alle Palettenfarben sind vergeben oder zu ähnlich – bitte eine #RRGGBB-Farbe angeben")
            else:
                color = parse_color(args.color)
            conflict = find_conflict(color, others)
            if conflict and not args.force:
                fail(f"Farbe {color_label(color)} ist zu ähnlich zu {color_label(conflict['color'])} "
                     f"({where(conflict)}). Freie Farben: "
                     f"{', '.join(n for n, _ in free) or 'keine'} (oder --force)")
            color_cmd = {"action": "setTabColor", "color": color}
            entry["color"] = color
        if args.title:
            title_cmd = {"action": "renameTab", "title": args.title}
            entry["title"] = args.title
        if color_cmd:
            keys.append(VK_F11)
        if title_cmd:
            keys.append(VK_F12)

        update_settings(color_cmd, title_cmd)
        helper.send("KEYS " + ",".join(map(str, keys)))
        helper.expect("OK")

        if entry:
            entry["updated"] = datetime.now().isoformat(timespec="seconds")
            state[own_hwnd] = entry
        else:
            state.pop(own_hwnd, None)
        save_state(state)
        session_entry = {k: entry[k] for k in ("title", "color", "updated") if k in entry}
        if args.restore:  # nur das Geänderte überschreiben, den Rest des Gemerkten behalten
            session_entry = {**remembered, **session_entry}
        elif session_entry:
            session_entry["session_name"] = session_names()["custom_title"]
        remember_session(session_id, session_entry)
        if args.restore:
            return  # die Ausgabe eines SessionStart-Hooks landet sonst im Gespräch
        print(f"Fenster {own_hwnd}: Titel={args.title or ('zurückgesetzt' if args.reset else 'unverändert')}, "
              f"Farbe={color_label(entry.get('color')) or ('zurückgesetzt' if args.reset else 'unverändert')}")
    finally:
        helper.close()
        if prev_console_title is not None:
            set_console_title(tty, prev_console_title)
        elif marker_set:
            set_console_title(tty, "")


if __name__ == "__main__":
    main()
