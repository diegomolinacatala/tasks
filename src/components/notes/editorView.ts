import { redoDepth, undoDepth } from 'prosemirror-history'
import { DOMSerializer, DOMParser as ProseParser } from 'prosemirror-model'
import type { Node as ProseNode } from 'prosemirror-model'
import { EditorState, Selection, TextSelection } from 'prosemirror-state'
import type { Transaction } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import type { NodeView, NodeViewConstructor } from 'prosemirror-view'
import { STYLES, attrsOf, docOf, linesOf, noteSchema } from '../../lib/notes/editor/schema'
import type { InlineStyle } from '../../lib/notes/editor/schema'
import { currentKind, hasStyle, linkSpot, selectedLines, setLink, splitLine, splitPlain, toggleCheckAt } from '../../lib/notes/editor/commands'
import { copiedSpecs, copiedText } from '../../lib/notes/editor/copy'
import { insertLines, onlyLine, pastedLines } from '../../lib/notes/editor/paste'
import type { HtmlNode } from '../../lib/notes/editor/paste'
import { backspace, notePlugins } from '../../lib/notes/editor/plugins'
import { skipsWord } from '../../lib/notes/editor/tap'
import { linksIn, toHref } from '../../lib/notes/links'
import { canIndent, cleanHref } from '../../lib/notes/model'
import { haptic } from '../../lib/platform/feedback'
import type { NoteBlockKind, NoteLine } from '../../types'

/** El editor de una nota en la pantalla (ProseMirror). La lógica de cada orden está en `lib/notes/editor`. */

/** Una casilla: su círculo es un botón de verdad (también para VoiceOver) y se toca sin abrir el teclado. */
class CheckView implements NodeView {
  readonly dom = document.createElement('div')
  readonly contentDOM = document.createElement('p')
  private readonly box = document.createElement('button')

  constructor(
    private node: ProseNode,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    this.dom.className = 'note-line note-line--check'
    this.dom.dataset.kind = 'check'
    this.contentDOM.className = 'note-check__text'
    this.box.type = 'button'
    this.box.className = 'note-check'
    this.box.contentEditable = 'false'
    this.box.tabIndex = -1
    this.box.setAttribute('role', 'checkbox')
    const ring = document.createElement('span')
    ring.className = 'note-check__ring'
    this.box.append(ring)
    // Que tocar el círculo no lleve el cursor (ni el teclado) a la nota.
    this.box.addEventListener('mousedown', (event) => event.preventDefault())
    this.box.addEventListener('click', this.toggle)
    this.dom.append(this.box, this.contentDOM)
    this.paint()
  }

  private readonly toggle = (event: MouseEvent) => {
    event.preventDefault()
    const pos = this.getPos()
    if (pos === undefined) return
    haptic(attrsOf(this.node).checked ? 'selection' : 'tap')
    toggleCheckAt(pos)(this.view.state, this.view.dispatch)
  }

  private paint() {
    const { checked, indent } = attrsOf(this.node)
    this.dom.toggleAttribute('data-checked', checked)
    this.dom.style.setProperty('--indent', String(indent))
    this.box.setAttribute('aria-checked', String(checked))
    this.box.setAttribute('aria-label', this.node.textContent)
  }

  update(node: ProseNode): boolean {
    if (node.type !== this.node.type || attrsOf(node).kind !== 'check') return false
    this.node = node
    this.paint()
    return true
  }

  stopEvent(event: Event): boolean {
    return event.target instanceof Node && this.box.contains(event.target)
  }

  /**
   * En un teléfono, Intro lo hace antes el teclado: parte la línea y deja otro párrafo junto al texto. El editor tiene que
   * verlo, para hacer lo suyo y volver a pintar la casilla. Lo que se pinta aquí (marcada, sangría) no es cosa suya.
   */
  ignoreMutation(mutation: { type: string; target: Node }): boolean {
    if (mutation.type === 'selection') return false
    if (mutation.type === 'childList') return this.box.contains(mutation.target)
    return !this.contentDOM.contains(mutation.target)
  }

  destroy() {
    this.box.removeEventListener('click', this.toggle)
  }
}

/** Solo las casillas necesitan su vista: lo demás lo pinta el esquema. */
const lineView = ((node, view, getPos) => (attrsOf(node).kind === 'check' ? new CheckView(node, view, getPos) : null)) as NodeViewConstructor

