import { undo } from 'prosemirror-history'
import type { EditorState, Transaction } from 'prosemirror-state'
import type { DecorationSet } from 'prosemirror-view'
import { describe, expect, it, vi } from 'vitest'
import type { NoteBlockKind, NoteLine } from '../../../types'
import { MAX_NOTE_CHARS, newLine } from '../model'
import { splitLine } from './commands'
import { charsIn, notePlugins } from './plugins'
import { updateLines } from './remote'
import { lineAttrs, lineType } from './schema'
import { editorState, idsOf, run, show } from './testing'
import type { Spot } from './testing'

const line = (kind: NoteBlockKind, text: string, extra: Partial<NoteLine> = {}): NoteLine => ({ ...newLine(kind, text), id: text || kind, ...extra })

function setup(lines: NoteLine[], at: Spot = [0, 0], onLimit = vi.fn()) {
  return { state: editorState(lines, at, at, notePlugins({ placeholder: 'Título', onLimit })), onLimit }
}

/** Lo que se ve y no se guarda, como `atributo=valor`. */
function decorations(state: EditorState): string[] {
  return state.plugins.flatMap((plugin) => {
    const set = plugin.props.decorations?.call(plugin, state) as DecorationSet | null | undefined
    return (set?.find() ?? []).map((found) => {
      const { attrs } = (found as unknown as { type: { attrs: Record<string, string> } }).type
      return attrs.href ? `${state.doc.textBetween(found.from, found.to)}=${attrs.href}` : (attrs['data-number'] ?? `¿${attrs['data-placeholder']}?`)
    })
  })
}

/** Lo que hace el editor con cada tecla: preguntar a las reglas de escritura y, si no la quieren, escribirla. */
function type(state: EditorState, text: string): EditorState {
  return [...text].reduce((current, letter) => {
    let next: Transaction | null = null
    const { from, to } = current.selection
    const view = { state: current, composing: false, dispatch: (tr: Transaction) => (next = tr) }
    const taken = current.plugins.some((plugin) => {
      const handle = plugin.props.handleTextInput as ((view: unknown, from: number, to: number, text: string) => boolean) | undefined
      return handle?.call(plugin, view, from, to, letter)
    })
    return current.apply(taken && next ? next : current.tr.insertText(letter))
  }, state)
}

describe('ids', () => {
  it('ninguna línea se queda sin id ni con el de otra', () => {
    const { state } = setup([line('body', 'a')], [0, 1])
    const twice = state.apply(state.tr.insert(state.doc.content.size, [lineType.create(lineAttrs({ id: 'a' })), lineType.create()]))
    const ids = idsOf(twice)
    expect(ids[0]).toBe('a')
    expect(new Set(ids).size).toBe(3)
    expect(ids.every(Boolean)).toBe(true)
  })

  it('deshacer devuelve la misma línea', () => {
    const { state } = setup([line('body', 'a'), line('body', 'b')], [1, 1])
    const without = state.apply(state.tr.delete(0, 3))
    expect(idsOf(without)).toEqual(['b'])
    expect(idsOf(run(without, undo)!)).toEqual(['a', 'b'])
  })
})

describe('al escribir', () => {
  it.each([
    ['- ', 'dash:'],
    ['* ', 'bullet:'],
    ['1. ', 'number:'],
    ['[] ', 'check:'],
    ['[ ] ', 'check:'],
    ['2. ', 'body:2. '],
  ])('«%s» al principio', (typed, expected) => {
    expect(show(type(setup([line('body', '')]).state, typed))).toEqual([expected])
  })

  it('en medio de una línea o en un título, no', () => {
    expect(show(type(setup([line('body', 'a')], [0, 1]).state, '- '))).toEqual(['body:a- '])
    expect(show(type(setup([line('title', '')]).state, '- '))).toEqual(['title:- '])
  })
})

describe('lo que se ve y no se guarda', () => {
  it('numera las listas y las direcciones se ven como enlaces', () => {
    const { state } = setup([line('number', 'Uno'), line('number', 'Dos'), line('body', 'en www.renfe.com')], [1, 3])
    expect(decorations(state)).toEqual(['1.', '2.', 'www.renfe.com=https://www.renfe.com'])
    expect(decorations(run(state, splitLine)!)).toEqual(['1.', '2.', '3.', 'www.renfe.com=https://www.renfe.com'])
  })

  it('una nota sin nada escrito enseña su pista', () => {
    const { state } = setup([line('title', '')])
    expect(decorations(state)).toEqual(['¿Título?'])
    expect(decorations(state.apply(state.tr.insertText('H')))).toEqual([])
  })

  it('el código no lleva enlaces', () => {
    expect(decorations(setup([line('mono', 'https://tasks.app')]).state)).toEqual([])
  })
})

describe('lo que cabe', () => {
  it('no deja pasar del tope, pero sí recortar', () => {
    const { state, onLimit } = setup([line('body', 'a'.repeat(MAX_NOTE_CHARS), { id: 'x' })], [0, 0])
    expect(charsIn(state.doc)).toBe(MAX_NOTE_CHARS)
    expect(charsIn(state.apply(state.tr.insertText('b')).doc)).toBe(MAX_NOTE_CHARS)
    expect(onLimit).toHaveBeenCalledOnce()
    expect(charsIn(state.apply(state.tr.delete(1, 3)).doc)).toBe(MAX_NOTE_CHARS - 2)
  })

  it('lo que llega de otro dispositivo entra siempre', () => {
    const { state, onLimit } = setup([line('body', 'a'.repeat(MAX_NOTE_CHARS), { id: 'x' })])
    const longer = state.apply(updateLines(state, [line('body', 'a'.repeat(MAX_NOTE_CHARS + 5), { id: 'x' })])!)
    expect(charsIn(longer.doc)).toBe(MAX_NOTE_CHARS + 5)
    expect(onLimit).not.toHaveBeenCalled()
  })
})
