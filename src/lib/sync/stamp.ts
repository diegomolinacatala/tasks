import type { Fields } from './records'

/**
 * Un registro sellado: cada campo con la hora (`t`) en que se escribió y, si se borró, su lápida. Mezclar dos
 * es quedarse, campo a campo, con lo más reciente; así dos dispositivos que tocan cosas distintas de la misma
 * tarea conservan los dos cambios. Ver `docs/sincronizacion.md`.
 */
export interface Stamped {
  key: string
  f: Record<string, [unknown, number]>
  x?: Tombstone
}

/**
 * Cuándo se borró y qué se había visto al borrarlo: la hora más reciente (`seen`) y la de cada campo (`at`). La 1.9
 * solo entiende `seen`.
 */
export interface Tombstone {
  t: number
  seen: number
  at?: Record<string, number>
}

/** JSON con las claves ordenadas: dos valores iguales dan siempre el mismo texto. */
export function canonical(value: unknown): string {
  if (value === undefined) return 'null'
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export const sameValue = (a: unknown, b: unknown): boolean => a === b || canonical(a) === canonical(b)

/** Los nulos cuentan como si no estuvieran: una línea borrada de una nota deja su campo en nulo. */
export function sameFields(a: Fields | null | undefined, b: Fields | null | undefined): boolean {
  if (a === b) return true
  if (!a || !b) return false
  const fields = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const field of fields) if (!sameValue(a[field] ?? null, b[field] ?? null)) return false
  return true
}

export const maxT = (stamped: Stamped): number => Object.values(stamped.f).reduce((max, [, t]) => Math.max(max, t), 0)

/** Hasta qué hora de un campo había visto quien lo borró; de uno que no conocía, nada. */
const seenOf = (tomb: Tombstone, field: string): number => (tomb.at ? (tomb.at[field] ?? 0) : tomb.seen)

/** Vive si no se borró o si algún campo se escribió después de lo que vio de él quien lo borró: la edición gana. */
export const isLive = (stamped: Stamped): boolean => {
  const { x, f } = stamped
  return !x || Object.entries(f).some(([field, [, t]]) => t > seenOf(x, field))
}

export function valueOf(stamped: Stamped | undefined): Fields | null {
  if (!stamped || !isLive(stamped)) return null
  const out: Record<string, unknown> = {}
  for (const [field, [value]] of Object.entries(stamped.f)) if (value !== undefined) out[field] = value
  return out
}

const isNote = (key: string): boolean => key.startsWith('n:')

/**
 * Los campos que nacen y mueren: las líneas de una nota (`b:<id>`). En los demás registros los campos son siempre los
 * mismos, y uno que aquí no está es de una versión más nueva: se deja como llegó.
 */
const isDynamic = (key: string, field: string): boolean => isNote(key) && field.startsWith('b:')

/** Cuánto se recuerda una línea borrada: lo que tarda en volver el dispositivo más olvidado. */
const GONE_KEEP_MS = 180 * 24 * 60 * 60 * 1000
/** Y cuántas, como mucho: pegar y borrar un texto largo varias veces no debe hacer la nota cada vez más pesada. */
export const MAX_GONE = 2000

/**
 * Sin las líneas borradas hace mucho, que si no una nota muy corregida no pararía de crecer. "Hace mucho" se mide con
 * las horas del propio registro, no con el reloj: todos los dispositivos olvidan las mismas.
 */
function forgetGone(stamped: Stamped): Stamped {
  if (!isNote(stamped.key)) return stamped
  // Una nota borrada del todo no guarda lo que decía: si alguien la editó sin saberlo, la trae entera.
  if (!isLive(stamped)) return { ...stamped, f: {} }
  const gone = Object.entries(stamped.f)
    .filter(([field, [value]]) => value === null && isDynamic(stamped.key, field))
    .sort(([a, [, ta]], [b, [, tb]]) => tb - ta || (a < b ? -1 : 1))
  const limit = maxT(stamped) - GONE_KEEP_MS
  const forgotten = new Set(gone.filter(([, [, t]], index) => t < limit || index >= MAX_GONE).map(([field]) => field))
  if (!forgotten.size) return stamped
  return { ...stamped, f: Object.fromEntries(Object.entries(stamped.f).filter(([field]) => !forgotten.has(field))) }
}

