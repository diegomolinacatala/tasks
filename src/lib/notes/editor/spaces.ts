import type { NoteLine, NoteSpan } from '../../../types'
import { blockText, cleanSpans } from '../model'

const isBlank = (char: string): boolean => /\s/.test(char)

/** Un texto sin sus espacios, y delante de qué letras había alguno (o empezaba o acababa). */
function squeeze(text: string): { solid: string; gaps: ReadonlySet<number> } {
  const words = text.split(/\s+/)
  const gaps = new Set([0])
  let length = 0
  for (const word of words) {
    length += word.length
    gaps.add(length)
  }
  return { solid: words.join(''), gaps }
}

/**
 * Al copiar de una página, Safari pierde el espacio que caía al final de un renglón si después empieza un enlace o una
 * negrita: «en la» + «política». En `text`, lo mismo sin formato, sí está. Una línea que ahí no se encuentra se queda igual.
 */
export function restoreSpaces(lines: readonly NoteLine[], text: string): NoteLine[] {
  const { solid, gaps } = squeeze(text)
  const isWhole = (start: number, length: number) => gaps.has(start) && gaps.has(start + length)
  let from = 0
  return lines.map((line) => {
    const own = blockText(line).replace(/\s+/g, '')
    let start = own ? solid.indexOf(own, from) : -1
    while (start >= 0 && !isWhole(start, own.length)) start = solid.indexOf(own, start + 1)
    if (start < 0) return line
    from = start + own.length
    let at = start
    let afterBlank = true
    const spans = line.text.flatMap((span): NoteSpan[] => {
      const [value, marks, href] = typeof span === 'string' ? [span, ''] : span
      let lead = ''
      let next = ''
      for (const char of value.split('')) {
        const blank = isBlank(char)
        if (!blank && !afterBlank && gaps.has(at)) {
          // Entre dos trozos, fuera de los dos: que no se subraye con el enlace.
          if (next) next += ' '
          else lead = ' '
        }
        if (!blank) at += 1
        next += char
        afterBlank = blank
      }
      return [lead, href ? [next, marks, href] : [next, marks]]
    })
    return { ...line, text: cleanSpans(spans) }
  })
}
