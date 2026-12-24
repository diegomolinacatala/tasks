import { delMany, getMany } from 'idb-keyval'
import type { RoomLink } from '../../types'
import type { SavedEntry } from '../persistence'
import { socketUrl } from './api'
import { recordId, roomKeys, seal, sealPacked, unseal } from './crypto'
import type { RoomKeys } from './crypto'
import type { Fields } from './records'
import { isKnownKey, isNewKind } from './records'
import { Replica } from './replica'
import type { Delivery, Outgoing, ReplicaSnapshot } from './replica'
import { MAX_SKEW_MS, isAhead, isLive, parseStamped } from './stamp'
import type { Stamped } from './stamp'

export type SyncStatus = 'connecting' | 'online' | 'offline'

/** Por qué se cierra una sala para siempre: ya no eres miembro (4003, 4001) o ya no existe (4004). */
export type GoneReason = 'removed' | 'missing'

/** Lo de esta sala en el último estado escrito, y a qué hora se escribió. */
export interface SavedRecords {
  records: ReadonlyMap<string, Fields>
  savedAt: number
}

export interface RoomSyncOptions {
  base: string
  link: RoomLink
  /** `personal` o el id de la cesta: qué registros se esperan. */
  scope: string
  /** Con qué hora se sella lo que ya hay si no se guardó nada de la sala (1 al entrar en un grupo que existe). */
  initialT?: number | null
  /** `null` si ese estado aún no tenía esta sala (una cesta recién llegada). */
  saved: () => Promise<SavedRecords | null>
  apply: (delivery: Delivery) => void
  /** Hay algo nuevo que guardar de la sala (`capture`). */
  onDirty: () => void
  onStatus?: (status: SyncStatus) => void
  onGone?: (reason: GoneReason) => void
  /** La fecha de este dispositivo o la de otro está muy mal: lo suyo no se puede ordenar. `mine`, si es la de este. */
  onSkew?: (mine: boolean) => void
}

interface WireRecord {
  k: string
  v: string
  d: 0 | 1
  s?: number
}

type StoredReplica = ReplicaSnapshot & {
  /** De qué miembro es: quien sale de una sala y vuelve a entrar empieza de cero. La 1.9 no lo apuntaba. */
  member?: string
}

interface Sent {
  key: string
  version: number
}

const tag = ({ key, version }: Sent): string => `${key}#${version}`

/** Un mensaje no pasa de aquí (el servidor corta a 1 MB) salvo que un solo registro ocupe más. */
const PUT_CHARS = 600_000
const PUT_RECORDS = 200
/** Escribiendo una nota hay un cambio cada pocas letras: se sube como mucho cada tanto. */
const NOTES_EVERY_MS = 2000
const PING_MS = 25_000
const MAX_BACKOFF_MS = 30_000
/** Al volver a la app, si el socket no contesta en este rato se da por muerto (iOS los deja así al suspender). */
const PONG_TIMEOUT_MS = 5000

const storeKey = (room: string) => `tasks:sync:${room}`
/** La hora del estado con el que se guardó la sala por última vez (`Replica.resume`). */
const atKey = (room: string) => `${storeKey(room)}:at`

export const forgetRoom = (room: string): Promise<void> => delMany([storeKey(room), atKey(room)]).catch(() => undefined)

/**
 * Una sala abierta: la réplica de este dispositivo, cifrada hacia el servidor y conectada por WebSocket
 * mientras la app está abierta. Se reconecta sola al volver la red o la app.
 */
export class RoomSync {
  private replica: Replica | null = null
  private keys: RoomKeys | null = null
  private socket: WebSocket | null = null
  /** El último estado pintado, en registros de esta sala, y hasta qué tanda recibida lleva. */
  private seen: { records: ReadonlyMap<string, Fields>; rev: number } | null = null
  private isDirty = false
  private status: SyncStatus = 'offline'
  private stopped = false
  private ready = false
  private backoff = 1000
  private retry: ReturnType<typeof setTimeout> | undefined
  private ping: ReturnType<typeof setInterval> | undefined
  private pongTimer: ReturnType<typeof setTimeout> | undefined
  private flushTimer: ReturnType<typeof setTimeout> | undefined
  private notesAt = 0
  private putId = 0
  private readonly inflight = new Map<number, Sent[]>()
  /** Lo que el servidor no ha querido (no cabe): se vuelve a intentar en la próxima conexión o si cambia. */
  private readonly refused = new Set<string>()
  private readonly ids = new Map<string, string>()
  /** Lo que llega se descifra en orden: una cola de promesas. */
  private queue: Promise<void> = Promise.resolve()
  private resetKeys: Set<string> | null = null
  /** Hasta dónde se puede dar por leída la sala: justo antes de lo que no se pudo ordenar por su fecha. */
  private readLimit = Infinity
  /** Cuánto se separa el reloj de este dispositivo del del servidor. */
  private skew = 0

