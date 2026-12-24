import { Fragment, Slice } from 'prosemirror-model'
import type { Node as ProseNode } from 'prosemirror-model'
import { NodeSelection, TextSelection } from 'prosemirror-state'
import type { EditorState, Transaction } from 'prosemirror-state'
import type { NoteBlockKind, NoteLine, NoteSpan } from '../../../types'
import { MAX_INDENT, NOTE_MARKS, blockText, canIndent, cleanHref, cleanSpans, newLine } from '../model'
import { headingsBySize } from './headings'
import { attrsOf, lineAttrs, lineType, nodeOf } from './schema'
import { restoreSpaces } from './spaces'

/** Lo que se pega, hecho líneas de la nota: de una web, de Notas, de un documento o de un texto con guiones. */

/** Lo justo de un nodo del DOM: así se prueba sin navegador. */
export interface HtmlNode {
  nodeType: number
  nodeName: string
  nodeValue: string | null
  childNodes: ArrayLike<HtmlNode>
  getAttribute?: (name: string) => string | null
}

const TEXT = 3
const ELEMENT = 1
const SKIP = new Set(['SCRIPT', 'STYLE', 'HEAD', 'TITLE', 'META', 'LINK', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'IFRAME', 'OBJECT', 'BUTTON', 'SELECT', 'TEXTAREA'])
const KINDS: Record<string, NoteBlockKind> = {
  H1: 'title',
  H2: 'heading',
  H3: 'subheading',
  H4: 'subheading',
  H5: 'subheading',
  H6: 'subheading',
  PRE: 'mono',
  BLOCKQUOTE: 'quote',
}
const BLOCKS = new Set([
  ...Object.keys(KINDS),
  'P', 'DIV', 'UL', 'OL', 'LI', 'TABLE', 'TBODY', 'THEAD', 'TR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'FIGURE', 'FIGCAPTION', 'DL', 'DT', 'DD', 'HR', 'FORM', 'ADDRESS', 'NAV', 'BODY',
])
const HEADINGS: ReadonlySet<NoteBlockKind> = new Set<NoteBlockKind>(['title', 'heading', 'subheading'])
const MARKS: Record<string, string> = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', CITE: 'i', U: 'u', INS: 'u', S: 's', STRIKE: 's', DEL: 's', MARK: 'h' }

interface Style {
  kind: NoteBlockKind
  indent: number
  checked: boolean
  marks: string
  href: string | null
  pre: boolean
  /** La letra, en píxeles, si se sabe. */
  size: number | null
  /** Listas abiertas alrededor. */
  depth: number
  list: NoteBlockKind
}

const attr = (node: HtmlNode, name: string): string => node.getAttribute?.(name) ?? ''
const children = (node: HtmlNode): HtmlNode[] => Array.from(node.childNodes)
const has = (node: HtmlNode, test: (child: HtmlNode) => boolean): boolean => children(node).some((child) => test(child) || has(child, test))

/** Las marcas de un elemento: las de su etiqueta y las de su estilo, que mandan (Google Docs lo envuelve todo en `<b>`). */
function marksOf(node: HtmlNode, marks: string): string {
  const own = new Set([...marks, ...(MARKS[node.nodeName.toUpperCase()] ?? '')])
  const style = attr(node, 'style').toLowerCase()
  const set = (letter: string, on: boolean) => (on ? own.add(letter) : own.delete(letter))
  const weight = /font-weight:\s*([a-z\d]+)/.exec(style)?.[1]
  if (weight) set('b', weight === 'bold' || weight === 'bolder' || Number(weight) >= 600)
  const slant = /font-style:\s*([a-z]+)/.exec(style)?.[1]
  if (slant) set('i', slant === 'italic' || slant === 'oblique')
  if (/text-decoration[^;]*underline/.test(style)) own.add('u')
  if (/text-decoration[^;]*line-through/.test(style)) own.add('s')
  return [...NOTE_MARKS].filter((letter) => own.has(letter)).join('')
}

/** `font-size: 22.00px` o `font: 22.0px 'system-ui'`. */
function sizeOf(node: HtmlNode): number | null {
  const size = /(?:^|[;\s])font(?:-size)?:[^;]*?([\d.]+)(px|pt)/i.exec(attr(node, 'style'))
  return size ? Number(size[1]) * (size[2]!.toLowerCase() === 'pt' ? 4 / 3 : 1) : null
}

/** Al copiar, Safari y Chrome cambian por uno duro cada espacio pegado a una negrita o a un enlace. */
const isHardenedSpace = (node: HtmlNode): boolean =>
  node.nodeName.toUpperCase() === 'SPAN' &&
  node.childNodes.length === 1 &&
  node.childNodes[0]!.nodeValue === '\u00a0' &&
  (attr(node, 'class') === 'Apple-converted-space' || !(attr(node, 'class') || attr(node, 'style')))

