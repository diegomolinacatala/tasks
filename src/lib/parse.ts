import type { IsoDate, Place } from '../types'
import { addDays, isoOfInstant, startOfWeek } from './date'
import { language } from './i18n'
import { normalizeText } from './normalize'
import type { Groups, ParsedTask, RemindWhen, ReminderGrammar, SaidHour, WhenPiece } from './parseCore'
import { Scanner, askedReminders, assemble, chainedReminders, durationMinutes, groupCount, literal, partHour, piece, readOffset, shareHour, word } from './parseCore'
import type * as EnglishParser from './parseEn'
import type { DayRange } from './period'
import { between, dayOnOrAfter, daysRange, isWeekend, nextWeek, onOrAfter, thisMonth, thisWeek, weekendOf } from './period'
import { CONNECTOR, herePhraseRegexEs, placePhraseRegex, readHerePhrase, readPlacePhrase } from './placePhrase'
import type { Span } from './title'
import { capitalize, cleanTitle, isRequestQuestion, unwrapQuestion } from './title'
import {
  AMOUNT_SOURCE,
  DAY_MINUTES,
  MONTHS,
  MONTHS_SHORT,
  NOT_FRACTION,
  PART_OF_DAY,
  TIME_SOURCE,
  WEEKDAYS,
  amountOf,
  resolveDay,
  resolveDayOfMonth,
  resolveHour,
} from './when'

export type { ParsedTask } from './parseCore'
export { draftLabel, withPlaceLabel } from './parseCore'

/**
 * Lo escrito o dictado → tarea: título, día, hora, duración y avisos. Cada idioma tiene su analizador
 * (este, el español; `parseEn.ts`, el inglés) sobre el mismo motor (`parseCore.ts`), y manda el
 * idioma de la app.
 */

/**
 * El inglés va en su propio trozo: solo lo descarga quien usa la app en inglés (`LanguageProvider` lo
 * pide al elegirlo) y `headless.js` lo lleva dentro. Hasta que llega, lo escrito se queda literal.
 */
let english: typeof EnglishParser | null = null

export function provideEnglish(parser: typeof EnglishParser): void {
  english = parser
}

export const hasEnglish = (): boolean => english !== null

export const loadEnglish = (): Promise<void> => (english ? Promise.resolve() : import('./parseEn').then(provideEnglish))

/** Si un texto (el título que devuelve la IA) aún lleva la frase de "al moverme": no la entendió como aviso. */
export const hasHerePhrase = (text: string): boolean => herePhraseRegexEs(REMIND_VERB).test(normalizeText(text).text)

/** Una frase con un poco de todo: al analizarla, el motor compila sus expresiones. */
const WARM_UP = { es: 'llamar a Ana mañana a las 5 durante una hora y recuérdamelo 10 minutos antes', en: 'call Ana tomorrow at 5pm for an hour and remind me 10 minutes before' }

/**
 * Compila de antemano las expresiones del analizador (la primera vez que se usa una cuesta), en un
 * rato libre tras el arranque: así la primera tecla en la barra de escribir no espera a nada.
 */
export function warmUpParser(now: number): void {
  parseTask(WARM_UP[language()], now, [])
}

/** "Llamar a Domingo" y "cenar con Domingo" son de una persona: el día es "el domingo" o "al domingo". */
const WEEKDAY = WEEKDAYS.join('|').replace('domingo', '(?<!(?<![a-z0-9])(?:a|con) )domingo')
const MONTH = `${MONTHS.join('|')}|setiembre`
/** "El fin de semana que viene" no es la semana que viene. */
const NEXT_WEEK = '(?:proxima semana|(?<!fin de )semana (?:que viene|siguiente))'
/**
 * Lo que va delante de un día y se va con él del título: "la reunión **del** viernes", "**antes del**
 * lunes" (el límite es ese día, como "antes del día 15"), "**para el próximo** martes".
 */
