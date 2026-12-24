import type { Node as ProseNode } from 'prosemirror-model'
import { NodeSelection, Selection, TextSelection } from 'prosemirror-state'
import type { Command, EditorState, Transaction } from 'prosemirror-state'
import type { NoteBlockKind } from '../../../types'
import { createId } from '../../id'
import { MAX_INDENT, canIndent, isListKind } from '../model'
import { attrsOf, lineAttrs, lineType, markType, opaqueType } from './schema'
import type { InlineStyle, LineAttrs } from './schema'

/** Lo que hace cada tecla y cada botón del editor. Todo sobre líneas sueltas: no hay cajas que abrir ni cerrar. */

export interface PlacedLine {
  node: ProseNode
  pos: number
}

/** Las líneas de texto que toca la selección. */
export function selectedLines({ doc, selection }: Pick<EditorState, 'doc' | 'selection'>): PlacedLine[] {
  const found: PlacedLine[] = []
  doc.nodesBetween(selection.from, selection.to, (node, pos) => {
    if (node.type === lineType) found.push({ node, pos })
    return false
  })
  return found
}

function setLines(state: EditorState, change: (attrs: LineAttrs) => LineAttrs, dispatch?: (tr: Transaction) => void): boolean {
  const lines = selectedLines(state)
    .map(({ node, pos }) => ({ pos, was: attrsOf(node), next: change(attrsOf(node)) }))
    .filter(({ was, next }) => next !== was)
  if (!lines.length) return false
  if (dispatch) dispatch(lines.reduce((tr, { pos, next }) => tr.setNodeMarkup(pos, null, next), state.tr).scrollIntoView())
  return true
}

const withKind = (attrs: LineAttrs, kind: NoteBlockKind): LineAttrs => ({ ...attrs, kind, indent: canIndent(kind) ? attrs.indent : 0, checked: false })

/** El tipo de las líneas elegidas, si es el mismo en todas. */
export function currentKind(state: EditorState): NoteBlockKind | null {
  const kinds = new Set(selectedLines(state).map(({ node }) => attrsOf(node).kind))
  return kinds.size === 1 ? [...kinds][0]! : null
}

/** Pone un tipo a las líneas elegidas; volver a pedir el que ya tienen las deja en texto corriente. */
export const setKind =
  (kind: NoteBlockKind): Command =>
  (state, dispatch) => {
    const next = currentKind(state) === kind ? 'body' : kind
    return setLines(state, (attrs) => (attrs.kind === next ? attrs : withKind(attrs, next)), dispatch)
  }

export const indentLines =
  (by: 1 | -1): Command =>
  (state, dispatch) =>
    setLines(
      state,
      (attrs) => {
        const indent = Math.min(MAX_INDENT, Math.max(0, attrs.indent + by))
        return !canIndent(attrs.kind) || indent === attrs.indent ? attrs : { ...attrs, indent }
      },
      dispatch,
    )

/** Marca (o desmarca, si ya lo estaban todas) las casillas elegidas. */
export const toggleChecks: Command = (state, dispatch) => {
  const checks = selectedLines(state).filter(({ node }) => attrsOf(node).kind === 'check')
  const checked = !checks.every(({ node }) => attrsOf(node).checked)
  return setLines(state, (attrs) => (attrs.kind !== 'check' || attrs.checked === checked ? attrs : { ...attrs, checked }), dispatch)
}

/** Tocar el círculo de una casilla. */
export const toggleCheckAt =
  (pos: number): Command =>
  (state, dispatch) => {
    const node = state.doc.nodeAt(pos)
    if (!node || node.type !== lineType || attrsOf(node).kind !== 'check') return false
    dispatch?.(state.tr.setNodeMarkup(pos, null, { ...attrsOf(node), checked: !attrsOf(node).checked }))
    return true
  }

/** Quita de la nota las casillas marcadas. */
export const removeChecked: Command = (state, dispatch) => {
  const checked: PlacedLine[] = []
  state.doc.forEach((node, pos) => {
    if (node.type === lineType && attrsOf(node).kind === 'check' && attrsOf(node).checked) checked.push({ node, pos })
  })
  if (!checked.length) return false
  if (dispatch) {
    const { tr } = state
    if (checked.length === state.doc.childCount) dispatch(tr.replaceWith(0, state.doc.content.size, lineType.create(lineAttrs())))
    else dispatch(checked.reduceRight((acc, { node, pos }) => acc.delete(pos, pos + node.nodeSize), tr))
  }
  return true
}

/** Deja todas las casillas sin marcar (una lista que se vuelve a usar). */
export const uncheckAll: Command = (state, dispatch) => {
  const { tr } = state
  state.doc.forEach((node, pos) => {
    if (node.type === lineType && attrsOf(node).checked) tr.setNodeMarkup(pos, null, { ...attrsOf(node), checked: false })
  })
  if (!tr.docChanged) return false
  dispatch?.(tr)
  return true
}