const isCheckbox = (node: HtmlNode): boolean => node.nodeName.toUpperCase() === 'INPUT' && attr(node, 'type').toLowerCase() === 'checkbox'

function listKind(node: HtmlNode): NoteBlockKind {
  if (node.nodeName.toUpperCase() === 'OL') return 'number'
  if (/dash/i.test(attr(node, 'class')) || /list-style-type:\s*hyphen/i.test(attr(node, 'style'))) return 'dash'
  return /check|todo|task/i.test(attr(node, 'class')) ? 'check' : 'bullet'
}

class Builder {
  readonly lines: NoteLine[] = []
  /** La letra más pequeña de cada línea; `null`, si de algo no se sabe. */
  readonly sizes: (number | null)[] = []
  private parts: (number | null)[] = []
  private spans: NoteSpan[] = []
  private open: Style | null = null

  add(text: string, style: Style) {
    const parts = style.pre ? text.split(/\r\n?|\n/) : [text.replace(/[ \t\r\n\f]+/g, ' ')]
    parts.forEach((part, index) => {
      if (index) this.end(style)
      const last = this.spans[this.spans.length - 1]
      const afterSpace = !last || /\s$/.test(typeof last === 'string' ? last : last[0])
      const clean = style.pre || !afterSpace ? part : part.replace(/^ +/, '')
      if (!clean) return
      this.open ??= style
      if (clean.trim()) this.parts.push(style.size)
      // Un título ya va en su letra: la negrita que traen casi todos sobra.
      const marks = HEADINGS.has(style.kind) ? style.marks.replace('b', '') : style.marks
      this.spans.push(style.href ? [clean, marks, style.href] : [clean, marks])
    })
  }

  /** Un `<br>`: cierra la línea o, si no había nada, deja una en blanco. */
  breakLine(style: Style) {
    this.end(style)
  }

  /** Cierra la línea en curso. `force`, aunque esté vacía (un `<br>`, una línea de código en blanco). */
  end(force: Style | null = null) {
    const style = this.open ?? force
    const spans = cleanSpans(this.spans)
    const size = this.parts.includes(null) ? null : Math.min(...(this.parts as number[]))
    this.parts = []
    this.spans = []
    this.open = null
    if (!style || (!spans.length && !force)) return
    const last = spans[spans.length - 1]
    const text = style.pre || !last ? spans : [...spans.slice(0, -1), ...cleanSpans([typeof last === 'string' ? last.trimEnd() : [last[0].trimEnd(), last[1], last[2]]])]
    if (!text.length && !force) return
    const indent = canIndent(style.kind) ? Math.min(MAX_INDENT, style.indent) : 0
    this.lines.push({ ...newLine(style.kind, text), ...(indent ? { indent } : {}), ...(style.kind === 'check' && style.checked ? { checked: true } : {}) })
    this.sizes.push(size)
  }
}

function walk(node: HtmlNode, style: Style, out: Builder) {
  if (node.nodeType === TEXT) {
    out.add(node.nodeValue ?? '', style)
    return
  }
  if (node.nodeType !== ELEMENT) return
  const name = node.nodeName.toUpperCase()
  if (SKIP.has(name) || isCheckbox(node)) return
  if (name === 'BR') {
    // El que el navegador pone al final al copiar un párrafo entero no es una línea.
    if (attr(node, 'class') !== 'Apple-interchange-newline') out.breakLine(style)
    return
  }
  if (isHardenedSpace(node)) {
    out.add(' ', style)
    return
  }
  const block = BLOCKS.has(name)
  if (block) out.end()
  const next: Style = {
    ...style,
    marks: marksOf(node, style.marks),
    href: name === 'A' ? (cleanHref(attr(node, 'href')) ?? style.href) : style.href,
    size: sizeOf(node) ?? style.size,
  }
  if (KINDS[name]) Object.assign(next, { kind: KINDS[name], pre: name === 'PRE' })
  const indent = Number(attr(node, 'data-indent'))
  if (indent > 0) next.indent = indent
  if (name === 'UL' || name === 'OL') Object.assign(next, { depth: style.depth + 1, list: listKind(node) })
  if (name === 'LI') {
    const box = has(node, isCheckbox) && !has(node, (child) => /^(UL|OL)$/i.test(child.nodeName) && has(child, isCheckbox))
    const kind = box || next.list === 'check' || attr(node, 'data-checked') ? 'check' : next.list
    const checked = attr(node, 'data-checked') === 'true' || has(node, (child) => isCheckbox(child) && child.getAttribute?.('checked') != null)
    Object.assign(next, { kind, checked, indent: Math.max(0, next.depth - 1) })
  }
  // Una celda detrás de otra, en la misma línea.
  if (name === 'TD' || name === 'TH') out.add(' ', style)
  for (const child of children(node)) walk(child, next, out)
  if (block) out.end()
}

