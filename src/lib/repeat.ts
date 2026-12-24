import type { IsoTime } from '../types'
import { isoOfInstant, shortTime, timeOfInstant } from './date'
import type { Language } from './i18n'
import { language } from './i18n'
import type { NumberWords } from './normalize'
import { ENGLISH_NUMBERS, SPANISH_NUMBERS, normalizeText, originalSpan } from './normalize'
import { parseSpoken } from './parse'
import { word } from './parseCore'
import { ALL_DAYS, WEEKEND, WORKDAYS, cleanDays, daysLabel, isoWeekday } from './routines'
import type { Span } from './title'
import { capitalize } from './title'
import { PART_OF_DAY } from './when'
import { PART_OF_DAY_EN } from './whenEn'

/**
 * "Tomar creatina todos los días a las 10", "gimnasio los lunes y jueves", "regar entre semana":
 * lo que se repite no es una tarea, es una rutina. Se reconoce la frase de repetición, se quita del
 * texto y lo que queda se analiza como siempre para sacar la hora. "El lunes" es un día; "los
 * lunes", todos. En inglés, igual: "every day at 10", "on mondays and thursdays", "weekdays".
 */

export interface RoutineDraft {
  title: string
  days: number[]
  time: IsoTime | null
  /** `Cada día · 10:00`. */
  label: string
}

/** Una frase de repetición. El grupo `part` es la franja, si la dice: "cada **noche**", "los viernes **noche**". */
interface Pattern {
  regex: RegExp
  /** Vacío en "cada semana": el día lo pone lo que se diga además ("el martes") o, si nada, hoy. */
  days: (match: RegExpExecArray) => readonly number[]
}

/** Los días que nombra el texto, de 1 (lunes) a 7 (domingo). */
const namedDays = (text: string, numbers: Readonly<Record<string, number>>) =>
  text.split(/[^a-z]+/).flatMap((name) => (numbers[name] ? [numbers[name]] : []))

/** "De lunes a jueves y sábados": del primero al segundo, dando la vuelta a la semana si hace falta, y los demás que nombre. */
function rangeDays(text: string, numbers: Readonly<Record<string, number>>): number[] {
  const named = namedDays(text, numbers)
  const [from = 1, to = from] = named
  const length = ((to - from + 7) % 7) + 1
  return [...Array.from({ length }, (_, index) => ((from - 1 + index) % 7) + 1), ...named]
}

const WEEKDAY_NUMBER: Record<string, number> = {
  lunes: 1,
  martes: 2,
  miercoles: 3,
  jueves: 4,
  viernes: 5,
  sabado: 6,
  sabados: 6,
  domingo: 7,
  domingos: 7,
}
const DAY_NAME = '(?:lunes|martes|miercoles|jueves|viernes|sabados?|domingos?)'
/** "los lunes **y jueves**", "cada lunes **y cada viernes**". */
const NEXT_DAY = `(?:, ?| y | e )(?:cada |todos los |los )?${DAY_NAME}`
/** "los viernes **noche**". En "los viernes noche de pelis" no es la hora: es lo que se hace. */
const DAY_PART = '(?: (?<part>manana|tarde|noche)(?! de [a-z]))?'
/** "Del lunes a…" y "el lunes a Domingo" no son una semana que se repite. */
const NO_ARTICLE = '(?<!(?:del|el|al) )'
/**
 * "Cada día 5" es una vez al mes: no lo es ninguna rutina. "Cada día 10 minutos" y "cada día 1 hora", sí: el número
 * cuenta algo (una unidad, un plural o, con uno, cualquier cosa que no sea lo que hay que hacer).
 */
const ONE_THING = '(?!(?:de|del|a|al|por|para|y|e|o|en|con|el|la|los|las|un|una)(?![a-z]))(?![a-z]+[aei]r(?:se|lo|la|los|las|le|les)?(?![a-z]))[a-z]'
const MANY_THINGS = '(?:min|h|km|kg|gr?|ml|cl|l|mil|(?!(?:las|los|es|mas|menos)(?![a-z]))[a-z]+s)(?![a-z])'
const NO_MONTH_DAY = `(?! (?:1(?!\\d)(?! ${ONE_THING})|(?:[2-9]|[12]\\d|3[01])(?!\\d)(?! ?${MANY_THINGS})))`

const WEEKDAY_NUMBER_EN: Record<string, number> = {
  monday: 1,
  mondays: 1,
  mon: 1,
  tuesday: 2,
  tuesdays: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wednesdays: 3,
  wed: 3,
  thursday: 4,
  thursdays: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fridays: 5,
  fri: 5,
  saturday: 6,
  saturdays: 6,
  sat: 6,
  sunday: 7,
  sundays: 7,
  sun: 7,
}
const DAY_NAME_EN = '(?:mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)'
const NEXT_DAY_EN = `(?:, ?|,? and |,? & )(?:every |each |on )?${DAY_NAME_EN}`
const PART_EN = '(?:morning|afternoon|evening|night)'
/** "every saturday **morning**", "on weekend **mornings**". */
const DAY_PART_EN = `(?: (?<part>${PART_EN})s?)?`
const TO_EN = '(?: (?:to|through|thru) | ?[-–] ?)'
const EVERY_DAY_NAME = `(?:(?:every|each) ${DAY_NAME_EN}|mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays)`

