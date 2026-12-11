/** Absolute Linux paths as Claude writes them: a known top folder, then no blank, quote or bracket. */
const LINUX_PATH = /(?<![\w:/.\]])(\/(?:home|tmp|mnt|usr|etc|opt|var|srv|root)\/[^\s`'"()<>[\]]+)/g
/** UNC paths into WSL as Windows shows them: \\wsl.localhost\Distro\... or \\wsl$\Distro\... */
const UNC_PATH = /(\\\\wsl(?:\.localhost|\$)\\[^\s`'"()<>[\]]+)/g
/** An inline code span holding nothing but such a path loses its backticks, so the link can be drawn. */
/** Windows drive paths: C:\Users\... or C:/Users/..., a single drive letter that is not the end of a word or address. */
const WINDOWS_PATH = /(?<![\w:/.\]\\])([A-Za-z]:[\\/][^\s`'"()<>[\]]+)/g
const CODE_SPAN_WITH_PATH = /`((?:~\/|\/(?:home|tmp|mnt|usr|etc|opt|var|srv|root)\/|\\\\wsl(?:\.localhost|\$)\\|[A-Za-z]:[\\/])[^`\s]+)`/g
/** A Markdown link whose target is an absolute Linux path: the text stays, the target becomes file://. */
const LINK_TO_LINUX_PATH = /^\[([^\]]*)\]\((\/(?:home|tmp|mnt|usr|etc|opt|var|srv|root)\/[^)\s]+)\)$/
/** A Markdown link whose target is a Windows drive path. */
const LINK_TO_WINDOWS_PATH = /^\[([^\]]*)\]\(([A-Za-z]:[\\/][^)\s]+)\)$/
/** Paths below the home folder as the shell writes them: ~/tools/models. Linked only when the home folder is known. */
const HOME_PATH = /(?<![\w:/.\]~])(~\/[^\s`'"()<>[\]]+)/g
/** A Markdown link whose target is such a path. */
const LINK_TO_HOME_PATH = /^\[([^\]]*)\]\((~\/[^)\s]+)\)$/
/** A Markdown link whose target is a file:// address: rewritten only when it names a Linux path. */
const LINK_TO_FILE_URL = /^\[([^\]]*)\]\((file:\/\/[^)\s]+)\)$/
/** A file:// address of a Linux path written out in the text: file:///home/you/x.png. */
const BARE_LINUX_FILE_URL = /(?<![\w`])(file:\/\/\/(?:home|tmp|mnt|usr|etc|opt|var|srv|root)\/[^\s`'"()<>[\]]+)/g
const TRAILING_PUNCTUATION = /[.,;:!?]+$/
const WINDOWS_DRIVE_MOUNT = /^\/mnt\/([a-z])(\/.*)?$/
const FENCE = /^\s*(```|~~~)/
/** A whole line that is one path: any of the forms above, with no blank in it. */
const PATH_ALONE = /^\s*((?:~\/|\/(?:home|tmp|mnt|usr|etc|opt|var|srv|root)\/|\\\\wsl(?:\.localhost|\$)\\|[A-Za-z]:[\\/])[^\s`'"()<>[\]]+)\s*$/

function encodedPath(path: string): string {
  return path
    .split('/')
    .map(segment => encodeURIComponent(segment))
    .join('/')
}

/** The file:// address Windows opens for a Linux path of the given distribution. */
export function fileUrlOf(linuxPath: string, distro: string): string {
  const drive = WINDOWS_DRIVE_MOUNT.exec(linuxPath)
  if (drive) {
    return `file:///${drive[1].toUpperCase()}:${encodedPath(drive[2] ?? '/')}`
  }
  return `file://///wsl.localhost/${encodeURIComponent(distro)}${encodedPath(linuxPath)}`
}

function uncToUrl(unc: string): string {
  return `file:${unc.replace(/\\/g, '/').replace(/^\/\//, '/////').split('/').map((s, i) => (i < 4 ? s : encodeURIComponent(s))).join('/')}`
}

/** The file:// address of a Windows drive path, C:\Users\you or C:/Users/you. */
export function windowsUrlOf(windowsPath: string): string {
  const rest = windowsPath.slice(2).replace(/\\/g, '/')
  return `file:///${windowsPath[0].toUpperCase()}:${encodedPath(rest)}`
}

function splitTrailing(text: string): [string, string] {
  const trailing = TRAILING_PUNCTUATION.exec(text)?.[0] ?? ''
  return [text.slice(0, text.length - trailing.length), trailing]
}

/** The Linux path a `~/…` path stands for. */
function belowHome(path: string, home: string): string {
  return `${home.replace(/\/+$/, '')}${path.slice(1)}`
}

function linkLine(line: string, distro: string, home: string | undefined): string {
  const withoutCode = line.replace(CODE_SPAN_WITH_PATH, '$1')
  const parts = withoutCode.split(/(\[[^\]]*\]\([^)]*\)|`[^`]*`)/)
  return parts
    .map((part, index) => {
      if (index % 2 === 1) {
        return part
          .replace(LINK_TO_LINUX_PATH, (_, text, path) => `[${text}](${fileUrlOf(path, distro)})`)
          .replace(LINK_TO_WINDOWS_PATH, (_, text, path) => `[${text}](${windowsUrlOf(path)})`)
          .replace(LINK_TO_FILE_URL, (whole, text, url) => {
            const target = windowsFileUrlOf(url, distro)
            return target === undefined ? whole : `[${text}](${target})`
          })
          .replace(LINK_TO_HOME_PATH, (whole, text, path) =>
            home === undefined ? whole : `[${text}](${fileUrlOf(belowHome(path, home), distro)})`,
          )
      }
      return part
        .replace(BARE_LINUX_FILE_URL, match => {
          const [url, trailing] = splitTrailing(match)
          const target = windowsFileUrlOf(url, distro)
          return target === undefined ? match : `[\`${url}\`](${target})${trailing}`
        })
        .replace(HOME_PATH, match => {
          if (home === undefined) {
            return match
          }
          const [path, trailing] = splitTrailing(match)
          return `[\`${path}\`](${fileUrlOf(belowHome(path, home), distro)})${trailing}`
        })
        .replace(LINUX_PATH, match => {
          const [path, trailing] = splitTrailing(match)
          return `[\`${path}\`](${fileUrlOf(path, distro)})${trailing}`
        })
        .replace(UNC_PATH, match => {
          const [path, trailing] = splitTrailing(match)
          return `[\`${path}\`](${uncToUrl(path)})${trailing}`
        })
        .replace(WINDOWS_PATH, match => {
          const [path, trailing] = splitTrailing(match)
          return `[\`${path}\`](${windowsUrlOf(path)})${trailing}`
        })
    })
    .join('')
}

