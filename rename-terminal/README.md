# rename-terminal

A Claude Code mod for **Claude Code running in WSL**, shown in Windows Terminal:
Claude **names the tab of its own session and gives it a tab color** that no
other open tab has, and a **resumed session gets its title and color back**.

## What this does

With several Claude Code sessions open, every tab looks the same. Type
`/rename-terminal` and the tab of that session gets a short title and a color
of its own, without a restart and without touching the window you are working
in at that moment.

| You type | Result |
| --- | --- |
| `/rename-terminal` | Claude picks title and color itself |
| `/rename-terminal Helix` | title "Helix", Claude picks the color |
| `/rename-terminal Helix lila` | title "Helix", color purple, if no other tab has it |
| `/recolor-terminal lila` | only the color changes, the title stays |
| `/recolor-terminal` | a 4 × 4 grid of color blocks with their names opens; click one or press its letter, Esc cancels; taken colors are marked |
| "give the terminal another color" | works without the slash command too |
| "reset the tab" | title and color back to default |

Without a name, Claude takes the session name (set with `/rename`), else the
topic of the session or the project folder. Without a color, the tab keeps the
color it has; a tab without one gets a free color. A color that another tab
already has, or one too close to it (stahlblau next to schieferblau), is refused,
and Claude tells you which tab has it and which colors are free.

The skill itself is written in German; Claude answers in your language.

### Resumed sessions

Every time the mod sets a title or color, it remembers them for that session.
When the session is resumed (`claude --resume`, `claude --continue`,
`/resume`), also in a new window, a `SessionStart` hook puts title and color
back. It runs in the background and does nothing for sessions the mod never
styled.

Resuming never changes the color: a session that was purple stays purple, even
if another tab is purple by now. Colors are checked against the other tabs
only when you run `/rename-terminal` or `/recolor-terminal` again. A color set
from the tab's context menu is not remembered; set it with `/recolor-terminal`.
"Reset the tab" forgets the session's design.

### A session name you used before

When you name a session with `/rename <name>` and an earlier session of that
name (or with that tab title) had a design, the mod asks whether to restore
it. On yes, the tab gets that title and color.

## Requirements

- WSL with interop (`powershell.exe` callable), `python3`
- Windows Terminal 1.21 or newer, installed from the Store
- The session runs directly in a Windows Terminal tab (not VS Code, SSH, tmux)

## Installation

```bash
claude plugin marketplace add systemNEO/claude-code-mods
claude plugin install rename-terminal@claude-code-mods
```

Running sessions pick it up with `/reload-plugins`.

## Colors

The palette is the 16 presets from the tab color menu of Windows Terminal.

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

The Windows Terminal names (`DodgerBlue`, `Crimson`, …), plain English names
(`blue`, `green`, `red`, …) and any `#RRGGBB` value work too.
Two colors count as too similar when their redmean distance is below 150.

## Side effects

- Two actions are added to the `settings.json` of Windows Terminal
  (`User.renameTerminal.*`) with the shortcuts **Ctrl+Alt+Shift+F11** (color)
  and **Ctrl+Alt+Shift+F12** (title). The first run leaves a backup,
  `settings.json.bak-rename-terminal`. The file is reformatted on save; if it
  contains comments, the mod stops instead of changing it.
- The session's own window comes to the front for a moment; afterwards the
  window that was active before is in front again.
- To read tab colors, the tabs of a window with several tabs are switched
  through briefly (about 0.2 s each), and minimized windows are shown without
  focus for about 0.3 s.
- State lives in `~/.local/state/rename-terminal/`: `sessions.json` (title and
  color per session, entries untouched for 180 days are dropped) and
  `windows.json` (colors per window, as a fallback when reading fails).

## Troubleshooting

| Message | Cause and remedy |
| --- | --- |
| `eigenes Terminalfenster nicht gefunden` | Try once more. If it stays, the session does not run directly in Windows Terminal. |
| `ließ sich nicht nach vorn holen` | Windows refused the window switch; no keys were sent. Try again or click into the window once. |
| `settings.json ist kein reines JSON` | The settings contain comments. Remove them, or set title and color from the tab's context menu. |
| `settings.json von Windows Terminal nicht gefunden` | Windows Terminal is not installed from the Store; not supported. |
| Title or color do not change | Check whether another program catches Ctrl+Alt+Shift+F11/F12 (graphics driver hotkeys, for example). |

## Uninstall

```bash
claude plugin uninstall rename-terminal@claude-code-mods
rm -rf ~/.local/state/rename-terminal
```

Remove the two actions in Windows Terminal under *Settings → Actions* (the
entries with Ctrl+Alt+Shift+F11/F12).

## How it works

Windows Terminal ignores title escape sequences under
`suppressApplicationTitle`, and a tab color set by escape sequence loses
against one set from the context menu. So the script writes the actions
`setTabColor` and `renameTab` with the wanted values into the terminal's
`settings.json` and triggers them by shortcut. It finds its own window through
a marker in the session's console title, and reads the colors of all tabs from
an image of each window (`PrintWindow`), because Windows Terminal reports them
nowhere. Details are in the [skill](skills/rename-terminal/SKILL.md).
