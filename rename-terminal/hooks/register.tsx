import type { EngineInterface, Register } from 'claude-code'

const COMMAND = 'recolor-terminal'
const PICKER = 'recolor-terminal'
const SCRIPT_IN_PLUGIN = 'skills/rename-terminal/scripts/rename_terminal.py'
const SCRIPT_TIMEOUT_MS = 30_000
const SWATCH = '      '
const CELL_COLUMNS = 24
const PICKER_ROWS = 11

type TabColor = { hotkey: string; name: string; hex: string }

// The 16 presets of the Windows Terminal tab color menu, in its 4 x 4 order.
const COLOR_ROWS: readonly (readonly TabColor[])[] = [
  [
    { hotkey: 'a', name: 'rot', hex: '#dc143c' },
    { hotkey: 'b', name: 'stahlblau', hex: '#4682b4' },
    { hotkey: 'c', name: 'seegrün', hex: '#3cb371' },
    { hotkey: 'd', name: 'orange', hex: '#ff8c00' },
  ],
  [
    { hotkey: 'e', name: 'pink', hex: '#c71585' },
    { hotkey: 'f', name: 'blau', hex: '#1e90ff' },
    { hotkey: 'g', name: 'grün', hex: '#32cd32' },
    { hotkey: 'h', name: 'gelb', hex: '#ffff00' },
  ],
  [
    { hotkey: 'i', name: 'lila', hex: '#8a2be2' },
    { hotkey: 'j', name: 'schieferblau', hex: '#6a5acd' },
    { hotkey: 'k', name: 'limette', hex: '#00ff00' },
    { hotkey: 'l', name: 'sand', hex: '#d2b48c' },
  ],
  [
    { hotkey: 'm', name: 'magenta', hex: '#ff00ff' },
    { hotkey: 'n', name: 'türkis', hex: '#00ffff' },
    { hotkey: 'o', name: 'hellblau', hex: '#87ceeb' },
    { hotkey: 'p', name: 'grau', hex: '#a9a9a9' },
  ],
]

const SESSION_RENAME_COMMAND = 'rename'
const RESTORE = 'Wiederherstellen'
const KEEP = 'So lassen'

type TabLook = { ownColor: string | null; freeColors: readonly string[] }
type EarlierDesign = { title: string | null; color: string | null; color_name: string | null }

let look: TabLook = { ownColor: null, freeColors: [] }

async function runScript($: EngineInterface, args: readonly string[]) {
  const env = await $.process.hookEnv()
  const script = `${env.CLAUDE_PLUGIN_ROOT}/${SCRIPT_IN_PLUGIN}`

  return $.process.run(['python3', script, ...args], {
    env,
    timeoutMs: SCRIPT_TIMEOUT_MS,
  })
}

async function setColor($: EngineInterface, color: string, isForced: boolean) {
  const args = isForced ? ['-c', color, '--force'] : ['-c', color]
  const { exitCode, stdout, stderr } = await runScript($, args)

  return exitCode === 0 ? `Tabfarbe: ${color}` : (stderr || stdout).trim()
}

async function recolor($: EngineInterface, wanted: string) {
  if (wanted !== '') {
    return { text: await setColor($, wanted, false), isTextDisplayOnly: true as const }
  }

  const info = await runScript($, ['--info'])

  if (info.exitCode !== 0) {
    return { text: (info.stderr || info.stdout).trim(), isTextDisplayOnly: true as const }
  }

  const state = JSON.parse(info.stdout)
  look = { ownColor: state.own_window.color, freeColors: state.free_colors }
  await $.ui.open({
    id: PICKER,
    title: 'Tabfarbe',
    focus: true,
    closeOnEscape: true,
    rows: PICKER_ROWS,
  })

  return {}
}

async function offerEarlierDesign($: EngineInterface, sessionName: string) {
  const found = await runScript($, ['--renamed', sessionName])

  if (found.exitCode !== 0 || found.stdout.trim() === '') {
    return
  }

  const design: EarlierDesign = JSON.parse(found.stdout)
  const parts = [
    design.title ? `Titel „${design.title}“` : '',
    design.color_name ? `Farbe ${design.color_name}` : '',
  ].filter(part => part !== '')
  const answer = await $.ui.ask(
    `Eine frühere Sitzung „${sessionName}“ hatte ein Tab-Design (${parts.join(', ')}). Wiederherstellen?`,
    [RESTORE, KEEP],
  )

  if (answer !== RESTORE) {
    return
  }

  const args = [
    ...(design.title ? ['-t', design.title] : []),
    ...(design.color ? ['-c', design.color, '--force'] : []),
  ]
  const { exitCode, stdout, stderr } = await runScript($, args)
  $.ui.toast(exitCode === 0 ? 'Tab-Design wiederhergestellt' : (stderr || stdout).trim())
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: COMMAND,
      description:
        'Tabfarbe dieses Terminals ändern: mit Farbe direkt, ohne Farbe Auswahl aus 16 Farben',
    })

    return next(e)
  })

  on('command.run', { command: COMMAND }, ($, e) =>
    recolor($, e.args.trim()).catch(error => ({
      text: `recolor-terminal: ${String(error)}`,
      isTextDisplayOnly: true as const,
    })),
  )

  on('command.run', { command: SESSION_RENAME_COMMAND }, async ($, e, next) => {
    const renamed = await next(e)
    const name = e.args.trim()

    if (name !== '') {
      void offerEarlierDesign($, name).catch(error =>
        $.ui.log(`rename-terminal: ${String(error)}`, { to: 'debug' }),
      )
    }

    return renamed
  })

  on('ui.render', { component: 'Pane', requestId: PICKER }, ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)

    const pick = async (color: TabColor) => {
      await $.ui.close({ id: PICKER })
      $.ui.toast(await setColor($, color.name, true))
    }

    const note = (color: TabColor) => {
      if (color.name === look.ownColor) {
        return ' (jetzt)'
      }

      return look.freeColors.includes(color.name) ? '' : ' (vergeben)'
    }

    return (
      <Box flexDirection="column" paddingX={1}>
        <Text dimColor>Buchstabe drücken oder klicken, Esc bricht ab.</Text>
        {COLOR_ROWS.map(row => (
          <Box flexDirection="row" marginTop={1}>
            {row.map(color => (
              <Box width={CELL_COLUMNS}>
                <Text backgroundColor={color.hex}>{SWATCH}</Text>
                <Text> </Text>
                <Button
                  key={color.name}
                  hotkey={color.hotkey}
                  plain
                  onPress={() => pick(color)}
                >
                  {color.name}
                  <Text dimColor>{note(color)}</Text>
                </Button>
              </Box>
            ))}
          </Box>
        ))}
      </Box>
    )
  })
}