const DAY_LEAD = '(?:(?:(?:antes |a partir )?del|(?:para |desde )?el|al|(?:para |de )?este) )?(?:proximo )?'

/** "y recuérdamelo", "me gustaría que me lo recordaras", "avísame": introduce un recordatorio. */
const REMIND_VERB =
  '(?:y |, ?)?(?:tambien )?(?:(?:me )?(?:gustaria |puedes |podrias )|quiero |necesito )?(?:que )?(?:me )?(?:lo |la )?' +
  '(?:recuerdamelo|recuerdamela|recuerdame|recuerdalo|recuerdes|recuerdas|recordaras|recordases' +
  '|recordarmelo|recordarme|recordarlo|recordarla|recordar|avisamelo|avisame|avisarme|avisarlo' +
  '|avisaras|avisases|avises|avisas|avisa|con (?:1 )?(?:aviso|recordatorio))'

const RE_OFFSET = word(`(?:en|dentro de) (?:${AMOUNT_SOURCE})`)
const PAST_DAY = '(?! (?:pasado|santo)(?![a-z0-9]))'
/** "El lunes 28" sí; en "el lunes 9:00", "el lunes 2 horas" o "el lunes 5 de enero" ese número no es, solo, el día. */
const DAY_NUMBER = '(\\d{1,2})(?! ?(?:de |:|\\.\\d|h(?![a-z])|minutos?|min|horas?|dias?))'

const dayWord = (value: string, today: IsoDate) => addDays(today, value === 'hoy' ? 0 : value === 'manana' ? 1 : 2)
/** El próximo día con ese nombre; si es el de hoy, el de la semana que viene. */
const nextWeekday = (name: string, today: IsoDate) => onOrAfter(addDays(today, 1), WEEKDAYS.indexOf(name))
/** El número de un mes, entero o abreviado ("setiembre", "dic"). */
const monthNumber = (name: string | undefined) =>
  name ? (name.startsWith('set') ? 9 : MONTHS.findIndex((month) => month.startsWith(name.slice(0, 3))) + 1) : undefined
const onDate = (date: IsoDate | null): RemindWhen | null => (date ? { date } : null)

/** Lo que se puede decir al pedir un aviso, en cualquier orden: un día (o cuántos antes del de la tarea), una hora y una franja. */
const REMIND_PIECES: readonly (readonly WhenPiece[])[] = [
  [
    { regex: piece('(?:de )?(pasado manana|manana|hoy)(?: mismo)?'), read: ([, day = ''], today) => ({ date: dayWord(day, today) }) },
    { regex: piece('esta (manana|tarde|noche)'), read: ([, part], today) => ({ date: today, part }) },
    {
      regex: piece(`(?:(?:el|del|(?:de )?este) )?(?:proximo )?(${WEEKDAY})${PAST_DAY}(?: que viene| siguiente| proximo)?(?: (?:dia )?${DAY_NUMBER})?`),
      read: ([, name = '', day], today) =>
        onDate((day ? resolveDayOfMonth(Number(day), today, WEEKDAYS.indexOf(name)) : null) ?? nextWeekday(name, today)),
    },
    { regex: piece(`(?:el|del) (?:dia )?(\\d{1,2}) de (${MONTH})`), read: ([, day, month], today) => onDate(resolveDay(Number(day), monthNumber(month) ?? 0, null, today)) },
    { regex: piece('(?:el|del) (?:dia )?(\\d{1,2})/(\\d{1,2})'), read: ([, day, month], today) => onDate(resolveDay(Number(day), Number(month), null, today)) },
    {
      regex: piece('(?:el|del) dia (\\d{1,2})|(?:el|del) (\\d{1,2})(?= (?:a las?|por la|a primera|y|que) |[,.;?!]|$)'),
      read: ([, day, bare], today) => onDate(resolveDayOfMonth(Number(day ?? bare), today)),
    },
    { regex: piece('(?:en|dentro de) (\\d{1,2}) (dia|semana)s?'), read: ([, count, unit], today) => ({ date: addDays(today, Number(count) * (unit === 'dia' ? 1 : 7)) }) },
    { regex: piece('(?:de )?ese (?:mismo )?dia|(?:el|del) mismo dia'), read: () => ({ daysBefore: 0 }) },
    { regex: piece('esa (?:misma )?(manana|tarde|noche)'), read: ([, part]) => ({ daysBefore: 0, part }) },
    { regex: piece('(?:el|del|1) dia (?:antes|anterior)'), read: () => ({ daysBefore: 1 }) },
    { regex: piece('(\\d{1,2}) dias antes|(\\d) semanas? antes'), read: ([, days, weeks]) => ({ daysBefore: days ? Number(days) : Number(weeks) * 7 }) },
    { regex: piece('la vispera'), read: () => ({ daysBefore: 1, otherwise: 'noche' }) },
    { regex: piece('la noche (?:anterior|(?:de )?antes)'), read: () => ({ daysBefore: 1, part: 'noche' }) },
  ],
  [{ regex: piece(TIME_SOURCE), read: ([, ...time]) => (resolveHour(time) && (time[0] || time[3] || time[7] || time[9]) ? { time } : null) }],
  [
    {
      regex: piece(
        '(?:por|a|en|de) la (manana|tarde|noche)(?! anterior)|a (primera hora)(?: de la (?:manana|tarde))?|(?:al|a) (mediodia)|a (medianoche)' +
          `|(?<=(?:hoy|manana|${WEEKDAY}) )(tarde|noche)`,
      ),
      read: ([, part, first, noon, midnight, afterDay]) => ({ part: part ?? first ?? noon ?? midnight ?? afterDay }),
    },
  ],
]

