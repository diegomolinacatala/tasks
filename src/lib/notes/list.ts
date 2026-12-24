import type { IsoDate, Note, NoteFolder } from '../../types'
import { clip, oneLine } from '../clip'
import { addDays, capitalizeFirst, dayNameLong, dayNumber, diffDays, isoOfInstant, monthLong, nearLabel, shortTime, startOfMonth, timeOfInstant } from '../date'
import { language, pick } from '../i18n'
import { fold } from '../normalize'
import { compareText } from '../order'
import { TRASH_DAYS, blockText } from './model'
import { summaryOf } from './text'

/** La lista de notas: qué se ve en cada carpeta, cómo se agrupa por fechas y la búsqueda. */

const DAY_MS = 86_400_000

const LABELS = {
  es: { pinned: 'Fijadas', week: '7 días anteriores', month: '30 días anteriores' },
  en: { pinned: 'Pinned', week: 'Previous 7 Days', month: 'Previous 30 Days' },
} as const

/** Lo último escrito, arriba. */
export const byRecent = (a: Note, b: Note): number => b.updatedAt - a.updatedAt || compareText(a.id, b.id)

export const sortedFolders = (folders: readonly NoteFolder[]): NoteFolder[] =>
  [...folders].sort((a, b) => a.order - b.order || compareText(a.id, b.id))

/** Las de una carpeta (`null` = todas), sin las eliminadas, lo último escrito arriba. */
export const notesIn = (notes: readonly Note[], folderId: string | null): Note[] =>
  notes.filter((note) => note.deletedAt === null && (folderId === null || note.folderId === folderId)).sort(byRecent)

/** Las eliminadas, la última arriba. */
export const deletedNotes = (notes: readonly Note[]): Note[] =>
  notes.filter((note) => note.deletedAt !== null).sort((a, b) => b.deletedAt! - a.deletedAt! || compareText(a.id, b.id))

/** Días que le quedan en Eliminadas, de 30 a 0. */
export const daysLeft = (note: Pick<Note, 'deletedAt'>, now: number): number =>
  note.deletedAt === null ? TRASH_DAYS : Math.max(0, Math.ceil((note.deletedAt + TRASH_DAYS * DAY_MS - now) / DAY_MS))

/** Las que ya han cumplido sus 30 días: se borran del todo. */
export const expiredNotes = (notes: readonly Note[], now: number): string[] =>
  notes.filter((note) => note.deletedAt !== null && daysLeft(note, now) === 0).map((note) => note.id)

export interface NoteGroup {
  key: string
  label: string
  notes: Note[]
}

/** Entre un cambio y hoy: el grupo de la lista en el que cae. Una fecha futura (otro reloj) cuenta como hoy. */
function groupOf(day: IsoDate, today: IsoDate): { key: string; label: string } {
  const words = pick(LABELS)
  const ago = Math.max(0, diffDays(day, today))
  if (ago <= 1) return { key: ago === 0 ? 'today' : 'yesterday', label: nearLabel(ago === 0 ? today : day, today) ?? '' }
  if (ago <= 7) return { key: 'week', label: words.week }
  if (ago <= 30) return { key: 'month', label: words.month }
  const year = day.slice(0, 4)
  if (year === today.slice(0, 4)) return { key: day.slice(0, 7), label: capitalizeFirst(monthLong(startOfMonth(day))) }
  return { key: year, label: year }
}

/** Las notas ya ordenadas, repartidas como en el iPhone: fijadas, hoy, ayer, 7 días, 30 días, meses y años. */
export function groupNotes(notes: readonly Note[], today: IsoDate): NoteGroup[] {
  const groups = new Map<string, NoteGroup>()
  const put = (key: string, label: string, note: Note) => {
    const group = groups.get(key)
    if (group) group.notes.push(note)
    else groups.set(key, { key, label, notes: [note] })
  }
  for (const note of notes) if (note.pinned) put('pinned', pick(LABELS).pinned, note)
  for (const note of notes) {
    if (note.pinned) continue
    const { key, label } = groupOf(isoOfInstant(note.updatedAt), today)
    put(key, label, note)
  }
  return [...groups.values()]
}