/** El tipo de la línea que nace debajo: tras un título se sigue en texto corriente; en una lista, la lista. */
const following = (kind: NoteBlockKind): NoteBlockKind => (isListKind(kind) || kind === 'quote' || kind === 'mono' ? kind : 'body')

/** En una línea en blanco, Intro no añade otra: sale de la lista (o de la cita), un nivel cada vez. */
function leaves(state: EditorState, pos: number, node: ProseNode): LineAttrs | null {
  const attrs = attrsOf(node)
  if (node.content.size) return null
  if (attrs.indent) return { ...attrs, indent: attrs.indent - 1 }
  if (isListKind(attrs.kind) || attrs.kind === 'quote') return withKind(attrs, 'body')
  if (attrs.kind !== 'mono') return null
  // El texto monoespaciado admite líneas en blanco: se sale a la segunda.
  const before = state.doc.resolve(pos).nodeBefore
  return before && before.type === lineType && attrsOf(before).kind === 'mono' && !before.content.size ? withKind(attrs, 'body') : null
}

/** Intro. `plain` (con mayúsculas) sigue debajo sin viñeta, a la misma altura. */
const enter =
  (plain: boolean): Command =>
  (state, dispatch) => {
    const { selection } = state
    if (selection instanceof NodeSelection) {
      if (dispatch) {
        const at = selection.to
        const tr = state.tr.insert(at, lineType.create(lineAttrs()))
        dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView())
      }
      return true
    }
    if (!(selection instanceof TextSelection)) return false
    const { $from } = selection
    const out = selection.empty && !plain ? leaves(state, $from.before(), $from.parent) : null
    if (out) {
      dispatch?.(state.tr.setNodeMarkup($from.before(), null, out).scrollIntoView())
      return true
    }
    if (!dispatch) return true
    const styles = state.storedMarks ?? (selection.$to.parentOffset ? $from.marks() : null)
    const tr = selection.empty ? state.tr : state.tr.deleteSelection()
    const $at = tr.selection.$from
    const attrs = attrsOf($at.parent)
    const kind = plain && isListKind(attrs.kind) ? 'body' : following(attrs.kind)
    if ($at.parentOffset === 0 && $at.parent.content.size) {
      // La línea en blanco nace encima: la que lleva el texto sigue siendo la misma.
      tr.insert($at.before(), lineType.create(lineAttrs({ kind, indent: canIndent(kind) ? attrs.indent : 0 })))
    } else {
      const atEnd = $at.parentOffset === $at.parent.content.size
      const next = atEnd ? kind : plain ? kind : attrs.kind
      tr.split($at.pos, 1, [{ type: lineType, attrs: lineAttrs({ id: createId(), kind: next, indent: canIndent(next) ? attrs.indent : 0 }) }])
      if (styles && next === attrs.kind) tr.ensureMarks(styles)
    }
    dispatch(tr.scrollIntoView())
    return true
  }

export const splitLine = enter(false)
export const splitPlain = enter(true)

const cursorOf = (state: EditorState) => (state.selection instanceof TextSelection ? state.selection.$cursor : null)

/** Retroceso al principio de una línea: primero se va la viñeta (o la cita, o la sangría) y después se junta con la de arriba. */
export const backspaceAtStart: Command = (state, dispatch) => {
  const $cursor = cursorOf(state)
  if (!$cursor || $cursor.parentOffset > 0) return false
  const attrs = attrsOf($cursor.parent)
  const pos = $cursor.before()
  if (isListKind(attrs.kind) || attrs.kind === 'quote' || attrs.indent) {
    dispatch?.(state.tr.setNodeMarkup(pos, null, { ...withKind(attrs, 'body'), indent: 0 }).scrollIntoView())
    return true
  }
  const before = state.doc.resolve(pos).nodeBefore
  if (!before) return false
  if (before.type === opaqueType) {
    dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, pos - before.nodeSize)))
    return true
  }
  // Una línea en blanco encima se quita entera: la de abajo conserva su tipo.
  dispatch?.((before.content.size ? state.tr.join(pos) : state.tr.delete(pos - before.nodeSize, pos)).scrollIntoView())
  return true
}

/** Suprimir al final de una línea: trae la siguiente. */
export const deleteAtEnd: Command = (state, dispatch) => {
  const $cursor = cursorOf(state)
  if (!$cursor || $cursor.parentOffset < $cursor.parent.content.size) return false
  const pos = $cursor.after()
  const after = state.doc.resolve(pos).nodeAfter
  if (!after) return false
  if (after.type === opaqueType) {
    dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, pos)))
    return true
  }
  if (dispatch) {
    const tr = $cursor.parent.content.size ? state.tr.join(pos) : state.tr.delete($cursor.before(), pos)
    dispatch(tr.scrollIntoView())
  }
  return true
}

