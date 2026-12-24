import type { DragMoveEvent } from '@dnd-kit/core'
import { SLOT_END } from '../../lib/slot'
import type { TimelineRow } from '../../lib/timeline'

/**
 * Las filas del horario que dicen su hora (también las de los carriles y la de lo que se arrastra, que
 * sigue ocupando su sitio): a su altura se lee la hora del dedo.
 */
export const TIMED_ROWS = '.timeline li[data-from]'
/** Las de arriba del todo: la última dice dónde acaba el día que se ve. */
export const TOP_ROWS = ':scope > .timeline > li[data-from]'

/**
 * La altura del dedo en pantalla; con el teclado (sin dedo), el centro de lo cogido. Lo movido sale del
 * rectángulo de lo cogido y no de `delta`, que suma lo que la lista se haya desplazado sola (el auto-scroll):
 * las filas se miden en la pantalla, así que el dedo también.
 */
export function pointerY(event: DragMoveEvent): number | null {
  const start = event.activatorEvent
  const touch = typeof TouchEvent !== 'undefined' && start instanceof TouchEvent ? (start.touches[0] ?? start.changedTouches[0]) : null
  const y = touch ? touch.clientY : start instanceof MouseEvent ? start.clientY : null
  const { initial, translated } = event.active.rect.current
  if (y !== null && initial && translated) return y + translated.top - initial.top
  return translated ? translated.top + translated.height / 2 : null
}

/**
 * Lo que le falta a un día con poca cosa para llenar su pantalla. Al coger una tarea aparecen el horario vacío y
 * las secciones donde soltar, que empujan las filas; dnd-kit lo compensa desplazando la lista, para que lo que se
 * lleva siga bajo el dedo, pero solo si hay a dónde. Sin este hueco al final, el dedo quedaba sobre el horario:
 * subir una tarea por encima de otra le ponía hora.
 */
export function spareRoom(node: HTMLElement | null): number {
  const view = node?.closest<HTMLElement>('.view')
  const scroller = node?.closest<HTMLElement>('.app__scroll')
  if (!view || !scroller) return 0
  const { paddingTop, paddingBottom } = getComputedStyle(scroller)
  return Math.max(0, scroller.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom) - view.offsetHeight)
}

/**
 * Delante de qué fila va la tarjeta de lo soltado a esa hora: la primera que empieza después (también la
 * marca de "ahora"), o el tiempo libre en que cae.
 */
export function rowAfter(rows: readonly TimelineRow[], minutes: number): string {
  const next = rows.find((row) => (row.kind === 'now' ? row.minutes > minutes : row.start > minutes || (row.kind === 'gap' && row.end > minutes)))
  return next?.id ?? SLOT_END
}
