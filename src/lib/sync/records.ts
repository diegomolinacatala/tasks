import type { AppState, BlockId, Note, NoteFolder, Place, Routine, Section, Settings, SharedBasket, ShoppingItem, ShoppingMemory, Task } from '../../types'
import { cleanBasketName, normalizeRoomLink } from '../baskets'
import { normalizeSection, normalizeTask } from '../backup'
import { isValidTime } from '../date'
import { isLanguageSetting } from '../i18n'
import { normalizeFolder } from '../notes/model'
import { normalizePlace } from '../places'
import { normalizeRoutine } from '../routines'
import { capHistory, capItems, normalizeItem, normalizeMemory, shoppingKey } from '../shopping'
import { noteFields, noteFromFields } from './noteRecords'

/**
 * El estado repartido en registros (`docs/sincronizacion.md`): cada tarea, sección, lugar, rutina o cosa de
 * la cesta es un registro con su clave lógica (`t:<id>`…) y sus campos. Lo que viaja se sella campo a campo
 * (`stamp.ts`); aquí solo se pasa del estado a registros y de vuelta.
 */
export type Fields = Readonly<Record<string, unknown>>

/**
 * Un registro que cambia: su valor nuevo, o `null` si se ha borrado. `fields`, los campos que han cambiado fuera: los
 * demás se dejan como estén, por si aquí se acaban de tocar.
 */
export interface SyncChange {
  key: string
  value: Fields | null
  fields?: readonly string[]
}

/**
 * Los tipos de registro que entiende esta versión. Lo que llega de otro tipo se tira sin guardarlo, y quien pase a
 * entender uno más vuelve a leer la sala entera (`Replica`): hay que añadirlo aquí al crearlo.
 */
export const RECORD_KINDS = 'bfghinprst'

const PERSONAL_GLOBALS: ReadonlySet<string> = new Set(['g:shop', 'g:settings', 'g:collapsed'])

/** Si esta versión sabe qué hacer con un registro de esa sala. En una cesta compartida solo hay cosas de la cesta. */
export function isKnownKey(key: string, scope: string): boolean {
  const [kind] = splitKey(key)
  if (scope !== PERSONAL) return kind === 'i' || kind === 'h' || key === 'g:meta'
  return kind === 'g' ? PERSONAL_GLOBALS.has(key) : kind.length === 1 && RECORD_KINDS.includes(kind)
}

/**
 * Los tipos que la 1.9 no conoce. Van en un sobre que ella no sabe abrir (`crypto.ts`): si los leyera, los guardaría y
 * al arrancar otra vez, como no los ve en su estado, los borraría para todos.
 */
export const isNewKind = (key: string): boolean => key.startsWith('n:') || key.startsWith('f:')

export const PERSONAL = 'personal'

/** El nombre de una cesta a la que acabas de entrar, hasta que llega el suyo. */
export const PLACEHOLDER_NAME = '…'

/** Los ajustes que viajan; el resto (calendario, dictado, estadísticas, bienvenida) es de cada dispositivo. */
export type SyncedSettings = Pick<Settings, 'theme' | 'language' | 'digest' | 'dayStart'>

export const syncedDefaults = (): SyncedSettings => ({
  theme: 'auto',
  language: 'auto',
  digest: { enabled: false, time: '08:30' },
  dayStart: '00:00',
})

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/**
 * Los campos de un objeto sin su id. El estado es inmutable: el mismo objeto da el mismo registro, así que se
 * recuerda y comparar dos estados casi siempre es comparar referencias.
 */
const cache = new WeakMap<object, Fields>()

function fieldsOf(entity: { id: string }): Fields {
  const known = cache.get(entity)
  if (known) return known
  const { id: _id, ...fields } = entity
  cache.set(entity, fields)
  return fields
}

function memoryFields(memory: ShoppingMemory): Fields {
  const known = cache.get(memory)
  if (known) return known
  const fields = { name: memory.name, count: memory.count, at: memory.at }
  cache.set(memory, fields)
  return fields
}

function addShopping(out: Map<string, Fields>, items: readonly ShoppingItem[], history: readonly ShoppingMemory[]) {
  for (const item of items) out.set(`i:${item.id}`, fieldsOf(item))
  for (const memory of history) out.set(`h:${shoppingKey(memory.name)}`, memoryFields(memory))
}

/** Los registros de tu sala personal: todo lo tuyo menos lo que es de este dispositivo. */
export function personalRecords(state: AppState): Map<string, Fields> {
  const out = new Map<string, Fields>()
  for (const task of state.tasks) out.set(`t:${task.id}`, fieldsOf(task))
  for (const section of state.sections) out.set(`s:${section.id}`, fieldsOf(section))
  for (const place of state.places) out.set(`p:${place.id}`, fieldsOf(place))
  for (const routine of state.routines) out.set(`r:${routine.id}`, fieldsOf(routine))
  for (const note of state.notes) out.set(`n:${note.id}`, noteFields(note))
  for (const folder of state.noteFolders) out.set(`f:${folder.id}`, fieldsOf(folder))
  addShopping(out, state.shopping.items, state.shopping.history)
  out.set('g:shop', { placeId: state.shopping.placeId })
  const { theme, language, digest, dayStart } = state.settings
  out.set('g:settings', { theme, language, digestEnabled: digest.enabled, digestTime: digest.time, dayStart })
  out.set('g:collapsed', { ...state.collapsed })
  for (const basket of state.baskets) {
    out.set(`b:${basket.id}`, { name: basket.name, placeId: basket.placeId, order: basket.order, ...basket.link })
  }
  return out
}

