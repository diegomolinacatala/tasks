import { history, undo } from 'prosemirror-history'
import { describe, expect, it } from 'vitest'
import type { NoteLine } from '../../../types'
import { newLine } from '../model'
import { updateLines } from './remote'
import { cursor, editorState, idsOf, run, show } from './testing'
import type { Spot } from './testing'

const line = (id: string, text = id, extra: Partial<NoteLine> = {}): NoteLine => ({ ...newLine('body', text), id, ...extra })

function after(lines: NoteLine[], next: NoteLine[], at: Spot = [0, 0]) {
  const state = editorState(lines, at, at, [history()])
  const tr = updateLines(state, next)
  return tr ? state.apply(tr) : null
}

describe('updateLines', () => {
  it('sin cambios no hace nada', () => {
    expect(after([line('a'), line('b')], [line('a'), line('b')])).toBeNull()
    expect(after([line('a')], [])).toBeNull()
  })

  it('retoca solo lo que cambia dentro de la línea: el cursor se queda en su letra', () => {
    const next = after([line('a', 'Hola'), line('b', 'comprar pan')], [line('a', 'Hola a todos'), line('b', 'comprar pan y vino')], [1, 7])!
    expect(show(next)).toEqual(['body:Hola a todos', 'body:comprar pan y vino'])
    expect(cursor(next)).toEqual([1, 7])
  })

  it('repetir una letra no se la come', () => {
    expect(show(after([line('a', 'aa')], [line('a', 'aaa')])!)).toEqual(['body:aaa'])
    expect(show(after([line('a', 'aaa')], [line('a', 'aa')])!)).toEqual(['body:aa'])
  })

  it('añade y quita líneas sin mover el cursor de la suya', () => {
    const next = after([line('a'), line('b'), line('c')], [line('nueva'), line('b'), line('d'), line('c')], [1, 1])!
    expect(idsOf(next)).toEqual(['nueva', 'b', 'd', 'c'])
    expect(cursor(next)).toEqual([1, 1])
  })

  it('una línea que baja o sube llega a su sitio', () => {
    const three = [line('a'), line('b'), line('c')]
    const down = after(three, [line('b'), line('c'), line('a')], [1, 1])!
    expect(idsOf(down)).toEqual(['b', 'c', 'a'])
    expect(cursor(down)).toEqual([0, 1])
    expect(idsOf(after(three, [line('c'), line('a'), line('b')])!)).toEqual(['c', 'a', 'b'])
    expect(idsOf(after([...three, line('d')], [line('d'), line('c'), line('b'), line('a')])!)).toEqual(['d', 'c', 'b', 'a'])
  })

  it('cambia el tipo, la marca y los estilos', () => {
    const next = after([line('a', 'Pan')], [line('a', 'Pan', { kind: 'check', checked: true, indent: 1 })], [0, 2])!
    expect(show(next)).toEqual(['  check*:Pan'])
    expect(cursor(next)).toEqual([0, 2])
    const bold = after([line('a', 'Pan')], [line('a', 'Pan', { text: [['Pan', 'b']] })])!
    expect(bold.doc.firstChild!.firstChild!.marks).toHaveLength(1)
  })

  it('si no queda ninguna de las que había, las pone todas', () => {
    expect(idsOf(after([line('a')], [line('x'), line('y')])!)).toEqual(['x', 'y'])
  })

  it('lo de una versión más nueva entra y sale entero', () => {
    const table: NoteLine = { id: 't', kind: 'opaque', text: [], raw: { kind: 'table' } }
    expect(show(after([line('a'), line('t')], [line('a'), table])!)).toEqual(['body:a', 'opaque:'])
    expect(show(after([line('a'), table], [line('a'), line('t', 'Tabla')])!)).toEqual(['body:a', 'body:Tabla'])
  })

  it('deshacer quita lo de aquí, no lo que llegó', () => {
    let state = editorState([line('a', 'Hola')], [0, 4], [0, 4], [history()])
    state = state.apply(state.tr.insertText(' yo'))
    state = state.apply(updateLines(state, [line('a', 'Hola yo'), line('b', 'de otro')])!)
    expect(show(run(state, undo)!)).toEqual(['body:Hola', 'body:de otro'])
  })
})
