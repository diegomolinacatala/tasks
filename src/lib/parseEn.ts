import type { IsoDate, Place } from '../types'
import { addDays, isoOfInstant, startOfWeek } from './date'
import { ENGLISH_NUMBERS, normalizeText } from './normalize'
import type { Groups, ParsedTask, RemindWhen, ReminderGrammar, SaidHour, WhenPiece } from './parseCore'
import { Scanner, askedReminders, assemble, chainedReminders, durationMinutes, groupCount, partHour, piece, readOffset, shareHour, word } from './parseCore'
import type { DayRange } from './period'
import { between, dayOnOrAfter, daysRange, nextWeek, onOrAfter, thisMonth, thisWeek, weekendOf } from './period'
import { readHerePhrase, readPlacePhrase, savedNames } from './placePhrase'
import type { Span, TitleRules } from './title'
import { capitalize, cleanTitle, isRequestQuestion, unwrapQuestion } from './title'
import { resolveDay, resolveDayOfMonth } from './when'
import {
  AMOUNT_SOURCE_EN,
  MONTH_SOURCE,
  NOT_FRACTION_EN,
  PART_OF_DAY_EN,
  TIME_SOURCE_EN,
  WEEKDAY_SOURCE,
  amountOfEn,
  monthNumber,
  resolveHourEn,
  weekdayIndex,
} from './whenEn'

/**
 * El analizador en inglés: lo mismo que `parse.ts` entiende en español ("call mom tomorrow at 5pm",
 * "dentist on Oct 15 for an hour, remind me 30 minutes before", "when I get to Walmart"), sobre el
 * mismo motor (`parseCore.ts`). Las fechas numéricas van como en Estados Unidos: mes/día.
 */

const DAY_MINUTES = 24 * 60
const TIME_GROUPS = groupCount(TIME_SOURCE_EN)
const AMOUNT_GROUPS = groupCount(AMOUNT_SOURCE_EN)
const WD = WEEKDAY_SOURCE
const ORDINAL = '(?:st|nd|rd|th)?'
/**
 * Lo que va delante de un día y se va con él del título: "report **due** friday", "submit **before**
 * monday" (el límite es ese día). "For" no: en "buy wine for friday dinner" es de la cena.
 */
const DAY_LEAD = '(?:due )?(?:on |by |before |from |starting (?:on |from )?)?'
/** "Monday's meeting", "today's news": de ese día es la reunión, no la tarea. */
const NOT_OWNER = "(?!'s)"

/** "remind me", "can you remind me", "and alert me", "with a reminder": introduce un recordatorio. */
const REMIND_VERB =
  '(?:and |, ?)?(?:also )?(?:please )?(?:(?:can|could|would|will) you )?(?:please )?' +
  '(?:remind me|alert me|notify me|ping me|let me know|set (?:a |an )?(?:reminder|alert|alarm)|with (?:a |an )?(?:reminder|alert))' +
  '(?: about it| about that| of it)?'

/** "in 30 minutes". Sin la petición: "remind me in 10 minutes to call Ana" deja "remind me to…", que el título limpia. */
const RE_OFFSET = word(`in (?:${AMOUNT_SOURCE_EN})`)
const DAY_WORD = '(?:the )?day after tomorrow|tomorrow|tmrw|tmr|today'
const ON = '(?:for |on |of )?'
/** "Monday 28" sí; en "monday 9:00", "monday 5pm" o "monday 2 hours" ese número no es el día. */
const DAY_NUMBER = `(\\d{1,2})${ORDINAL}(?! ?(?::|\\.\\d|am|pm|a\\.m|p\\.m|o'clock|h(?![a-z])|minutes?|mins?|hours?|hrs?|days?|weeks?))`

const dayWord = (value: string, today: IsoDate) => addDays(today, value === 'today' ? 0 : value.endsWith('after tomorrow') ? 2 : 1)
/** El próximo día con ese nombre; si es el de hoy, el de la semana que viene. */
const nextWeekday = (name: string, today: IsoDate) => onOrAfter(addDays(today, 1), weekdayIndex(name))
const onDate = (date: IsoDate | null): RemindWhen | null => (date ? { date } : null)

