import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyState, reducer } from '../state/reducer'
import type { AppState } from '../types'
import { SAVE_FAILED_EVENT, createPersister } from './persistence'
import type { Companion, SavedEntry } from './persistence'

const KEY = 'tasks:state:v1'
const AT = 'tasks:state:savedAt'

/** Un IndexedDB de mentira: cada `setMany` es una transacción, que se puede hacer fallar. */
const db = vi.hoisted(() => ({
  data: new Map<string, unknown>(),
  transactions: [] as string[][],
  refuse: (() => false) as (keys: string[]) => boolean,
}))

vi.mock('idb-keyval', () => ({
  getMany: async (keys: string[]) => keys.map((key) => db.data.get(key)),
  setMany: async (entries: [string, unknown][]) => {
    const keys = entries.map(([key]) => key)
    if (db.refuse(keys)) throw new Error('sin sitio')
    db.transactions.push(keys)
    for (const [key, value] of entries) db.data.set(key, structuredClone(value))
  },
}))

const local = new Map<string, string>()
const events: string[] = []

beforeEach(() => {
  vi.useFakeTimers({ now: 1000 })
  db.data.clear()
  db.transactions = []
  db.refuse = () => false
  local.clear()
  events.length = 0
  vi.stubGlobal('localStorage', { getItem: (key: string) => local.get(key) ?? null, setItem: (key: string, value: string) => void local.set(key, value) })
  vi.stubGlobal('window', { dispatchEvent: (event: Event) => events.push(event.type) })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const withTask = (title: string, state: AppState = emptyState()): AppState => reducer(state, { type: 'task/add', id: title, title, date: null, sectionId: null })
const titles = (state: unknown) => (state as AppState).tasks.map((task) => task.title)

/** Lo de una sala: dice qué se le pide y qué se le devuelve. */
function room(entries: (savedAt: number) => SavedEntry[] = (savedAt) => [['sala:at', savedAt]]) {
  const calls: { titles: string[]; savedAt: number }[] = []
  const companion: Companion = {
    capture: (state, savedAt) => {
      calls.push({ titles: titles(state), savedAt })
      return entries(savedAt)
    },
    failed: vi.fn(),
  }
  return { companion, calls }
}

describe('createPersister', () => {
  it('el estado y lo de las salas van en la misma transacción, con la misma hora', async () => {
    const persister = createPersister()
    const { companion, calls } = room()
    persister.attach(companion)
    persister.save(withTask('Pan'))
    persister.save(withTask('Leche'))
    await vi.advanceTimersByTimeAsync(250)
    expect(db.transactions).toEqual([[KEY, AT, 'sala:at']])
    expect(titles(db.data.get(KEY))).toEqual(['Leche'])
    expect(db.data.get('sala:at')).toBe(db.data.get(AT))
    expect(calls).toHaveLength(1)
    expect(await persister.saved()).toEqual({ state: withTaskShape('Leche'), savedAt: db.data.get(AT) })
  })

  it('la hora nunca se repite ni va hacia atrás', async () => {
    db.data.set(KEY, withTask('Pan'))
    db.data.set(AT, 9000)
    const persister = createPersister()
    const loaded = await persister.load()
    expect(loaded.saved.savedAt).toBe(9000)
    persister.save(withTask('Leche', loaded.state))
    persister.flush()
    persister.save(withTask('Huevos', loaded.state))
    persister.flush()
    await persister.saved()
    expect(db.data.get(AT)).toBe(9002)
  })

  it('si solo ha cambiado lo de una sala, el estado no se vuelve a escribir', async () => {
    const persister = createPersister()
    persister.attach(room().companion)
    persister.save(withTask('Pan'))
    persister.flush()
    persister.touch()
    persister.touch()
    await vi.advanceTimersByTimeAsync(600)
    expect(db.transactions).toEqual([[KEY, AT, 'sala:at'], ['sala:at']])
    expect(db.data.get('sala:at')).toBe(db.data.get(AT))
  })

  it('sin nada escrito todavía, lo de la sala espera al estado', async () => {
    const persister = createPersister()
    persister.attach(room().companion)
    persister.touch()
    await vi.advanceTimersByTimeAsync(600)
    expect(db.transactions).toEqual([])
  })

  it('lo de una sala no impide que se guarde lo tuyo', async () => {
    db.refuse = (keys) => keys.includes('sala:at')
    const persister = createPersister()
    const { companion } = room()
    persister.attach(companion)
    persister.save(withTask('Pan'))
    persister.flush()
    expect(titles((await persister.saved()).state)).toEqual(['Pan'])
    expect(companion.failed).toHaveBeenCalledOnce()
    expect(db.transactions).toEqual([[KEY, AT]])
  })

  it('sin IndexedDB va a localStorage, y al volver a abrir manda lo más reciente', async () => {
    db.data.set(KEY, withTask('Vieja'))
    db.data.set(AT, 10)
    db.refuse = () => true
    const persister = createPersister()
    persister.save(withTask('Nueva'))
    persister.flush()
    await persister.saved()
    expect(titles((await createPersister().load()).state)).toEqual(['Nueva'])
    db.data.set(AT, 99_999)
    expect(titles((await createPersister().load()).state)).toEqual(['Vieja'])
  })

  it('si no se puede escribir en ningún sitio, avisa al segundo fallo y lo vuelve a intentar', async () => {
    db.refuse = () => true
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('sin sitio')
      },
    })
    const persister = createPersister()
    persister.save(withTask('Pan'))
    persister.flush()
    expect(titles((await persister.saved()).state)).toEqual([])
    expect(events).toEqual([])
    persister.flush()
    await persister.saved()
    expect(events).toEqual([SAVE_FAILED_EVENT])
    db.refuse = () => false
    persister.flush()
    expect(titles((await persister.saved()).state)).toEqual(['Pan'])
  })

  it('quien se va deja de guardarse', async () => {
    const persister = createPersister()
    const detach = persister.attach(room().companion)
    detach()
    persister.save(withTask('Pan'))
    persister.flush()
    await persister.saved()
    expect(db.transactions).toEqual([[KEY, AT]])
  })

  it('la primera vez no hay nada guardado', async () => {
    const loaded = await createPersister().load()
    expect(loaded.fresh).toBe(true)
    expect(loaded.saved.savedAt).toBe(0)
  })
})

/** Un estado con esa tarea, sin fijarse en cuándo se creó. */
const withTaskShape = (title: string) => expect.objectContaining({ tasks: [expect.objectContaining({ title })] }) as unknown
