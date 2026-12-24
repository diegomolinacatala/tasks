import { getMany, setMany } from 'idb-keyval'
import { emptyState } from '../state/reducer'
import type { AppState } from '../types'
import { normalizeState } from './backup'
import { deviceLanguages, resolveLanguage, setLanguage } from './i18n'
import { applyInbox } from './inbox'
import { loadEnglish } from './parse'
import { isNative } from './platform'
import { track, trackAction } from './stats/bus'
import { inboxEvents } from './stats/events'

const KEY = 'tasks:state:v1'
/** Cuándo se guardó cada copia: en el iPhone manda la más reciente, no el fichero por ser fichero. */
const SAVED_AT_KEY = 'tasks:state:savedAt'
/** Se avisa al segundo fallo seguido: uno suelto (la pestaña muriendo) no dice nada. */
const FAILURES_BEFORE_WARNING = 2
/** Lo escucha la app para avisar de que no se está guardando. */
export const SAVE_FAILED_EVENT = 'tasks:save-failed'

/** Un estado tal como está escrito, y cuándo se escribió. */
export interface Saved {
  state: AppState
  savedAt: number
}

export type SavedEntry = readonly [key: string, value: unknown]

/**
 * Lo que se guarda junto al estado y en la misma escritura: la copia de cada sala sincronizada (`sync/engine.ts`). Por
 * separado, un cierre entre una y otra dejaba la copia por delante, y lo que le faltaba al estado se tomaba por borrado
 * aquí: se borraba en todos los dispositivos.
 */
export interface Companion {
  /** Qué más escribir con este estado, que se guarda a la hora `savedAt`. */
  capture: (state: AppState, savedAt: number) => readonly SavedEntry[]
  /** No se ha podido escribir: lo capturado sigue pendiente. */
  failed: () => void
}

const stamped = (raw: unknown, savedAt: number): Saved | null => {
  const state = normalizeState(raw, { isStored: true })
  return state ? { state, savedAt } : null
}

async function readDatabase(): Promise<Saved | null> {
  try {
    const [raw, savedAt] = await getMany<unknown>([KEY, SAVED_AT_KEY])
    return stamped(raw, Number(savedAt) || 0)
  } catch {
    return null
  }
}

function readLocalStorage(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? stamped(JSON.parse(raw), Number(localStorage.getItem(SAVED_AT_KEY)) || 0) : null
  } catch {
    return null
  }
}

/** La copia más reciente: a localStorage solo se escribe cuando IndexedDB falla, y entonces va por delante. */
async function loadFromBrowser(): Promise<Saved | null> {
  const [kept, spare] = [await readDatabase(), readLocalStorage()]
  return spare && (!kept || spare.savedAt > kept.savedAt) ? spare : kept
}

/**
 * iPhone: lo apuntado con Siri o Atajos con la app cerrada entra al cargar, antes de pintar nada.
 * Así, tocar el aviso de una de esas tareas ya la encuentra.
 */
async function withInbox(state: AppState): Promise<AppState> {
  try {
    const { markApplied, readInbox } = await import('./platform/inbox')
    const entries = await readInbox()
    if (!entries.length) return state
    // Una entrada de solo texto se interpreta aquí, antes de que la app fije su idioma: se fija ya.
    const language = resolveLanguage(state.settings.language, deviceLanguages())
    setLanguage(language)
    if (language === 'en') await loadEnglish()
    const applied = applyInbox(state, entries)
    markApplied(applied.entries)
    // Con la app cerrada, esto no pasa por el reducer: se cuenta aquí.
    applied.actions.forEach(trackAction)
    inboxEvents(applied.entries).forEach((name) => track(name))
    return applied.state
  } catch {
    // Sin bandeja se carga igual: `NativeInbox` vuelve a mirarla al volver a primer plano.
    return state
  }
}

export interface Loaded {
  state: AppState
  /** No había nada guardado: es la primera vez que se abre (y toca la bienvenida). */
  fresh: boolean
  /** Lo que había escrito, sin lo de la bandeja de Siri: eso es un cambio de ahora. */
  saved: Saved
}

const NOTHING_SAVED = (): Saved => ({ state: emptyState(), savedAt: 0 })

/**
 * En la web, IndexedDB y localStorage como red de seguridad. En el iPhone, el fichero y la copia del
 * WebView: se queda la más reciente (si el fichero dejó de escribirse, la del WebView va por delante).
 */
export async function loadState(): Promise<Loaded> {
  if (!isNative) {
    const stored = await loadFromBrowser()
    const saved = stored ?? NOTHING_SAVED()
    return { state: saved.state, fresh: stored === null, saved }
  }
  const { readStateFile } = await import('./platform/storage')
  const raw = await readStateFile()
  const file = typeof raw === 'object' && raw !== null && 'savedAt' in raw ? stamped(raw, Number(raw.savedAt) || 0) : stamped(raw, 0)
  const browser = await loadFromBrowser()
  const stored = file && browser ? (browser.savedAt > file.savedAt ? browser : file) : (file ?? browser)
  const saved = stored ?? NOTHING_SAVED()
  return { state: await withInbox(saved.state), fresh: stored === null, saved }
}

let failures = 0

