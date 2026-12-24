import { useEffect, useRef } from 'react'
import { isTypingTarget } from '../../lib/desktop'

/** Atajos del escritorio: N (o /) escribe una tarea nueva o, en Notas, una nota. */
export function useDesktopKeys(enabled: boolean, onNew: () => void): void {
  const latest = useRef(onNew)
  latest.current = onNew

  useEffect(() => {
    if (!enabled) return
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return
      if (document.querySelector('.sheet.is-open, .basket.is-open')) return
      if (event.key !== 'n' && event.key !== 'N' && event.key !== '/') return
      event.preventDefault()
      latest.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [enabled])
}
