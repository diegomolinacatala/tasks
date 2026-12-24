import { describe, expect, test } from 'vitest'
import { parseShoppingItem, parseShoppingText } from './shoppingParse'

describe('parseShoppingItem', () => {
  test('un nombre suelto, con mayúscula inicial y sin espacios de más', () => {
    expect(parseShoppingItem('  pan   de molde ')).toEqual({ name: 'Pan de molde', qty: null })
  })

  test('la cantidad delante, con su unidad', () => {
    expect(parseShoppingItem('2 kg de arroz')).toEqual({ name: 'Arroz', qty: '2 kg' })
    expect(parseShoppingItem('1,5 l de leche')).toEqual({ name: 'Leche', qty: '1,5 l' })
    expect(parseShoppingItem('3 latas atún')).toEqual({ name: 'Atún', qty: '3 latas' })
    expect(parseShoppingItem('media docena de huevos')).toEqual({ name: 'Huevos', qty: '½ docena' })
    expect(parseShoppingItem('2 bottles of water')).toEqual({ name: 'Water', qty: '2 bottles' })
  })

  test('una cifra sola delante es cuántas', () => {
    expect(parseShoppingItem('3 manzanas')).toEqual({ name: 'Manzanas', qty: '3' })
  })

  test('la cantidad detrás con una equis', () => {
    expect(parseShoppingItem('pan x2')).toEqual({ name: 'Pan', qty: '×2' })
    expect(parseShoppingItem('pan x 3')).toEqual({ name: 'Pan', qty: '×3' })
    expect(parseShoppingItem('Pilas AA × 4')).toEqual({ name: 'Pilas AA', qty: '×4' })
    expect(parseShoppingItem('2 x pan')).toEqual({ name: 'Pan', qty: '2' })
  })

  test('una equis que es la última letra del nombre no es cantidad', () => {
    expect(parseShoppingItem('Kleenex 2')).toEqual({ name: 'Kleenex 2', qty: null })
    expect(parseShoppingItem('Durex')).toEqual({ name: 'Durex', qty: null })
  })

  test('un nombre que empieza por número pero no es cantidad se queda entero', () => {
    expect(parseShoppingItem('7up')).toEqual({ name: '7up', qty: null })
  })

  test('nada sin nombre', () => {
    expect(parseShoppingItem('   ')).toBeNull()
    expect(parseShoppingItem('2 kg de ')).toBeNull()
    expect(parseShoppingItem('un bote de')).toBeNull()
  })

  test.each([
    ['dos kilos de patatas', 'Patatas', '2 kilos'],
    ['un litro de leche', 'Leche', '1 litro'],
    ['una docena de huevos', 'Huevos', '1 docena'],
    ['2 botes de tomate', 'Tomate', '2 botes'],
    ['un bote de tomate', 'Tomate', '1 bote'],
    ['tres barras de pan', 'Pan', '3 barras'],
    ['2 rollos de papel de cocina', 'Papel de cocina', '2 rollos'],
    ['kilo de naranjas', 'Naranjas', '1 kilo'],
    ['kilo y medio de patatas', 'Patatas', '1½ kilos'],
    ['2 kilos y medio de patatas', 'Patatas', '2½ kilos'],
    ['un cuarto de kilo de jamón', 'Jamón', '¼ kilo'],
    ['a gallon of milk', 'Milk', '1 gallon'],
    ['two loaves of bread', 'Bread', '2 loaves'],
    ['half a dozen eggs', 'Eggs', '½ dozen'],
    ['a pound and a half of ham', 'Ham', '1½ pounds'],
  ])('la cantidad en palabras: «%s»', (input, name, qty) => {
    expect(parseShoppingItem(input)).toEqual({ name, qty })
  })

  test.each([
    ['1/2 kg de carne', 'Carne', '½ kg'],
    ['3/4 de kilo de ternera', 'Ternera', '¾ kilo'],
    ['2 1/2 kg de patatas', 'Patatas', '2½ kg'],
    ['1/2 melón', 'Melón', '½'],
  ])('una fracción: «%s»', (input, name, qty) => {
    expect(parseShoppingItem(input)).toEqual({ name, qty })
  })

  test('un número en palabras sin unidad: cuántas, si van en plural', () => {
    expect(parseShoppingItem('dos manzanas')).toEqual({ name: 'Manzanas', qty: '2' })
    expect(parseShoppingItem('two avocados')).toEqual({ name: 'Avocados', qty: '2' })
    expect(parseShoppingItem('seven up')).toEqual({ name: 'Seven up', qty: null })
    expect(parseShoppingItem('tres en raya')).toEqual({ name: 'Tres en raya', qty: null })
  })

  test('«un» y «una» son el artículo', () => {
    expect(parseShoppingItem('una lechuga')).toEqual({ name: 'Lechuga', qty: null })
    expect(parseShoppingItem('una barra energética')).toEqual({ name: 'Barra energética', qty: null })
    expect(parseShoppingItem('an avocado')).toEqual({ name: 'Avocado', qty: null })
    expect(parseShoppingItem('un poco de sal')).toEqual({ name: 'Un poco de sal', qty: null })
  })

  test('la cifra pegada a su unidad, y la unidad con tilde', () => {
    expect(parseShoppingItem('500g de harina')).toEqual({ name: 'Harina', qty: '500 g' })
    expect(parseShoppingItem('2x pan')).toEqual({ name: 'Pan', qty: '2' })
    expect(parseShoppingItem('un cartón de leche')).toEqual({ name: 'Leche', qty: '1 cartón' })
  })

  test('una unidad sola es lo que hay que comprar', () => {
    expect(parseShoppingItem('2 botellas')).toEqual({ name: 'Botellas', qty: '2' })
    expect(parseShoppingItem('una caja')).toEqual({ name: 'Caja', qty: null })
    expect(parseShoppingItem('una lata de atún')).toEqual({ name: 'Atún', qty: '1 lata' })
    expect(parseShoppingItem('lata de atún')).toEqual({ name: 'Lata de atún', qty: null })
  })

  test('las bolsas de basura no son bolsas con basura', () => {
    expect(parseShoppingItem('2 bolsas de basura')).toEqual({ name: 'Bolsas de basura', qty: '2' })
    expect(parseShoppingItem('2 bolsas de patatas')).toEqual({ name: 'Patatas', qty: '2 bolsas' })
  })
})