/** Lo que se puede decir al pedir un aviso, en cualquier orden: un día (o cuántos antes del de la tarea), una hora y una franja. */
const REMIND_PIECES: readonly (readonly WhenPiece[])[] = [
  [
    { regex: piece(`${ON}(${DAY_WORD})`), read: ([, day = ''], today) => ({ date: dayWord(day, today) }) },
    { regex: piece('(tonight)|this (morning|afternoon|evening)'), read: ([, tonight, part], today) => ({ date: today, part: tonight ?? part }) },
    {
      regex: piece(`${ON}(?:this coming |this |next |coming )?(${WD})(?:,? (?:the )?${DAY_NUMBER})?`),
      read: ([, name = '', day], today) => onDate((day ? resolveDayOfMonth(Number(day), today, weekdayIndex(name)) : null) ?? nextWeekday(name, today)),
    },
    { regex: piece(`${ON}(${MONTH_SOURCE})\\.? (?:the )?(\\d{1,2})${ORDINAL}`), read: ([, month = '', day], today) => onDate(resolveDay(Number(day), monthNumber(month), null, today)) },
    { regex: piece(`${ON}(?:the )?(\\d{1,2})${ORDINAL} (?:of )?(${MONTH_SOURCE})`), read: ([, day, month = ''], today) => onDate(resolveDay(Number(day), monthNumber(month), null, today)) },
    { regex: piece(`${ON}(\\d{1,2})/(\\d{1,2})`), read: ([, month, day], today) => onDate(resolveDay(Number(day), Number(month), null, today)) },
    { regex: piece(`${ON}the (\\d{1,2})(?:st|nd|rd|th)`), read: ([, day], today) => onDate(resolveDayOfMonth(Number(day), today)) },
    { regex: piece('in (\\d{1,2}|an?) (day|week)s?'), read: ([, count = '', unit], today) => ({ date: addDays(today, (Number(count) || 1) * (unit === 'day' ? 1 : 7)) }) },
    { regex: piece('(?:on )?(?:that (?:same )?day|the same day)'), read: () => ({ daysBefore: 0 }) },
    { regex: piece('that (?:same )?(morning|afternoon|evening|night)'), read: ([, part]) => ({ daysBefore: 0, part }) },
    { regex: piece('(?:the|a|1) day before'), read: () => ({ daysBefore: 1 }) },
    { regex: piece('(\\d{1,2}) days before|(a|1|2|3) weeks? before'), read: ([, days, weeks]) => ({ daysBefore: days ? Number(days) : (Number(weeks) || 1) * 7 }) },
    { regex: piece('the (?:night|evening) before'), read: () => ({ daysBefore: 1, part: 'night' }) },
  ],
  [{ regex: piece(TIME_SOURCE_EN), read: ([, ...time]) => (resolveHourEn(time) ? { time } : null) }],
  [
    {
      regex: piece(`in the (morning|afternoon|evening)|at (night|noon|midday|midnight)|(first thing)(?: in the morning)?|(?<=(?:${DAY_WORD}|${WD}) )(morning|afternoon|evening|night)`),
      read: ([, inThe, at, first, afterDay]) => ({ part: inThe ?? at ?? first ?? afterDay }),
    },
  ],
]

const REMINDERS: ReminderGrammar = {
  request: word(`${REMIND_VERB}(?: again| also)?`),
  opening: /^[^a-z0-9]*(?:(?:ok(?:ay)?|hey(?: siri)?|hi|so|well|um+|uh+|oh|alright|all right|please)[^a-z0-9]+)*$/,
  daysBefore: word('(?:the|a|1) day before|\\d{1,2} days before|(?:a|1|2|3) weeks? before|the (?:night|evening) before'),
  chain: word('and(?: again| also)?'),
  closing: /^(?: ?[,.;:?!)]| (?:and|to|that|about) |$)/,
  connector: /^,? (?:to(?= [a-z])|that|about)(?![a-z0-9])/,
  pieces: REMIND_PIECES,
  hour: ({ time, part = '' }) => (time ? resolveHourEn(time, part) : partHour(PART_OF_DAY_EN[part], part === 'midnight')),
}

