import type { IsoDate, IsoTime, Place, PlaceTrigger, ReminderDraft, TaskDraft } from '../types'
import { addDays, formatTime, isoOfInstant, relativeLabel, shortTime, timeOfInstant, toInstant } from './date'
import { MAX_DURATION, MIN_DURATION, durationFromEnd, durationLabel, endClock, minutesOf, spanLabel } from './duration'
import type { NormalizedText } from './normalize'
import { originalSpan } from './normalize'
import type { DayRange } from './period'
import { periodLabel } from './period'
import type { HerePhrase, PlacePhrase } from './placePhrase'
import { placeTriggerLabel } from './places'
import { DEFAULT_HERE_RADIUS, clampHereRadius, reminderLabel } from './reminders'
import type { Span } from './title'
import { capitalize } from './title'

/**
 * Lo que comparten los analizadores de cada idioma (`parse.ts` en español, `parseEn.ts` en inglés):
 * el escáner que reconoce tramos sin pisarlos y cómo se monta la tarea con lo reconocido. Cada idioma
 * pone sus expresiones; las reglas (una hora sin día que ya pasó es de mañana, con hora y sin avisos
 * se avisa a la hora…) son las mismas.
 */

export interface ParsedTask extends TaskDraft {
  /** Resumen de lo detectado (`Mañana 17:00 · 10 min antes`), o `null` si no se detectó nada. */
  label: string | null
}

export const MINUTE = 60_000

/** Los grupos de una expresión, sin el resultado entero. */
export type Groups = readonly (string | undefined)[]

/** Palabra completa: sin letras ni dígitos pegados a los lados. */
export const word = (source: string) => new RegExp(`(?<![a-z0-9])(?:${source})(?![a-z0-9])`, 'g')

/** Grupos de captura de una expresión: para saber dónde empiezan los de la siguiente pieza. */
export const groupCount = (source: string): number => (new RegExp(`${source}|`).exec('')?.length ?? 1) - 1

/** Una hora dicha, ya en 24 h, con lo que aún depende del día al que se ponga (`settleHour`). */
export interface SaidHour {
  time: IsoTime
  /** Hasta las 12 y sin decir de qué parte del día: "a las 8" también puede ser de la tarde. */
  loose: boolean
  /** De una noche y pasadas las doce: es ya del día siguiente al que se nombra. */
  overnight: boolean
}

const HOUR_MINUTES = 60
const DAY_MINUTES = 24 * HOUR_MINUTES

/** La hora a esos minutos de la medianoche del día dicho; desde 1440, de la madrugada siguiente. */
export function saidHour(minutes: number, loose = false): SaidHour | null {
  if (minutes < 0) return null
  const clock = minutes % DAY_MINUTES
  return { time: formatTime(Math.floor(clock / HOUR_MINUTES), clock % HOUR_MINUTES), loose, overnight: minutes >= DAY_MINUTES }
}

/** La hora de una franja ("por la tarde"): no se mueve. */
export const partHour = (time: IsoTime | undefined, overnight = false): SaidHour | null => (time ? { time, loose: false, overnight } : null)

/**
 * La hora dicha, puesta en el día dicho. "Mañana a las 12 de la noche" es ya pasado mañana, y "hoy a
 * las 8" dicho a mediodía son las 20:00: las de la mañana ya pasaron. `length`: los minutos que dura,
 * porque lo que ha empezado y no ha acabado no ha pasado.
 */
export function settleHour(said: SaidHour, date: IsoDate, now: number, length = 0): { date: IsoDate; time: IsoTime } {
  const isPast = (when: { date: IsoDate; time: IsoTime }) => toInstant(when.date, when.time) + length * MINUTE <= now
  const asSaid = { date: said.overnight ? addDays(date, 1) : date, time: said.time }
  if (!said.loose || date !== isoOfInstant(now) || !isPast(asSaid)) return asSaid
  const isAfternoon = minutesOf(said.time) >= DAY_MINUTES / 2
  const later = { date: isAfternoon ? addDays(date, 1) : date, time: endClock(said.time, DAY_MINUTES / 2) }
  return isPast(later) ? asSaid : later
}

