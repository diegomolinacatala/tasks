import type { Node as ProseNode } from 'prosemirror-model'
import type { EditorState, Transaction } from 'prosemirror-state'
import type { NoteLine } from '../../../types'
import { sameLine } from '../model'
import { attrsOf, lineOf, lineType, nodeOf } from './schema'

/** Marca de lo que llega de fuera: no hay que volver a guardarlo. */
const REMOTE = 'remote'

const fromOutside = (tr: Transaction): Transaction => tr.setMeta('addToHistory', false).setMeta(REMOTE, true)

export const isFromOutside = (tr: Transaction): boolean => tr.getMeta(REMOTE) === true

/**
 * Pone en el editor las líneas de `next` tocando solo lo que cambia: el cursor se queda donde estaba y deshacer no
 * revierte lo que escribió otro dispositivo. `null` si ya están así.
 */
export function updateLines(state: EditorState, next: readonly NoteLine[]): Transaction | null {
  if (!next.length) return null
  const { tr } = state
  const wanted = new Set(next.map((line) => line.id))
  const idAt = (index: number): string | null => {
    const node = tr.doc.maybeChild(index)
    return node ? lineOf(node).id : null
  }
  const extra: { from: number; to: number }[] = []
  state.doc.forEach((node, pos) => {
    if (!wanted.has(lineOf(node).id)) extra.push({ from: pos, to: pos + node.nodeSize })
  })
  if (extra.length === state.doc.childCount) {
    return fromOutside(tr.replaceWith(0, state.doc.content.size, next.map(nodeOf)))
  }
  for (const { from, to } of extra.reverse()) tr.delete(from, to)
  let pos = 0
  next.forEach((line, index) => {
    const here = tr.doc.maybeChild(index)
    if (here && idAt(index) === line.id) patchLine(tr, pos, here, line)
    else {
      if (here && idAt(index + 1) === line.id) {
        // La que estorba es la que se ha movido: sale y volverá en su puesto.
        tr.delete(pos, pos + here.nodeSize)
        patchLine(tr, pos, tr.doc.child(index), line)
      } else {
        removeById(tr, line.id, index)
        tr.insert(pos, nodeOf(line))
      }
    }
    pos += tr.doc.child(index).nodeSize
  })
  return tr.docChanged ? fromOutside(tr) : null
}

function removeById(tr: Transaction, id: string, from: number) {
  let pos = 0
  for (let index = 0; index < tr.doc.childCount; index += 1) {
    const node = tr.doc.child(index)
    if (index >= from && lineOf(node).id === id) {
      tr.delete(pos, pos + node.nodeSize)
      return
    }
    pos += node.nodeSize
  }
}

function patchLine(tr: Transaction, pos: number, node: ProseNode, line: NoteLine) {
  if (sameLine(lineOf(node), line)) return
  const target = nodeOf(line)
  if (node.type !== lineType || target.type !== lineType) {
    tr.replaceWith(pos, pos + node.nodeSize, target)
    return
  }
  const from = node.content.findDiffStart(target.content)
  const ends = node.content.findDiffEnd(target.content)
  if (from !== null && ends) {
    // En «aa» → «aaa» el principio y el final de lo cambiado se cruzan.
    const overlap = Math.max(0, from - Math.min(ends.a, ends.b))
    tr.replaceWith(pos + 1 + from, pos + 1 + ends.a + overlap, target.content.cut(from, ends.b + overlap))
  }
  const [was, now] = [attrsOf(node), attrsOf(target)]
  if (was.kind !== now.kind || was.indent !== now.indent || was.checked !== now.checked) tr.setNodeMarkup(pos, null, now)
}
