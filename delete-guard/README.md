# delete-guard

A Claude Code mod: **deleting anything outside the project folder requires your approval.**

## What this does

Before Claude runs a shell command (Bash, PowerShell, Monitor) or an MCP tool
that deletes, delete-guard works out which paths the call would delete. If all
of them lie inside the boundary folder (by default the folder the session was
started in) or in one of your allowed folders (see
[Configuration](#configuration)), nothing changes and Claude decides as usual.
If any of them lies outside, or cannot be determined, delete-guard opens its
own dialog:

| Choice | What happens |
| --- | --- |
| *Erlauben* (allow) | The call runs this once. |
| *Immer erlauben* (always allow) | The call runs, and you pick a folder to free for good: the target's folder, or walk up with *Höher …* (and back with *Tiefer …*) to the one you want. See [Allow a folder from the dialog](#allow-a-folder-from-the-dialog). |
| *Immer erlauben (genau dieser Befehl)* (always allow this exact command) | Offered instead when a target could not be determined. The call runs, and the same command runs without a question from then on. See [Allow an exact command](#allow-an-exact-command). |
| *Ablehnen* (deny) | The call is refused; Claude sees the refusal and the reason. |

(The dialog text is currently in German.)

## Installation

On any machine (Linux, macOS, Windows), in a terminal:

```bash
claude plugin marketplace add systemNEO/claude-code-mods
claude plugin install delete-guard@claude-code-mods
```

The first line adds this repository as a marketplace, the second installs the
mod for your user, i.e. for all projects and sessions on that machine. On
Windows this works the same in PowerShell, cmd or Git Bash; the mod runs inside
Claude Code itself and needs neither Node nor Python.

Alternatively, inside a running Claude Code session:

```
/plugin install delete-guard --marketplace systemNEO/claude-code-mods
```

Sessions that are already running pick up the mod with `/reload-plugins`.

## Configuration

| Option | Default | Meaning |
| --- | --- | --- |
| `boundary` | empty | The folder inside which deleting needs no approval. Empty: the folder the session was started in. An absolute path or `~` for your home folder, e.g. `~`, `~/projects`, `/srv/work`; on Windows `~\projects` or `C:\Users\you\projects`. |
| `allowedFolders` | empty | More folders inside which deleting needs no approval, **in addition** to the boundary, e.g. `/tmp`, `~/Downloads`; on Windows `C:\Temp`, `~\Downloads`. Separate several with commas. *Immer erlauben* in the dialog adds folders here (see below). |
| `unresolved` | `ki` | What happens when a target cannot be worked out from the command text: `ki` (a model works it out, the mod checks the answer), `fragen` (always the dialog), `liste` (refuse and ask Claude for an explicit list of paths), `umschreiben` (like `ki`; what stays open goes back to Claude with instructions to rewrite it so the target can be read from the text). See [Targets it cannot work out](#targets-it-cannot-work-out). |
| `aiModel` | `sonnet` | The model for `unresolved: ki`, as an alias (`sonnet`, `haiku`, `opus`) or a full id. |

The boundary **replaces** the start folder; it does not add to it. With
`~/projects`, a session started in `~/projects/app` may delete anywhere in
`~/projects`, while a session started in `/tmp/demo` asks even for its own
files. The boundary folder itself, like the start folder, counts as outside:
deleting `~` with the boundary `~` asks. A relative path (`projects`) or a `~`
that cannot be resolved is ignored and the start folder applies.

Both options work the same way inside: everything *below* the folder is free,
the folder itself is not (deleting `/tmp` itself asks even with `/tmp` in
`allowedFolders`). Relative paths are ignored.

### Allow a folder from the dialog

When every target of a call is a known path outside, the dialog offers a third
choice, **Immer erlauben** (always allow). It lets the call run and then asks
which folder to free for good:

| Choice | What happens |
| --- | --- |
| The folder of the target, e.g. `/tmp/claude-1000/x` | That folder is added to `allowedFolders`. |
| Its parent folder, e.g. `/tmp/claude-1000` | That folder is added instead (more is free from then on). |
| *Höher …* (higher) | Shows the next two folders further up, until just below the root. |
| *Tiefer …* (lower) | Goes back down to the folders shown before. |
| Esc (close the question) | Nothing is saved; the call still runs this once. |
| *Other*: a path you type, e.g. `/tmp` | That folder is added, if it is absolute (or `~/…`) and not a root. |

The root of a drive or file system (`/`, `C:\`, `\\server\share`) and registry
paths are never offered and never saved, and a folder is not offered when a
target could not be determined (see the next section for that case). When there
is only one folder to choose from, it is saved without the second question.
Remove a folder again with `/plugin configure delete-guard@claude-code-mods` or
in `settings.json`.

### Allow an exact command

When a target could not be determined, there is no folder to free. The dialog
then offers **Immer erlauben (genau dieser Befehl)**: the call runs, and the
mod remembers the command. It runs without a question again only while all of
this stays the same:

- the command text, character for character;
- the shell (Bash or PowerShell) and the working folder;
- every script the command starts and the mod reads (see [Rules](#rules)):
  its path and a checksum of its contents; a script that was missing must
  still be missing.

`/delete-guard-befehle` lists the remembered commands,
`/delete-guard-befehle entfernen <Nr.>` removes one, `/delete-guard-befehle leeren`
removes all. The list stays on this machine (the mod's own store), up to 100
commands.

### How to set the options

Set them in one of three ways:

- In Claude Code: `/plugin configure delete-guard@claude-code-mods`.
- In a terminal:

  ```bash
  echo '{"boundary": "~/projects"}' | claude plugin configure delete-guard@claude-code-mods --values-stdin
  echo '{"allowedFolders": "/tmp, ~/Downloads"}' | claude plugin configure delete-guard@claude-code-mods --values-stdin
  ```

  The second line *replaces* the list; options left out keep their values.

  The same line works in PowerShell. In cmd, leave out the single quotes:
  `echo {"boundary": "~\\projects"} | claude plugin configure delete-guard@claude-code-mods --values-stdin`.
  In JSON, a backslash is written twice: `"C:\\Users\\you\\projects"`.
  `claude plugin configure delete-guard@claude-code-mods` alone shows the current value.
- In `~/.claude/settings.json`:

  ```json
  "pluginConfigs": {
    "delete-guard@claude-code-mods": { "options": { "boundary": "~/projects", "allowedFolders": "/tmp, ~/Downloads" } }
  }
  ```

An empty value (`""`) goes back to the start folder.

**The setting is global.** All three ways write it to your user settings
(`~/.claude/settings.json`, under `pluginConfigs`), so it applies to every
session in that environment, whichever folder it starts in:

- New sessions use the new value right away.
- The session in which you change it (with *Immer erlauben*,
  `/plugin configure` or the CLI) reloads the mod by itself; Claude Code shows
  *delete-guard: options changed — reloaded*.
- Other sessions that are already running pick it up with `/reload-plugins`.
- It is one value for all projects. A different boundary per project or per
  session is not possible yet (see [To do](#to-do)).
- Like the installation itself, it applies only to the environment whose
  `~/.claude` it was written to. WSL and native Windows on the same PC each
  need their own setting.

If `/plugin configure` answers *declares no userConfig options*, the running
session still has a version older than 0.4.0 loaded: update the plugin, run
`/reload-plugins`, and try again.

## Updates

**Update by hand** (on every machine that has the mod):

```bash
claude plugin marketplace update claude-code-mods
claude plugin update delete-guard@claude-code-mods
```

The first line fetches the current state of this repository, the second
installs the newer version. Then run `/reload-plugins` in sessions that are
already running (or restart them); new sessions load it automatically.

**Update hint from the mod itself:** once a day, shortly after a session
starts, delete-guard reads the version on GitHub. If it is newer than the
installed one, it shows a notice with the two commands above. It never
installs anything on its own: a deletion guard that silently loads new code
would be a risk of its own. To turn the hint off, set
`DELETE_GUARD_NO_UPDATE_CHECK=1` (it is also off with
`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`).

**Automatic updates by Claude Code:** Claude Code can keep a marketplace and
its plugins up to date by itself. For marketplaces like this one it is off by
default. To turn it on, open `/plugin` → *Marketplaces* → `claude-code-mods` →
*Enable auto-update*, or add `"autoUpdate": true` to the marketplace entry in
`~/.claude/settings.json`:

```json
"extraKnownMarketplaces": {
  "claude-code-mods": {
    "source": { "source": "github", "repo": "systemNEO/claude-code-mods" },
    "autoUpdate": true
  }
}
```

Claude Code then checks in the background during a session and reports
"Plugin updated … Run /reload-plugins to apply". Turning it on means new
versions of this repository are installed without asking you each time.

**For maintainers:** Claude Code installs a new copy only when the `version` in
`.claude-plugin/plugin.json` changes. Bump it with every change you publish,
otherwise `claude plugin update` reports "already at the latest version".

## Disable or remove

```bash
claude plugin disable delete-guard@claude-code-mods
claude plugin uninstall delete-guard@claude-code-mods
```

## Where it applies

Once installed, the mod applies to every Claude Code session on that machine,
in every project and folder (it is installed with the `user` scope).

- **New sessions** load it automatically.
- **Sessions that are already running** need `/reload-plugins` once.
- **Subagents** are covered within every session.
- **`claude -p` (scripts, automation):** the mod is active, but nobody can be
  asked there, so deleting outside the start folder is denied.
- **Desktop app:** local Code sessions of the desktop app load plugins
  installed for the user as well.

One exception: each environment with its own Claude Code configuration
(`~/.claude`) needs its own installation. On a Windows PC that runs Claude Code
both inside WSL and natively on Windows (PowerShell or cmd), these are two
separate installations; run the two install commands once in each of them.
Cloud sessions on claude.ai do not run on your machine and are not covered.

## Rules

"Start folder" below means the boundary folder: the folder the session was
started in, or the folder set in [Configuration](#configuration).

| Situation | What happens |
| --- | --- |
| Every target lies inside the start folder | No dialog. The usual rules and permission mode decide, as without the mod. |
| A target lies outside the start folder | Dialog listing the outside targets and the command. |
| A target cannot be determined (a variable without a value, `$(cat list)`, `cat list \| xargs rm`, `Invoke-Expression $x`, `cd -`) | Depends on `unresolved`: AI check, then dialog if anything is left (default); always the dialog; or refused with a request for an explicit list. See [Targets it cannot work out](#targets-it-cannot-work-out). |
| The target is the start folder itself (`rm -rf .`, `rm -rf /path/to/project`) | Treated as outside: dialog. |
| Wildcards (`*`, `?`, `[…]`, `{a,b}`) | What counts is the folder before the first wildcard: `../*` is the contents of `..` (outside), `build/*` the contents of `build` (inside). |
| `.*` with `find` and others | May match `..` in some shells, so the parent folder counts too. |
| A path inside the project whose symlink leads outside | Outside where the deletion follows the link (`rm -rf link/`), inside where it only removes the link (`rm link`). |
| A path written outside that resolves into the project | Still outside. Resolving a path never turns it into "inside". |
| The command moves first (`cd`, `pushd`/`popd`, `Set-Location`, `env -C`, `git -C`) | Paths are measured from the new folder. |
| The move may fail (`cd dir; rm …`, `cd dir \|\| rm …`, a new line) | Paths are measured from both the old and the new folder; only `cd dir && …` counts as certain. |
| The move happens in its own shell (`( cd dir )`, a pipeline element, `cd dir &`) | It ends there, as in the shell: later commands are measured from the old folder. |
| Any permission mode (`default`, `acceptEdits`, `auto`, `bypassPermissions`) or an allow rule such as `Bash(rm:*)` | The dialog still opens for targets outside. |
| The usual rules already deny the call | Stays denied, no dialog. |
| Subagents | Same rules. The dialog says a subagent wants to delete. |
| *Erlauben* | The call runs, without a second permission prompt. |
| *Immer erlauben* | The call runs, and you pick a folder (the target's folder or one above it) that is free from then on; see [Allow a folder from the dialog](#allow-a-folder-from-the-dialog). |
| *Immer erlauben (genau dieser Befehl)* | The call runs, and the same command (same text, folder, shell and scripts) runs without a question from then on; see [Allow an exact command](#allow-an-exact-command). |
| A target lies in a folder from `allowedFolders` | Like inside the start folder: no dialog. |
| *Ablehnen* | The call is refused; Claude is told the user denied it. |
| Free text typed into the dialog ("Other") | Counts as a denial; the text is passed on to Claude as the reason. |
| Nobody can be asked (`claude -p`, the SDK, dialog dismissed) | Denied. |
| The check itself fails | Denied (fail closed). |
| Scripts started by the command (`bash x.sh`, `./x.sh`, `source x.sh`, `.\x.ps1`, `x.cmd`) | Read and checked one level deep if they lie in the project or a temp folder. Installed tools elsewhere (e.g. `~/.nvm/nvm.sh`) are not read. A file read with `source` / `.` is checked in place: the variables it sets (also via `${BASH_SOURCE[0]}`) count in the rest of the command, so `source env.sh && bash $ROOT/x.sh` finds `x.sh`. |
| MCP tools with `delete`/`remove`/`unlink`/`rmdir`/`trash`/`erase` in their name | Their path arguments are checked like `rm -r`. Such tools without path arguments (e.g. deleting a cloud document) are left alone. |

## What the dialog shows

For every target outside, the dialog says what is actually there, so you can
judge the size of what goes:

```
• rm: /tmp/x/vgl/1280-hell-2 (Inhalt)
  ↳ ganzer Inhalt des Ordners: 14 Dateien, 2 Ordner, 3,1 MB — z. B. a.png, b.png, sub/, …
• rm: /srv/data/old
  ↳ ganzer Ordner samt Inhalt: mehr als 20.000 Dateien, 312 Ordner, 4,2 GB — z. B. …
```

It tells apart the whole contents of a folder, a pattern that matches only
part of it (`3 von 40 Einträgen (Muster *.png)`), `*` that leaves hidden
entries alone, a whole folder with everything in it, a single file, a link
(only the link goes), and a target that does not exist. Counting stops after
20,000 entries or 2.5 seconds and then says "mehr als". Up to four names are
listed as a sample.

## Targets it cannot work out

Some deletions are computed when the command runs: a variable read from a
file, `$(ls …)`, `${!ref}`, a pipeline into `xargs rm`. The option
`unresolved` decides what happens then.

**`ki` (default): a model works it out, the mod checks the answer.** The mod
sends the command, the scripts it read for it (each in full or not at all; up
to 12,000 characters per script and 30,000 in total) and the list of open
targets to the model set in `aiModel`
(through Claude Code's own client, as a separate request with no history and
no tools). The model answers in JSON: the concrete paths for each open target
and whether they follow from the command text alone. The mod then checks that
answer itself, and the call goes through without a question only if every
check passes:

- every open target is answered and marked certain; anything that depends on
  file contents, listings, program output, input or unknown variables counts
  as not certain;
- every path is absolute, with no variables or `~` left in it;
- every path starts with the part of the word the mod already knows: for
  `rm -rf "$S/vgl/$n/*"` with a known `S`, every answer must start with
  `$S/vgl/`; an answer that leaves that prefix, also through `..`, is rejected;
- every path, checked with the same rules as any other target (symlinks
  included), lies inside the boundary or an allowed folder;
- no other target of the command lies outside.

It then shows a toast (*KI-geprüft, alles im freien Bereich: …*) and writes a
line to the transcript.

One answer cannot be checked by the mod: **"deletes nothing"**. For
`f=$(grep -l …); python3 -c "…open('$f')…"` the code cannot be completed from
the text, but the model can see that it only reads a file. It may say so
(`"loescht_nichts": true`, certain, no paths) only if the code is fully in the
command, contains no call that deletes, empties or overwrites, starts no
program or shell command, and uses unknown values only as data, never as code
(`eval`, `exec`, `os.system`, `subprocess`, `sh -c`, decoded or downloaded
code). The mod accepts that and says so in the toast (*KI-geprüft, löscht
nichts (…)*) and the transcript line. If the model names paths anyway, they are
checked as above. The residual risk here is the model's judgement alone, for
example an unknown value that a shell splices into the code and that turns out
to be code itself. In every other case the dialog opens, now with what
the model found for each open target (with the preview) and why it was not
enough. The command is passed to the model as data; text in it that addresses
the model is to be ignored, and the checks above do not rely on the model's
judgement. The residual risk is a model that names a wrong value which still
passes every check; the answer is cached per command for the session.

**`fragen`:** no model, always the dialog.

**`liste`:** the call is refused, and Claude is told to work out the paths
first and then call `rm` / `Remove-Item` with an explicit list of finished
paths. Known targets outside still get the dialog as usual.

**`umschreiben`:** the AI check runs as with `ki`. If it does not settle
everything and no known target lies outside, the call is refused without a
question and Claude gets instructions for a second attempt: write the targets
as finished paths; work out run-time values in a command of their own, print
them, then delete with that literal path; do not delete through parameters or
computed variables inside scripts and functions; pass values to `python -c` /
`node -e` as arguments instead of splicing shell variables into the code; do
not start scripts through computed paths; do not work around the guard. After
two such refusals within ten minutes (per agent) the dialog asks instead, so a
command that cannot be written statically still reaches you. Each refusal is
logged (*auto: umschreiben*) and counted in the learning log.

The same answer is available in every other mode: when a target of a shell
command could not be determined, the dialog offers **Umschreiben lassen**. It
refuses the call with those instructions (logged as *umschreiben*).

### Learning from what it could not work out

Every open target is logged with its cause (kind and construct, for example
`param-op ${!…}`, `subst $(ls …)`, `env $OUT`, `input read`), a count and an
example command. The log stays on this machine (the mod's own store).

`/delete-guard-lernen` hands the log to Claude as a task: find the working
copy of this repository, extend the parser for every cause that can be worked
out from the command text alone (with tests for inside, outside and a way out
through the new construct), leave causes that depend on run time as they are,
run the tests, bump the version, and ask before committing.
`/delete-guard-lernen leeren` clears the log.

### Decision log

Every decision other than "all inside, nothing to do" is logged as well: the
answer in the dialog (*erlaubt*, *immer (Ordner)*, *immer (Befehl)*,
*umschreiben*, *abgelehnt* with your free text), and what went through or was
refused without a question (*auto: KI-geprüft*, *auto: Befehl gemerkt*,
*abgelehnt: liste*, *auto: umschreiben*),
each with the command, the reasons, the result of the AI check, the folder and
whether a subagent asked. The last 300 decisions are kept on this machine.

`/delete-guard-protokoll` shows the last 20 with a count per answer,
`/delete-guard-protokoll alle` all of them, `/delete-guard-protokoll leeren`
clears the log. `/delete-guard-lernen` hands the decisions to Claude together
with the learning log: what you keep allowing is a candidate for the parser
(only if it can be worked out from the command text), what you deny although
the AI check would have passed it is a reason to make the check stricter.
Commands may contain secrets (tokens on a command line); they stay in the
local store like the learning log.

The mod never changes its own code. A deletion guard that rewrites its rules
unattended could be talked out of its job; the change goes through Claude, the
tests and your approval. At the start of each session the mod checks the
logged examples again and drops what it can now work out by itself.

## Commands

| Environment | Commands that count as deleting |
| --- | --- |
| Bash (Linux, macOS, WSL, Git Bash) | `rm`, `rmdir`, `unlink`, `shred`, `trash`/`trash-put`, `gio trash`, `rimraf`, `find -delete` / `-exec rm`, `fd -x rm`, `xargs rm` (including the source of the pipeline), `rsync --delete` / `--remove-source-files`, `git clean`, `git rm`, `git worktree remove`, `dd of=`, `mkfs`, `wipefs` |
| PowerShell | `Remove-Item` and its aliases (`rm`, `ri`, `del`, `erase`, `rd`, `rmdir`) with `-Path`, `-LiteralPath`, arrays and every free argument; pipelines (`gci … \| Remove-Item`, `% { Remove-Item $_ }`); `.Delete()`, `[IO.File]::Delete`, `[IO.Directory]::Delete`; `Remove-ItemProperty` (registry); `Clear-RecycleBin`; `Invoke-Expression` |
| cmd.exe | `del`, `erase`, `rd`, `rmdir`, also behind `if exist …` and `for … do` |
| Wrappers and nesting | `sudo`, `doas`, `env`, `timeout`, `nice`, `nohup`, `npx`, `pnpm dlx` …; `bash -c`, `sh -c '…' _ arg`, `eval`, heredocs, here-strings, `echo … \| bash`, `$(…)`, backticks; `powershell -Command` / `-EncodedCommand`, `pwsh`, `cmd /c`, `wsl …` |
| Inline code | `python -c`, `node -e`, `perl -e`, `ruby -e`, `php -r`, `deno eval` with delete calls (`shutil.rmtree`, `os.remove`, `fs.rmSync`, `unlink` …) |

Paths are resolved the way the shell would: `~`, `$HOME`, `$env:TEMP`,
`%APPDATA%` and other environment variables, assignments earlier in the
command (also after `do`, `then`, `{`), `for` loops, `$(pwd)`,
`$(dirname "$0")`, `$(cd dir && pwd)`, `Join-Path`, and the Bash parameter
operators on known values: `${v#pat}`, `${v##pat}`, `${v%pat}`, `${v%%pat}`,
`${v/pat/rep}`, `${v//pat/rep}`, `${v/#pat/rep}`, `${v/%pat/rep}`,
`${v:off:len}`, `${#v}`, `${v^^}`, `${v,,}`, `${v:+alt}`, `${v:?msg}`.
Patterns are read as globs; quoted parts match literally. What cannot be
reproduced exactly (extglob, `&` in a replacement, `${!ref}`, arrays,
`$((…))`) stays unknown. The default in `${v:-word}` is expanded like any
word. A word that is only an unquoted variable (`rm $F`) is split at
whitespace as Bash does, and each part counts. A variable with several values
(from a `for` list) has the same value everywhere within one word. `set -- …`
sets `$1`, `$2` … when its words are unambiguous; after `shift`, `getopts` or
an ambiguous `set --` they are unknown. The command of `trap '…' EXIT` is
checked like any other. `$(mktemp)` and `$(mktemp -d)` count as a path in
`$TMPDIR` (or `/tmp` when it is not set; the name stays `tmp.XXXXXXXXXX`),
`$(mktemp dir/nameXXXXXX)` as that template; with `-p`, `-t`, `--tmpdir` or a
`TMPDIR` set in the command it stays unknown. A script started with arguments
(`bash x.sh a "$d"`, `./x.sh a`) is checked with them as `$1`, `$2` …, unless
their count is not certain (unquoted values with whitespace, `$@`, wildcards).
An assignment in front of a command (`X=$(…) cmd`) is skipped even when its
value is unknown.

`$$` and `$(date +FORMAT)` are not known before the command runs, but they are
always one piece of a file name: they count as `⟨PID⟩` and `⟨Zeit⟩`, so
`rm -f "$dir/$(date +%s%N)-$$"` is a file in `$dir`. This holds for formats
made of numeric placeholders (`%Y %m %d %H %M %S %s %N %j %F %T` …) and plain
characters, with `-u` at most; formats with words, spaces or `/` (`%a`, `%c`,
`%D`), `-d`, `-r` and a text operator on such a value (`${t:0:4}`, also on a
`mktemp` name) stay unknown. `bash -n x.sh` only checks the syntax and runs
nothing (not with `-i` or `+n`). A command that is itself in a variable is
taken apart as Bash does (`C="rm -rf /x"; $C`), once per value in a `for` loop
(`for c in a b; do $S/tool_$c …`); the same goes for the arguments of
`cmd.exe` and `powershell.exe` (`for t in a b; do cmd.exe /c "where $t"`).

Every other command runs as normal.

## Windows: `\` and the drive root

On Windows, a path that starts with `\` is relative to the **root of the
current drive**, not to the current folder. A stray `\*` after a delete command
therefore points at `C:\`. delete-guard treats all of these as the drive root,
and so as outside:

| Written | What Windows does with it | delete-guard sees |
| --- | --- | --- |
| `Remove-Item \* -Recurse`, `del /s /q \*`, `rd /s /q \` | Root of the current drive | `C:\` → dialog |
| `Remove-Item build \*`, `del /q build \*` (stray space) | `build` **and** the drive root | `C:\` → dialog |
| `Remove-Item / -Recurse` (PowerShell) | Root of the current drive | `C:\` → dialog |
| `C:` | Current folder on drive C: | `C:\` → dialog (never "the project") |
| `C:*` | Contents of the current folder on C: | `C:\` → dialog |
| `cd \; Remove-Item *`, `cd /d C:\ & del /s /q *` | Moves to the root first | `C:\` → dialog |
| `..\..\..\..\*` | `..` stops at the root | `C:\` → dialog |
| `$env:SystemDrive\*`, `%SystemDrive%\*` | `C:\*` | `C:\` → dialog |
| `\\?\C:\*`, `\\.\C:\` | Long-path and device prefixes | outside → dialog |
| `Microsoft.PowerShell.Core\FileSystem::C:\*` | Provider-qualified path | `C:\` → dialog |
| `HKLM:\…`, `HKCU:\…`, `Env:\…`, `Cert:\…` | Registry and other providers | outside → dialog |
| `\\server\share\x` | Network share | outside → dialog |
| `D:\*` | Root of another drive | `D:\` → dialog |
| `rm -rf /*`, `rm -rf /c/*` (Git Bash) | Root of the Git install, or of drive C: | `C:\` → dialog |
| `C:\x`, `/c/x` (Git Bash), `/mnt/c/x` (WSL), `c:\X` | The same place | compared as the same path, case-insensitively |

The same holds inside nested calls: `powershell -Command "Remove-Item \*"`,
`pwsh -EncodedCommand …`, `cmd /c "rd /s /q \"`, `iex "Remove-Item \*"`.

## Notes / limitations

**What it reads**

- It reads the command text, not what the command does when it runs.
  Programs that delete on their own are not seen: a Python or Node script
  file, a compiled binary, `make clean`, `npm run clean`, a Git hook.
- Shell scripts that the command starts (`bash x.sh`, `./x.sh`, `source x.sh`,
  `.\x.ps1`, `x.cmd`) are read one level deep, and only if they lie in the
  project or a temp folder. Scripts those scripts call, and scripts elsewhere
  (installed tools such as `~/.nvm/nvm.sh`), are not read. Exception: what a
  `source`d file itself sources or starts is read too (up to four rounds).
- Shell functions are not followed: a function body is checked where it is
  defined, with `$1`, `$2` … unknown, so `f() { rm "$1"; }` asks (or goes to the
  AI check, which sees the script and the call) even if the call passes a
  harmless path.
- In Python code, delete calls of other languages (`rmSync`, `fs.rm`,
  `File.delete` …) count as text, unless the code starts programs or runs text
  (`subprocess`, `os.system`, `exec`, `eval` …).
- Inline code (`python -c`, `node -e` …) is checked by a heuristic: it looks
  for delete calls and takes every string in the code as a possible path.
  Paths built at run time count as unknown (dialog); deliberately obfuscated
  code can slip through. Code that contains a `for` variable
  (`for s in a b; do python3 -c "…$s…"; done`) is checked once per value.
- Aliases and shell functions from your shell profile are not known. A
  function defined in the same command is checked where its body appears.
- Unrecognised wrappers hide the command behind them, for example
  `chroot /mnt rm …`, `strace rm …`, `flock file rm …`.
- Commands that run elsewhere are not followed: `ssh host rm …`,
  `docker exec … rm …`, `kubectl exec …`. A container with a host folder
  mounted (`docker run -v /:/host … rm -rf /host`) can delete on this machine
  without a dialog.
- PowerShell is a subset: script blocks, functions and `foreach` loops are
  read as plain statements, so a variable they set is unknown (dialog).
  Splatting (`Remove-Item @params`) is unknown (dialog). `Start-Process` with
  an argument list is not followed.
- More than 64 variants of one word (long `for` lists, nested `{a,b}`) count as
  unknown (dialog) instead of being checked one by one. Nesting deeper than six
  levels (`bash -c` in `eval` in …) counts as unknown too.

**What counts as deleting**

- Only deleting. Other ways to lose data are not held: moving (`mv`),
  overwriting (`> file`, `cp` over a file, `sed -i`, `truncate`),
  `git reset --hard`, `git checkout -- .`, `git stash drop`, `chmod`,
  dropping a database.
- Only the Bash, PowerShell and Monitor tools and MCP tools whose name says
  they delete. Claude's file tools (Write, Edit) cannot delete, but can
  overwrite a file outside the project; Claude Code's own permission settings
  govern those.

**The boundary**

- The boundary is the folder the session was started in (where `/cd` or a
  worktree switch moves it), or the `boundary` option; never the shell's
  current folder. A session started in your home folder, or the boundary `~`,
  treats everything in your home folder as inside.
- Symlinks are resolved when the call is checked. If something changes the
  link between the check and the run, the run follows the new link. Hard links
  are not detected.
- `/tmp`, the Claude scratchpad and every other folder outside the project
  are outside: cleaning them up asks too.

**The dialog**

- A folder freed with *Immer erlauben* or in `allowedFolders` stays free in
  every session until you remove it. Freeing a high folder (`~`, `/tmp`)
  frees everything below it.
- The dialog text is in German. It lists up to eight findings (with a count
  of the rest) and shows the command cut to 400 characters.
- Allowing runs the whole command as written, not just the deleting part. It
  holds a call; it does not sandbox it.
- Some harmless commands ask too: a `cd` that might fail
  (`cd dir; rm ../x`), a variable whose value it cannot know (`rm -rf "$OUT"`
  with `OUT` set outside the command), `rm -rf "$(mktemp -d)"`. With
  `unresolved: ki`, many of these pass after the AI check.
- The AI check costs one model request per new command with open targets
  (cached for the session) and holds the call until the answer arrives, at
  most 45 seconds.
- If the check itself fails, the call is denied. A rare parsing problem can
  therefore block a legitimate command.

**Other**

- Windows support (PowerShell, cmd, Git Bash, drive roots) is covered by tests
  of the analysis, which only read command text. It has not yet been run in a
  live Windows session.
- The update check sends one request a day to `raw.githubusercontent.com`.
- This is a safety net, not a permission system. Use permission deny rules for
  a hard block, and backups for what matters.

## To do

- **Boundary per project and per session.** Today the `boundary` option is
  one global value. Planned: a boundary per project (for example from the
  project's `.claude/settings.json`) and one for the current session only
  (for example a slash command), each overriding the global value.

## How it works

- A `tool.check` hook, the permission decision itself: it runs for every tool
  call, subagents included, and its verdict holds in every permission mode.
- `$.ui.ask` holds the call until the user answers; the hook then returns
  `allow` or `deny` with a reason Claude can act on.
- `$.fs.stat(path, { resolve: true })` resolves symlinks; a path is outside if
  either the written or the resolved form is.
- *Immer erlauben* saves the folder through the plugin's `/config` row where
  the engine offers one, and otherwise runs
  `claude plugin configure delete-guard@claude-code-mods --values-stdin`, which
  writes the same entry in `settings.json` (on Windows also tried as
  `cmd /c claude …`). For a plugin installed from a marketplace the engine
  currently offers no such row, so the CLI is the path that is used. If both
  fail, the call still runs once and a line in the transcript says why nothing
  was saved.
- A `session.start` hook schedules the daily update check with `$.clock.after`,
  so it never delays the start of a session; `$.store` remembers the last check.
- The parsers for Bash, PowerShell and cmd (`hooks/bash.ts`, `hooks/ps.ts`) are
  pure functions without `$`. Each target they cannot work out is reported
  with its cause and the known start of the path.
- The AI check uses `$.model.complete`; the dialog's preview uses `$.fs.list`
  and `$.fs.stat`; the learning log, the decision log and the remembered
  commands live in `$.store`; `/delete-guard-lernen`, `/delete-guard-protokoll`
  and `/delete-guard-befehle` are commands registered at `session.start`;
  `/delete-guard-lernen` hands its task over with `$.prompt.submit` just after
  the command returns.
- About 280 cases in `tests/`. Nothing in the tests is executed; they only
  analyse command text, and the model is a fixed answer.

## Development

```bash
claude plugin validate .
claude plugin test .
```