  constructor(private readonly options: RoomSyncOptions) {}

  async start(): Promise<void> {
    const { room, key, member } = this.options.link
    const [saved, keys] = await Promise.all([this.options.saved(), roomKeys(key)])
    const [stored, at] = await getMany<unknown>([storeKey(room), atKey(room)]).catch(() => [])
    if (this.stopped) return
    const snapshot = (stored as StoredReplica | undefined) ?? null
    const isMine = snapshot !== null && (snapshot.member === undefined || snapshot.member === member)
    this.keys = keys
    this.replica = new Replica(isMine && saved ? snapshot : null, this.options.initialT ?? null)
    if (isMine && saved) this.apply(this.replica.resume(saved.records, saved.savedAt, typeof at === 'number' ? at : null))
    if (this.seen) this.look()
    this.markDirty()
    window.addEventListener('online', this.wake)
    document.addEventListener('visibilitychange', this.onVisibility)
    this.connect()
  }

  /** El estado ha cambiado (lleva lo recibido hasta la tanda `rev`): lo de aquí se sella y se sube. */
  update(records: ReadonlyMap<string, Fields>, rev: number): void {
    this.seen = { records, rev }
    if (this.replica && !this.stopped) this.look()
  }

  /** Lo que se guarda de la sala con el estado escrito a la hora `savedAt`. */
  capture(savedAt: number): SavedEntry[] {
    if (!this.replica || this.stopped) return []
    const { room, member } = this.options.link
    const at: SavedEntry = [atKey(room), savedAt]
    if (!this.isDirty) return [at]
    this.isDirty = false
    const stored: StoredReplica = { ...this.replica.snapshot(), member }
    return [[storeKey(room), stored], at]
  }

  /** No se pudo escribir lo de `capture`. */
  saveFailed(): void {
    this.isDirty = true
  }

  /** Lo que se sabe de la sala se guarda antes de parar, con `capture`. */
  stop(): void {
    this.stopped = true
    clearTimeout(this.retry)
    clearTimeout(this.pongTimer)
    clearTimeout(this.flushTimer)
    clearInterval(this.ping)
    window.removeEventListener('online', this.wake)
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.socket?.close(1000)
    this.socket = null
  }

  private look() {
    if (!this.replica || !this.seen) return
    const { grew, fix } = this.replica.local(this.seen.records, this.seen.rev)
    if (grew) {
      this.markDirty()
      this.flush()
    }
    this.apply(fix)
  }

  private apply(delivery: Delivery | null) {
    if (!delivery) return
    this.markDirty()
    this.options.apply(delivery)
  }

  private markDirty() {
    this.isDirty = true
    this.options.onDirty()
  }

  private setStatus(status: SyncStatus) {
    if (status === this.status) return
    this.status = status
    this.options.onStatus?.(status)
  }

  private readonly wake = () => {
    if (this.stopped || this.socket) return
    clearTimeout(this.retry)
    this.backoff = 1000
    this.connect()
  }

  private readonly onVisibility = () => {
    if (document.visibilityState !== 'visible') {
      this.flush(true)
      return
    }
    const socket = this.socket
    if (!socket) return this.wake()
    // Puede que se haya puesto bien la fecha en Ajustes: lo que no se pudo ordenar se vuelve a pedir.
    if (socket.readyState !== WebSocket.OPEN || this.readLimit < Infinity) {
      socket.close()
      return
    }
    // Abierto en apariencia: si no contesta, se cierra y `onclose` reconecta.
    socket.send('{"t":"ping"}')
    clearTimeout(this.pongTimer)
    this.pongTimer = setTimeout(() => socket.close(4000), PONG_TIMEOUT_MS)
  }

