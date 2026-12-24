import { clip } from './clip'
import { ENGLISH_NUMBERS, SPANISH_NUMBERS, fold } from './normalize'
import { cleanShoppingName } from './shopping'

/**
 * Lo que se escribe en la cesta → filas: "pan, leche y huevos" son tres; "2 kg de arroz", "kilo y medio de patatas" y
 * "pan x2" llevan cantidad. Va aparte de `shopping.ts` porque solo lo usa la cesta, no el reducer: así sus
 * expresiones no entran en el trozo principal.
 */

const MAX_QTY = 12

/** Las unidades que se entienden delante del nombre ("3 latas de atún"), sin tildes, y su plural. */
const PLURALS: Readonly<Record<string, string>> = Object.fromEntries(
  [
    'kg kg|g g|gr gr|l l|ml ml|cl cl|oz oz|dozen dozen',
    'kilo kilos|gramo gramos|litro litros|ud uds|unidad unidades|docena docenas|paquete paquetes|botella botellas|lata latas',
    'bolsa bolsas|caja cajas|barra barras|carton cartones|tarro tarros|bote botes|rollo rollos|sobre sobres|garrafa garrafas',
    'manojo manojos|brick bricks|bric brics|pack packs|lb lbs|pound pounds|ounce ounces|gallon gallons|quart quarts|pint pints',
    'can cans|bottle bottles|bag bags|box boxes|loaf loaves|jar jars|roll rolls|bunch bunches',
  ].flatMap((row) => row.split('|').map((pair) => pair.split(' '))),
)
const UNITS: ReadonlySet<string> = new Set([...Object.keys(PLURALS), ...Object.values(PLURALS), 'cartons'])
/** Las que se dicen sin número delante: "kilo de naranjas", "dozen eggs". Una "lata de atún" es su nombre. */
const BARE: ReadonlySet<string> = new Set(['kilo', 'litro', 'docena', 'dozen'])
const DOZENS: ReadonlySet<string> = new Set(['docena', 'docenas', 'dozen'])
/** "Bolsas de basura", "caja de herramientas": lo que sigue dice de qué son, no qué llevan. */
const NOT_INSIDE: ReadonlySet<string> = new Set(['basura', 'congelar', 'congelacion', 'regalo', 'plastico', 'cristal', 'vidrio', 'tela', 'cocina', 'labios', 'herramientas'])

