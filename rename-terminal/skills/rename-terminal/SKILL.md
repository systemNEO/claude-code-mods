---
name: rename-terminal
description: >
  Benennt das Windows-Terminal-Fenster (bzw. den Tab), in dem diese Claude-Sitzung unter WSL läuft,
  um und gibt ihm eine Tabfarbe, die kein anderes offenes Terminalfenster hat — ohne Neustart und
  ohne das gerade aktive Fenster zu treffen. Ohne Vorgaben wählt Claude Name und Farbe selbst
  (Sitzungsname, sonst Thema oder Projektordner). Nutze diesen Skill, wenn der Tab, das Terminal
  oder das Fenster umbenannt, eingefärbt, markiert oder von den anderen unterscheidbar gemacht
  werden soll ("benenn den Tab um", "gib dem Terminal eine Farbe", "Tabtitel ändern",
  "rename-terminal", "welches Fenster ist welches"), auch wenn weder Name noch Farbe genannt werden.
---

# rename-terminal

Setzt Titel und Tabfarbe des **eigenen** Windows-Terminal-Fensters, also des Fensters, aus dem
diese Sitzung läuft, auch wenn der Nutzer gerade in einem anderen Fenster arbeitet.

Alles erledigt `scripts/rename_terminal.py` (liegt in diesem Skill-Ordner). Rufe es mit dem
vollen Pfad auf: `python3 <skill-ordner>/scripts/rename_terminal.py`, der Skill-Ordner ist das
oben genannte Basisverzeichnis dieses Skills.

## Ablauf

### 1. Lage erfassen

```bash
python3 <skill-ordner>/scripts/rename_terminal.py --info
```

Liefert JSON mit:
- `own_window` – aktueller Tabtitel und aktuelle Tabfarbe des eigenen Fensters (`null` = keine)
- `session.custom_title` – Name der Sitzung (per `/rename` vergeben), sonst `null`
- `session.ai_title` / `session.console_title` – automatischer Themen-Titel von Claude Code
- `cwd`, `project_folder` – Arbeitsverzeichnis und dessen Ordnername (`null` im Home-Verzeichnis)
- `windows` – alle offenen Terminalfenster, je mit `tabs` (Name, `active`, Farbe); `color_source`
  sagt, woher die Farbe stammt: `gelesen` (aus dem Fensterbild, der Normalfall), `gemerkt`
  (Auslesen gescheitert, Farbe früher über diesen Skill gesetzt) oder `unbekannt`
- `colors_in_use_by_others` – Farben aller anderen Tabs, mit Fenster- bzw. Tabname
- `free_colors` – Palettenfarben, die keiner vergebenen Farbe zu ähnlich sind, in empfohlener Reihenfolge
- `unknown_colors` – Tabs, deren Farbe sich nicht feststellen ließ (normalerweise leer)

### 2. Titel bestimmen

Hat der Nutzer einen Namen genannt, nimm genau den. Sonst in dieser Reihenfolge:
1. **Sitzungsname** `session.custom_title`, wenn vorhanden.
2. Sonst das, was die Sitzung am besten beschreibt: das **aktuelle Thema** (aus dem Gespräch oder
   `session.ai_title`) oder der **Projektordner** (`project_folder`). Nimm den Projektordner, wenn
   er aussagekräftig ist (z. B. `helix`, `pc-website`). Nichtssagende Ordner (`src`, `scripts`,
   `tmp`, das Home-Verzeichnis) überspringst du und nimmst das Thema.

Titel kurz halten: 1–3 Wörter, höchstens ~24 Zeichen, keine Anführungszeichen, kein Emoji.
Der Titel soll sich von den Titeln der anderen Fenster in `windows` unterscheiden.

### 3. Farbe bestimmen

- **Farbe vom Nutzer genannt:** Einfach setzen – das Script lehnt sie ab, wenn sie einer Farbe
  eines anderen Fensters zu ähnlich ist (z. B. stahlblau neben schieferblau). Dann dem Nutzer sagen,
  welches Fenster sie schon hat, und freie Farben vorschlagen. `--force` nur, wenn der Nutzer die
  doppelte Farbe ausdrücklich will.
- **Keine Farbe genannt:** Hat das eigene Fenster schon eine Farbe (`own_window.color`), behalte
  sie. Sonst wähle aus `free_colors` eine, die zum Thema passt (z. B. rot für Produktion/Ops,
  grün für Tests, gelb für Doku/Notizen); ohne erkennbaren Bezug nimm die erste freie oder `auto`.
- Nur Farben aus `free_colors` (oder eigene `#RRGGBB`, die das Script dann prüft).
- Stehen Fenster in `unknown_colors`, erwähne kurz, dass deren Farbe nicht geprüft werden konnte.

Palette (die 16 Vorgaben aus dem Farbmenü von Windows Terminal): blau, orange, grün, lila, rot,
türkis, gelb, pink, sand, schieferblau, limette, hellblau, magenta, seegrün, stahlblau, grau.
Beliebige `#RRGGBB`-Werte gehen ebenfalls.

### 4. Setzen

```bash
python3 <skill-ordner>/scripts/rename_terminal.py -t "<Titel>" -c <farbe>
```

Weitere Aufrufe: `-t` oder `-c` allein; `-c auto` (erste freie Farbe); `--reset` (Titel und Farbe
zurücksetzen). Das Script lehnt eine Farbe, die ein anderes offenes Fenster hat, selbst ab
(Exit-Code 1 mit Liste freier Farben).