/** Los registros de una cesta compartida: sus cosas, lo comprado otras veces y su nombre. */
export function basketRecords(basket: SharedBasket): Map<string, Fields> {
  const out = new Map<string, Fields>()
  addShopping(out, basket.items, basket.history)
  // El nombre provisional de quien acaba de entrar no se sube: pisaría el de verdad.
  if (basket.name !== PLACEHOLDER_NAME) out.set('g:meta', { name: basket.name })
  return out
}

/** Cambia (o quita, con `value` nulo) el elemento de esa id en una lista; la misma lista si no cambia. */
function upsert<T extends { id: string }>(list: readonly T[], id: string, value: T | null): readonly T[] {
  const index = list.findIndex((item) => item.id === id)
  if (value === null) return index < 0 ? list : list.filter((_, at) => at !== index)
  if (index < 0) return [...list, value]
  return list.map((item, at) => (at === index ? value : item))
}

function upsertMemory(history: readonly ShoppingMemory[], key: string, value: Fields | null): readonly ShoppingMemory[] {
  const index = history.findIndex((memory) => shoppingKey(memory.name) === key)
  const memory = value ? normalizeMemory(value) : null
  if (!memory) return index < 0 ? history : history.filter((_, at) => at !== index)
  return index < 0 ? [...history, memory] : history.map((item, at) => (at === index ? memory : item))
}

/** Lo que llega puesto encima de lo que hay (`current`): solo lo que ha cambiado fuera. */
function onto(current: Fields | null, { value, fields }: SyncChange): Fields | null {
  if (!value || !current || !fields) return value
  const next: Record<string, unknown> = { ...current }
  for (const field of fields) next[field] = value[field] ?? null
  return next
}

/** Aplica un cambio al elemento de esa id: `read` saca su valor saneado de los campos (o `null` si no se entiende). */
function applyTo<T extends { id: string }>(
  list: readonly T[],
  id: string,
  change: SyncChange,
  read: (raw: Record<string, unknown>) => T | null,
  fields: (item: T) => Fields = fieldsOf,
): readonly T[] {
  const current = list.find((item) => item.id === id)
  const value = onto(current ? fields(current) : null, change)
  return upsert(list, id, value && read({ ...value, id }))
}

interface Lists {
  tasks: readonly Task[]
  sections: readonly Section[]
  places: readonly Place[]
  routines: readonly Routine[]
  notes: readonly Note[]
  folders: readonly NoteFolder[]
  items: readonly ShoppingItem[]
  history: readonly ShoppingMemory[]
}

/** Las listas con un registro aplicado. Lo que no se entiende se ignora: viene de otro dispositivo. */
function applyEntity(lists: Lists, kind: string, id: string, change: SyncChange): Lists {
  switch (kind) {
    case 't':
      // La sección se conserva aunque aún no haya llegado: llega en el mismo lote o en el siguiente.
      return { ...lists, tasks: applyTo(lists.tasks, id, change, (raw) => keepSection(normalizeTask(raw), raw)) }
    case 's':
      return { ...lists, sections: applyTo(lists.sections, id, change, normalizeSection) }
    case 'p':
      return { ...lists, places: applyTo(lists.places, id, change, normalizePlace) }
    case 'r':
      return { ...lists, routines: applyTo(lists.routines, id, change, normalizeRoutine) }
    case 'i':
      return { ...lists, items: applyTo(lists.items, id, change, normalizeItem) }
    case 'h':
      return { ...lists, history: upsertMemory(lists.history, id, change.value) }
    case 'n':
      return { ...lists, notes: applyTo(lists.notes, id, change, (raw) => noteFromFields(id, raw), noteFields) }
    case 'f':
      return { ...lists, folders: applyTo(lists.folders, id, change, normalizeFolder) }
    default:
      return lists
  }
}

function keepSection(task: Task | null, value: Fields): Task | null {
  if (!task || !task.date || typeof value.sectionId !== 'string') return task
  return { ...task, sectionId: value.sectionId }
}

function splitKey(key: string): [string, string] {
  const at = key.indexOf(':')
  return at < 0 ? ['', key] : [key.slice(0, at), key.slice(at + 1)]
}

