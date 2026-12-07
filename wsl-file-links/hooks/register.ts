import type { Register } from 'claude-code'
import { withFileLinks } from './links'

export const register: Register = on => {
  let distro: string | undefined
  let home: string | undefined

  on('session.start', async ($, e, next) => {
    // Outside WSL (native Linux, macOS, Windows) WSL_DISTRO_NAME is unset and nothing is rewritten.
    distro = (await $.env.get('WSL_DISTRO_NAME')) || undefined
    home = (await $.env.get('HOME')) || undefined
    // Windows Terminal draws OSC 8 links but is not recognised as doing so: without this a link is drawn as its
    // text followed by the whole address. A value the person set, also 0 to switch links off, stays.
    if (distro !== undefined && (await $.env.get('FORCE_HYPERLINK')) === undefined) {
      await $.env.set('FORCE_HYPERLINK', '1')
    }
    return next(e)
  })

  on('ui.render', { component: 'AssistantMessage' }, ($, e, next) => {
    if (distro === undefined) {
      return next(e)
    }
    const text = withFileLinks(e.props.text, distro, home)
    return text === e.props.text ? next(e) : next({ ...e, props: { ...e.props, text } })
  })
}
