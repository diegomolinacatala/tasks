import type { Note, NoteLine } from '../../types'
import { clip, oneLine } from '../clip'
import { fold } from '../normalize'
import { blockText, isListKind } from './model'

/** Las notas como texto: su título, el resumen de la lista, lo que se busca y lo que se comparte. */

const MAX_TITLE = 140
const MAX_SNIPPET = 160

export interface NoteSummary {
  /** La primera línea con texto; vacío si no hay ninguna. */
  title: string
  /** La línea que sigue al título, como en el iPhone. */
  snippet: string
  /** Todo el texto sin tildes ni mayúsculas, para buscar. */
  folded: string
}

const cache = new WeakMap<Note, NoteSummary>()

/** El título, el resumen y el texto para buscar. El estado es inmutable: cada nota se resume una sola vez. */
export function summaryOf(note: Note): NoteSummary {
  const known = cache.get(note)
  if (known) return known
  let title = ''
  let snippet = ''
  const lines: string[] = []
  for (const block of note.blocks) {
    const text = oneLine(blockText(block))
    if (!text) continue
    lines.push(text)
    if (!title) title = clip(text, MAX_TITLE)
    else if (!snippet) snippet = clip(text, MAX_SNIPPET)
  }
  const summary = { title, snippet, folded: fold(lines.join('\n')) }
  cache.set(note, summary)
  return summary
}

export const noteTitle = (note: Note): string => summaryOf(note).title

/**
 * El número de cada línea numerada (`null` en las demás). Cada nivel de sangría lleva su cuenta; una línea que no
 * es de lista la corta, y otra viñeta en el mismo nivel también.
 */
export function numberLabels(blocks: readonly Pick<NoteLine, 'kind' | 'indent'>[]): (number | null)[] {
  let counters: number[] = []
  return blocks.map((block) => {
    if (!isListKind(block.kind)) {
      counters = []
      return null
    }
    const level = block.indent ?? 0
    // Lo más sangrado vuelve a empezar la próxima vez que aparezca.
    const kept = Array.from({ length: level + 1 }, (_, index) => counters[index] ?? 0)
    const count = block.kind === 'number' ? kept[level]! + 1 : 0
    counters = kept.map((value, index) => (index === level ? count : value))
    return count || null
  })
}

const INDENT = '   '

/** La nota en texto corriente, para compartirla o copiarla: las viñetas y las casillas se escriben. */
export function plainText(blocks: readonly NoteLine[]): string {
  const numbers = numberLabels(blocks)
  return blocks
    .map((block, index) => {
      const text = blockText(block)
      const lead = INDENT.repeat(block.indent ?? 0)
      switch (block.kind) {
        case 'bullet':
          return `${lead}• ${text}`
        case 'dash':
          return `${lead}– ${text}`
        case 'number':
          return `${lead}${numbers[index]}. ${text}`
        case 'check':
          return `${lead}${block.checked ? '☑' : '☐'} ${text}`
        default:
          return `${lead}${text}`
      }
    })
    .join('\n')
    .trim()
}

/** Cómo va una lista de casillas: `2/5`; `null` si la nota no tiene. */
export function checkProgress(blocks: readonly NoteLine[]): { done: number; total: number } | null {
  const checks = blocks.filter((block) => block.kind === 'check' && blockText(block).trim())
  return checks.length ? { done: checks.filter((block) => block.checked).length, total: checks.length } : null
}
