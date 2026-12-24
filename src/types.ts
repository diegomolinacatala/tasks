/** Fecha local en formato YYYY-MM-DD. `null` = sin fecha. */
export type IsoDate = string

/** Hora local en formato HH:MM. */
export type IsoTime = string

/** Cuándo suena un aviso de lugar: al entrar en su radio o al salir de él. */
export type PlaceTrigger = 'arrive' | 'leave'

/**
 * `at`: instante absoluto (epoch ms).
 * `before`: minutos antes de la fecha y hora de la tarea; sigue a la tarea si cambia de día.
 * `place`: al llegar a un lugar guardado o salir de él (solo en la app de iPhone). Suena cada
 *   vez mientras la tarea siga pendiente y su día haya llegado.
 */
export type ReminderDraft =
  | { kind: 'at'; at: number }
  | { kind: 'before'; minutes: number }
  | { kind: 'place'; placeId: string; on: PlaceTrigger }
  /**
   * `here`: al alejarse `radius` metros de donde se estaba al ponerlo ("al moverme recuérdame…"), solo en
   * la app de iPhone. `from` es ese punto; `null` mientras no se sabe (el aviso no suena hasta saberlo).
   * `since`: cuándo se pidió (epoch ms): el punto solo se fija en los minutos siguientes y el aviso caduca
   * en un día (`lib/places.ts`).
   */
  | { kind: 'here'; radius: number; from: HerePoint | null; since: number }

/** Dónde se estaba al poner un aviso "al alejarme"; `accuracy`, los metros de error del GPS, si se saben. */
export interface HerePoint {
  lat: number
  lng: number
  accuracy?: number
}

export type Reminder = ReminderDraft & { id: string }

export interface Task {
  id: string
  title: string
  done: boolean
  date: IsoDate | null
  /**
   * Último día de su plazo ("esta semana", "hasta el viernes"), siempre después de `date`: mientras
   * siga pendiente se ve en hoy y no queda atrasada hasta pasado ese día (`lib/period.ts`). `null` =
   * sin plazo, solo su día.
   */
  until: IsoDate | null
  /** Solo tiene efecto si hay fecha. */
  time: IsoTime | null
  /**
   * Cuánto dura, en minutos (`lib/duration.ts`). Solo tiene efecto con fecha y hora: al acabar
   * llega el aviso que pregunta si ya está hecha. `null` = sin duración, sin pregunta.
   */
  duration: number | null
  reminders: Reminder[]
  /** Sección a la que pertenece dentro del día. `null` = raíz. */
  sectionId: string | null
  /** Posición dentro de su scope (ver lib/order.ts). */
  order: number
  /**
   * Importancia del 1 al 10 (`lib/importance.ts`): se ve como el tamaño del título. 1 = normal.
   * No reordena nada: el orden lo sigue decidiendo el usuario.
   */
  importance: number
  createdAt: number
  completedAt: number | null
}

/** Tarea por crear: lo que sale del compositor, del dictado o de Siri. */
export interface TaskDraft {
  title: string
  date: IsoDate | null
  /** Final del plazo, si se dijo ("esta semana", "hasta el viernes"). */
  until?: IsoDate | null
  time: IsoTime | null
  /** Minutos que dura, si se dijo ("durante una hora", "de 5 a 7"). */
  duration: number | null
  reminders: ReminderDraft[]
  /** Lugar dicho que aún no está guardado ("al pasar por Mercadona"): se crea al añadir la tarea. */
  newPlace?: { name: string; on: PlaceTrigger }
  /** Del 1 al 10, si se eligió en la ficha del compositor; si no, la normal. */
  importance?: number
  /** Sección del día, si se eligió en la ficha del compositor; si no, ninguna. */
  sectionId?: string | null
}

export interface Section {
  id: string
  name: string
  order: number
  collapsed: boolean
}

export interface PlaceLocation {
  lat: number
  lng: number
  /** Dirección legible de Apple Maps; vacía si se guardó con la ubicación actual. */
  address: string
}

/** Sitio con nombre ("Mercadona", "Universidad") al que se atan avisos. Global, como las secciones. */
export interface Place {
  id: string
  name: string
  /**
   * Otras formas de llamarlo ("el piso", "casa de mis padres"): al escribir o dictar valen igual que el
   * nombre. Ninguna repite el nombre de otro lugar ni otra de las suyas (`lib/places.ts`).
   */
  aliases: string[]
  /** `null` mientras no se ha elegido dónde está: sus avisos quedan inactivos. */
  location: PlaceLocation | null
  /** Metros. */
  radius: number
}

