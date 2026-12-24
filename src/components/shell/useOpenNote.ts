import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { OPEN_NOTE_EVENT } from '../../lib/notes/open'
import type { OpenNote } from '../../lib/notes/open'
import { requestOpenTask } from '../task/rowActions'

interface OpenNoteState {
  note: OpenNote | null
  close: () => void
  /** Volver de la nota: a lo que hubiera debajo o al panel de la tarea desde el que se abrió. */
  back: () => void
}

/**
 * La nota abierta. Se pide desde cualquier sitio con `openNote` (la lista, una tarea, un acceso rápido) y se pinta en
 * el mismo toque: Safari solo saca el teclado si lo que se enfoca ya está en la pantalla.
 */
export function useOpenNote(beforeOpen: () => void): OpenNoteState {
  const [note, setNote] = useState<OpenNote | null>(null)
  const latest = useRef(beforeOpen)
  latest.current = beforeOpen
  const current = useRef(note)
  current.current = note

  useEffect(() => {
    const onOpen = (event: Event) => {
      const { detail } = event as CustomEvent<OpenNote>
      flushSync(() => {
        latest.current()
        setNote(detail)
      })
    }
    window.addEventListener(OPEN_NOTE_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_NOTE_EVENT, onOpen)
  }, [])

  const close = useCallback(() => setNote(null), [])
  const back = useCallback(() => {
    const from = current.current?.fromTask
    setNote(null)
    if (from) requestOpenTask(from)
  }, [])

  return { note, close, back }
}