const RE_REMIND_BEFORE = word(
  `(?:${REMIND_VERB} )?(?:(?:${AMOUNT_SOURCE_EN})|the (day)) (?:before|beforehand|earlier|early|ahead|in advance|prior)`,
)
const RE_REMIND_ON_TIME = word(`${REMIND_VERB} (?:on time|at the time|when it starts|right when it starts)`)
const RE_NEXT_WEEK_DAY = word(`${DAY_LEAD}(${WD})(?: of)? next week|next week,? (?:on )?(${WD})`)
/** "next week" sin día: toda la semana, de su lunes a su domingo. Con un día ("friday next week"), ese día. */
const RE_PERIOD_NEXT_WEEK = word(`(?:sometime |some time |during |at some point )?(?<!(?:${WD})(?: of)? )next week${NOT_OWNER}(?!,? (?:on )?(?:${WD}))`)
/** "this week", "sometime this week", "by the end of the week": de hoy al domingo. */
const RE_PERIOD_WEEK = word(
  `(?:(?:sometime |some time |at some point |anytime |any time |during )?this week|(?:by )?(?:the )?end of (?:the |this )?week)${NOT_OWNER}`,
)
/** "this weekend", "over the weekend": sábado y domingo (o desde hoy, si ya es fin de semana). "Next weekend", el siguiente. */
const RE_PERIOD_WEEKEND = word(`(?:this |on the |over the |this coming |the )?(next )?weekend${NOT_OWNER}`)
/** "this month", "by the end of the month": de hoy a su último día. */
const RE_PERIOD_MONTH = word(`(?:(?:sometime |some time |during )?this month|(?:by )?(?:the )?end of (?:the |this )?month)${NOT_OWNER}`)
/** "until friday", "by friday", "till tomorrow", "until the 15th", "until Oct 15". */
const RE_PERIOD_UNTIL = word(
  `(?:until|till|til|by) (?:(next )?(${WD})|(tomorrow|the day after tomorrow)|(?:the )?(\\d{1,2})(?:st|nd|rd|th)|(${MONTH_SOURCE})\\.? (?:the )?(\\d{1,2})${ORDINAL})`,
)
const TO = '(?: ?[-–—] ?| (?:to|until|till|through|thru) )'
/**
 * "between monday and wednesday", "from tuesday to thursday", "trip friday to sunday", "off work thu-fri". "Monday to
 * Friday" es una rutina y "move the dentist monday to tuesday", cambiarla de día.
 */
const RE_PERIOD_RANGE = word(
  `between (${WD}) and (${WD})|from (${WD})${TO}(${WD})` +
    `|(?<!(?:next|last|(?:mov|chang|switch|push|shift|reschedul|postpon)[a-z]*(?: [a-z]+){0,4}) )(${WD})${TO}(${WD})`,
)
const MONTH_DAY = `(?:(?:${WD}),? )?(${MONTH_SOURCE})\\.? (?:the )?(\\d{1,2})${ORDINAL}`
const NEXT_DAY = `(?:(?:${WD}),? )?(?:(${MONTH_SOURCE})\\.? )?(?:the )?${DAY_NUMBER}`
const TOLD_DAY = `(?:(?:${WD}),? (?:the )?${DAY_NUMBER}|(?:the )?(\\d{1,2})(?:st|nd|rd|th))`
/** "from Dec 20 to Dec 27", "March 3-5", "between Dec 20 and 27", "5-9 March", "from the 5th to the 9th". */
const RE_PERIOD_DATES = word(
  `(?:from )?${MONTH_DAY}${TO}${NEXT_DAY}|between ${MONTH_DAY} and ${NEXT_DAY}` +
    `|(?:from )?(?:the )?(\\d{1,2})${ORDINAL}${TO}(?:the )?(\\d{1,2})${ORDINAL} (?:of )?(${MONTH_SOURCE})|from ${TOLD_DAY}${TO}${TOLD_DAY}`,
)
const RE_DATE_MONTH_FIRST = word(`${DAY_LEAD}(${MONTH_SOURCE})\\.? (?:the )?(\\d{1,2})${ORDINAL}(?:,? (\\d{4}))?`)
const RE_DATE_DAY_FIRST = word(`${DAY_LEAD}(?:the )?(\\d{1,2})${ORDINAL} (?:of )?(${MONTH_SOURCE})\\.?(?:,? (\\d{4}))?`)
/** Mes/día, como se escribe en Estados Unidos: "10/15", "10/15/2027". */
const RE_DATE_NUMERIC = word(`${DAY_LEAD}${NOT_FRACTION_EN}(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?`)
const RE_WEEKDAY_NUMBER = word(`${DAY_LEAD}(${WD}),? (?:the )?${DAY_NUMBER}`)
/** Lo que se cuenta con un ordinal: "clean the 5th floor" no es para el día 5. */
const COUNTED =
  'floor|grade|ave(?:nue)?|st(?:reet)?|district|edition|chapter|season|episode|anniversary|birthday|bday|time|place|gear|row|lap|round' +
  '|version|draft|century|week|month|year|quarter|page|item|door|exit|stop|house|step|one|attempt|part|act|lesson|unit|volume|book|movie' +
  '|film|game|race|half|hole|level|amendment|wave|hour|inning|grader|graders|class|installment|payment|dose|day'