const REMINDERS: ReminderGrammar = {
  request: word(`${REMIND_VERB}(?: tambien| otra vez| de nuevo)?`),
  opening: /^[^a-z0-9]*(?:(?:bueno|vale|venga|oye|mira|pues|eh+|hola|ok(?:ay)?|por favor|a ver)[^a-z0-9]+)*$/,
  task: /^(?:que )?(?:recordar|avisas?)$/,
  daysBefore: word('(?:el|1) dia (?:antes|anterior)|\\d{1,2} dias antes|\\d semanas? antes|la vispera|la noche (?:anterior|(?:de )?antes)'),
  chain: word('y(?: otra vez| tambien| de nuevo)?'),
  closing: /^(?: ?[,.;:?!)]| (?:y|que|de que) |$)/,
  connector: CONNECTOR,
  pieces: REMIND_PIECES,
  hour: ({ date, daysBefore, time, part, otherwise }) => {
    // "Avísame 9:00", sin "a las" ni día, no es la hora del aviso: puede ser la de la tarea.
    if (time) return time[0] || date || daysBefore !== undefined ? resolveHour(time, part) : null
    const key = part ?? otherwise ?? ''
    return partHour(PART_OF_DAY[key], key === 'medianoche')
  },
}

const RE_REMIND_BEFORE = word(`(?:${REMIND_VERB}(?: de)? )?(?:(?:${AMOUNT_SOURCE})|el (dia)) (?:antes|anterior)`)
const RE_REMIND_NOTICE = word(`(?:${REMIND_VERB} )?con (?:${AMOUNT_SOURCE}) de antelacion`)
const RE_REMIND_ON_TIME = word(`${REMIND_VERB} (?:a la hora|en el momento)`)
const RE_NEXT_WEEK_DAY = word(`(?:para |de )?(?:la )?${NEXT_WEEK},? (?:el )?(${WEEKDAY})|${DAY_LEAD}(${WEEKDAY}) de la ${NEXT_WEEK}`)
const RE_DATE_LONG = word(`${DAY_LEAD}(?:dia )?(\\d{1,2}) de (${MONTH})(?: del? (\\d{4}))?`)
const RE_DATE_SHORT = word(`${DAY_LEAD}(?:dia )?(\\d{1,2}) (?:de )?(${MONTHS_SHORT.join('|')})\\.?`)
const RE_DATE_NUMERIC = word(`${DAY_LEAD}(?:dia )?${NOT_FRACTION}(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?`)
const RE_WEEKDAY_NUMBER = word(`${DAY_LEAD}(${WEEKDAY}) (?:dia )?${DAY_NUMBER}`)
/**
 * "el día 5", "antes del 15", "el 22 a las 10", "el 30, avísame…". Un "el 5" suelto no es un día: puede
 * ser un portal o un número de factura ("aparcar en el 5").
 */