/** Una hora sin día que ya pasó hoy se entiende para mañana. */
const nextTime = (time: IsoTime, now: number): { date: IsoDate; time: IsoTime } => {
  const today = isoOfInstant(now)
  return { date: toInstant(today, time) > now ? today : addDays(today, 1), time }
}

/**
 * Aviso pedido para un momento: la hora (`null` si solo se dice el día: "avísame el domingo") y el día, que es
 * el suyo o unos antes del de la tarea. `opens`: la petición abre la frase ("recuérdame mañana llamar a Ana").
 */
export type PendingAt = { said: SaidHour | null; opens?: boolean } & ({ daysBefore: number } | { date: IsoDate })

/** Lo que se dice al pedir un aviso, sin resolver: el día, los grupos de la hora y la franja. */
export interface RemindWhen {
  date?: IsoDate
  /** Días antes del de la tarea; 0 es "ese mismo día". */
  daysBefore?: number
  time?: Groups
  part?: string
  /** La franja si no se dice otra ni una hora: "la víspera" es por la noche. */
  otherwise?: string
}

/** Una pieza de ese momento: la expresión, que se busca justo detrás de la anterior, y lo que aporta. */
export interface WhenPiece {
  regex: RegExp
  read: (groups: Groups, today: IsoDate) => RemindWhen | null
}

/** Expresión de una pieza: pegada a lo que lleva delante y sin letras ni dígitos detrás. */
export const piece = (source: string) => new RegExp(`(?:^| )(?:${source})(?![a-z0-9])`, 'y')

/**
 * Las piezas de un momento ("mañana", "a las 9", "por la noche") a partir de `start`, en el orden en que
 * se digan. `kinds`: las del día, las de la hora…; de cada clase, una como mucho.
 */
export function readWhen(text: string, start: number, today: IsoDate, kinds: readonly (readonly WhenPiece[])[]): { when: RemindWhen; end: number } {
  let when: RemindWhen = {}
  let end = start
  let left = kinds
  const next = (pieces: readonly WhenPiece[]): RemindWhen | null => {
    for (const { regex, read } of pieces) {
      regex.lastIndex = end
      const match = regex.exec(text)
      const value = match && read(match, today)
      if (!value) continue
      end = regex.lastIndex
      return value
    }
    return null
  }
  for (;;) {
    const kind = left.find((pieces) => {
      const value = next(pieces)
      if (value) when = { ...when, ...value }
      return value !== null
    })
    if (!kind) return { when, end }
    left = left.filter((pieces) => pieces !== kind)
  }
}

/** Una duración es un rato del día: "de tres días" no lo es y se queda en el título. */
export function durationMinutes(minutes: number | null): number | null {
  if (minutes === null) return null
  const rounded = Math.round(minutes)
  return rounded >= MIN_DURATION && rounded <= MAX_DURATION ? rounded : null
}

export class Scanner {
  readonly spans: Span[] = []
  /** Final de cada tramo aceptado, en el texto normalizado. */
  readonly ends: number[] = []

  constructor(readonly normalized: NormalizedText) {}

  /** Primer resultado aceptado que no pise lo ya reconocido. Los tramos se guardan en el original. */
  first<T>(regex: RegExp, accept: (match: RegExpExecArray) => T | null, startsAt?: (index: number) => boolean): T | null {
    return this.firstSized(
      regex,
      (match) => {
        const value = accept(match)
        return value === null ? null : { value, length: match[0].length }
      },
      startsAt,
    )
  }

  /** Como `first`, pero `accept` decide cuánto del resultado es tramo reconocido. */
  firstSized<T>(
    regex: RegExp,
    accept: (match: RegExpExecArray) => { value: T; length: number } | null,
    startsAt?: (index: number) => boolean,
  ): T | null {
    for (const match of this.normalized.text.matchAll(regex)) {
      if (startsAt && !startsAt(match.index)) continue
      const result = accept(match as RegExpExecArray)
      if (result === null) continue
      const end = match.index + result.length
      const span = originalSpan(this.normalized, match.index, end)
      if (this.spans.some((other) => span.start < other.end && span.end > other.start)) continue
      this.spans.push(span)
      this.ends.push(end)
      return result.value
    }
    return null
  }

