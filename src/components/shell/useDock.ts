import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

/**
 * Lo que flota al pie publica su alto real (`--dock-h`): el final de la lista y el toast se colocan encima de la
 * barra de escribir (que crece con las píldoras) o del botón de Notas. `--tabs-h` es el de las pestañas, que se van
 * al escribir. `key` cambia cuando lo que flota es otra cosa.
 */
export function useDock(key: string, tabsHidden: boolean): RefObject<HTMLDivElement | null> {
  const dock = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const root = document.documentElement.style
    const node = dock.current
    if (!node) {
      root.setProperty('--dock-h', '0px')
      return
    }
    const observer = new ResizeObserver(() => root.setProperty('--dock-h', `${node.offsetHeight}px`))
    observer.observe(node)
    return () => {
      observer.disconnect()
      root.setProperty('--dock-h', '0px')
    }
  }, [key])

  useEffect(() => {
    document.documentElement.style.setProperty('--tabs-h', tabsHidden ? '0px' : 'var(--nav-h)')
  }, [tabsHidden])

  return dock
}