const RE_DAY_OF_MONTH = word(
  '(?:(?:antes |a partir )?del|(?:para |desde )?el|al) dia (\\d{1,2})|(?:antes|a partir) del (\\d{1,2})' +
    '|(?<!en )(?:del|(?:para )?el) (\\d{1,2})(?= a (?:las?|primera) | por la |,? (?:y )?(?:recuerda|avisa))',
)
/** "durante una hora", "de 45 minutos", "que dura hora y media": cuánto ocupa la tarea. */
const RE_DURATION = word(`(?:(?:que )?(?:durante|duran|dura)|de) (?:${AMOUNT_SOURCE})`)
/** "una hora de duración". */
const RE_DURATION_OF = word(`(?:${AMOUNT_SOURCE}) de duracion`)
/** "de 17:30 a 18:30", "de las 5 a las 7", "19:00-20:00": a qué hora empieza y a cuál acaba. */
const RE_SPAN = word(`(de |desde )?(las |la )?${TIME_SOURCE}( a | hasta | ?[-–—] ?)(las |la )?${TIME_SOURCE}`)
const SPAN_FROM = 3
const SPAN_TO = SPAN_FROM + groupCount(TIME_SOURCE) + 2
/** "hasta las 19:00": la hora de acabar; la de empezar es la de la tarea. */
const RE_UNTIL = word(`hasta (?:las |la )${TIME_SOURCE}`)
/** Detrás de un guion no empieza una hora: es lo que queda de otra cosa ("dormir 7-8h"). */
const RE_TIME = word(`(?<!\\d ?[-–—] ?)${TIME_SOURCE}`)
/**
 * "por la tarde", "esta noche", "mañana a la tarde" y, pegada a su día, la franja sola: "el viernes noche".
 * "La noche de los museos" y "viernes noche de pelis" no dicen la hora.
 */
const RE_PART = word(
  '(?:(esta)|por la) (manana|tarde|noche)|(?:a|en) la (manana|tarde|noche)(?! siguiente| de (?!hoy|manana|pasado)[a-z])' +
    `|(?<=(?:hoy|manana|(${WEEKDAY}))(?: que viene)?(?: \\d{1,2})? )(manana|tarde|noche)(?! de [a-z])` +
    '|(?:a|al) (mediodia)|a (primera hora)|a (medianoche)',
)
/** "Hoy a las 9 tenía que llamar": se cuenta en pasado, así que esa hora no es la de la noche. */
const RE_BYGONE = /(?<![a-z])(?:tenia|tenias|teniamos|habia|debia) que(?![a-z])/
/** "Toda la mañana" y "hoy en día" no son mañana ni hoy: casan sin grupo, y así no se leen. */
const RE_DAY_WORD = word('(?:la|(?<!y )media) manana|hoy en dia|(?:(?:antes |a partir )?de |para |desde )?(pasado manana|manana|hoy)')
/** "El viernes pasado" ya fue: no es el que viene. */
const RE_WEEKDAY = word(`${DAY_LEAD}(${WEEKDAY})${PAST_DAY}(?: que viene| siguiente| proximo)?`)

