import { describe, expect, test } from 'claude-code/testing'
import { type Ctx, type Lang, lang, newOut, within } from '../hooks/common'
import '../hooks/bash'
import '../hooks/ps'

// Aus dem Lern- und Entscheidungsprotokoll (0.10.0): `$(date +…)` und `$$`
// als Namensstück, `bash -n`, der Befehl selbst in einer Variablen, cmd und
// PowerShell je Fassung einer for-Schleife. Je ein Fall, der frei bleibt,
// einer, der fragt, und einer, bei dem der neue Weg nach außen führt.

const LINUX: Ctx = { root: '/home/u/proj', win: false, home: '/home/u', env: n => ({ TMPDIR: '/tmp' } as Record<string, string>)[n] }

function check(src: string, ctx: Ctx = LINUX, which: Lang = 'bash') {
  const out = newOut()
  lang[which](src, { cwd: ctx.root, vars: new Map(), stack: [] }, { ctx, out, depth: 0 })
  const outside = out.targets.filter(t => !within(t.path, ctx.root, ctx.win, t.mode === 'children')).map(t => t.path)
  return { outside, unknowns: out.unknowns, targets: out.targets.map(t => t.path), scripts: out.scripts }
}
const free = (src: string) => test(`frei: ${src}`, () => { const r = check(src); expect({ outside: r.outside, unknowns: r.unknowns, scripts: r.scripts }).toEqual({ outside: [], unknowns: [], scripts: [] }) })
const inside = (src: string, paths: string[]) => test(`innerhalb: ${src}`, () => { const r = check(src); expect({ targets: r.targets, outside: r.outside, unknowns: r.unknowns }).toEqual({ targets: paths, outside: [], unknowns: [] }) })
const outside = (src: string, paths: string[]) => test(`außerhalb: ${src}`, () => { const r = check(src); expect({ outside: r.outside, unknowns: r.unknowns }).toEqual({ outside: paths, unknowns: [] }) })
const asks = (src: string) => test(`fragt: ${src}`, () => { const r = check(src); expect(r.outside.length + r.unknowns.length).toBeGreaterThan(0) })
const unknown = (src: string) => test(`unbekannt: ${src}`, () => { expect(check(src).unknowns.length).toBeGreaterThan(0) })

describe('$(date +…) und $$: der Name steht nicht fest, der Ordner schon', () => {
  inside('d=/home/u/proj/q; t="$d/$(date +%s%N)-$$"; rm -f "$t"', ['/home/u/proj/q/⟨Zeit⟩-⟨PID⟩'])
  inside('TS=$(date +%Y%m%d_%H%M%S); OUT="backups/all_${TS}.sql"; rm -f "$OUT"', ['/home/u/proj/backups/all_⟨Zeit⟩_⟨Zeit⟩.sql'])
  inside('TS="$(date -u +%Y%m%dT%H%M%SZ)"; rm -rf "out/export-${TS}"', ['/home/u/proj/out/export-⟨Zeit⟩T⟨Zeit⟩Z'])
  inside('rm -f "lock.$$"', ['/home/u/proj/lock.⟨PID⟩'])
  inside('rm -rf "$(date +%F)"', ['/home/u/proj/⟨Zeit⟩'])
  // Der Ordner davor entscheidet wie bei jedem anderen Pfad.
  outside('rm -rf "/var/backups/db_$(date +%F).sql"', ['/var/backups/db_⟨Zeit⟩.sql'])
  outside('rm -f "/var/run/app.$$"', ['/var/run/app.⟨PID⟩'])
  outside('rm -rf "/home/u/proj/$(date +%s)/../.."', ['/home/u'])
  // Leere Ausgabe, `/`, Leerraum oder Wörter im Ergebnis: bleibt unbekannt.
  unknown('rm -rf "out/$(date +%D)"')
  unknown('rm -rf "out/$(date)"')
  unknown('rm -rf "out/$(date +)"')
  unknown('rm -rf "out/$(date +.)"')
  unknown('rm -rf "out/$(date +%c)"')
  unknown('rm -rf "out/$(date "+%F %T")"')
  unknown('rm -rf "out/$(date +%A)"')
  unknown('rm -rf "out/$(date +%%)"')
  unknown('rm -rf "out/$(date -d "$X" +%s)"')
  unknown('rm -rf "out/$(date -r f +%s)"')
  unknown('rm -rf "out/$(date +%s +%s)"')
  unknown('rm -rf "out/$(date +%s | head -1)"')
  // Textoperatoren träfen den echten Wert anders als den Platzhalter.
  unknown('T=$(date +%s); rm -rf "/home/u/proj/${T:0:0}"')
  unknown('T=$(date +%s); rm -rf "out/${T//1/..}"')
  unknown('rm -rf "out/${$%?}"')
  unknown('f=$(mktemp); rm -rf "${f//X/..}/y"')
  // Als mktemp-Vorlage zählt der Platzhalter nicht: mktemp scheitert ohne XXX.
  unknown('f=$(mktemp "/tmp/a$(date +%s)"); rm -rf "$f/sub"')
})

