import { useMemo } from 'react'
import { pick } from '../../lib/i18n'
import { haptic } from '../../lib/platform/feedback'
import { useDispatch } from '../../state/StoreProvider'
import type { Note } from '../../types'
import { useToast } from '../ui/Toast'

const TEXT = {
  es: {
    removed: 'Nota eliminada',
    purged: (count: number) => (count === 1 ? 'Nota borrada del todo' : `${count} notas borradas del todo`),
    recovered: 'Nota recuperada',
    undo: 'Deshacer',
  },
  en: {
    removed: 'Note deleted',
    purged: (count: number) => (count === 1 ? 'Note deleted for good' : `${count} notes deleted for good`),
    recovered: 'Note recovered',
    undo: 'Undo',
  },
} as const

/** Las que se han borrado del todo desde aquí: si una estaba abierta al lado (en un ordenador), ya se ha dicho. */
const purgedHere = new Set<string>()

export const wasPurgedHere = (id: string): boolean => purgedHere.has(id)

export interface NoteActions {
  pin: (note: Note) => void
  /** A Eliminadas, 30 días. */
  remove: (note: Note) => void
  recover: (note: Note) => void
  /** Del todo. */
  purge: (notes: readonly Note[]) => void
}

/** Lo que se hace con una nota desde la lista o desde su menú. Todo se deshace desde el aviso. */
export function useNoteActions(): NoteActions {
  const dispatch = useDispatch()
  const toast = useToast()

  return useMemo<NoteActions>(
    () => ({
      pin: (note) => {
        haptic('selection')
        dispatch({ type: 'note/pin', id: note.id, pinned: !note.pinned })
      },
      remove: (note) => {
        const text = pick(TEXT)
        dispatch({ type: 'note/delete', id: note.id, now: Date.now() })
        haptic('warning')
        toast({ message: text.removed, actionLabel: text.undo, onAction: () => dispatch({ type: 'note/recover', id: note.id }) })
      },
      recover: (note) => {
        dispatch({ type: 'note/recover', id: note.id })
        haptic('success')
        toast({ message: pick(TEXT).recovered })
      },
      purge: (notes) => {
        const text = pick(TEXT)
        for (const { id } of notes) purgedHere.add(id)
        dispatch({ type: 'note/purge', ids: notes.map((note) => note.id) })
        haptic('warning')
        toast({
          message: text.purged(notes.length),
          actionLabel: text.undo,
          onAction: () =>
            notes.forEach((note) => {
              purgedHere.delete(note.id)
              dispatch({ type: 'note/restore', note })
            }),
        })
      },
    }),
    [dispatch, toast],
  )
}