/** Un día de un plazo: "5", "lunes 28", "3 de octubre", "3 oct", "3/10". Grupos: día, mes y mes en número. */
const PERIOD_DAY = `(?:(?:${WEEKDAY}) )?(?:dia )?(\\d{1,2})(?:(?: de)? (${MONTH}|${MONTHS_SHORT.join('|')})\\.?|/(\\d{1,2}))?`
/** "del 5 al 9", "del 28 de septiembre al 3 de octubre", "del lunes 28 al jueves 31", "entre el 5 y el 9 de octubre". */
const RE_PERIOD_DAYS = word(`(?:del|desde el) ${PERIOD_DAY} (?:al|hasta el) ${PERIOD_DAY}|entre el ${PERIOD_DAY} y el ${PERIOD_DAY}`)
/**
 * "del lunes al viernes", "desde el martes hasta el jueves", "entre el lunes y el miércoles", "viaje viernes a domingo".
 * "De lunes a viernes" es una rutina, "el lunes a Domingo" llama a alguien y "cambiar la cita lunes a martes" la mueve.
 */
const RE_PERIOD_WEEKDAYS = word(
  `(?:del|desde el) (${WEEKDAY}) (?:al|hasta el) (${WEEKDAY})|entre el (${WEEKDAY}) y el (${WEEKDAY})` +
    `|(?<!(?:del?|el|al|este|proximo|(?:cambi|muev|mov|pas|aplaz|retras|adelant)[a-z]*(?: [a-z]+){0,4}) )(${WEEKDAY}) a (${WEEKDAYS.join('|')})`,
)
/** "hasta el viernes", "hasta el próximo lunes", "hasta el 15", "hasta el 15 de octubre", "hasta mañana". */
const RE_PERIOD_UNTIL = word(
  `hasta (?:el (proximo )?(${WEEKDAY})( que viene)?|el (?:dia )?(\\d{1,2})(?: de (${MONTH}))?|(pasado manana|manana))`,
)
/** "la semana que viene", "durante la próxima semana". Con un día detrás ("…, el martes") es ese día. */
const RE_PERIOD_NEXT_WEEK = word(
  `(?:durante |a lo largo de )?(?<!(?:${WEEKDAY}) de (?:la )?)(?:la )?${NEXT_WEEK}(?!,? (?:el )?(?:${WEEKDAY}))`,
)
/** "esta semana", "durante la semana", "en lo que queda de semana". */
const RE_PERIOD_WEEK = word('(?:(?:durante|a lo largo de|en lo que queda de) (?:esta |la )?semana|esta semana)(?! que viene| siguiente)')
/** "este fin de semana", "el finde", "el próximo fin de semana", "(el sábado del) fin de semana que viene". */
const RE_PERIOD_WEEKEND = word('(?:(este|el) |del )?(proximo )?(?:fin de semana|finde)( que viene| siguiente)?')
/** "este mes", "en lo que queda de mes". */
const RE_PERIOD_MONTH = word('(?:durante |a lo largo de )?este mes|en lo que queda de mes')

/** Una duración es un rato del día: "de tres días" no lo es y se queda en el título. */
const durationAmount = (groups: Groups) => durationMinutes(amountOf(groups))

/**
 * Hora dentro de un tramo ("de 5 a 7"): el propio tramo ya dice que son horas, así que se
 * resuelve como si llevara "a las" delante, con su misma regla de tarde ("a las 5" es 17:00).
 */
const spanHour = (groups: Groups, hint?: string) =>
  resolveHour(['a las ', ...groups.slice(1)], hint)

/**
 * Si los dos números de un tramo son horas. Con "de" delante basta con que alguno lleve "las" o ya se lea como hora
 * ("de 17:30 a 19"); sin él, los dos ("19:00 a 20:00"), o uno si los une un guion ("19:00-20", "5-7 de la tarde").
 * "Dormir 7-8h" es lo que se tarda: una "h" a secas no basta hasta las 11.
 */
