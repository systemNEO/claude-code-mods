---
name: recolor-terminal
description: >
  Ändert nur die Tabfarbe des Windows-Terminal-Tabs, in dem diese Claude-Sitzung unter WSL läuft;
  der Titel bleibt. Mit Farbangabe (Name oder #RRGGBB) wird sie gesetzt, ohne Angabe wählt der
  Nutzer aus 16 Farben. Nutze diesen Skill, wenn der Nutzer `/recolor-terminal` tippt oder nur
  die Farbe des Tabs oder Terminals ändern oder aussuchen will ("andere Tabfarbe", "mach den Tab
  lila", "Farbe auswählen"). Soll auch der Titel geändert werden, ist es der Skill rename-terminal.
argument-hint: "[farbe]"
---

# recolor-terminal

Setzt die Tabfarbe des eigenen Windows-Terminal-Tabs. Das Script liegt im Nachbar-Skill:
`<skill-ordner>/../rename-terminal/scripts/rename_terminal.py`, der Skill-Ordner ist das oben
genannte Basisverzeichnis dieses Skills. Die gesetzte Farbe wird für die Sitzung gemerkt und beim
Fortsetzen wiederhergestellt.

## Mit Farbangabe

Der Nutzer hat eine Farbe genannt (Palettenname, englischer Name oder `#RRGGBB`):

```bash
python3 <script> -c <farbe>
```

Lehnt das Script ab, weil ein anderer Tab die Farbe (oder eine zu ähnliche) hat, sag dem Nutzer,
welcher Tab sie hat, und biete die Auswahl unten an. `--force` nur, wenn der Nutzer die doppelte
Farbe ausdrücklich will.

## Ohne Farbangabe: Auswahl aus 16 Farben

1. `python3 <script> --info` ausführen. `free_colors` nennt die freien Palettenfarben,
   `own_window.color` die jetzige Farbe.
2. Mit AskUserQuestion in zwei Schritten wählen lassen (das Werkzeug zeigt höchstens vier
   Optionen je Frage, der Nutzer kann über „Other“ jederzeit einen eigenen Wert tippen):

   **Frage 1, Farbfamilie** (Kopfzeile „Farbfamilie“):

   | Option | Farben |
   | --- | --- |
   | Blau | blau, stahlblau, schieferblau, hellblau |
   | Grün und Türkis | grün, seegrün, limette, türkis |
   | Rot und Violett | rot, pink, lila, magenta |
   | Warm und Neutral | orange, gelb, sand, grau |

   Die Beschreibung jeder Option nennt ihre vier Farben und wie viele davon frei sind.

   **Frage 2, Farbe** (Kopfzeile „Tabfarbe“): die vier Farben der gewählten Familie, immer alle
   vier. Beschreibung je Farbe: der Hex-Wert und „frei“, „deine jetzige Farbe“ oder „vergeben:
   <Tab oder Fenster aus `colors_in_use_by_others`>“. Eine Farbe, die nicht in `free_colors`
   steht und nicht die eigene ist, gilt als vergeben; die Zuordnung zum Tab ist die ähnlichste
   Farbe aus `colors_in_use_by_others`.

3. Die gewählte Farbe setzen: `python3 <script> -c <farbe>`. Hat der Nutzer bewusst eine
   vergebene Farbe gewählt, mit `--force`.
4. Tippt der Nutzer bei einer der Fragen einen eigenen Wert, gilt der wie eine Farbangabe.

Danach in einem Satz sagen, welche Farbe gesetzt wurde.

## Farben

Es sind die 16 Vorgaben aus dem Farbmenü von Windows Terminal; ihre englischen Namen gehen auch.

| Name | Windows Terminal | Hex | Name | Windows Terminal | Hex |
| --- | --- | --- | --- | --- | --- |
| blau | DodgerBlue | `#1e90ff` | rot | Crimson | `#dc143c` |
| stahlblau | SteelBlue | `#4682b4` | pink | MediumVioletRed | `#c71585` |
| schieferblau | SlateBlue | `#6a5acd` | lila | BlueViolet | `#8a2be2` |
| hellblau | SkyBlue | `#87ceeb` | magenta | Magenta | `#ff00ff` |
| grün | LimeGreen | `#32cd32` | orange | DarkOrange | `#ff8c00` |
| seegrün | MediumSeaGreen | `#3cb371` | gelb | Yellow | `#ffff00` |
| limette | Lime | `#00ff00` | sand | Tan | `#d2b48c` |
| türkis | Cyan | `#00ffff` | grau | DarkGray | `#a9a9a9` |

Fehlermeldungen des Scripts: siehe Skill rename-terminal, Abschnitt „Wenn etwas schiefgeht“.
