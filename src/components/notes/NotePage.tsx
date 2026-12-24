import { useEffect, useMemo, useRef, useState } from 'react'
import type { Command } from 'prosemirror-state'
import { linkSpot, setLink } from '../../lib/notes/editor/commands'
import type { LinkSpot } from '../../lib/notes/editor/commands'
import { lineOf, linesOf } from '../../lib/notes/editor/schema'
import { longStamp } from '../../lib/notes/list'
import { blockText } from '../../lib/notes/model'
import type { OpenNote } from '../../lib/notes/open'
import { openNote } from '../../lib/notes/open'
import { noteTitle, plainText } from '../../lib/notes/text'
import { parseTask } from '../../lib/parse'
import { isNative } from '../../lib/platform'
import { haptic } from '../../lib/platform/feedback'
import { useCopy } from '../../state/LanguageProvider'
import { useAppState, useDispatch } from '../../state/StoreProvider'
import { useAddTasks } from '../compose/useAddTasks'
import { IconChevronLeft, IconMore } from '../ui/Icons'
import { useToast } from '../ui/Toast'
import { useSheetState } from '../ui/useSheetState'
import { IconCompose, IconShare } from './icons'
import { LinkSheet } from './LinkSheet'
import { LinkedTask } from './LinkedTask'
import { NoteMenu } from './NoteMenu'
import { NoteTools } from './NoteTools'
import { LEAVE_MS } from './stageMotion'
import { useNoteActions, wasPurgedHere } from './useNoteActions'
import { useNoteEditor } from './useNoteEditor'
import './note-page.css'
import './note-text.css'

const COPY = {
  es: {
    label: 'Texto de la nota',
    placeholder: 'Título',
    done: 'Listo',
    share: 'Compartir la nota',
    more: 'Más opciones',
    compose: 'Nueva nota',
    created: 'Creada: ',
    limit: 'Esta nota ya no admite más texto.',
    noText: 'Las notas son solo de texto.',
    gone: 'Esta nota ya no está.',
    emptied: 'Nota vacía eliminada',
    undo: 'Deshacer',
    trashed: 'Está en Eliminadas',
    recover: 'Recuperar',
    copied: 'Nota copiada',
    shareFailed: 'No se ha podido compartir.',
    emptyLine: 'Pon el cursor en una línea con texto.',
    task: (title: string, where: string) => `Tarea: ${title} · ${where}`,
    inbox: 'Bandeja',
  },
  en: {
    label: 'Note text',
    placeholder: 'Title',
    done: 'Done',
    share: 'Share note',
    more: 'More options',
    compose: 'New note',
    created: 'Created: ',
    limit: 'This note can’t hold any more text.',
    noText: 'Notes are text only.',
    gone: 'This note is gone.',
    emptied: 'Empty note deleted',
    undo: 'Undo',
    trashed: 'In Recently Deleted',
    recover: 'Recover',
    copied: 'Note copied',
    shareFailed: 'Couldn’t share it.',
    emptyLine: 'Put the cursor on a line with text.',
    task: (title: string, where: string) => `Task: ${title} · ${where}`,
    inbox: 'Inbox',
  },
} as const

interface NotePageProps {
  open: OpenNote
  /** En un ordenador, a la derecha de la lista: sin volver ni botón de escribir. */
  inline: boolean
  back: string
  onBack: () => void
}

