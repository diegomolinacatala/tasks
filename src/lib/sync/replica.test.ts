import { describe, expect, it } from 'vitest'
import { emptyState, receivedRev, reducer } from '../../state/reducer'
import type { AppState, NoteLine } from '../../types'
import type { Action } from '../../state/actions'
import { normalizeState } from '../backup'
import { noteTitle } from '../notes/text'
import { blockText } from '../notes/model'
import { PERSONAL, personalRecords } from './records'
import type { Fields } from './records'
import { Replica } from './replica'
import type { Delivery, ReplicaSnapshot } from './replica'
import type { Stamped } from './stamp'

/** Un dispositivo: su estado y su réplica, con un reloj que se puede mover. */
function device(initialT: number | null = null, start: AppState = emptyState(), snapshot: ReplicaSnapshot | null = null) {
  let now = 1000
  let state = start
  let replica = new Replica(snapshot, initialT, () => now)
  const look = () => {
    const { fix } = replica.local(personalRecords(state), receivedRev(state))
    if (fix) apply(fix)
  }
  const apply = (delivery: Delivery | null) => {
    if (!delivery) return
    state = reducer(state, { type: 'sync/apply', scope: PERSONAL, ...delivery })
    look()
  }
  if (!snapshot) look()
  return {
    get state() {
      return state
    },
    get replica() {
      return replica
    },
    look,
    at(time: number) {
      now = time
    },
    act(action: Action) {
      state = reducer(state, action)
      look()
    },
    /** Como `act`, sin que la réplica llegue a mirar el estado (React aún no ha pintado). */
    unseen(action: Action) {
      state = reducer(state, action)
    },
    /** Lo pendiente de `other` llega aquí (como si el servidor lo repartiera) y se confirma allí. */
    pull(other: { replica: Replica }) {
      const sent = other.replica.pending()
      const delivery = replica.receive(wire(sent.map((item) => item.stamped)))
      other.replica.ack(sent.map((item) => ({ key: item.stamped.key, version: item.version })))
      apply(delivery)
    },
    receive: (stamped: Stamped[]) => replica.receive(wire(stamped)),
    apply,
    /** Se cierra la app con lo guardado hasta ahora y se vuelve a abrir. */
    restart(saved: { state: AppState; snapshot: ReplicaSnapshot }, savedAt = 5000, at: number | null = 5000) {
      state = saved.state
      replica = new Replica(wire(saved.snapshot), 1, () => now)
      const delivery = replica.resume(personalRecords(state), savedAt, at)
      apply(delivery)
      look()
      return delivery
    },
    save: () => ({ state, snapshot: wire(replica.snapshot()) }),
  }
}

type Device = ReturnType<typeof device>

/** Tal como viaja o se guarda: sin compartir objetos. */
const wire = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const add = (id: string, title: string): Action => ({ type: 'task/add', id, title, date: null, sectionId: null })
const titles = (side: Device) => side.state.tasks.map((task) => task.title)
const keys = (side: Device) => side.replica.pending().map((item) => item.stamped.key)

/** Los dos se cuentan lo que saben hasta que no queda nada por contar. */
function sync(a: Device, b: Device) {
  for (let round = 0; round < 10; round += 1) {
    if (!a.replica.hasPending && !b.replica.hasPending) return
    a.pull(b)
    b.pull(a)
  }
  throw new Error('no se ponen de acuerdo')
}

/** Dos dispositivos vinculados con una tarea en los dos. */
function pair() {
  const phone = device()
  const pc = device(1)
  phone.act(add('a', 'Pan'))
  sync(phone, pc)
  return { phone, pc }
}