  all<T>(regex: RegExp, accept: (match: RegExpExecArray) => T | null): T[] {
    const found: T[] = []
    for (let value = this.first(regex, accept); value !== null; value = this.first(regex, accept)) found.push(value)
    return found
  }

  allSized<T>(regex: RegExp, accept: (match: RegExpExecArray) => { value: T; length: number } | null): T[] {
    const found: T[] = []
    for (let value = this.firstSized(regex, accept); value !== null; value = this.firstSized(regex, accept)) found.push(value)
    return found
  }

  /** Avisos encadenados ("y otra vez a las 9"): solo cuentan pegados a un aviso ya reconocido. */
  chained<T>(regex: RegExp, firstReminder: number, accept: (match: RegExpExecArray) => { value: T; length: number } | null): T[] {
    const found: T[] = []
    for (;;) {
      const reminderEnds = this.ends.slice(firstReminder)
      const nextTo = (index: number) => reminderEnds.some((end) => index - end >= 0 && index - end <= 2)
      const value = this.firstSized(regex, accept, nextTo)
      if (value === null) return found
      found.push(value)
    }
  }
}

// ── Avisos con su momento ─────────────────────────────────────────────────

/** Cómo se pide en un idioma un aviso para un momento. */
export interface ReminderGrammar {
  /** "Recuérdamelo", "y avísame también". */
  request: RegExp
  /** Lo que puede ir delante de la petición sin ser la tarea: "Bueno, recuérdame…". */
  opening: RegExp
  /** Peticiones que, con un día, son la propia tarea: "recordar mañana a Juan la cita". */
  task?: RegExp
  /** "El día antes a las 8": con hora es un aviso, aunque no se pida. */
  daysBefore: RegExp
  /** "Y", "y otra vez": otro aviso pegado al anterior. */
  chain: RegExp
  /** Lo que cierra un aviso encadenado con día: en "avísame a las 9 y mañana comprar pan", mañana es de la tarea. */
  closing: RegExp
  /** Lo que une el aviso con la tarea ("avísame a las 9 de sacar la basura") y se va con él. */
  connector: RegExp
  pieces: readonly (readonly WhenPiece[])[]
  /** La hora de lo dicho; si no hay más que una franja, la suya. */
  hour: (when: RemindWhen) => SaidHour | null
}

/** El momento que se dice a partir de `start` y hasta dónde llega, o `null` si ahí no se dice ninguno. */
function readReminder(text: string, start: number, today: IsoDate, grammar: ReminderGrammar): { reminder: PendingAt; hasTime: boolean; hasDay: boolean; end: number } | null {
  const { when, end } = readWhen(text, start, today, grammar.pieces)
  const said = grammar.hour(when)
  const { date, daysBefore = 0 } = when
  // "El día antes" a secas se cuenta desde la hora de la tarea: no es un momento.
  if (!said && !date && when.daysBefore !== 0) return null
  const connector = grammar.connector.exec(text.slice(end))?.[0].length ?? 0
  return {
    reminder: date ? { said, date } : { said, daysBefore },
    hasTime: Boolean(when.time),
    hasDay: date !== undefined || when.daysBefore !== undefined,
    end: end + connector,
  }
}

/** Los avisos que se piden para un momento ("recuérdamelo mañana a las 9") y los que lo dicen sin pedirlo ("el día antes a las 8"). */
export function askedReminders(scanner: Scanner, today: IsoDate, grammar: ReminderGrammar): PendingAt[] {
  const { text } = scanner.normalized
  const asked = scanner.allSized(grammar.request, (match) => {
    const read = readReminder(text, match.index + match[0].length, today, grammar)
    if (!read || (read.hasDay && grammar.task?.test(match[0]))) return null
    const opens = grammar.opening.test(text.slice(0, match.index))
    // "Avísame mañana a las 9", sin más: la petición es la tarea.
    if (opens && !/[a-z0-9]/.test(text.slice(read.end))) return null
    return { value: { ...read.reminder, opens }, length: read.end - match.index }
  })
  const before = scanner.allSized(grammar.daysBefore, (match) => {
    const read = readReminder(text, Math.max(match.index - 1, 0), today, grammar)
    return read?.hasTime ? { value: read.reminder, length: read.end - match.index } : null
  })
  return [...asked, ...before]
}

