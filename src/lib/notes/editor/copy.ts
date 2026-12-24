import type { DOMOutputSpec } from 'prosemirror-model'
import type { NoteBlockKind, NoteLine, NoteSpan } from '../../../types'
import { blockText, isListKind, spanParts } from '../model'
import { plainText } from '../text'

/** Lo que se copia, para que lo entienda cualquier sitio: texto con sus viñetas y HTML con sus listas de verdad. */

export const copiedText = (lines: readonly NoteLine[]): string => (lines.length === 1 ? blockText(lines[0]!) : plainText(lines))

type Spec = string | readonly [string, ...unknown[]]

const WRAP: Record<string, string> = { b: 'strong', i: 'em', u: 'u', s: 's', h: 'mark' }
const TAGS: Partial<Record<NoteBlockKind, string>> = { title: 'h1', heading: 'h2', subheading: 'h3', mono: 'pre', quote: 'blockquote' }

function inline(span: NoteSpan): Spec {
  const { text, marks, href } = spanParts(span)
  const styled = [...marks].reduceRight<Spec>((inner, letter) => [WRAP[letter]!, inner], text)
  return href ? ['a', { href }, styled] : styled
}

const listTag = (kind: NoteBlockKind): readonly [string, Record<string, string>] =>
  kind === 'number' ? ['ol', {}] : ['ul', kind === 'dash' ? { class: 'Apple-dash-list' } : kind === 'check' ? { class: 'checklist' } : {}]

function item(line: NoteLine): unknown[] {
  if (line.kind !== 'check') return ['li', ...line.text.map(inline)]
  const box = ['input', { type: 'checkbox', disabled: '', ...(line.checked ? { checked: '' } : {}) }]
  return ['li', { 'data-checked': String(line.checked === true) }, box, ...line.text.map(inline)]
}

/** Las listas seguidas, con lo sangrado dentro del elemento de encima. */
function lists(lines: readonly NoteLine[], level: number): unknown[][] {
  const out: unknown[][] = []
  let kind: NoteBlockKind | null = null
  for (let index = 0; index < lines.length; ) {
    const line = lines[index]!
    if ((line.indent ?? 0) <= level) {
      if (kind !== line.kind) {
        out.push([...listTag(line.kind)])
        kind = line.kind
      }
      out[out.length - 1]!.push(item(line))
      index += 1
      continue
    }
    let end = index
    while (end < lines.length && (lines[end]!.indent ?? 0) > level) end += 1
    const inner = lists(lines.slice(index, end), level + 1)
    const list = out[out.length - 1]
    if (list && kind) (list[list.length - 1] as unknown[]).push(...inner)
    else out.push(['ul', {}, ...inner])
    index = end
  }
  return out
}

/** Una sola línea va sin párrafo: al pegarla se queda en medio de la frase. */
export function copiedSpecs(lines: readonly NoteLine[]): DOMOutputSpec[] {
  if (lines.length === 1) return [['span', {}, ...lines[0]!.text.map(inline)] as unknown as DOMOutputSpec]
  const out: unknown[] = []
  for (let index = 0; index < lines.length; ) {
    const line = lines[index]!
    if (isListKind(line.kind)) {
      let end = index
      while (end < lines.length && isListKind(lines[end]!.kind)) end += 1
      out.push(...lists(lines.slice(index, end), 0))
      index = end
      continue
    }
    const attrs = line.indent ? { 'data-indent': String(line.indent) } : {}
    if (line.kind !== 'opaque') out.push([TAGS[line.kind] ?? 'p', attrs, ...(line.text.length ? line.text.map(inline) : [['br']])])
    index += 1
  }
  return out as DOMOutputSpec[]
}