/** Una nota abierta, como en el iPhone: la fecha arriba, el texto y, al escribir, los botones encima del teclado. */
export function NotePage({ open, inline, back, onBack }: NotePageProps) {
  const copy = useCopy(COPY)
  const { tasks, places } = useAppState()
  const dispatch = useDispatch()
  const toast = useToast()
  const addTasks = useAddTasks()
  const actions = useNoteActions()
  const scroller = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState(false)
  const link = useSheetState<LinkSpot>()
  const [showCreated, setShowCreated] = useState(false)
  const [openedAt] = useState(() => Date.now())
  const leaving = useRef(false)

  const { mount, view, note, tools, editing, run, save } = useNoteEditor({
    open,
    label: copy.label,
    placeholder: copy.placeholder,
    onLimit: () => {
      haptic('warning')
      toast({ message: copy.limit })
    },
    onNoText: () => toast({ message: copy.noText }),
    onGone: () => {
      // Si se acaba de borrar desde aquí, ya se ha dicho.
      if (leaving.current) return
      if (!wasPurgedHere(open.id)) toast({ message: copy.gone })
      onBack()
    },
    onEmptied: (id, before) => {
      if (!before) return dispatch({ type: 'note/purge', ids: [id] })
      // Vaciar una nota que tenía algo es eliminarla: con lo que tenía, por si fue sin querer.
      dispatch({ type: 'note/edit', id, blocks: before, now: Date.now() })
      dispatch({ type: 'note/delete', id, now: Date.now() })
      toast({ message: copy.emptied, actionLabel: copy.undo, onAction: () => dispatch({ type: 'note/recover', id }) })
    },
  })

  const taskId = note ? note.taskId : open.taskId
  const task = taskId ? (tasks.find((item) => item.id === taskId) ?? null) : null
  const checked = useMemo(() => note?.blocks.some((block) => block.checked) ?? false, [note])
  const stamp = showCreated && note ? `${copy.created}${longStamp(note.createdAt)}` : longStamp(note?.updatedAt ?? openedAt)

  // Con el teclado fuera, la línea del cursor no puede quedar tapada: el hueco cambia después del toque.
  useEffect(() => {
    if (!editing) return
    const viewport = window.visualViewport
    const follow = () => {
      requestAnimationFrame(() => {
        const [editor, box] = [view.current, scroller.current?.getBoundingClientRect()]
        if (!editor?.hasFocus() || !box || !scroller.current) return
        const caret = editor.coordsAtPos(editor.state.selection.head)
        if (caret.bottom + 28 > box.bottom) scroller.current.scrollTop += caret.bottom + 28 - box.bottom
        else if (caret.top - 12 < box.top) scroller.current.scrollTop -= box.top - caret.top + 12
      })
    }
    follow()
    viewport?.addEventListener('resize', follow)
    return () => viewport?.removeEventListener('resize', follow)
  }, [editing, view])

  const lines = () => (view.current ? linesOf(view.current.state.doc) : [])
  /** Una orden que no es de escribir (desde el menú): sin sacar el teclado. */
  const edit = (command: Command) => {
    const editor = view.current
    if (editor && command(editor.state, editor.dispatch)) save()
  }

  /** En el móvil, lo que se abre desde la cabecera suelta antes el teclado. */
  const settle = () => {
    save()
    if (!inline) view.current?.dom.blur()
  }

  const share = async () => {
    settle()
    const text = plainText(lines())
    const title = note ? noteTitle(note) : ''
    try {
      if (isNative) await (await import('../../lib/platform/share')).shareText(title, text)
      else if (navigator.share) await navigator.share({ title, text })
      else {
        await navigator.clipboard.writeText(text)
        toast({ message: copy.copied })
      }
    } catch (error) {
      // Cerrar la hoja sin elegir destino no es un error.
      if (!(error instanceof Error && error.name === 'AbortError')) toast({ message: copy.shareFailed, tone: 'error' })
    }
  }

  /** Un texto de la nota pasa por el mismo analizador que la barra: «Llamar a Carlota mañana a las 5». */
  const addTask = (text: string, link: boolean) => {
    const draft = parseTask(text, Date.now(), isNative ? places : null)
    if (!draft.title) {
      toast({ message: copy.emptyLine })
      return
    }
    const added = addTasks([draft])
    const [id] = added.tasks
    if (link && note && id) dispatch({ type: 'note/link', id: note.id, taskId: id })
    haptic('success')
    toast({
      message: copy.task(draft.title, draft.label || copy.inbox),
      actionLabel: copy.undo,
      onAction: () => {
        added.tasks.forEach((taskId) => dispatch({ type: 'task/remove', id: taskId }))
        added.places.forEach((placeId) => dispatch({ type: 'place/remove', id: placeId }))
        if (link && note) dispatch({ type: 'note/link', id: note.id, taskId: null })
      },
    })
  }

  const lineToTask = () => {
    const { $head } = view.current!.state.selection
    addTask($head.depth ? blockText(lineOf($head.node(1))).trim() : '', false)
  }

  /** Se cierra y, cuando ya no se ve, se hace: así no cambia nada a la vista mientras se va. */
  const leaveAnd = (act: () => void) => {
    save()
    leaving.current = true
    onBack()
    if (inline) act()
    else window.setTimeout(act, LEAVE_MS + 20)
  }

  const openLink = () => {
    const spot = view.current && linkSpot(view.current.state)
    if (spot) link.show(spot)
  }

  const openMenu = () => {
    settle()
    setMenu(true)
  }

  return (
    <article className={`note-page ${editing ? 'is-editing' : ''}`} data-screen="note" tabIndex={-1}>
      <header className="note-page__bar">
        {!inline && (
          <button type="button" className="note-page__back" onClick={onBack}>
            <IconChevronLeft size={22} />
            {back}
          </button>
        )}
        {/* Si el foco se fuera ya al apoyar el dedo, «Listo» desaparecería, los iconos se correrían y el toque caería al lado */}
        <span className="note-page__actions" onMouseDown={inline ? undefined : (event) => event.preventDefault()}>
          <button type="button" className="note-page__icon" aria-label={copy.share} disabled={!note} onClick={() => void share()}>
            <IconShare size={21} />
          </button>
          <button type="button" className="note-page__icon" aria-label={copy.more} aria-haspopup="dialog" disabled={!note} onClick={openMenu}>
            <IconMore size={21} />
          </button>
          {editing && !inline && (
            <button type="button" className="note-page__done" onClick={() => view.current?.dom.blur()}>
              {copy.done}
            </button>
          )}
        </span>
      </header>
      {inline && tools && <NoteTools tools={tools} run={run} inline onLink={openLink} onTask={lineToTask} />}
      <div ref={scroller} className="note-page__scroll">
        <button type="button" className="note-page__date" onClick={() => setShowCreated((now) => !now)}>
          {stamp}
        </button>
        {note?.deletedAt != null && (
          <p className="note-page__trashed">
            {copy.trashed}
            <button type="button" onClick={() => dispatch({ type: 'note/recover', id: note.id })}>
              {copy.recover}
            </button>
          </p>
        )}
        {task && <LinkedTask task={task} />}
        <div ref={mount} />
      </div>
      {!inline && editing && tools && <NoteTools tools={tools} run={run} inline={false} onLink={openLink} onTask={lineToTask} />}
      {!inline && !editing && (
        <button type="button" className="note-fab" aria-label={copy.compose} onClick={() => openNote({ folderId: note?.folderId ?? null })}>
          <IconCompose size={23} />
        </button>
      )}
      {note && (
        <NoteMenu
          open={menu}
          note={note}
          task={task}
          checked={checked}
          onClose={() => setMenu(false)}
          onShare={() => void share()}
          onTask={() => addTask(noteTitle(note), true)}
          onDelete={() => leaveAnd(() => actions.remove(note))}
          onPurge={() => leaveAnd(() => actions.purge([note]))}
          edit={edit}
        />
      )}
      {link.sheet && (
        <LinkSheet
          key={link.sheet.id}
          open={link.sheet.open}
          href={link.sheet.value.href}
          text={link.sheet.value.text}
          onClose={link.hide}
          onSave={(href, text) => {
            link.hide()
            run(setLink(link.sheet!.value, href, text))
          }}
        />
      )}
    </article>
  )
}
