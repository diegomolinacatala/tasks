import { describe, expect, test } from 'vitest'
import { blockText, newLine } from '../lib/notes/model'
import type { AppState, NoteLine } from '../types'
import type { Action } from './actions'
import { emptyState, reducer } from './reducer'

const run = (state: AppState, ...actions: Action[]) => actions.reduce(reducer, state)
const line = (id: string, text = id): NoteLine => ({ ...newLine('body', text), id })
const add = (id: string, extra: Partial<Extract<Action, { type: 'note/add' }>> = {}): Action => ({ type: 'note/add', id, blocks: [line('a'), line('b')], folderId: null, taskId: null, now: 10, ...extra })
const one = (state: AppState, id = 'n') => state.notes.find((note) => note.id === id)!
const folder: Action = { type: 'folder/add', id: 'f', name: 'Viajes' }

describe('note/add', () => {
  test('nace con su carpeta, su tarea y su hora', () => {
    const state = run(emptyState(), folder, add('n', { folderId: 'f', taskId: 't' }))
    expect(one(state)).toMatchObject({ folderId: 'f', taskId: 't', pinned: false, createdAt: 10, updatedAt: 10, deletedAt: null })
    expect(one(state).blocks.map(blockText)).toEqual(['a', 'b'])
  })

  test('sin nada escrito, o repetida, no se crea', () => {
    const state = run(emptyState(), add('n'))
    expect(reducer(state, add('n', { blocks: [line('x')] }))).toBe(state)
    expect(reducer(state, add('m', { blocks: [newLine('title')] }))).toBe(state)
  })

  test('una carpeta que no existe es ninguna', () => {
    expect(one(run(emptyState(), add('n', { folderId: 'nada' }))).folderId).toBeNull()
  })
})

describe('note/edit', () => {
  const state = run(emptyState(), add('n'))

  test('cambia lo escrito y la hora, sin tocar las demás líneas', () => {
    const next = run(state, { type: 'note/edit', id: 'n', blocks: [line('a', 'A'), line('b')], now: 20 })
    expect(one(next).blocks.map(blockText)).toEqual(['A', 'b'])
    expect(one(next).updatedAt).toBe(20)
    expect(one(next).blocks[1]).toBe(one(state).blocks[1])
  })

  test('lo mismo no cambia nada, ni la hora', () => {
    expect(reducer(state, { type: 'note/edit', id: 'n', blocks: [line('a'), line('b')], now: 20 })).toBe(state)
    expect(reducer(state, { type: 'note/edit', id: 'otra', blocks: [line('a')], now: 20 })).toBe(state)
  })

  test('lo que ha llegado de otro dispositivo y el editor aún no enseña no se pierde al guardar', () => {
    const base = one(state).blocks
    const arrived = run(state, { type: 'note/edit', id: 'n', blocks: [line('a'), line('b', 'cambiada allí'), line('c', 'nueva de allí')], now: 20 })
    const typed = [line('a', 'escrita aquí'), line('b')]
    // El teclado estaba a media palabra: lo recibido espera, y entre tanto salta el guardado.
    const saved = run(arrived, { type: 'note/edit', id: 'n', blocks: typed, base, writer: 'M4x', now: 30 })
    expect(one(saved).blocks.map(blockText)).toEqual(['escrita aquí', 'cambiada allí', 'nueva de allí'])
    // Y guardar otra vez lo mismo no cambia nada.
    expect(reducer(saved, { type: 'note/edit', id: 'n', blocks: typed, base, writer: 'M4x', now: 40 })).toBe(saved)
  })

  test('borrar una línea aquí mientras llega otra cosa la borra', () => {
    const base = one(state).blocks
    const arrived = run(state, { type: 'note/edit', id: 'n', blocks: [line('a', 'cambiada allí'), line('b')], now: 20 })
    const saved = run(arrived, { type: 'note/edit', id: 'n', blocks: [line('a')], base, writer: 'M4x', now: 30 })
    expect(one(saved).blocks.map(blockText)).toEqual(['cambiada allí'])
  })

  test('escribir en una eliminada la trae de vuelta', () => {
    const next = run(state, { type: 'note/delete', id: 'n', now: 15 }, { type: 'note/edit', id: 'n', blocks: [line('a', 'A')], now: 20 })
    expect(one(next).deletedAt).toBeNull()
  })
})