/** "on the 22nd", "by the 5th", "the 15th". Un número suelto ("the 5") no es un día. */
const RE_DAY_OF_MONTH = word(
  `(?:(?:due )?(?:on|by|before|from|starting) the (\\d{1,2})${ORDINAL}|(?:due )?the (\\d{1,2})(?:st|nd|rd|th))(?! (?:${COUNTED})(?![a-z]))`,
)
/** "for an hour", "lasting 45 minutes", "that lasts half an hour". */
const RE_DURATION = word(`(?:for|lasting|that lasts|which lasts|lasts) (?:about |around )?(?:${AMOUNT_SOURCE_EN})`)
/** "a 2-hour meeting", "30-minute call", "an hour-long class": el rato como adjetivo. */
const RE_DURATION_ADJ = word(
  '(?:an? )?(\\d{1,3}(?:\\.\\d)?)-(minute|min|hour|hr)s?(?:-long)?|an? (\\d{1,3}(?:\\.\\d)?) (minute|min|hour|hr)s?(?:[- ]long)?(?= [a-z])|an (hour)[- ]long',
)
/** "from 5 to 7", "between 9 and 11", "5-7pm", "9am to 5pm": a qué hora empieza y a cuál acaba. */
const RE_SPAN = word(
  // "From 5 to 9 march" son días.
  `(from |between )?${TIME_SOURCE_EN} ?(to|till|until|til|through|-|–|and) ?${TIME_SOURCE_EN}(?! (?:of )?(?:${MONTH_SOURCE})(?![a-z]))`,
)
/** "until 7", "till 7:30pm": la hora de acabar; la de empezar es la de la tarea. */
const RE_UNTIL = word(`(?:until|till|til|up to) ${TIME_SOURCE_EN}`)
const RE_TIME = word(TIME_SOURCE_EN)
/**
 * "this morning", "tonight", "at noon". "In the morning" y "at night" detrás de una hora son de la
 * hora ("at 7 in the morning"), que los lleva consigo.
 */
const AFTER_TIME = "(?<!\\d |\\d[ap]m |\\d [ap]m |\\d[ap]\\.m\\. |\\d [ap]\\.m\\. |o'clock )"
const RE_PART = word(
  `(?:(this) (morning|afternoon|evening)|${AFTER_TIME}in the (morning|afternoon|evening)|(tonight)|${AFTER_TIME}(?:at|around) (night)` +
    // "tomorrow morning", "friday night": la franja va detrás del día, que se lee aparte.
    `|(?<=(?:today|tomorrow|tmrw|tmr|${WD}) )(morning|afternoon|evening|night))${NOT_OWNER}`,
)
/** Un momento del día, no una franja: puede ir con ella ("tonight at midnight", "first thing monday morning"). */
const RE_MOMENT = word('(?:at|around|by) (noon|midday|midnight)|(first thing)(?: in the morning)?')
/** "I had to call Ana today at 9": se cuenta en pasado, así que esa hora no es la de la noche. */
const RE_BYGONE = /(?<![a-z])(?:had|was supposed|were supposed) to(?![a-z])/
const RE_DAY_WORD = word(`(?:due |before |from |starting )?(${DAY_WORD})${NOT_OWNER}`)
/** "Last friday" ya fue: no es el que viene. */
const RE_WEEKDAY = word(`(?<!(?:last|past) )${DAY_LEAD}(?:this coming |this |next |coming )?(${WD})${NOT_OWNER}`)

