/** Qué carpeta se mira en la pestaña Notas: la comparten la lista y el botón de escribir una nueva. */

/** Las eliminadas: no es una carpeta de verdad (los ids lo son al azar). */
export const TRASH = 'trash'

type Listener = () => void

const listeners = new Set<Listener>()
let current: string | null = null

/** `null` = todas. */
export const noteFolder = (): string | null => current

/** Dónde nace una nota nueva: en la carpeta que se mira (en Eliminadas no se escribe). */
export const newNoteFolder = (): string | null => (current === TRASH ? null : current)

export function setNoteFolder(folder: string | null): void {
  if (folder === current) return
  current = folder
  for (const listener of listeners) listener()
}

export function onNoteFolder(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