function isSpanOfHours(lead: string | undefined, article: string | undefined, joint: string, from: Groups, to: Groups): boolean {
  const [starts, ends] = [resolveHour(from) !== null, resolveHour(to) !== null]
  if (lead) return Boolean(article) || starts || ends
  if (starts && ends) return true
  const isLong = to.some((group, index) => group && index > 1 && index !== 4) || Number(to[1]) >= 11
  return joint.length === 1 && (starts || (ends && isLong))
}

/** La franja de un tramo dicha aparte: "esta noche de las 10 a las 2" acaba de noche; "por la mañana de las 10 a la 1", no. */
const endHint = (hint: string | undefined) => (hint === 'tarde' || hint === 'noche' ? hint : undefined)

/** "De 10 a 12 de la noche" va hacia delante: esas 12 son las de después. */
const isBefore = (start: SaidHour, end: SaidHour) => !start.overnight && (end.overnight || start.time < end.time)

/** Franja dicha al final del tramo ("de 9 a 11 de la noche"): puede valer también para el inicio. */
function spanHint(groups: Groups): string | undefined {
  const [, , , , , , , part, noon, meridiem] = groups
  if (part ?? noon) return part ?? noon
  if (meridiem) return meridiem === 'pm' ? 'tarde' : 'madrugada'
  return undefined
}

/**
 * El plazo que dice la frase ("esta semana", "hasta el viernes", "del lunes al viernes"), si lo dice. Va
 * antes que los días sueltos: "hasta el 15 de octubre" no es el día 15 con "hasta" en el título.
 */
function readPeriodEs(scanner: Scanner, today: IsoDate, now: number): DayRange | null {
  const weekday = (name: string) => WEEKDAYS.indexOf(name)
  const upcoming = (name: string) => onOrAfter(today, weekday(name))
  const after = (name: string) => addDays(today, (weekday(name) - new Date(now).getDay() + 7) % 7 || 7)
  const until = (end: IsoDate | null): DayRange | null => (end ? { start: today, end, kind: 'until' } : null)
  return (
    scanner.first(RE_PERIOD_DAYS, ([, ...groups]) => {
      const [d1, m1, n1, d2, m2, n2] = groups[0] ? groups : groups.slice(6)
      const said = (day?: string, name?: string, number?: string) => ({ day: Number(day), month: monthNumber(name) ?? (number ? Number(number) : undefined) })
      return daysRange(today, said(d1, m1, n1), said(d2, m2, n2))
    }) ??
    scanner.first(RE_PERIOD_WEEKDAYS, ([, ...groups]) => {
      const [from = '', to = ''] = groups.filter(Boolean)
      const start = upcoming(from)
      return between(start, onOrAfter(start, weekday(to)))
    }) ??
    scanner.first(RE_PERIOD_UNTIL, ([, next, name, coming, d, month, word]) => {
      if (name) return until(next || coming ? after(name) : upcoming(name))
      if (word) return until(addDays(today, word === 'manana' ? 1 : 2))
      return until(dayOnOrAfter(today, Number(d), monthNumber(month)))
    }) ??
    scanner.first(RE_PERIOD_NEXT_WEEK, () => nextWeek(today)) ??
    scanner.first(RE_PERIOD_WEEK, () => thisWeek(today)) ??
    // Entre semana, "el que viene" es el primero que llega; en sábado o domingo, el siguiente. "Un fin de semana" no es ninguno.
    scanner.first(RE_PERIOD_WEEKEND, ([, article, next, coming]) =>
      article || next || coming ? weekendOf(today, Boolean(next ?? coming) && isWeekend(today)) : null,
    ) ??
    scanner.first(RE_PERIOD_MONTH, () => thisMonth(today))
  )
}