function applySettings(settings: Settings, value: Fields | null): Settings {
  if (!value) return settings
  const theme = value.theme === 'light' || value.theme === 'dark' || value.theme === 'auto' ? value.theme : settings.theme
  const language = isLanguageSetting(value.language) ? value.language : settings.language
  const digest = {
    enabled: typeof value.digestEnabled === 'boolean' ? value.digestEnabled : settings.digest.enabled,
    time: isValidTime(value.digestTime) ? value.digestTime : settings.digest.time,
  }
  const dayStart = isValidTime(value.dayStart) ? value.dayStart : settings.dayStart
  return { ...settings, theme, language, digest, dayStart }
}

function applyCollapsed(collapsed: AppState['collapsed'], value: Fields | null): AppState['collapsed'] {
  if (!value) return collapsed
  const read = (block: BlockId) => (typeof value[block] === 'boolean' ? (value[block] as boolean) : collapsed[block])
  return { overdue: read('overdue'), backlog: read('backlog'), routines: read('routines') }
}

/** Una cesta compartida que llega de otro de tus dispositivos: sus credenciales, tu tienda y su orden. */
function applyBasketLink(baskets: readonly SharedBasket[], id: string, value: Fields | null): readonly SharedBasket[] {
  const current = baskets.find((basket) => basket.id === id) ?? null
  if (!value) return upsert(baskets, id, null)
  const link = normalizeRoomLink(value)
  if (!link || link.room !== id) return baskets
  const placeId = typeof value.placeId === 'string' ? value.placeId : null
  const order = typeof value.order === 'number' && Number.isFinite(value.order) ? value.order : 0
  const name = cleanBasketName(value.name) || current?.name || '…'
  const next: SharedBasket = current
    ? { ...current, name, placeId, order, link }
    : { id, name, items: [], history: [], placeId, order, link }
  return upsert(baskets, id, next)
}

function applyPersonal(state: AppState, changes: readonly SyncChange[]): AppState {
  let lists: Lists = { ...state, folders: state.noteFolders, items: state.shopping.items, history: state.shopping.history }
  let { settings, collapsed, baskets } = state
  let placeId = state.shopping.placeId
  for (const change of changes) {
    const { key, value } = change
    const [kind, id] = splitKey(key)
    if (key === 'g:settings') settings = applySettings(settings, value)
    else if (key === 'g:collapsed') collapsed = applyCollapsed(collapsed, value)
    else if (key === 'g:shop') placeId = value && typeof value.placeId === 'string' ? value.placeId : null
    else if (kind === 'b') baskets = applyBasketLink(baskets, id, value) as SharedBasket[]
    else lists = applyEntity(lists, kind, id, change)
  }
  return {
    ...state,
    tasks: lists.tasks as Task[],
    sections: lists.sections as Section[],
    places: lists.places as Place[],
    routines: lists.routines as Routine[],
    notes: lists.notes as Note[],
    noteFolders: lists.folders as NoteFolder[],
    shopping: { items: capItems(lists.items), history: capHistory(lists.history), placeId },
    settings,
    collapsed,
    baskets,
  }
}

function applyBasket(state: AppState, id: string, changes: readonly SyncChange[]): AppState {
  const basket = state.baskets.find((item) => item.id === id)
  if (!basket) return state
  let lists: Lists = { tasks: [], sections: [], places: [], routines: [], notes: [], folders: [], items: basket.items, history: basket.history }
  let name = basket.name
  for (const change of changes) {
    const { key, value } = change
    if (key === 'g:meta') {
      name = (value && isObject(value) && cleanBasketName(value.name)) || name
      continue
    }
    const [kind, entity] = splitKey(key)
    if (kind === 'i' || kind === 'h') lists = applyEntity(lists, kind, entity, change)
  }
  const next = { ...basket, name, items: capItems(lists.items), history: capHistory(lists.history) }
  return { ...state, baskets: state.baskets.map((item) => (item === basket ? next : item)) }
}

/** Lo justo de un estado para aplicarle un registro suelto. */
const BLANK = {
  tasks: [],
  sections: [],
  places: [],
  routines: [],
  notes: [],
  noteFolders: [],
  shopping: { items: [], history: [], placeId: null },
  baskets: [],
  collapsed: { overdue: false, backlog: false, routines: false },
  settings: syncedDefaults(),
} as unknown as AppState

/**
 * Un registro con un cambio recibido encima, tal como quedará en el estado de esta versión (que lo sanea al leerlo). Es
 * lo que se verá si aquí no se toca nada más: lo que se salga de esto es un cambio hecho aquí.
 */
export function applied(current: Fields | null, change: SyncChange): Fields | null {
  const { key, value } = change
  if (key === 'g:meta') {
    const name = value ? cleanBasketName(value.name) : ''
    return name ? { name } : current
  }
  const before: SyncChange[] = current ? [{ key, value: current }] : []
  return personalRecords(applyPersonal(BLANK, [...before, change])).get(key) ?? null
}

/** Aplica lo que llega de una sala: `scope` es `personal` o el id de una cesta compartida. */
export function applySync(state: AppState, scope: string, changes: readonly SyncChange[]): AppState {
  if (!changes.length) return state
  return scope === PERSONAL ? applyPersonal(state, changes) : applyBasket(state, scope, changes)
}
