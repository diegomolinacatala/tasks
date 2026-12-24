import { afterEach, describe, expect, test } from 'vitest'
import type { Note } from '../../types'
import { toInstant } from '../date'
import { setLanguage } from '../i18n'
import { daysLeft, deletedNotes, expiredNotes, groupNotes, longStamp, noteDate, noteOfTask, notesIn, rangesOf, searchNotes, sortedFolders } from './list'
import { newLine, normalizeNote } from './model'

const TODAY = '2026-12-23'
const DAY = 86_400_000
const NOW = toInstant(TODAY, '18:00')

const note = (id: string, text: string | string[], extra: Partial<Note> = {}): Note => {
  const [title = '', ...rest] = typeof text === 'string' ? [text] : text
  return { ...normalizeNote({ id, blocks: [newLine('title', title), ...rest.map((line) => newLine('body', line))], createdAt: NOW, updatedAt: NOW })!, ...extra }
}
const ids = (notes: readonly Note[]) => notes.map(({ id }) => id)

afterEach(() => setLanguage('es'))

describe('qué se ve en cada carpeta', () => {
  const notes = [note('vieja', 'a', { updatedAt: NOW - DAY }), note('fuera', 'b', { folderId: 'f', updatedAt: NOW - 2 }), note('borrada', 'c', { deletedAt: NOW })]

  test('lo último escrito arriba y sin las eliminadas', () => {
    expect(ids(notesIn(notes, null))).toEqual(['fuera', 'vieja'])
    expect(ids(notesIn(notes, 'f'))).toEqual(['fuera'])
    expect(ids(deletedNotes(notes))).toEqual(['borrada'])
  })

  test('las carpetas, en su orden', () => {
    expect(sortedFolders([{ id: 'b', name: 'B', order: 1 }, { id: 'c', name: 'C', order: 0 }, { id: 'a', name: 'A', order: 1 }]).map(({ id }) => id)).toEqual(['c', 'a', 'b'])
  })

  test('la nota de una tarea, si no está eliminada', () => {
    const linked = note('n', 'x', { taskId: 't' })
    expect(noteOfTask([linked], 't')).toBe(linked)
    expect(noteOfTask([{ ...linked, deletedAt: NOW }], 't')).toBeNull()
    expect(noteOfTask([linked], 'otra')).toBeNull()
  })
})

describe('Eliminadas', () => {
  test('se quedan 30 días', () => {
    expect(daysLeft({ deletedAt: null }, NOW)).toBe(30)
    expect(daysLeft({ deletedAt: NOW }, NOW)).toBe(30)
    expect(daysLeft({ deletedAt: NOW - 29.5 * DAY }, NOW)).toBe(1)
    expect(expiredNotes([note('hoy', 'a', { deletedAt: NOW }), note('vieja', 'b', { deletedAt: NOW - 30 * DAY }), note('viva', 'c')], NOW)).toEqual(['vieja'])
  })
})

describe('groupNotes', () => {
  const ago = (days: number, extra: Partial<Note> = {}) => note(`hace${days}`, 'x', { updatedAt: NOW - days * DAY, ...extra })

  test('como en el iPhone: fijadas, hoy, ayer, 7 días, 30 días, meses y años', () => {
    const groups = groupNotes([ago(0), ago(1), ago(3), ago(20), ago(60), ago(400), ago(5, { pinned: true })], TODAY)
    expect(groups.map(({ label }) => label)).toEqual(['Fijadas', 'Hoy', 'Ayer', '7 días anteriores', '30 días anteriores', 'Octubre', '2025'])
  })

  test('una fecha futura (otro reloj) cuenta como hoy', () => {
    expect(groupNotes([ago(-3)], TODAY).map(({ key }) => key)).toEqual(['today'])
  })

  test('en inglés', () => {
    setLanguage('en')
    expect(groupNotes([ago(1, { pinned: true }), ago(1), ago(4)], TODAY).map(({ label }) => label)).toEqual(['Pinned', 'Yesterday', 'Previous 7 Days'])
  })
})

describe('las fechas', () => {
  test('la hora hoy, el día esta semana y la fecha después', () => {
    expect(noteDate(toInstant(TODAY, '09:05'), TODAY)).toBe('9:05')
    expect(noteDate(NOW - DAY, TODAY)).toBe('Ayer')
    expect(noteDate(NOW - 2 * DAY, TODAY)).toBe('Lunes')
    expect(noteDate(toInstant('2026-10-15', '10:00'), TODAY)).toBe('15/10/26')
    expect(longStamp(toInstant(TODAY, '19:40'))).toBe('23 de diciembre de 2026, 19:40')
  })

  test('en inglés, mes y día', () => {
    setLanguage('en')
    expect(noteDate(toInstant('2026-10-15', '10:00'), TODAY)).toBe('10/15/26')
    expect(longStamp(toInstant(TODAY, '19:40'))).toBe('December 23, 2026 at 7:40 PM')
  })
})

describe('buscar', () => {
  const lisboa = note('lisboa', ['Viaje a Lisboa', 'El vuelo sale a las 9:40', 'Pastéis de Belém recién hechos'], { updatedAt: NOW - DAY })
  const belen = note('belen', ['El belén de Sarita', 'Faltan los pastores'], { updatedAt: NOW - 2 * DAY })

  test('sin tildes ni mayúsculas, en el título antes que en el texto', () => {
    const hits = searchNotes([lisboa, belen], 'BELE')
    expect(hits.map((hit) => hit.note.id)).toEqual(['belen', 'lisboa'])
    expect(hits[1]!.snippet).toBe('Pastéis de Belém recién hechos')
    expect(hits[1]!.snippetRanges).toEqual([[11, 15]])
  })

  test('todas las palabras, en cualquier orden', () => {
    expect(searchNotes([lisboa, belen], 'vuelo viaje').map((hit) => hit.note.id)).toEqual(['lisboa'])
    expect(searchNotes([lisboa, belen], 'vuelo sarita')).toEqual([])
    expect(searchNotes([lisboa], '   ')).toEqual([])
  })

  test('las eliminadas no salen', () => {
    expect(searchNotes([{ ...lisboa, deletedAt: NOW }], 'lisboa')).toEqual([])
  })

  test('lo encontrado al final de una línea larga se enseña en su contexto', () => {
    const long = note('larga', ['Obra', `${'palabra '.repeat(40)}azulejos blancos`])
    const [hit] = searchNotes([long], 'azulejos')
    expect(hit!.snippet.startsWith('…')).toBe(true)
    expect(hit!.snippet).toContain('azulejos blancos')
    const [from, to] = hit!.snippetRanges[0]!
    expect(hit!.snippet.slice(from, to)).toBe('azulejos')
  })

  test('los tramos que se pisan son uno', () => {
    expect(rangesOf('Cena con Carlota', ['car', 'carlo', 'cena'])).toEqual([[0, 4], [9, 14]])
  })
})