/**
 * Cada patrón con los días que dice. Van de lo más concreto a lo más general: "todos los días laborables" no
 * es "todos los días", y "friday nights" no es "nights".
 */
const PATTERNS: Record<Language, Pattern[]> = {
  es: [
    { regex: word('entre semana|(?:todos )?los dias laborables|cada dia laborable|los laborables'), days: () => WORKDAYS },
    { regex: word('(?:todos )?los fines de semana|cada fin de semana|(?:todos )?los findes|cada finde'), days: () => WEEKEND },
    { regex: word('(?:todas las|cada) (?<part>manana|tarde|noche)s?'), days: () => ALL_DAYS },
    { regex: word('(?:todos los|cada) (?<part>mediodia)s?'), days: () => ALL_DAYS },
    { regex: word(`(?:todos los dias|cada dia)${NO_MONTH_DAY}|a diario|diariamente`), days: () => ALL_DAYS },
    { regex: word('cada semana|todas las semanas|semanalmente|una vez (?:a|por) semana'), days: () => [] },
    // "de martes a jueves", "lunes a viernes". Con artículos ("del lunes al viernes") o a secas ("viaje viernes a
    // domingo") es un plazo: esos días, una vez. A secas solo se repite la semana que empieza en lunes.
    {
      regex: word(`${NO_ARTICLE}(?:de ${DAY_NAME} a ${DAY_NAME}|lunes a (?:jueves|viernes|sabados?|domingos?))(?:${NEXT_DAY})*${DAY_PART}`),
      days: (match) => rangeDays(match[0], WEEKDAY_NUMBER),
    },
    // "cada lunes", "todos los martes", "(la reunión de) los lunes y jueves", "los lunes, miércoles y viernes".
    {
      regex: word(`(?:de )?(?:cada|todos los|los) ${DAY_NAME}(?:${NEXT_DAY})*${DAY_PART}`),
      days: (match) => namedDays(match[0], WEEKDAY_NUMBER),
    },
    // "gimnasio lunes, miércoles y viernes". Dos días sueltos no dicen que se repita: "feria sábado y domingo".
    { regex: word(`${NO_ARTICLE}${DAY_NAME}(?:${NEXT_DAY}){2,}${DAY_PART}`), days: (match) => namedDays(match[0], WEEKDAY_NUMBER) },
  ],
  en: [
    {
      regex: word(
        `(?:(?:every|each|on|all) (?:weekday|work ?day|business day)s?|weekdays|weekday(?= ${PART_EN}s)|from monday (?:to|through|thru) friday)${DAY_PART_EN}`,
      ),
      days: () => WORKDAYS,
    },
    { regex: word(`(?:(?:every|each|on|all) weekends?|weekends|weekend(?= ${PART_EN}s))${DAY_PART_EN}`), days: () => WEEKEND },
    // "monday to thursday", "mon-fri", "every tuesday to thursday". "Trip friday to sunday" es un plazo: solo se repite
    // a secas la semana que empieza en lunes.
    {
      regex: word(
        `(?:${EVERY_DAY_NAME}${TO_EN}${DAY_NAME_EN}|(?<!from )mon(?:day)?${TO_EN}(?:thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?))(?:${NEXT_DAY_EN})*${DAY_PART_EN}`,
      ),
      days: (match) => rangeDays(match[0], WEEKDAY_NUMBER_EN),
    },
    // "every monday", "on mondays and thursdays", "every mon, wed and fri", "friday nights". "On monday" es un día.
    {
      regex: word(
        `(?:(?:every|each) ${DAY_NAME_EN}|(?:on )?(?:mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays))(?:${NEXT_DAY_EN})*${DAY_PART_EN}`,
      ),
      days: (match) => namedDays(match[0], WEEKDAY_NUMBER_EN),
    },
    { regex: word(`(?:on )?${DAY_NAME_EN}(?:${NEXT_DAY_EN})* (?<part>${PART_EN})s`), days: (match) => namedDays(match[0], WEEKDAY_NUMBER_EN) },
    { regex: word(`(?:on )?${DAY_NAME_EN}(?:${NEXT_DAY_EN}){2,}${DAY_PART_EN}`), days: (match) => namedDays(match[0], WEEKDAY_NUMBER_EN) },
    { regex: word(`(?:every|each) (?<part>${PART_EN})`), days: () => ALL_DAYS },
    // "Read evenings". "3 nights in Rome" y "a few nights" se cuentan.
    { regex: word(`(?<!(?:\\d|few|some|many|several|more|last|next) )(?<part>${PART_EN})s`), days: () => ALL_DAYS },
    { regex: word('every ?day|each day|daily|every single day'), days: () => ALL_DAYS },
    { regex: word('every week|each week|weekly|once a week'), days: () => [] },
  ],
}

