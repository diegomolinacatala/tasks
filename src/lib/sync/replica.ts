import type { Fields, SyncChange } from './records'
import { RECORD_KINDS, applied } from './records'
import { Clock, MAX_SKEW_MS, broughtBack, isLive, maxT, merge, sameFields, sameStamped, sameValue, stampLocal, valueOf } from './stamp'
import type { Stamped } from './stamp'

/** Lo que se guarda de una sala en este dispositivo para seguir donde se dejó. */
export interface ReplicaSnapshot {
  /** Hasta qué escritura del servidor se ha leído. */
  seq: number
  clock: number
  stamped: Record<string, Stamped>
  /** Registros que aún no ha confirmado el servidor. */
  outbox: string[]
  /** Los tipos de registro que entendía quien lo guardó (`RECORD_KINDS`). La 1.9 no lo apuntaba. */
  kinds?: string
  /** Lo recibido que el estado aún no enseñaba: qué tenía él de cada registro (`null` = nada). */
  behind?: Record<string, Fields | null>
}

export interface Outgoing {
  stamped: Stamped
  version: number
}

/** Una tanda de cambios que aplicar al estado, y su número: el estado dice hasta cuál lleva (`receivedRev`). */
export interface Delivery {
  rev: number
  changes: SyncChange[]
}

type Records = ReadonlyMap<string, Fields>

/** Común a todas las salas: el estado es uno y las recibe en este orden. */
let lastRev = 0

/** El cambio que lleva de `before` a `after`, o `null` si ya son lo mismo. */
function changeOf(key: string, before: Fields | null, after: Fields | null): SyncChange | null {
  if (before === null || after === null) return before === after ? null : { key, value: after }
  const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])]
  const changed = fields.filter((field) => !sameValue(before[field] ?? null, after[field] ?? null))
  return changed.length ? { key, value: after, fields: changed } : null
}

/**
 * La copia de una sala en este dispositivo, sin red ni cifrado (eso es `engine.ts`): sabe qué ha cambiado
 * aquí, mezcla lo que llega y decide qué hay que subir. Pura y síncrona, para poder probarla entera.
 *
 * Lo recibido llega al estado más tarde (React pinta cuando puede), y mientras tanto el estado enseña algo viejo que
 * no es un cambio hecho aquí. Por eso cada tanda lleva su número: al mirar un estado se sabe qué tandas lleva ya, y lo
 * que se salga de «lo que había más esas tandas» es lo que se ha tocado en este dispositivo.
 */
export class Replica {
  seq: number
  private readonly clock: Clock
  private readonly stamped: Map<string, Stamped>
  /** Lo que tenía el estado la última vez que se miró. */
  private known: Records | null = null
  /** Lo entregado que ese estado aún no llevaba. */
  private given: readonly { rev: number; change: SyncChange }[] = []
  private readonly behind: ReadonlyMap<string, Fields | null>
  private readonly outbox = new Map<string, number>()
  private version = 0

  /**
   * `initialT`: con qué hora se sella lo que ya hay la primera vez, si no hay nada guardado de la sala. Al
   * entrar en un grupo que ya existe es 1, la más antigua: lo de los vinculados manda.
   */
  constructor(
    snapshot: ReplicaSnapshot | null,
    private readonly initialT: number | null = null,
    now: () => number = Date.now,
  ) {
    // Quien lo guardó no entendía estos tipos de registro (una versión anterior): los que tiró al recibirlos solo
    // vuelven leyendo la sala desde el principio.
    this.seq = snapshot?.kinds === RECORD_KINDS ? snapshot.seq : 0
    // La fecha de este dispositivo iba muy adelantada y ya no: su reloj vuelve a la de verdad, y lo que selló, también.
    const wasAhead = snapshot !== null && snapshot.clock > now() + MAX_SKEW_MS
    this.clock = new Clock(wasAhead ? 0 : (snapshot?.clock ?? 0), now)
    this.stamped = new Map(Object.entries(snapshot?.stamped ?? {}))
    this.behind = new Map(Object.entries(snapshot?.behind ?? {}))
    for (const key of snapshot?.outbox ?? []) this.queue(key)
    for (const [key, stamped] of wasAhead ? [...this.stamped] : []) {
      const back = broughtBack(stamped, now())
      if (back === stamped) continue
      this.stamped.set(key, back)
      this.queue(key)
    }
  }

