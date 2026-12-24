import { AllSelection, NodeSelection } from 'prosemirror-state'
import type { EditorState } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import type { NoteBlockKind, NoteLine } from '../../../types'
import { blockText, newLine } from '../model'
import { copiedSpecs, copiedText } from './copy'
import { insertLines, linesFromHtml, linesFromText, onlyLine } from './paste'
import type { HtmlNode, Pasted } from './paste'
import { linesOf } from './schema'
import { cursor, editorState, idsOf, show } from './testing'

type Child = HtmlNode | string

/** Un trozo de DOM de mentira: `h('p', {}, 'Hola')`. */
function h(name: string, attrs: Record<string, string> = {}, ...kids: Child[]): HtmlNode {
  return {
    nodeType: 1,
    nodeName: name.toUpperCase(),
    nodeValue: null,
    childNodes: kids.map((kid) => (typeof kid === 'string' ? { nodeType: 3, nodeName: '#text', nodeValue: kid, childNodes: [] } : kid)),
    getAttribute: (key) => attrs[key] ?? null,
  }
}

/** Lo que devuelve `copiedSpecs`, hecho nodos: copiar y volver a pegar. */
function fromSpec(spec: unknown): Child {
  if (typeof spec === 'string') return spec
  const [name, maybe, ...rest] = spec as [string, unknown, ...unknown[]]
  const plain = typeof maybe === 'object' && maybe !== null && !Array.isArray(maybe)
  const kids = plain ? rest : maybe === undefined ? rest : [maybe, ...rest]
  return h(name, plain ? (maybe as Record<string, string>) : {}, ...kids.map(fromSpec))
}

const line = (kind: NoteBlockKind, text: string, extra: Partial<NoteLine> = {}): NoteLine => ({ ...newLine(kind, text), id: text || kind, ...extra })
const brief = ({ lines }: Pasted) => lines.map((item) => `${'  '.repeat(item.indent ?? 0)}${item.kind}${item.checked ? '*' : ''}:${blockText(item)}`)

describe('linesFromHtml', () => {
  it('títulos, párrafos, citas y saltos de línea', () => {
    const page = h('body', {}, '\n', h('h1', {}, h('b', {}, 'Viaje')), '\n  ', h('p', {}, 'Un  día\n largo', h('br'), 'y otro'), h('blockquote', {}, h('p', {}, 'Dicho')), h('h5', {}, 'Nota'))
    expect(brief(linesFromHtml(page))).toEqual(['title:Viaje', 'body:Un día largo', 'body:y otro', 'quote:Dicho', 'subheading:Nota'])
    expect(linesFromHtml(page).lines[0]!.text).toEqual(['Viaje'])
  })

  it('las listas dentro de listas se sangran', () => {
    const list = h('ul', {}, h('li', {}, h('p', {}, 'Fruta'), h('ol', {}, h('li', {}, 'Peras'), h('li', {}, 'Uvas'))), h('li', {}, 'Pan'))
    expect(brief(linesFromHtml(h('body', {}, list)))).toEqual(['bullet:Fruta', '  number:Peras', '  number:Uvas', 'bullet:Pan'])
  })

  it('las casillas, con su marca', () => {
    const box = (checked: boolean) => h('input', { type: 'checkbox', ...(checked ? { checked: '' } : {}) })
    const list = h('ul', {}, h('li', {}, h('label', {}, box(true)), h('div', {}, 'Pan')), h('li', {}, box(false), ' Leche'))
    expect(brief(linesFromHtml(h('body', {}, list)))).toEqual(['check*:Pan', 'check:Leche'])
  })

  it('una casilla dentro de una lista anidada no convierte a la de fuera', () => {
    const list = h('ul', {}, h('li', {}, 'Compra', h('ul', {}, h('li', {}, h('input', { type: 'checkbox' }), 'Pan'))))
    expect(brief(linesFromHtml(h('body', {}, list)))).toEqual(['bullet:Compra', '  check:Pan'])
  })

  it('los estilos salen de las etiquetas y del estilo en línea, que manda', () => {
    const docs = h('b', { style: 'font-weight:normal' }, h('p', {}, h('span', { style: 'font-weight:700;font-style:italic' }, 'Hola'), ' ', h('a', { href: 'https://tasks.app' }, h('u', {}, 'web'))))
    expect(linesFromHtml(h('body', {}, docs)).lines[0]!.text).toEqual([['Hola', 'bi'], ' ', ['web', 'u', 'https://tasks.app']])
  })

  it('ni guiones, ni estilos, ni enlaces peligrosos', () => {
    const page = h('body', {}, h('script', {}, 'alert(1)'), h('style', {}, 'p{}'), h('p', {}, h('a', { href: 'javascript:alert(1)' }, 'aquí')))
    expect(linesFromHtml(page).lines.map((item) => item.text)).toEqual([['aquí']])
  })

  it('el código conserva sus espacios y sus líneas en blanco', () => {
    expect(brief(linesFromHtml(h('body', {}, h('pre', {}, h('code', {}, 'a:\n  b\n\nc')))))).toEqual(['mono:a:', 'mono:  b', 'mono:', 'mono:c'])
  })

  it('una tabla es una línea por fila', () => {
    const table = h('table', {}, h('tr', {}, h('td', {}, 'Lunes'), h('td', {}, 'Pasta')), h('tr', {}, h('td', {}, 'Martes'), h('td', {}, 'Pescado')))
    expect(brief(linesFromHtml(h('body', {}, table)))).toEqual(['body:Lunes Pasta', 'body:Martes Pescado'])
  })
})

