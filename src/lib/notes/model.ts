import type { Note, NoteBlock, NoteBlockKind, NoteFolder, NoteLine, NoteSpan } from '../../types'
import { oneLine } from '../clip'
import { createId } from '../id'
import { compareText } from '../order'
import { assignPositions, isPosition } from './position'
import type { PlacedLine } from './position'

/**
 * Notas: texto con formato en líneas (párrafos, títulos, listas, casillas). Cada línea tiene su id y su sitio, y es lo
 * que se sincroniza: dos dispositivos que tocan líneas distintas de la misma nota conservan los dos cambios. Aquí no
 * hay HTML en ninguna parte: ni al guardar ni al leer lo de otro dispositivo.
 */

/** Las marcas de un trozo, en el orden en que se guardan. */
export const NOTE_MARKS = 'biush'
export const MAX_INDENT = 6
/** Lo que cabe en una nota: de sobra para un capítulo, y sigue cabiendo en un envío cifrado. */
export const MAX_NOTE_CHARS = 100_000
export const MAX_NOTE_LINES = 4000
export const MAX_NOTES = 5000
export const MAX_FOLDERS = 50
export const MAX_FOLDER_NAME = 40
/** Cuánto se queda una nota en Eliminadas, como en el iPhone. */
export const TRASH_DAYS = 30
const MAX_HREF = 2000
/** Una línea recibida sin un sitio válido va detrás de todo. */
const LAST_POSITION = 'z'

const KINDS: ReadonlySet<string> = new Set<NoteBlockKind>([
  'title',
  'heading',
  'subheading',
  'body',
  'mono',
  'quote',
  'bullet',
  'dash',
  'number',
  'check',
])

const LIST_KINDS: ReadonlySet<NoteBlockKind> = new Set<NoteBlockKind>(['bullet', 'dash', 'number', 'check'])

/** Lleva viñeta, número o casilla. */
export const isListKind = (kind: NoteBlockKind): boolean => LIST_KINDS.has(kind)

/** Solo las listas y el texto corriente se sangran. */
export const canIndent = (kind: NoteBlockKind): boolean => kind === 'body' || isListKind(kind)

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const SAFE_HREF = /^(?:https?:\/\/|mailto:|tel:)\S+$/i

/** Una dirección que se puede abrir al tocarla; nunca `javascript:` ni otros esquemas. */
export function cleanHref(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const href = raw.trim()
  return href.length <= MAX_HREF && SAFE_HREF.test(href) ? href : null
}

const cleanMarks = (raw: unknown): string =>
  typeof raw === 'string' ? [...NOTE_MARKS].filter((mark) => raw.includes(mark)).join('') : ''

/** El texto de una línea no lleva saltos: cada salto es otra línea. */
const cleanText = (raw: unknown): string =>
  typeof raw === 'string' ? raw.replace(/[\r\n\u2028\u2029]+/g, ' ').replace(/\u0000/g, '') : ''

export interface SpanParts {
  text: string
  marks: string
  href: string | null
}

export function spanParts(span: NoteSpan): SpanParts {
  if (typeof span === 'string') return { text: span, marks: '', href: null }
  return { text: span[0], marks: span[1], href: span[2] ?? null }
}

const makeSpan = ({ text, marks, href }: SpanParts): NoteSpan => (href ? [text, marks, href] : marks ? [text, marks] : text)

/** Los trozos de una línea en su forma única: sin vacíos y con los vecinos de igual formato unidos. */
export function cleanSpans(raw: unknown): readonly NoteSpan[] {
  if (!Array.isArray(raw)) return []
  const parts: SpanParts[] = []
  for (const item of raw as unknown[]) {
    const [text, marks, href] = Array.isArray(item) ? (item as unknown[]) : [item, '', null]
    const next: SpanParts = { text: cleanText(text), marks: cleanMarks(marks), href: cleanHref(href) }
    if (!next.text) continue
    const last = parts[parts.length - 1]
    if (last && last.marks === next.marks && last.href === next.href) parts[parts.length - 1] = { ...last, text: last.text + next.text }
    else parts.push(next)
  }
  return parts.map(makeSpan)
}

