import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Action } from '../../state/actions'
import { emptyState, receivedRev, reducer } from '../../state/reducer'
import type { AppState } from '../../types'
import { newRoomKey, recordId, roomKeys, seal, unseal } from './crypto'
import { RoomSync, forgetRoom } from './engine'
import type { GoneReason, SyncStatus } from './engine'
import { PERSONAL, personalRecords } from './records'
import type { Stamped } from './stamp'

const ROOM = 'sala-sala-sala-sala-12'
const KEY = newRoomKey()
const DAY = 24 * 60 * 60 * 1000

/** Lo que hay en IndexedDB: el motor solo lee de ahí; escribe quien guarda el estado (`capture`). */
const db = vi.hoisted(() => ({ disk: new Map<string, unknown>() }))
vi.mock('idb-keyval', () => ({
  getMany: async (keys: string[]) => keys.map((key) => db.disk.get(key)),
  delMany: async (keys: string[]) => keys.forEach((key) => db.disk.delete(key)),
}))

interface Wire {
  k: string
  v: string
  d: 0 | 1
  s: number
}

type Put = { t: 'put'; id: number; recs: Wire[] }

/** El servidor de una sala: guarda lo último de cada registro y lo reparte, sin entender nada (`worker/src/room*.ts`). */
class Server {
  seq = 0
  records = new Map<string, Wire>()
  sockets = new Set<Socket>()
  puts: Put[] = []
  /** Con qué estado rechazar un envío; nada, se acepta. */
  refuse: (put: Put) => number | null = () => null
  now: () => number = Date.now
  isDeaf = false

  write(recs: readonly Omit<Wire, 's'>[]): Wire[] {
    return recs.map((rec) => {
      const stored = { ...rec, s: ++this.seq }
      this.records.set(rec.k, stored)
      return stored
    })
  }

  receive(socket: Socket, message: Record<string, unknown>) {
    if (this.isDeaf) return
    if (message.t === 'auth') {
      const since = message.since as number
      const recs = [...this.records.values()].filter((rec) => since > this.seq || rec.s > since).sort((a, b) => a.s - b.s)
      if (recs.length) socket.deliver({ t: 'recs', recs, seq: this.seq })
      socket.deliver({ t: 'ready', seq: this.seq, now: this.now(), ...(since > this.seq ? { reset: true } : {}) })
    } else if (message.t === 'ping') socket.deliver({ t: 'pong' })
    else if (message.t === 'put') {
      const put = message as unknown as Put
      this.puts.push(put)
      const status = this.refuse(put)
      if (status !== null) return socket.deliver({ t: 'error', id: put.id, status })
      const recs = this.write(put.recs)
      socket.deliver({ t: 'ack', id: put.id, seq: this.seq })
      for (const other of this.sockets) if (other !== socket) other.deliver({ t: 'recs', recs, seq: this.seq })
    }
  }
}

let server: Server

class Socket {
  static readonly OPEN = 1
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null

  constructor(readonly url: string) {
    queueMicrotask(() => {
      if (this.readyState !== 0) return
      this.readyState = Socket.OPEN
      server.sockets.add(this)
      this.onopen?.()
    })
  }

  send(raw: string) {
    const message = JSON.parse(raw) as Record<string, unknown>
    queueMicrotask(() => server.receive(this, message))
  }

  deliver(message: unknown) {
    if (this.readyState === Socket.OPEN) this.onmessage?.({ data: JSON.stringify(message) })
  }

  close(code = 1000) {
    if (this.readyState === 3) return
    this.readyState = 3
    server.sockets.delete(this)
    this.onclose?.({ code })
  }
}

const listeners = new Map<string, Set<() => void>>()
const target = {
  addEventListener: (type: string, listener: () => void) => void listeners.set(type, (listeners.get(type) ?? new Set()).add(listener)),
  removeEventListener: (type: string, listener: () => void) => void listeners.get(type)?.delete(listener),
}
const page = { ...target, visibilityState: 'visible' }
const fire = (type: string) => [...(listeners.get(type) ?? [])].forEach((listener) => listener())
const show = (visibilityState: string) => {
  page.visibilityState = visibilityState
  fire('visibilitychange')
}

beforeEach(() => {
  server = new Server()
  listeners.clear()
  page.visibilityState = 'visible'
  vi.stubGlobal('WebSocket', Socket)
  vi.stubGlobal('window', target)
  vi.stubGlobal('document', page)
})

const running: RoomSync[] = []
afterEach(() => {
  for (const engine of running.splice(0)) engine.stop()
  vi.unstubAllGlobals()
})

interface Saved {
  state: AppState
  savedAt: number
  disk: Map<string, unknown>
}

