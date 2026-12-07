import { expect, test } from 'claude-code/testing'
import { fileUrlOf, windowsUrlOf, withFileLinks } from '../hooks/links'

test('a Windows drive path becomes a link, with backslashes or slashes', () => {
  expect(windowsUrlOf('c:\\Users\\you\\Übersicht.pdf')).toBe('file:///C:/Users/you/%C3%9Cbersicht.pdf')
  expect(withFileLinks('- C:\\Users\\you\\Docs\\a_b-c.pdf', 'Ubuntu')).toBe(
    '- [C:\\Users\\you\\Docs\\a_b-c.pdf](file:///C:/Users/you/Docs/a_b-c.pdf)',
  )
  expect(withFileLinks('siehe D:/Videos/x.mp4.', 'Ubuntu')).toBe('siehe [D:/Videos/x.mp4](file:///D:/Videos/x.mp4).')
  expect(withFileLinks('Ordner C:\\Users\\you\\', 'Ubuntu')).toBe('Ordner [C:\\Users\\you\\](file:///C:/Users/you/)')
  expect(withFileLinks('`C:\\Users\\you\\x.png`', 'Ubuntu')).toBe('[C:\\Users\\you\\x.png](file:///C:/Users/you/x.png)')
  expect(withFileLinks('[Bericht](C:\\Users\\you\\x.pdf)', 'Ubuntu')).toBe('[Bericht](file:///C:/Users/you/x.pdf)')
})

test('a Windows drive path stops at a blank and stays untouched in code and addresses', () => {
  expect(withFileLinks('C:\\Users\\you\\a b.pdf', 'Ubuntu')).toBe('[C:\\Users\\you\\a](file:///C:/Users/you/a) b.pdf')
  expect(withFileLinks('`dir C:\\Users`', 'Ubuntu')).toBe('`dir C:\\Users`')
  expect(withFileLinks('```\nC:\\Users\\x\n```', 'Ubuntu')).toBe('```\nC:\\Users\\x\n```')
  const linked = '[x](file:///C:/Users/you/x.png)'
  expect(withFileLinks(linked, 'Ubuntu')).toBe(linked)
  expect(withFileLinks('file:///C:/Users/you/x.png', 'Ubuntu')).toBe('file:///C:/Users/you/x.png')
  expect(withFileLinks('https://example.com/a', 'Ubuntu')).toBe('https://example.com/a')
  expect(withFileLinks('Verhältnis abc:/x und 10:/2', 'Ubuntu')).toBe('Verhältnis abc:/x und 10:/2')
  expect(withFileLinks('/mnt/c/Users/you/x.png', 'Ubuntu')).toBe('[/mnt/c/Users/you/x.png](file:///C:/Users/you/x.png)')
})

test('a path in the scratchpad becomes a link into WSL', () => {
  expect(withFileLinks('Bild: /tmp/a/b c.png', 'Ubuntu')).toBe('Bild: [/tmp/a/b](file://///wsl.localhost/Ubuntu/tmp/a/b) c.png')
  expect(withFileLinks('siehe /home/u/x.png.', 'Ubuntu')).toBe('siehe [/home/u/x.png](file://///wsl.localhost/Ubuntu/home/u/x.png).')
})

test('a code span holding only a path loses its backticks, code blocks stay', () => {
  expect(withFileLinks('`/tmp/x.png`', 'Ubuntu')).toBe('[/tmp/x.png](file://///wsl.localhost/Ubuntu/tmp/x.png)')
  expect(withFileLinks('```\n/tmp/x.png\n```', 'Ubuntu')).toBe('```\n/tmp/x.png\n```')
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
    '[\\\\wsl.localhost\\Ubuntu\\tmp\\x.png](file://///wsl.localhost/Ubuntu/tmp/x.png)',
  )
})

test('a path below the home folder becomes a link once the home folder is known', () => {
  expect(withFileLinks('unter ~/tools/models/x/.', 'Ubuntu', '/home/u')).toBe(
    'unter [~/tools/models/x/](file://///wsl.localhost/Ubuntu/home/u/tools/models/x/).',
  )
  expect(withFileLinks('`~/a/b.png`', 'Ubuntu', '/home/u/')).toBe('[~/a/b.png](file://///wsl.localhost/Ubuntu/home/u/a/b.png)')
  expect(withFileLinks('[Bild](~/a/b.png)', 'Ubuntu', '/home/u')).toBe('[Bild](file://///wsl.localhost/Ubuntu/home/u/a/b.png)')
  expect(withFileLinks('`ls ~/a`', 'Ubuntu', '/home/u')).toBe('`ls ~/a`')
  expect(withFileLinks('a~/b und x/~/y', 'Ubuntu', '/home/u')).toBe('a~/b und x/~/y')
  expect(withFileLinks('unter ~/tools', 'Ubuntu')).toBe('unter ~/tools')
})
