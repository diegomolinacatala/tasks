import { suggestEmoji } from '../../lib/emoji'
import { createId } from '../../lib/id'
import { haptic } from '../../lib/platform/feedback'
import type { RoutineDraft } from '../../lib/repeat'
import { ALL_DAYS, MAX_ROUTINES, daysLabel, isoWeekday } from '../../lib/routines'
import { useCopy } from '../../state/LanguageProvider'
import { useAppState, useDispatch } from '../../state/StoreProvider'
import type { Task } from '../../types'
import { useToast } from '../ui/Toast'

const COPY = {
  es: {
    limit: (max: number) => `Ya hay ${max} rutinas: borra alguna para añadir otra.`,
    routine: (name: string) => `Rutina: ${name}`,
    undo: 'Deshacer',
  },
  en: {
    limit: (max: number) => `You already have ${max} routines: delete one to add another.`,
    routine: (name: string) => `Routine: ${name}`,
    undo: 'Undo',
  },
} as const

interface RoutineMakerOptions {
  /** Abre o cierra (`null`) el panel de una tarea y el de una rutina. */
  openTask: (id: string | null) => void
  openRoutine: (id: string | null) => void
}

interface RoutineMaker {
  /** `false` si no cabe (ya lo ha dicho un aviso): la barra conserva lo escrito. */
  addRoutine: (draft: RoutineDraft) => boolean
  makeRoutine: (task: Task) => void
}

/** Las rutinas que nacen fuera de su panel: lo escrito o dictado que se repite y "Convertir en rutina". */
export function useAddRoutines({ openTask, openRoutine }: RoutineMakerOptions): RoutineMaker {
  const { routines } = useAppState()
  const dispatch = useDispatch()
  const toast = useToast()
  const copy = useCopy(COPY)

  /** Al llegar al tope, se dice en vez de fingir que se ha creado. */
  const hasRoom = () => {
    if (routines.length < MAX_ROUTINES) return true
    toast({ message: copy.limit(MAX_ROUTINES) })
    return false
  }

  const addRoutine = (draft: RoutineDraft): boolean => {
    if (!hasRoom()) return false
    const id = createId()
    const emoji = suggestEmoji(draft.title)
    dispatch({ type: 'routine/add', id, title: draft.title, days: draft.days, time: draft.time, emoji })
    haptic('success')
    // Siempre Deshacer: si se leyó mal ("los lunes" por "el lunes"), la vuelta atrás está aquí mismo.
    toast({
      message: copy.routine(`${emoji ? `${emoji} ` : ''}${draft.title} · ${draft.label}`),
      actionLabel: copy.undo,
      onAction: () => dispatch({ type: 'routine/remove', id }),
    })
    return true
  }

  /**
   * Del panel de una tarea: pasa a ser una rutina (con su hora) y se abre para ajustarla. Una tarea de un
   * martes se repite los martes; sin día, cada día.
   */
  const makeRoutine = (task: Task) => {
    if (!hasRoom()) return
    const id = createId()
    const days = task.date ? [isoWeekday(task.date)] : [...ALL_DAYS]
    dispatch({ type: 'routine/add', id, title: task.title, days, time: task.time, emoji: suggestEmoji(task.title) })
    dispatch({ type: 'task/remove', id: task.id })
    haptic('success')
    openTask(null)
    openRoutine(id)
    toast({
      message: `${copy.routine(task.title)} · ${daysLabel(days).toLowerCase()}`,
      actionLabel: copy.undo,
      onAction: () => {
        // El panel abierto es el de la rutina que se va: se cierra y vuelve el de la tarea.
        openRoutine(null)
        dispatch({ type: 'routine/remove', id })
        dispatch({ type: 'task/restore', task })
        openTask(task.id)
      },
    })
  }

  return { addRoutine, makeRoutine }
}
