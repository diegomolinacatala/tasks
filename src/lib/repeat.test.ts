import { describe, expect, test } from 'vitest'
import { toInstant } from './date'
import { parseRoutine, readRepeat, routineLabel } from './repeat'

const NOW = toInstant('2026-09-29', '12:00')

describe('parseRoutine', () => {
  test('"todos los días a las 10": cada día, con hora', () => {
    expect(parseRoutine('Tomar creatina todos los días a las 10', NOW)).toEqual({
      title: 'Tomar creatina',
      days: [1, 2, 3, 4, 5, 6, 7],
      time: '10:00',
      label: 'Cada día · 10:00',
    })
  })

  test('la frase puede ir delante y el título empieza en mayúscula', () => {
    expect(parseRoutine('cada día a las 22:30 leer', NOW)).toMatchObject({ title: 'Leer', time: '22:30' })
  })

  test('sin hora es una rutina sin aviso', () => {
    expect(parseRoutine('beber agua a diario', NOW)).toMatchObject({ title: 'Beber agua', time: null, label: 'Cada día' })
  })

  test('días sueltos: "los lunes y jueves", con la hora como en cualquier tarea ("a las 7" es por la tarde)', () => {
    expect(parseRoutine('gimnasio los lunes y jueves a las 7', NOW)).toMatchObject({ title: 'Gimnasio', days: [1, 4], time: '19:00' })
    expect(parseRoutine('gimnasio los lunes y jueves a las 7 de la mañana', NOW)?.time).toBe('07:00')
  })

  test('"cada martes", "todos los viernes"', () => {
    expect(parseRoutine('sacar la basura cada martes', NOW)?.days).toEqual([2])
    expect(parseRoutine('todos los viernes cena con amigos', NOW)?.days).toEqual([5])
  })

  test('varios días con comas', () => {
    expect(parseRoutine('inglés los lunes, miércoles y viernes', NOW)).toMatchObject({ title: 'Inglés', days: [1, 3, 5] })
  })

  test('entre semana y fines de semana', () => {
    expect(parseRoutine('regar las plantas entre semana', NOW)?.days).toEqual([1, 2, 3, 4, 5])
    expect(parseRoutine('correr los fines de semana', NOW)?.days).toEqual([6, 7])
    expect(parseRoutine('fichar todos los días laborables', NOW)?.days).toEqual([1, 2, 3, 4, 5])
  })

  test('"todas las mañanas" pone la hora de la mañana', () => {
    expect(parseRoutine('meditar todas las mañanas', NOW)).toMatchObject({ title: 'Meditar', time: '09:00' })
  })

  test('un día concreto no es una rutina', () => {
    expect(parseRoutine('gimnasio el lunes a las 7', NOW)).toBeNull()
    expect(parseRoutine('comprar pan mañana', NOW)).toBeNull()
  })

  test('sin título no hay rutina', () => {
    expect(parseRoutine('todos los días', NOW)).toBeNull()
  })
})

describe('de un día a otro y listas de días', () => {
  test.each([
    ['gimnasio de lunes a jueves', [1, 2, 3, 4]],
    ['gimnasio de lunes a domingo', [1, 2, 3, 4, 5, 6, 7]],
    ['gimnasio de martes a sábado', [2, 3, 4, 5, 6]],
    ['gimnasio de domingo a martes', [1, 2, 7]],
    ['gimnasio lunes a viernes', [1, 2, 3, 4, 5]],
    ['gimnasio de lunes a jueves y sábados', [1, 2, 3, 4, 6]],
    ['gimnasio cada lunes y cada viernes', [1, 5]],
    ['gimnasio todos los lunes y todos los miércoles', [1, 3]],
    ['gimnasio lunes, miércoles y viernes', [1, 3, 5]],
    ['gimnasio lunes a jueves', [1, 2, 3, 4]],
    ['gimnasio lunes a domingo', [1, 2, 3, 4, 5, 6, 7]],
  ])('«%s»', (input, days) => {
    expect(parseRoutine(input, NOW)).toMatchObject({ title: 'Gimnasio', days, time: null })
  })

  test('con artículos es un plazo, y dos días sueltos no dicen que se repita', () => {
    expect(parseRoutine('gimnasio del lunes al viernes', NOW)).toBeNull()
    expect(parseRoutine('llamar el lunes a Domingo', NOW)).toBeNull()
    expect(parseRoutine('feria sábado y domingo', NOW)).toBeNull()
  })

  test('a secas y sin empezar en lunes son esos días, una vez', () => {
    expect(parseRoutine('viaje viernes a domingo', NOW)).toBeNull()
    expect(parseRoutine('cambiar cita lunes a martes', NOW)).toBeNull()
  })

  test('«la reunión de los lunes» no deja el «de»', () => {
    expect(parseRoutine('preparar la reunión de los lunes con Ana', NOW)).toMatchObject({ title: 'Preparar la reunión con Ana', days: [1] })
  })
})