/** Una hora dentro de un tramo ("from 5 to 7"): el tramo ya dice que son horas, como si llevara "at". */
const spanHour = (groups: Groups, hint?: string) => resolveHourEn(['at ', ...groups.slice(1)], hint)

/** La franja de un tramo dicha aparte: "tonight from 10 to 2" acaba de noche; "in the morning from 10 to 1", no. */
const endHint = (hint: string | undefined) => (hint === 'morning' ? undefined : hint)

/** "From 10 to 12 at night" va hacia delante: esas 12 son las de después. */
const isBefore = (start: SaidHour, end: SaidHour) => !start.overnight && (end.overnight || start.time < end.time)

/** La franja dicha al final del tramo ("from 9 to 11 at night", "5-7pm") puede valer para el inicio. */
function spanHint(groups: Groups): string | undefined {
  const [, , , , meridiem, , part, night] = groups
  if (part ?? night) return part ?? night
  if (meridiem) return meridiem.startsWith('p') ? 'evening' : 'morning'
  return undefined
}

const durationAmount = (groups: Groups) => durationMinutes(amountOfEn(groups))

function adjectiveDuration([, number, unit, spaced, spacedUnit, hourLong]: Groups): number | null {
  if (hourLong) return 60
  const amount = Number(number ?? spaced)
  const per = (unit ?? spacedUnit ?? '').startsWith('h') ? 60 : 1
  return durationMinutes(amount * per)
}

// ── Lugares ──────────────────────────────────────────────────────────────

/** Palabras que no pueden abrir ni continuar un nombre de lugar sin guardar. */
const STOP =
  '(?:to|that|and|at|for|by|with|on|in|before|after|today|tomorrow|tonight|the|my|a|an|remind|me|i|so|then|from|of|is|it|please|here)(?![a-z0-9])'

/** "when I move", "once I move away", "when I leave here", "when I head out": de donde se está, sin lugar guardado. */
const HERE_EN =
  "(?:(?:move(?: away| on| off)?|start moving|get moving|get going|head out|walk away|go away|wander off|am on the move|'m on the move)(?: from here)?" +
  // "head out of the office", "move to Madrid", "move away from the office", "move house": eso va con un
  // sitio (o es una mudanza), no es "de aquí". Las colas opcionales van también aquí: si el motor
  // retrocede a "move" a secas, no puede colarse con " away from…".
  '(?! (?:away|on|off|out|house|home|of|to|into|in|at|from|the|my|a|an)(?![a-z0-9]))' +
  '|leave (?:here|this place|this spot)|get away from here)'
/** "more than 20 meters", "about 100 m". */
const HERE_RADIUS_EN = '(?: (?:more than |over |about |by |some )?(\\d+) ?(?:m|meters?|metres?)(?![a-z0-9]))?'

/** Expresión de "when I move": el radio, si se dice, va en el primer grupo (`readHerePhrase`). */
const RE_HERE = new RegExp(`(?<![a-z0-9])(?:${REMIND_VERB} )?(?:when|once|as soon as|whenever|after|if) (?:i |i'm |i am )?${HERE_EN}${HERE_RADIUS_EN}`, 'g')
const GENERIC = `(?!${STOP})[a-z0-9]+(?: (?!${STOP})[a-z0-9]+){0,3}`
/** Tras el lugar: "…Walmart to buy milk". */
const CONNECTOR = /^ (?:and )?to(?= [a-z])/
const ARRIVE = "get to|get back to|get back(?= home)|get(?= home)|arrive at|arrive in|arrive|reach|pass by|pass|go by|go past|go to|at|near|in"
const LEAVE = 'leave|leaving|left|get out of|head out of|walk out of|step out of|exit'

