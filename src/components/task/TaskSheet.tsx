import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { shortTime } from '../../lib/date'
import { noteOfTask } from '../../lib/notes/list'
import { openNote } from '../../lib/notes/open'
import { summaryOf } from '../../lib/notes/text'
import { useCurrentDay } from '../../hooks/useToday'
import { useCopy } from '../../state/LanguageProvider'
import { useAppState, useDispatch } from '../../state/StoreProvider'
import { findTask } from '../../state/selectors'
import type { IsoDate, Task } from '../../types'
import { ImportanceScale } from '../importance/ImportanceScale'
import { IconCheck, IconChevronRight, IconRepeat, IconTrash } from '../ui/Icons'
import { Sheet } from '../ui/Sheet'
import { useToast } from '../ui/Toast'
import { DurationPicker } from './DurationPicker'
import { ReminderPicker } from './ReminderPicker'
import { SectionField, TimeField, WhenField } from './fields'
import { changesOf, edited, followed, settled, startEdit } from './liveEdit'
import { SnoozeBar } from './SnoozeBar'
import { useTaskActions } from './useTaskActions'

const COPY = {
  es: {
    edit: 'Editar tarea',
    title: 'Título de la tarea',
    complete: 'Completar',
    undone: 'Marcar como pendiente',
    done: (title: string) => `Hecha: ${title}`,
    undo: 'Deshacer',
    importance: 'Importancia',
    normal: 'Normal',
    section: 'Sección',
    noSection: 'Sin sección',
    note: 'Nota',
    addNote: 'Añadir',
    hiddenTime: (time: string) => `Tiene hora (${time}): vuelve con el día.`,
    actions: 'Acciones',
    toRoutine: 'Convertir en rutina',
    remove: 'Borrar tarea',
  },
  en: {
    edit: 'Edit task',
    title: 'Task title',
    complete: 'Complete',
    undone: 'Mark as pending',
    done: (title: string) => `Done: ${title}`,
    undo: 'Undo',
    importance: 'Importance',
    normal: 'Normal',
    section: 'Section',
    noSection: 'No section',
    note: 'Note',
    addNote: 'Add',
    hiddenTime: (time: string) => `It has a time (${time}): it comes back with the day.`,
    actions: 'Actions',
    toRoutine: 'Turn into a routine',
    remove: 'Delete task',
  },
} as const

/** Dónde estaba la tarea al abrir el panel: si al cerrar está en otro sitio, se dice adónde (`onRelocated`). */
export interface TaskOrigin {
  date: IsoDate | null
  sectionId: string | null
}

interface TaskSheetProps {
  taskId: string | null
  /** Abierta desde un aviso: se ofrece posponer arriba del todo. */
  fromNotification?: boolean
  onClose: () => void
  /** "Convertir en rutina": lo que se repite no es una tarea. */
  onMakeRoutine: (task: Task) => void
  /** Al cerrar, si Cuándo o la sección cambiaron: la fila puede haberse ido de lo que se está viendo. */
  onRelocated?: (task: Task, from: TaskOrigin) => void
}