/** Los avisos encadenados a otro: "media hora antes y a las 9", "el sábado y el domingo". */
export function chainedReminders(scanner: Scanner, today: IsoDate, grammar: ReminderGrammar, firstReminder: number): PendingAt[] {
  const { text } = scanner.normalized
  return scanner.chained(grammar.chain, firstReminder, (match) => {
    const read = readReminder(text, match.index + match[0].length, today, grammar)
    if (!read) return null
    const isTimeOnly = read.hasTime && !read.hasDay
    return isTimeOnly || grammar.closing.test(text.slice(read.end)) ? { value: read.reminder, length: read.end - match.index } : null
  })
}

/** "Avísame el sábado y el domingo a las 8": la hora del último vale para los que no dicen la suya. */
export const shareHour = (chain: readonly PendingAt[]): PendingAt[] =>
  chain.map((reminder, index) => (reminder.said ? reminder : { ...reminder, said: chain.slice(index + 1).find((next) => next.said)?.said ?? null }))

// ── Montaje ───────────────────────────────────────────────────────────────

export const literal = (input: string): ParsedTask => ({
  title: input.trim(),
  date: null,
  time: null,
  duration: null,
  reminders: [],
  label: null,
})

/** Lo que un analizador ha reconocido en la frase, ya resuelto a fechas, horas y minutos. */
export interface Extracted {
  placePhrase: PlacePhrase | null
  /** "Al moverme", "cuando me aleje 100 metros": al alejarse de donde se está. */
  here: HerePhrase | null
  /** Avisos que no dependen del día de la tarea ("en 30 min", "10 minutos antes"). */
  explicit: ReminderDraft[]
  pending: PendingAt[]
  /** Día que se deduce de un plazo ("en 3 días", "en 2 horas" que cae mañana). */
  offsetDate: IsoDate | null
  span: { start: SaidHour; end: SaidHour } | null
  until: SaidHour | null
  duration: number | null
  date: IsoDate | null
  /** Plazo dicho ("esta semana", "hasta el viernes"): la tarea vale cualquier día de él. */
  period: DayRange | null
  /** "Esta noche" o "tonight": la franja es de hoy. */
  part: { today: boolean } | null
  time: SaidHour | null
  namedDay: IsoDate | null
  weekday: IsoDate | null
}

/** Día y hora de la tarea. `each`: la hora es la de cada día de un plazo ("esta semana a las 8"), no la de uno. */
function settleTask(said: SaidHour, day: IsoDate | null, now: number, length: number, each: boolean): { date: IsoDate; time: IsoTime } {
  if (!day) return nextTime(said.time, now)
  return each ? { date: day, time: said.time } : settleHour(said, day, now, length)
}

const instantOf = (when: { date: IsoDate; time: IsoTime }): number => toInstant(when.date, when.time)

/** El instante de un aviso con hora, en su día o en el que diga antes de la tarea. `null` si no tiene a qué referirse. */
function reminderInstant(reminder: PendingAt & { said: SaidHour }, date: IsoDate | null, time: IsoTime | null, now: number): number | null {
  if ('date' in reminder) return instantOf(settleHour(reminder.said, reminder.date, now))
  // "El día antes a las 8" sin día de tarea no tiene a qué referirse.
  if (!date) return reminder.daysBefore > 0 ? null : instantOf(nextTime(reminder.said.time, now))
  const settled = settleHour(reminder.said, addDays(date, -reminder.daysBefore), now)
  const at = instantOf(settled)
  // Un aviso no suena después de la tarea: en "examen a las 9, avísame a las 10 de la noche" es la noche anterior.
  const eve = instantOf({ ...settled, date: addDays(settled.date, -1) })
  return time !== null && at > toInstant(date, time) && eve > now ? eve : at
}

