import type { Note, NoteBlock } from '../../types'
import type { Fields } from './records'
import { byPosition, normalizeNoteMeta, receivedBlock } from '../notes/model'

/**
 * Una nota como registro (`n:<id>`): sus datos y un campo por línea (`b:<id>`), con su sitio dentro. Así dos
 * dispositivos que escriben en líneas distintas no se pisan, y mover o borrar una no toca a las demás.
 */
const LINE = 'b:'

const noteCache = new WeakMap<Note, Fields>()
const lineCache = new WeakMap<NoteBlock, Fields>()
/** De vuelta: el campo de una línea que ya estaba da el mismo objeto, y la nota solo rehace lo que cambia. */
const lineOf = new WeakMap<Fields, NoteBlock>()

function lineFields(block: NoteBlock): Fields {
  const known = lineCache.get(block)
  if (known) return known
  const { id: _id, raw, ...rest } = block
  // Lo de una versión más nueva viaja tal como llegó.
  const fields: Fields = raw ? { ...raw, pos: block.pos } : rest
  lineCache.set(block, fields)
  lineOf.set(fields, block)
  return fields
}

export function noteFields(note: Note): Fields {
  const known = noteCache.get(note)
  if (known) return known
  const { id: _id, blocks, ...meta } = note
  const fields: Record<string, unknown> = { ...meta }
  for (const block of blocks) fields[`${LINE}${block.id}`] = lineFields(block)
  noteCache.set(note, fields)
  return fields
}

/** Lo que queda de una nota si en cada dispositivo se borró lo que había dejado el otro: una línea en blanco. */
const BLANK_LINE: NoteBlock = { id: 'blank', pos: 'V', kind: 'body', text: [] }

/** La nota de un registro, con las líneas en su sitio. */
export function noteFromFields(id: string, fields: Fields): Note {
  const blocks: NoteBlock[] = []
  for (const [field, value] of Object.entries(fields)) {
    if (!field.startsWith(LINE) || value === null || typeof value !== 'object') continue
    const block = lineOf.get(value as Fields) ?? receivedBlock(field.slice(LINE.length), value)
    if (block) blocks.push(block)
  }
  return { id, blocks: blocks.length ? blocks.sort(byPosition) : [BLANK_LINE], ...normalizeNoteMeta(fields) }
}
