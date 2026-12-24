import type { IsoDate, IsoTime } from '../types'
import { toIso } from './date'
import type { SaidHour } from './parseCore'
import { saidHour } from './parseCore'

/** Piezas del analizador para días, horas y plazos, sobre texto ya normalizado (sin tildes). */

export const DAY_MINUTES = 24 * 60

export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept?', 'oct', 'nov', 'dic']
export const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']

export const PART_OF_DAY: Record<string, IsoTime> = {
  'primera hora': '08:00',
  manana: '09:00',
  mediodia: '14:00',
  tarde: '18:00',
  noche: '21:00',
  medianoche: '00:00',
}

/** Lo que se hace con una cantidad: "comprar pan a las 5 y 10 manzanas", "comprar 1/2 melón". */
const SHOPPING = 'comprar|coger|traer|pedir|pillar|llevar'

/** Los minutos que se dicen con la hora: "las ocho y veinte". Otro número no lo son: "a las 8 y 21". */
const SPOKEN_MINUTES = '5|10|15|20|25|30|35|40|45|50|55'
/**
 * Lo que dice que ese número no son los minutos de la hora: otra medida ("a las 5 y 10 minutos antes", "a las 9
 * y 20 euros"), otra hora ("a las 5 y 10:30") o lo que se cuenta, en una compra ("comprar pan a las 5 y 10
 * manzanas") o si "las" va sin preposición ("ver las 5 y 10 mejores películas"). En lo demás, el plural es la
 * tarea: "a las 7 y 10 clases de pilates".
 */
const NOT_MINUTES =
  '(?!:|[.,]\\d| ?(?:min(?:uto)?s? (?:antes|despues|de(?! la))|horas?|h|dias?|semanas?|euros?|eur|€|kilos?|kg|gramos?|gr?|litros?|l|km|kilometros?|metros?|m|personas?|veces)(?![a-z]))' +
  `(?!(?<=(?<![a-z])(?:(?:${SHOPPING}) .*|(?<!(?:a|de|sobre|hacia|desde|para|hasta) )las \\d{1,2} y \\d{1,2}))` +
  ' [a-z]+[aeo]s(?![a-z]))'

/**
 * Hora con sus matices. Grupos, en orden: prefijo ("a las"), hora, separador, minutos, sufijo, minutos dichos
 * ("y media", "y veinte"), los que faltan ("menos cuarto"), franja ("de la tarde"), "del mediodía", am/pm.
 */
export const TIME_SOURCE =
  '((?:(?:a|sobre|hacia|desde|antes de|a partir de|a eso de|alrededor de) )?(?:las|la) )?(\\d{1,2})(?:(:|h|\\.)(\\d{2}))?( ?h| horas| hrs)?' +
  `(?: y (media(?! (?:hora|docena))|cuarto(?! de hora)|pico|(?:${SPOKEN_MINUTES})${NOT_MINUTES})(?: min(?:uto)?s?)?| menos (cuarto|5|10|15|20|25)(?: min(?:uto)?s?)?)?(?: en punto)?` +
  '(?: de la (manana|tarde|noche|madrugada)| del (mediodia)| ?(am|pm))?(?: en punto)?'

/** Lo que se mide o se vende partido. */
const MEASURE =
  'kgs?|kilos?|grs?|g|gramos?|mg|litros?|l|ml|cl|docenas?|tazas?|cucharad(?:it)?as?|vasos?|botellas?|barras?|horas?|h|metros?|m|cm|km' +
  '|pulgadas?|libras?|pastillas?|comprimidos?|pollos?|melon|sandia|cordero|maraton|jornada|pension|dia libre'
/** Si le siguen estas, no es eso lo que se parte: "cenar 1/2 con Ana" es una fecha. */
const LINK_WORD = 'con|sin|para|por|sobre|hacia|desde|hasta|antes|entre|los|las|una|que|cuando|durante|manana|avisa(?:me)?|recuerda(?:me)?'
const FRACTION = '(?:1/[234]|2/3|3/4)'
/**
 * Va delante de una fecha con barra ("dentista 1/2") para descartar lo que se escribe igual: las fracciones ("1/2
 * kg", "3/4 de taza", "1/3 del libro", "comprar 1/2 melón") y "abierto 24/7".
 */
