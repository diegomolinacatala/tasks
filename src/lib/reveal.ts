/** Fotogramas que se espera a que la fila aparezca (el día o la pestaña pueden estar aún pintándose). */
const MAX_FRAMES = 20

/** Lleva la vista a una fila recién añadida o movida, en cuanto está pintada. */
export function revealRow(id: string): void {
  let frames = 0
  const look = () => {
    const node = document.querySelector(`[data-flip="${CSS.escape(id)}"]`)
    if (node) return node.scrollIntoView({ block: 'center', behavior: 'smooth' })
    if ((frames += 1) < MAX_FRAMES) requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}