  private queue(key: string): void {
    this.outbox.set(key, ++this.version)
  }

  private deliver(changes: SyncChange[]): Delivery | null {
    if (!changes.length) return null
    const rev = ++lastRev
    this.given = [...this.given, ...changes.map((change) => ({ rev, change }))]
    return { rev, changes }
  }

  /**
   * Retoma la sala guardada con el último estado escrito (`saved`, a la hora `savedAt`). `at` es la hora del estado con
   * el que se guardó la sala: van en la misma transacción, así que lo normal es que coincidan y que lo único distinto
   * sea algo recibido que no llegó a verse. Devuelve lo que hay que aplicar al estado.
   *
   * Si el estado es más nuevo (se cerró la app antes de abrir la sala, o en el iPhone solo se escribió el fichero), lo
   * distinto se hizo aquí: se sella con la hora del estado y no con la de ahora, que ganaría a lo que otro haya escrito
   * después. Sin `at` (lo guardó la 1.9) no se sabe cuál va por delante: lo que falta en el estado se devuelve en vez
   * de borrarlo para todos.
   */
  resume(saved: Records, savedAt: number, at: number | null): Delivery | null {
    if (at !== null && at >= savedAt) {
      // Lo que la sala no conoce (un tipo nuevo de esta versión) cuenta como recién hecho: se sube.
      this.known = new Map([...saved].filter(([key]) => this.stamped.has(key)))
      return this.catchUp(saved, at === savedAt ? this.behind.keys() : this.stamped.keys())
    }
    const known = new Map<string, Fields>()
    for (const [key, stamped] of this.stamped) {
      const value = this.behind.has(key) ? this.behind.get(key)! : valueOf(stamped)
      const shown = value && applied(null, { key, value })
      if (shown && (at !== null || saved.has(key))) known.set(key, shown)
    }
    this.diff(known, known, saved, savedAt)
    this.known = saved
    return this.catchUp(saved, this.stamped.keys())
  }

  /** Lo que tiene la sala y no enseña el estado, de entre `keys`. */
  private catchUp(records: Records, keys: Iterable<string>): Delivery | null {
    return this.deliver([...keys].flatMap((key) => this.missing(key, records.get(key) ?? null) ?? []))
  }

  /** El cambio que le falta a un registro del estado para enseñar lo sellado; nada si solo es cómo lo sanea. */
  private missing(key: string, record: Fields | null): SyncChange | null {
    const change = changeOf(key, record, valueOf(this.stamped.get(key)))
    return change && !sameFields(applied(record, change), record) ? change : null
  }

  /**
   * Sella a la hora `t` lo que se ha tocado aquí: lo distinto entre `base` (lo que enseñaría el estado si no se hubiera
   * tocado nada) y `records`. `known` es lo que llegó a enseñar: algo recibido que no cabe no es algo borrado aquí.
   */
  private diff(known: Records, base: Records, records: Records, t: number): boolean {
    let grew = false
    const touch = (key: string, before: Fields | undefined, value: Fields | null) => {
      const prev = this.stamped.get(key)
      const next = stampLocal(prev, key, before, value, t)
      if (!next || next === prev) return
      this.stamped.set(key, next)
      this.queue(key)
      grew = true
    }
    for (const [key, value] of records) {
      const before = base.get(key)
      if (before !== value && !sameFields(before, value)) touch(key, before, value)
    }
    for (const [key, before] of base) if (!records.has(key) && known.has(key)) touch(key, before, null)
    return grew
  }

