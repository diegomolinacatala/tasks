import { createContext, useContext, useMemo } from 'react'
import type { ReactNode } from 'react'
import { useAppState } from '../../state/StoreProvider'

const NotedTasksContext = createContext<ReadonlySet<string>>(new Set())

/**
 * Qué tareas llevan una nota, para las filas memorizadas: el conjunto solo cambia si cambia cuáles son, así que escribir
 * en una nota no repinta ninguna fila.
 */
export function NotedTasksProvider({ children }: { children: ReactNode }) {
  const { notes } = useAppState()
  const ids = useMemo(() => notes.flatMap((note) => (note.taskId && note.deletedAt === null ? [note.taskId] : [])).sort().join(' '), [notes])
  const noted = useMemo(() => new Set(ids ? ids.split(' ') : []), [ids])
  return <NotedTasksContext.Provider value={noted}>{children}</NotedTasksContext.Provider>
}

export const useHasNote = (taskId: string): boolean => useContext(NotedTasksContext).has(taskId)