function buried(prev: Stamped, t: number): Stamped {
  const at = Object.fromEntries(Object.entries(prev.f).map(([field, [, time]]) => [field, time]))
  return forgetGone({ ...prev, x: { t, seen: maxT(prev), at } })
}

/**
 * Sella lo que ha cambiado aquí: lo que hay entre `before` (lo que tenía el estado) y `next` (lo que tiene). Solo esos
 * campos llevan la hora `t`; uno que no se ha tocado conserva su sello aunque de fuera haya llegado otro valor que el
 * estado aún no enseña, y uno que ya vale lo sellado es que el estado se ha puesto al día. `next` nulo es borrarlo (los
 * campos se conservan: una edición que no se vio puede devolverlo). Si no cambia nada, el mismo objeto.
 */
export function stampLocal(prev: Stamped | undefined, key: string, before: Fields | null | undefined, next: Fields | null, t: number): Stamped | undefined {
  if (next === null) return !prev || !isLive(prev) || t < maxT(prev) ? prev : buried(prev, t)
  const revived = prev !== undefined && !isLive(prev)
  const f: Record<string, [unknown, number]> = {}
  let changed = prev === undefined || revived
  const stamp = (field: string, value: unknown) => {
    f[field] = [value, t]
    changed = true
  }
  for (const [field, value] of Object.entries(next)) {
    const old = prev?.f[field]
    if (!old || revived) stamp(field, value)
    else if (sameValue(old[0], value)) f[field] = old
    else if (before && field in before && sameValue(before[field], value)) f[field] = old
    // Lo sellado es más nuevo que esta hora (al retomar lo guardado): vale lo sellado.
    else if (t <= old[1]) f[field] = old
    else stamp(field, value)
  }
  for (const [field, old] of Object.entries(prev?.f ?? {})) {
    if (field in next) continue
    const removedHere = isDynamic(key, field) && old[0] !== null && t > old[1] && (revived || (before && (before[field] ?? null) !== null))
    if (removedHere) stamp(field, null)
    else f[field] = old
  }
  if (!changed) return prev
  return forgetGone(prev?.x ? { key, f, x: prev.x } : { key, f })
}

/** Gana el campo con la hora mayor; empate, el valor mayor como texto (los dos lados eligen lo mismo). */
function newer(a: [unknown, number] | undefined, b: [unknown, number] | undefined): [unknown, number] | undefined {
  if (!a) return b
  if (!b) return a
  if (a[1] !== b[1]) return a[1] > b[1] ? a : b
  return canonical(a[0]) >= canonical(b[0]) ? a : b
}

/**
 * Lo borraron los dos: cuenta lo que vio cualquiera de ellos. Quedarse con una sola lápida devolvía una tarea que uno
 * había tachado justo antes de borrarla.
 */
function mergeTombs(a: Tombstone, b: Tombstone): Tombstone {
  const t = Math.max(a.t, b.t)
  const seen = Math.max(a.seen, b.seen)
  if (a.at && b.at) {
    const at = { ...a.at }
    for (const [field, time] of Object.entries(b.at)) at[field] = Math.max(at[field] ?? 0, time)
    return { t, seen, at }
  }
  // La misma lápida, que volvió de un dispositivo con la 1.9 sin el detalle.
  const at = a.t === b.t && a.seen === b.seen ? (a.at ?? b.at) : undefined
  return at ? { t, seen, at } : { t, seen }
}

/**
 * Lo más lejos en el futuro que se acepta una hora de otro dispositivo: un reloj adelantado unas horas sí, una
 * hora absurda (que ganaría para siempre y pararía el reloj de todos) no.
 */
