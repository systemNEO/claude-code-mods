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
   | Blau | blau, hellblau, indigo, türkis |
   | Grün und Gelb | grün, hellgrün, limette, gelb |
   | Rot und Warm | rot, dunkelrot, orange, braun |
   | Lila und Neutral | lila, pink, grau, weiß |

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

| Name | Hex | Name | Hex |
| --- | --- | --- | --- |
| blau | `#1565c0` | grün | `#2e7d32` |
| hellblau | `#0288d1` | hellgrün | `#aed581` |
| indigo | `#3949ab` | limette | `#9e9d24` |
| türkis | `#00838f` | gelb | `#f9a825` |
| rot | `#c62828` | lila | `#6a1b9a` |
| dunkelrot | `#8b0000` | pink | `#ad1457` |
| orange | `#ef6c00` | grau | `#546e7a` |
| braun | `#5d4037` | weiß | `#eceff1` |

Fehlermeldungen des Scripts: siehe Skill rename-terminal, Abschnitt „Wenn etwas schiefgeht“.
