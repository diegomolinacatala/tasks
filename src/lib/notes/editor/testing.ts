import { EditorState, TextSelection } from 'prosemirror-state'
import type { Command, Plugin } from 'prosemirror-state'
import type { NoteLine } from '../../../types'
import { blockText } from '../model'
import { docOf, linesOf } from './schema'

/** Ayudas de los tests del editor: un estado sin navegador y las líneas escritas a la vista. */

/** `[línea, letra]`. */
export type Spot = readonly [line: number, offset: number]

const posOf = (state: Pick<EditorState, 'doc'>, [line, offset]: Spot): number => {
  let pos = 0
  for (let index = 0; index < line; index += 1) pos += state.doc.child(index).nodeSize
  return pos + 1 + offset
}

export function editorState(lines: readonly NoteLine[], from: Spot = [0, 0], to: Spot = from, plugins: Plugin[] = []): EditorState {
  const doc = docOf(lines)
  const at = { doc }
  return EditorState.create({ doc, plugins, selection: TextSelection.create(doc, posOf(at, from), posOf(at, to)) })
}

/** El estado tras la orden; `null` si no hace nada. */
export function run(state: EditorState, command: Command): EditorState | null {
  let next: EditorState | null = null
  return command(state, (tr) => (next = state.apply(tr))) ? (next ?? state) : null
}

/** `  check*:Pan` es una casilla marcada con un nivel de sangría. */
export const show = (state: Pick<EditorState, 'doc'>): string[] =>
  linesOf(state.doc).map((line) => `${'  '.repeat(line.indent ?? 0)}${line.kind}${line.checked ? '*' : ''}:${blockText(line)}`)

export const idsOf = (state: Pick<EditorState, 'doc'>): string[] => linesOf(state.doc).map((line) => line.id)

/** Dónde está el cursor, como `[línea, letra]`. */
export function cursor(state: EditorState): Spot {
  const { $head } = state.selection
  return [$head.index(0), $head.parentOffset]
}
