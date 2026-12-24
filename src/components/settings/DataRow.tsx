import { useEffect, useRef, useState } from 'react'
import { backupFilename, parseBackup, serializeBackup } from '../../lib/backup'
import type { Backup, BackupPart } from '../../lib/backup'
import { isNative } from '../../lib/platform'
import { haptic } from '../../lib/platform/feedback'
import { useCopy } from '../../state/LanguageProvider'
import type { Action } from '../../state/actions'
import { useAppState, useDispatch } from '../../state/StoreProvider'
import type { AppState } from '../../types'
import { IconArchive, IconDownload, IconTrash, IconUpload } from '../ui/Icons'
import { Sheet } from '../ui/Sheet'
import { useToast } from '../ui/Toast'
import { SettingsRow, SettingsSheetTitle } from './SettingsRow'
import { useSync } from '../sync/SyncProvider'

const CONFIRM_MS = 4000
/** Leer el fichero y decidir si sustituye lo que hay lleva más que un segundo toque. */
const IMPORT_CONFIRM_MS = 10_000

const COPY = {
  es: {
    title: 'Copias y datos',
    count: (tasks: number) => (tasks === 1 ? '1 tarea' : `${tasks} tareas`),
    exportFailed: 'No se pudo exportar la copia.',
    exported: (name: string) => `Copia guardada: ${name}`,
    imported: (what: string) => `Copia importada: ${what}`,
    importFailed: 'No se pudo importar el fichero.',
    replace: (mine: string, theirs: string) => `Sustituir ${mine} por ${theirs} de la copia`,
    undo: 'Deshacer',
    cleared: 'Todo borrado.',
    linked: 'Este dispositivo está vinculado: importar o borrar todo cambia también tus otros dispositivos.',
    names: {
      tasks: ['tarea', 'tareas'],
      pending: ['pendiente', 'pendientes'],
      notes: ['nota', 'notas'],
      routines: ['rutina', 'rutinas'],
      sections: ['sección', 'secciones'],
      places: ['lugar', 'lugares'],
    },
    and: ' y ',
    export: 'Exportar copia',
    import: 'Importar copia',
    confirm: (what: string) => `Toca otra vez: borrar ${what}`,
    clear: 'Borrar todo',
    dataNote: 'Todo se guarda solo en este dispositivo. Importar sustituye lo que haya ahora.',
  },
  en: {
    title: 'Backups & data',
    count: (tasks: number) => (tasks === 1 ? '1 task' : `${tasks} tasks`),
    exportFailed: 'The backup couldn’t be exported.',
    exported: (name: string) => `Backup saved: ${name}`,
    imported: (what: string) => `Backup imported: ${what}`,
    importFailed: 'The file couldn’t be imported.',
    replace: (mine: string, theirs: string) => `Replace ${mine} with ${theirs} from the backup`,
    undo: 'Undo',
    cleared: 'Everything deleted.',
    linked: 'This device is linked: importing or deleting everything also changes your other devices.',
    names: {
      tasks: ['task', 'tasks'],
      pending: ['pending', 'pending'],
      notes: ['note', 'notes'],
      routines: ['routine', 'routines'],
      sections: ['section', 'sections'],
      places: ['place', 'places'],
    },
    and: ' and ',
    export: 'Export backup',
    import: 'Import backup',
    confirm: (what: string) => `Tap again: delete ${what}`,
    clear: 'Delete everything',
    dataNote: 'Everything is stored only on this device. Importing replaces what’s here now.',
  },
} as const

const LISTED = ['tasks', 'notes', 'routines', 'places'] as const
const SHOWN = ['tasks', 'pending', 'notes', 'routines', 'sections', 'places'] as const

const countsOf = (state: AppState): Record<(typeof SHOWN)[number], number> => ({
  tasks: state.tasks.length,
  pending: state.tasks.filter((task) => !task.done).length,
  notes: state.notes.filter((note) => note.deletedAt === null).length,
  routines: state.routines.length,
  sections: state.sections.length,
  places: state.places.length,
})

/**
 * Ajustes → Copias y datos: una fila con cuántas tareas hay y, en su panel, las cifras, exportar,
 * importar (un segundo toque dice qué se sustituye) y borrar todo, los dos con «Deshacer».
 */