/**
 * Rutina: lo que se repite ciertos días de la semana ("tomar creatina", cada día a las 10:00). No es
 * una tarea: no tiene fecha, cada día amanece sin hacer y se tacha para ese día. Lo hecho se guarda
 * como un diario de días (`done`), del que salen la racha y los últimos días.
 */
export interface Routine {
  id: string
  title: string
  /** Su seña: un emoji (`lib/emoji.ts`) que sale en la fila, el horario y el widget. `null` = sin él. */
  emoji: string | null
  /** Días de la semana en que toca, de 1 (lunes) a 7 (domingo). Nunca vacío. */
  days: number[]
  /** Hora opcional: con ella, un aviso cada día que toque mientras no esté hecha. */
  time: IsoTime | null
  /** Días en que se hizo, en orden y sin repetir; se guardan los más recientes (`lib/routines.ts`). */
  done: IsoDate[]
  order: number
  createdAt: number
}

/** Una cosa de la cesta (`lib/shopping.ts`): lo que hay que comprar, aparte de las tareas. */
export interface ShoppingItem {
  id: string
  name: string
  /** `2 kg`, `×3`, `½ docena`; `null` sin cantidad. */
  qty: string | null
  /** Comprada: va abajo, tachada, hasta que se vacía la cesta. */
  done: boolean
  order: number
  createdAt: number
  doneAt: number | null
}

/** Lo que se ha comprado otras veces: de aquí salen las habituales. */
export interface ShoppingMemory {
  name: string
  count: number
  /** Última vez que se compró (epoch ms). */
  at: number
}

export interface ShoppingState {
  items: ShoppingItem[]
  history: ShoppingMemory[]
  /** Lugar guardado al que, al llegar, avisa con lo pendiente de la cesta; `null` = sin aviso. */
  placeId: string | null
}

/** Bloques que se pueden plegar. */
export type BlockId = 'overdue' | 'backlog' | 'routines'

/** `auto` sigue al sistema. */
export type Theme = 'light' | 'dark' | 'auto'

/** Idioma de la interfaz; `auto` sigue a los idiomas del sistema (`lib/i18n.ts`). */
export type LanguageSetting = 'es' | 'en' | 'auto'

/** Aviso diario con lo que hay para ese día. */
export interface DigestSettings {
  enabled: boolean
  time: IsoTime
}

/**
 * El calendario del iPhone en la Agenda (`lib/calendar.ts`). Es de este dispositivo, como la apariencia:
 * los ids de sus calendarios no valen en otro, así que importar una copia no lo cambia, y borrarlo todo
 * solo quita los eventos hechos.
 */
export interface CalendarSettings {
  /** Enseñar los eventos. Se enciende al conceder el permiso y se puede apagar sin quitarlo. */
  enabled: boolean
  /** Calendarios que no se enseñan (ids de EventKit). */
  hidden: string[]
  /**
   * Calendario donde se añaden las tareas con hora (`lib/calendarExport.ts`): el «Tasks» que crea la app o
   * el que se elija. `null` = no se añaden.
   */
  export: string | null
  /**
   * Eventos marcados como hechos en Tasks, por su clave (`id@inicio`): solo en este dispositivo; nunca se
   * escribe en el calendario. Ver `withDoneEvent` en `lib/calendar.ts`.
   */
  done: string[]
}

/** Qué estadísticas anónimas manda este dispositivo: ver `lib/stats/settings.ts`. */
export type StatsLevel = 'off' | 'basic' | 'full'

export interface StatsSettings {
  /** `null`: nadie ha elegido; no se cuenta nada y la app lo pregunta una vez. */
  level: StatsLevel | null
  /** Lunes de la semana del primer envío (la cohorte de retención); `null` hasta enviar algo o sin elegir. */
  cohort: IsoDate | null
}

