import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { TRASH, newNoteFolder, noteFolder, onNoteFolder, setNoteFolder } from '../../lib/notes/folder'
import { deletedNotes, groupNotes, notesIn, searchNotes, sortedFolders } from '../../lib/notes/list'
import type { NoteGroup, NoteHit } from '../../lib/notes/list'
import { openNote } from '../../lib/notes/open'
import { haptic } from '../../lib/platform/feedback'
import { useCopy } from '../../state/LanguageProvider'
import { useAppState } from '../../state/StoreProvider'
import type { IsoDate, NoteFolder } from '../../types'
import { IconClose, IconMore, IconPlus, IconSearch, IconTrash } from '../ui/Icons'
import { useSheetState } from '../ui/useSheetState'
import { FolderSheet } from './FolderSheet'
import { NoteRow } from './NoteRow'
import { IconCompose } from './icons'
import { useNoteActions } from './useNoteActions'
import type { NoteActions } from './useNoteActions'
import '../views/views.css'
import '../section/section.css'
import './notes.css'

const COPY = {
  es: {
    title: 'Notas',
    count: (count: number) => (count === 0 ? 'Sin notas' : count === 1 ? '1 nota' : `${count} notas`),
    search: 'Buscar en las notas',
    clear: 'Borrar la búsqueda',
    compose: 'Nueva nota',
    folders: 'Carpetas',
    all: 'Todas',
    trash: 'Eliminadas',
    newFolder: 'Carpeta',
    editFolder: (name: string) => `Cambiar la carpeta ${name}`,
    empty: 'Sin notas.',
    nothing: (query: string) => `Nada con «${query}».`,
    found: (count: number) => (count === 1 ? '1 nota' : `${count} notas`),
    trashNote: 'Se borran del todo a los 30 días.',
    purgeAll: 'Vaciar',
  },
  en: {
    title: 'Notes',
    count: (count: number) => (count === 0 ? 'No notes' : count === 1 ? '1 note' : `${count} notes`),
    search: 'Search notes',
    clear: 'Clear search',
    compose: 'New note',
    folders: 'Folders',
    all: 'All',
    trash: 'Recently Deleted',
    newFolder: 'Folder',
    editFolder: (name: string) => `Change the folder ${name}`,
    empty: 'No notes.',
    nothing: (query: string) => `Nothing with “${query}”.`,
    found: (count: number) => (count === 1 ? '1 note' : `${count} notes`),
    trashNote: 'They’re deleted for good after 30 days.',
    purgeAll: 'Empty',
  },
} as const

/** Filas que se pintan de una vez: una lista de miles se va completando al bajar. */
const PAGE = 60

const useChosenFolder = (): string | null => useSyncExternalStore(onNoteFolder, noteFolder)

interface NotesViewProps {
  today: IsoDate
  /** La nota abierta: en un ordenador se marca en la lista. */
  openId: string | null
  /** La lista va a la izquierda y la nota al lado, siempre a la vista. */
  desktop: boolean
}

/** Notas, como en el iPhone: el buscador, las carpetas y la lista por fechas, con las fijadas arriba. */
export function NotesView({ today, openId, desktop }: NotesViewProps) {
  const { notes, noteFolders, tasks } = useAppState()
  const copy = useCopy(COPY)
  const actions = useNoteActions()
  const chosen = useChosenFolder()
  const [query, setQuery] = useState('')
  const sought = useDeferredValue(query.trim())

  const folders = useMemo(() => sortedFolders(noteFolders), [noteFolders])
  const taskIds = useMemo(() => new Set(tasks.map((task) => task.id)), [tasks])
  const live = useMemo(() => notesIn(notes, null), [notes])
  const trashed = useMemo(() => deletedNotes(notes), [notes])
  // La carpeta elegida puede haberse borrado (también en otro dispositivo) y Eliminadas, vaciarse.
  const inTrash = chosen === TRASH && trashed.length > 0
  const folder = inTrash ? TRASH : folders.some((item) => item.id === chosen) ? chosen : null
  const shown = useMemo(() => (inTrash ? trashed : folder ? live.filter((note) => note.folderId === folder) : live), [inTrash, trashed, folder, live])
  const hits = useMemo(() => (sought ? searchNotes(notes, sought) : null), [notes, sought])
  const groups = useMemo<NoteGroup[]>(() => {
    if (hits) return [{ key: 'hits', label: copy.found(hits.length), notes: hits.map((hit) => hit.note) }]
    return inTrash ? [{ key: TRASH, label: '', notes: shown }] : groupNotes(shown, today)
  }, [hits, inTrash, shown, today, copy])

  // En un ordenador siempre hay una abierta: la última escrita de las que se ven.
  const first = groups[0]?.notes[0]?.id
  useEffect(() => {
    if (!desktop || openId || !first) return
    const timer = window.setTimeout(() => openNote({ id: first }), 0)
    return () => window.clearTimeout(timer)
  }, [desktop, openId, first])

  return (
    <div className="view notes">
      <header className="view__head">
        <p className="view__kicker">{copy.count(live.length)}</p>
        <div className="view__headline">
          <h1 className="view__title">{copy.title}</h1>
          {desktop && (
            <button type="button" className="notes__compose" aria-label={copy.compose} title={copy.compose} onClick={() => openNote({ folderId: inTrash ? null : folder })}>
              <IconCompose size={20} />
            </button>
          )}
        </div>
      </header>

      <div className="notes__search" role="search">
        <IconSearch size={18} />
        <input
          type="search"
          value={query}
          placeholder={copy.search}
          aria-label={copy.search}
          enterKeyHint="search"
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
            if (event.key === 'Escape') setQuery('')
          }}
        />
        {query && (
          <button type="button" aria-label={copy.clear} onClick={() => setQuery('')}>
            <IconClose size={16} />
          </button>
        )}
      </div>

      {!hits && (folders.length > 0 || trashed.length > 0 || live.length > 0) && (
        <FolderStrip folders={folders} folder={folder} live={live} trashed={trashed.length} />
      )}

      {inTrash && !hits && (
        <p className="notes__trash">
          {copy.trashNote}
          <button type="button" onClick={() => actions.purge(trashed)}>
            {copy.purgeAll}
          </button>
        </p>
      )}

      {groups.some((group) => group.notes.length) ? (
        <NoteList
          key={hits ? 'hits' : (folder ?? 'all')}
          groups={groups}
          hits={hits}
          folders={hits || folder === null ? folders : null}
          taskIds={taskIds}
          today={today}
          currentId={desktop ? openId : null}
          actions={actions}
        />
      ) : (
        <p className="column__empty notes__empty">{hits ? copy.nothing(sought) : copy.empty}</p>
      )}
    </div>
  )
}