Danach dem Nutzer in einem Satz sagen, welcher Titel und welche Farbe gesetzt wurden.

## Merken und Wiederherstellen

Jedes Setzen merkt Titel und Farbe unter der Sitzungs-ID
(`~/.local/state/rename-terminal/sessions.json`), `--reset` vergisst sie. `--restore` setzt das
gemerkte Design der Sitzung wieder (ohne Ausgabe; nichts gemerkt oder steht schon: nichts zu tun).
Das Plugin ruft es selbst auf, über seinen `SessionStart`-Hook beim Fortsetzen einer Sitzung
(`hooks/hooks.json`, Matcher `resume`).

Wiederherstellen ändert die Farbe nie: Eine Sitzung, die lila war, bleibt lila, auch wenn
inzwischen ein anderer Tab lila ist. Geprüft werden die Farben erst wieder, wenn der Nutzer den
Skill neu aufruft; dann gilt Schritt 3.

Zum Plugin gehören zwei Dinge, die ohne diesen Skill laufen; nenne sie, wenn sie passen:

- `/recolor-terminal [farbe]` setzt nur die Farbe. Ohne Wert öffnet es ein Raster aus 4 × 4
  Farbblöcken, wählbar per Klick oder Buchstabe. Will der Nutzer eine Farbe aussuchen, ohne eine
  zu nennen, verweise darauf, statt selbst eine Auswahl zu bauen.
- Nach `/rename <name>` fragt das Plugin, ob das Design einer früheren Sitzung dieses Namens
  wiederhergestellt werden soll (`--renamed NAME` liefert es als JSON).

## Wenn etwas schiefgeht

- `eigenes Terminalfenster nicht gefunden`: einmal wiederholen. Klappt es wieder nicht, läuft die
  Sitzung vermutlich nicht in Windows Terminal unter WSL (z. B. VS Code, SSH, tmux) – dann gibt
  es dieses Fenster nicht, dem Nutzer das sagen.
- `ließ sich nicht nach vorn holen`: Windows hat den Fensterwechsel verweigert. Es wurden keine
  Tasten gesendet. Nochmal versuchen oder den Nutzer bitten, kurz ins Fenster zu klicken.
- `settings.json ist kein reines JSON`: Die Einstellungen enthalten Kommentare; das Script ändert
  sie dann nicht. Dem Nutzer den Grund nennen.

## Wie es funktioniert (für Fehlersuche)

- Titel per Escape-Sequenz werden bei `suppressApplicationTitle` ignoriert. Die Tabfarbe ließe sich
  zwar per Escape-Sequenz setzen (`OSC 4;264;rgb:…` oder DECAC `CSI 2;fg;bg,|`), verliert aber gegen
  eine per Kontextmenü gesetzte Farbe und geht verloren, wenn ein Programm die Palette zurücksetzt.
  Das Script schreibt deshalb die Aktionen `setTabColor` und
  `renameTab` mit den Werten in die `settings.json` (IDs `User.renameTerminal.*`, Kürzel
  `Strg+Alt+Shift+F11`/`F12`; beim ersten Lauf entsteht `settings.json.bak-rename-terminal`)
  und löst sie per Tastenkürzel aus.
- Das eigene Fenster findet es über eine Markierung im Konsolentitel der Sitzung: PowerShell hängt
  sich an die Konsolen aller `wsl.exe`-Prozesse, sucht die Markierung und nimmt den Besitzer der
  Pseudo-Konsole – das ist das Terminalfenster. Es holt es kurz nach vorn, sendet die Tasten und
  stellt das vorher aktive Fenster wieder her. Der vorherige Konsolentitel wird zurückgeschrieben.
- Windows Terminal meldet die Tabfarbe nirgends (keine API, UI Automation ohne Farbe, `state.json`
  nur beim Beenden). Das Script liest sie deshalb aus einem Abbild jedes Fensters (`PrintWindow`,
  klappt auch verdeckt): Pixel im aktiven Tab gegen den Terminalhintergrund darunter – gleich
  heißt „keine Farbe“. So werden auch per Kontextmenü gesetzte Farben erkannt.
- Inaktive Tabs zeigen nur eine abgedunkelte Mischfarbe. Bei Fenstern mit mehreren Tabs aktiviert
  das Script deshalb jeden Tab kurz per UI Automation (ohne das Fenster nach vorn zu holen), liest
  ihn aus und stellt danach den vorher aktiven Tab wieder her (~0,2 s pro inaktivem Tab).
- Minimierte Fenster haben kein Abbild (Windows hält nur einen 160×28-Stummel vor). Das Script
  stellt sie deshalb kurz ohne Fokus wieder her (`SW_SHOWNOACTIVATE`, ~0,3 s sichtbar), liest sie
  aus und minimiert sie wieder (`SW_SHOWMINNOACTIVE`). Das Vordergrundfenster bleibt dabei gleich.
- Scheitert das Auslesen trotzdem, gilt die Farbe aus `~/.local/state/rename-terminal/windows.json`,
  sofern sie über diesen Skill gesetzt wurde.
- „Zu ähnlich“ heißt Redmean-Farbabstand unter 150 (stahlblau ↔ schieferblau ≈ 105, sand ↔ grau ≈ 84).
- Hat ein Fenster mehrere Tabs, trifft es den dort aktiven Tab.

Voraussetzungen: WSL mit Interop (`powershell.exe` aufrufbar), Windows Terminal ≥ 1.21, python3.
