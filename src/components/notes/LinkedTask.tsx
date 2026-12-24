import { relativeLabel, shortTime } from '../../lib/date'
import { periodLabel } from '../../lib/period'
import { capitalize } from '../../lib/title'
import { useCurrentDay } from '../../hooks/useToday'
import { useCopy } from '../../state/LanguageProvider'
import type { Task } from '../../types'
import { requestOpenTask, useRowActions } from '../task/rowActions'
import { IconCheck } from '../ui/Icons'

const COPY = {
  es: { done: 'Tachar la tarea', undone: 'Quitar la marca', open: 'Abrir la tarea', noDate: 'Bandeja' },
  en: { done: 'Check off the task', undone: 'Uncheck the task', open: 'Open the task', noDate: 'Inbox' },
} as const

/** La tarea a la que acompaña la nota, encima del texto: se tacha y se abre desde aquí. */
export function LinkedTask({ task }: { task: Task }) {
  const copy = useCopy(COPY)
  const today = useCurrentDay()
  const { toggle } = useRowActions()
  const day = task.date ? (task.until ? periodLabel(task.date, task.until, today) : capitalize(relativeLabel(task.date, today))) : copy.noDate

  return (
    <div className={`note-task ${task.done ? 'is-done' : ''}`}>
      <button type="button" className="row__check" aria-label={task.done ? copy.undone : copy.done} aria-pressed={task.done} onClick={() => toggle(task.id)}>
        <IconCheck size={13} strokeWidth={3} />
      </button>
      <button
        type="button"
        className="note-task__open"
        aria-label={`${copy.open}: ${task.title}`}
        onClick={() => requestOpenTask(task.id)}
      >
        <span className="note-task__title">{task.title}</span>
        <span className="note-task__when">
          {day}
          {task.date && task.time ? ` · ${shortTime(task.time)}` : ''}
        </span>
      </button>
    </div>
  )
}