const FRACTIONS: Readonly<Record<string, string>> = { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾' }
const HALVES: ReadonlySet<string> = new Set(['medio', 'media', 'half'])
const ARTICLES: ReadonlySet<string> = new Set(['un', 'una', 'a', 'an', 'one'])
/** "Un poco de sal", "a couple of onions": ahí el artículo no sobra. */
const VAGUE: ReadonlySet<string> = new Set(['poco', 'poquito', 'par', 'monton', 'la', 'granel', 'few', 'couple', 'bit', 'little', 'lot'])

const isOf = (word: string | undefined): boolean => word === 'de' || word === 'of'
const isUnit = (word: string | undefined): word is string => word !== undefined && UNITS.has(word.replace(/\.$/, ''))
const isDigits = (word: string | undefined): word is string => word !== undefined && /^\d+(?:[.,]\d+)?$/.test(word)
const wordNumber = (word: string): string | undefined => SPANISH_NUMBERS.words[word] ?? ENGLISH_NUMBERS.words[word]

/** "pan x2", "pan ×2", "pan x 3". La equis de teclado pide un espacio delante: "Kleenex 2" no es "Kleene ×2". */
const TRAILING = /^(.+?)(?:\s+x|\s*×)\s*(\d+)$/i
/** "2kg", "2x pan": la cifra, pegada a su unidad. "7up" es un nombre. */
const GLUED = /^(\d+(?:[.,]\d+)?)([a-z]+|×)\.?(?=\s|$)/i

export interface ShoppingDraft {
  name: string
  /** `2 kg`, `×3`, `3`, `1½ kilos`. */
  qty: string | null
}

interface Amount {
  value: string
  /** La palabra que sigue. */
  next: number
  /** `article`: "una lechuga"; `word`: "dos manzanas"; `digits`: "3 manzanas", "½ melón". */
  kind: 'article' | 'word' | 'digits'
}

/** Cuánto, al principio de las palabras (ya sin tildes): "2", "1,5", "2 1/2", "media", "un cuarto de kilo", "dos". */
function readAmount(words: readonly string[]): Amount | null {
  const [first = '', second = ''] = words
  if (isDigits(first)) {
    const fraction = FRACTIONS[second]
    return fraction ? { value: `${first}${fraction}`, next: 2, kind: 'digits' } : { value: first, next: 1, kind: 'digits' }
  }
  if (FRACTIONS[first]) return { value: FRACTIONS[first], next: 1, kind: 'digits' }
  // "half a dozen eggs", pero "half and half" es nata.
  if (HALVES.has(first)) return second === 'and' ? null : { value: '½', next: second === 'a' ? 2 : 1, kind: 'digits' }
  const quarter = words.findIndex((word) => word === 'cuarto' || word === 'cuartos' || word === 'quarter')
  if (quarter >= 0 && quarter <= 1) {
    const at = quarter + (isOf(words[quarter + 1]) ? 2 : 1)
    if (!isUnit(words[at])) return null
    return { value: words[quarter] === 'cuartos' ? '¾' : '¼', next: at, kind: 'digits' }
  }
  if (ARTICLES.has(first)) return { value: '1', next: 1, kind: 'article' }
  const number = wordNumber(first)
  return number ? { value: number, next: 1, kind: 'word' } : null
}

/** "y medio", "and a half" detrás de la cantidad o de su unidad. Devuelve cuántas palabras ocupa. */
function readHalf(words: readonly string[], at: number): number {
  if (words[at] === 'y' && HALVES.has(words[at + 1] ?? '')) return 2
  return words[at] === 'and' && words[at + 1] === 'a' && words[at + 2] === 'half' ? 3 : 0
}

/** Una cosa escrita → nombre y cantidad. `null` si no queda nombre. */
export function parseShoppingItem(text: string): ShoppingDraft | null {
  const raw = text.replace(/\s+/g, ' ').trim()
  if (!raw) return null
  const trailing = TRAILING.exec(raw)
  if (trailing?.[1] && trailing[2]) return { name: cleanShoppingName(trailing[1]), qty: `×${Number(trailing[2])}` }

  const written = raw.replace(GLUED, (all, number: string, unit: string) => (isUnit(fold(unit)) || /^[x×]$/i.test(unit) ? `${number} ${unit}` : all)).split(' ')
  const words = written.map(fold)
  const named = (from: number, qty: string | null): ShoppingDraft | null => {
    const name = cleanShoppingName(written.slice(from).join(' '))
    return name ? { name, qty: qty === null ? null : clip(qty, MAX_QTY) } : null
  }

  const bare = BARE.has(words[0]!) && (isOf(words[1]) || readHalf(words, 1) > 0 || words[0] === 'dozen')
  const amount: Amount | null = bare ? { value: '1', next: 0, kind: 'digits' } : readAmount(words)
  if (!amount) return named(0, null)
  let at = amount.next
  if (/^[x×]$/.test(words[at] ?? '')) at += 1
  const count = amount.kind === 'article' ? null : amount.value
  let half = readHalf(words, at)
  at += half
  if (isOf(words[at]) && isUnit(words[at + 1])) at += 1

  if (isUnit(words[at])) {
    const unitAt = at
    const unit = words[unitAt]!.replace(/\.$/, '')
    at += 1
    const after = half ? 0 : readHalf(words, at)
    half ||= after
    at += after
    const of = isOf(words[at])
    if (of) at += 1
    const rest = words[at]
    if (!rest) return of ? null : named(unitAt, count)
    // "Una barra energética" no es una barra de energética; "a dozen eggs" sí es una docena.
    const measures = amount.kind !== 'article' || of || half > 0 || DOZENS.has(unit)
    if (!measures || NOT_INSIDE.has(rest)) return named(unitAt, count)
    const shown = (half && PLURALS[unit]) || written[unitAt]!.replace(/\.$/, '').toLowerCase()
    return named(at, `${amount.value}${half ? '½' : ''} ${shown}`)
  }

  const rest = words[at]
  if (amount.kind === 'article') return named(!rest || VAGUE.has(rest) ? 0 : at, null)
  // "Dos manzanas", pero "Seven up" y "Tres en raya" son nombres.
  if (amount.kind === 'word' && !rest?.endsWith('s') && !(words.length - at > 1 && words[words.length - 1]!.endsWith('s'))) return named(0, null)
  return named(isOf(rest) ? at + 1 : at, `${amount.value}${half ? '½' : ''}`)
}

/** Lo que separa varias cosas escritas de una vez. La coma de "1,5 l" no; la "e", solo donde sustituye a la "y". */
const SEPARATOR = /\s*(?:;|,(?!\d)|(?<!\d),)\s*(?:(?:y|e|and)\s+)?|\s+(?:y|and)\s+|\s+e\s+(?=h?i)/gi

/** "Kilo y medio", "a pound and a half", "cuarto y mitad", "half and half": ahí la "y" no separa. */
function isJoined(before: string, after: string): boolean {
  const last = fold(before).trim().split(' ').pop() ?? ''
  const [next = '', second = ''] = fold(after).split(' ')
  if (last === 'cuarto' && next === 'mitad') return true
  if (last === 'half' && next === 'half') return true
  const isHalf = next === 'medio' || next === 'media' ? !isUnit(second) : next === 'a' && second === 'half'
  return isHalf && (isUnit(last) || isDigits(last) || wordNumber(last) !== undefined)
}

/** Varias cosas de una vez ("pan, leche y huevos"); lo que no tiene nombre no cuenta. */
export function parseShoppingText(text: string): ShoppingDraft[] {
  const clean = text.replace(/\s+/g, ' ')
  const pieces: string[] = []
  let from = 0
  for (const match of clean.matchAll(SEPARATOR)) {
    const end = match.index + match[0].length
    if (isJoined(clean.slice(from, match.index), clean.slice(end))) continue
    pieces.push(clean.slice(from, match.index))
    from = end
  }
  pieces.push(clean.slice(from))
  return pieces.map(parseShoppingItem).filter((draft): draft is ShoppingDraft => draft !== null)
}
