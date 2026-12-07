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
const TRAILING_PUNCTUATION = /[.,;:!?]+$/
const WINDOWS_DRIVE_MOUNT = /^\/mnt\/([a-z])(\/.*)?$/
const FENCE = /^\s*(```|~~~)/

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
          .replace(LINK_TO_HOME_PATH, (whole, text, path) =>
            home === undefined ? whole : `[${text}](${fileUrlOf(belowHome(path, home), distro)})`,
          )
      }
      return part
        .replace(HOME_PATH, match => {
          if (home === undefined) {
            return match
          }
          const [path, trailing] = splitTrailing(match)
          return `[${path}](${fileUrlOf(belowHome(path, home), distro)})${trailing}`
        })
        .replace(LINUX_PATH, match => {
          const [path, trailing] = splitTrailing(match)
          return `[${path}](${fileUrlOf(path, distro)})${trailing}`
        })
        .replace(UNC_PATH, match => {
          const [path, trailing] = splitTrailing(match)
          return `[${path}](${uncToUrl(path)})${trailing}`
        })
        .replace(WINDOWS_PATH, match => {
          const [path, trailing] = splitTrailing(match)
          return `[${path}](${windowsUrlOf(path)})${trailing}`
        })
    })
    .join('')
}

/** Every absolute path outside code blocks, code spans and existing links becomes a clickable file:// link. */
export function withFileLinks(markdown: string, distro: string, home?: string): string {
  let insideFence = false
  return markdown
    .split('\n')
    .map(line => {
      if (FENCE.test(line)) {
        insideFence = !insideFence
        return line
      }
      return insideFence ? line : linkLine(line, distro, home)
    })
    .join('\n')
}
