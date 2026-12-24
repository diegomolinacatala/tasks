import type { BackupPart } from '../lib/backup'
import type { AppState } from '../types'

/** Sustituirlo todo: importar una copia y deshacerlo (o deshacer *Borrar todo*). */

/**
 * Las cestas compartidas de ahora en un estado que llega: cada una con la tienda que tenga, si ese lugar existe en
 * él; si no (borrarlo todo se la quitó), con la que tenía entonces.
 */
function basketsIn(next: AppState, baskets: AppState['baskets']): AppState['baskets'] {
  const known = (placeId: string | null) => next.places.some((place) => place.id === placeId)
  return baskets.map((basket) => {
    const before = next.baskets.find((item) => item.id === basket.id)?.placeId ?? null
    const placeId = known(basket.placeId) ? basket.placeId : known(before) ? before : null
    return placeId === basket.placeId ? basket : { ...basket, placeId }
  })
}

/**
 * Una copia en lugar de lo que hay. Lo que la copia no trae porque aún no existía cuando se hizo (`missing`) se queda
 * como está: importar unas tareas de hace un año no borra las notas. Tampoco cambia lo que es de este dispositivo: el
 * permiso del dictado, la apariencia, el idioma, el calendario, la bienvenida vista y las estadísticas.
 */
export function importInto(state: AppState, copy: AppState, missing: readonly BackupPart[]): AppState {
  const from = (part: BackupPart) => (missing.includes(part) ? state : copy)
  const { places } = from('places')
  const { shopping } = from('shopping')
  const next: AppState = {
    ...copy,
    places,
    routines: from('routines').routines,
    notes: from('notes').notes,
    noteFolders: from('notes').noteFolders,
    shopping: shopping.placeId === null || places.some((place) => place.id === shopping.placeId) ? shopping : { ...shopping, placeId: null },
    settings: {
      ...copy.settings,
      dictation: state.settings.dictation,
      theme: state.settings.theme,
      language: state.settings.language,
      calendar: state.settings.calendar,
      welcome: state.settings.welcome,
      stats: state.settings.stats,
    },
  }
  // Las cestas compartidas no van en las copias: son de otras personas también.
  return { ...next, baskets: basketsIn(next, state.baskets) }
}

/** Lo de ahora que no estaba ni antes ni en lo que lo sustituyó: ha llegado después, de otro dispositivo. */
function arrived<T extends { id: string }>(now: readonly T[], before: readonly T[], replaced: readonly T[] | undefined): T[] {
  const known = new Set([...before, ...(replaced ?? [])].map((item) => item.id))
  return now.filter((item) => !known.has(item.id))
}

/**
 * Vuelve `back`, lo que había antes de importar una copia (`replaced`) o de borrarlo todo (`null`). Lo que haya llegado
 * mientras tanto de otro dispositivo se queda, y las cestas compartidas, que han seguido vivas, también.
 */
export function restoreInto(state: AppState, back: AppState, replaced: AppState | null): AppState {
  const plus = <T extends { id: string }>(read: (from: AppState) => T[]): T[] => {
    const extra = arrived(read(state), read(back), replaced ? read(replaced) : undefined)
    return extra.length ? [...read(back), ...extra] : read(back)
  }
  return {
    ...back,
    tasks: plus((from) => from.tasks),
    sections: plus((from) => from.sections),
    places: plus((from) => from.places),
    routines: plus((from) => from.routines),
    notes: plus((from) => from.notes),
    noteFolders: plus((from) => from.noteFolders),
    shopping: { ...back.shopping, items: plus((from) => from.shopping.items) },
    baskets: basketsIn(back, state.baskets),
  }
}