/**
 * Sin otro día, la tarea es para el del aviso ("comprar pan, recuérdamelo mañana"); o para el siguiente si a
 * su hora aún no habría sonado ("médico a las 9, recuérdamelo el domingo por la noche").
 */
function dayOfReminder(reminder: PendingAt | undefined, said: SaidHour | null, now: number): IsoDate | null {
  if (!reminder || !('date' in reminder)) return null
  const isLate = said && reminder.said && instantOf(settleHour(reminder.said, reminder.date, now)) > instantOf(settleHour(said, reminder.date, now))
  return isLate ? addDays(reminder.date, 1) : reminder.date
}

/** Hora de los avisos de los que solo se dice el día ("avísame el domingo", "el día antes"): como los de todo el día en iOS. */
const DAY_ONLY_HOUR: IsoTime = '09:00'

/** El aviso de un día sin hora: a las 9, si aún no ha pasado y la tarea no es antes. */
function dayOnlyInstant(day: IsoDate, date: IsoDate | null, time: IsoTime | null, now: number): number | null {
  const at = toInstant(day, DAY_ONLY_HOUR)
  return at <= now || (date !== null && time !== null && at >= toInstant(date, time)) ? null : at
}

/**
 * Monta la tarea con lo reconocido: el título es lo que queda del original sin los tramos
 * (`cleanTitle`), y las reglas de siempre deciden día, duración y avisos.
 */
export function assemble(
  input: string,
  now: number,
  scanner: Scanner,
  found: Extracted,
  cleanTitle: (original: string, spans: readonly Span[]) => string,
  places: readonly Place[],
): ParsedTask {
  if (scanner.spans.length === 0) return literal(input)
  const title = cleanTitle(input, scanner.spans)
  if (!title) return literal(input)

  const today = isoOfInstant(now)
  const { placePhrase, span, until } = found
  const named = found.date ?? found.namedDay ?? found.weekday
  // "El viernes de esta semana": la semana solo dice qué viernes, no es un plazo.
  const period = found.period && !(named && found.period.kind === 'loose') ? found.period : null
  const ownDay = named ?? found.offsetDate ?? period?.start ?? (found.part?.today ? today : null)

  // "Recuérdame mañana a las 9 llamar a Ana": sin otro día ni otra hora, ese momento es el de la tarea.
  const [firstPending] = found.pending
  const opening = !ownDay && !found.time && found.pending.length === 1 && firstPending?.opens && 'date' in firstPending ? firstPending.said : null
  const pending = opening ? [] : found.pending
  const said = opening ?? found.time
  // "Hasta el viernes a las 5": una hora límite es la de su último día, no la de cada día del plazo.
  const deadline = period?.kind === 'until' && said ? period.end : null

  let duration = found.duration
  if (span) duration = durationFromEnd(span.start.time, span.end.time)
  else if (until && said) duration = durationFromEnd(said.time, until.time)

  const reminderDay = ownDay ? null : dayOfReminder(firstPending, said, now)
  const day = deadline ?? ownDay ?? reminderDay
  const settled = said && settleTask(said, day, now, duration ?? 0, Boolean(period && !deadline && !named))
  let date = settled?.date ?? day
  const time = settled?.time ?? null
  // El plazo empieza el día dicho (o hoy) y acaba donde diga: si no acaba después, es solo ese día.
  const periodEnd = !deadline && period && date && period.end > date ? period.end : null

  const instants = pending.map((reminder) => {
    if (reminder.said) return reminderInstant({ ...reminder, said: reminder.said }, date, time, now)
    // El día del aviso ya es el de la tarea, que avisa a su hora.
    if (reminderDay && time !== null) return null
    const onDay = 'date' in reminder ? reminder.date : date && addDays(date, -reminder.daysBefore)
    return onDay ? dayOnlyInstant(onDay, date, time, now) : null
  })
  const atReminders = instants.filter((at) => at !== null)
  if (!date && atReminders.length) date = isoOfInstant(Math.min(...atReminders))
  // "Cumpleaños de Ana el lunes, avísame el día antes": sin hora de la que descontar, el día antes a las 9.
  const explicit = found.explicit.flatMap((reminder): ReminderDraft[] => {
    if (reminder.kind !== 'before' || time !== null || !date || reminder.minutes === 0 || reminder.minutes % DAY_MINUTES) return [reminder]
    const at = dayOnlyInstant(addDays(date, -reminder.minutes / DAY_MINUTES), date, time, now)
    return at === null ? [] : [{ kind: 'at', at }]
  })

  const placeReminders: ReminderDraft[] = placePhrase?.place
    ? [{ kind: 'place', placeId: placePhrase.place.id, on: placePhrase.on }]
    : []
  // Dónde se está se sabe al crear la tarea, no al escribirla: nace sin punto, con la hora en que se pidió.
  const hereReminders: ReminderDraft[] = found.here
    ? [{ kind: 'here', radius: found.here.radius === null ? DEFAULT_HERE_RADIUS : clampHereRadius(found.here.radius), from: null, since: now }]
    : []
  const reminders: ReminderDraft[] = [...explicit, ...atReminders.map((at) => ({ kind: 'at' as const, at })), ...placeReminders, ...hereReminders]
  const isDefault = time !== null && reminders.length === 0 && !placePhrase
  // Con hora y sin avisos pedidos, se avisa a la hora.
  if (isDefault) reminders.push({ kind: 'before', minutes: 0 })

  const draft = { title, date, ...(periodEnd ? { until: periodEnd } : {}), time, duration, reminders }
  const label = draftLabel(draft, isDefault, now, places)
  if (!placePhrase || placePhrase.place) return { ...draft, label }
  const newPlace = { name: placePhrase.name, on: placePhrase.on }
  return { ...draft, label: withPlaceLabel(label, newPlace), newPlace }
}