describe('Replica', () => {
  it('lo de un dispositivo llega al otro', () => {
    const { pc } = pair()
    expect(titles(pc)).toEqual(['Pan'])
  })

  it('aplicar lo que llega no se vuelve a subir', () => {
    const phone = device()
    const pc = device(1)
    phone.act(add('a', 'Pan'))
    pc.pull(phone)
    expect(keys(pc).filter((key) => key.startsWith('t:'))).toEqual([])
  })

  it('cambios distintos de la misma tarea se conservan los dos', () => {
    const { phone, pc } = pair()
    phone.at(2000)
    phone.act({ type: 'task/toggle', id: 'a' })
    pc.at(2500)
    pc.act({ type: 'task/rename', id: 'a', title: 'Pan integral' })
    sync(phone, pc)
    for (const side of [phone, pc]) expect(side.state.tasks[0]).toMatchObject({ title: 'Pan integral', done: true })
  })

  it('borrar en uno y editar en otro sin conexión: gana la edición', () => {
    const { phone, pc } = pair()
    phone.at(3000)
    phone.act({ type: 'task/remove', id: 'a' })
    pc.at(2000)
    pc.act({ type: 'task/rename', id: 'a', title: 'Pan integral' })
    sync(phone, pc)
    expect(titles(phone)).toEqual(['Pan integral'])
    expect(titles(pc)).toEqual(['Pan integral'])
  })

  it('también si quien borró había tachado la tarea después de esa edición', () => {
    const { phone, pc } = pair()
    pc.at(2000)
    pc.act({ type: 'task/rename', id: 'a', title: 'Pan integral' })
    phone.at(2500)
    phone.act({ type: 'task/toggle', id: 'a' })
    phone.act({ type: 'task/remove', id: 'a' })
    sync(phone, pc)
    expect(titles(phone)).toEqual(['Pan integral'])
    expect(titles(pc)).toEqual(['Pan integral'])
  })

  it('el que entra con initialT 1 no pisa los ajustes del grupo', () => {
    const phone = device()
    phone.act({ type: 'settings/theme', theme: 'dark' })
    const pc = device(1)
    sync(phone, pc)
    expect(pc.state.settings.theme).toBe('dark')
    expect(phone.state.settings.theme).toBe('dark')
  })

  it('lo confirmado sale de lo pendiente, salvo si cambió mientras', () => {
    const phone = device()
    phone.act(add('a', 'Pan'))
    const sent = phone.replica.pending().map((item) => ({ key: item.stamped.key, version: item.version }))
    phone.act({ type: 'task/toggle', id: 'a' })
    phone.replica.ack(sent)
    expect(keys(phone)).toEqual(['t:a'])
  })

  it('una copia vieja que llega se corrige en el servidor aunque aquí no cambie nada', () => {
    const { phone, pc } = pair()
    const stale = wire(phone.replica.snapshot().stamped['t:a']!)
    phone.act({ type: 'task/rename', id: 'a', title: 'Pan integral' })
    phone.replica.ack(phone.replica.pending().map((item) => ({ key: item.stamped.key, version: item.version })))
    expect(phone.receive([stale])).toBeNull()
    expect(keys(phone)).toEqual(['t:a'])
    sync(phone, pc)
    expect(titles(pc)).toEqual(['Pan integral'])
  })

  it('tras un reset olvida lápidas que el servidor ya no tiene y resube lo vivo', () => {
    const phone = device()
    phone.act(add('a', 'Pan'))
    phone.act(add('b', 'Leche'))
    phone.act({ type: 'task/remove', id: 'a' })
    phone.replica.ack(phone.replica.pending().map((item) => ({ key: item.stamped.key, version: item.version })))
    phone.replica.reset(new Set())
    expect(keys(phone)).toContain('t:b')
    expect(keys(phone)).not.toContain('t:a')
  })
})

