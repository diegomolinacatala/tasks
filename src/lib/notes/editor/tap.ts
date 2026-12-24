import type { Node as ProseNode } from 'prosemirror-model'

/**
 * Al tocar, un iPhone deja el cursor en el borde de la palabra. Pero si el dedo cae justo antes de la última de una línea, lo
 * lleva a otra: busca la palabra siguiente fuera de ella y se salta las líneas que solo tienen una, a veces varias (WebKit,
 * `wordBoundaryForPositionWithoutCrossingLine`). Se nota en que, entre el dedo y el cursor, queda una palabra con su espacio.
 */
export function skipsWord(doc: ProseNode, finger: number, caret: number): boolean {
  const between = doc.textBetween(Math.min(finger, caret), Math.max(finger, caret), '\n')
  return /\s/.test(between) && /[\p{L}\p{N}]/u.test(between)
}