const PLAIN: Style = { kind: 'body', indent: 0, checked: false, marks: '', href: null, pre: false, size: null, depth: 0, list: 'bullet' }

/** `inline`: no había ningún párrafo (media frase copiada), así que se pega dentro de la línea. */
export interface Pasted {
  lines: NoteLine[]
  inline: boolean
}

export function linesFromHtml(root: HtmlNode): Pasted {
  const out = new Builder()
  for (const child of children(root)) walk(child, PLAIN, out)
  out.end()
  const lines = headingsBySize(out.lines, out.sizes)
  return { lines, inline: lines.length === 1 && lines[0]!.kind === 'body' }
}

const PREFIXES: { test: RegExp; kind: NoteBlockKind; checked?: boolean }[] = [
  { test: /^(?:[-*•]\s+)?(?:\[\s?\]|☐|○|◯)\s+/, kind: 'check' },
  { test: /^(?:[-*•]\s+)?(?:\[[xX✓]\]|☑|☒|✓|✔|✅)\s+/, kind: 'check', checked: true },
  { test: /^[•*●▪◦‣·]\s+/, kind: 'bullet' },
  { test: /^[-–—]\s+/, kind: 'dash' },
  { test: /^\d{1,3}[.)]\s+/, kind: 'number' },
]

/** Un texto sin formato: cada renglón es una línea, y los guiones, números y casillas escritos a mano son listas. */
export function linesFromText(text: string): Pasted {
  const rows = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
  if (rows.length === 1) return { lines: rows[0] ? [newLine('body', rows[0])] : [], inline: true }
  const lines = rows.map((row) => {
    const lead = /^[ \t]*/.exec(row)![0].replace(/\t/g, '   ').length
    const rest = row.trim()
    const prefix = PREFIXES.find(({ test }) => test.test(rest))
    if (!prefix) return newLine('body', row.trimEnd())
    const indent = Math.min(MAX_INDENT, Math.floor(lead / 2))
    return {
      ...newLine(prefix.kind, rest.replace(prefix.test, '')),
      ...(indent ? { indent } : {}),
      ...(prefix.checked ? { checked: true } : {}),
    }
  })
  return { lines, inline: false }
}

/** Lo que trae el portapapeles: con formato si tiene texto. Una foto copiada de una web viene en HTML, pero sin él. */
export function pastedLines(html: HtmlNode | null, text: string): Pasted {
  const rich = html && linesFromHtml(html)
  if (!rich?.lines.some((line) => blockText(line).trim())) return linesFromText(text)
  return { ...rich, lines: restoreSpaces(rich.lines, text) }
}

/** Mete lo pegado en el sitio del cursor (o en lugar de lo elegido). */
export function insertLines(state: EditorState, { lines, inline }: Pasted): Transaction | null {
  if (!lines.length) return null
  const { tr, selection } = state
  if (selection instanceof NodeSelection) return tr.replaceWith(selection.from, selection.to, lines.map(nodeOf)).scrollIntoView()
  if (!selection.empty) tr.deleteSelection()
  const { $from } = tr.selection
  if ($from.parent.type !== lineType) return null
  if (inline) {
    const node = nodeOf(lines[0]!)
    tr.replace($from.pos, $from.pos, new Slice(node.content, 0, 0))
    return tr.setSelection(TextSelection.create(tr.doc, $from.pos + node.content.size)).scrollIntoView()
  }
  const here = attrsOf($from.parent)
  const before = $from.parent.content.cut(0, $from.parentOffset)
  const after = $from.parent.content.cut($from.parentOffset)
  const nodes = lines.map(nodeOf)
  const placed: ProseNode[] = []
  nodes.forEach((node, index) => {
    const first = index === 0
    const last = index === nodes.length - 1
    // En una línea con texto, lo primero que se pega sigue en ella; en una vacía, manda lo pegado.
    const attrs = first && (before.size || (after.size && nodes.length === 1)) ? here : first ? lineAttrs({ ...attrsOf(node), id: here.id }) : attrsOf(node)
    if (node.type !== lineType) {
      if (first && before.size) placed.push(lineType.create(here, before))
      placed.push(node)
      if (last && after.size) placed.push(lineType.create(lineAttrs(), after))
      return
    }
    const content = [first ? before : Fragment.empty, node.content, last ? after : Fragment.empty].reduce((all, part) => all.append(part), Fragment.empty)
    placed.push(lineType.create(attrs, content))
  })
  const start = $from.before()
  tr.replaceWith(start, $from.after(), placed)
  const end = start + placed.reduce((sum, node) => sum + node.nodeSize, 0) - 1 - after.size
  return tr.setSelection(TextSelection.near(tr.doc.resolve(end), -1)).scrollIntoView()
}

/** Solo una dirección en el portapapeles: con algo elegido, lo convierte en enlace. */
export const onlyLine = ({ lines }: Pasted): string | null => (lines.length === 1 ? blockText(lines[0]!).trim() : null)