describe('parseShoppingText', () => {
  test('varias cosas separadas por comas y por "y"', () => {
    expect(parseShoppingText('pan, leche y huevos')).toEqual([
      { name: 'Pan', qty: null },
      { name: 'Leche', qty: null },
      { name: 'Huevos', qty: null },
    ])
  })

  test('la coma de un decimal no separa', () => {
    expect(parseShoppingText('1,5 l de leche, pan,2 kg de arroz')).toEqual([
      { name: 'Leche', qty: '1,5 l' },
      { name: 'Pan', qty: null },
      { name: 'Arroz', qty: '2 kg' },
    ])
  })

  test('«kilo y medio» es una cantidad; «pan y medio kilo», dos cosas', () => {
    expect(parseShoppingText('kilo y medio de patatas y pan')).toEqual([
      { name: 'Patatas', qty: '1½ kilos' },
      { name: 'Pan', qty: null },
    ])
    expect(parseShoppingText('pan y medio kilo de carne')).toEqual([
      { name: 'Pan', qty: null },
      { name: 'Carne', qty: '½ kilo' },
    ])
    expect(parseShoppingText('cuarto y mitad de jamón')).toEqual([{ name: 'Cuarto y mitad de jamón', qty: null }])
    expect(parseShoppingText('half and half')).toEqual([{ name: 'Half and half', qty: null }])
  })

  test('la «y» detrás de una coma no es parte del nombre', () => {
    expect(parseShoppingText('pan, leche, y huevos').map((draft) => draft.name)).toEqual(['Pan', 'Leche', 'Huevos'])
    expect(parseShoppingText('milk, eggs, and bread').map((draft) => draft.name)).toEqual(['Milk', 'Eggs', 'Bread'])
  })

  test('«un kilo de carne y medio litro de nata» son dos cosas', () => {
    expect(parseShoppingText('un kilo de carne y medio litro de nata')).toEqual([
      { name: 'Carne', qty: '1 kilo' },
      { name: 'Nata', qty: '½ litro' },
    ])
  })

  test('«e» delante de «i» también une: «pan e higos»', () => {
    expect(parseShoppingText('pan e higos').map((draft) => draft.name)).toEqual(['Pan', 'Higos'])
  })

  test('cada una con su cantidad, también en inglés', () => {
    expect(parseShoppingText('2 kg de arroz; pan x2 and 3 apples')).toEqual([
      { name: 'Arroz', qty: '2 kg' },
      { name: 'Pan', qty: '×2' },
      { name: 'Apples', qty: '3' },
    ])
    expect(parseShoppingText('2 bottles of water and bread')).toEqual([
      { name: 'Water', qty: '2 bottles' },
      { name: 'Bread', qty: null },
    ])
  })
})