/** Dos escrituras seguidas que fallan: la app avisa (lo hecho desde entonces se perdería al cerrar). */
function noteFailure(): void {
  failures += 1
  if (failures === FAILURES_BEFORE_WARNING && typeof window !== 'undefined') window.dispatchEvent(new Event(SAVE_FAILED_EVENT))
}

/** En una sola transacción: o queda todo escrito o no queda nada. */
async function writeEntries(entries: readonly SavedEntry[]): Promise<boolean> {
  try {
    await setMany(entries.map(([key, value]) => [key, value]))
    return true
  } catch {
    return false
  }
}

interface Written {
  state: boolean
  extras: boolean
}

async function saveToBrowser({ state, savedAt }: Saved, extras: readonly SavedEntry[]): Promise<Written> {
  const own: SavedEntry[] = [
    [KEY, state],
    [SAVED_AT_KEY, savedAt],
  ]
  if (await writeEntries([...own, ...extras])) return { state: true, extras: true }
  // Lo de las salas no puede impedir que se guarde lo tuyo: sin ello, la próxima vez se vuelven a leer.
  if (extras.length && (await writeEntries(own))) return { state: true, extras: false }
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
    localStorage.setItem(SAVED_AT_KEY, String(savedAt))
    return { state: true, extras: false }
  } catch {
    return { state: false, extras: false }
  }
}

async function saveToFile(state: AppState, savedAt: number): Promise<boolean> {
  try {
    const { writeStateFile } = await import('./platform/storage')
    await writeStateFile(JSON.stringify({ ...state, savedAt }))
    return true
  } catch {
    // Queda la copia del WebView, que al arrancar gana por ser más reciente.
    return false
  }
}

/** En el iPhone, a la vez en el fichero y en el WebView: al pasar a segundo plano queda poco tiempo. */
async function saveState(saved: Saved, extras: readonly SavedEntry[]): Promise<Written> {
  const [inFile, inBrowser] = await Promise.all([isNative ? saveToFile(saved.state, saved.savedAt) : false, saveToBrowser(saved, extras)])
  if (inFile) {
    // Lo aplicado de la bandeja ya está a salvo en el fichero: puede salir de ella. Si el borrado
    // falla, se reintenta en la siguiente escritura.
    await import('./platform/inbox').then(({ settleInbox }) => settleInbox(saved.state)).catch(() => undefined)
  }
  const isSafe = inFile || (!isNative && inBrowser.state)
  if (isSafe) failures = 0
  else noteFailure()
  return { state: inFile || inBrowser.state, extras: inBrowser.extras }
}

const SAVE_DELAY_MS = 250
/** Lo que solo cambia en las salas (una subida confirmada) puede esperar un poco más. */
const TOUCH_DELAY_MS = 600

export interface Persister {
  load: () => Promise<Loaded>
  save: (state: AppState) => void
  /** Ha cambiado algo de lo que se guarda con el estado, aunque él siga igual. */
  touch: () => void
  /** Escribe ya lo que haya pendiente. */
  flush: () => void
  /** Se guarda con el estado desde ahora. Devuelve cómo dejar de hacerlo. */
  attach: (companion: Companion) => () => void
  /** El último estado escrito, sin escrituras a medias. */
  saved: () => Promise<Saved>
}

/**
 * Agrupa escrituras seguidas y permite forzarlas antes de que el sistema mate la pestaña. Las
 * escrituras van en serie: si una lenta terminara después de otra más reciente, en disco quedaría
 * el estado viejo (y en el iPhone el fichero manda al arrancar).
 */
export function createPersister(): Persister {
  const companions = new Set<Companion>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: AppState | null = null
  let isTouched = false
  /** Lo último que se mandó escribir. */
  let last: Saved | null = null
  let written: Saved = NOTHING_SAVED()
  let writing: Promise<void> = Promise.resolve()

  const write = () => {
    if (timer) clearTimeout(timer)
    timer = undefined
    const state = pending
    if (!state && !(isTouched && last)) return
    pending = null
    isTouched = false
    // Nunca la misma hora dos veces: por ella se sabe qué copia de cada sala va con qué estado.
    const saved: Saved = state ? { state, savedAt: Math.max(Date.now(), (last ?? written).savedAt + 1) } : last!
    last = saved
    const captured = [...companions]
    const extras = captured.flatMap((companion) => companion.capture(saved.state, saved.savedAt))
    writing = writing.then(async () => {
      const done = state ? await saveState(saved, extras) : { state: false, extras: await writeEntries(extras) }
      if (done.state) written = saved
      // No se ha podido: se intenta otra vez con el siguiente cambio o al salir de la app.
      else if (state) pending ??= state
      if (!done.extras) captured.forEach((companion) => companion.failed())
    })
  }

  const schedule = (delay: number) => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(write, delay)
  }

  return {
    async load() {
      const loaded = await loadState()
      written = loaded.saved
      return loaded
    },
    save(state) {
      pending = state
      schedule(SAVE_DELAY_MS)
    },
    touch() {
      isTouched = true
      if (!timer) schedule(TOUCH_DELAY_MS)
    },
    flush: write,
    attach(companion) {
      companions.add(companion)
      return () => void companions.delete(companion)
    },
    async saved() {
      await writing
      return written
    },
  }
}
