import type { Command } from 'prosemirror-state'
import { removeChecked, uncheckAll } from '../../lib/notes/editor/commands'
import { sortedFolders } from '../../lib/notes/list'
import { haptic } from '../../lib/platform/feedback'
import { useCopy } from '../../state/LanguageProvider'
import { useAppState, useDispatch } from '../../state/StoreProvider'
import type { Note, Task } from '../../types'
import { IconCheck, IconPlus, IconTrash, IconUndo } from '../ui/Icons'
import { Sheet } from '../ui/Sheet'
import { useSheetState } from '../ui/useSheetState'
import { FolderSheet } from './FolderSheet'
import { IconShare, IconTack, IconToTask } from './icons'

const COPY = {
  es: {
    title: 'Opciones de la nota',
    pin: 'Fijar',
    unpin: 'Desfijar',
    share: 'Compartir',
    remove: 'Eliminar',
    recover: 'Recuperar',
    purge: 'Borrar ya',
    folder: 'Carpeta',
    noFolder: 'Ninguna',
    newFolder: 'Nueva',
    tasks: 'Tareas',
    addTask: 'Añadir a mis tareas',
    unlink: 'Separar de su tarea',
    checks: 'Casillas',
    uncheck: 'Dejarlas todas sin marcar',
    clean: 'Quitar las marcadas',
  },
  en: {
    title: 'Note options',
    pin: 'Pin',
    unpin: 'Unpin',
    share: 'Share',
    remove: 'Delete',
    recover: 'Recover',
    purge: 'Delete now',
    folder: 'Folder',
    noFolder: 'None',
    newFolder: 'New',
    tasks: 'Tasks',
    addTask: 'Add to my tasks',
    unlink: 'Detach from its task',
    checks: 'Checklist',
    uncheck: 'Uncheck all of them',
    clean: 'Remove the checked ones',
  },
} as const

interface NoteMenuProps {
  open: boolean
  note: Note
  task: Task | null
  /** Hay casillas marcadas. */
  checked: boolean
  onClose: () => void
  onShare: () => void
  onTask: () => void
  onDelete: () => void
  onPurge: () => void
  edit: (command: Command) => void
}

/** Lo que se hace con la nota entera: fijarla, compartirla, cambiarla de carpeta, llevarla a las tareas o eliminarla. */
export function NoteMenu({ open, note, task, checked, onClose, onShare, onTask, onDelete, onPurge, edit }: NoteMenuProps) {
  const copy = useCopy(COPY)
  const { noteFolders } = useAppState()
  const dispatch = useDispatch()
  const naming = useSheetState<null>()
  const trashed = note.deletedAt !== null
  const then = (act: () => void) => () => {
    onClose()
    act()
  }
  const move = (folderId: string | null) => {
    haptic('selection')
    dispatch({ type: 'note/move', id: note.id, folderId })
  }

  return (
    <>
      <Sheet open={open} onClose={onClose} title={copy.title} screen="note-menu">
        <div className="note-menu__tiles">
          {trashed ? (
            <button type="button" className="note-menu__tile" onClick={then(() => dispatch({ type: 'note/recover', id: note.id }))}>
              <IconUndo size={20} />
              {copy.recover}
            </button>
          ) : (
            <button type="button" className={`note-menu__tile ${note.pinned ? 'is-on' : ''}`} onClick={then(() => dispatch({ type: 'note/pin', id: note.id, pinned: !note.pinned }))}>
              <IconTack size={20} />
              {note.pinned ? copy.unpin : copy.pin}
            </button>
          )}
          <button type="button" className="note-menu__tile" onClick={then(onShare)}>
            <IconShare size={20} />
            {copy.share}
          </button>
          <button type="button" className="note-menu__tile note-menu__tile--danger" onClick={then(trashed ? onPurge : onDelete)}>
            <IconTrash size={20} />
            {trashed ? copy.purge : copy.remove}
          </button>
        </div>
        <h2 className="sheet__title">{copy.folder}</h2>
        <div className="sheet__chips">
          {[null, ...sortedFolders(noteFolders)].map((folder) => {
            const id = folder?.id ?? null
            return (
              <button key={id ?? 'none'} type="button" className={`chip ${note.folderId === id ? 'is-active' : ''}`} aria-pressed={note.folderId === id} onClick={() => move(id)}>
                {folder?.name ?? copy.noFolder}
              </button>
            )
          })}
          <button type="button" className="chip chip--option" onClick={() => naming.show(null)}>
            <IconPlus size={14} />
            {copy.newFolder}
          </button>
        </div>
        {!trashed && (
          <>
            <h2 className="sheet__title">{copy.tasks}</h2>
            {task ? (
              <button type="button" className="sheet__row" onClick={then(() => dispatch({ type: 'note/link', id: note.id, taskId: null }))}>
                <IconToTask size={20} />
                {copy.unlink}
              </button>
            ) : (
              <button type="button" className="sheet__row" onClick={then(onTask)}>
                <IconToTask size={20} />
                {copy.addTask}
              </button>
            )}
          </>
        )}
        {checked && (
          <>
            <h2 className="sheet__title">{copy.checks}</h2>
            <button type="button" className="sheet__row" onClick={then(() => edit(uncheckAll))}>
              <IconUndo size={18} />
              {copy.uncheck}
            </button>
            <button type="button" className="sheet__row" onClick={then(() => edit(removeChecked))}>
              <IconCheck size={18} />
              {copy.clean}
            </button>
          </>
        )}
      </Sheet>
      {naming.sheet && <FolderSheet key={naming.sheet.id} open={naming.sheet.open} folder={null} onClose={naming.hide} onCreated={move} />}
    </>
  )
}
