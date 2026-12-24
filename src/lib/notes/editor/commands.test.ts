import { NodeSelection } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import type { NoteBlockKind, NoteLine } from '../../../types'
import { newLine } from '../model'
import {
  backspaceAtStart,
  deleteAtEnd,
  hasStyle,
  indentLines,
  linkSpot,
  moveLines,
  removeChecked,
  setKind,
  setLink,
  splitLine,
  splitPlain,
  toggleCheckAt,
  toggleChecks,
  toggleStyle,
  uncheckAll,
} from './commands'
import { linesOf } from './schema'
import { cursor, editorState, idsOf, run, show } from './testing'

const line = (kind: NoteBlockKind, text: string, extra: Partial<NoteLine> = {}): NoteLine => ({ ...newLine(kind, text), id: text || kind, ...extra })

describe('Intro', () => {
  it('tras un título se sigue en texto corriente', () => {
    const next = run(editorState([line('title', 'Viaje')], [0, 5]), splitLine)!
    expect(show(next)).toEqual(['title:Viaje', 'body:'])
    expect(cursor(next)).toEqual([1, 0])
  })

  it('en una lista sigue la lista, a la misma altura y sin marcar', () => {
    const next = run(editorState([line('check', 'Pan', { indent: 1, checked: true })], [0, 3]), splitLine)!
    expect(show(next)).toEqual(['  check*:Pan', '  check:'])
  })

  it('a mitad de una línea la parte en dos, y la de abajo es otra línea', () => {
    const next = run(editorState([line('heading', 'Pan y vino', { id: 'a' })], [0, 3]), splitLine)!
    expect(show(next)).toEqual(['heading:Pan', 'heading: y vino'])
    expect(idsOf(next)[0]).toBe('a')
    expect(idsOf(next)[1]).not.toBe('a')
  })

  it('al principio, la línea en blanco nace encima y la del texto sigue siendo la misma', () => {
    const next = run(editorState([line('bullet', 'Pan', { id: 'a' })], [0, 0]), splitLine)!
    expect(show(next)).toEqual(['bullet:', 'bullet:Pan'])
    expect(idsOf(next)[1]).toBe('a')
    expect(cursor(next)).toEqual([1, 0])
  })

  it('en una línea de lista en blanco sale de ella, un nivel cada vez', () => {
    const start = editorState([line('dash', 'Pan'), line('dash', '', { indent: 1 })], [1, 0])
    const once = run(start, splitLine)!
    expect(show(once)).toEqual(['dash:Pan', 'dash:'])
    expect(show(run(once, splitLine)!)).toEqual(['dash:Pan', 'body:'])
  })

  it('una cita en blanco se acaba; el texto monoespaciado, a la segunda línea vacía', () => {
    expect(show(run(editorState([line('quote', '')]), splitLine)!)).toEqual(['body:'])
    const code = run(editorState([line('mono', 'a'), line('mono', '')], [1, 0]), splitLine)!
    expect(show(code)).toEqual(['mono:a', 'mono:', 'mono:'])
    expect(show(run(code, splitLine)!)).toEqual(['mono:a', 'mono:', 'body:'])
  })

  it('sustituye lo que hubiera elegido, aunque sean varias líneas', () => {
    const state = editorState([line('body', 'Hola'), line('body', 'mundo')], [0, 2], [1, 3])
    expect(show(run(state, splitLine)!)).toEqual(['body:Ho', 'body:do'])
  })

  it('con mayúsculas sigue debajo sin viñeta', () => {
    const next = run(editorState([line('bullet', 'Pan', { indent: 1 })], [0, 3]), splitPlain)!
    expect(show(next)).toEqual(['  bullet:Pan', '  body:'])
  })

  it('la negrita sigue en la línea nueva', () => {
    const start = editorState([{ ...line('body', ''), text: [['Hola', 'b']] }], [0, 4])
    expect(hasStyle(run(start, splitLine)!, 'bold')).toBe(true)
  })
})