export function DataRow() {
  const state = useAppState()
  const dispatch = useDispatch()
  const toast = useToast()
  const copy = useCopy(COPY)
  const fileInput = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const linked = useSync().link !== null
  const [confirming, setConfirming] = useState(false)
  // Una copia leída y a la espera de un segundo toque que confirme que sustituye lo que hay.
  const [incoming, setIncoming] = useState<Backup | null>(null)

  useEffect(() => {
    if (!confirming) return
    const timer = window.setTimeout(() => setConfirming(false), CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [confirming])

  useEffect(() => {
    if (!incoming) return
    const timer = window.setTimeout(() => setIncoming(null), IMPORT_CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [incoming])

  const counts = countsOf(state)
  const hasData = LISTED.some((what) => counts[what] > 0) || state.notes.length > 0 || state.shopping.items.length > 0

  /** «62 tareas, 12 notas y 3 rutinas»: lo que hay de cada cosa, sin nombrar lo que no hay ni lo que no se toca. */
  const listed = (of: AppState, untouched: readonly BackupPart[] = []): string => {
    const all = countsOf(of)
    const some = LISTED.filter((what) => what === 'tasks' || (all[what] > 0 && !untouched.includes(what)))
    return some
      .map((what) => `${all[what]} ${copy.names[what][all[what] === 1 ? 0 : 1]}`)
      .reduce((text, item, index) => (index === 0 ? item : `${text}${index === some.length - 1 ? copy.and : ', '}${item}`), '')
  }

  /** Lo que había antes de sustituirlo o borrarlo vuelve con «Deshacer» (las cestas compartidas siguen como estén). */
  const replaceWithUndo = (next: Extract<Action, { type: 'state/import' | 'state/clear' }>, message: string) => {
    const previous = state
    const replaced = next.type === 'state/import' ? next.state : null
    dispatch(next)
    haptic('success')
    toast({ message, actionLabel: copy.undo, onAction: () => dispatch({ type: 'state/restore', state: previous, replaced }) })
  }

  const exportBackup = async () => {
    if (isNative) {
      try {
        const { shareFile } = await import('../../lib/platform/share')
        await shareFile(backupFilename(), serializeBackup(state))
      } catch {
        toast({ message: copy.exportFailed, tone: 'error' })
      }
      return
    }
    const blob = new Blob([serializeBackup(state)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = backupFilename()
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 2000)
    toast({ message: copy.exported(backupFilename()) })
  }

  const applyImport = ({ state: next, missing }: Backup) => {
    setIncoming(null)
    replaceWithUndo({ type: 'state/import', state: next, missing }, copy.imported(listed(next)))
  }

  // Con algo guardado, importar pide un segundo toque que dice qué se sustituye; vacío, va directo.
  const importBackup = async (file: File) => {
    try {
      const next = parseBackup(await file.text())
      if (!hasData) return applyImport(next)
      setIncoming(next)
      haptic('warning')
    } catch (error) {
      toast({ message: error instanceof Error ? error.message : copy.importFailed, tone: 'error' })
    }
  }

  const clearAll = () => {
    if (!confirming) {
      setConfirming(true)
      haptic('warning')
      return
    }
    setConfirming(false)
    replaceWithUndo({ type: 'state/clear' }, copy.cleared)
  }

  return (
    <>
      <SettingsRow icon={<IconArchive size={17} />} label={copy.title} value={copy.count(state.tasks.length)} onClick={() => setOpen(true)} />
      <Sheet screen="data" open={open} onClose={() => setOpen(false)} title={copy.title}>
        <SettingsSheetTitle>{copy.title}</SettingsSheetTitle>
        <div className="group__stats">
          {SHOWN.map((what) => (
            <span key={what}>
              <b>{counts[what]}</b> {copy.names[what][counts[what] === 1 ? 0 : 1]}
            </span>
          ))}
        </div>
        <div className="group__card">
          <button type="button" className="group__row" onClick={() => void exportBackup()}>
            <IconDownload size={18} />
            <span className="group__label">{copy.export}</span>
          </button>
          {incoming ? (
            <button type="button" className="group__row group__row--danger is-confirming" onClick={() => applyImport(incoming)}>
              <IconUpload size={18} />
              <span className="group__label">{copy.replace(listed(state, incoming.missing), listed(incoming.state))}</span>
            </button>
          ) : (
            <button type="button" className="group__row" onClick={() => fileInput.current?.click()}>
              <IconUpload size={18} />
              <span className="group__label">{copy.import}</span>
            </button>
          )}
          <button type="button" className={`group__row group__row--danger ${confirming ? 'is-confirming' : ''}`} onClick={clearAll}>
            <IconTrash size={18} />
            <span className="group__label">
              {confirming ? copy.confirm(listed(state)) : copy.clear}
            </span>
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void importBackup(file)
          }}
        />
        <p className={`group__note ${linked ? 'group__note--danger' : ''}`}>{linked ? copy.linked : copy.dataNote}</p>
      </Sheet>
    </>
  )
}
