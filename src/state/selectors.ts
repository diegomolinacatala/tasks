import { isoOfInstant } from '../lib/date'
import { byDisplay, byOrder, compareText, scopeOf } from '../lib/order'
import { isCarried, lastDay, shownDay } from '../lib/period'
import type { AppState, IsoDate, Section, Task } from '../types'

export interface Group {
  /** `null` = raíz del día (tareas sin sección). */
  section: Section | null
  tasks: Task[]
}

export const sortedSections = (state: AppState): Section[] =>
  [...state.sections].sort((a, b) => a.order - b.order)

/**
 * Lo de un día: lo suyo y lo que un plazo ha traído hasta él (`lib/period.ts`), que sale arriba de su
 * bloque, como lo que se pasa a hoy, junto a lo que se haya dejado por encima (puesto negativo, `lib/order.ts`).
 */
export function tasksOn(state: AppState, date: IsoDate, today: IsoDate): Task[] {
  const above = (task: Task) => (isCarried(task, today) || task.order < 0 ? 0 : 1)
  return state.tasks
    .filter((task) => shownDay(task, today) === date)
    .sort((a, b) => Number(a.done) - Number(b.done) || above(a) - above(b) || byOrder(a, b))
}

export const backlogTasks = (state: AppState): Task[] =>
  state.tasks.filter((task) => task.date === null).sort(byDisplay)

/**
 * La Bandeja sin crecer sin fin con lo tachado: lo hecho hoy se queda a la vista (se puede desmarcar al
 * momento) y lo de días anteriores va aparte, plegado. Nada se borra solo.
 */
export function foldDone(tasks: readonly Task[], today: IsoDate): { shown: Task[]; earlier: Task[] } {
  const earlier = tasks.filter((task) => task.done && (task.completedAt === null || isoOfInstant(task.completedAt) < today))
  const folded = new Set(earlier)
  return { shown: tasks.filter((task) => !folded.has(task)), earlier }
}

/** Pendiente de un día ya pasado (o con el plazo acabado). Las completadas no arrastran: son historia. */
export function isOverdue(task: Task, today: IsoDate): boolean {
  const last = lastDay(task)
  return !task.done && last !== null && last < today
}

/** Atrasadas, de la más antigua a la más reciente. */
export const overdueTasks = (state: AppState, today: IsoDate): Task[] =>
  state.tasks
    .filter((task) => isOverdue(task, today))
    .sort((a, b) => compareText(lastDay(a) ?? '', lastDay(b) ?? '') || byOrder(a, b))

/**
 * El día por bloques: la raíz y cada sección. Lo de una sección que ya no existe (se borró en otro
 * dispositivo mientras en este se le añadía algo) va en la raíz: nada del día se queda sin verse.
 */
export function groupsFor(state: AppState, date: IsoDate, today: IsoDate): Group[] {
  const inDay = tasksOn(state, date, today)
  const sections = sortedSections(state)
  const known = new Set(sections.map((section) => section.id))
  return [
    { section: null, tasks: inDay.filter((task) => task.sectionId === null || !known.has(task.sectionId)) },
    ...sections.map((section) => ({ section, tasks: inDay.filter((task) => task.sectionId === section.id) })),
  ]
}

/** Lo del día que no tiene hora, por secciones: lo que tiene hora va al horario. */
export const untimedGroupsFor = (state: AppState, date: IsoDate, today: IsoDate): Group[] =>
  groupsFor(state, date, today).map((group) => ({ ...group, tasks: group.tasks.filter((task) => task.time === null) }))

/** Pendientes de ese día o, si es hoy, también lo atrasado. */
export function pendingOn(state: AppState, date: IsoDate, today: IsoDate): number {
  return state.tasks.filter((task) => !task.done && (shownDay(task, today) === date || (date === today && isOverdue(task, today)))).length
}

export const findTask = (state: AppState, id: string | null): Task | null =>
  id ? (state.tasks.find((task) => task.id === id) ?? null) : null

export const findSection = (state: AppState, id: string | null): Section | null =>
  id ? (state.sections.find((section) => section.id === id) ?? null) : null

export interface Progress {
  total: number
  done: number
  ratio: number
}

export function progressOf(tasks: readonly Task[]): Progress {
  const done = tasks.filter((task) => task.done).length
  return { total: tasks.length, done, ratio: tasks.length ? done / tasks.length : 0 }
}

/** Clave de orden del scope al que pertenece una tarea. */
export const scopeOfTask = scopeOf