/** `19:40` hoy, `Ayer`, `Martes` esta semana, `15/10/26` antes (`10/15/26` en inglés). */
export function noteDate(at: number, today: IsoDate): string {
  const day = isoOfInstant(at)
  const ago = diffDays(day, today)
  if (ago <= 0) return shortTime(timeOfInstant(at))
  if (ago === 1) return nearLabel(addDays(today, -1), today) ?? ''
  if (ago < 7) return capitalizeFirst(dayNameLong(day))
  const [year = '', month = '', date = ''] = day.split('-')
  const [d, m] = [String(Number(date)), String(Number(month))]
  return language() === 'en' ? `${m}/${d}/${year.slice(2)}` : `${d}/${m}/${year.slice(2)}`
}

/** `23 de diciembre de 2026, 19:40` · `December 23, 2026 at 7:40 PM`: encima de la nota abierta. */
export function longStamp(at: number): string {
  const day = isoOfInstant(at)
  const time = shortTime(timeOfInstant(at))
  const year = day.slice(0, 4)
  return language() === 'en' ? `${monthLong(day)} ${dayNumber(day)}, ${year} at ${time}` : `${dayNumber(day)} de ${monthLong(day)} de ${year}, ${time}`
}

/** La nota que acompaña a una tarea. Una eliminada no cuenta. */
export const noteOfTask = (notes: readonly Note[], taskId: string): Note | null =>
  notes.find((note) => note.taskId === taskId && note.deletedAt === null) ?? null

/** Tramos `[desde, hasta)` de un texto que casan con lo buscado. */
export type Ranges = readonly (readonly [number, number])[]

export interface NoteHit {
  note: Note
  title: string
  titleRanges: Ranges
  /** La línea donde aparece lo buscado o, si solo está en el título, el resumen de siempre. */
  snippet: string
  snippetRanges: Ranges
}

/** Cuánto se enseña antes de lo encontrado, para que se lea en su contexto. */
const LEAD_CHARS = 32
const WINDOW_CHARS = 140

const wordsOf = (query: string): string[] => [...new Set(fold(query).split(/\s+/).filter(Boolean))]

/** Dónde aparecen las palabras en un texto, sin solaparse. `fold` conserva las posiciones. */
export function rangesOf(text: string, words: readonly string[]): Ranges {
  const folded = fold(text)
  const found = words
    .flatMap((word) => {
      const hits: [number, number][] = []
      for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + word.length)) hits.push([at, at + word.length])
      return hits
    })
    .sort((a, b) => a[0] - b[0] || b[1] - a[1])
  return found.reduce<[number, number][]>((acc, [from, to]) => {
    const last = acc[acc.length - 1]
    if (last && from <= last[1]) return to > last[1] ? [...acc.slice(0, -1), [last[0], to]] : acc
    return [...acc, [from, to]]
  }, [])
}

function snippetFor(note: Note, words: readonly string[]): string {
  const { title, snippet } = summaryOf(note)
  let isTitle = true
  for (const block of note.blocks) {
    const text = oneLine(blockText(block))
    if (!text) continue
    if (isTitle) {
      isTitle = false
      // Una primera línea larguísima se corta en el título: lo buscado puede estar más allá.
      if (text.length <= title.length) continue
    }
    const folded = fold(text)
    const at = words.reduce((min, word) => {
      const index = folded.indexOf(word)
      return index >= 0 && index < min ? index : min
    }, Infinity)
    if (at === Infinity) continue
    const start = at > LEAD_CHARS ? text.lastIndexOf(' ', at - LEAD_CHARS / 2) + 1 : 0
    return `${start > 0 ? '…' : ''}${clip(text.slice(start), WINDOW_CHARS)}`
  }
  return snippet
}

/**
 * Las notas que contienen todas las palabras, sin mirar tildes ni mayúsculas: primero las que las llevan en el
 * título y, a igualdad, las últimas escritas.
 */
export function searchNotes(notes: readonly Note[], query: string): NoteHit[] {
  const words = wordsOf(query)
  if (!words.length) return []
  const inTitle = (note: Note) => {
    const title = fold(summaryOf(note).title)
    return words.every((word) => title.includes(word))
  }
  return notes
    .filter((note) => note.deletedAt === null && words.every((word) => summaryOf(note).folded.includes(word)))
    .map((note) => ({ note, rank: inTitle(note) ? 0 : 1 }))
    .sort((a, b) => a.rank - b.rank || byRecent(a.note, b.note))
    .map(({ note }) => {
      const { title } = summaryOf(note)
      const snippet = snippetFor(note, words)
      return { note, title, titleRanges: rangesOf(title, words), snippet, snippetRanges: rangesOf(snippet, words) }
    })
}
