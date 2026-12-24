import { cleanHref } from './model'

/** Direcciones y correos escritos tal cual: se ven y se tocan como enlaces, sin guardar nada en la nota. */

export interface LinkRange {
  from: number
  to: number
  href: string
}

const WEB = /(?:https?:\/\/|www\.)[^\s<>"«»“”]+/gi
const EMAIL = /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/giu
/** Un dominio suelto (`tasks.app/hola`): solo vale cuando se escribe en el campo de un enlace, no en medio del texto. */
const DOMAIN = /^[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.\p{L}{2,}(?:[/?#:]\S*)?$/iu
const SCHEME = /^[a-z][a-z\d+.-]*:/i
const TRAILING = /[.,;:!?'’"”»…]$/

const count = (text: string, letter: string): number => text.split(letter).length - 1

/** El punto final o el paréntesis que cierra la frase no son de la dirección. */
function trimmed(text: string): string {
  let out = text
  for (;;) {
    const unbalanced = out.endsWith(')') && count(out, ')') > count(out, '(')
    if (!unbalanced && !TRAILING.test(out)) return out
    out = out.slice(0, -1)
  }
}

export function linksIn(text: string): LinkRange[] {
  // Casi ninguna línea lleva enlaces: esto corre con cada tecla.
  const web = text.includes('://') || /www\./i.test(text)
  const mail = text.includes('@')
  if (!web && !mail) return []
  const found: LinkRange[] = []
  const add = (from: number, raw: string, prefix: string) => {
    const clean = trimmed(raw)
    const href = cleanHref(`${prefix}${clean}`)
    const to = from + clean.length
    if (href && !found.some((range) => from < range.to && to > range.from)) found.push({ from, to, href })
  }
  if (web) for (const match of text.matchAll(WEB)) add(match.index, match[0], /^www\./i.test(match[0]) ? 'https://' : '')
  if (mail) for (const match of text.matchAll(EMAIL)) add(match.index, match[0], 'mailto:')
  return found.sort((a, b) => a.from - b.from)
}

/** Lo escrito en el campo de un enlace, hecho dirección: `tasks.app` → `https://tasks.app`. `null` si no lo es. */
export function toHref(raw: string): string | null {
  const text = raw.trim()
  if (!text || /\s/.test(text)) return null
  const [mail] = text.match(EMAIL) ?? []
  if (mail === text) return cleanHref(`mailto:${text}`)
  if (DOMAIN.test(text)) return cleanHref(`https://${text}`)
  return SCHEME.test(text) ? cleanHref(text) : null
}