/** "when I get to Walmart", "remind me when I'm at the office", "when I leave home". */
function placePhraseRegex(places: readonly Place[]): RegExp {
  const names = savedNames(places)
  const target = names.length ? `(?:(${names.join('|')})|(${GENERIC}))` : `(?:()(${GENERIC}))`
  return new RegExp(
    `(?<![a-z0-9])(?:${REMIND_VERB} )?(?:when|once|as soon as|whenever|after) (?:i |i'm |i am )?(?:(${ARRIVE})|(${LEAVE})) ` +
      `(?:(the|my) )?${target}(?![a-z0-9])`,
    'g',
  )
}

// ── Título ───────────────────────────────────────────────────────────────

const LEADING = new RegExp(
  `^(?:${[
    'ok(?:ay)?',
    'hey(?: siri)?',
    'hi',
    'so',
    'well',
    'um+',
    'uh+',
    'oh',
    'alright',
    'all right',
    'please',
    '(?:(?:can|could|would|will) you )?(?:please )?remind me (?:to|that|about|of)',
    '(?:(?:can|could|would|will) you )?(?:please )?remind me',
    "(?:don't|do not) (?:let me )?forget (?:to|that|about)",
    '(?:i )?(?:need|have|got|ought) to',
    "i've got to",
    "i(?:'ve)? gotta",
    'gotta',
    'i (?:must|should)',
    'must',
    'should',
    'i want to',
    "i'd like to",
    'i would like to',
    "i'm (?:going to|gonna)",
    'i am going to',
    "i'll",
    'i will',
    'make sure (?:to|that|i)',
    "let's",
    'let me',
    '(?:(?:can|could|would|will) you )?(?:please )?(?:add|create|make)(?: a)?(?: new)? task(?: to| for)?',
    'new task(?: to| for)?',
    '(?:add|note|write down|put down)(?: that)?',
    "(?:i have|i've got|i got|there's|there is) (?:a|an|the|my)",
    // "go to the post office to mail a package": lo que cuenta es lo que se va a hacer.
    '(?:go|going|head|heading) to (?:the )?[a-z]+(?: [a-z]+)? to(?= [a-z]+)',
    '(?:go|going|head|heading) to(?: a| an| the| my)?',
    '(?:attend|attending) (?:a|an|the)',
  ].join('|')})[,.:;]?\\s+`,
)

export const ENGLISH_TITLE: TitleRules = {
  leading: LEADING,
  // Al final también la petición que se queda sola: "call Ana, remind me in 10 minutes" → "call Ana".
  // "in", "on" y "of" no se quitan del final: son de la tarea ("check in", "log on").
  connectors: /^(?:(?:and|to|at|on|by|for|of|in|,)\s+)+|(?:\s+(?:and|to|at|by|for|the|,|remind me|alert me))+$/i,
  /** "Can you remind me to call Ana?": pregunta entera, con lo de dentro aparte. */
  question: /^\s*([^?!]+?)\s*[?!]+$/,
}

const cleanTitleEn = (original: string, spans: readonly Span[]) => cleanTitle(original, spans, ENGLISH_TITLE)

// ── Plazos ───────────────────────────────────────────────────────────────

/**
 * El plazo que dice la frase ("this week", "until friday", "between monday and wednesday"), si lo dice.
 * Va antes que los días sueltos: "until Oct 15" no es el 15 con "until" en el título.
 */
