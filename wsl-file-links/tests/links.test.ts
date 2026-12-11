import { expect, test } from 'claude-code/testing'
import { fileUrlOf, windowsFileUrlOf, windowsUrlOf, withFileLinks, withWindowsLinks } from '../hooks/links'

test('a Windows drive path becomes a link, with backslashes or slashes', () => {
  expect(windowsUrlOf('c:\\Users\\you\\Übersicht.pdf')).toBe('file:///C:/Users/you/%C3%9Cbersicht.pdf')
  expect(withFileLinks('- C:\\Users\\you\\Docs\\a_b-c.pdf', 'Ubuntu')).toBe(
    '- [`C:\\Users\\you\\Docs\\a_b-c.pdf`](file:///C:/Users/you/Docs/a_b-c.pdf)',
  )
  expect(withFileLinks('siehe D:/Videos/x.mp4.', 'Ubuntu')).toBe('siehe [`D:/Videos/x.mp4`](file:///D:/Videos/x.mp4).')
  expect(withFileLinks('Ordner C:\\Users\\you\\', 'Ubuntu')).toBe('Ordner [`C:\\Users\\you\\`](file:///C:/Users/you/)')
  expect(withFileLinks('`C:\\Users\\you\\x.png`', 'Ubuntu')).toBe('[`C:\\Users\\you\\x.png`](file:///C:/Users/you/x.png)')
  expect(withFileLinks('[Bericht](C:\\Users\\you\\x.pdf)', 'Ubuntu')).toBe('[Bericht](file:///C:/Users/you/x.pdf)')
})

test('a Windows drive path stops at a blank and stays untouched in code and addresses', () => {
  expect(withFileLinks('C:\\Users\\you\\a b.pdf', 'Ubuntu')).toBe('[`C:\\Users\\you\\a`](file:///C:/Users/you/a) b.pdf')
  expect(withFileLinks('`dir C:\\Users`', 'Ubuntu')).toBe('`dir C:\\Users`')
  expect(withFileLinks('```\ndir C:\\Users\\x\n```', 'Ubuntu')).toBe('```\ndir C:\\Users\\x\n```')
  const linked = '[x](file:///C:/Users/you/x.png)'
  expect(withFileLinks(linked, 'Ubuntu')).toBe(linked)
  expect(withFileLinks('file:///C:/Users/you/x.png', 'Ubuntu')).toBe('file:///C:/Users/you/x.png')
  expect(withFileLinks('https://example.com/a', 'Ubuntu')).toBe('https://example.com/a')
  expect(withFileLinks('Verhältnis abc:/x und 10:/2', 'Ubuntu')).toBe('Verhältnis abc:/x und 10:/2')
  expect(withFileLinks('/mnt/c/Users/you/x.png', 'Ubuntu')).toBe('[`/mnt/c/Users/you/x.png`](file:///C:/Users/you/x.png)')
})

test('a path in the scratchpad becomes a link into WSL', () => {
  expect(withFileLinks('Bild: /tmp/a/b c.png', 'Ubuntu')).toBe('Bild: [`/tmp/a/b`](file://///wsl.localhost/Ubuntu/tmp/a/b) c.png')
  expect(withFileLinks('siehe /home/u/x.png.', 'Ubuntu')).toBe('siehe [`/home/u/x.png`](file://///wsl.localhost/Ubuntu/home/u/x.png).')
})

test('a code span holding only a path loses its backticks, code blocks stay', () => {
  expect(withFileLinks('`/tmp/x.png`', 'Ubuntu')).toBe('[`/tmp/x.png`](file://///wsl.localhost/Ubuntu/tmp/x.png)')
  expect(withFileLinks('```\nls /tmp/x.png\n```', 'Ubuntu')).toBe('```\nls /tmp/x.png\n```')
  expect(withFileLinks('`ls /tmp/x`', 'Ubuntu')).toBe('`ls /tmp/x`')
})

test('existing links and relative paths stay untouched', () => {
  const linked = '[x](file://///wsl.localhost/Ubuntu/tmp/x.png)'
  expect(withFileLinks(linked, 'Ubuntu')).toBe(linked)
  expect(withFileLinks('client/src/main.ts', 'Ubuntu')).toBe('client/src/main.ts')
})

test('a Markdown link to a Linux path keeps its text and gets a file:// target', () => {
  expect(withFileLinks('[Zwei Wachen](/tmp/a/zwei.png) und [Mauer](/mnt/c/x.png)', 'Ubuntu')).toBe(
    '[Zwei Wachen](file://///wsl.localhost/Ubuntu/tmp/a/zwei.png) und [Mauer](file:///C:/x.png)',
  )
  expect(withFileLinks('[Doku](https://example.com/tmp/x)', 'Ubuntu')).toBe('[Doku](https://example.com/tmp/x)')
  expect(withFileLinks('`[x](/tmp/x.png)`', 'Ubuntu')).toBe('`[x](/tmp/x.png)`')
})

test('Windows drives and UNC paths', () => {
  expect(fileUrlOf('/mnt/c/Users/you/Videos', 'Ubuntu')).toBe('file:///C:/Users/you/Videos')
  expect(withFileLinks('\\\\wsl.localhost\\Ubuntu\\tmp\\x.png', 'Ubuntu')).toBe(
    '[`\\\\wsl.localhost\\Ubuntu\\tmp\\x.png`](file://///wsl.localhost/Ubuntu/tmp/x.png)',
  )
})

