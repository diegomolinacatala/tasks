import type { NoteBlockKind, NoteLine } from '../../../types'
import { blockText, cleanSpans } from '../model'

/** Cuántas veces la letra normal es un título, un encabezado o un subtítulo, que van en negrita. */
const TITLE = 1.6
const HEADING = 1.25
const SUBHEADING = 1.1
/** Sin negrita solo vale el doble (el título de Word): un mensaje junto a su hora en pequeño no es un título. */
const PLAIN_TITLE = 2
/** Más largo es un párrafo destacado, no un título. */
const MAX_CHARS = 120

const isBold = ({ text }: NoteLine): boolean => text.every((span) => (typeof span === 'string' ? !span.trim() : span[1].includes('b')))

/** La letra normal: la que lleva más texto sin contar lo que va en negrita y, a igualdad, la más pequeña. `null`, si no se sabe. */
function normalSize(lines: readonly NoteLine[], sizes: readonly (number | null)[]): number | null {
  const written = lines.map((line, index) => ({ line, size: sizes[index] ?? null, chars: blockText(line).trim().length })).filter(({ chars }) => chars > 0)
  const plain = written.filter(({ line }) => !isBold(line))
  const chars = new Map<number | null, number>()
  for (const item of plain.length ? plain : written) chars.set(item.size, (chars.get(item.size) ?? 0) + item.chars)
  return [...chars].sort(([a, inA], [b, inB]) => inB - inA || (a ?? 0) - (b ?? 0))[0]?.[0] ?? null
}

function kindOf(line: NoteLine, ratio: number): NoteBlockKind | null {
  if (line.kind !== 'body' || !line.text.length || blockText(line).length > MAX_CHARS) return null
  if (!isBold(line)) return ratio >= PLAIN_TITLE ? 'title' : null
  if (ratio >= TITLE) return 'title'
  if (ratio >= HEADING) return 'heading'
  return ratio >= SUBHEADING ? 'subheading' : null
}

/** Notas, Pages o Word no ponen etiquetas de título al copiar: solo una letra más grande. `sizes`, la de cada línea, si se sabe. */
export function headingsBySize(lines: readonly NoteLine[], sizes: readonly (number | null)[]): NoteLine[] {
  const normal = normalSize(lines, sizes)
  return lines.map((line, index) => {
    const kind = normal ? kindOf(line, (sizes[index] ?? 0) / normal) : null
    if (!kind) return line
    // Ya va en su letra: la negrita sobra.
    return { ...line, kind, text: cleanSpans(line.text.map((span) => (typeof span === 'string' ? span : [span[0], span[1].replace('b', ''), span[2]]))) }
  })
}