function readPeriodEn(scanner: Scanner, today: IsoDate, now: number): DayRange | null {
  const upcoming = (name: string) => onOrAfter(today, weekdayIndex(name))
  const after = (name: string) => addDays(today, (weekdayIndex(name) - new Date(now).getDay() + 7) % 7 || 7)
  const said = (day?: string, month?: string) => ({ day: Number(day), month: month ? monthNumber(month) : undefined })
  return (
    scanner.first(RE_PERIOD_DATES, ([, ...groups]) => {
      const [fromMonth, from, toMonth, to] = groups[0] ? groups : groups.slice(4)
      if (from) return daysRange(today, said(from, fromMonth), said(to, toMonth ?? (Number(to) > Number(from) ? fromMonth : undefined)))
      const [first, last, month, weekdayFrom, ordinalFrom, weekdayTo, ordinalTo] = groups.slice(8)
      return daysRange(today, said(first ?? weekdayFrom ?? ordinalFrom), said(last ?? weekdayTo ?? ordinalTo, month))
    }) ??
    scanner.first(RE_PERIOD_RANGE, ([, ...groups]) => {
      const [from = '', to = ''] = groups.filter(Boolean)
      const start = upcoming(from)
      return between(start, onOrAfter(start, weekdayIndex(to)))
    }) ??
    scanner.first(RE_PERIOD_UNTIL, ([, next, name, word, d, month, dayOfMonth]): DayRange | null => {
      const end = name
        ? next
          ? after(name)
          : upcoming(name)
        : word
          ? addDays(today, word === 'tomorrow' ? 1 : 2)
          : month
            ? dayOnOrAfter(today, Number(dayOfMonth), monthNumber(month))
            : dayOnOrAfter(today, Number(d))
      return end ? { start: today, end, kind: 'until' } : null
    }) ??
    scanner.first(RE_PERIOD_NEXT_WEEK, () => nextWeek(today)) ??
    scanner.first(RE_PERIOD_WEEK, () => thisWeek(today)) ??
    scanner.first(RE_PERIOD_WEEKEND, ([, next]) => weekendOf(today, Boolean(next))) ??
    scanner.first(RE_PERIOD_MONTH, () => thisMonth(today))
  )
}

// ── Analizador ───────────────────────────────────────────────────────────