/** Extrae fecha, hora y avisos de un texto en español. Si no queda título, lo deja literal. */
function parseTaskEs(input: string, now: number, places: readonly Place[] | null): ParsedTask {
  const today = isoOfInstant(now)
  const scanner = new Scanner(normalizeText(input))

  // "Al moverme" va antes que los lugares: "cuando me vaya de aquí" no es un lugar llamado Aquí. Y el
  // lugar, antes que lo demás: se lleva la petición que lo acompaña ("recuérdame al pasar por…").
  const known = places ?? []
  const here =
    places === null
      ? null
      : scanner.firstSized(herePhraseRegexEs(REMIND_VERB), (match) => {
          const phrase = readHerePhrase(match, scanner.normalized)
          return { value: phrase, length: phrase.length }
        })
  const placePhrase =
    places === null
      ? null
      : scanner.firstSized(placePhraseRegex(REMIND_VERB, known), (match) => {
          const phrase = readPlacePhrase(match, scanner.normalized, input, known)
          return { value: phrase, length: phrase.length }
        })

  // Los recordatorios van antes que la hora: "avísame a las 4" no es la hora de la tarea.
  const firstReminder = scanner.ends.length
  const asked = askedReminders(scanner, today, REMINDERS)
  const offset = readOffset(
    scanner.first(RE_OFFSET, (match) => amountOf(match.slice(1))),
    now,
    DAY_MINUTES,
  )
  const explicit = offset.reminder ? [offset.reminder] : []
  const before = [
    ...scanner.all(RE_REMIND_BEFORE, (match) => (match[8] ? DAY_MINUTES : amountOf(match.slice(1, 8)))),
    ...scanner.all(RE_REMIND_NOTICE, (match) => amountOf(match.slice(1))),
  ]
  explicit.push(...before.map((minutes) => ({ kind: 'before' as const, minutes: Math.round(minutes) })))
  if (scanner.first(RE_REMIND_ON_TIME, () => true)) explicit.push({ kind: 'before', minutes: 0 })
  const pending = shareHour([...asked, ...chainedReminders(scanner, today, REMINDERS, firstReminder)])

  // La franja va antes que las horas, porque las decide: "esta noche a las nueve", "esta noche de las 10 a las 2".
  const part = scanner.first(RE_PART, ([, thisOne, name, inThe, weekdayName, afterDay, noon, first, midnight]) => {
    // Dicho un miércoles, "jueves mañana" es mañana jueves, y "lunes mañana", el lunes por la mañana.
    if (afterDay === 'manana' && weekdayName && nextWeekday(weekdayName, today) === addDays(today, 1)) return null
    const key = name ?? inThe ?? afterDay ?? noon ?? first ?? midnight ?? ''
    return { key, said: partHour(PART_OF_DAY[key], midnight !== undefined), today: Boolean(thisOne) }
  })

  // Cuánto dura, después de los avisos ("una hora antes" es un aviso, no una duración) y antes
  // de la hora, para que un tramo se quede con sus dos horas en vez de dejar solo la primera.
  const span = scanner.first(RE_SPAN, (match) => {
    const from = match.slice(SPAN_FROM, SPAN_TO - 2)
    const to = match.slice(SPAN_TO)
    if (!isSpanOfHours(match[1], match[2] ?? match[SPAN_TO - 1], match[SPAN_TO - 2] ?? '', from, to)) return null
    const end = spanHour(to, endHint(part?.key))
    // "de 9 a 11 de la noche" empieza a las 21:00; "de 10 a 2 de la tarde", a las 10:00: la franja
    // del final solo pasa al inicio si el tramo sigue yendo hacia delante.
    const hint = spanHint(to)
    const hinted = hint ? spanHour(from, hint) : null
    const start = hinted && end && isBefore(hinted, end) ? hinted : spanHour(from, part?.key)
    return start && end ? { start, end } : null
  })
  const until = span ? null : scanner.first(RE_UNTIL, (match) => spanHour(match.slice(1), endHint(part?.key)))
  const duration =
    scanner.first(RE_DURATION_OF, (match) => durationAmount(match.slice(1))) ??
    scanner.first(RE_DURATION, (match) => durationAmount(match.slice(1)))

  const period = readPeriodEs(scanner, today, now)
  const date =
    scanner.first(RE_NEXT_WEEK_DAY, ([, name, other]) => {
      const weekday = WEEKDAYS.indexOf(name ?? other ?? '')
      return addDays(startOfWeek(today), 7 + ((weekday + 6) % 7))
    }) ??
    scanner.first(RE_DATE_LONG, ([, d, month, year]) =>
      resolveDay(Number(d), month === 'setiembre' ? 9 : MONTHS.indexOf(month ?? '') + 1, year ? Number(year) : null, today),
    ) ??
    scanner.first(RE_DATE_SHORT, ([, d, month = '']) =>
      resolveDay(Number(d), MONTHS_SHORT.findIndex((m) => new RegExp(`^${m}$`).test(month)) + 1, null, today),
    ) ??
    scanner.first(RE_DATE_NUMERIC, ([, d, m, y]) => resolveDay(Number(d), Number(m), y ? Number(y) : null, today)) ??
    scanner.first(RE_WEEKDAY_NUMBER, ([, name = '', d]) => resolveDayOfMonth(Number(d), today, WEEKDAYS.indexOf(name))) ??
    scanner.first(RE_DAY_OF_MONTH, ([, d, before, bare]) => resolveDayOfMonth(Number(d ?? before ?? bare), today))

  const hour = span ? span.start : scanner.first(RE_TIME, (match) => resolveHour(match.slice(1), part?.key))
  const time = hour ? { ...hour, loose: hour.loose && !RE_BYGONE.test(scanner.normalized.text) } : (part?.said ?? null)
  const namedDay = scanner.first(RE_DAY_WORD, ([, value]) => (value ? dayWord(value, today) : null))
  const weekday = scanner.first(RE_WEEKDAY, ([, name = '']) => nextWeekday(name, today))

  const found = { placePhrase, here, explicit, pending, offsetDate: offset.date, span, until, duration, date, period, part, time, namedDay, weekday }
  const hasOpening = asked.some((reminder) => reminder.opens)
  // La petición que abre la frase es una muletilla: lo que queda empieza la tarea, en mayúscula y sin sus signos.
  const clean = (original: string, spans: readonly Span[]) => {
    const title = cleanTitle(original, spans)
    if (!hasOpening) return title
    return capitalize(isRequestQuestion(original) ? unwrapQuestion(title) : title)
  }
  return assemble(input, now, scanner, found, clean, known)
}