/** Sube o baja las líneas elegidas un puesto (con el teclado de un ordenador). */
export const moveLines =
  (by: 1 | -1): Command =>
  (state, dispatch) => {
    const { $from, $to } = state.selection
    const [first, last] = [$from.index(0), Math.max($from.index(0), $to.index(0))]
    const jumped = state.doc.maybeChild(by < 0 ? first - 1 : last + 1)
    if (!jumped) return false
    if (dispatch) {
      const start = $from.start(0) === 0 && $from.depth ? $from.before(1) : $from.pos
      const end = $to.depth ? $to.after(1) : $to.pos
      const { tr } = state
      if (by < 0) tr.delete(start - jumped.nodeSize, start).insert(end - jumped.nodeSize, jumped)
      else tr.delete(end, end + jumped.nodeSize).insert(start, jumped)
      dispatch(tr.scrollIntoView())
    }
    return true
  }

/** Los estilos de lo elegido (o de lo que se va a escribir). */
export function hasStyle(state: EditorState, style: InlineStyle): boolean {
  const type = markType(style)
  const { from, to, empty, $from } = state.selection
  if (empty) return Boolean(type.isInSet(state.storedMarks ?? $from.marks()))
  let [any, all] = [false, true]
  state.doc.nodesBetween(from, to, (node) => {
    if (!node.isText) return
    any = true
    if (!type.isInSet(node.marks)) all = false
  })
  return any && all
}

export const toggleStyle =
  (style: InlineStyle): Command =>
  (state, dispatch) => {
    if (!selectedLines(state).length) return false
    if (dispatch) {
      const type = markType(style)
      const { from, to, empty } = state.selection
      const on = hasStyle(state, style)
      const { tr } = state
      if (empty) dispatch(on ? tr.removeStoredMark(type) : tr.addStoredMark(type.create()))
      else dispatch((on ? tr.removeMark(from, to, type) : tr.addMark(from, to, type.create())).scrollIntoView())
    }
    return true
  }

export interface LinkSpot {
  from: number
  to: number
  /** El enlace que ya hay ahí. */
  href: string | null
  text: string
}

/** Lo que se va a enlazar: lo elegido o, con el cursor suelto, el enlace o la palabra en que está. */
export function linkSpot(state: EditorState): LinkSpot | null {
  const { selection, doc } = state
  if (!(selection instanceof TextSelection) || !selection.$from.sameParent(selection.$to)) return null
  const { $from, from, to, empty } = selection
  const found = linkRuns($from.parent, $from.start()).find((run) => (empty ? from >= run.from && from <= run.to : from < run.to && to > run.from))
  if (found) return { ...found, text: doc.textBetween(found.from, found.to) }
  if (!empty) return { from, to, href: null, text: doc.textBetween(from, to) }
  const { textContent } = $from.parent
  const left = /\S*$/.exec(textContent.slice(0, $from.parentOffset))![0]
  const right = /^\S*/.exec(textContent.slice($from.parentOffset))![0]
  return { from: from - left.length, to: from + right.length, href: null, text: left + right }
}

/** Los enlaces de una línea. Uno con media palabra en negrita son dos trozos seguidos: cuenta como uno. */
function linkRuns(line: ProseNode, start: number): { from: number; to: number; href: string }[] {
  const runs: { from: number; to: number; href: string }[] = []
  line.forEach((child, offset) => {
    const mark = markType('link').isInSet(child.marks)
    if (!mark) return
    const href = String((mark.attrs as { href: unknown }).href)
    const [from, to] = [start + offset, start + offset + child.nodeSize]
    const last = runs[runs.length - 1]
    if (last && last.href === href && last.to === from) runs[runs.length - 1] = { ...last, to }
    else runs.push({ from, to, href })
  })
  return runs
}

/** Pone (o quita, con `null`) el enlace de un tramo; sin texto que enlazar, escribe la dirección. */
export const setLink =
  (spot: Pick<LinkSpot, 'from' | 'to'>, href: string | null, text?: string): Command =>
  (state, dispatch) => {
    const type = markType('link')
    const { tr } = state
    const { from, to } = spot
    if (to > state.doc.content.size) return false
    if (href === null) tr.removeMark(from, to, type)
    else {
      const written = text?.trim() || (from === to ? href.replace(/^(?:https?:\/\/|mailto:|tel:)/i, '') : '')
      if (written && written !== state.doc.textBetween(from, to)) tr.insertText(written, from, to)
      const end = written ? from + written.length : to
      tr.removeMark(from, end, type).addMark(from, end, type.create({ href }))
      tr.setSelection(Selection.near(tr.doc.resolve(end), -1)).removeStoredMark(type)
    }
    dispatch?.(tr.scrollIntoView())
    return true
  }