describe('lo recibido y el estado van a destiempo', () => {
  const renamed = (side: Device, title: string) => {
    side.act({ type: 'task/rename', id: 'a', title })
    return wire(side.replica.snapshot().stamped['t:a']!)
  }

  it('enseñar lo penúltimo no deshace lo último', () => {
    const { phone, pc } = pair()
    pc.at(2000)
    const first = renamed(pc, 'Uno')
    const second = renamed(pc, 'Dos')
    phone.at(3000)
    const one = phone.receive([first])
    const two = phone.receive([second])
    phone.apply(one)
    expect(titles(phone)).toEqual(['Uno'])
    phone.apply(two)
    expect(titles(phone)).toEqual(['Dos'])
    expect(keys(phone)).toEqual([])
    sync(phone, pc)
    expect(titles(pc)).toEqual(['Dos'])
  })

  it('una tarea borrada y vuelta a crear en el otro no se borra por verla un momento sin ella', () => {
    const { phone, pc } = pair()
    pc.at(2000)
    const task = pc.state.tasks[0]!
    pc.act({ type: 'task/remove', id: 'a' })
    const gone = wire(pc.replica.snapshot().stamped['t:a']!)
    pc.act({ type: 'task/restore', task })
    const back = wire(pc.replica.snapshot().stamped['t:a']!)
    phone.at(3000)
    const one = phone.receive([gone])
    const two = phone.receive([back])
    phone.apply(one)
    phone.apply(two)
    expect(keys(phone)).toEqual([])
    sync(phone, pc)
    expect(titles(phone)).toEqual(['Pan'])
    expect(titles(pc)).toEqual(['Pan'])
  })

  it('un cambio hecho aquí a la vez que llega otro campo se conserva', () => {
    const { phone, pc } = pair()
    pc.at(2000)
    const remote = renamed(pc, 'Pan integral')
    phone.at(3000)
    const delivery = phone.receive([remote])
    // Tachada aquí antes de que el estado reciba el título nuevo.
    phone.act({ type: 'task/toggle', id: 'a' })
    phone.apply(delivery)
    sync(phone, pc)
    for (const side of [phone, pc]) expect(side.state.tasks[0]).toMatchObject({ title: 'Pan integral', done: true })
  })

  it('el mismo campo en los dos: los dos acaban enseñando lo mismo', () => {
    const { phone, pc } = pair()
    pc.at(2000)
    const remote = renamed(pc, 'Del ordenador')
    phone.at(3000)
    const delivery = phone.receive([remote])
    phone.act({ type: 'task/rename', id: 'a', title: 'Del móvil' })
    phone.apply(delivery)
    sync(phone, pc)
    expect(titles(phone)).toEqual(['Del móvil'])
    expect(titles(pc)).toEqual(['Del móvil'])
  })

  it('quitar aquí algo que justo llega cambiado: los dos acaban igual', () => {
    const { phone, pc } = pair()
    pc.at(2000)
    const remote = renamed(pc, 'Pan integral')
    phone.at(3000)
    const delivery = phone.receive([remote])
    phone.act({ type: 'task/remove', id: 'a' })
    phone.apply(delivery)
    sync(phone, pc)
    expect(titles(phone)).toEqual(titles(pc))
  })

  it('volver a dejarlo como estaba también se sube', () => {
    const { phone, pc } = pair()
    pc.at(2000)
    pc.act({ type: 'task/toggle', id: 'a' })
    sync(phone, pc)
    phone.at(3000)
    phone.act({ type: 'task/toggle', id: 'a' })
    phone.act({ type: 'task/toggle', id: 'a' })
    phone.act({ type: 'task/toggle', id: 'a' })
    sync(phone, pc)
    expect(pc.state.tasks[0]!.done).toBe(false)
  })
})

describe('lo que sanea esta versión', () => {
  const foreign = (fields: Fields, t: number): Stamped => ({ key: 't:x', f: Object.fromEntries(Object.entries(fields).map(([field, value]) => [field, [value, t] as [unknown, number]])) })

  it('leer algo corrigiéndolo no es cambiarlo: no se devuelve corregido', () => {
    const phone = device()
    phone.replica.ack(phone.replica.pending().map((item) => ({ key: item.stamped.key, version: item.version })))
    phone.apply(phone.receive([foreign({ title: 'Pan', importance: 99, date: null, order: 0, createdAt: 1 }, 500)]))
    expect(titles(phone)).toEqual(['Pan'])
    expect(keys(phone)).toEqual([])
  })

  it('y después se puede cambiar y volver a dejar como estaba', () => {
    const phone = device()
    phone.apply(phone.receive([foreign({ title: 'Pan', importance: 99, date: null, order: 0, createdAt: 1 }, 500)]))
    phone.at(2000)
    phone.act({ type: 'task/toggle', id: 'x' })
    phone.act({ type: 'task/toggle', id: 'x' })
    const stamped = phone.replica.snapshot().stamped['t:x']!
    expect(stamped.f.done![0]).toBe(false)
    expect(stamped.f.importance).toEqual([99, 500])
  })
})

