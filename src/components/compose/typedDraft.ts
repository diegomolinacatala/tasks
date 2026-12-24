import type { ComposeTarget } from '../../lib/compose'
import type { ParsedTask } from '../../lib/parse'
import type { TaskDraft } from '../../types'

/**
 * La tarea de lo escrito en la barra, con todo lo que se ha entendido. Lo que no dice día va al destino elegido, y
 * la sección (el + de una sección) solo cuenta si acaba teniendo día.
 */
export function typedDraft(parsed: ParsedTask, target: ComposeTarget | undefined): TaskDraft {
  const { label: _label, ...understood } = parsed
  const date = parsed.date ?? target?.date ?? null
  return { ...understood, date, ...(date && target?.sectionId ? { sectionId: target.sectionId } : {}) }
}
