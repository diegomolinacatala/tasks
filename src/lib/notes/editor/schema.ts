import { Schema } from 'prosemirror-model'
import type { DOMOutputSpec, Mark, MarkSpec, Node as ProseNode, NodeSpec } from 'prosemirror-model'
import type { NoteBlockKind, NoteLine, NoteSpan } from '../../../types'
import { pick } from '../../i18n'
import { createId } from '../../id'
import { NOTE_MARKS, cleanHref, cleanSpans, spanParts } from '../model'

/**
 * La nota dentro del editor (ProseMirror): una lista plana de líneas, igual que se guarda. Una lista no es una caja con
 * cosas dentro, sino líneas con viñeta y sangría: cambiar de tipo, sangrar o mezclar lo de otro dispositivo toca
 * solo esas líneas.
 */

export interface LineAttrs {
  id: string
  kind: NoteBlockKind
  indent: number
  checked: boolean
}

const TAGS: Partial<Record<NoteBlockKind, string>> = { title: 'h1', heading: 'h2', subheading: 'h3', mono: 'pre', quote: 'blockquote' }

const OPAQUE = {
  es: 'Hecho con una versión más nueva de Tasks: actualiza para verlo.',
  en: 'Made with a newer version of Tasks: update to see it.',
} as const

/** Lo que el CSS necesita saber de una línea. */
export const lineDomAttrs = ({ kind, indent, checked }: Pick<LineAttrs, 'kind' | 'indent' | 'checked'>): Record<string, string> => ({
  class: 'note-line',
  'data-kind': kind,
  ...(indent ? { style: `--indent: ${indent}` } : {}),
  ...(kind === 'check' && checked ? { 'data-checked': '' } : {}),
})

const line: NodeSpec = {
  group: 'block',
  content: 'text*',
  marks: '_',
  attrs: { id: { default: '' }, kind: { default: 'body' }, indent: { default: 0 }, checked: { default: false } },
  toDOM: (node): DOMOutputSpec => {
    const attrs = attrsOf(node)
    return [TAGS[attrs.kind] ?? 'p', lineDomAttrs(attrs), 0]
  },
  // Lo que el teclado del iPhone parte o junta por su cuenta vuelve a leerse de aquí; lo pegado, no (`paste.ts`).
  parseDOM: [
    { tag: 'h1', attrs: { kind: 'title' } },
    { tag: 'h2', attrs: { kind: 'heading' } },
    { tag: 'h3', attrs: { kind: 'subheading' } },
    { tag: 'pre', attrs: { kind: 'mono' }, preserveWhitespace: 'full' },
    { tag: 'blockquote', attrs: { kind: 'quote' } },
    { tag: 'p' },
    { tag: 'div' },
  ],
}

const opaque: NodeSpec = {
  group: 'block',
  atom: true,
  attrs: { id: { default: '' }, raw: { default: null } },
  toDOM: (): DOMOutputSpec => ['div', { class: 'note-opaque' }, pick(OPAQUE)],
}

const marks: Record<string, MarkSpec> = {
  link: {
    attrs: { href: {} },
    inclusive: false,
    toDOM: (mark): DOMOutputSpec => ['a', { href: hrefOf(mark), rel: 'noopener noreferrer', target: '_blank' }, 0],
    parseDOM: [{ tag: 'a[href]', getAttrs: (dom) => (cleanHref(dom.getAttribute('href')) ? { href: cleanHref(dom.getAttribute('href')) } : false) }],
  },
  bold: { toDOM: () => ['strong', 0], parseDOM: [{ tag: 'strong' }, { tag: 'b' }] },
  italic: { toDOM: () => ['em', 0], parseDOM: [{ tag: 'em' }, { tag: 'i' }] },
  underline: { toDOM: () => ['u', 0], parseDOM: [{ tag: 'u' }] },
  strike: { toDOM: () => ['s', 0], parseDOM: [{ tag: 's' }, { tag: 'strike' }, { tag: 'del' }] },
  highlight: { toDOM: () => ['mark', 0], parseDOM: [{ tag: 'mark' }] },
}

export const noteSchema = new Schema({ nodes: { doc: { content: 'block+' }, line, opaque, text: { inline: true } }, marks })

export const lineType = noteSchema.nodes.line!
export const opaqueType = noteSchema.nodes.opaque!

export type InlineStyle = 'bold' | 'italic' | 'underline' | 'strike' | 'highlight'
export const STYLES: readonly InlineStyle[] = ['bold', 'italic', 'underline', 'strike', 'highlight']
const STYLE_LETTER: Record<InlineStyle, string> = { bold: 'b', italic: 'i', underline: 'u', strike: 's', highlight: 'h' }

export const markType = (style: InlineStyle | 'link') => noteSchema.marks[style]!

const hrefOf = (mark: Mark): string => String((mark.attrs as { href: unknown }).href)

export const attrsOf = (node: ProseNode): LineAttrs => node.attrs as LineAttrs

export const lineAttrs = (attrs: Partial<LineAttrs> = {}): LineAttrs => ({
  id: attrs.id || createId(),
  kind: attrs.kind ?? 'body',
  indent: attrs.indent ?? 0,
  checked: attrs.checked ?? false,
})

function textNode(span: NoteSpan): ProseNode {
  const { text, marks: letters, href } = spanParts(span)
  const styles = STYLES.filter((style) => letters.includes(STYLE_LETTER[style])).map((style) => markType(style).create())
  return noteSchema.text(text, href ? [markType('link').create({ href }), ...styles] : styles)
}

export function nodeOf(source: NoteLine): ProseNode {
  if (source.kind === 'opaque') return opaqueType.create({ id: source.id, raw: source.raw })
  return lineType.create(lineAttrs(source), source.text.map(textNode))
}

/** La nota lista para el editor. Siempre hay una línea en la que escribir. */
export const docOf = (lines: readonly NoteLine[]): ProseNode =>
  noteSchema.topNodeType.create(null, lines.length ? lines.map(nodeOf) : [lineType.create(lineAttrs())])

function spanOf(node: ProseNode): NoteSpan {
  const letters = [...NOTE_MARKS].filter((letter) => node.marks.some((mark) => STYLE_LETTER[mark.type.name as InlineStyle] === letter)).join('')
  const link = node.marks.find((mark) => mark.type === markType('link'))
  const text = node.text ?? ''
  if (link) return [text, letters, hrefOf(link)]
  return letters ? [text, letters] : text
}

const lineCache = new WeakMap<ProseNode, NoteLine>()

/** Una línea del editor como se guarda. Las que no cambian conservan su nodo: solo se convierte lo tocado. */
export function lineOf(node: ProseNode): NoteLine {
  const known = lineCache.get(node)
  if (known) return known
  const made = convert(node)
  lineCache.set(node, made)
  return made
}

function convert(node: ProseNode): NoteLine {
  if (node.type === opaqueType) {
    const { id, raw } = node.attrs as { id: string; raw: Readonly<Record<string, unknown>> }
    return { id, kind: 'opaque', text: [], raw }
  }
  const { id, kind, indent, checked } = attrsOf(node)
  const spans: NoteSpan[] = []
  node.forEach((child) => spans.push(spanOf(child)))
  return {
    id,
    kind,
    text: cleanSpans(spans),
    ...(indent ? { indent } : {}),
    ...(kind === 'check' && checked ? { checked: true } : {}),
  }
}

export function linesOf(doc: ProseNode): NoteLine[] {
  const lines: NoteLine[] = []
  doc.forEach((node) => lines.push(lineOf(node)))
  return lines
}
