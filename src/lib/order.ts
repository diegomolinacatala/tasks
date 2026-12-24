import type { IsoDate, Task } from '../types'
import { cleanUntil } from './period'

/**
 * El campo `order` es relativo a un "scope":
 *  - tareas con fecha  -> un scope por (día, sección): se ordenan dentro de su bloque
 *  - tareas sin fecha  -> un único scope `backlog`: lista plana
 *
 * Los puestos van de 0 en adelante. Uno negativo es de lo que sale arriba con lo que los plazos traen a hoy
 * (`tasksOn`): un plazo, o algo del propio día que se ha dejado por encima de uno (`commitColumns`).
 */
export const BACKLOG_SCOPE = 'backlog'

export function scopeKey(date: IsoDate | null, sectionId: string | null): string {
  return date ? `${date}::${sectionId ?? 'root'}` : BACKLOG_SCOPE
}

export const scopeOf = (task: Pick<Task, 'date' | 'sectionId'>) => scopeKey(task.date, task.sectionId)

/**
 * Compara textos de máquina (fechas `AAAA-MM-DD`, horas `HH:MM`, ids) sin `localeCompare`: en
 * JavaScriptCore cada llamada a `localeCompare` monta un cotejador de idioma, y en los móviles
 * modestos ordenar una lista así se notaba.
 */
export const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

let collator: Intl.Collator | null = null

/** Nombres escritos por el usuario ("Ávila" junto a "Avenida"): un cotejador, creado una sola vez. */
export const compareNames = (a: string, b: string): number => (collator ??= new Intl.Collator(undefined, { sensitivity: 'base' })).compare(a, b)

/** Orden persistido. */
export const byOrder = (a: Task, b: Task) => a.order - b.order || a.createdAt - b.createdAt

/** Orden en pantalla: lo completado cae al final de su bloque. */
export const byDisplay = (a: Task, b: Task) => Number(a.done) - Number(b.done) || byOrder(a, b)

export function inScope(tasks: readonly Task[], scope: string): Task[] {
  return tasks.filter((task) => scopeOf(task) === scope).sort(byOrder)
}

export function nextOrder(tasks: readonly Task[], scope: string): number {
  return inScope(tasks, scope).reduce((max, task) => Math.max(max, task.order + 1), 0)
}

/**
 * El puesto de cada tarea de una lista ya ordenada: 0, 1, 2… Los negativos se conservan (contados desde 0,
 * bajarían de donde se dejaron), salvo lo justo para que nada repita puesto.
 */
function ranksOf(sequence: readonly Task[]): Map<string, number> {
  const ranks = new Map<string, number>()
  const above = sequence.reduce((count, task, index) => (task.order < 0 ? index + 1 : count), 0)
  let next = 0
  for (const task of sequence.slice(0, above).reverse()) {
    next = Math.min(task.order, next - 1)
    ranks.set(task.id, next)
  }
  sequence.slice(above).forEach((task, index) => ranks.set(task.id, index))
  return ranks
}

/**
 * Reescribe `order` dentro de un scope según `orderedIds`.
 * Las tareas del scope no mencionadas conservan su orden relativo, al final.
 */
export function applyOrder(tasks: readonly Task[], scope: string, orderedIds: readonly string[]): Task[] {
  const members = new Map(inScope(tasks, scope).map((task) => [task.id, task]))
  const named = orderedIds.flatMap((id) => members.get(id) ?? [])
  const mentioned = new Set(orderedIds)
  const ranks = ranksOf([...named, ...[...members.values()].filter((task) => !mentioned.has(task.id))])

  return tasks.map((task) => {
    const order = ranks.get(task.id)
    return order === undefined || order === task.order ? task : { ...task, order }
  })
}

/** Una columna de un día: adónde van las tareas que contiene, de arriba abajo. */
export interface Column {
  date: IsoDate | null
  sectionId: string | null
  ids: string[]
}

/**
 * Cuántas filas de una columna van arriba con lo que traen los plazos: hasta la última que no es del propio
 * día. Lo hecho se ve aparte, debajo: un plazo hecho solo cuenta si tiene por encima algo hecho de ese día.
 */
function rowsAbove(rows: readonly Task[], date: IsoDate | null): number {
  let count = 0
  let hasDoneOfDay = false
  rows.forEach((task, index) => {
    if (task.date === date) hasDoneOfDay = hasDoneOfDay || task.done
    else if (!task.done || hasDoneOfDay) count = index + 1
  })
  return count
}

/**
 * Deja las columnas de un día como quedaron al soltar `moved`: solo esa tarea pasa al día y a la sección de su
 * columna; las demás cambian, como mucho, de puesto (lo que un plazo ha traído conserva su día). Sin `moved`,
 * todas pasan a su columna. Si nada cambia, devuelve la misma lista.
 */