/** "En 30 min" pone un aviso a esa hora; "en 3 días", solo el día. */
export function readOffset(offset: number | null, now: number, dayMinutes: number): { reminder: ReminderDraft | null; date: IsoDate | null } {
  if (offset === null) return { reminder: null, date: null }
  if (offset >= dayMinutes && offset % dayMinutes === 0) return { reminder: null, date: addDays(isoOfInstant(now), offset / dayMinutes) }
  const at = Math.ceil((now + offset * MINUTE) / MINUTE) * MINUTE
  return { reminder: { kind: 'at', at }, date: isoOfInstant(at) }
}

/** Añade a la etiqueta el lugar que aún no existe: `Mañana · Al llegar a Mercadona`. */
export const withPlaceLabel = (label: string, place: { name: string; on: PlaceTrigger }) =>
  [label, placeTriggerLabel(place.name, place.on)].filter(Boolean).join(' · ')

/** `Mañana 17:00–18:00 · 1 h antes`, `Esta semana`. `isDefault`: el único aviso es el automático "a la hora". */
export function draftLabel(
  draft: Pick<TaskDraft, 'date' | 'until' | 'time' | 'duration' | 'reminders'>,
  isDefault: boolean,
  now: number,
  places: readonly Place[] = [],
): string {
  const { date, until, time, duration, reminders } = draft
  const today = isoOfInstant(now)
  const parts: string[] = []
  if (date) parts.push(until && until > date ? periodLabel(date, until, today) : capitalize(relativeLabel(date, today)))
  if (time) parts.push(spanLabel(time, duration))
  // Sin hora la duración no tiene de dónde colgar, pero sí dice algo: "Reunión · 2 h".
  else if (duration !== null) parts.push(durationLabel(duration))

  // "En 30 min": sin hora, la del aviso es lo que da sentido a la etiqueta. Con su día si es otro.
  const isTaskDay = (reminder: ReminderDraft) => reminder.kind === 'at' && !time && (!date || isoOfInstant(reminder.at) === date)
  const extras = isDefault
    ? []
    : reminders.map((reminder) =>
        reminder.kind === 'at' && isTaskDay(reminder) ? shortTime(timeOfInstant(reminder.at)) : reminderLabel(reminder, now, places),
      )
  const [first] = reminders
  const joined = first && extras.length && isTaskDay(first) ? 1 : 0
  return [[...parts, ...extras.slice(0, joined)].join(' '), ...extras.slice(joined)].filter(Boolean).join(' · ')
}
