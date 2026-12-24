/**
 * El sitio de cada línea dentro de su nota: un texto corto que se compara letra a letra (`'V01' < 'V02'`). Entre dos
 * siempre cabe otro, así que meter una línea en medio no toca a las demás y dos dispositivos pueden añadir líneas a la
 * misma nota a la vez sin pisarse. Es un número en base 62 detrás de una coma imaginaria, sin ceros al final.
 *
 * Lo que se escribe seguido va en una tanda: `<hueco><quién escribe><cuál de la tanda>`. Así, si dos dispositivos sin
 * conexión añaden un párrafo en el mismo punto, queda uno detrás del otro y no con las líneas intercaladas.
 */

/** En el orden de sus códigos: comparar textos es comparar números. */
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const BASE = 62n
/** Cifras de un sitio normal: con el salto de abajo caben 200.000 líneas seguidas antes de alargarse. */
const WIDTH = 5
/** Lo que se avanza al añadir por el final: deja sitio de sobra para lo que se meta después en medio. */
const STEP = BASE * BASE
/** Más largo que esto no sale de escribir: es un dato roto. */
const MAX_LENGTH = 200

/** Cifras de una tanda: su hueco (como poco), quién la escribe y cuál es la línea dentro de ella. */
const SLOT_WIDTH = 3
const WRITER_WIDTH = 3
const TURN_WIDTH = 2
/** Líneas que caben en una tanda: la última cifra de un sitio nunca es un cero. */
const LAST_DIGITS = 61
const TURNS = 62 * LAST_DIGITS
/** Lo que se avanza por línea: deja sitio para meter otras después entre dos de la misma tanda. */
const TURN_STEP = 16

/** Sin cero al final: así dos textos distintos nunca valen lo mismo y siempre cabe algo delante. */
const CANONICAL = /^[0-9A-Za-z]*[1-9A-Za-z]$/

export const isPosition = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_LENGTH && CANONICAL.test(value)

const power = (exponent: number): bigint => BASE ** BigInt(exponent)

/** Como número con `width` cifras; lo que falta son ceros. */
function toNumber(position: string, width: number): bigint {
  let value = 0n
  for (let i = 0; i < width; i++) value = value * BASE + BigInt(i < position.length ? DIGITS.indexOf(position[i]!) : 0)
  return value
}

function toText(value: bigint, width: number): string {
  let rest = value
  let text = ''
  for (let i = 0; i < width; i++) {
    text = DIGITS[Number(rest % BASE)]! + text
    rest /= BASE
  }
  return text.replace(/0+$/, '')
}

/** `count` sitios seguidos entre `after` (`null` = el principio) y `before` (`null` = el final). */
export function positionsBetween(after: string | null, before: string | null, count: number): string[] {
  if (count <= 0) return []
  const wanted = BigInt(count)
  for (let width = Math.max(WIDTH, after?.length ?? 0, before?.length ?? 0); ; width += 1) {
    const scale = power(width - WIDTH)
    const low = after === null ? 0n : toNumber(after, width)
    const high = before === null ? power(width) : toNumber(before, width)
    const step = STEP * scale
    // Vacía, se empieza por el centro: queda sitio a los dos lados.
    if (after === null && before === null) {
      const start = high / 2n
      if (start + step * wanted < high) return Array.from({ length: count }, (_, i) => toText(start + step * BigInt(i), width))
    }
    if (before === null && low + step * wanted < high) return Array.from({ length: count }, (_, i) => toText(low + step * BigInt(i + 1), width))
    if (after === null && high > step * wanted) return Array.from({ length: count }, (_, i) => toText(high - step * BigInt(count - i), width))
    const gap = high - low
    if (gap > wanted) return Array.from({ length: count }, (_, i) => toText(low + (gap * BigInt(i + 1)) / (wanted + 1n), width))
    // Dos sitios iguales (o al revés) no dejan hueco por mucho que se afine: que salga detrás del primero.
    if (gap <= 0n) return positionsBetween(after, null, count)
  }
}

/** Quién escribe, para `assignPositions`: uno nuevo cada vez que se abre una nota. */
export const createWriter = (): string =>
  Array.from({ length: WRITER_WIDTH }, () => DIGITS[Math.floor(Math.random() * DIGITS.length)]!).join('')

const turnText = (turn: number): string => DIGITS[Math.floor(turn / LAST_DIGITS)]! + DIGITS[(turn % LAST_DIGITS) + 1]!
const turnOf = (text: string): number => DIGITS.indexOf(text[0]!) * LAST_DIGITS + DIGITS.indexOf(text[1]!) - 1