  /**
   * Mira el estado, que lleva lo recibido hasta la tanda `rev`: lo que cambió aquí se sella y queda por subir. `grew`,
   * si hay algo nuevo que subir; `fix`, lo que hay que volver a aplicar porque algo recibido pisó en el estado un cambio
   * hecho aquí justo después.
   */
  local(records: Records, rev: number): { grew: boolean; fix: Delivery | null } {
    const t = this.known === null && this.initialT !== null ? this.initialT : this.clock.tick()
    const known = this.known ?? new Map<string, Fields>()
    const due = this.given.filter((item) => item.rev <= rev).map((item) => item.change)
    const base = due.length ? new Map(known) : known
    for (const change of due) {
      const next = applied(base.get(change.key) ?? null, change)
      if (next) (base as Map<string, Fields>).set(change.key, next)
      else (base as Map<string, Fields>).delete(change.key)
    }
    if (due.length) this.given = this.given.filter((item) => item.rev > rev)
    const grew = this.diff(known, base, records, t)
    this.known = records
    const waiting = new Set(this.given.map((item) => item.change.key))
    const settled = [...new Set(due.map((change) => change.key))].filter((key) => !waiting.has(key) && (records.has(key) || known.has(key)))
    return { grew, fix: this.catchUp(records, settled) }
  }

  /** Mezcla lo que llega de la sala; devuelve lo que hay que aplicar al estado. */
  receive(incoming: readonly Stamped[]): Delivery | null {
    const changes: SyncChange[] = []
    for (const remote of incoming) {
      this.clock.observe(Math.max(maxT(remote), remote.x?.t ?? 0))
      const local = this.stamped.get(remote.key)
      const merged = merge(local, remote)
      // El servidor guarda lo último que le mandan, sin mezclar: si aquí se sabe algo más, se vuelve a subir (quien
      // lo mandó puede no volver a conectarse, y otro que entrara no lo vería).
      if (sameStamped(merged, remote)) this.outbox.delete(remote.key)
      else this.queue(remote.key)
      if (local && sameStamped(merged, local)) continue
      this.stamped.set(remote.key, merged)
      const change = changeOf(remote.key, valueOf(local), valueOf(merged))
      if (change) changes.push(change)
    }
    return this.deliver(changes)
  }

  /**
   * El servidor podó lápidas viejas y ha mandado la sala entera: lo borrado que no está ya se olvida, y lo
   * vivo que no conoce se vuelve a subir.
   */
  reset(received: ReadonlySet<string>): void {
    for (const [key, stamped] of [...this.stamped]) {
      if (received.has(key)) continue
      if (isLive(stamped)) this.queue(key)
      else {
        this.stamped.delete(key)
        this.outbox.delete(key)
      }
    }
  }

  pending(): Outgoing[] {
    return [...this.outbox].flatMap(([key, version]) => {
      const stamped = this.stamped.get(key)
      return stamped ? [{ stamped, version }] : []
    })
  }

  /** Lo subido y confirmado; lo que cambió mientras tanto sigue pendiente. */
  ack(sent: readonly { key: string; version: number }[]): void {
    for (const { key, version } of sent) if (this.outbox.get(key) === version) this.outbox.delete(key)
  }

  get hasPending(): boolean {
    return this.outbox.size > 0
  }

  snapshot(): ReplicaSnapshot {
    const behind: Record<string, Fields | null> = {}
    for (const { change } of this.given) behind[change.key] = this.known?.get(change.key) ?? null
    // Tampoco lo que el estado no quiso (no cabía): al retomar no se debe tomar por borrado aquí.
    for (const [key, stamped] of this.stamped) if (!this.known?.has(key) && isLive(stamped)) behind[key] = null
    return {
      seq: this.seq,
      clock: this.clock.value,
      stamped: Object.fromEntries(this.stamped),
      outbox: [...this.outbox.keys()],
      kinds: RECORD_KINDS,
      behind,
    }
  }
}
