import type { AppState, Place, Reminder, Routine, Section, Settings, Task, Theme } from '../types'
import { SCHEMA_VERSION, THEMES, defaultSettings } from '../state/reducer'
import { normalizeRoutine } from './routines'
import { normalizeCalendarSettings } from './calendar'
import { isValidTime } from './date'
import { normalizeDuration } from './duration'
import { normalizeImportance } from './importance'
import { normalizeNotes } from './notes/model'
import { compareText } from './order'
import { cleanUntil } from './period'
import { cleanAliases, normalizePlace } from './places'
import { MAX_REMINDERS, normalizeReminder } from './reminders'
import { normalizeShopping } from './shopping'
import { normalizeBaskets } from './baskets'
import { isLanguageSetting, pick } from './i18n'
import { normalizeWelcome } from './welcome'
import { normalizeStatsSettings } from './stats/settings'

export interface BackupFile {
  app: 'tasks'
  schemaVersion: number
  exportedAt: string
  state: AppState
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const str = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback)
const num = (value: unknown, fallback = 0) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)

function normalizeReminders(raw: unknown): Reminder[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  return raw
    .map(normalizeReminder)
    .filter((reminder): reminder is Reminder => {
      if (!reminder || seen.has(reminder.id)) return false
      seen.add(reminder.id)
      return true
    })
    .slice(0, MAX_REMINDERS)
}

export function normalizeTask(raw: unknown): Task | null {
  if (!isObject(raw)) return null
  const id = str(raw.id)
  const title = str(raw.title)
  if (!id || !title) return null
  const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null
  return {
    id,
    title,
    done: raw.done === true,
    date,
    // Las copias anteriores a los plazos no lo traen: solo su día.
    until: cleanUntil(date, raw.until),
    time: isValidTime(raw.time) ? raw.time : null,
    // Las copias anteriores a la duración no la traen: quedan sin aviso de cierre.
    duration: normalizeDuration(raw.duration),
    reminders: normalizeReminders(raw.reminders),
    // Sin fecha no hay sección: las secciones agrupan dentro del día.
    sectionId: date && typeof raw.sectionId === 'string' ? raw.sectionId : null,
    order: num(raw.order),
    // Las copias anteriores a la importancia no la traen: quedan a tamaño normal.
    importance: normalizeImportance(raw.importance),
    createdAt: num(raw.createdAt, Date.now()),
    completedAt: typeof raw.completedAt === 'number' ? raw.completedAt : null,
  }
}

export function normalizeSection(raw: unknown): Section | null {
  if (!isObject(raw)) return null
  const id = str(raw.id)
  const name = str(raw.name)
  if (!id || !name) return null
  return { id, name, order: num(raw.order), collapsed: raw.collapsed === true }
}

function normalizeSettings(raw: unknown): Settings {
  const defaults = defaultSettings()
  const settings = isObject(raw) ? raw : {}
  const digest = isObject(settings.digest) ? settings.digest : {}
  return {
    digest: {
      enabled: digest.enabled === true,
      time: isValidTime(digest.time) ? digest.time : defaults.digest.time,
    },
    // Las anteriores al calendario no lo traen: apagado, hasta que se conecte.
    calendar: normalizeCalendarSettings(settings.calendar),
    // Las anteriores a las estadísticas no las traen: nadie ha elegido aún.
    stats: normalizeStatsSettings(settings.stats),
    dictation: settings.dictation === true,
    // Las copias anteriores al modo oscuro no lo traen: siguen al sistema.
    theme: THEMES.includes(settings.theme as Theme) ? (settings.theme as Theme) : defaults.theme,
    // Lo guardado antes del inglés se usaba en español: sigue en español. Una instalación nueva no
    // pasa por aquí (empieza con el del sistema).
    language: isLanguageSetting(settings.language) ? settings.language : 'es',
    // Las copias anteriores a la bienvenida no la han visto: al actualizar, sale.
    welcome: normalizeWelcome(settings.welcome),
    // Las anteriores a la hora de inicio del día: a medianoche, como hasta ahora.
    dayStart: isValidTime(settings.dayStart) ? settings.dayStart : defaults.dayStart,
  }
}

/**
 * Los elementos de una lista que se entienden, sin ids repetidos. Sin tope: los de añadir cuentan lo de un dispositivo, y
 * lo de varios vinculados puede sumar más. Cortarlo aquí sería borrarlo en todos.
 */
function uniqueList<T extends { id: string }>(raw: unknown, read: (item: unknown) => T | null): T[] {
  if (!Array.isArray(raw)) return []
  const byId = new Map<string, T>()
  for (const item of raw.map(read)) if (item && !byId.has(item.id)) byId.set(item.id, item)
  return [...byId.values()]
}