export const NOT_FRACTION =
  `(?!\\d{1,2}/\\d{1,2} ?(?:de )?(?:${MEASURE})(?![a-z]))` +
  `(?!${FRACTION} (?:de(?! \\d)|del|partes?)(?![a-z]))` +
  `(?!(?<=(?<![a-z])(?:${SHOPPING}|encargar|descongelar|cocer|cocinar|preparar|hacer|echar|anadir|poner|usar|cortar|comer|cenar|beber|tomar|correr|leer) )` +
  `${FRACTION} (?!(?:${LINK_WORD})(?![a-z]))[a-z]{3})` +
  '(?!(?<!(?:el|del|al|este|dia) )24/7(?![\\d/]| a las? ))'

/**
 * Cantidad de tiempo. Grupos: número, unidad, lo que se añade ("y media", "y cuarto"; tras unas horas, "y 30
 * minutos", "1h 30min" o "1h30"), "cuarto de hora", "tres cuartos de hora", "hora y media|cuarto" sin número.
 */
export const AMOUNT_SOURCE =
  '(\\d{1,3}|media|medio) ?(minutos|minuto|mins|min|horas|hora|hrs|hr|h|dias|dia|semanas|semana)' +
  '(?:(?: y)? ?((?<= y )(?:media|cuarto)|(?<=\\d ?(?:horas?|hrs?|h)(?: y)? ?)\\d{1,2} ?(?:minutos|minuto|mins|min|m)|(?<=\\dh)\\d{2}))?' +
  '|(?:1 )?(cuarto) de hora|(3) cuartos de hora|(hora) y (media|cuarto)'

type Groups = readonly (string | undefined)[]

/** Fecha real (descarta 31/02) y, si no trae año y ya pasó, la del año siguiente. */
export function resolveDay(day: number, month: number, year: number | null, today: IsoDate): IsoDate | null {
  const currentYear = Number(today.slice(0, 4))
  const build = (y: number) => {
    const date = new Date(y, month - 1, day)
    return date.getMonth() === month - 1 && date.getDate() === day ? toIso(date) : null
  }
  if (year !== null) return build(year < 100 ? 2000 + year : year)
  const iso = build(currentYear)
  return iso && iso < today ? build(currentYear + 1) : iso
}

/**
 * "el 22", "el día 1": el próximo día del mes con ese número, hoy incluido. Con `weekday`
 * ("el sábado 26") ese día tiene que caer además en ese día de la semana; si no, no es una fecha.
 */
export function resolveDayOfMonth(day: number, today: IsoDate, weekday?: number): IsoDate | null {
  if (!Number.isInteger(day) || day < 1 || day > 31) return null
  const [year = 0, month = 1] = today.split('-').map(Number)
  for (let ahead = 0; ahead < 3; ahead++) {
    const date = new Date(year, month - 1 + ahead, day)
    if (date.getDate() !== day || toIso(date) < today) continue
    return weekday === undefined || date.getDay() === weekday ? toIso(date) : null
  }
  return null
}

const MINUTE_WORDS: Record<string, number> = { media: 30, cuarto: 15, pico: 0 }
const spokenMinutes = (said: string | undefined): number => (said ? (MINUTE_WORDS[said] ?? Number(said)) : 0)

/** Hasta qué hora "de la noche" es ya la madrugada del día siguiente: "a la 1 de la noche". */
const LAST_NIGHT_HOUR = 4

/**
 * Convierte hora con matices (`de la tarde`, `pm`, `a las 5`) a 24 h. `hint`: franja dicha
 * aparte ("esta noche a las nueve").
 */
