import { describe, expect, test } from 'vitest'
import { assignPositions, createWriter, isPosition, positionsBetween } from './position'
import type { PlacedLine } from './position'

const isIncreasing = (positions: readonly string[]) => positions.every((position, index) => index === 0 || positions[index - 1]! < position)

/** Números "al azar" siempre iguales: si falla, falla igual la próxima vez. */
function random(seed: number) {
  let state = seed
  return (max: number) => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state % max
  }
}

describe('positionsBetween', () => {
  test('una nota nueva empieza por el centro y sigue hacia abajo', () => {
    const positions = positionsBetween(null, null, 3)
    expect(isIncreasing(positions)).toBe(true)
    expect(positions[0]).toBe('V')
    expect(positions.every((position) => position.length <= 5)).toBe(true)
  })

  test('añadir por el final muchas veces no alarga los sitios', () => {
    let last = positionsBetween(null, null, 1)[0]!
    for (let i = 0; i < 5000; i++) {
      const next = positionsBetween(last, null, 1)[0]!
      expect(next > last).toBe(true)
      last = next
    }
    expect(last.length).toBeLessThanOrEqual(5)
  })

  test('siempre cabe algo entre dos, por muchas veces que se parta', () => {
    const start = positionsBetween(null, null, 2)
    let low = start[0]!
    const high = start[1]!
    for (let i = 0; i < 300; i++) {
      const [middle] = positionsBetween(low, high, 1)
      expect(middle! > low && middle! < high).toBe(true)
      low = middle!
    }
    expect(low.length).toBeLessThan(60)
  })

  test('delante de la primera también', () => {
    let first = positionsBetween(null, null, 1)[0]!
    for (let i = 0; i < 300; i++) {
      const [before] = positionsBetween(null, first, 1)
      expect(before! < first && before !== '').toBe(true)
      first = before!
    }
  })

  test('varias de golpe caben ordenadas en un hueco de una', () => {
    const [low, high] = ['V', 'V00001']
    const positions = positionsBetween(low!, high!, 500)
    expect(positions).toHaveLength(500)
    expect(isIncreasing([low!, ...positions, high!])).toBe(true)
  })

  test('dos sitios iguales no la dejan dando vueltas', () => {
    expect(positionsBetween('V', 'V', 1)[0]! > 'V').toBe(true)
  })

  test('ningún sitio acaba en cero: dos textos distintos nunca valen lo mismo', () => {
    const positions = positionsBetween(null, null, 400)
    expect(positions.some((position) => position.endsWith('0'))).toBe(false)
  })
})

/** Líneas con el id de su puesto en la lista: a igual sitio, van en ese orden. */
const lines = (positions: readonly (string | null)[]): PlacedLine[] => positions.map((pos, index) => ({ id: String(index).padStart(5, '0'), pos }))
const assign = (positions: readonly (string | null)[], writer?: string) => assignPositions(lines(positions), writer)

describe('assignPositions', () => {
  test('si ya están en orden no toca nada', () => {
    expect(assign(['A', 'B', 'C'])).toEqual(['A', 'B', 'C'])
  })

  test('lo nuevo entra entre sus vecinas sin moverlas', () => {
    const next = assign(['A', null, null, 'B', null])
    expect([next[0], next[3]]).toEqual(['A', 'B'])
    expect(isIncreasing(next)).toBe(true)
  })

  test('mover una línea solo cambia la suya', () => {
    const next = assign(['D', 'A', 'B', 'C'])
    expect(next.slice(1)).toEqual(['A', 'B', 'C'])
    expect(next[0]! < 'A').toBe(true)
  })

  test('dos con el mismo sitio (añadidas a la vez en dos dispositivos) se quedan: ya van por su id', () => {
    expect(assign(['A', 'A', 'B'])).toEqual(['A', 'A', 'B'])
  })

  test('si se les da la vuelta, una se aparta', () => {
    const next = assignPositions([
      { id: 'b', pos: 'A' },
      { id: 'a', pos: 'A' },
      { id: 'c', pos: 'B' },
    ])
    expect(isIncreasing(next)).toBe(true)
    expect(next[2]).toBe('B')
  })

  test('lo que entra entre dos con el mismo sitio aparta a la segunda', () => {
    const next = assign(['A', null, 'A', 'A', 'B'])
    expect(isIncreasing(next)).toBe(true)
    expect([next[0], next[4]]).toEqual(['A', 'B'])
  })

  test.each([undefined, 'Zt3'])('después de cualquier serie de cambios, el orden es el de la lista (%s)', (writer) => {
    const next = random(7)
    let positions = positionsBetween(null, null, 5)
    for (let round = 0; round < 400; round++) {
      const at = next(positions.length + 1)
      const list: (string | null)[] = [...positions]
      const kind = next(3)
      if (kind === 0) list.splice(at, 0, null)
      else if (kind === 1 && list.length > 1) list.splice(at % list.length, 1)
      else list.splice(at % list.length, 0, ...list.splice(next(list.length), 1))
      positions = assign(list, writer)
      expect(isIncreasing(positions)).toBe(true)
      expect(positions.every(isPosition)).toBe(true)
    }
  })
})

