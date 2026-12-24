import { useCallback, useState } from 'react'

interface OpenSheet<T> {
  /** Cambia cada vez que se abre: como `key`, el panel estrena estado. */
  id: number
  open: boolean
  value: T
}

interface SheetState<T> {
  sheet: OpenSheet<T> | null
  show: (value: T) => void
  hide: () => void
}

/** Un panel que se abre con algo dentro: lo conserva mientras baja, en lugar de desaparecer de golpe. */
export function useSheetState<T>(): SheetState<T> {
  const [sheet, setSheet] = useState<OpenSheet<T> | null>(null)
  const show = useCallback((value: T) => setSheet((now) => ({ id: (now?.id ?? 0) + 1, open: true, value })), [])
  const hide = useCallback(() => setSheet((now) => now && { ...now, open: false }), [])
  return { sheet, show, hide }
}
