import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { expiredNotes } from '../../lib/notes/list'
import type { OpenNote } from '../../lib/notes/open'
import { isNative } from '../../lib/platform'
import { haptic } from '../../lib/platform/feedback'
import { track } from '../../lib/stats/bus'
import { useCurrentDay } from '../../hooks/useToday'
import { useCopy } from '../../state/LanguageProvider'
import { useAppState, useDispatch } from '../../state/StoreProvider'
import { NotePage } from './NotePage'
import { ENTER_EASE, ENTER_MS, LEAVE_EASE, LEAVE_MS, place, settle } from './stageMotion'
import './note-page.css'

const COPY = {
  es: { back: 'Volver', notes: 'Notas', pick: 'Sin notas.' },
  en: { back: 'Back', notes: 'Notes', pick: 'No notes.' },
} as const

/** Se tira para volver desde este borde. Hasta que el dedo va claramente de lado puede ser un toque o el scroll. */
const EDGE_PX = 24
const SLOP_PX = 8
/** Arrastrada más allá de esto (parte del ancho), o de un golpe (px/ms), se cierra. */
const CLOSE_AT = 0.4
const FLICK = 0.45
const FLICK_MIN_PX = 24

interface EdgeDrag {
  id: number
  x: number
  y: number
  /** Ya va de lado: la nota sigue al dedo. */
  going: boolean
  at: number
  samples: { x: number; t: number }[]
}

interface NoteStageProps {
  /** La nota que se ve; `null`, ninguna. */
  open: OpenNote | null
  /** En un ordenador, a la derecha de la lista. */
  inline: boolean
  /** Se abrió desde la pestaña Notas (si no, desde una tarea). */
  fromNotes: boolean
  onClose: () => void
}