describe('cada día y un número', () => {
  test.each([
    ['meditar cada día 10 minutos', 'Meditar 10 minutos'],
    ['gimnasio cada día 1 hora', 'Gimnasio 1 hora'],
    ['leer cada día 20 páginas', 'Leer 20 páginas'],
    ['andar cada día 10000 pasos', 'Andar 10000 pasos'],
    ['andar cada día 5 km', 'Andar 5 km'],
    ['comer cada día 1 manzana', 'Comer 1 manzana'],
    ['todos los días 8 vasos de agua', '8 vasos de agua'],
    ['tomar la pastilla cada día 3 veces', 'Tomar la pastilla 3 veces'],
  ])('«%s»: lo que se hace, todos los días', (input, title) => {
    expect(parseRoutine(input, NOW)).toMatchObject({ title, days: [1, 2, 3, 4, 5, 6, 7], time: null })
  })

  test.each([
    'cada día 5 pagar el alquiler',
    'pagar el alquiler cada día 5',
    'cada día 1 pagar la hipoteca',
    'pagar cada día 1 la hipoteca',
    'cada día 1 y 15 cobrar',
    'pagar la luz todos los días 15 de cada mes',
    'pagar el gimnasio cada día 5 a las 10',
  ])('«%s»: una vez al mes, no es una rutina', (input) => {
    expect(parseRoutine(input, NOW)).toBeNull()
  })
})

describe('la franja decide la hora', () => {
  test.each([
    ['pastilla cada noche a las 10', '22:00'],
    ['pastilla todas las noches a las 12', '00:00'],
    ['pastilla cada mañana a las 7', '07:00'],
    ['pastilla todas las tardes a las 7:30', '19:30'],
    ['pastilla todos los días a las 7 de la mañana', '07:00'],
    ['pastilla todos los días a las 8', '08:00'],
    ['cada mediodía pastilla', '14:00'],
  ])('«%s» → %s', (input, time) => {
    expect(parseRoutine(input, NOW)).toMatchObject({ title: 'Pastilla', days: [1, 2, 3, 4, 5, 6, 7], time })
  })

  test('pegada a los días', () => {
    expect(parseRoutine('cine los viernes noche', NOW)).toMatchObject({ title: 'Cine', days: [5], time: '21:00' })
    expect(parseRoutine('inglés los lunes y jueves tarde a las 5', NOW)).toMatchObject({ title: 'Inglés', days: [1, 4], time: '17:00' })
    expect(parseRoutine('los viernes noche de pelis', NOW)).toMatchObject({ title: 'Noche de pelis', days: [5], time: null })
  })
})

describe('pedida como un aviso', () => {
  test('su hora es la de la rutina', () => {
    expect(parseRoutine('recuérdame todos los días a las 9 que tome la pastilla', NOW)).toMatchObject({ title: 'Tomar la pastilla', time: '09:00' })
    expect(parseRoutine('tomar la pastilla, recuérdamelo cada noche a las 10', NOW)).toMatchObject({ title: 'Tomar la pastilla', time: '22:00' })
    expect(parseRoutine('avísame los lunes a las 8 de sacar la basura', NOW)).toMatchObject({ title: 'Sacar la basura', days: [1], time: '08:00' })
  })

  test('sin hora, a las 9, como el aviso de un día', () => {
    expect(parseRoutine('recuérdame cada lunes sacar la basura', NOW)).toMatchObject({ title: 'Sacar la basura', days: [1], time: '09:00' })
  })

  test('las muletillas no son del título', () => {
    expect(parseRoutine('tengo que beber agua todos los días', NOW)).toMatchObject({ title: 'Beber agua', time: null })
    expect(parseRoutine('¿me recuerdas que todos los lunes tengo que sacar la basura?', NOW)).toMatchObject({ title: 'Sacar la basura', time: null })
  })
})

describe('cada semana', () => {
  // Viernes 11 de septiembre de 2026.
  const friday = new Date(2026, 8, 11, 10).getTime()

  test('sin día, el de hoy', () => {
    expect(parseRoutine('ir en bici cada semana', friday)).toMatchObject({ title: 'Ir en bici', days: [5], label: 'Los viernes' })
  })

  test('con un día dicho, ese', () => {
    expect(parseRoutine('bici todas las semanas el martes a las 7', friday)).toMatchObject({ title: 'Bici', days: [2], time: '19:00' })
  })
})

test('readRepeat devuelve el texto sin la frase', () => {
  expect(readRepeat('Tomar creatina todos los días')).toEqual({ days: [1, 2, 3, 4, 5, 6, 7], rest: 'Tomar creatina', part: null })
})

test('routineLabel', () => {
  expect(routineLabel([1, 2, 3, 4, 5], '08:05')).toBe('Entre semana · 8:05')
  expect(routineLabel([6], null)).toBe('Los sábados')
})