/** Un dispositivo: su estado, su disco y su sala abierta. */
async function device({ initialT = null as number | null, member = 'miembro', from = null as Saved | null } = {}) {
  let state = from?.state ?? emptyState()
  let saved: Saved = from ?? { state, savedAt: 1, disk: new Map() }
  const seen = { statuses: [] as SyncStatus[], gone: [] as GoneReason[], skew: [] as boolean[], dirty: 0 }
  const engine = new RoomSync({
    base: 'https://servidor',
    link: { room: ROOM, key: KEY, member, token: 'token-token-token-token', owner: true },
    scope: PERSONAL,
    initialT,
    saved: async () => ({ records: personalRecords(saved.state), savedAt: saved.savedAt }),
    apply: (delivery) => act({ type: 'sync/apply', scope: PERSONAL, ...delivery }),
    onDirty: () => void (seen.dirty += 1),
    onStatus: (status) => void seen.statuses.push(status),
    onGone: (reason) => void seen.gone.push(reason),
    onSkew: (mine) => void seen.skew.push(mine),
  })
  const act = (action: Action) => {
    state = reducer(state, action)
    engine.update(personalRecords(state), receivedRev(state))
  }
  running.push(engine)
  engine.update(personalRecords(state), receivedRev(state))
  db.disk = saved.disk
  await engine.start()
  return {
    engine,
    seen,
    act,
    get titles() {
      return state.tasks.map((task) => task.title).sort()
    },
    /** Lo que escribiría la app al cerrarse. */
    save(): Saved {
      const savedAt = saved.savedAt + 1
      const disk = new Map(saved.disk)
      for (const [key, value] of engine.capture(savedAt)) disk.set(key, structuredClone(value))
      saved = { state, savedAt, disk }
      return saved
    },
  }
}

const add = (id: string, title: string): Action => ({ type: 'task/add', id, title, date: null, sectionId: null })
const note = (id: string, text: string): Action => ({ type: 'note/add', id, blocks: [{ id: `${id}-1`, kind: 'title', text: [text] }], now: 1 })
const until = (check: () => void) => vi.waitFor(check, { timeout: 15_000, interval: 5 })
/**
 * Todo lo que estaba en camino ha llegado. Va al paso del cifrado, que es lo que tarda: cada vuelta espera detrás de lo que
 * ya estaba en su cola. Un rato fijo se quedaba corto con el ordenador ocupado.
 */
const quiet = async () => {
  for (let turn = 0; turn < 20; turn += 1) {
    await Promise.all(Array.from({ length: 4 }, () => crypto.subtle.digest('SHA-256', new Uint8Array(64))))
    await new Promise((resolve) => setTimeout(resolve, 2))
  }
}

/** Un registro sellado, tal como lo mandaría otro dispositivo de la sala. */
async function sealed(stamped: Stamped, key = KEY): Promise<Omit<Wire, 's'>> {
  const keys = await roomKeys(key)
  return { k: await recordId(keys, stamped.key), v: await seal(keys.enc, stamped), d: 0 }
}

const readAll = async () => {
  const { enc } = await roomKeys(KEY)
  return Promise.all([...server.records.values()].map(async (rec) => ((await unseal(enc, rec.v)) as Stamped).key))
}