describe('retomar lo guardado', () => {
  it('sin nada a medias no hay nada que aplicar ni que subir', () => {
    const { phone } = pair()
    expect(phone.restart(phone.save())).toBeNull()
    expect(phone.replica.hasPending).toBe(false)
  })

  it('lo que quedó por subir sigue pendiente', () => {
    const { phone } = pair()
    phone.act(add('b', 'Leche'))
    phone.restart(phone.save())
    expect(keys(phone)).toEqual(['t:b'])
  })

  it('lo recibido que el estado no llegó a enseñar se le vuelve a dar: no se toma por borrado', () => {
    const { phone, pc } = pair()
    pc.at(2000)
    pc.act(add('b', 'Leche'))
    pc.act({ type: 'task/rename', id: 'a', title: 'Pan integral' })
    phone.receive(pc.replica.pending().map((item) => item.stamped))
    phone.restart(phone.save())
    expect(titles(phone).sort()).toEqual(['Leche', 'Pan integral'])
    expect(phone.replica.hasPending).toBe(false)
  })

  it('un estado más nuevo que la sala: lo distinto se hizo aquí, a la hora en que se guardó', () => {
    const { phone, pc } = pair()
    const { snapshot } = phone.save()
    phone.unseen({ type: 'task/rename', id: 'a', title: 'Pan de molde' })
    phone.unseen(add('b', 'Leche'))
    phone.at(9000)
    phone.restart({ state: phone.state, snapshot }, 6000, 5000)
    expect(titles(phone)).toEqual(['Pan de molde', 'Leche'])
    expect(phone.replica.snapshot().stamped['t:a']!.f.title).toEqual(['Pan de molde', 6000])
    sync(phone, pc)
    expect(titles(pc)).toEqual(['Pan de molde', 'Leche'])
  })

  it('un estado más viejo que la sala recibe lo que le falta y no borra nada', () => {
    const { phone, pc } = pair()
    const { state } = phone.save()
    pc.at(2000)
    pc.act(add('b', 'Leche'))
    phone.pull(pc)
    phone.restart({ state, snapshot: phone.replica.snapshot() }, 5000, 6000)
    expect(titles(phone)).toEqual(['Pan', 'Leche'])
    expect(phone.replica.hasPending).toBe(false)
  })

  it('lo guardado por la 1.9 no borra lo que falta y sube lo que cambió', () => {
    const { phone } = pair()
    const { state, snapshot } = phone.save()
    phone.act(add('b', 'Leche'))
    const { kinds: _kinds, behind: _behind, ...old } = phone.replica.snapshot()
    phone.at(9000)
    phone.restart({ state: reducer(state, { type: 'task/toggle', id: 'a' }), snapshot: { ...old, outbox: [] } }, 6000, null)
    expect(titles(phone).sort()).toEqual(['Leche', 'Pan'])
    expect(phone.state.tasks.find((task) => task.id === 'a')!.done).toBe(true)
    expect(keys(phone)).toEqual(['t:a'])
    expect(snapshot.kinds).toBeDefined()
  })

  it('lo que se selló con la fecha muy adelantada vuelve a la de verdad cuando se corrige', () => {
    const { phone, pc } = pair()
    const DAY = 24 * 60 * 60 * 1000
    phone.at(40 * DAY)
    phone.act({ type: 'task/rename', id: 'a', title: 'Pan del futuro' })
    phone.act(add('b', 'Leche'))
    phone.replica.ack(phone.replica.pending().map((item) => ({ key: item.stamped.key, version: item.version })))
    const saved = phone.save()
    phone.at(3000)
    phone.restart(saved)
    expect(keys(phone).sort()).toEqual(['t:a', 't:b'])
    expect(phone.replica.snapshot().stamped['t:a']!.f.title).toEqual(['Pan del futuro', 3000])
    pc.at(4000)
    sync(phone, pc)
    pc.act({ type: 'task/rename', id: 'a', title: 'Pan de hoy' })
    sync(phone, pc)
    expect(titles(phone).sort()).toEqual(['Leche', 'Pan de hoy'])
  })

  it('quien no conocía un tipo de registro vuelve a leer la sala entera', () => {
    const { phone } = pair()
    phone.replica.seq = 40
    const snapshot = phone.replica.snapshot()
    expect(new Replica(snapshot).seq).toBe(40)
    expect(new Replica({ ...snapshot, kinds: 'bghiprst' }).seq).toBe(0)
    const { kinds: _kinds, ...old } = snapshot
    expect(new Replica(old).seq).toBe(0)
  })
})

