import { OVERDUE } from '../dnd/ids'

/** El tablero de un día: lo atrasado (solo hoy), la raíz y cada sección, con sus tareas en orden. */
export type Columns = Record<string, string[]>

export const findColumn = (columns: Columns, taskId: string): string | null =>
  Object.keys(columns).find((key) => columns[key]?.includes(taskId)) ?? null

/**
 * Si al soltarla la tarea acaba en otro sitio del que salió. Lo atrasado no recibe nada: sus tareas conservan
 * su fecha hasta que se llevan a otro bloque.
 */
export function hasMoved(before: Columns, after: Columns, taskId: string): boolean {
  const column = findColumn(after, taskId)
  if (column === null || column === OVERDUE) return false
  return before[column]?.indexOf(taskId) !== after[column]?.indexOf(taskId)
}