/**
 * Dos lugares pueden llamarse igual si se crearon en dos dispositivos: se quedan los dos, cada uno con sus avisos. Un
 * otro nombre que choque con el nombre de otro lugar, o con otro nombre suyo, sobra: lo pierde el mismo en todos
 * los dispositivos (el de id mayor), estén en el orden que estén.
 */
function normalizePlaces(raw: unknown): Place[] {
  const places = uniqueList(raw, normalizePlace)
  const ranked = [...places].sort((a, b) => compareText(a.id, b.id))
  const clean = ranked.reduce<Map<string, Place>>((acc, place, index) => {
    const later = ranked.slice(index + 1).map((other) => ({ ...other, aliases: [] }))
    return acc.set(place.id, { ...place, aliases: cleanAliases(place.aliases, place.name, [...acc.values(), ...later]) })
  }, new Map())
  return places.map((place) => clean.get(place.id) ?? place)
}

interface ReadOptions {
  /**
   * Es lo guardado en este dispositivo y no una copia. Lo que apunta a una sección o a un lugar que no están se queda
   * como está: pueden estar llegando de otro dispositivo, y quitarlo aquí sería quitarlo en todos.
   */
  isStored?: boolean
}

const ANY: Pick<ReadonlySet<string>, 'has'> = { has: () => true }

/** Acepta tanto el fichero de backup como un AppState suelto. */
export function normalizeState(raw: unknown, { isStored = false }: ReadOptions = {}): AppState | null {
  if (!isObject(raw)) return null
  const candidate = isObject(raw.state) ? raw.state : raw
  if (!Array.isArray(candidate.tasks) || !Array.isArray(candidate.sections)) return null

  const sections = candidate.sections.map(normalizeSection).filter((s): s is Section => s !== null)
  const known = isStored ? ANY : new Set(sections.map((section) => section.id))
  const places = normalizePlaces(candidate.places)
  const knownPlaces = isStored ? ANY : new Set(places.map((place) => place.id))
  const tasks = candidate.tasks
    .map(normalizeTask)
    .filter((task): task is Task => task !== null)
    .map((task) => (task.sectionId && !known.has(task.sectionId) ? { ...task, sectionId: null } : task))
    .map((task) => {
      const reminders = task.reminders.filter((reminder) => reminder.kind !== 'place' || knownPlaces.has(reminder.placeId))
      return reminders.length === task.reminders.length ? task : { ...task, reminders }
    })

  const collapsed = isObject(candidate.collapsed) ? candidate.collapsed : {}

  // Normalizar es migrar: lo que sale de aquí cumple ya el esquema actual.
  return {
    schemaVersion: SCHEMA_VERSION,
    tasks,
    sections,
    places,
    // Las copias anteriores a las rutinas no las traen.
    routines: uniqueList<Routine>(candidate.routines, normalizeRoutine),
    ...normalizeNotes(candidate.notes, candidate.noteFolders),
    // Las copias anteriores a la cesta no la traen: vacía.
    shopping: normalizeShopping(candidate.shopping, knownPlaces),
    // Las copias no traen cestas compartidas (`serializeBackup`); el estado guardado, sí.
    baskets: normalizeBaskets(candidate.baskets, knownPlaces),
    collapsed: { overdue: collapsed.overdue === true, backlog: collapsed.backlog === true, routines: collapsed.routines === true },
    settings: normalizeSettings(candidate.settings),
  }
}

export function serializeBackup(state: AppState, now: Date = new Date()): string {
  const file: BackupFile = {
    app: 'tasks',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    // Las cestas compartidas llevan las credenciales de su sala: no salen del dispositivo en una copia.
    state: { ...state, baskets: [] },
  }
  return JSON.stringify(file, null, 2)
}

/** Lo que se añadió a la app con el tiempo: una copia de antes no lo trae. */
const LATER_PARTS = ['places', 'routines', 'shopping', 'notes'] as const
export type BackupPart = (typeof LATER_PARTS)[number]

export interface Backup {
  state: AppState
  /** Lo que la copia no trae porque aún no existía: al importarla, eso no se toca. */
  missing: BackupPart[]
}

export function parseBackup(text: string): Backup {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error(pick({ es: 'El fichero no es JSON válido.', en: 'The file is not valid JSON.' }))
  }
  const state = normalizeState(raw)
  if (!state) throw new Error(pick({ es: 'El fichero no tiene el formato de una copia de Tasks.', en: 'The file is not a Tasks backup.' }))
  const saved = isObject(raw) && isObject(raw.state) ? raw.state : (raw as Record<string, unknown>)
  return { state, missing: LATER_PARTS.filter((part) => saved[part] === undefined) }
}

export function backupFilename(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `tasks-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`
}