test('a path below the home folder becomes a link once the home folder is known', () => {
  expect(withFileLinks('unter ~/tools/models/x/.', 'Ubuntu', '/home/u')).toBe(
    'unter [`~/tools/models/x/`](file://///wsl.localhost/Ubuntu/home/u/tools/models/x/).',
  )
  expect(withFileLinks('`~/a/b.png`', 'Ubuntu', '/home/u/')).toBe('[`~/a/b.png`](file://///wsl.localhost/Ubuntu/home/u/a/b.png)')
  expect(withFileLinks('[Bild](~/a/b.png)', 'Ubuntu', '/home/u')).toBe('[Bild](file://///wsl.localhost/Ubuntu/home/u/a/b.png)')
  expect(withFileLinks('`ls ~/a`', 'Ubuntu', '/home/u')).toBe('`ls ~/a`')
  expect(withFileLinks('a~/b und x/~/y', 'Ubuntu', '/home/u')).toBe('a~/b und x/~/y')
  expect(withFileLinks('unter ~/tools', 'Ubuntu')).toBe('unter ~/tools')
})

test('a code block holding only paths loses its fence, each path a link on its own line', () => {
  expect(withFileLinks('Datei:\n\n```\n/tmp/x.png\n```\n\nEnde', 'Ubuntu')).toBe(
    'Datei:\n\n- [`/tmp/x.png`](file://///wsl.localhost/Ubuntu/tmp/x.png)\n\nEnde',
  )
  expect(withFileLinks('```text\n  /home/u/a.md\n\nC:\\Users\\x\n~/b/c\n```', 'Ubuntu', '/home/u')).toBe(
    '- [`/home/u/a.md`](file://///wsl.localhost/Ubuntu/home/u/a.md)\n- [`C:\\Users\\x`](file:///C:/Users/x)\n- [`~/b/c`](file://///wsl.localhost/Ubuntu/home/u/b/c)',
  )
})

test('a code block with anything but paths, an open one and an empty one stay as written', () => {
  const mixed = '```bash\ncd /tmp/a\n/tmp/x.png\n```'
  expect(withFileLinks(mixed, 'Ubuntu')).toBe(mixed)
  expect(withFileLinks('```\n/tmp/a b.png\n```', 'Ubuntu')).toBe('```\n/tmp/a b.png\n```')
  expect(withFileLinks('```\n/tmp/x.png', 'Ubuntu')).toBe('```\n/tmp/x.png')
  expect(withFileLinks('```\n```', 'Ubuntu')).toBe('```\n```')
  expect(withFileLinks('```\n~/b/c\n```', 'Ubuntu')).toBe('```\n~/b/c\n```')
  expect(withFileLinks('~~~\n/tmp/x\n```\n~~~', 'Ubuntu')).toBe('~~~\n/tmp/x\n```\n~~~')
  expect(withFileLinks('```\nhttps://example.com/tmp/x\n```', 'Ubuntu')).toBe('```\nhttps://example.com/tmp/x\n```')
})

test('a file:// address of a Linux path points into WSL, in text and in a drawn tree', () => {
  expect(windowsFileUrlOf('file:///home/u/docs/kapitel-1.png', 'Ubuntu')).toBe('file://///wsl.localhost/Ubuntu/home/u/docs/kapitel-1.png')
  expect(windowsFileUrlOf('file:///home/u/a%20b.png', 'Ubuntu')).toBe('file://///wsl.localhost/Ubuntu/home/u/a%20b.png')
  expect(windowsFileUrlOf('file:///mnt/c/Users/you/x.png', 'Ubuntu')).toBe('file:///C:/Users/you/x.png')
  expect(windowsFileUrlOf('file://///wsl.localhost/Ubuntu/home/u/x.png', 'Ubuntu')).toBe(undefined)
  expect(windowsFileUrlOf('file:///C:/Users/you/x.png', 'Ubuntu')).toBe(undefined)
  expect(windowsFileUrlOf('https://example.com/home/x', 'Ubuntu')).toBe(undefined)

  expect(withFileLinks('[Bild](file:///home/u/x.png)', 'Ubuntu')).toBe('[Bild](file://///wsl.localhost/Ubuntu/home/u/x.png)')
  expect(withFileLinks('siehe file:///home/u/x.png.', 'Ubuntu')).toBe(
    'siehe [`file:///home/u/x.png`](file://///wsl.localhost/Ubuntu/home/u/x.png).',
  )

  const tree = { type: 'Box', children: ['a', { type: 'Link', props: { href: 'file:///home/u/x.png', label: 'x.png' } }] }
  expect(withWindowsLinks(tree, 'Ubuntu')).toEqual({
    type: 'Box',
    children: ['a', { type: 'Link', props: { href: 'file://///wsl.localhost/Ubuntu/home/u/x.png', label: 'x.png' } }],
  })
  const other = { type: 'Box', children: [{ type: 'Link', props: { href: 'https://example.com' } }] }
  expect(withWindowsLinks(other, 'Ubuntu')).toBe(other)
})