describe('eliminar, recuperar y borrar del todo', () => {
  const state = run(emptyState(), add('n'), add('m'))

  test('a Eliminadas y de vuelta', () => {
    const gone = run(state, { type: 'note/delete', id: 'n', now: 30 })
    expect(one(gone).deletedAt).toBe(30)
    // Volver a borrarla no le regala otros 30 días.
    expect(reducer(gone, { type: 'note/delete', id: 'n', now: 90 })).toBe(gone)
    expect(one(run(gone, { type: 'note/recover', id: 'n' })).deletedAt).toBeNull()
  })

  test('del todo, y deshacerlo', () => {
    const before = one(state)
    const gone = run(state, { type: 'note/purge', ids: ['n', 'fantasma'] })
    expect(gone.notes.map(({ id }) => id)).toEqual(['m'])
    expect(reducer(gone, { type: 'note/purge', ids: ['n'] })).toBe(gone)
    const back = run(gone, { type: 'note/restore', note: before })
    expect(one(back)).toBe(before)
    expect(reducer(back, { type: 'note/restore', note: before })).toBe(back)
  })
})

describe('fijar, mover y unir a una tarea', () => {
  const state = run(emptyState(), folder, add('n'))

  test('cambian la nota, no la hora en que se escribió', () => {
    const next = run(state, { type: 'note/pin', id: 'n', pinned: true }, { type: 'note/move', id: 'n', folderId: 'f' }, { type: 'note/link', id: 'n', taskId: 't' })
    expect(one(next)).toMatchObject({ pinned: true, folderId: 'f', taskId: 't', updatedAt: 10 })
  })

  test('lo que ya estaba así no cambia el estado', () => {
    expect(reducer(state, { type: 'note/pin', id: 'n', pinned: false })).toBe(state)
    expect(reducer(state, { type: 'note/move', id: 'n', folderId: 'fantasma' })).toBe(state)
    expect(reducer(state, { type: 'note/link', id: 'n', taskId: null })).toBe(state)
  })
})

describe('carpetas', () => {
  test('cada una detrás de la anterior, con su nombre limpio', () => {
    const state = run(emptyState(), folder, { type: 'folder/add', id: 'g', name: '  Mis  recetas ' }, { type: 'folder/add', id: 'h', name: '   ' }, folder)
    expect(state.noteFolders).toEqual([
      { id: 'f', name: 'Viajes', order: 0 },
      { id: 'g', name: 'Mis recetas', order: 1 },
    ])
  })

  test('cambiar el nombre', () => {
    const state = run(emptyState(), folder)
    expect(run(state, { type: 'folder/rename', id: 'f', name: 'Playa' }).noteFolders[0]!.name).toBe('Playa')
    expect(reducer(state, { type: 'folder/rename', id: 'f', name: ' ' })).toBe(state)
    expect(reducer(state, { type: 'folder/rename', id: 'f', name: 'Viajes' })).toBe(state)
  })

  test('borrarla deja sus notas sueltas; deshacerlo las devuelve, salvo la que ya se movió', () => {
    const state = run(emptyState(), folder, { type: 'folder/add', id: 'g', name: 'Casa' }, add('n', { folderId: 'f' }), add('m', { folderId: 'f' }))
    const [kept] = state.noteFolders
    const gone = run(state, { type: 'folder/remove', id: 'f' })
    expect(gone.notes.map(({ folderId }) => folderId)).toEqual([null, null])
    const back = run(gone, { type: 'note/move', id: 'm', folderId: 'g' }, { type: 'folder/restore', folder: kept!, noteIds: ['n', 'm'] })
    expect(back.noteFolders.map(({ id }) => id)).toEqual(['g', 'f'])
    expect(back.notes.map(({ folderId }) => folderId)).toEqual(['f', 'g'])
  })
})

describe('el resto de la app', () => {
  test('borrar una tarea no borra su nota', () => {
    const state = run(emptyState(), { type: 'task/add', id: 't', title: 'Reunión', date: null, sectionId: null }, add('n', { taskId: 't' }), { type: 'task/remove', id: 't' })
    expect(one(state).blocks).toHaveLength(2)
  })

  test('borrar todo se lleva también las notas y las carpetas', () => {
    const state = run(emptyState(), folder, add('n'), { type: 'state/clear' })
    expect(state.notes).toEqual([])
    expect(state.noteFolders).toEqual([])
  })
})
