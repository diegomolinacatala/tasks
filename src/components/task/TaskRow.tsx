import type { CSSProperties } from 'react'
import { timeRange } from '../../lib/duration'
import { importanceScale } from '../../lib/importance'
import { periodTag } from '../../lib/period'
import { placeTriggerOf } from '../../lib/places'
import { nextReminderAt } from '../../lib/reminders'
import { useCurrentDay } from '../../hooks/useToday'
import { useCopy } from '../../state/LanguageProvider'
import type { Task } from '../../types'
import { IconBell, IconCheck, IconNote, IconPlace } from '../ui/Icons'
import { useHasNote } from './notedTasks'

const COPY = {
  es: {
    undone: (title: string) => `Marcar «${title}» como pendiente`,
    complete: (title: string) => `Completar «${title}»`,
  },
  en: {
    undone: (title: string) => `Mark “${title}” as pending`,
    complete: (title: string) => `Complete “${title}”`,
  },
} as const

interface TaskRowProps {
  task: Task
  meta?: string | null
  overdue?: boolean
  /** Importancia que se está eligiendo con el mando; si no, la de la tarea. */
  importance?: number
  onToggle?: () => void
  onOpen?: () => void
}

export function TaskRow({ task, meta, overdue = false, importance, onToggle, onOpen }: TaskRowProps) {
  const copy = useCopy(COPY)
  // Con duración, el tramo entero: `17:30–18:30`.
  const text = [meta, timeRange(task)].filter(Boolean).join(' · ')
  // Con plazo, hasta cuándo vale ("Hasta el viernes", "Último día"): lo único que la distingue de las demás.
  const today = useCurrentDay()
  const period = periodTag(task, today)
  const reminding = nextReminderAt(task, Date.now()) !== null
  const placed = task.done ? null : placeTriggerOf(task)
  const noted = useHasNote(task.id)
  // Lo hecho ya no pide atención: vuelve al tamaño normal (la importancia se conserva).
  const scale = task.done ? 0 : importanceScale(importance ?? task.importance)

  return (
    <div
      className={`row ${task.done ? 'is-done' : ''} ${overdue ? 'is-overdue' : ''}`}
      style={scale ? ({ '--imp': scale } as CSSProperties) : undefined}
    >
      <button
        type="button"
        className="row__check"
        aria-pressed={task.done}
        aria-label={task.done ? copy.undone(task.title) : copy.complete(task.title)}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={onToggle}
      >
        <IconCheck size={13} strokeWidth={2.5} />
      </button>
      <button type="button" className="row__main" onClick={onOpen}>
        <span className="row__title">
          <span className="row__text">{task.title}</span>
        </span>
        {(text || reminding || placed || noted || period) && (
          <span className="row__meta">
            {reminding && <IconBell size={11} strokeWidth={2} />}
            {placed && <IconPlace on={placed} size={11} strokeWidth={2} />}
            {noted && <IconNote size={11} strokeWidth={2} />}
            {period && <span className={`row__period ${period.last ? 'is-last' : ''}`}>{period.label}</span>}
            {period && text && <span aria-hidden="true">·</span>}
            {text}
          </span>
        )}
      </button>
    </div>
  )
}