export function commitColumns(tasks: readonly Task[], columns: readonly Column[], moved?: string): Task[] {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const placed = new Map<string, Task>()
  for (const { date, sectionId, ids } of columns) {
    const rows = ids.flatMap((id): Task[] => {
      const task = byId.get(id)
      if (!task) return []
      const stays = moved !== undefined && id !== moved
      return [stays ? task : { ...task, date, sectionId: date ? sectionId : null, until: cleanUntil(date, task.until) }]
    })
    const above = rowsAbove(rows, date)
    rows.forEach((task, index) => placed.set(task.id, { ...task, order: index - above }))
  }

  let changed = false
  const next = tasks.map((task) => {
    const row = placed.get(task.id)
    if (!row || (row.date === task.date && row.sectionId === task.sectionId && row.order === task.order)) return task
    changed = true
    return row
  })
  return changed ? next : (tasks as Task[])
}

/**
 * Mueve una tarea a otro día/sección (o dentro del mismo) insertándola en `index`. Su plazo sigue si
 * acaba después del día nuevo; llevarla más allá lo quita: pasa a ser de ese día. El puesto que traía era de
 * otra lista: `order` solo llega al deshacer (ver `Placement`).
 */
export function moveTask(
  tasks: readonly Task[],
  id: string,
  target: { date: IsoDate | null; sectionId: string | null; until?: IsoDate | null; order?: number },
  index = Number.POSITIVE_INFINITY,
): Task[] {
  const current = tasks.find((task) => task.id === id)
  if (!current) return tasks as Task[]

  const until = cleanUntil(target.date, target.until === undefined ? current.until : target.until)
  const moved: Task = { ...current, date: target.date, until, sectionId: target.sectionId, order: target.order ?? 0 }
  const fromScope = scopeOf(current)
  const toScope = scopeOf(moved)

  const rest = tasks.filter((task) => task.id !== id)
  const targetIds = inScope(rest, toScope).map((task) => task.id)
  const at = Math.max(0, Math.min(index, targetIds.length))
  const orderedIds = [...targetIds.slice(0, at), id, ...targetIds.slice(at)]

  const withMoved = [...rest, moved]
  const reordered = applyOrder(withMoved, toScope, orderedIds)
  if (fromScope === toScope) return reordered

  return applyOrder(reordered, fromScope, inScope(reordered, fromScope).map((task) => task.id))
}

/** Sitio de una tarea: día, sección y puesto dentro de ellos. */
export interface Placement {
  id: string
  date: IsoDate | null
  /** Final de su plazo, para devolvérselo al deshacer. Sin él, el que tenga. */
  until?: IsoDate | null
  sectionId: string | null
  index: number
  /** Su `order` si era negativo: con el puesto no basta para devolverla entre lo que traen los plazos. */
  order?: number
}

/**
 * Dónde está cada tarea ahora, para poder devolverla ahí (deshacer). Van de menor a mayor puesto:
 * al recolocarlas una detrás de otra, cada una cae en su hueco.
 */
export function placementsOf(tasks: readonly Task[], ids: readonly string[]): Placement[] {
  return ids
    .flatMap((id) => {
      const task = tasks.find((item) => item.id === id)
      if (!task) return []
      const index = inScope(tasks, scopeOf(task)).findIndex((item) => item.id === id)
      const place = { id, date: task.date, until: task.until, sectionId: task.sectionId, index }
      return [task.order < 0 ? { ...place, order: task.order } : place]
    })
    .sort((a, b) => a.index - b.index)
}

/** Coloca las tareas en orden, una detrás de otra. Sin fecha no hay sección. */
export function applyPlacements(tasks: readonly Task[], placements: readonly Placement[]): Task[] {
  return placements.reduce<Task[]>(
    (acc, { id, date, until, sectionId, index, order }) => moveTask(acc, id, { date, until, sectionId: date ? sectionId : null, order }, index),
    tasks as Task[],
  )
}

/**
 * Pasa tareas pendientes a otro día (lo atrasado, a hoy): cada una arriba del todo de su sección,
 * en el orden dado. Las hechas y las que ya son de ese día no se tocan, así que repetirlo no cambia
 * nada. Si no hay nada que mover, devuelve la misma lista.
 */
export function rescheduled(tasks: readonly Task[], ids: readonly string[], date: IsoDate): Task[] {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const moving = [...new Set(ids)].flatMap((id) => {
    const task = byId.get(id)
    return task && !task.done && task.date !== date ? [task] : []
  })
  if (!moving.length) return tasks as Task[]

  const taken = new Map<string, number>()
  const placements = moving.map((task): Placement => {
    const scope = scopeKey(date, task.sectionId)
    const index = taken.get(scope) ?? 0
    taken.set(scope, index + 1)
    return { id: task.id, date, sectionId: task.sectionId, index }
  })
  return applyPlacements(tasks, placements)
}
