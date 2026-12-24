import { useEffect, useState } from 'react'
import { useCopy } from '../../state/LanguageProvider'
import { useAppState, useDispatch } from '../../state/StoreProvider'
import { findSection } from '../../state/selectors'
import type { Section } from '../../types'
import { changesOf, edited, followed, settled, startEdit } from '../task/liveEdit'
import { IconTrash } from '../ui/Icons'
import { Sheet } from '../ui/Sheet'

const COPY = {
  es: {
    edit: 'Editar sección',
    name: 'Nombre',
    sectionName: 'Nombre de la sección',
    remove: 'Borrar sección',
    note: 'Las tareas de la sección vuelven a la lista principal del día.',
  },
  en: {
    edit: 'Edit section',
    name: 'Name',
    sectionName: 'Section name',
    remove: 'Delete section',
    note: 'The section’s tasks go back to the day’s main list.',
  },
} as const

interface SectionSheetProps {
  sectionId: string | null
  onClose: () => void
}

export function SectionSheet({ sectionId, onClose }: SectionSheetProps) {
  const state = useAppState()
  const dispatch = useDispatch()
  const copy = useCopy(COPY)
  const section = findSection(state, sectionId)
  const [shown, setShown] = useState<Section | null>(section)
  const [edit, setEdit] = useState(() => startEdit({ name: section?.name ?? '' }))

  useEffect(() => {
    if (!section) return
    setShown(section)
    setEdit(startEdit({ name: section.name }))
  }, [section?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Si le han cambiado el nombre en otro dispositivo, se ve, salvo que se esté escribiendo aquí.
  useEffect(() => {
    if (section) setEdit((current) => followed(current, { name: section.name }))
  }, [section])

  if (!shown) return null

  const commit = () => {
    const { name } = changesOf(edit)
    if (!section || !name?.trim()) return
    dispatch({ type: 'section/rename', id: section.id, name })
    setEdit(settled(edit, { name }))
  }

  const close = () => {
    commit()
    onClose()
  }

  return (
    <Sheet screen="section" open={Boolean(section)} onClose={close} title={copy.edit}>
      <p className="sheet__title">{copy.name}</p>
      <input
        className="sheet__input"
        value={edit.value.name}
        onChange={(event) => setEdit(edited(edit, { name: event.target.value }))}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') close()
        }}
        enterKeyHint="done"
        aria-label={copy.sectionName}
      />
      <button
        type="button"
        className="sheet__row sheet__row--danger"
        onClick={() => {
          if (section) dispatch({ type: 'section/remove', id: section.id })
          onClose()
        }}
      >
        <IconTrash size={18} />
        {copy.remove}
      </button>
      <p className="sheet__note">{copy.note}</p>
    </Sheet>
  )
}