/** Extrae fecha, hora y avisos de un texto en inglés. Si no queda título, lo deja literal. */
export function parseTaskEn(input: string, now: number, places: readonly Place[] | null): ParsedTask {
  const today = isoOfInstant(now)
  const scanner = new Scanner(normalizeText(input, ENGLISH_NUMBERS))

  // El lugar va primero: se lleva la petición que lo acompaña ("remind me when I get to…").
  const known = places ?? []
  // "When I leave here" no es un lugar llamado Here: se mira antes que los lugares.
  const here =
    places === null
      ? null
      : scanner.firstSized(RE_HERE, (match) => {
          const phrase = readHerePhrase(match, scanner.normalized, CONNECTOR)
          return { value: phrase, length: phrase.length }
        })
  const placePhrase =
    places === null
      ? null
      : scanner.firstSized(placePhraseRegex(known), (match) => {
          const phrase = readPlacePhrase(match, scanner.normalized, input, known, CONNECTOR)
          return { value: phrase, length: phrase.length }
        })

  // Los recordatorios van antes que la hora: "remind me at 4" no es la hora de la tarea.
  const firstReminder = scanner.ends.length
  const asked = askedReminders(scanner, today, REMINDERS)
  const offset = readOffset(
    scanner.first(RE_OFFSET, (match) => amountOfEn(match.slice(1))),
    now,
    DAY_MINUTES,
  )
  const explicit = offset.reminder ? [offset.reminder] : []
  const before = scanner.all(RE_REMIND_BEFORE, (match) => (match[AMOUNT_GROUPS + 1] ? DAY_MINUTES : amountOfEn(match.slice(1))))
  explicit.push(...before.map((minutes) => ({ kind: 'before' as const, minutes: Math.round(minutes) })))
  if (scanner.first(RE_REMIND_ON_TIME, () => true)) explicit.push({ kind: 'before', minutes: 0 })
  const pending = shareHour([...asked, ...chainedReminders(scanner, today, REMINDERS, firstReminder)])

  // La franja va antes que las horas, porque las decide: "tonight at 9", "tonight from 10 to 2".
  const moment = scanner.first(RE_MOMENT, ([, clock, first]) => partHour(PART_OF_DAY_EN[clock ?? (first ? 'first thing' : '')], clock === 'midnight'))
  const part = scanner.first(RE_PART, ([, thisOne, thisName, inThe, tonight, night, afterDay]) => {
    const key = thisName ?? inThe ?? tonight ?? night ?? afterDay ?? ''
    return { key, said: partHour(PART_OF_DAY_EN[key]), today: Boolean(thisOne ?? tonight) }
  })

  // Cuánto dura, después de los avisos ("an hour before" es un aviso) y antes de la hora.
  const span = scanner.first(RE_SPAN, (match) => {
    const prefix = match[1]
    const from = match.slice(2, 2 + TIME_GROUPS)
    const connector = match[2 + TIME_GROUPS]
    const to = match.slice(3 + TIME_GROUPS, 3 + 2 * TIME_GROUPS)
    if (connector === 'and' && prefix !== 'between ') return null
    // "5 to 7" son horas si el tramo empieza por "from" o si alguna ya se lee como hora ("7pm").
    const marked = Boolean(prefix) || resolveHourEn(from) !== null || resolveHourEn(to) !== null
    if (!marked) return null
    const end = spanHour(to, endHint(part?.key))
    // "from 9 to 11 at night" empieza a las 21:00; "from 10 to 2pm", a las 10:00: la franja del
    // final solo pasa al inicio si el tramo sigue yendo hacia delante.
    const hint = spanHint(to)
    const hinted = hint && !from[4] ? spanHour(from, hint) : null
    const start = hinted && end && isBefore(hinted, end) ? hinted : spanHour(from, part?.key)
    return start && end ? { start, end } : null
  })
  const until = span ? null : scanner.first(RE_UNTIL, (match) => spanHour(match.slice(1), endHint(part?.key)))
  const duration =
    scanner.first(RE_DURATION, (match) => durationAmount(match.slice(1))) ?? scanner.first(RE_DURATION_ADJ, adjectiveDuration)

  const period = readPeriodEn(scanner, today, now)
  const date =
    scanner.first(RE_NEXT_WEEK_DAY, ([, name, other]) => {
      const weekday = weekdayIndex(name ?? other ?? '')
      return addDays(startOfWeek(today), 7 + ((weekday + 6) % 7))
    }) ??
    scanner.first(RE_DATE_MONTH_FIRST, ([, month = '', d, year]) => resolveDay(Number(d), monthNumber(month), year ? Number(year) : null, today)) ??
    scanner.first(RE_DATE_DAY_FIRST, ([, d, month = '', year]) => resolveDay(Number(d), monthNumber(month), year ? Number(year) : null, today)) ??
    scanner.first(RE_DATE_NUMERIC, ([, m, d, y]) => resolveDay(Number(d), Number(m), y ? Number(y) : null, today)) ??
    scanner.first(RE_WEEKDAY_NUMBER, ([, name = '', d]) => resolveDayOfMonth(Number(d), today, weekdayIndex(name))) ??
    scanner.first(RE_DAY_OF_MONTH, ([, d, bare]) => resolveDayOfMonth(Number(d ?? bare), today))

  const hour = span ? span.start : scanner.first(RE_TIME, (match) => resolveHourEn(match.slice(1), part?.key))
  const time = hour ? { ...hour, loose: hour.loose && !RE_BYGONE.test(scanner.normalized.text) } : (moment ?? part?.said ?? null)
  const namedDay = scanner.first(RE_DAY_WORD, ([, value = '']) => dayWord(value, today))
  const weekday = scanner.first(RE_WEEKDAY, ([, name = '']) => nextWeekday(name, today))

  const found = { placePhrase, here, explicit, pending, offsetDate: offset.date, span, until, duration, date, period, part, time, namedDay, weekday }
  const hasOpening = asked.some((reminder) => reminder.opens)
  // La petición que abre la frase es una muletilla: lo que queda empieza la tarea, en mayúscula y sin sus signos.
  const clean = (original: string, spans: readonly Span[]) => {
    const title = cleanTitleEn(original, spans)
    if (!hasOpening) return title
    return capitalize(isRequestQuestion(original, ENGLISH_TITLE) ? unwrapQuestion(title, ENGLISH_TITLE) : title)
  }
  return assemble(input, now, scanner, found, clean, known)
}

/** Como `parseSpoken` en español: muletillas fuera, mayúscula inicial y sin los signos de una petición. */
export function parseSpokenEn(input: string, now: number, places: readonly Place[] | null): ParsedTask {
  const text = input.trim()
  const parsed = parseTaskEn(text, now, places)
  const title = parsed.label !== null ? parsed.title : cleanTitleEn(parsed.title, []) || parsed.title
  return { ...parsed, title: capitalize(isRequestQuestion(text, ENGLISH_TITLE) ? unwrapQuestion(title, ENGLISH_TITLE) : title) }
}