/** La tanda de `writer` a la que pertenece un sitio. */
function runAt(position: string | null, writer: string): { prefix: string; turn: number } | null {
  if (position === null || position.length < SLOT_WIDTH + WRITER_WIDTH + TURN_WIDTH) return null
  const prefix = position.slice(0, -TURN_WIDTH)
  return prefix.endsWith(writer) ? { prefix, turn: turnOf(position.slice(-TURN_WIDTH)) } : null
}

/** Un hueco entero entre dos sitios: todo lo que empiece por él cae entre los dos. */
function slotBetween(after: string | null, before: string | null): string {
  for (let width = SLOT_WIDTH; ; width += 1) {
    const low = after === null ? -1n : toNumber(after, width)
    const high = before === null ? power(width) : toNumber(before, width)
    if (high - low < 2n) continue
    const middle = low + (high - low) / 2n
    const slot = after !== null && before === null ? low + 1n : after === null && before !== null ? high - 1n : middle
    return toText(slot, width).padEnd(width, '0')
  }
}

/** `count` sitios seguidos entre dos, en la tanda de quien escribe: la que ya estaba al lado o una nueva. */
function runBetween(after: string | null, before: string | null, count: number, writer: string): string[] {
  const [behind, ahead] = [runAt(after, writer), runAt(before, writer)]
  const place = (prefix: string, turn: (index: number) => number): string[] | null => {
    if (turn(0) < 0 || turn(count - 1) >= TURNS) return null
    const spots = Array.from({ length: count }, (_, index) => prefix + turnText(turn(index)))
    return (after === null || spots[0]! > after) && (before === null || spots[count - 1]! < before) ? spots : null
  }
  const gap = behind && ahead && behind.prefix === ahead.prefix ? ahead.turn - behind.turn : null
  const near =
    behind && gap !== null
      ? gap > count
        ? place(behind.prefix, (index) => behind.turn + Math.floor((gap * (index + 1)) / (count + 1)))
        : null
      : ((behind && place(behind.prefix, (index) => behind.turn + TURN_STEP * (index + 1))) ??
        (ahead && place(ahead.prefix, (index) => ahead.turn - TURN_STEP * (count - index))))
  if (near) return near
  // Una tanda nueva empieza por el centro: queda sitio para seguirla por los dos lados.
  const step = Math.min(TURN_STEP, Math.floor(TURNS / count))
  const first = Math.floor((TURNS - step * count) / 2)
  const prefix = slotBetween(after, before) + writer
  return Array.from({ length: count }, (_, index) => prefix + turnText(first + step * index))
}

/** Una línea y el sitio que tiene (`null` = aún no tiene). */
export interface PlacedLine {
  id: string
  pos: string | null
}

/** El orden en que se ven: por su sitio y, a igualdad (añadidas a la vez en dos dispositivos), por su id. */
const isAhead = (a: PlacedLine, b: PlacedLine): boolean => a.pos! < b.pos! || (a.pos === b.pos && a.id < b.id)

/** Los índices de la subsecuencia creciente más larga: las líneas que pueden quedarse con el sitio que tienen. */
function increasing(lines: readonly PlacedLine[]): Set<number> {
  const tails: number[] = []
  const previous = new Map<number, number>()
  lines.forEach((line, index) => {
    if (line.pos === null) return
    let [from, to] = [0, tails.length]
    while (from < to) {
      const middle = (from + to) >> 1
      if (isAhead(lines[tails[middle]!]!, line)) from = middle + 1
      else to = middle
    }
    if (from > 0) previous.set(index, tails[from - 1]!)
    tails[from] = index
  })
  const kept = new Set<number>()
  for (let at: number | undefined = tails[tails.length - 1]; at !== undefined; at = previous.get(at)) kept.add(at)
  return kept
}

/**
 * El sitio de cada línea de una lista ya en su orden: se conservan todos los que se puede y solo cambia el de lo nuevo y
 * lo que se ha movido. Con `writer` (`createWriter`), lo nuevo va junto en la tanda de quien escribe.
 */
export function assignPositions(lines: readonly PlacedLine[], writer?: string): string[] {
  const kept = increasing(lines)
  const out: string[] = []
  for (let index = 0; index < lines.length; ) {
    if (kept.has(index)) {
      out.push(lines[index]!.pos!)
      index += 1
      continue
    }
    const after = out[out.length - 1] ?? null
    let end = index
    // Entre dos con el mismo sitio no cabe nada: si lo nuevo va en medio, la segunda también se aparta.
    while (end < lines.length && (!kept.has(end) || (after !== null && lines[end]!.pos! <= after))) end += 1
    const [before, count] = [lines[end]?.pos ?? null, end - index]
    out.push(...(writer && count <= TURNS ? runBetween(after, before, count, writer) : positionsBetween(after, before, count)))
    index = end
  }
  return out
}
