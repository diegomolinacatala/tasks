/**
 * Se han abierto los Ajustes del iPhone para dar el permiso del calendario. Al cambiarlo, iOS reinicia la app: solo
 * algo guardado sabe, al volver, que había que encenderlo (y no está apagado a propósito).
 */
const WANTED_KEY = 'tasks:calendar-wanted'

export function rememberCalendarWanted(): void {
  try {
    localStorage.setItem(WANTED_KEY, '1')
  } catch {
    // Sin localStorage, se enciende a mano en Ajustes.
  }
}

/** Si había que encenderlo. Vale una vez: después, apagarlo es apagarlo. */
export function takeCalendarWanted(): boolean {
  try {
    if (localStorage.getItem(WANTED_KEY) === null) return false
    localStorage.removeItem(WANTED_KEY)
    return true
  } catch {
    return false
  }
}
