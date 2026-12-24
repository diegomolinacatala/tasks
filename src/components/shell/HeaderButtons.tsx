import { haptic } from '../../lib/platform/feedback'
import { useCopy } from '../../state/LanguageProvider'
import { IconBasket, IconTextSize } from '../ui/Icons'
import { useToast } from '../ui/Toast'

const COPY = {
  es: {
    basket: (count: number) => (count ? `Cesta, ${count} por comprar` : 'Cesta'),
    sizing: 'Tamaño según importancia',
    sizingHint: 'Arrastra el número de cada tarea: hacia arriba, más grande; hacia abajo, más pequeña.',
  },
  en: {
    basket: (count: number) => (count ? `Basket, ${count} to buy` : 'Basket'),
    sizing: 'Size by importance',
    sizingHint: 'Drag each task’s number: up makes it bigger, down makes it smaller.',
  },
} as const

const SIZING_HINT_KEY = 'tasks:sizing-hint'

/** `true` una sola vez por instalación: nadie deduce del icono que el número se arrastra. */
function claimSizingHint(): boolean {
  try {
    if (localStorage.getItem(SIZING_HINT_KEY)) return false
    localStorage.setItem(SIZING_HINT_KEY, '1')
    return true
  } catch {
    return false
  }
}

interface HeaderButtonsProps {
  /** Por comprar entre todas las cestas; `null` si la cesta ya está a la vista (en un ordenador). */
  basketCount: number | null
  basketOpen: boolean
  onBasket: () => void
  sizing: boolean
  onSizing: (on: boolean) => void
  /** Hay una nota abierta encima. */
  covered: boolean
}

/** Arriba a la derecha en la Bandeja y la Agenda: la cesta y el modo «Aa» (importancia). */
export function HeaderButtons({ basketCount, basketOpen, onBasket, sizing, onSizing, covered }: HeaderButtonsProps) {
  const copy = useCopy(COPY)
  const toast = useToast()

  return (
    <>
      {basketCount !== null && (
        <button
          type="button"
          className="app__basket"
          inert={covered}
          aria-label={copy.basket(basketCount)}
          aria-haspopup="dialog"
          aria-expanded={basketOpen}
          onClick={() => {
            haptic('selection')
            onBasket()
          }}
        >
          <IconBasket size={21} />
          {basketCount > 0 && (
            <span className="app__basket-count" aria-hidden="true">
              {basketCount > 99 ? '99+' : basketCount}
            </span>
          )}
        </button>
      )}
      <button
        type="button"
        className="app__sizing"
        inert={covered}
        aria-label={copy.sizing}
        aria-pressed={sizing}
        onClick={() => {
          onSizing(!sizing)
          if (!sizing && claimSizingHint()) toast({ message: copy.sizingHint })
        }}
      >
        <IconTextSize size={21} />
      </button>
    </>
  )
}