describe('Retroceso y Suprimir', () => {
  it('al principio de una lista quita primero la viñeta y la sangría', () => {
    const start = editorState([line('body', 'Hola'), line('check', 'Pan', { indent: 2, checked: true })], [1, 0])
    const once = run(start, backspaceAtStart)!
    expect(show(once)).toEqual(['body:Hola', 'body:Pan'])
    expect(show(run(once, backspaceAtStart)!)).toEqual(['body:HolaPan'])
  })

  it('una línea en blanco encima se va entera y la de abajo conserva su tipo', () => {
    const start = editorState([line('body', ''), line('heading', 'Plan', { id: 'plan' })], [1, 0])
    const next = run(start, backspaceAtStart)!
    expect(show(next)).toEqual(['heading:Plan'])
    expect(idsOf(next)).toEqual(['plan'])
  })

  it('en medio de una línea, o en la primera, no se mete', () => {
    expect(run(editorState([line('body', 'Hola')], [0, 2]), backspaceAtStart)).toBeNull()
    expect(run(editorState([line('body', 'Hola')], [0, 0]), backspaceAtStart)).toBeNull()
    expect(run(editorState([line('body', 'Hola')], [0, 0], [0, 2]), backspaceAtStart)).toBeNull()
  })

  it('Suprimir al final trae la siguiente; en una línea vacía, la quita', () => {
    const two = [line('body', 'Hola'), line('check', 'Pan')]
    expect(show(run(editorState(two, [0, 4]), deleteAtEnd)!)).toEqual(['body:HolaPan'])
    expect(show(run(editorState([line('body', ''), line('check', 'Pan')], [0, 0]), deleteAtEnd)!)).toEqual(['check:Pan'])
    expect(run(editorState(two, [1, 3]), deleteAtEnd)).toBeNull()
    expect(run(editorState(two, [0, 2]), deleteAtEnd)).toBeNull()
  })

  it('lo de una versión más nueva se elige antes de poder borrarlo', () => {
    const table: NoteLine = { id: 't', kind: 'opaque', text: [], raw: { kind: 'table' } }
    const below = run(editorState([line('body', 'a'), table, line('body', 'b')], [2, 0]), backspaceAtStart)!
    expect(below.selection).toBeInstanceOf(NodeSelection)
    expect(show(below)).toHaveLength(3)
    const above = run(editorState([line('body', 'a'), table], [0, 1]), deleteAtEnd)!
    expect(above.selection).toBeInstanceOf(NodeSelection)
    // Con ella elegida, Intro sigue debajo.
    expect(show(run(above, splitLine)!)).toEqual(['body:a', 'opaque:', 'body:'])
  })
})

describe('tipos, sangría y casillas', () => {
  it('pone el tipo a todas las líneas elegidas y, si ya lo tenían, lo quita', () => {
    const start = editorState([line('body', 'Pan'), line('heading', 'Leche')], [0, 1], [1, 2])
    const list = run(start, setKind('check'))!
    expect(show(list)).toEqual(['check:Pan', 'check:Leche'])
    expect(show(run(list, setKind('check'))!)).toEqual(['body:Pan', 'body:Leche'])
  })

  it('un título pierde la sangría y la marca', () => {
    const start = editorState([line('check', 'Pan', { indent: 2, checked: true })])
    expect(show(run(start, setKind('title'))!)).toEqual(['title:Pan'])
  })

  it('sangra las listas dentro de sus topes y deja en paz los títulos', () => {
    const start = editorState([line('title', 'Lista'), line('bullet', 'Pan')], [0, 0], [1, 3])
    const once = run(start, indentLines(1))!
    expect(show(once)).toEqual(['title:Lista', '  bullet:Pan'])
    expect(show(run(once, indentLines(-1))!)).toEqual(['title:Lista', 'bullet:Pan'])
    expect(run(start, indentLines(-1))).toBeNull()
    expect(run(editorState([line('bullet', 'Pan', { indent: 6 })]), indentLines(1))).toBeNull()
  })

  it('marca las casillas elegidas, y tocar una no toca a las demás', () => {
    const list = [line('check', 'Pan', { checked: true }), line('check', 'Leche'), line('body', 'x')]
    const all = run(editorState(list, [0, 0], [2, 1]), toggleChecks)!
    expect(show(all)).toEqual(['check*:Pan', 'check*:Leche', 'body:x'])
    expect(show(run(all, toggleChecks)!)).toEqual(['check:Pan', 'check:Leche', 'body:x'])
    expect(show(run(editorState(list), toggleCheckAt(0))!)).toEqual(['check:Pan', 'check:Leche', 'body:x'])
    expect(run(editorState([line('body', 'x')]), toggleCheckAt(0))).toBeNull()
  })

  it('quita lo marcado o lo deja todo sin marcar', () => {
    const list = [line('check', 'Pan', { checked: true }), line('check', 'Leche'), line('check', 'Huevos', { checked: true })]
    expect(show(run(editorState(list), removeChecked)!)).toEqual(['check:Leche'])
    expect(show(run(editorState(list), uncheckAll)!)).toEqual(['check:Pan', 'check:Leche', 'check:Huevos'])
    expect(show(run(editorState([list[0]!]), removeChecked)!)).toEqual(['body:'])
    expect(run(editorState([line('body', 'x')]), removeChecked)).toBeNull()
    expect(run(editorState([line('body', 'x')]), uncheckAll)).toBeNull()
  })

  it('sube y baja líneas enteras con el cursor dentro', () => {
    const three = [line('body', 'a'), line('body', 'b'), line('body', 'c')]
    const up = run(editorState(three, [2, 1]), moveLines(-1))!
    expect(show(up)).toEqual(['body:a', 'body:c', 'body:b'])
    expect(cursor(up)).toEqual([1, 1])
    const down = run(editorState(three, [0, 0], [1, 1]), moveLines(1))!
    expect(show(down)).toEqual(['body:c', 'body:a', 'body:b'])
    expect(run(editorState(three, [0, 0]), moveLines(-1))).toBeNull()
    expect(run(editorState(three, [2, 0]), moveLines(1))).toBeNull()
  })
})