/**
 * Extrae fecha, hora y avisos de lo escrito, en el idioma de la app. Si no queda título, lo deja
 * literal. `places`: lugares guardados ("al llegar a la universidad"); `null` = la plataforma no
 * tiene avisos por lugar (la PWA): esas frases se dejan como están.
 */
export function parseTask(input: string, now: number, places: readonly Place[] | null = []): ParsedTask {
  if (language() !== 'en') return parseTaskEs(input, now, places)
  return english ? english.parseTaskEn(input, now, places) : literal(input)
}

/**
 * Igual que `parseTask`, pero para texto dictado: aunque no traiga fecha ni hora, se limpian
 * las muletillas ("Bueno, recuérdame…") y la puntuación que añade la transcripción, y el
 * título empieza siempre en mayúscula. Si la pregunta dictada era una petición ("¿puedes
 * recordarme…?"), sus signos no son parte de la tarea; se mira la frase original porque el
 * analizador puede haberse llevado ya la petición junto con la hora del aviso.
 */
export function parseSpoken(input: string, now: number, places: readonly Place[] | null = []): ParsedTask {
  if (language() === 'en') return english ? english.parseSpokenEn(input, now, places) : literal(input)
  const text = input.trim()
  const parsed = parseTaskEs(text, now, places)
  const title = parsed.label !== null ? parsed.title : cleanTitle(parsed.title, []) || parsed.title
  return { ...parsed, title: capitalize(isRequestQuestion(text) ? unwrapQuestion(title) : title) }
}
