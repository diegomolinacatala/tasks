import { useEffect, useMemo, useState } from 'react'
import { parseTask } from '../../lib/parse'
import { haptic } from '../../lib/platform/feedback'
import { useCopy } from '../../state/LanguageProvider'
import { IconChecklist, IconIndent, IconOutdent, IconRedo, IconToTask } from '../notes/icons'
import { IconBell, IconCheck, IconUndo } from '../ui/Icons'
import { reducedMotion } from './motion'
import '../task/task.css'
import './notes-plate.css'

const COPY = {
  es: {
    title: 'Viaje a Lisboa con Carlota',
    lines: ['Reservar el hotel', 'Los pasaportes', 'Llamar a Sarita mañana a las 6'],
    toTask: 'Añadir esta línea a mis tareas',
    label: 'Una nota con su título y sus casillas, que se marcan con el dedo. Un botón pasa la línea a las tareas.',
  },
  en: {
    title: 'Trip to Lisbon with Carlota',
    lines: ['Book the hotel', 'Passports', 'Call Sarita tomorrow at 6pm'],
    toTask: 'Add this line to my tasks',
    label: 'A note with its title and its checkboxes, checked with your finger. One button turns the line into a task.',
  },
} as const

const TYPE_MS = 36
/** Al acabar un renglón, lo que tarda en empezar el siguiente. */
const BREAK_MS = 340
const START_MS = 500

/**
 * Una nota que se escribe sola: el título y tres casillas. Los círculos se marcan con el dedo y el botón marcado
 * de la barra pasa la última línea a las tareas con el analizador de verdad («mañana a las 6» es su día y su
 * hora). Con el movimiento reducido ya está escrita.
 */
export function NotesScene() {
  const copy = useCopy(COPY)
  const still = useMemo(reducedMotion, [])
  const script = useMemo<readonly string[]>(() => [copy.title, ...copy.lines], [copy])
  const last = script.length - 1
  const [at, setAt] = useState(() => (still ? { line: last, typed: script[last]!.length } : { line: 0, typed: 0 }))
  const [checked, setChecked] = useState<ReadonlySet<number>>(() => new Set())
  const [sent, setSent] = useState(false)
  const task = useMemo(() => parseTask(script[last]!, Date.now(), null), [script, last])
  const current = script[at.line]!
  const isWritten = at.line === last && at.typed === current.length

  useEffect(() => {
    if (isWritten) return
    const isBreak = at.typed === current.length
    const delay = isBreak ? BREAK_MS : at.line === 0 && at.typed === 0 ? START_MS : TYPE_MS + ((at.typed * 11) % 26)
    const timer = window.setTimeout(() => setAt(isBreak ? { line: at.line + 1, typed: 0 } : { ...at, typed: at.typed + 1 }), delay)
    return () => window.clearTimeout(timer)
  }, [at, current, isWritten])

  const toggle = (line: number) => {
    haptic(checked.has(line) ? 'tap' : 'success')
    setChecked((lines) => new Set(lines.has(line) ? [...lines].filter((entry) => entry !== line) : [...lines, line]))
  }

  const send = () => {
    haptic(sent ? 'selection' : 'success')
    // Sin esperar a que acabe de escribirse.
    setAt({ line: last, typed: script[last]!.length })
    setSent(true)
  }

  const textOf = (line: number) => (line < at.line ? script[line]! : line === at.line ? current.slice(0, at.typed) : '')
  const caret = (line: number) => !still && line === at.line && <i className="scene__caret" />

  return (
    <div className="scene scene--notes">
      <p className="sr-only">{copy.label}</p>
      <div className="scene__leaf">
        <p className="scene__leaf-title">
          {textOf(0)}
          {caret(0)}
        </p>
        <ul className="scene__leaf-lines">
          {copy.lines.map((_, index) => {
            const line = index + 1
            if (line > at.line) return null
            const isOn = checked.has(line)
            return (
              <li key={line} className="scene__leaf-line">
                <button type="button" className={`row scene__leaf-check ${isOn ? 'is-done' : ''}`} aria-pressed={isOn} onClick={() => toggle(line)}>
                  <span className="row__check" aria-hidden="true">
                    <IconCheck size={13} strokeWidth={2.5} />
                  </span>
                  <span className="scene__leaf-text">
                    {textOf(line)}
                    {caret(line)}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
      {sent && (
        <p className="scene__leaf-task" role="status">
          <span className="row__check" aria-hidden="true" />
          <span className="scene__row-main">
            <span className="row__title">{task.title}</span>
            <span className="scene__meta">
              <IconBell size={11} strokeWidth={2} />
              {task.label}
            </span>
          </span>
        </p>
      )}
      <div className="scene__leaf-tools">
        <span className="scene__leaf-key scene__leaf-key--aa" aria-hidden="true">
          Aa
        </span>
        <span className="scene__leaf-key is-on" aria-hidden="true">
          <IconChecklist size={20} />
        </span>
        <span className="scene__leaf-key" aria-hidden="true">
          <IconOutdent size={19} />
        </span>
        <span className="scene__leaf-key" aria-hidden="true">
          <IconIndent size={19} />
        </span>
        <button type="button" className={`scene__leaf-key scene__leaf-send ${sent || !isWritten ? '' : 'is-hinting'}`} aria-label={copy.toTask} onClick={send}>
          <IconToTask size={21} />
        </button>
        <span className="scene__leaf-key scene__leaf-key--end" aria-hidden="true">
          <IconUndo size={18} />
        </span>
        <span className="scene__leaf-key" aria-hidden="true">
          <IconRedo size={18} />
        </span>
      </div>
    </div>
  )
}