export const blockText = (block: Pick<NoteLine, 'text'>): string =>
  block.text.length === 1 && typeof block.text[0] === 'string' ? block.text[0] : block.text.map((span) => spanParts(span).text).join('')

export const newLine = (kind: NoteBlockKind = 'body', text: readonly NoteSpan[] | string = []): NoteLine => ({
  id: createId(),
  kind,
  text: typeof text === 'string' ? (text ? [text] : []) : text,
})

const cleanIndent = (raw: unknown): number =>
  typeof raw === 'number' && Number.isFinite(raw) ? Math.min(MAX_INDENT, Math.max(0, Math.round(raw))) : 0

/**
 * Una línea saneada desde datos externos. Un tipo que esta versión no conoce se conserva entero (`opaque`): si otro
 * dispositivo ya lo entiende, no se le estropea.
 */
export function normalizeLine(raw: unknown): NoteLine | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || !raw.id) return null
  const { id } = raw
  // Lo que otra versión guardó sin entender: puede que esta ya sepa qué es.
  if (raw.kind === 'opaque') {
    if (!isObject(raw.raw) || raw.raw.kind === 'opaque') return null
    return normalizeLine({ ...raw.raw, id })
  }
  if (typeof raw.kind !== 'string') return null
  if (!KINDS.has(raw.kind)) {
    const { id: _id, pos: _pos, ...rest } = raw
    return { id, kind: 'opaque', text: [], raw: rest }
  }
  const kind = raw.kind as NoteBlockKind
  const indent = canIndent(kind) ? cleanIndent(raw.indent) : 0
  return {
    id,
    kind,
    text: cleanSpans(raw.text),
    ...(indent ? { indent } : {}),
    ...(kind === 'check' && raw.checked === true ? { checked: true } : {}),
  }
}

const withPosition = (line: NoteLine, pos: string): NoteBlock => ({ ...line, pos })

/** Las líneas de una lista ya en su orden; la que no trae sitio (o lo trae mal) recibe uno. */
export function normalizeBlocks(raw: unknown): NoteBlock[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const lines: NoteLine[] = []
  const spots: PlacedLine[] = []
  for (const item of raw as unknown[]) {
    const line = normalizeLine(item)
    if (!line || seen.has(line.id)) continue
    seen.add(line.id)
    lines.push(line)
    const { pos } = item as { pos?: unknown }
    spots.push({ id: line.id, pos: isPosition(pos) ? pos : null })
  }
  const positions = assignPositions(spots)
  return lines.map((line, index) => withPosition(line, positions[index]!))
}

/** Una línea que llega de otro dispositivo, con su sitio. */
export function receivedBlock(id: string, raw: unknown): NoteBlock | null {
  if (!isObject(raw)) return null
  const line = normalizeLine({ ...raw, id })
  return line && withPosition(line, isPosition(raw.pos) ? raw.pos : LAST_POSITION)
}

/** El orden de las líneas: por su sitio; dos añadidas a la vez en el mismo, igual en todos los dispositivos. */
export const byPosition = (a: NoteBlock, b: NoteBlock): number => compareText(a.pos, b.pos) || compareText(a.id, b.id)

const instant = (raw: unknown, fallback: number): number => (typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback)
const idOrNull = (raw: unknown): string | null => (typeof raw === 'string' && raw ? raw : null)

/** Lo de una nota que no son sus líneas, saneado. */
export function normalizeNoteMeta(raw: Readonly<Record<string, unknown>>): Omit<Note, 'id' | 'blocks'> {
  const createdAt = instant(raw.createdAt, 0)
  return {
    folderId: idOrNull(raw.folderId),
    pinned: raw.pinned === true,
    taskId: idOrNull(raw.taskId),
    createdAt,
    updatedAt: instant(raw.updatedAt, createdAt),
    deletedAt: typeof raw.deletedAt === 'number' && Number.isFinite(raw.deletedAt) ? raw.deletedAt : null,
  }
}