export interface Settings {
  digest: DigestSettings
  calendar: CalendarSettings
  /**
   * Estadísticas anónimas. Son de este dispositivo, como el dictado: importar una copia o borrarlo
   * todo no las cambia.
   */
  stats: StatsSettings
  /**
   * Permiso para enviar lo dictado (el audio, o el texto de Siri) a la IA del servidor. Sin él, nada
   * de lo dicho sale del dispositivo: Siri usa el analizador local y el micrófono pregunta antes.
   */
  dictation: boolean
  /** Apariencia de este dispositivo. Como el dictado, importar una copia no la cambia. */
  theme: Theme
  /** Idioma de este dispositivo. Como la apariencia, importar una copia o borrarlo todo no lo cambia. */
  language: LanguageSetting
  /**
   * A qué hora empieza el día de las rutinas (`HH:MM`, `00:00` por defecto): lo tachado antes cuenta para
   * el día anterior. Ver `routineDay` en `lib/routines.ts`.
   */
  dayStart: IsoTime
  /**
   * Última versión de la bienvenida que se cerró en este dispositivo (`lib/welcome.ts`); 0 = ninguna.
   * Si la app trae láminas posteriores, salen al abrirla. Importar una copia no la cambia.
   */
  welcome: number
}

/**
 * Credenciales de una sala de sincronización (`docs/sincronizacion.md`): su id, la clave que solo tienen sus
 * miembros (cifrado de extremo a extremo) y quién eres en ella. Nunca va en una copia exportada.
 */
export interface RoomLink {
  room: string
  /** 32 bytes en base64url: de ella salen las claves de cifrado. */
  key: string
  member: string
  token: string
  /** Dueño: invita, ve los miembros y puede echar a alguien. En la sala personal, todos lo son. */
  owner: boolean
}

/**
 * Una cesta compartida (la del piso, la de la familia): como la propia, pero sus cosas se sincronizan con
 * otras personas. La tienda a la que avisa (`placeId`) es tuya: no se comparte.
 */
export interface SharedBasket {
  /** El id de su sala. */
  id: string
  name: string
  items: ShoppingItem[]
  history: ShoppingMemory[]
  placeId: string | null
  order: number
  link: RoomLink
}

/**
 * Un trozo de texto de una nota: tal cual o, con formato, sus marcas (letras de `NOTE_MARKS`: `b` negrita, `i`
 * cursiva, `u` subrayado, `s` tachado, `h` resaltado) y, si es un enlace, su dirección. Nunca es HTML.
 */
export type NoteSpan = string | readonly [text: string, marks: string, href?: string]

/** Qué es una línea de una nota. `opaque`: algo de una versión más nueva, que se conserva sin tocarlo. */
export type NoteBlockKind =
  | 'title'
  | 'heading'
  | 'subheading'
  | 'body'
  | 'mono'
  | 'quote'
  | 'bullet'
  | 'dash'
  | 'number'
  | 'check'
  | 'opaque'

/** Una línea de una nota (`lib/notes/model.ts`). Su id no cambia mientras exista: es lo que se sincroniza. */
export interface NoteBlock {
  id: string
  /** Su sitio en la nota (`lib/notes/position.ts`): el orden de la lista es el de estos textos. */
  pos: string
  kind: NoteBlockKind
  text: readonly NoteSpan[]
  /** Sangría de las listas, de 0 (sin el campo) a 6. */
  indent?: number
  /** Marcada; solo en `check`. */
  checked?: boolean
  /** Lo que traía, tal cual; solo en `opaque`. */
  raw?: Readonly<Record<string, unknown>>
}

/** Una línea sin su sitio: lo que escribe el editor. El sitio se lo pone el reducer. */
export type NoteLine = Omit<NoteBlock, 'pos'>

/** Una nota. La primera línea con texto hace de título. */
export interface Note {
  id: string
  blocks: readonly NoteBlock[]
  /** Carpeta en la que está; `null` = en ninguna. */
  folderId: string | null
  pinned: boolean
  /** Tarea a la que acompaña, si nació de ella o se le puso. El enlace lo guarda la nota, no la tarea. */
  taskId: string | null
  createdAt: number
  /** Última vez que cambió su texto (moverla o fijarla no cuenta). */
  updatedAt: number
  /** Cuándo se mandó a Eliminadas; `null` = viva. A los 30 días se borra del todo. */
  deletedAt: number | null
}

/** Carpeta de notas. */
export interface NoteFolder {
  id: string
  name: string
  order: number
}

export interface AppState {
  schemaVersion: number
  tasks: Task[]
  sections: Section[]
  places: Place[]
  routines: Routine[]
  notes: Note[]
  noteFolders: NoteFolder[]
  /** La cesta: la lista de la compra (`lib/shopping.ts`). */
  shopping: ShoppingState
  /** Cestas compartidas con otras personas, en el orden de sus pestañas. */
  baskets: SharedBasket[]
  collapsed: Record<BlockId, boolean>
  settings: Settings
}

/** Pestañas de la barra inferior. */
export type TabId = 'inbox' | 'agenda' | 'notes' | 'places' | 'settings'