/** A line of a code block that holds one path and nothing else. */
function isPathLine(line: string, home: string | undefined): boolean {
  const path = PATH_ALONE.exec(line)?.[1]
  return path !== undefined && (home !== undefined || !path.startsWith('~/'))
}

/**
 * A closed code block holding nothing but paths, one a line, is drawn without its fence: each path a link on a line
 * of its own (a list, so the lines do not run together). A link cannot be drawn inside a code block.
 */
function pathListOf(block: string[], distro: string, home: string | undefined): string[] | undefined {
  const paths = block.filter(line => line.trim() !== '')
  if (paths.length === 0 || !paths.every(line => isPathLine(line, home))) {
    return undefined
  }
  return paths.map(line => `- ${linkLine(line.trim(), distro, home)}`)
}

/**
 * Every absolute path outside code spans and existing links becomes a clickable file:// link. Code blocks stay as
 * they are, but one that holds only paths loses its fence so the paths can be links.
 */
export function withFileLinks(markdown: string, distro: string, home?: string): string {
  const lines = markdown.split('\n')
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const open = FENCE.exec(lines[i])
    if (!open) {
      out.push(linkLine(lines[i], distro, home))
      continue
    }
    // The closing fence is the next line that starts with the same marker; without one (a reply still being
    // written) the rest is code and stays untouched.
    let close = i + 1
    while (close < lines.length && !lines[close].trimStart().startsWith(open[1])) {
      close++
    }
    if (close === lines.length) {
      out.push(...lines.slice(i))
      break
    }
    const block = lines.slice(i + 1, close)
    out.push(...(pathListOf(block, distro, home) ?? lines.slice(i, close + 1)))
    i = close
  }
  return out.join('\n')
}

/** A file:// address that names a Linux path with no distribution in it: file:///home/you/x.png. */
const LINUX_FILE_URL = /^file:\/\/(?:localhost)?(\/(?:home|tmp|mnt|usr|etc|opt|var|srv|root)\/.*)$/

/**
 * The address Windows opens for a `file://` address of a Linux path, as tool rows and file cards write it
 * (`file:///home/you/x.png`). Undefined for every other address: one into WSL, a Windows drive, `https://`.
 */
export function windowsFileUrlOf(url: string, distro: string): string | undefined {
  const path = LINUX_FILE_URL.exec(url)?.[1]
  if (path === undefined) {
    return undefined
  }
  const decoded = path
    .split('/')
    .map(segment => {
      try {
        return decodeURIComponent(segment)
      } catch {
        return segment
      }
    })
    .join('/')
  return fileUrlOf(decoded, distro)
}

type LinkTree = string | { type: string; props?: { href?: unknown }; children?: LinkTree[] }

/**
 * A drawn tree with every Link to a Linux `file://` address pointed at the address Windows opens. The tree is
 * handed back as it came when no link changes.
 */
export function withWindowsLinks<T>(tree: T, distro: string): T {
  const walk = (node: LinkTree): LinkTree => {
    if (typeof node !== 'object' || node === null) {
      return node
    }
    const children = node.children?.map(walk)
    const sameChildren = children === undefined || children.every((child, i) => child === node.children![i])
    const href = node.type === 'Link' && typeof node.props?.href === 'string' ? windowsFileUrlOf(node.props.href, distro) : undefined
    if (href === undefined && sameChildren) {
      return node
    }
    return {
      ...node,
      ...(href !== undefined && { props: { ...node.props, href } }),
      ...(children !== undefined && { children }),
    }
  }
  return walk(tree as LinkTree) as T
}