describe('notas', () => {
  const line = (id: string, text: string): NoteLine => ({ id, kind: 'body', text: text ? [text] : [] })
  const write = (blocks: NoteLine[], writer?: string): Action => ({ type: 'note/edit', id: 'n', blocks, writer, now: 1 })
  const lines = (side: Device) => side.state.notes[0]!.blocks.map(blockText)

  function noted() {
    const phone = device()
    const pc = device(1)
    phone.act({ type: 'note/add', id: 'n', blocks: [line('1', 'Compra'), line('2', 'Pan'), line('3', 'Leche')], now: 1 })
    sync(phone, pc)
    return { phone, pc }
  }

  it('viajan enteras y en su orden', () => {
    const { phone, pc } = noted()
    expect(lines(pc)).toEqual(['Compra', 'Pan', 'Leche'])
    expect(noteTitle(pc.state.notes[0]!)).toBe('Compra')
    expect(personalRecords(pc.state).get('n:n')).toEqual(personalRecords(phone.state).get('n:n'))
  })

  it('cada uno escribe en una línea: quedan las dos', () => {
    const { phone, pc } = noted()
    phone.at(2000)
    phone.act(write([line('1', 'Compra'), line('2', 'Pan integral'), line('3', 'Leche')]))
    pc.at(2100)
    pc.act(write([line('1', 'Compra'), line('2', 'Pan'), line('3', 'Leche'), line('4', 'Huevos')]))
    sync(phone, pc)
    for (const side of [phone, pc]) expect(lines(side)).toEqual(['Compra', 'Pan integral', 'Leche', 'Huevos'])
  })

  it('una línea borrada en uno no vuelve por escribir otra en el otro', () => {
    const { phone, pc } = noted()
    phone.at(2000)
    phone.act(write([line('1', 'Compra'), line('3', 'Leche')]))
    pc.at(2100)
    pc.act(write([line('1', 'La compra'), line('2', 'Pan'), line('3', 'Leche')]))
    sync(phone, pc)
    for (const side of [phone, pc]) expect(lines(side)).toEqual(['La compra', 'Leche'])
  })

  it('líneas añadidas a la vez en el mismo sitio quedan igual en los dos', () => {
    const { phone, pc } = noted()
    phone.at(2000)
    phone.act(write([line('1', 'Compra'), line('p', 'Del móvil'), line('2', 'Pan'), line('3', 'Leche')]))
    pc.at(2100)
    pc.act(write([line('1', 'Compra'), line('c', 'Del ordenador'), line('2', 'Pan'), line('3', 'Leche')]))
    sync(phone, pc)
    expect(lines(phone)).toEqual(lines(pc))
    expect(lines(phone)).toHaveLength(5)
    // Al volver a abrir la app, compartir sitio no cuenta como haberlas tocado: no se reenvía nada.
    const saved = pc.save()
    pc.restart({ ...saved, state: normalizeState(saved.state, { isStored: true })! }, 9000, 5000)
    expect(pc.replica.pending()).toEqual([])
  })

  it('un párrafo escrito a la vez en cada uno no sale con las líneas intercaladas', () => {
    const { phone, pc } = noted()
    const three = [line('1', 'Compra'), line('2', 'Pan'), line('3', 'Leche')]
    phone.at(2000)
    pc.at(2100)
    for (const count of [1, 2, 3]) {
      phone.act(write([...three, ...['a', 'b', 'c'].slice(0, count).map((id) => line(`p-${id}`, `móvil ${id}`))], 'M4x'))
      pc.act(write([...three, ...['a', 'b', 'c'].slice(0, count).map((id) => line(`c-${id}`, `ordenador ${id}`))], 'c0R'))
    }
    sync(phone, pc)
    expect(lines(phone)).toEqual(lines(pc))
    expect(lines(phone)).toEqual(['Compra', 'Pan', 'Leche', 'móvil a', 'móvil b', 'móvil c', 'ordenador a', 'ordenador b', 'ordenador c'])
  })

  it('cambiar el orden en uno y el texto en el otro: las dos cosas', () => {
    const { phone, pc } = noted()
    phone.at(2000)
    phone.act(write([line('1', 'Compra'), line('3', 'Leche'), line('2', 'Pan')]))
    pc.at(2100)
    pc.act(write([line('1', 'Lista'), line('2', 'Pan'), line('3', 'Leche')]))
    sync(phone, pc)
    for (const side of [phone, pc]) expect(lines(side)).toEqual(['Lista', 'Leche', 'Pan'])
  })

  it('fijarla en uno y mandarla a Eliminadas en otro', () => {
    const { phone, pc } = noted()
    phone.at(2000)
    phone.act({ type: 'note/pin', id: 'n', pinned: true })
    pc.at(2100)
    pc.act({ type: 'note/delete', id: 'n', now: 2100 })
    sync(phone, pc)
    for (const side of [phone, pc]) expect(side.state.notes[0]).toMatchObject({ pinned: true, deletedAt: 2100 })
  })
})