/** Las eliminadas hace más de 30 días se borran del todo: al abrir la app y al cambiar de día. */
function useTrashCleanup() {
  const { notes } = useAppState()
  const dispatch = useDispatch()
  const today = useCurrentDay()
  useEffect(() => {
    const ids = expiredNotes(notes, Date.now())
    if (ids.length) dispatch({ type: 'note/purge', ids })
  }, [today]) // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * En el iPhone, sin la barra que iOS pone encima del teclado (las flechas y «OK») mientras se está en Notas: la nota
 * lleva la suya. Se quita ya al entrar en la pestaña, antes de que salga el teclado, para que no llegue a verse.
 */
function useBareKeyboard(bare: boolean) {
  useEffect(() => {
    if (!isNative || !bare) return
    const set = (hidden: boolean) =>
      void import('../../lib/platform/native').then(({ TasksNative }) => TasksNative.setKeyboardBar({ hidden })).catch(() => undefined)
    set(true)
    return () => set(false)
  }, [bare])
}

/**
 * La nota abierta por encima de lo que se estuviera viendo: entra por la derecha y vuelve con el dedo desde el borde,
 * como en el iPhone. Ocupa justo lo que se ve encima del teclado, aunque iOS mueva la pantalla al sacarlo.
 */
export function NoteStage({ open, inline, fromNotes, onClose }: NoteStageProps) {
  const copy = useCopy(COPY)
  // Al cerrar, sigue montada mientras se va.
  const [live, setLive] = useState<OpenNote | null>(open)
  if (open && open !== live) setLive(open)
  const stage = useRef<HTMLDivElement>(null)
  const shown = useRef(false)
  const drag = useRef<EdgeDrag | null>(null)
  useTrashCleanup()
  useBareKeyboard(fromNotes || open !== null)

  useEffect(() => {
    if (live) track('sheet/note')
  }, [live])

  useLayoutEffect(() => {
    const node = stage.current
    if (inline || !node) {
      shown.current = Boolean(open)
      settle()
      if (!open) setLive(null)
      return
    }
    if (!open) {
      shown.current = false
      place(node, 0, `${LEAVE_MS}ms ${LEAVE_EASE}`)
      const timer = window.setTimeout(() => {
        settle()
        setLive(null)
      }, LEAVE_MS)
      return () => window.clearTimeout(timer)
    }
    if (open.isNew) {
      shown.current = true
      // Se abre ya en su sitio (sube y aparece): iOS solo coloca bien el cursor si lo que se enfoca está en la
      // pantalla. La lista de debajo se aparta cuando ya no se ve, para volver igual que en las demás.
      const timer = window.setTimeout(() => place(node, 1), ENTER_MS)
      return () => window.clearTimeout(timer)
    }
    // De una nota a otra no vuelve a entrar.
    if (shown.current) return
    shown.current = true
    place(node, 0)
    void node.offsetWidth
    place(node, 1, `${ENTER_MS}ms ${ENTER_EASE}`)
  }, [open, inline])

  // La parte de la pantalla que deja libre el teclado; iOS además la desplaza para enseñar el cursor.
  const mounted = live !== null
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const node = stage.current
    if (inline || !viewport || !node) return
    const fit = () => {
      // Con la pantalla ampliada con dos dedos no hay teclado que medir.
      if (Math.abs(viewport.scale - 1) > 0.01) return
      node.style.top = `${Math.round(viewport.offsetTop)}px`
      node.style.height = `${Math.round(viewport.height)}px`
    }
    fit()
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
      node.style.top = ''
      node.style.height = ''
    }
  }, [inline, mounted])

  useEffect(() => settle, [])

  // Encima de todo: los avisos salen arriba (abajo están los botones) y el foco pasa a la nota.
  const covers = open !== null && !inline
  useEffect(() => {
    if (!covers) return
    const root = document.documentElement
    // Una nueva ya tiene el foco dentro: volver a él al cerrarla sacaría otra vez el teclado.
    const { activeElement } = document
    const before = activeElement instanceof HTMLElement && !stage.current?.contains(activeElement) ? activeElement : null
    root.classList.add('has-note')
    const page = stage.current?.querySelector<HTMLElement>('.note-page')
    if (page && !page.contains(document.activeElement)) page.focus({ preventScroll: true })
    return () => {
      root.classList.remove('has-note')
      if (before?.isConnected) before.focus({ preventScroll: true })
    }
  }, [covers])

  useEffect(() => {
    if (!covers) return
    const onKey = (event: KeyboardEvent) => {
      // Escribiendo, el primer Escape es del editor (suelta el teclado).
      if (event.key !== 'Escape' || event.defaultPrevented || document.documentElement.classList.contains('has-sheet')) return
      const { activeElement } = document
      if (activeElement instanceof HTMLElement && activeElement.isContentEditable) activeElement.blur()
      else onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [covers, onClose])

  if (!live) return inline ? <div className="note-stage is-inline is-empty">{copy.pick}</div> : null

  const onEdgeDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!open || inline || !event.isPrimary || event.pointerType === 'mouse' || event.clientX > EDGE_PX) return
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, going: false, at: 0, samples: [] }
  }
  const onEdgeMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (!current || event.pointerId !== current.id || !stage.current) return
    if (!current.going) {
      const [dx, dy] = [event.clientX - current.x, Math.abs(event.clientY - current.y)]
      if (Math.max(dx, dy) < SLOP_PX) return
      if (dy > dx) {
        drag.current = null
        return
      }
      current.going = true
      current.x = event.clientX
      event.currentTarget.setPointerCapture(event.pointerId)
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    }
    current.at = Math.max(0, event.clientX - current.x)
    current.samples = [...current.samples.slice(-5), { x: event.clientX, t: event.timeStamp }]
    place(stage.current, 1 - current.at / stage.current.offsetWidth)
  }
  const onEdgeUp = () => {
    const current = drag.current
    drag.current = null
    if (!current?.going || !stage.current) return
    const [first, last] = [current.samples[0]!, current.samples[current.samples.length - 1]!]
    const speed = last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0
    if (current.at / stage.current.offsetWidth > CLOSE_AT || (speed > FLICK && current.at > FLICK_MIN_PX)) {
      haptic('selection')
      onClose()
    } else place(stage.current, 1, `${LEAVE_MS}ms ${ENTER_EASE}`)
  }

  return (
    <div
      ref={stage}
      className={`note-stage ${inline ? 'is-inline' : ''} ${live.isNew ? 'is-rising' : ''}`}
      onPointerDown={onEdgeDown}
      onPointerMove={onEdgeMove}
      onPointerUp={onEdgeUp}
      onPointerCancel={onEdgeUp}
    >
      {!inline && <div className="note-stage__scrim" aria-hidden="true" />}
      <NotePage key={live.id} open={live} inline={inline} back={fromNotes ? copy.notes : copy.back} onBack={onClose} />
    </div>
  )
}
