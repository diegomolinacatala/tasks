import { useState } from 'react'
import type { ReactNode } from 'react'
import { redo, undo } from 'prosemirror-history'
import type { Command } from 'prosemirror-state'
import { indentLines, setKind, toggleStyle } from '../../lib/notes/editor/commands'
import type { InlineStyle } from '../../lib/notes/editor/schema'
import { haptic } from '../../lib/platform/feedback'
import { useCopy } from '../../state/LanguageProvider'
import type { NoteBlockKind } from '../../types'
import { IconUndo } from '../ui/Icons'
import type { ToolState } from './editorView'
import {
  IconBullets,
  IconChecklist,
  IconDashes,
  IconIndent,
  IconLink,
  IconMarker,
  IconNumbers,
  IconOutdent,
  IconQuote,
  IconRedo,
  IconToTask,
} from './icons'

const COPY = {
  es: {
    tools: 'Formato',
    format: 'Formato del texto',
    check: 'Lista de casillas',
    bullet: 'Lista con viñetas',
    dash: 'Lista con guiones',
    number: 'Lista numerada',
    quote: 'Cita',
    outdent: 'Menos sangría',
    indent: 'Más sangría',
    undo: 'Deshacer',
    redo: 'Rehacer',
    task: 'Añadir esta línea a mis tareas',
    link: 'Enlace',
    kinds: { title: 'Título', heading: 'Encabezado', subheading: 'Subtítulo', body: 'Cuerpo', mono: 'Mono' },
    styles: { bold: 'Negrita', italic: 'Cursiva', underline: 'Subrayado', strike: 'Tachado', highlight: 'Resaltado' },
    letters: { bold: 'N', italic: 'K', underline: 'S', strike: 'T' },
  },
  en: {
    tools: 'Formatting',
    format: 'Text format',
    check: 'Checklist',
    bullet: 'Bulleted list',
    dash: 'Dashed list',
    number: 'Numbered list',
    quote: 'Quote',
    outdent: 'Decrease indent',
    indent: 'Increase indent',
    undo: 'Undo',
    redo: 'Redo',
    task: 'Add this line to my tasks',
    link: 'Link',
    kinds: { title: 'Title', heading: 'Heading', subheading: 'Subheading', body: 'Body', mono: 'Mono' },
    styles: { bold: 'Bold', italic: 'Italic', underline: 'Underline', strike: 'Strikethrough', highlight: 'Highlight' },
    letters: { bold: 'B', italic: 'I', underline: 'U', strike: 'S' },
  },
} as const

const TEXT_KINDS = ['title', 'heading', 'subheading', 'body', 'mono'] as const
const LETTER_STYLES = ['bold', 'italic', 'underline', 'strike'] as const
const LIST_KINDS: readonly { kind: 'bullet' | 'dash' | 'number'; Icon: typeof IconBullets }[] = [
  { kind: 'bullet', Icon: IconBullets },
  { kind: 'dash', Icon: IconDashes },
  { kind: 'number', Icon: IconNumbers },
]

interface NoteToolsProps {
  tools: ToolState
  run: (command: Command) => void
  onLink: () => void
  /** La línea del cursor, a las tareas. */
  onTask: () => void
  /** En el ordenador el formato está siempre a la vista. */
  inline: boolean
}

interface ToolProps {
  label: string
  on?: boolean
  disabled?: boolean
  className?: string
  onClick: () => void
  children: ReactNode
}

function Tool({ label, on, disabled, className = '', onClick, children }: ToolProps) {
  return (
    <button
      type="button"
      className={`note-tool ${on ? 'is-on' : ''} ${className}`}
      aria-label={label}
      title={label}
      aria-pressed={on}
      disabled={disabled}
      onClick={() => {
        haptic('selection')
        onClick()
      }}
    >
      {children}
    </button>
  )
}

/**
 * Los botones del editor, encima del teclado: casillas, sangría, deshacer y, tras «Aa», los estilos de Notas. Ninguno
 * quita el foco a la nota: el teclado no se mueve.
 */
export function NoteTools({ tools, run, onLink, onTask, inline }: NoteToolsProps) {
  const copy = useCopy(COPY)
  const [open, setOpen] = useState(false)
  const showFormat = open || inline
  const kind = (value: NoteBlockKind) => () => run(setKind(value))
  const style = (value: InlineStyle) => () => run(toggleStyle(value))

  return (
    <div className={`note-tools ${inline ? 'is-inline' : ''}`} role="toolbar" aria-label={copy.tools} onMouseDown={(event) => event.preventDefault()}>
      {showFormat && (
        <div className="note-format">
          <div className="note-format__kinds">
            {TEXT_KINDS.map((value) => (
              <button
                key={value}
                type="button"
                className={`note-kind note-kind--${value} ${tools.kind === value ? 'is-on' : ''}`}
                aria-pressed={tools.kind === value}
                onClick={() => {
                  haptic('selection')
                  run(setKind(value))
                }}
              >
                {copy.kinds[value]}
              </button>
            ))}
          </div>
          <div className="note-format__row">
            <span className="note-format__group">
              {LETTER_STYLES.map((value) => (
                <Tool key={value} label={copy.styles[value]} on={tools.styles[value]} className={`note-tool--${value}`} onClick={style(value)}>
                  <span aria-hidden="true">{copy.letters[value]}</span>
                </Tool>
              ))}
              <Tool label={copy.styles.highlight} on={tools.styles.highlight} onClick={style('highlight')}>
                <IconMarker size={19} />
              </Tool>
              <Tool label={copy.link} on={tools.link} onClick={onLink}>
                <IconLink size={19} />
              </Tool>
            </span>
            <span className="note-format__group">
              {LIST_KINDS.map(({ kind: value, Icon }) => (
                <Tool key={value} label={copy[value]} on={tools.kind === value} onClick={kind(value)}>
                  <Icon size={20} />
                </Tool>
              ))}
              <Tool label={copy.quote} on={tools.kind === 'quote'} onClick={kind('quote')}>
                <IconQuote size={20} />
              </Tool>
            </span>
          </div>
        </div>
      )}
      <div className="note-tools__row">
        {!inline && (
          <Tool label={copy.format} on={open} className="note-tool--aa" onClick={() => setOpen((now) => !now)}>
            <span aria-hidden="true">Aa</span>
          </Tool>
        )}
        <Tool label={copy.check} on={tools.kind === 'check'} onClick={kind('check')}>
          <IconChecklist size={21} />
        </Tool>
        <Tool label={copy.outdent} disabled={!tools.canOutdent} onClick={() => run(indentLines(-1))}>
          <IconOutdent size={20} />
        </Tool>
        <Tool label={copy.indent} disabled={!tools.canIndent} onClick={() => run(indentLines(1))}>
          <IconIndent size={20} />
        </Tool>
        <Tool label={copy.task} onClick={onTask}>
          <IconToTask size={21} />
        </Tool>
        <span className="note-tools__gap" />
        <Tool label={copy.undo} disabled={!tools.canUndo} onClick={() => run(undo)}>
          <IconUndo size={19} />
        </Tool>
        <Tool label={copy.redo} disabled={!tools.canRedo} onClick={() => run(redo)}>
          <IconRedo size={19} />
        </Tool>
      </div>
    </div>
  )
}
