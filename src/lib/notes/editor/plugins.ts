import { baseKeymap, chainCommands, deleteSelection, selectAll } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { InputRule, inputRules, undoInputRule } from 'prosemirror-inputrules'
import { keymap } from 'prosemirror-keymap'
import type { Node as ProseNode } from 'prosemirror-model'
import { Plugin } from 'prosemirror-state'
import type { Command } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import type { NoteBlockKind } from '../../../types'
import { createId } from '../../id'
import { linksIn } from '../links'
import type { LinkRange } from '../links'
import { MAX_NOTE_CHARS, MAX_NOTE_LINES } from '../model'
import { numberLabels } from '../text'
import {
  backspaceAtStart,
  deleteAtEnd,
  indentLines,
  moveLines,
  setKind,
  splitLine,
  splitPlain,
  toggleChecks,
  toggleStyle,
} from './commands'
import { isFromOutside } from './remote'
import { attrsOf, lineType, linesOf, opaqueType } from './schema'

/** Cada línea con su id: al partir, pegar o deshacer puede nacer alguna sin él, o dos con el mismo. */
const ids = new Plugin({
  appendTransaction: (transactions, _old, state) => {
    if (!transactions.some((tr) => tr.docChanged)) return null
    const seen = new Set<string>()
    const { tr } = state
    state.doc.forEach((node, pos) => {
      const { id } = node.attrs as { id: string }
      if (id && !seen.has(id)) seen.add(id)
      else tr.setNodeMarkup(pos, null, { ...node.attrs, id: createId() })
    })
    return tr.docChanged ? tr : null
  },
})

/** Letras de una nota: lo que mide sin contar las líneas. */
export const charsIn = (doc: ProseNode): number => doc.content.size - 2 * doc.childCount

const fits = (doc: ProseNode): boolean => doc.childCount <= MAX_NOTE_LINES && charsIn(doc) <= MAX_NOTE_CHARS

/** Una nota no crece sin fin. Lo que ya se pasaba (de otro dispositivo) se puede seguir recortando. */
const limits = (onLimit: () => void) =>
  new Plugin({
    filterTransaction: (tr) => {
      if (!tr.docChanged || fits(tr.doc)) return true
      if (tr.doc.content.size <= tr.before.content.size && tr.doc.childCount <= tr.before.childCount) return true
      // Lo que llega de otro dispositivo entra siempre: ya está guardado.
      if (isFromOutside(tr)) return true
      onLimit()
      return false
    },
  })

const linkCache = new WeakMap<ProseNode, readonly LinkRange[]>()

function linksOf(node: ProseNode): readonly LinkRange[] {
  const known = linkCache.get(node)
  if (known) return known
  const found = node.type === lineType && attrsOf(node).kind !== 'mono' ? linksIn(node.textContent) : []
  linkCache.set(node, found)
  return found
}

/** Lo que se ve y no se guarda: los números de las listas, las direcciones escritas tal cual y la pista de una nota vacía. */
function decorate(doc: ProseNode, placeholder: string): DecorationSet {
  const found: Decoration[] = []
  const lines = linesOf(doc)
  const numbers = lines.some((line) => line.kind === 'number') ? numberLabels(lines) : null
  doc.forEach((node, pos, index) => {
    const number = numbers?.[index]
    if (number) found.push(Decoration.node(pos, pos + node.nodeSize, { 'data-number': `${number}.` }))
    for (const { from, to, href } of linksOf(node)) {
      found.push(Decoration.inline(pos + 1 + from, pos + 1 + to, { nodeName: 'a', href, rel: 'noopener noreferrer', target: '_blank' }))
    }
  })
  const only = doc.childCount === 1 ? doc.firstChild : null
  if (only && only.type !== opaqueType && !only.content.size) found.push(Decoration.node(0, only.nodeSize, { 'data-placeholder': placeholder }))
  return DecorationSet.create(doc, found)
}

const extras = (placeholder: string) => {
  const plugin: Plugin<DecorationSet> = new Plugin<DecorationSet>({
    state: {
      init: (_config, state) => decorate(state.doc, placeholder),
      apply: (tr, value) => (tr.docChanged ? decorate(tr.doc, placeholder) : value),
    },
    props: { decorations: (state) => plugin.getState(state) },
  })
  return plugin
}

/** «- », «* », «1. » o «[] » al empezar una línea la hacen lista, como en Notas. Retroceso justo después lo deshace. */
const starts = (test: RegExp, kind: NoteBlockKind) =>
  new InputRule(test, (state, _match, start, end) => {
    const $start = state.doc.resolve(start)
    const attrs = attrsOf($start.parent)
    if ($start.parent.type !== lineType || attrs.kind !== 'body') return null
    return state.tr.delete(start, end).setNodeMarkup($start.before(), null, { ...attrs, kind })
  })

const lists = inputRules({
  rules: [starts(/^[-–]\s$/, 'dash'), starts(/^[*•]\s$/, 'bullet'), starts(/^1[.)]\s$/, 'number'), starts(/^\[\s?\]\s$/, 'check')],
})

/** Con Escape se suelta el editor: desde ahí, el tabulador sigue por la página. */
const release: Command = (_state, _dispatch, view) => {
  view?.dom.blur()
  return true
}

/** Tab no se sale de la nota aunque no haya nada que sangrar. */
const tab =
  (by: 1 | -1): Command =>
  (state, dispatch) =>
    indentLines(by)(state, dispatch) || true

/** También la pide el teclado de Android, que borra sin decir con qué tecla (`editorView.ts`). */
export const backspace: Command = chainCommands(undoInputRule, deleteSelection, backspaceAtStart)

const keys: Record<string, Command> = {
  Enter: splitLine,
  'Shift-Enter': splitPlain,
  'Mod-Enter': splitPlain,
  Backspace: backspace,
  Delete: chainCommands(deleteSelection, deleteAtEnd),
  Escape: release,
  Tab: tab(1),
  'Shift-Tab': tab(-1),
  'Mod-]': indentLines(1),
  'Mod-[': indentLines(-1),
  'Mod-z': undo,
  'Shift-Mod-z': redo,
  'Mod-y': redo,
  'Mod-b': toggleStyle('bold'),
  'Mod-i': toggleStyle('italic'),
  'Mod-u': toggleStyle('underline'),
  'Shift-Mod-x': toggleStyle('strike'),
  'Shift-Mod-l': setKind('check'),
  'Shift-Mod-u': toggleChecks,
  'Shift-Mod-7': setKind('number'),
  'Shift-Mod-8': setKind('bullet'),
  'Shift-Mod-9': setKind('check'),
  'Mod-Alt-1': setKind('title'),
  'Mod-Alt-2': setKind('heading'),
  'Mod-Alt-3': setKind('subheading'),
  'Mod-Alt-0': setKind('body'),
  'Alt-ArrowUp': moveLines(-1),
  'Alt-ArrowDown': moveLines(1),
  'Mod-a': selectAll,
}

export interface PluginOptions {
  /** La pista de una nota sin nada escrito. */
  placeholder: string
  /** No cabe más texto. */
  onLimit: () => void
}

export function notePlugins({ placeholder, onLimit }: PluginOptions): Plugin[] {
  return [
    lists,
    keymap(keys),
    keymap(baseKeymap),
    history(),
    limits(onLimit),
    ids,
    extras(placeholder),
  ]
}
