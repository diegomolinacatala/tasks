/** Cómo entra y sale la nota abierta: empujando la lista, como una pantalla de iOS. */

export const ENTER_MS = 420
export const LEAVE_MS = 300
export const ENTER_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'
export const LEAVE_EASE = 'cubic-bezier(0.3, 0, 0.3, 1)'
/** Lo que se aparta la lista cuando la nota la tapa (parte del ancho). */
const SHIFT = 0.24
const DIM = 0.4

/** Lo que hay debajo de la nota: se mueve con ella. */
const under = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.app > .app__views, .app > .app__bar')]

/** `1`, la nota tapa la lista; `0`, fuera por la derecha. Escribe directamente los estilos: sigue al dedo. */
export function place(stage: HTMLElement, shown: number, transition = ''): void {
  const width = stage.offsetWidth
  const page = stage.querySelector<HTMLElement>('.note-page')
  const scrim = stage.querySelector<HTMLElement>('.note-stage__scrim')
  for (const node of under()) {
    node.style.transition = transition && `transform ${transition}`
    node.style.transform = shown > 0 ? `translate3d(${-shown * SHIFT * width}px,0,0)` : ''
  }
  if (page) {
    page.style.transition = transition && `transform ${transition}`
    page.style.transform = shown < 1 ? `translate3d(${(1 - shown) * width}px,0,0)` : ''
  }
  if (scrim) {
    scrim.style.transition = transition && `opacity ${transition}`
    scrim.style.opacity = String(shown * DIM)
  }
}

/** La lista, en su sitio. */
export function settle(): void {
  for (const node of under()) {
    node.style.transition = ''
    node.style.transform = ''
  }
}