describe('RoomSync', () => {
  it('lo de un dispositivo llega al otro, y el servidor no puede leerlo', async () => {
    const phone = await device()
    phone.act(add('a', 'Cena con Carlota'))
    const pc = await device({ initialT: 1, member: 'ordenador' })
    await until(() => expect(pc.titles).toEqual(['Cena con Carlota']))
    pc.act(add('b', 'Pan'))
    await until(() => expect(phone.titles).toEqual(['Cena con Carlota', 'Pan']))
    expect(phone.seen.statuses).toEqual(['connecting', 'online'])
    expect(JSON.stringify([...server.records])).not.toContain('Carlota')
  })

  it('lo borrado con la app a punto de cerrarse no vuelve ni borra lo que llegó mientras', async () => {
    const phone = await device()
    phone.act(add('a', 'Pan'))
    phone.act(add('b', 'Leche'))
    const pc = await device({ initialT: 1, member: 'ordenador' })
    await until(() => expect(pc.titles).toEqual(['Leche', 'Pan']))
    phone.save()
    phone.act({ type: 'task/remove', id: 'a' })
    const closed = phone.save()
    phone.engine.stop()
    pc.act(add('c', 'Huevos'))
    await quiet()
    const again = await device({ from: closed })
    await until(() => expect(again.titles).toEqual(['Huevos', 'Leche']))
    await until(() => expect(pc.titles).toEqual(['Huevos', 'Leche']))
  })

  it('un estado guardado antes que la sala no borra nada en los demás', async () => {
    const phone = await device()
    phone.act(add('a', 'Pan'))
    await quiet()
    const old = phone.save()
    phone.act(add('b', 'Leche'))
    const now = phone.save()
    phone.engine.stop()
    const again = await device({ from: { state: old.state, savedAt: old.savedAt, disk: now.disk } })
    await until(() => expect(again.titles).toEqual(['Leche', 'Pan']))
    await quiet()
    const pc = await device({ initialT: 1, member: 'ordenador' })
    await until(() => expect(pc.titles).toEqual(['Leche', 'Pan']))
  })

  it('solo guarda la copia entera si ha cambiado, y otra vez si no se pudo escribir', async () => {
    const phone = await device()
    await quiet()
    expect(phone.engine.capture(5).map(([key]) => key)).toEqual([`tasks:sync:${ROOM}`, `tasks:sync:${ROOM}:at`])
    expect(phone.engine.capture(6)).toEqual([[`tasks:sync:${ROOM}:at`, 6]])
    phone.engine.saveFailed()
    expect(phone.engine.capture(7)).toHaveLength(2)
    phone.engine.stop()
    expect(phone.engine.capture(8)).toEqual([])
  })

  it('quien salió y vuelve a entrar no usa la copia de antes', async () => {
    const phone = await device()
    phone.act(add('a', 'Pan'))
    await quiet()
    const saved = phone.save()
    phone.engine.stop()
    // Al entrar en un grupo lo de aquí se vacía: no es que se haya borrado.
    const back = await device({ initialT: 1, member: 'otro', from: { ...saved, state: emptyState() } })
    await until(() => expect(back.titles).toEqual(['Pan']))
  })

  it('un registro que el servidor no admite no para a los demás', async () => {
    const start = [add('a', 'Pan'), add('mala', 'Mala'), add('b', 'Leche'), add('c', 'Huevos')].reduce(reducer, emptyState())
    const bad = await recordId(await roomKeys(KEY), 't:mala')
    server.refuse = (put) => (put.recs.some((rec) => rec.k === bad) ? 507 : null)
    const phone = await device({ from: { state: start, savedAt: 1, disk: new Map() } })
    await until(() => expect(server.records.size).toBeGreaterThan(2))
    await quiet()
    const keys = await readAll()
    expect(keys).toEqual(expect.arrayContaining(['t:a', 't:b', 't:c']))
    expect(keys).not.toContain('t:mala')
    // Lo que no quiso no se le vuelve a mandar con cada cambio; en la siguiente conexión, sí.
    const sent = server.puts.length
    phone.act(add('d', 'Agua'))
    await quiet()
    expect(server.puts.slice(sent).flatMap((put) => put.recs.map((rec) => rec.k))).not.toContain(bad)
    server.refuse = () => null
    ;[...server.sockets][0]!.close(1006)
    fire('online')
    await quiet()
    expect(await readAll()).toEqual(expect.arrayContaining(['t:d', 't:mala']))
  })

  it('con la sala llena lo pendiente se conserva', async () => {
    const phone = await device()
    await quiet()
    server.refuse = () => 507
    phone.act(add('a', 'Pan'))
    await quiet()
    const saved = phone.save()
    phone.engine.stop()
    server.refuse = () => null
    await device({ from: saved })
    await until(async () => expect(server.records.size).toBeGreaterThan(0))
    await quiet()
    expect(await readAll()).toContain('t:a')
  })

  it('lo escrito con una fecha imposible no se mezcla ni se da por leído', async () => {
    const phone = await device()
    phone.act(add('a', 'Pan'))
    await quiet()
    const limit = server.seq
    const title = (t: number): Stamped => ({ key: 't:a', f: { title: ['Del futuro', t] } })
    const socket = [...server.sockets][0]!
    socket.deliver({ t: 'recs', recs: server.write([await sealed(title(Date.now() + 9 * DAY))]), seq: server.seq })
    await quiet()
    expect(phone.titles).toEqual(['Pan'])
    expect(phone.seen.skew).toContain(false)
    const stored = new Map(phone.engine.capture(9)).get(`tasks:sync:${ROOM}`) as { seq: number }
    expect(stored.seq).toBeLessThanOrEqual(limit)
    // Al volver a la app se pide otra vez: el otro ya ha puesto bien la fecha.
    server.write([await sealed(title(Date.now()))])
    show('visible')
    fire('online')
    await until(() => expect(phone.titles).toEqual(['Del futuro']))
  })

  it('dice si la fecha que está mal es la de este dispositivo', async () => {
    server.now = () => Date.now() + 5 * DAY
    const phone = await device()
    await until(() => expect(phone.seen.skew).toEqual([true]))
  })

  it('no acepta lo que no es suyo: otra clave, otro sitio o un tipo que no conoce', async () => {
    const phone = await device()
    phone.act(add('a', 'Pan'))
    await quiet()
    const socket = [...server.sockets][0]!
    const good = await sealed({ key: 't:a', f: { title: ['Cambiada', Date.now() + 1000] } })
    const recs = [
      await sealed({ key: 't:a', f: { title: ['Otra clave', Date.now() + 1000] } }, newRoomKey()),
      { ...good, k: 'otro-sitio-otro-sitio-' },
      await sealed({ key: 'z:algo', f: { x: [1, Date.now()] } }),
      { k: 'roto', v: '', d: 0 as const },
    ]
    socket.deliver({ t: 'recs', recs: server.write(recs), seq: server.seq })
    socket.deliver('esto no es de la sala')
    await quiet()
    expect(phone.titles).toEqual(['Pan'])
    socket.deliver({ t: 'recs', recs: server.write([good]), seq: server.seq })
    await until(() => expect(phone.titles).toEqual(['Cambiada']))
  })

  it('escribiendo una nota no se sube cada letra; al salir de la app, sí', async () => {
    const phone = await device()
    await quiet()
    const before = server.puts.length
    phone.act(note('n', 'Hola'))
    await until(() => expect(server.puts.length).toBeGreaterThan(before))
    await quiet()
    const sent = server.puts.length
    phone.act({ type: 'note/edit', id: 'n', blocks: [{ id: 'n-1', kind: 'title', text: ['Hola, Ibán'] }], now: 2 })
    await quiet()
    expect(server.puts).toHaveLength(sent)
    show('hidden')
    await until(() => expect(server.puts).toHaveLength(sent + 1))
  })

  it('muchas tareas y notas largas se reparten en varios envíos', async () => {
    // Lo guardado antes de vincular: se sube todo de golpe.
    const random = () => Array.from(crypto.getRandomValues(new Uint8Array(45_000)), (byte) => String.fromCharCode(33 + (byte % 90))).join('')
    const actions = [...Array.from({ length: 230 }, (_, i) => add(`t${i}`, `Tarea ${i}`)), ...Array.from({ length: 16 }, (_, i) => note(`n${i}`, random()))]
    await device({ from: { state: actions.reduce(reducer, emptyState()), savedAt: 1, disk: new Map() } })
    await until(() => expect(server.records.size).toBeGreaterThanOrEqual(246))
    expect(Math.max(...server.puts.map((put) => put.recs.length))).toBeLessThanOrEqual(200)
    expect(Math.max(...server.puts.map((put) => JSON.stringify(put).length))).toBeLessThan(700_000)
    expect(server.puts.length).toBeGreaterThan(2)
  })

  it('si ya no eres miembro o la sala no existe, se cierra y no vuelve a llamar', async () => {
    const phone = await device()
    const pc = await device({ member: 'ordenador' })
    await quiet()
    const [first, second] = [...server.sockets]
    first!.close(4003)
    second!.close(4004)
    fire('online')
    await quiet()
    expect(phone.seen.gone).toEqual(['removed'])
    expect(pc.seen.gone).toEqual(['missing'])
    expect(server.sockets.size).toBe(0)
  })

  it('se reconecta sola al volver la red y sube lo que quedó', async () => {
    const phone = await device()
    await quiet()
    server.isDeaf = true
    ;[...server.sockets][0]!.close(1006)
    phone.act(add('a', 'Pan'))
    await quiet()
    server.isDeaf = false
    fire('online')
    await until(() => expect(phone.seen.statuses.at(-1)).toBe('online'))
    await quiet()
    expect(await readAll()).toContain('t:a')
  })

  it('un servidor que perdió lo guardado lo recupera de los dispositivos', async () => {
    const phone = await device()
    phone.act(add('a', 'Pan'))
    await quiet()
    server.records.clear()
    server.seq = 0
    ;[...server.sockets][0]!.close(1006)
    fire('online')
    await until(() => expect(server.records.size).toBeGreaterThan(0))
    await quiet()
    expect(await readAll()).toContain('t:a')
  })

  it('un socket que parece abierto pero no contesta se cierra al volver a la app', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const phone = await device()
      await vi.waitFor(() => expect(phone.seen.statuses.at(-1)).toBe('online'))
      server.isDeaf = true
      show('hidden')
      show('visible')
      await vi.advanceTimersByTimeAsync(5000)
      expect(phone.seen.statuses).toContain('offline')
      server.isDeaf = false
      await vi.advanceTimersByTimeAsync(1000)
      await vi.waitFor(() => expect(phone.seen.statuses.at(-1)).toBe('online'))
    } finally {
      vi.useRealTimers()
    }
  })

  it('olvidar una sala borra todo lo suyo', async () => {
    db.disk = new Map<string, unknown>([
      [`tasks:sync:${ROOM}`, {}],
      [`tasks:sync:${ROOM}:at`, 1],
      ['tasks:sync:otra', {}],
    ])
    await forgetRoom(ROOM)
    expect([...db.disk.keys()]).toEqual(['tasks:sync:otra'])
  })
})