export function TaskSheet({ taskId, fromNotification = false, onClose, onMakeRoutine, onRelocated }: TaskSheetProps) {
  const state = useAppState()
  const dispatch = useDispatch()
  const { remove, reopen, setImportance, toggle } = useTaskActions()
  const toast = useToast()
  const copy = useCopy(COPY)
  const today = useCurrentDay()
  const task = findTask(state, taskId)
  // Se conserva la última tarea para poder animar el cierre del panel.
  const [shown, setShown] = useState<Task | null>(task)
  const [edit, setEdit] = useState(() => startEdit({ title: task?.title ?? '' }))
  const { title } = edit.value
  // Sección e importancia van plegadas en una fila con su valor: casi nunca se tocan.
  const [sectionOpen, setSectionOpen] = useState(false)
  const [importanceOpen, setImportanceOpen] = useState(false)
  const origin = useRef<TaskOrigin | null>(null)

  useEffect(() => {
    if (!task) return
    setShown(task)
    setEdit(startEdit({ title: task.title }))
    setSectionOpen(false)
    setImportanceOpen(false)
    origin.current = { date: task.date, sectionId: task.sectionId }
  }, [task?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!task) return
    setShown(task)
    // Si le han cambiado el nombre en otro dispositivo, se ve, salvo que se esté escribiendo aquí.
    setEdit((current) => followed(current, { title: task.title }))
  }, [task])

  // Un id que ya no existe (la tarea se borró desde otro sitio) no debe quedarse guardado: el panel se
  // abriría solo más tarde con lo primero que se llamara igual.
  useEffect(() => {
    if (taskId && !task) onClose()
  }, [taskId, task, onClose])

  // El título ocupa las líneas que tenga, ni una más: el filete de debajo va pegado al texto.
  const titleInput = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const input = titleInput.current
    if (!input) return
    input.style.height = 'auto'
    // Con `border-box` la altura incluye el filete, que `scrollHeight` no cuenta.
    input.style.height = `${input.scrollHeight + input.offsetHeight - input.clientHeight}px`
  }, [title, shown?.id])

  if (!shown) return null

  const open = Boolean(task)
  const sectionName = shown.sectionId ? state.sections.find((section) => section.id === shown.sectionId)?.name : undefined

  const commitTitle = () => {
    const changed = changesOf(edit).title
    if (!task || !changed?.trim()) return
    dispatch({ type: 'task/rename', id: task.id, title: changed })
    setEdit(settled(edit, { title: changed }))
  }

  const close = () => {
    commitTitle()
    const from = origin.current
    if (task && from && onRelocated && (task.date !== from.date || task.sectionId !== from.sectionId)) onRelocated(task, from)
    onClose()
  }

  /** El círculo del panel: tacharla la cierra con "Deshacer" en el aviso; destacharla la deja abierta. */
  const complete = () => {
    if (!task) return
    if (task.done) {
      toggle(task.id)
      return
    }
    commitTitle()
    toggle(task.id)
    onClose()
    toast({ message: copy.done(title.trim() || task.title), actionLabel: copy.undo, onAction: () => reopen(task.id) })
  }

  const moveTo = (date: IsoDate | null) => {
    if (task) dispatch({ type: 'task/move', id: task.id, date, sectionId: task.sectionId })
  }

  const setSection = (sectionId: string | null) => {
    if (task) dispatch({ type: 'task/move', id: task.id, date: task.date, sectionId })
  }

  const setTime = (time: string | null) => {
    if (task) dispatch({ type: 'task/setTime', id: task.id, time })
  }

  const note = noteOfTask(state.notes, shown.id)
  const summary = note && summaryOf(note)

  /** La nota de la tarea, o una nueva con su nombre. Al volver de ella, este panel sigue aquí. */
  const editNote = () => {
    if (!task) return
    commitTitle()
    openNote(note ? { id: note.id, fromTask: task.id } : { taskId: task.id, title: title.trim() || task.title, fromTask: task.id })
  }

  return (
    <Sheet screen="task" open={open} onClose={close} title={copy.edit}>
      {/* Posponer una tarea ya hecha crearía un aviso que nunca suena. */}
      {fromNotification && !shown.done && <SnoozeBar task={shown} onDone={close} />}

      <div className="sheet__head">
        <button
          type="button"
          className={`sheet__check ${shown.done ? 'is-done' : ''}`}
          aria-pressed={shown.done}
          aria-label={shown.done ? copy.undone : copy.complete}
          onClick={complete}
        >
          <IconCheck size={14} strokeWidth={2.5} />
        </button>
        <textarea
          ref={titleInput}
          className="sheet__input"
          rows={1}
          value={title}
          // Un título no tiene líneas: Intro suelta el teclado (y lo pegado con saltos se aplana).
          onChange={(event) => setEdit(edited(edit, { title: event.target.value.replace(/\n+/g, ' ') }))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
          onBlur={commitTitle}
          aria-label={copy.title}
          enterKeyHint="done"
        />
      </div>

      <WhenField
        date={shown.date}
        today={today}
        onChange={moveTo}
        until={shown.until}
        onUntil={(until) => task && dispatch({ type: 'task/until', id: task.id, until })}
      />
      {/* Sin fecha la hora no se ve, pero sigue ahí: hay que decirlo para que no sorprenda al darle día. */}
      {shown.date === null && shown.time !== null && <p className="sheet__note">{copy.hiddenTime(shortTime(shown.time))}</p>}

      {shown.date !== null && <TimeField time={shown.time} onChange={setTime} />}

      {shown.date !== null && shown.time !== null && (
        <DurationPicker
          time={shown.time}
          duration={shown.duration}
          done={shown.done}
          onChange={(duration) => task && dispatch({ type: 'task/setDuration', id: task.id, duration })}
        />
      )}

      <ReminderPicker
        task={shown}
        onAdd={(reminder) => task && dispatch({ type: 'reminder/add', taskId: task.id, reminder })}
        onRemove={(reminderId) => task && dispatch({ type: 'reminder/remove', taskId: task.id, reminderId })}
        onHereRadius={(reminderId, radius) => task && dispatch({ type: 'reminder/here', taskId: task.id, reminderId, radius })}
      />

      {/* Las secciones agrupan dentro del día: sin fecha no hay dónde agrupar. */}
      {shown.date !== null &&
        (sectionOpen ? (
          <SectionField sectionId={shown.sectionId} onChange={setSection} />
        ) : (
          <button type="button" className="sheet__row sheet__fold" aria-expanded={false} onClick={() => setSectionOpen(true)}>
            <span className="sheet__fold-label">{copy.section}</span>
            <span className="sheet__fold-value">{sectionName ?? copy.noSection}</span>
            <IconChevronRight size={16} />
          </button>
        ))}

      {importanceOpen ? (
        <>
          <p className="sheet__title">{copy.importance}</p>
          <ImportanceScale value={shown.importance} done={shown.done} onChange={(importance) => task && setImportance(task.id, importance)} />
        </>
      ) : (
        <button type="button" className="sheet__row sheet__fold" aria-expanded={false} onClick={() => setImportanceOpen(true)}>
          <span className="sheet__fold-label">{copy.importance}</span>
          <span className="sheet__fold-value">{shown.importance > 1 ? String(shown.importance) : copy.normal}</span>
          <IconChevronRight size={16} />
        </button>
      )}

      <button type="button" className="sheet__row sheet__fold" onClick={editNote}>
        <span className="sheet__fold-label">{copy.note}</span>
        {/* El título suele ser el de la tarea: dice más lo que se escribió debajo. */}
        <span className="sheet__fold-value">{summary ? summary.snippet || summary.title : copy.addNote}</span>
        <IconChevronRight size={16} />
      </button>

      <p className="sheet__title">{copy.actions}</p>
      <button
        type="button"
        className="sheet__row"
        onClick={() => {
          if (!task) return
          commitTitle()
          onMakeRoutine({ ...task, title: title.trim() || task.title })
        }}
      >
        <IconRepeat size={18} />
        {copy.toRoutine}
      </button>
      <button
        type="button"
        className="sheet__row sheet__row--danger"
        onClick={() => {
          // Mismo borrado que al deslizar: con "Deshacer" en el aviso.
          if (task) remove(task.id)
          onClose()
        }}
      >
        <IconTrash size={18} />
        {copy.remove}
      </button>
    </Sheet>
  )
}