describe('linesFromText', () => {
  it('reconoce lo que se escribe a mano', () => {
    const text = 'Compra:\r\n- [ ] Pan\n- [x] Leche\n  - Entera\n• Fruta\n1. Uno\n2) Dos\n\nFin\n'
    expect(brief(linesFromText(text))).toEqual(['body:Compra:', 'check:Pan', 'check*:Leche', '  dash:Entera', 'bullet:Fruta', 'number:Uno', 'number:Dos', 'body:', 'body:Fin'])
  })

  it('un solo renglón va tal cual, en la línea en que se está', () => {
    expect(linesFromText('- Pan')).toMatchObject({ inline: true, lines: [{ kind: 'body', text: ['- Pan'] }] })
    expect(linesFromText('').lines).toEqual([])
  })
})

describe('insertLines', () => {
  const paste = (state: EditorState, pasted: Pasted) => state.apply(insertLines(state, pasted)!)

  it('media frase entra en su sitio, en lugar de lo elegido', () => {
    const next = paste(editorState([line('check', 'Pan duro')], [0, 4], [0, 8]), linesFromText('tierno'))
    expect(show(next)).toEqual(['check:Pan tierno'])
    expect(cursor(next)).toEqual([0, 10])
  })

  it('varias líneas en medio de una la parten: el principio sigue siendo suyo', () => {
    const next = paste(editorState([line('body', 'antes después', { id: 'a' })], [0, 6]), linesFromText('uno\n- dos'))
    expect(show(next)).toEqual(['body:antes uno', 'dash:dosdespués'])
    expect(idsOf(next)[0]).toBe('a')
    expect(cursor(next)).toEqual([1, 3])
  })

  it('en una línea vacía manda lo pegado', () => {
    const next = paste(editorState([line('title', 'Lista'), line('body', '', { id: 'v' })], [1, 0]), linesFromText('- [ ] Pan\n- [ ] Leche'))
    expect(show(next)).toEqual(['title:Lista', 'check:Pan', 'check:Leche'])
    expect(idsOf(next)[1]).toBe('v')
  })

  it('con todo elegido lo sustituye; con algo que no es texto, también', () => {
    const table: NoteLine = { id: 't', kind: 'opaque', text: [], raw: { kind: 'table' } }
    const state = editorState([table, line('body', 'x')], [1, 0])
    const picked = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, 0)))
    expect(insertLines(picked, { lines: [], inline: true })).toBeNull()
    const from = picked.apply(insertLines(picked, linesFromText('a\nb'))!)
    expect(show(from)).toEqual(['body:a', 'body:b', 'body:x'])
    const all = state.apply(state.tr.setSelection(new AllSelection(state.doc)))
    expect(show(all.apply(insertLines(all, linesFromText('a\n- b'))!))).toEqual(['body:a', 'dash:b'])
  })

  it('dice si solo había una línea (para enlazar lo elegido)', () => {
    expect(onlyLine(linesFromText(' https://tasks.app '))).toBe('https://tasks.app')
    expect(onlyLine(linesFromText('a\nb'))).toBeNull()
  })
})

describe('copiar', () => {
  const lines: NoteLine[] = [
    line('title', 'Viaje'),
    { ...line('body', ''), text: ['Con ', ['Carlota', 'bh'], ' y ', ['web', '', 'https://tasks.app']] },
    line('body', 'Aparte', { indent: 2 }),
    line('check', 'Billetes', { checked: true }),
    line('check', 'Hotel', { indent: 1 }),
    line('dash', 'Cerca', { indent: 1 }),
    line('number', 'Uno'),
    line('quote', 'Dicho'),
    line('mono', '  a  b'),
    line('body', ''),
    line('body', 'Fin'),
  ]

  it('al volver a pegarlo sale lo mismo', () => {
    const { lines: back } = linesFromHtml(h('body', {}, ...copiedSpecs(lines).map(fromSpec)))
    const bare = (items: readonly NoteLine[]) => items.map(({ id: _id, ...rest }) => rest)
    expect(bare(back)).toEqual(bare(lines))
  })

  it('una lista que empieza ya sangrada conserva su altura', () => {
    const deep = [line('bullet', 'a', { indent: 2 }), line('bullet', 'b')]
    const { lines: back } = linesFromHtml(h('body', {}, ...copiedSpecs(deep).map(fromSpec)))
    expect(back.map((item) => item.indent ?? 0)).toEqual([2, 0])
  })

  it('una sola línea va sin párrafo: se pega en medio de la frase', () => {
    const pasted = linesFromHtml(h('body', {}, ...copiedSpecs([lines[1]!]).map(fromSpec)))
    expect(pasted.inline).toBe(true)
    expect(pasted.lines[0]!.text).toEqual(lines[1]!.text)
    expect(copiedText([lines[3]!])).toBe('Billetes')
  })

  it('como texto, con sus viñetas', () => {
    expect(copiedText(lines.slice(3, 7))).toBe('☑ Billetes\n   ☐ Hotel\n   – Cerca\n1. Uno')
  })
})

describe('el esquema', () => {
  it('ida y vuelta sin perder nada', () => {
    const note: NoteLine[] = [
      line('title', 'Viaje'),
      { ...line('check', ''), id: 'c', indent: 2, checked: true, text: ['a', ['b', 'biush', 'https://tasks.app']] },
      { id: 't', kind: 'opaque', text: [], raw: { kind: 'table', rows: 2 } },
    ]
    expect(linesOf(editorState(note).doc)).toEqual(note)
    expect(linesOf(editorState([]).doc)).toMatchObject([{ kind: 'body', text: [] }])
  })
})