describe('estilos y enlaces', () => {
  const text = (state: Parameters<typeof show>[0]) => linesOf(state.doc).map((item) => item.text)

  it('pone y quita la negrita de lo elegido', () => {
    const bold = run(editorState([line('body', 'Hola mundo')], [0, 0], [0, 4]), toggleStyle('bold'))!
    expect(text(bold)).toEqual([[['Hola', 'b'], ' mundo']])
    expect(hasStyle(bold, 'bold')).toBe(true)
    expect(text(run(bold, toggleStyle('bold'))!)).toEqual([['Hola mundo']])
  })

  it('sin nada elegido, vale para lo que se escriba después', () => {
    const on = run(editorState([line('body', 'a')], [0, 1]), toggleStyle('highlight'))!
    expect(hasStyle(on, 'highlight')).toBe(true)
    expect(text({ doc: on.apply(on.tr.insertText('b')).doc })).toEqual([['a', ['b', 'h']]])
    expect(hasStyle(run(on, toggleStyle('highlight'))!, 'highlight')).toBe(false)
  })

  it('enlaza lo elegido o la palabra del cursor, y lo quita entero', () => {
    const state = editorState([line('body', 'mira la web hoy')], [0, 9])
    const spot = linkSpot(state)!
    expect(spot).toMatchObject({ text: 'web', href: null })
    const linked = run(state, setLink(spot, 'https://tasks.app'))!
    expect(text(linked)).toEqual([['mira la ', ['web', '', 'https://tasks.app'], ' hoy']])
    const again = linkSpot(linked)!
    expect(again).toMatchObject({ text: 'web', href: 'https://tasks.app' })
    expect(text(run(linked, setLink(again, null))!)).toEqual([['mira la web hoy']])
  })

  it('un enlace con media palabra en negrita es uno solo', () => {
    const href = 'https://tasks.app'
    const state = editorState([{ ...line('body', ''), text: [['la ', '', href], ['web', 'b', href]] }], [0, 1])
    expect(linkSpot(state)).toMatchObject({ text: 'la web', href })
  })

  it('sin texto que enlazar escribe la dirección, y admite otro texto', () => {
    const empty = editorState([line('body', '')])
    expect(text(run(empty, setLink(linkSpot(empty)!, 'https://tasks.app'))!)).toEqual([[['tasks.app', '', 'https://tasks.app']]])
    const word = editorState([line('body', 'web')], [0, 0], [0, 3])
    expect(text(run(word, setLink(linkSpot(word)!, 'https://tasks.app', 'La web'))!)).toEqual([[['La web', '', 'https://tasks.app']]])
  })

  it('varias líneas a la vez no se enlazan', () => {
    expect(linkSpot(editorState([line('body', 'a'), line('body', 'b')], [0, 0], [1, 1]))).toBeNull()
  })
})