describe('bash -n prüft nur die Syntax', () => {
  free('bash -n scripts/tenant-import.sh && echo syntax-ok')
  free('for f in bin/a.sh bin/b.sh; do bash -n "$f" || echo "KAPUTT $f"; done')
  free('sh -n x.sh')
  free('bash -n -c "rm -rf /etc/x"')
  free('bash -nc "rm -rf /etc/x"')
  // Ohne -n läuft es; -i übergeht -n, +n nimmt es zurück.
  outside('bash -c "rm -rf /etc/x"', ['/etc/x'])
  outside('bash -n -i -c "rm -rf /etc/x"', ['/etc/x'])
  outside('bash -in -c "rm -rf /etc/x"', ['/etc/x'])
  outside('bash -n +n -c "rm -rf /etc/x"', ['/etc/x'])
  outside('bash -c "rm -rf /etc/x" -n', ['/etc/x'])
  test('bash x.sh -n: -n ist ein Argument des Skripts, das Skript zählt', () => {
    expect(check('bash x.sh -n').scripts.map(s => s.path)).toEqual(['/home/u/proj/x.sh'])
  })
  test('bash -n -i x.sh: das Skript zählt', () => {
    expect(check('bash -n -i x.sh').scripts.map(s => s.path)).toEqual(['/home/u/proj/x.sh'])
  })
})

describe('der Befehl selbst steht in einer Variablen', () => {
  free('S=/tmp/s; for b in vorher3 nachher6; do $S/rudel_lauf_$b secs=7200 | grep KURZ; done')
  free('C="rm -rf build"; $C')
  free('for c in "rm -rf build" "ls dist"; do $c; done')
  outside('C="rm -rf /etc/x"; $C', ['/etc/x'])
  outside('C="rm -rf"; $C /etc/x', ['/etc/x'])
  outside('C="sudo rm -rf /etc/x"; $C', ['/etc/x'])
  outside('C="rm -rf /etc/*"; $C', ['/etc'])
  outside('E=""; $E rm -rf /etc/x', ['/etc/x'])
  outside('for c in ls rm; do $c -rf /etc/x; done', ['/etc/x'])
  outside('for c in "rm -rf /etc/a" "ls /etc/b"; do $c; done', ['/etc/a'])
  outside('B=/bin; for c in ls rm; do $B/$c -rf /etc/x; done', ['/etc/x'])
  // Unbekannter Wert: wie bisher.
  asks('$(cat thermo) -rf /etc/x')
  asks('C="rm -rf"; $C "$UNBEKANNT"')
})

describe('cmd und PowerShell: jede Fassung für sich', () => {
  free('for t in python py node cargo; do cmd.exe /c "where $t"; done')
  free('for f in a.wav b.wav; do cmd.exe /c "uv.exe run mitschrift.py --wav $f"; done')
  outside('for p in /etc/a /etc/b; do powershell.exe -NoProfile -Command "Remove-Item $p"; done', ['/etc/a', '/etc/b'])
  outside('for p in /mnt/c/a /mnt/c/b; do cmd.exe /c "del $p"; done', ['/mnt/c/a', '/mnt/c/b'])
  outside('X="/c del /mnt/c/x"; cmd.exe $X', ['/mnt/c/x'])
  outside('X="-NoProfile -Command Remove-Item /etc/x"; powershell.exe $X', ['/etc/x'])
  // Unbekannter Inhalt bleibt eine Rückfrage.
  asks('cmd.exe /c "del $UNBEKANNT"')
  asks('cmd.exe /c "uv.exe run $(wslpath -w /tmp/x.py)"')
})
