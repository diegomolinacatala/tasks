import { describe, expect, test } from 'vitest'
import type { SharedBasket, ShoppingItem } from '../types'
import { basketsAt, normalizeBaskets, sortedBaskets } from './baskets'

const item = (id: string, done = false): ShoppingItem => ({ id, name: id, qty: null, done, order: 0, createdAt: 0, doneAt: done ? 1 : null })
const room = (letter: string) => letter.repeat(22)
const link = (letter: string) => ({ room: room(letter), key: 'k'.repeat(43), member: 'miembro-1', token: 't'.repeat(43), owner: true })

const basket = (letter: string, partial: Partial<SharedBasket> = {}): SharedBasket => ({
  id: room(letter),
  name: letter,
  items: [],
  history: [],
  placeId: null,
  order: 0,
  link: link(letter),
  ...partial,
})

const own = (placeId: string | null, items: ShoppingItem[] = []) => ({ items, history: [], placeId })

describe('basketsAt: qué abre el aviso de una tienda', () => {
  const piso = basket('p', { name: 'Piso', placeId: 'mercadona', items: [item('Pan'), item('Leche', true)], order: 2 })
  const familia = basket('f', { name: 'Familia', placeId: 'mercadona', items: [item('Vino')], order: 1 })
  const otra = basket('o', { name: 'Otra', placeId: 'consum', items: [item('Pilas')] })

  test('la compartida que avisa allí, no la propia', () => {
    expect(basketsAt({ shopping: own(null, [item('Arroz')]), baskets: [piso, otra] }, 'mercadona')).toEqual([{ id: piso.id, name: 'Piso', pending: 1 }])
  })

  test('si son varias, todas: la propia primero y las demás en su orden', () => {
    const found = basketsAt({ shopping: own('mercadona', [item('Arroz'), item('Atún')]), baskets: [piso, familia, otra] }, 'mercadona')
    expect(found.map(({ name, pending }) => [name, pending])).toEqual([
      [null, 2],
      ['Familia', 1],
      ['Piso', 1],
    ])
  })

  test('las que ya no tienen nada pendiente no cuentan si queda otra', () => {
    expect(basketsAt({ shopping: own('mercadona', [item('Arroz', true)]), baskets: [piso] }, 'mercadona').map(({ name }) => name)).toEqual(['Piso'])
  })

  test('comprado ya todo por otro, la que avisaba allí', () => {
    const vacia = { ...piso, items: [item('Pan', true)] }
    expect(basketsAt({ shopping: own(null), baskets: [vacia, familia].map((b) => ({ ...b, items: [] })) }, 'mercadona').map(({ name }) => name)).toEqual(['Familia'])
    expect(basketsAt({ shopping: own(null), baskets: [vacia] }, 'mercadona')).toEqual([{ id: vacia.id, name: 'Piso', pending: 0 }])
  })

  test('nada avisa allí', () => {
    expect(basketsAt({ shopping: own(null), baskets: [otra] }, 'mercadona')).toEqual([])
    expect(basketsAt({ shopping: own(null), baskets: [basket('s')] }, null)).toEqual([])
  })
})

describe('normalizeBaskets', () => {
  test('sin repetidas ni las que no traen sus credenciales; sin tope: cortar sería perder la cesta', () => {
    const many = Array.from({ length: 15 }, (_, index) => basket(String.fromCharCode(97 + index)))
    const result = normalizeBaskets([...many, many[0], { ...basket('z'), link: null }, null], new Set())
    expect(result.map(({ id }) => id)).toEqual(many.map(({ id }) => id))
  })

  test('a igual orden, siempre el mismo', () => {
    expect(sortedBaskets([basket('b'), basket('a'), basket('c', { order: -1 })]).map(({ name }) => name)).toEqual(['c', 'a', 'b'])
  })
})
