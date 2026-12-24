import { describe, expect, it } from 'vitest'
import type { NoteBlock, NoteLine } from '../../types'
import { mergeBlocks } from './merge'
import { blockText, newLine, normalizeBlocks, reuseBlocks } from './model'

const line = (id: string, text = id, extra: Partial<NoteLine> = {}): NoteLine => ({ ...newLine('body', text), id, ...extra })
const base = normalizeBlocks([line('a'), line('b'), line('c')])
/** Lo mismo que hace la nota guardada al recibir lo escrito en otro sitio. */
const edited = (next: NoteLine[]): NoteBlock[] => [...reuseBlocks(base, next)]
const texts = (blocks: readonly NoteBlock[]) => blocks.map(blockText)

describe('mergeBlocks', () => {
  it('sin nada a medias aquí, vale lo que llega', () => {
    const remote = edited([line('a', 'A'), line('b'), line('c')])
    expect(mergeBlocks(base, base, remote)).toBe(remote)
  })

  it('cada línea se queda con el cambio de quien la tocó; si los dos, con lo de aquí', () => {
    const local = [line('a', 'aquí'), line('b', 'aquí'), line('c')]
    const remote = edited([line('a'), line('b', 'allí'), line('c', 'allí')])
    expect(texts(mergeBlocks(base, local, remote))).toEqual(['aquí', 'aquí', 'allí'])
  })

  it('las líneas nuevas de los dos se conservan, cada una en su sitio', () => {
    const local = [line('a'), line('mía'), line('b'), line('c')]
    const remote = edited([line('a'), line('b'), line('suya'), line('c')])
    expect(texts(mergeBlocks(base, local, remote))).toEqual(['a', 'mía', 'b', 'suya', 'c'])
  })

  it('lo borrado en un sitio desaparece, salvo que el otro lo haya cambiado', () => {
    expect(texts(mergeBlocks(base, [line('a'), line('c')], edited([line('a'), line('b'), line('c', 'C')])))).toEqual(['a', 'C'])
    expect(texts(mergeBlocks(base, [line('a'), line('c')], edited([line('a'), line('b', 'B'), line('c')])))).toEqual(['a', 'B', 'c'])
    expect(texts(mergeBlocks(base, [line('a', 'A'), line('b'), line('c')], edited([line('b')])))).toEqual(['A', 'b'])
  })

  it('una línea movida aquí se queda donde se puso, con lo que cambió allí', () => {
    const merged = mergeBlocks(base, [line('c'), line('a'), line('b')], edited([line('a'), line('b'), line('c', 'C')]))
    expect(texts(merged)).toEqual(['C', 'a', 'b'])
  })

  it('los dos dispositivos llegan a lo mismo al cruzar lo suyo', () => {
    const mine = [line('a', 'A'), line('x'), line('c')]
    const theirs = [line('a'), line('b'), line('c'), line('y')]
    const here = mergeBlocks(base, mine, edited(theirs))
    const there = mergeBlocks(base, theirs, edited(mine))
    expect(here).toEqual(there)
    expect(texts(here)).toEqual(['A', 'x', 'c', 'y'])
  })
})
