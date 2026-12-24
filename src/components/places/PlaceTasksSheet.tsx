import { useEffect, useState } from 'react'
import { basketsAt } from '../../lib/baskets'
import { plural } from '../../lib/i18n'
import { useCopy } from '../../state/LanguageProvider'
import { useAppState } from '../../state/StoreProvider'
import { TaskRow } from '../task/TaskRow'
import { useTaskActions } from '../task/useTaskActions'
import { IconBasket, IconChevronRight } from '../ui/Icons'
import { Sheet } from '../ui/Sheet'
import './places.css'

const COPY = {
  es: {
    place: 'Lugar',
    pending: (count: number) => `${plural(count, 'pendiente', 'pendientes')} aquí`,
    empty: 'No quedan tareas en este lugar.',
    basket: 'Cesta',
  },
  en: {
    place: 'Place',
    pending: (count: number) => `${plural(count, 'pending', 'pending')} here`,
    empty: 'No tasks left at this place.',
    basket: 'Basket',
  },
} as const

interface PlaceTasksSheetProps {
  placeId: string | null
  onOpenTask: (taskId: string) => void
  /** Las cestas que avisan en este lugar: una fila por cada una la abre (`null`, la propia). */
  onOpenBasket: (basketId: string | null) => void
  onClose: () => void
}

/** Al tocar el aviso de un lugar con varias tareas: todas juntas para ir marcándolas (y la cesta, si avisa aquí). */
export function PlaceTasksSheet({ placeId, onOpenTask, onOpenBasket, onClose }: PlaceTasksSheetProps) {
  const state = useAppState()
  const { toggle } = useTaskActions()
  const copy = useCopy(COPY)
  const [shown, setShown] = useState(placeId)
  const baskets = basketsAt(state, shown).filter((basket) => basket.pending > 0)

  useEffect(() => {
    if (placeId) setShown(placeId)
  }, [placeId])

  const place = state.places.find((item) => item.id === shown)
  const tasks = state.tasks.filter((task) =>
    task.reminders.some((reminder) => reminder.kind === 'place' && reminder.placeId === shown),
  )
  // Pendientes primero; lo marcado se queda visible para poder deshacerlo.
  const sorted = [...tasks].sort((a, b) => Number(a.done) - Number(b.done) || a.createdAt - b.createdAt)

  return (
    <Sheet screen="place-tasks" open={placeId !== null} onClose={onClose} title={place?.name ?? copy.place}>
      {baskets.map((basket) => (
        <button
          key={basket.id ?? 'own'}
          type="button"
          className="sheet__row"
          onClick={() => {
            onClose()
            onOpenBasket(basket.id)
          }}
        >
          <IconBasket size={18} />
          <span className="sheet__fold-label">{`${basket.name ?? copy.basket} · ${basket.pending}`}</span>
          <IconChevronRight size={16} />
        </button>
      ))}
      {/* El nombre ya es el título del panel: aquí, cuántas quedan. */}
      {sorted.length > 0 && <p className="sheet__title">{copy.pending(sorted.filter((task) => !task.done).length)}</p>}
      <div className="place-tasks">
        {sorted.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            onToggle={() => toggle(task.id)}
            onOpen={() => {
              onClose()
              onOpenTask(task.id)
            }}
          />
        ))}
      </div>
      {!sorted.length && !baskets.length && <p className="sheet__note">{copy.empty}</p>}
    </Sheet>
  )
}