/** Lo que necesitan saber los botones: qué hay donde está el cursor. */
export interface ToolState {
  kind: NoteBlockKind | null
  styles: Record<InlineStyle, boolean>
  link: boolean
  canIndent: boolean
  canOutdent: boolean
  canUndo: boolean
  canRedo: boolean
}

export function readTools(state: EditorState): ToolState {
  const lines = selectedLines(state).map(({ node }) => attrsOf(node))
  return {
    kind: currentKind(state),
    styles: Object.fromEntries(STYLES.map((style) => [style, hasStyle(state, style)])) as Record<InlineStyle, boolean>,
    link: Boolean(linkSpot(state)?.href),
    canIndent: lines.some((line) => canIndent(line.kind)),
    canOutdent: lines.some((line) => line.indent > 0),
    canUndo: undoDepth(state) > 0,
    canRedo: redoDepth(state) > 0,
  }
}

/** Abre un enlace fuera de la app (en el iPhone, en Safari, en Mail o en el teléfono). */
export function openHref(raw: string | null) {
  const href = cleanHref(raw)
  if (!href) return
  if (/^https?:/i.test(href)) window.open(href, '_blank', 'noopener,noreferrer')
  else window.location.assign(href)
}

/**
 * Lo pegado: con formato si lo trae (con mayúsculas, el navegador ya manda solo el texto). Una dirección sobre algo elegido
 * lo convierte en enlace.
 */
function paste(view: EditorView, data: DataTransfer | null, onNoText: () => void): boolean {
  if (!data) return false
  // Un enlace copiado puede traer solo la dirección.
  const text = data.getData('text/plain') || data.getData('text/uri-list')
  const html = data.getData('text/html').trim()
  const pasted = pastedLines(html ? (new DOMParser().parseFromString(html, 'text/html').body as unknown as HtmlNode) : null, text)
  if (!pasted.lines.length) {
    if (html || data.files.length) onNoText()
    // Atendido: si no, la librería lo intenta en un campo escondido, y ese viaje del foco se nota con el teclado fuera.
    return true
  }
  const alone = onlyLine(pasted)
  const { selection } = view.state
  if (alone && !selection.empty && linksIn(alone).some(({ from, to }) => from === 0 && to === alone.length)) {
    const href = toHref(alone)
    const spot = linkSpot(view.state)
    if (href && spot) return setLink({ from: selection.from, to: selection.to }, href)(view.state, view.dispatch)
  }
  const tr = insertLines(view.state, pasted)
  if (!tr) return false
  view.dispatch(tr.setMeta('paste', true).setMeta('uiEvent', 'paste'))
  return true
}

/** Lo que se suelta desde fuera entra como si se pegara ahí. Lo que ya era de la nota lo mueve la librería. */
function drop(view: EditorView, event: DragEvent, onNoText: () => void): boolean {
  const spot = view.dragging ? null : view.posAtCoords({ left: event.clientX, top: event.clientY })
  if (!spot) return false
  view.focus()
  view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(spot.pos))))
  return paste(view, event.dataTransfer, onNoText)
}

/** El HTML que va al portapapeles: con listas y títulos de verdad, para cualquier otra app. */
const serializer = {
  serializeFragment: (fragment: ProseNode['content']): DocumentFragment => {
    const holder = document.createDocumentFragment()
    const lines = linesOf(noteSchema.topNodeType.create(null, fragment))
    for (const spec of copiedSpecs(lines)) holder.append(DOMSerializer.renderSpec(document, spec).dom)
    return holder
  },
} as unknown as DOMSerializer

/**
 * Los teclados de los teléfonos no pasan por `notePlugins` como el de un ordenador. En un iPhone, Intro lo hace el teclado y
 * el editor lo rehace al verlo. En Android hay que decírselo: borrar llega sin tecla e Intro lo deja en manos del
 * navegador, que no sabe de listas. Y no hay tecla al dictar («nueva línea»), ni el editor la mira con una palabra a medio
 * componer.
 */
const APPLE = typeof navigator !== 'undefined' && /Apple/.test(navigator.vendor)

/** Un salto de línea que llega más tarde que esto tras Intro no es de esa tecla. */
const ENTER_KEY_MS = 250

/**
 * El navegador actuaría donde está su cursor: el editor parte de ahí, por si aún no se ha enterado de que se ha movido.
 * `false` si no está en la nota.
 */
