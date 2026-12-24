import { useState } from 'react'
import { MAX_FOLDERS, MAX_FOLDER_NAME, cleanFolderName } from '../../lib/notes/model'
import { createId } from '../../lib/id'
import { haptic } from '../../lib/platform/feedback'
import { useCopy } from '../../state/LanguageProvider'
import { useAppState, useDispatch } from '../../state/StoreProvider'
import type { NoteFolder } from '../../types'
import { SettingsSheetTitle } from '../settings/SettingsRow'
import { IconTrash } from '../ui/Icons'
import { Sheet } from '../ui/Sheet'
import { useToast } from '../ui/Toast'

const COPY = {
  es: {
    create: 'Nueva carpeta',
    edit: 'Carpeta',
    name: 'Nombre',
    placeholder: 'Ideas',
    add: 'Crear carpeta',
    save: 'Guardar',
    remove: 'Borrar la carpeta',
    keeps: (count: number) => (count === 1 ? 'Su nota se queda en «Todas».' : `Sus ${count} notas se quedan en «Todas».`),
    removed: (name: string) => `Carpeta «${name}» borrada`,
    undo: 'Deshacer',
    full: `Como mucho ${MAX_FOLDERS} carpetas.`,
  },
  en: {
    create: 'New folder',
    edit: 'Folder',
    name: 'Name',
    placeholder: 'Ideas',
    add: 'Create folder',
    save: 'Save',
    remove: 'Delete folder',
    keeps: (count: number) => (count === 1 ? 'Its note stays in “All”.' : `Its ${count} notes stay in “All”.`),
    removed: (name: string) => `Folder “${name}” deleted`,
    undo: 'Undo',
    full: `At most ${MAX_FOLDERS} folders.`,
  },
} as const

interface FolderSheetProps {
  open: boolean
  /** Sin ella, una nueva. */
  folder: NoteFolder | null
  onClose: () => void
  onCreated?: (id: string) => void
}

/** Crear una carpeta, cambiarle el nombre o borrarla (sus notas no se borran). */
export function FolderSheet({ open, folder, onClose, onCreated }: FolderSheetProps) {
  const copy = useCopy(COPY)
  const { notes, noteFolders } = useAppState()
  const dispatch = useDispatch()
  const toast = useToast()
  const [name, setName] = useState(folder?.name ?? '')
  const inside = folder ? notes.filter((note) => note.folderId === folder.id && note.deletedAt === null).length : 0

  const submit = () => {
    const clean = cleanFolderName(name)
    if (!clean) return
    if (folder) dispatch({ type: 'folder/rename', id: folder.id, name: clean })
    else if (noteFolders.length >= MAX_FOLDERS) return toast({ message: copy.full })
    else {
      const id = createId()
      dispatch({ type: 'folder/add', id, name: clean })
      onCreated?.(id)
    }
    haptic('success')
    onClose()
  }

  const remove = () => {
    if (!folder) return
    const noteIds = notes.filter((note) => note.folderId === folder.id).map((note) => note.id)
    dispatch({ type: 'folder/remove', id: folder.id })
    haptic('warning')
    onClose()
    toast({
      message: copy.removed(folder.name),
      actionLabel: copy.undo,
      onAction: () => dispatch({ type: 'folder/restore', folder, noteIds }),
    })
  }

  return (
    <Sheet open={open} onClose={onClose} title={folder ? copy.edit : copy.create} screen="note-folder" className="sheet--over">
      <SettingsSheetTitle>{folder ? copy.edit : copy.create}</SettingsSheetTitle>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <label className="link-label" htmlFor="note-folder-name">
          {copy.name}
        </label>
        <input
          id="note-folder-name"
          className="link-field"
          value={name}
          placeholder={copy.placeholder}
          maxLength={MAX_FOLDER_NAME}
          autoComplete="off"
          autoFocus={!folder}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className="sheet__primary" disabled={!cleanFolderName(name)}>
          {folder ? copy.save : copy.add}
        </button>
        {folder && (
          <>
            <button type="button" className="sheet__row sheet__row--danger note-folder__remove" onClick={remove}>
              <IconTrash size={18} />
              {copy.remove}
            </button>
            {inside > 0 && <p className="sheet__note">{copy.keeps(inside)}</p>}
          </>
        )}
      </form>
    </Sheet>
  )
}