export function resolveHour(groups: Groups, hint?: string): SaidHour | null {
  const [prefix, rawHour = '', separator, rawMinutes, suffix, fraction, missing, part, noon, meridiem] = groups
  const hour = Number(rawHour)
  const minutes = rawMinutes ? Number(rawMinutes) : spokenMinutes(fraction) - spokenMinutes(missing)
  const qualified = Boolean(part || noon || meridiem)
  const shortSuffix = suffix?.trim() === 'h'

  // Un número suelto no es una hora: "comprar 5 manzanas", "estudiar 2 horas". "Las 5" tampoco ("las 5
  // películas"), si no lleva sus minutos: "las 5 y cinco". Y "8 y 20" sin "las" son dos números.
  const isTold = prefix !== undefined && !prefix.startsWith('la')
  const isFraction = Boolean((fraction || missing) && (prefix || [fraction, missing].some((said) => said === 'media' || said === 'cuarto')))
  const explicit = isTold || Boolean(rawMinutes) || qualified || isFraction
  if (!explicit && !(shortSuffix && hour >= 6 && hour <= 23)) return null
  // "20.00" es una hora detrás de "a las"; suelto puede ser un precio. Y "correr 1h30", lo que se tarda.
  if (separator === '.' && !prefix) return null
  if (separator === 'h' && !prefix && hour < 6) return null
  if (hour * 60 + minutes > DAY_MINUTES || minutes > 59) return null

  const dayPart = part ?? (meridiem ? undefined : hint)
  // "A las 5" sin más casi siempre es por la tarde. Se decide con la hora que se dice: "la 1 menos
  // cuarto" es la una de la tarde menos cuarto.
  const isAfternoon = Boolean(prefix) && !qualified && !hint && !rawMinutes && hour >= 1 && hour <= 7
  const said = isAfternoon ? hour + 12 : hourOfPart(hour, noon ? 'mediodia' : (dayPart ?? meridiem))
  const loose = !qualified && !hint && said === hour && hour >= 1 && hour <= 12 && !rawHour.startsWith('0')
  return saidHour(said * 60 + minutes, loose)
}

/** La hora dicha en esa franja (o con am/pm); de 24 en adelante, de la madrugada siguiente. */
function hourOfPart(hour: number, part: string | undefined): number {
  if (part === 'noche' && (hour === 12 || hour <= LAST_NIGHT_HOUR)) return (hour % 12) + 24
  if ((part === 'tarde' || part === 'noche' || part === 'pm') && hour < 12) return hour + 12
  // "Las 12 de la mañana" son las del mediodía.
  if ((part === 'madrugada' || part === 'am') && hour === 12) return 0
  if (part === 'mediodia' && hour >= 1 && hour <= 4) return hour + 12
  return hour
}

function amountInMinutes(rawAmount: string, unit: string): number | null {
  const half = rawAmount === 'media' || rawAmount === 'medio'
  if (half && !unit.startsWith('h')) return null
  const amount = half ? 0.5 : Number(rawAmount)
  if (!Number.isFinite(amount) || amount <= 0) return null
  if (unit.startsWith('d')) return amount * DAY_MINUTES
  if (unit.startsWith('s')) return amount * 7 * DAY_MINUTES
  return unit.startsWith('m') ? amount : amount * 60
}

/** Lo que se dice detrás de las horas: "y media", "y cuarto", "y 30 minutos". */
function extraMinutes(extra: string): number {
  if (extra === 'media') return 30
  return extra === 'cuarto' ? 15 : Number.parseInt(extra, 10)
}

/** Minutos de una cantidad reconocida con `AMOUNT_SOURCE`. */
export function amountOf(groups: Groups): number | null {
  const [amount = '', unit = '', extra, quarter, threeQuarters, bareHour, bareExtra] = groups
  if (quarter) return 15
  if (threeQuarters) return 45
  if (bareHour) return bareExtra === 'media' ? 90 : 75
  const base = amountInMinutes(amount, unit)
  if (base === null || !extra) return base
  // "una hora y media" sí; "cinco minutos y media", no.
  return unit.startsWith('h') ? base + extraMinutes(extra) : null
}