describe('assignPositions con quien escribe', () => {
  /** Escribe `count` líneas de una en una detrás de `at`, como con Intro. */
  const type = (positions: string[], at: number, count: number, writer: string) =>
    Array.from({ length: count }).reduce<string[]>((now, _, index) => {
      const list: (string | null)[] = [...now]
      list.splice(at + index, 0, null)
      return assign(list, writer)
    }, positions)

  test('un párrafo escrito a la vez en dos dispositivos queda uno detrás del otro, sin intercalarse', () => {
    const shared = assign([null, null, null], 'aaa')
    for (const at of [3, 1, 0]) {
      const here = type(shared, at, 30, 'M4x').slice(at, at + 30)
      const there = type(shared, at, 30, 'c0R').slice(at, at + 30)
      const order = [...here.map((pos) => ({ pos, who: 'aquí' })), ...there.map((pos) => ({ pos, who: 'allí' }))].sort((a, b) => (a.pos < b.pos ? -1 : 1))
      const turns = order.filter((line, index) => line.who !== order[index - 1]?.who).length
      expect(turns).toBe(2)
    }
  })

  test('tampoco si uno sigue donde lo dejó el otro', () => {
    const shared = type(assign([null], 'aaa'), 1, 4, 'M4x')
    const here = type(shared, 5, 10, 'M4x').slice(5)
    const there = type(shared, 5, 10, 'c0R').slice(5)
    const [first, second] = here[0]! < there[0]! ? [here, there] : [there, here]
    expect(isIncreasing([...first, ...second])).toBe(true)
  })

  test('escribir mucho, al final o en medio, no alarga los sitios', () => {
    const end = type(assign([null], 'aaa'), 1, 1500, 'M4x')
    expect(isIncreasing(end)).toBe(true)
    expect(Math.max(...end.map((pos) => pos.length))).toBeLessThanOrEqual(8)
    const middle = type(assign([null, null], 'aaa'), 1, 600, 'M4x')
    expect(isIncreasing(middle)).toBe(true)
    expect(Math.max(...middle.map((pos) => pos.length))).toBeLessThanOrEqual(24)
  })

  test('meter siempre la nueva encima de la anterior, tampoco', () => {
    let positions = assign([null, null], 'aaa')
    for (let i = 0; i < 600; i++) positions = assign([positions[0]!, null, ...positions.slice(1)], 'M4x')
    expect(isIncreasing(positions)).toBe(true)
    expect(Math.max(...positions.map((pos) => pos.length))).toBeLessThanOrEqual(24)
  })

  test('pegar miles de líneas de golpe cabe', () => {
    const next = assign(['A', ...Array.from({ length: 3900 }, () => null), 'B'], 'M4x')
    expect(isIncreasing(next)).toBe(true)
    expect(next.every(isPosition)).toBe(true)
  })

  test('cada vez que se abre una nota escribe otro', () => {
    expect(createWriter()).toMatch(/^[0-9A-Za-z]{3}$/)
    expect(new Set(Array.from({ length: 20 }, createWriter)).size).toBeGreaterThan(15)
  })
})

describe('isPosition', () => {
  test('solo letras y cifras, y de un largo razonable', () => {
    expect(isPosition('V01')).toBe(true)
    expect(isPosition('')).toBe(false)
    expect(isPosition('a b')).toBe(false)
    expect(isPosition('V0')).toBe(false)
    expect(isPosition('x'.repeat(500))).toBe(false)
    expect(isPosition(3)).toBe(false)
  })
})
