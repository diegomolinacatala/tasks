import { memo } from 'react'
import type { ReactNode, Ref } from 'react'
import { daysLeft, noteDate } from '../../lib/notes/list'
import type { NoteHit, Ranges } from '../../lib/notes/list'
import { openNote } from '../../lib/notes/open'
import { checkProgress, summaryOf } from '../../lib/notes/text'
import { useCopy } from '../../state/LanguageProvider'
import type { IsoDate, Note } from '../../types'
import { useSwipe } from '../task/useSwipe'
import { IconCheck, IconTrash, IconUndo } from '../ui/Icons'
import { IconFolder, IconTack } from './icons'
import type { NoteActions } from './useNoteActions'

const COPY = {
  es: {
    untitled: 'Sin título',
    noText: 'Sin más texto',
    left: (days: number) => (days === 1 ? 'Queda 1 día' : `Quedan ${days} días`),
    linked: 'Con una tarea',
    checks: (done: number, total: number) => `${done} de ${total} casillas`,
  },
  en: {
    untitled: 'Untitled',
    noText: 'No additional text',
    left: (days: number) => (days === 1 ? '1 day left' : `${days} days left`),
    linked: 'With a task',
    checks: (done: number, total: number) => `${done} of ${total} checked`,
  },
} as const

/** Un texto con lo buscado marcado. */
function Marked({ text, ranges }: { text: string; ranges: Ranges }): ReactNode {
  if (!ranges.length) return text
  const parts: ReactNode[] = []
  let at = 0
  for (const [from, to] of ranges) {
    parts.push(text.slice(at, from), <mark key={from}>{text.slice(from, to)}</mark>)
    at = to
  }
  return [...parts, text.slice(at)]
}

interface NoteRowProps {
  note: Note
  today: IsoDate
  /** Su carpeta, donde no se sabe de cuál es (entre todas, al buscar). */
  folder: string | null
  /** Acompaña a una tarea que sigue ahí. */
  linked: boolean
  /** Es la que está abierta al lado (en un ordenador). */
  current: boolean
  /** Lo encontrado al buscar. */
  hit?: NoteHit
  actions: NoteActions
}

/** Una nota en la lista, como en el iPhone. A la derecha se fija; a la izquierda se elimina. */
export const NoteRow = memo(function NoteRow({ note, today, folder, linked, current, hit, actions }: NoteRowProps) {
  const copy = useCopy(COPY)
  const trashed = note.deletedAt !== null
  const { rootRef, surfaceRef, handlers } = useSwipe({
    onRight: () => (trashed ? actions.recover(note) : actions.pin(note)),
    onLeft: () => (trashed ? actions.purge([note]) : actions.remove(note)),
  })
  const summary = summaryOf(note)
  const title = hit?.title ?? summary.title
  const snippet = hit?.snippet ?? summary.snippet
  const progress = checkProgress(note.blocks)

  return (
    <li ref={rootRef as Ref<HTMLLIElement>} className={`swipe note-row ${current ? 'is-current' : ''}`} data-flip={note.id}>
      <div className="swipe__behind" aria-hidden="true">
        <span className="swipe__act swipe__act--right">{trashed ? <IconUndo size={18} strokeWidth={2} /> : <IconTack size={18} strokeWidth={note.pinned ? 1.4 : 2} />}</span>
        <span className="swipe__act swipe__act--left">
          <IconTrash size={18} />
        </span>
      </div>
      <div ref={surfaceRef} className="swipe__surface" {...handlers}>
        <button type="button" className="note-row__open" aria-current={current || undefined} onClick={() => openNote({ id: note.id })}>
          <span className={`note-row__title ${title ? '' : 'is-untitled'}`}>{title ? <Marked text={title} ranges={hit?.titleRanges ?? []} /> : copy.untitled}</span>
          <span className="note-row__line">
            <time className="note-row__date">{trashed ? copy.left(daysLeft(note, Date.now())) : noteDate(note.updatedAt, today)}</time>
            <span className="note-row__snippet">{snippet ? <Marked text={snippet} ranges={hit?.snippetRanges ?? []} /> : copy.noText}</span>
          </span>
          {(folder || progress || linked) && (
            <span className="note-row__meta">
              {folder && (
                <span>
                  <IconFolder size={13} />
                  {folder}
                </span>
              )}
              {progress && (
                <span aria-label={copy.checks(progress.done, progress.total)}>
                  <IconCheck size={12} strokeWidth={2.4} />
                  {progress.done}/{progress.total}
                </span>
              )}
              {linked && <span>{copy.linked}</span>}
            </span>
          )}
        </button>
      </div>
    </li>
  )
})