/** Una nota saneada; `null` si no es una nota o no le queda ninguna línea. */
export function normalizeNote(raw: unknown): Note | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || !raw.id) return null
  const blocks = normalizeBlocks(raw.blocks)
  return blocks.length ? { id: raw.id, blocks, ...normalizeNoteMeta(raw) } : null
}

export const cleanFolderName = (raw: unknown): string =>
  typeof raw === 'string' ? oneLine(raw, MAX_FOLDER_NAME) : ''

export function normalizeFolder(raw: unknown): NoteFolder | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || !raw.id) return null
  const name = cleanFolderName(raw.name)
  return name ? { id: raw.id, name, order: instant(raw.order, 0) } : null
}

/** Sin ids repetidos. */
function unique<T extends { id: string }>(items: readonly (T | null)[]): T[] {
  const seen = new Set<string>()
  return items.filter((item): item is T => {
    if (!item || seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

/**
 * Las copias anteriores a las notas no las traen. Una nota conserva su carpeta aunque no exista (puede llegar después,
 * de otro dispositivo): mientras tanto se ve entre todas.
 */
export function normalizeNotes(rawNotes: unknown, rawFolders: unknown): { notes: Note[]; noteFolders: NoteFolder[] } {
  return {
    notes: unique(Array.isArray(rawNotes) ? (rawNotes as unknown[]).map(normalizeNote) : []),
    noteFolders: unique(Array.isArray(rawFolders) ? (rawFolders as unknown[]).map(normalizeFolder) : []),
  }
}

/** Sin nada escrito (solo líneas en blanco): al salir de ella no se guarda. */
export const isBlank = (blocks: readonly NoteLine[]): boolean =>
  blocks.every((block) => block.kind !== 'opaque' && blockText(block).trim() === '')

const sameSpan = (a: NoteSpan, b: NoteSpan): boolean => {
  if (a === b) return true
  const [left, right] = [spanParts(a), spanParts(b)]
  return left.text === right.text && left.marks === right.marks && left.href === right.href
}

/** El mismo contenido (sin mirar el sitio). Lo de una versión más nueva no se edita: misma id, misma línea. */
export const sameLine = (a: NoteLine, b: NoteLine): boolean =>
  a === b ||
  (a.id === b.id &&
    a.kind === b.kind &&
    (a.indent ?? 0) === (b.indent ?? 0) &&
    (a.checked ?? false) === (b.checked ?? false) &&
    a.text.length === b.text.length &&
    a.text.every((span, index) => sameSpan(span, b.text[index]!)))

/**
 * Lo que devuelve el editor hecho líneas de la nota: cada una con el sitio que tenía (o uno nuevo si acaba de nacer o
 * se ha movido) y el mismo objeto de antes si no ha cambiado; `previous` si son todas las mismas. Así guardar una nota
 * larga solo sella lo que se ha tocado. `writer`: ver `assignPositions`.
 */
export function reuseBlocks(previous: readonly NoteBlock[], next: readonly NoteLine[], writer?: string): readonly NoteBlock[] {
  const byId = new Map(previous.map((block) => [block.id, block]))
  const positions = assignPositions(
    next.map(({ id }) => ({ id, pos: byId.get(id)?.pos ?? null })),
    writer,
  )
  const merged = next.map((line, index) => {
    const old = byId.get(line.id)
    const pos = positions[index]!
    if (old && sameLine(old, line)) return old.pos === pos ? old : { ...old, pos }
    return withPosition(line, pos)
  })
  const same = merged.length === previous.length && merged.every((block, index) => block === previous[index])
  return same ? previous : merged
}