export const MAX_SKEW_MS = 24 * 60 * 60 * 1000

export function merge(local: Stamped | undefined, remote: Stamped): Stamped {
  if (!local) return remote
  const f: Record<string, [unknown, number]> = {}
  for (const field of new Set([...Object.keys(local.f), ...Object.keys(remote.f)])) {
    f[field] = newer(local.f[field], remote.f[field])!
  }
  const x = !local.x ? remote.x : !remote.x ? local.x : mergeTombs(local.x, remote.x)
  return forgetGone(x ? { key: local.key, f, x } : { key: local.key, f })
}

export const sameStamped = (a: Stamped | undefined, b: Stamped | undefined): boolean =>
  a === b || (a !== undefined && b !== undefined && canonical(a) === canonical(b))

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isTime = (t: unknown): t is number => typeof t === 'number' && Number.isFinite(t) && t >= 0

function parseTomb(raw: unknown): Tombstone | null {
  if (!isObject(raw) || !isTime(raw.t) || !isTime(raw.seen)) return null
  if (raw.at === undefined) return { t: raw.t, seen: raw.seen }
  if (!isObject(raw.at) || !Object.values(raw.at).every(isTime)) return null
  return { t: raw.t, seen: raw.seen, at: raw.at as Record<string, number> }
}

/** Si `value` es un registro sellado bien formado (lo que llega descifrado de la sala). Sus horas, ver `isAhead`. */
export function parseStamped(value: unknown): Stamped | null {
  if (!isObject(value) || typeof value.key !== 'string' || !value.key || !isObject(value.f)) return null
  const f: Record<string, [unknown, number]> = {}
  for (const [field, pair] of Object.entries(value.f)) {
    if (!Array.isArray(pair) || pair.length !== 2 || !isTime(pair[1])) return null
    f[field] = [pair[0], pair[1]]
  }
  if (value.x === undefined) return { key: value.key, f }
  const x = parseTomb(value.x)
  return x && { key: value.key, f, x }
}

/** Alguna de sus horas está más allá de lo creíble: o el reloj de quien lo escribió va muy adelantado, o el de aquí muy atrasado. */
export function isAhead(stamped: Stamped, now: number = Date.now()): boolean {
  const limit = now + MAX_SKEW_MS
  return maxT(stamped) > limit || (stamped.x !== undefined && Math.max(stamped.x.t, stamped.x.seen, ...Object.values(stamped.x.at ?? {})) > limit)
}

/**
 * Lo que este dispositivo selló con su fecha muy adelantada, cuando ya está bien puesta: con la hora de ahora. Si no,
 * nadie lo aceptaría hasta que llegara de verdad aquel día.
 */
export function broughtBack(stamped: Stamped, now: number): Stamped {
  if (!isAhead(stamped, now)) return stamped
  const times = (at: Record<string, number>) => Object.fromEntries(Object.entries(at).map(([field, t]) => [field, Math.min(t, now)]))
  const f = Object.fromEntries(Object.entries(stamped.f).map(([field, [value, t]]): [string, [unknown, number]] => [field, [value, Math.min(t, now)]]))
  if (!stamped.x) return { key: stamped.key, f }
  const { t, seen, at } = stamped.x
  const x = { t: Math.min(t, now), seen: Math.min(seen, now), ...(at && { at: times(at) }) }
  return { key: stamped.key, f, x }
}

/** Reloj híbrido: nunca va hacia atrás y, tras ver una hora de otro dispositivo, escribe por delante de ella. */
export class Clock {
  private last: number

  constructor(last = 0, private readonly now: () => number = Date.now) {
    this.last = last
  }

  tick(): number {
    this.last = Math.max(this.now(), this.last + 1)
    return this.last
  }

  observe(t: number): void {
    if (Number.isFinite(t) && t > this.last && t <= this.now() + MAX_SKEW_MS) this.last = t
  }

  get value(): number {
    return this.last
  }
}
