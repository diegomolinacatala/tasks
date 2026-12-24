import { describe, expect, test } from 'vitest'
import { parseBackup, serializeBackup } from '../lib/backup'
import { newLine } from '../lib/notes/model'
import type { AppState } from '../types'
import type { Action } from './actions'
import { emptyState, reducer } from './reducer'

const run = (state: AppState, ...actions: Action[]) => actions.reduce(reducer, state)
const task = (id: string): Action => ({ type: 'task/add', id, title: id, date: null, sectionId: null })
const note = (id: string): Action => ({ type: 'note/add', id, blocks: [newLine('title', id)], now: 1 })
const ids = (items: readonly { id: string }[]) => items.map((item) => item.id)

const now = run(
  emptyState(),
  task('mía'),
  note('nota'),
  { type: 'folder/add', id: 'carpeta', name: 'Recetas' },
  { type: 'routine/add', id: 'rutina', title: 'Creatina', days: [1], time: null },
  { type: 'place/add', id: 'casa', name: 'Casa' },
  { type: 'shopping/add', id: 'pan', name: 'Pan', now: 1 },
  { type: 'shopping/place', placeId: 'casa' },
)

/** Una copia hecha con una versión que aún no sabía de notas (ni de lo que se quite). */
function oldCopy(...unknown: string[]) {
  const file = JSON.parse(serializeBackup(run(emptyState(), task('de la copia')))) as { state: Record<string, unknown> }
  for (const part of unknown) delete file.state[part]
  return parseBackup(JSON.stringify(file))
}

describe('importar una copia', () => {
  test('sustituye lo que trae', () => {
    const { state, missing } = oldCopy()
    expect(missing).toEqual([])
    const next = run(now, { type: 'state/import', state, missing })
    expect(ids(next.tasks)).toEqual(['de la copia'])
    expect([next.notes, next.noteFolders, next.routines, next.places, next.shopping.items]).toEqual([[], [], [], [], []])
  })

  test('una de antes de las notas no las borra, ni la carpeta', () => {
    const { state, missing } = oldCopy('notes', 'noteFolders')
    expect(missing).toEqual(['notes'])
    const next = run(now, { type: 'state/import', state, missing })
    expect(ids(next.tasks)).toEqual(['de la copia'])
    expect(ids(next.notes)).toEqual(['nota'])
    expect(ids(next.noteFolders)).toEqual(['carpeta'])
    expect(next.routines).toEqual([])
  })

  test('una de las primeras deja también las rutinas, los lugares y la cesta', () => {
    const { state, missing } = oldCopy('notes', 'noteFolders', 'routines', 'places', 'shopping')
    const next = run(now, { type: 'state/import', state, missing })
    expect([ids(next.routines), ids(next.places), ids(next.shopping.items), next.shopping.placeId]).toEqual([['rutina'], ['casa'], ['pan'], 'casa'])
  })

  test('la cesta que se queda pierde su tienda si los lugares sí se sustituyen', () => {
    const { state, missing } = oldCopy('shopping')
    const next = run(now, { type: 'state/import', state, missing })
    expect([ids(next.shopping.items), next.shopping.placeId]).toEqual([['pan'], null])
  })
})

describe('deshacer', () => {
  test('vuelve lo de antes tal cual', () => {
    const { state, missing } = oldCopy()
    const imported = run(now, { type: 'state/import', state, missing })
    expect(run(imported, { type: 'state/restore', state: now, replaced: state })).toEqual(now)
    expect(run(now, { type: 'state/clear' }, { type: 'state/restore', state: now, replaced: null })).toEqual(now)
  })

  test('lo que ha llegado mientras de otro dispositivo se queda; lo de la copia se va', () => {
    const { state, missing } = oldCopy()
    const back = run(now, { type: 'state/import', state, missing }, task('de allí'), note('de allí'), { type: 'state/restore', state: now, replaced: state })
    expect(ids(back.tasks)).toEqual(['mía', 'de allí'])
    expect(ids(back.notes)).toEqual(['nota', 'de allí'])
  })
})