interface NoteListProps {
  groups: readonly NoteGroup[]
  hits: readonly NoteHit[] | null
  /** Para decir de qué carpeta es cada una; `null` si ya se sabe. */
  folders: readonly NoteFolder[] | null
  /** Las tareas que hay: la de una nota puede haberse borrado. */
  taskIds: ReadonlySet<string>
  today: IsoDate
  currentId: string | null
  actions: NoteActions
}

function NoteList({ groups, hits, folders, taskIds, today, currentId, actions }: NoteListProps) {
  const [limit, setLimit] = useState(PAGE)
  const more = useRef<HTMLDivElement>(null)
  const total = groups.reduce((sum, group) => sum + group.notes.length, 0)
  const names = useMemo(() => new Map(folders?.map((folder) => [folder.id, folder.name])), [folders])
  const found = useMemo(() => new Map(hits?.map((hit) => [hit.note.id, hit])), [hits])

  useEffect(() => {
    const node = more.current
    if (!node) return
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setLimit((now) => now + PAGE), {
      root: node.closest('.app__scroll'),
      rootMargin: '800px',
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [limit, total])

  let left = limit
  return (
    <>
      {groups.map(({ key, label, notes }) => {
        const rows = notes.slice(0, Math.max(0, left))
        left -= rows.length
        if (!rows.length) return null
        return (
          <section key={key} className="notes__group" aria-label={label || undefined}>
            {label && <h2 className="notes__label">{label}</h2>}
            <ul className="notes__card">
              {rows.map((note) => (
                <NoteRow
                  key={note.id}
                  note={note}
                  today={today}
                  folder={(note.folderId && names.get(note.folderId)) || null}
                  linked={note.taskId !== null && taskIds.has(note.taskId)}
                  current={note.id === currentId}
                  hit={found.get(note.id)}
                  actions={actions}
                />
              ))}
            </ul>
          </section>
        )
      })}
      {total > limit && <div ref={more} className="notes__more" />}
    </>
  )
}

interface FolderStripProps {
  folders: readonly NoteFolder[]
  folder: string | null
  live: readonly { folderId: string | null }[]
  trashed: number
}

/** Las carpetas, en una tira: todas, las tuyas, las eliminadas y una nueva. Tocar la elegida la cambia o la borra. */
function FolderStrip({ folders, folder, live, trashed }: FolderStripProps) {
  const copy = useCopy(COPY)
  const { sheet, show, hide } = useSheetState<NoteFolder | null>()
  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const { folderId } of live) if (folderId) map.set(folderId, (map.get(folderId) ?? 0) + 1)
    return map
  }, [live])
  const choose = (id: string | null) => {
    haptic('selection')
    setNoteFolder(id)
  }

  return (
    <>
      <div className="notes__folders" role="tablist" aria-label={copy.folders}>
        <button type="button" role="tab" aria-selected={folder === null} className={`note-folder ${folder === null ? 'is-active' : ''}`} onClick={() => choose(null)}>
          {copy.all}
        </button>
        {folders.map((item) => {
          const active = folder === item.id
          const count = counts.get(item.id) ?? 0
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-haspopup={active ? 'dialog' : undefined}
              aria-label={active ? copy.editFolder(item.name) : undefined}
              className={`note-folder ${active ? 'is-active' : ''}`}
              onClick={() => (active ? show(item) : choose(item.id))}
            >
              {item.name}
              {active ? <IconMore size={16} /> : count > 0 && <span className="note-folder__count">{count}</span>}
            </button>
          )
        })}
        {trashed > 0 && (
          <button type="button" role="tab" aria-selected={folder === TRASH} className={`note-folder ${folder === TRASH ? 'is-active' : ''}`} onClick={() => choose(TRASH)}>
            <IconTrash size={14} />
            {copy.trash}
          </button>
        )}
        <button type="button" className="note-folder note-folder--new" onClick={() => show(null)}>
          <IconPlus size={12} strokeWidth={2.4} />
          {copy.newFolder}
        </button>
      </div>
      {sheet && <FolderSheet key={sheet.id} open={sheet.open} folder={sheet.value} onClose={hide} onCreated={setNoteFolder} />}
    </>
  )
}

/** El botón de escribir una nota, flotando sobre la lista: va al pie de la app. */
export function NotesDock() {
  const copy = useCopy(COPY)
  return (
    <button
      type="button"
      className="note-fab"
      aria-label={copy.compose}
      onClick={() => {
        haptic('tap')
        openNote({ folderId: newNoteFolder() })
      }}
    >
      <IconCompose size={23} />
    </button>
  )
}
