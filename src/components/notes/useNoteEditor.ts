import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { flushSync } from 'react-dom'
import type { Command } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { isFromOutside, updateLines } from '../../lib/notes/editor/remote'
import { linesOf } from '../../lib/notes/editor/schema'
import { mergeBlocks } from '../../lib/notes/merge'
import { isBlank, newLine, sameLine } from '../../lib/notes/model'
import { createWriter } from '../../lib/notes/position'
import type { OpenNote } from '../../lib/notes/open'
import { useAppState, useDispatch, usePersister } from '../../state/StoreProvider'
import type { Note, NoteBlock, NoteLine } from '../../types'
import { createEditor, readTools } from './editorView'
import type { ToolState } from './editorView'

/** Se guarda al parar de escribir, y sin parar, cada pocos segundos: nunca se pierde más que eso. */
const SAVE_MS = 700
const SAVE_MAX_MS = 4000
/** Lo que llega de otro dispositivo espera a que el teclado termine de componer una palabra. */
const COMPOSING_RETRY_MS = 300

interface NoteEditorOptions {
  open: OpenNote
  label: string
  placeholder: string
  /** La nota ha desaparecido mientras estaba abierta (borrada en otro dispositivo). */
  onGone: () => void
  /** Se sale con la nota vacía; `before`, lo que tenía al abrirla (`null` si se creó ahora). */
  onEmptied: (id: string, before: readonly NoteBlock[] | null) => void
  onLimit: () => void
  /** Se ha pegado algo que no trae texto: una foto. */
  onNoText: () => void
}

export interface NoteEditor {
  mount: RefObject<HTMLDivElement | null>
  view: RefObject<EditorView | null>
  note: Note | null
  tools: ToolState | null
  /** El cursor está en la nota (en el iPhone, el teclado está fuera). */
  editing: boolean
  /** Hace una orden y deja el cursor en la nota. */
  run: (command: Command) => void
  /** Guarda ya lo que hubiera pendiente. */
  save: () => void
}

const startLines = ({ title }: OpenNote): NoteLine[] => (title ? [newLine('title', title), newLine()] : [newLine('title')])

const sameTools = (a: ToolState | null, b: ToolState): boolean => a !== null && JSON.stringify(a) === JSON.stringify(b)

const sameLines = (a: readonly NoteLine[], b: readonly NoteLine[]): boolean => a.length === b.length && a.every((line, index) => sameLine(line, b[index]!))

/**
 * El editor de la nota abierta y su guardado. Mientras se escribe manda el editor; el estado se pone al día al parar, y
 * lo que cambia por fuera (otro dispositivo, deshacer un aviso) se mezcla línea a línea sin mover el cursor.
 */
export function useNoteEditor({ open, label, placeholder, onGone, onEmptied, onLimit, onNoText }: NoteEditorOptions): NoteEditor {
  const { notes } = useAppState()
  const dispatch = useDispatch()
  const persister = usePersister()
  const note = notes.find((item) => item.id === open.id) ?? null
  const mount = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const base = useRef<readonly NoteBlock[]>(note?.blocks ?? [])
  const pending = useRef<{ timer: number; since: number } | null>(null)
  const [writer] = useState(createWriter)
  const [tools, setTools] = useState<ToolState | null>(null)
  const [editing, setEditing] = useState(false)
  const latest = useRef({ note, onGone, onEmptied, onLimit, onNoText })
  latest.current = { note, onGone, onEmptied, onLimit, onNoText }

  const save = useCallback(() => {
    if (!pending.current || !view.current) return
    window.clearTimeout(pending.current.timer)
    pending.current = null
    const blocks = linesOf(view.current.state.doc)
    const now = Date.now()
    if (latest.current.note) dispatch({ type: 'note/edit', id: open.id, blocks, base: base.current, writer, now })
    else if (!isBlank(blocks)) dispatch({ type: 'note/add', id: open.id, blocks, folderId: open.folderId, taskId: open.taskId, now })
  }, [dispatch, open, writer])

  const saveSoon = useCallback(() => {
    const since = pending.current?.since ?? Date.now()
    if (pending.current) window.clearTimeout(pending.current.timer)
    const wait = Math.max(0, Math.min(SAVE_MS, since + SAVE_MAX_MS - Date.now()))
    pending.current = { since, timer: window.setTimeout(save, wait) }
  }, [save])

  useLayoutEffect(() => {
    if (!mount.current) return
    const before = latest.current.note?.blocks ?? null
    const editor = createEditor(mount.current, {
      lines: latest.current.note?.blocks ?? startLines(open),
      label,
      placeholder,
      onLimit: () => latest.current.onLimit(),
      onNoText: () => latest.current.onNoText(),
      onUpdate: (current, tr) => {
        const next = readTools(current.state)
        setTools((now) => (sameTools(now, next) ? now : next))
        setEditing(current.hasFocus())
        if (tr?.docChanged && !isFromOutside(tr)) saveSoon()
        // Al soltar el teclado no se espera más.
        if (!tr && !current.hasFocus()) save()
      },
    })
    view.current = editor
    setTools(readTools(editor.state))
    let frame = 0
    if (open.isNew) {
      // Una nueva se abre escribiendo: en el mismo toque, o Safari no saca el teclado.
      editor.focus()
      // Desde el panel de una tarea, la app aún está inerte: en cuanto se cierre.
      if (!editor.hasFocus()) frame = requestAnimationFrame(() => editor.focus())
    }

    const onHide = (event: Event) => {
      if (event.type === 'visibilitychange' && document.visibilityState !== 'hidden') return
      // Con el estado ya al día: iOS puede cerrar la app en cuanto sale de delante.
      flushSync(save)
      persister.flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onHide)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onHide)
      save()
      if (latest.current.note && isBlank(linesOf(editor.state.doc))) latest.current.onEmptied(open.id, before)
      view.current = null
      editor.destroy()
    }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // Lo que cambia por fuera del editor (y nuestro propio guardado, que no cambia nada).
  const blocks = note?.blocks
  const existed = useRef(note !== null)
  useLayoutEffect(() => {
    if (!blocks) {
      if (existed.current) latest.current.onGone()
      return
    }
    existed.current = true
    if (blocks === base.current) return
    let retry = 0
    const take = () => {
      const editor = view.current
      if (!editor) return
      const merged = mergeBlocks(base.current, linesOf(editor.state.doc), blocks, writer)
      const tr = updateLines(editor.state, merged)
      if (tr && editor.composing) {
        retry = window.setTimeout(take, COMPOSING_RETRY_MS)
        return
      }
      base.current = blocks
      if (tr) editor.dispatch(tr)
      if (!sameLines(merged, blocks)) saveSoon()
    }
    take()
    return () => window.clearTimeout(retry)
  }, [blocks, saveSoon, writer])

  const run = useCallback((command: Command) => {
    const editor = view.current
    if (!editor) return
    if (!editor.hasFocus()) editor.focus()
    command(editor.state, editor.dispatch, editor)
  }, [])

  return { mount, view, note, tools, editing, run, save }
}