const NUMBERS: Record<Language, NumberWords> = { es: SPANISH_NUMBERS, en: ENGLISH_NUMBERS }
const PARTS: Record<Language, Readonly<Record<string, IsoTime>>> = { es: PART_OF_DAY, en: PART_OF_DAY_EN }

/**
 * Lo que ocupa el sitio de la frase de repetición al analizar el resto: un día cualquiera con su franja. Así
 * "cada noche a las 10" se lee como "mañana por la noche a las 10", con las reglas de cualquier tarea.
 */
const STAND_IN: Record<Language, { day: string; parts: Readonly<Record<string, string>> }> = {
  es: { day: 'mañana', parts: { manana: 'por la mañana', mediodia: 'al mediodía', tarde: 'por la tarde', noche: 'por la noche' } },
  en: { day: 'tomorrow', parts: { morning: 'in the morning', afternoon: 'in the afternoon', evening: 'in the evening', night: 'at night' } },
}

interface Repeat {
  days: number[]
  part: string | null
  /** Las frases de repetición en el texto, en orden. */
  spans: Span[]
}

/** Pone `standIn` en el sitio de la primera frase, quita las demás y junta lo que queda. */
function cut(input: string, spans: readonly Span[], standIn = ''): string {
  return spans
    .reduceRight((text, span, index) => `${text.slice(0, span.start)} ${index === 0 ? standIn : ''} ${text.slice(span.end)}`, input)
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:?!])/g, '$1')
    .replace(/^[\s,.;:]+|[\s,.;:]+$/g, '')
}

function findRepeat(input: string): Repeat | null {
  const lang = language()
  const normalized = normalizeText(input, NUMBERS[lang])
  const spans: Span[] = []
  const days: number[] = []
  let part: string | null = null

  for (const { regex, days: read } of PATTERNS[lang]) {
    for (const match of normalized.text.matchAll(regex)) {
      const span = originalSpan(normalized, match.index, match.index + match[0].length)
      if (spans.some((other) => span.start < other.end && span.end > other.start)) continue
      spans.push(span)
      days.push(...read(match as RegExpExecArray))
      part ??= match.groups?.part ?? null
    }
  }
  if (!spans.length) return null
  // Solo "cada semana", sin días: los decide quien la lee (`parseRoutine`). Vacío no es "todos".
  return { days: days.length ? cleanDays(days) : [], part, spans: [...spans].sort((a, b) => a.start - b.start) }
}

/** La frase de repetición del texto, si la hay: los días y el texto sin ella. */
export function readRepeat(input: string): { days: number[]; rest: string; part: string | null } | null {
  const repeat = findRepeat(input)
  return repeat && { days: repeat.days, rest: cut(input, repeat.spans), part: repeat.part }
}

/** La rutina que describe el texto, o `null` si no dice que se repita o no queda título. */
export function parseRoutine(input: string, now: number): RoutineDraft | null {
  const repeat = findRepeat(input)
  const rest = repeat && cut(input, repeat.spans)
  if (!repeat || !rest) return null
  const lang = language()
  const { day, parts } = STAND_IN[lang]
  // En "bici cada semana el martes" el día lo dice el resto: no se le pone otro.
  const standIn = [repeat.days.length ? day : '', repeat.part ? parts[repeat.part] : ''].filter(Boolean).join(' ')
  const parsed = parseSpoken(cut(input, repeat.spans, standIn), now, null)
  // Sin nada reconocido (no queda título, o el inglés aún no ha llegado), el texto es el de quien escribe.
  const title = capitalize((parsed.label === null && standIn ? rest : parsed.title).trim())
  if (!title) return null
  // "Recuérdame cada día a las 9…": la hora del aviso es la de la rutina.
  const asked = parsed.reminders.find((reminder) => reminder.kind === 'at')
  const time = parsed.time ?? (asked ? timeOfInstant(asked.at) : repeat.part ? (PARTS[lang][repeat.part] ?? null) : null)
  // "Bici cada semana el martes": el día dicho; sin él, el de hoy.
  const days = repeat.days.length ? repeat.days : [isoWeekday(parsed.date ?? isoOfInstant(now))]
  return { title, days, time, label: routineLabel(days, time) }
}

/** `Cada día · 10:00`, `Los lunes` · `Every day · 10:00 AM`, `Mondays`. */
export const routineLabel = (days: readonly number[], time: IsoTime | null): string =>
  [daysLabel(days), time ? shortTime(time) : ''].filter(Boolean).join(' · ')