  private connect() {
    if (this.stopped || !this.replica) return
    this.setStatus('connecting')
    this.ready = false
    this.readLimit = Infinity
    this.refused.clear()
    // Lo que llega hasta `ready` es ponerse al día: si el servidor dice que es la sala entera, hace falta.
    this.resetKeys = new Set()
    let socket: WebSocket
    try {
      socket = new WebSocket(socketUrl(this.options.base, this.options.link.room))
    } catch {
      this.scheduleRetry()
      return
    }
    this.socket = socket
    socket.onopen = () => {
      socket.send(JSON.stringify({ t: 'auth', token: this.options.link.token, since: this.replica?.seq ?? 0 }))
      clearInterval(this.ping)
      this.ping = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send('{"t":"ping"}'), PING_MS)
    }
    socket.onmessage = (event) => {
      const raw = typeof event.data === 'string' ? event.data : ''
      this.queue = this.queue.then(() => this.onMessage(socket, raw)).catch(() => undefined)
    }
    socket.onclose = (event) => {
      if (this.socket !== socket) return
      this.socket = null
      this.ready = false
      clearInterval(this.ping)
      clearTimeout(this.pongTimer)
      this.inflight.clear()
      if (event.code === 4001 || event.code === 4003 || event.code === 4004) {
        this.stop()
        this.setStatus('offline')
        this.options.onGone?.(event.code === 4004 ? 'missing' : 'removed')
        return
      }
      this.setStatus('offline')
      this.scheduleRetry()
    }
  }

  private scheduleRetry() {
    if (this.stopped) return
    clearTimeout(this.retry)
    // Con la app en segundo plano no se insiste: al volver, `onVisibility` reconecta.
    if (document.visibilityState === 'hidden') return
    this.retry = setTimeout(() => this.connect(), this.backoff)
    this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS)
  }

  private async onMessage(socket: WebSocket, raw: string) {
    let message: Record<string, unknown>
    try {
      message = JSON.parse(raw) as Record<string, unknown>
    } catch {
      return
    }
    // De una conexión anterior: la nueva lo ha vuelto a pedir.
    if (!this.replica || this.stopped || this.socket !== socket) return
    switch (message.t) {
      case 'pong':
        clearTimeout(this.pongTimer)
        return
      case 'recs':
        if (Array.isArray(message.recs)) await this.onRecords(message.recs as WireRecord[], message.seq)
        return
      case 'ready':
        this.onReady(message)
        return
      case 'error':
        if (typeof message.id === 'number') this.onRefused(message.id)
        return
      case 'ack':
        if (typeof message.id === 'number') this.replica.ack(this.answered(message.id))
        this.readUpTo(message.seq)
        this.markDirty()
    }
  }

  private async onRecords(recs: readonly WireRecord[], seq: unknown) {
    const { records, keys } = await this.open(recs)
    const replica = this.replica
    if (!replica || this.stopped) return
    for (const key of keys) this.resetKeys?.add(key)
    const delivery = replica.receive(records)
    this.readUpTo(seq)
    this.markDirty()
    this.apply(delivery)
    if (this.ready) this.flush()
  }

  private onReady(message: Record<string, unknown>) {
    const replica = this.replica!
    if (message.reset === true) {
      replica.reset(this.resetKeys ?? new Set())
      // El cursor pasa a ser el del servidor aunque sea menor (una sala que perdió lo guardado).
      replica.seq = 0
    }
    this.resetKeys = null
    this.readUpTo(message.seq)
    this.skew = typeof message.now === 'number' ? Math.abs(message.now - Date.now()) : 0
    this.ready = true
    this.warnSkew()
    this.backoff = 1000
    this.setStatus('online')
    this.markDirty()
    this.flush()
  }

  /** Con la fecha muy mal no se sabe qué fue antes: o lo de este dispositivo o lo de otro no se puede mezclar. */
  private warnSkew() {
    const mine = this.skew > MAX_SKEW_MS
    if (this.ready && (mine || this.readLimit < Infinity)) this.options.onSkew?.(mine)
  }

  private readUpTo(seq: unknown) {
    if (this.replica && typeof seq === 'number') this.replica.seq = Math.max(this.replica.seq, Math.min(seq, this.readLimit))
  }

  private answered(id: number): Sent[] {
    const sent = this.inflight.get(id) ?? []
    this.inflight.delete(id)
    return sent
  }

  /** El servidor no ha guardado un envío: se parte por la mitad hasta dar con lo que no quiere, y lo demás se sube. */
  private onRefused(id: number) {
    const sent = this.answered(id)
    if (sent.length <= 1) {
      for (const item of sent) this.refused.add(tag(item))
      return
    }
    const half = Math.ceil(sent.length / 2)
    for (const part of [sent.slice(0, half), sent.slice(half)]) this.post(new Set(part.map((item) => item.key)))
  }

  /** Lo descifrado que se puede mezclar, y las claves de todo lo que esta versión conoce. */
  private async open(recs: readonly WireRecord[]): Promise<{ records: Stamped[]; keys: string[] }> {
    const keys = this.keys
    if (!keys) return { records: [], keys: [] }
    const records: Stamped[] = []
    const known: string[] = []
    for (const rec of recs) {
      if (!rec || typeof rec.k !== 'string' || typeof rec.v !== 'string') continue
      const stamped = parseStamped(await unseal(keys.enc, rec.v))
      if (!stamped || !isKnownKey(stamped.key, this.options.scope)) continue
      // Un registro cuyo id no es el de su clave lógica no se acepta: alguien lo ha cambiado de sitio.
      if ((await this.idOf(stamped.key)) !== rec.k) continue
      known.push(stamped.key)
      if (isAhead(stamped)) {
        // Ganaría para siempre. No se da por leído: con la fecha corregida, se vuelve a pedir.
        this.readLimit = Math.min(this.readLimit, typeof rec.s === 'number' ? rec.s - 1 : (this.replica?.seq ?? 0))
        this.warnSkew()
      } else records.push(stamped)
    }
    return { records, keys: known }
  }

  private async idOf(key: string): Promise<string> {
    const known = this.ids.get(key)
    if (known) return known
    const id = await recordId(this.keys!, key)
    this.ids.set(key, id)
    return id
  }

  private flushSoon(delay: number) {
    this.flushTimer ??= setTimeout(() => {
      this.flushTimer = undefined
      this.flush()
    }, delay)
  }

  /** Sube lo pendiente que no está ya en camino; lo que es solo de notas espera un poco, salvo con `now`. */
  private flush(now = false) {
    if (!this.replica || !this.socket || !this.ready || this.socket.readyState !== WebSocket.OPEN) return
    const wait = this.notesAt + NOTES_EVERY_MS - Date.now()
    if (!now && wait > 0 && this.waiting().every((item) => isNewKind(item.stamped.key))) this.flushSoon(wait)
    else this.post()
  }

  private waiting(): Outgoing[] {
    const busy = new Set([...this.inflight.values()].flat().map(tag))
    return (this.replica?.pending() ?? []).filter(({ stamped: { key }, version }) => {
      const id = tag({ key, version })
      return !busy.has(id) && !this.refused.has(id)
    })
  }

  /** Manda lo pendiente (o solo `keys`). Se mira al llegarle el turno: lo que cambie mientras tanto va ya cambiado. */
  private post(keys?: ReadonlySet<string>) {
    this.queue = this.queue
      .then(async () => {
        const socket = this.socket
        if (!socket || !this.ready) return
        const pending = this.waiting()
        await this.send(socket, keys ? pending.filter((item) => keys.has(item.stamped.key)) : pending)
      })
      .catch(() => undefined)
  }

  private async send(socket: WebSocket, pending: readonly Outgoing[]) {
    const keys = this.keys
    if (!keys) return
    let recs: WireRecord[] = []
    let sent: Sent[] = []
    let size = 0
    const post = () => {
      if (!recs.length || socket !== this.socket || socket.readyState !== WebSocket.OPEN) return
      const id = ++this.putId
      this.inflight.set(id, sent)
      socket.send(JSON.stringify({ t: 'put', id, recs }))
      recs = []
      sent = []
      size = 0
    }
    for (const { stamped, version } of pending) {
      const isNote = isNewKind(stamped.key)
      if (isNote) this.notesAt = Date.now()
      const v = await (isNote ? sealPacked : seal)(keys.enc, stamped)
      if (recs.length >= PUT_RECORDS || size + v.length > PUT_CHARS) post()
      recs.push({ k: await this.idOf(stamped.key), v, d: isLive(stamped) ? 0 : 1 })
      sent.push({ key: stamped.key, version })
      size += v.length
    }
    post()
  }
}
