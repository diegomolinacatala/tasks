import { createId } from '../id'

/** Abrir una nota desde cualquier sitio (la lista, el panel de una tarea, un acceso rápido): la enseña `App`. */

export interface NoteRequest {
  /** La que se abre; sin ella, una nueva. */
  id?: string
  /** Para una nueva: su carpeta, la tarea a la que acompaña y la primera línea ya escrita. */
  folderId?: string | null
  taskId?: string | null
  title?: string
  /** Desde el panel de qué tarea se abre: al volver de la nota, el panel sigue donde estaba. */
  fromTask?: string
}

export interface OpenNote {
  /** Una nueva ya sabe el id que tendrá; no existe hasta que se escribe algo en ella. */
  id: string
  isNew: boolean
  folderId: string | null
  taskId: string | null
  title: string
  fromTask: string | null
}

export const OPEN_NOTE_EVENT = 'tasks:open-note'

export function openNote(request: NoteRequest = {}): void {
  const detail: OpenNote = {
    id: request.id ?? createId(),
    isNew: request.id === undefined,
    folderId: request.folderId ?? null,
    taskId: request.taskId ?? null,
    title: request.title ?? '',
    fromTask: request.fromTask ?? null,
  }
  window.dispatchEvent(new CustomEvent<OpenNote>(OPEN_NOTE_EVENT, { detail }))
}