function followCaret(view: EditorView): boolean {
  const caret = document.getSelection()
  const { doc, selection, tr } = view.state
  if (!(selection instanceof TextSelection) || !caret?.anchorNode || !caret.focusNode) return false
  if (!view.dom.contains(caret.anchorNode) || !view.dom.contains(caret.focusNode)) return false
  const [anchor, head] = [view.posAtDOM(caret.anchorNode, caret.anchorOffset), view.posAtDOM(caret.focusNode, caret.focusOffset)]
  if (anchor !== selection.anchor || head !== selection.head)
    view.dispatch(tr.setSelection(TextSelection.between(doc.resolve(anchor), doc.resolve(head))))
  return true
}

function withoutKey(view: EditorView, inputType: string, pressedEnter: boolean): boolean {
  const splits = inputType === 'insertParagraph' && !pressedEnter
  if (!splits && (inputType !== 'deleteContentBackward' || view.composing)) return false
  followCaret(view)
  const { state, dispatch } = view
  if (splits) return splitLine(state, dispatch)
  // Al principio de todo no hay nada que borrar: el navegador se llevaría el título vacío.
  return backspace(state, dispatch) || state.selection.to <= 1
}

/** Un iPhone o un iPad, que mueve el cursor por su cuenta al tocar. */
const TOUCH_APPLE = APPLE && navigator.maxTouchPoints > 0

/** Tras un toque: si iOS se ha saltado una palabra, el cursor va donde estaba el dedo. */
function settleTap(view: EditorView, finger: number): void {
  if (!followCaret(view)) return
  const { doc, selection, tr } = view.state
  if (!selection.empty || !skipsWord(doc, finger, selection.head)) return
  view.dispatch(tr.setSelection(TextSelection.near(doc.resolve(finger))))
}

export interface EditorOptions {
  lines: readonly NoteLine[]
  label: string
  placeholder: string
  onLimit: () => void
  /** Se ha pegado algo que no trae texto: una foto. */
  onNoText: () => void
  /** Tras cada cambio de texto, de selección o de foco. */
  onUpdate: (view: EditorView, tr: Transaction | null) => void
}

export function createEditor(mount: HTMLElement, { lines, label, placeholder, onLimit, onNoText, onUpdate }: EditorOptions): EditorView {
  const doc = docOf(lines)
  let enterAt = 0
  let finger: number | null = null
  const view: EditorView = new EditorView(
    { mount },
    {
      state: EditorState.create({ doc, plugins: notePlugins({ placeholder, onLimit }), selection: Selection.atEnd(doc) }),
      nodeViews: { line: lineView },
      attributes: { class: 'note-text', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, autocapitalize: 'sentences', spellcheck: 'true' },
      clipboardParser: ProseParser.fromSchema(noteSchema),
      clipboardSerializer: serializer,
      clipboardTextSerializer: (slice) => copiedText(linesOf(noteSchema.topNodeType.create(null, slice.content))),
      scrollThreshold: { top: 12, bottom: 28, left: 0, right: 0 },
      scrollMargin: { top: 24, bottom: 44, left: 0, right: 0 },
      dispatchTransaction: (tr) => {
        view.updateState(view.state.apply(tr))
        onUpdate(view, tr)
      },
      handlePaste: (_view, event) => paste(view, event.clipboardData, onNoText),
      handleDrop: (_view, event) => drop(view, event, onNoText),
      // Aquí se sabe que es un toque y dónde; el cursor lo coloca iOS después, antes del clic.
      handleClick: (_view, pos) => ((finger = pos), false),
      handleKeyPress: (current, event) =>
        event.key === 'Enter' && !APPLE && !current.composing && (event.shiftKey ? splitPlain : splitLine)(current.state, current.dispatch),
      handleDOMEvents: {
        focus: () => (onUpdate(view, null), false),
        blur: () => (onUpdate(view, null), false),
        keydown: (_view, event) => {
          // Con una palabra a medio componer (229) el editor no la atiende: esa llega después como salto de línea.
          if (event.key === 'Enter' && event.keyCode !== 229) enterAt = Date.now()
          return false
        },
        beforeinput: (current, event) => {
          const done = event.cancelable && withoutKey(current, event.inputType, Date.now() - enterAt < ENTER_KEY_MS)
          if (done) event.preventDefault()
          return done
        },
        mousedown: () => ((finger = null), false),
        click: (current, event) => {
          if (TOUCH_APPLE && finger !== null) settleTap(current, finger)
          const link = event.target instanceof Element ? event.target.closest('a[href]') : null
          if (!link) return false
          event.preventDefault()
          openHref(link.getAttribute('href'))
          return true
        },
      },
    },
  )
  return view
}
