import { describe, expect, test } from 'vitest'
import { toInstant } from './date'
import { parseTask } from './parse'

/** El día y la hora que se dicen a la vez: las doce, la madrugada, la franja pegada al día, el día de un aviso. */

// Viernes 11 de septiembre de 2026, 10:00 hora local.
const NOW = toInstant('2026-09-11', '10:00')

// Miércoles 23 de diciembre de 2026, 12:00: a mediodía y con el año a punto de acabar.
const XMAS = toInstant('2026-12-23', '12:00')

const parse = (input: string, now = NOW) => parseTask(input, now)
const literal = (title: string) => ({ title, date: null, time: null, duration: null, reminders: [], label: null })

describe('las doce', () => {
  test.each([
    ['comer a las 12 de la mañana', '12:00', null],
    ['comer a las 12 y media de la mañana', '12:30', null],
    ['comer mañana por la mañana a las 12', '12:00', null],
    ['comer de 10 a 12 de la mañana', '10:00', 120],
    ['comer de 12 a 2 de la tarde', '12:00', 120],
    ['comer a las 12 de la madrugada', '00:00', null],
    ['comer de 12 a 2 am', '00:00', 120],
  ])('«%s»', (input, time, duration) => {
    expect(parse(input, XMAS)).toMatchObject({ title: 'comer', time, duration })
  })
})

describe('«hoy a las 8» cuando las de la mañana ya han pasado', () => {
  test.each([
    ['cena hoy a las 8', '2026-12-23', '20:00', null],
    ['cena hoy a las 8:30', '2026-12-23', '20:30', null],
    ['cena hoy a las 9 menos cuarto', '2026-12-23', '20:45', null],
    ['cena hoy de las 8 a las 10', '2026-12-23', '20:00', 120],
    // Las 12 de hoy, a mediodía, solo pueden ser las de la noche: ya es mañana.
    ['cena hoy a las 12', '2026-12-24', '00:00', null],
  ])('«%s»', (input, date, time, duration) => {
    expect(parse(input, XMAS)).toMatchObject({ title: 'cena', date, time, duration })
  })

  test.each([
    ['por la mañana aún no ha pasado', 'cena hoy a las 8', toInstant('2026-12-23', '07:00'), '08:00'],
    ['de noche ya no queda ninguna', 'cena hoy a las 8', toInstant('2026-12-23', '22:00'), '08:00'],
    ['la franja dicha manda', 'cena hoy a las 8 de la mañana', XMAS, '08:00'],
    ['con el cero delante es de la mañana', 'cena hoy a las 08:00', XMAS, '08:00'],
    ['lo que está en marcha no ha pasado', 'cena hoy de las 11 a las 2', XMAS, '11:00'],
  ])('%s', (_, input, now, time) => {
    expect(parse(input, now)).toMatchObject({ date: '2026-12-23', time })
  })

  test('lo que se cuenta en pasado se queda en su hora', () => {
    expect(parse('hoy a las 9 tenía que llamar a Rocío', XMAS)).toMatchObject({ title: 'Llamar a Rocío', date: '2026-12-23', time: '09:00' })
  })

  test('sin decir el día, una hora que ya pasó sigue siendo de mañana', () => {
    expect(parse('cena a las 8', XMAS)).toMatchObject({ date: '2026-12-24', time: '08:00' })
  })
})

describe('la noche de un día acaba en el siguiente', () => {
  test.each([
    ['brindar a las 12 de la noche', '2026-12-24', '00:00'],
    ['brindar esta noche a las 12', '2026-12-24', '00:00'],
    ['brindar hoy a las 12 de la noche', '2026-12-24', '00:00'],
    ['brindar mañana a las 12 de la noche', '2026-12-25', '00:00'],
    ['brindar mañana a las 12 y media de la noche', '2026-12-25', '00:30'],
    ['brindar el viernes por la noche a las 12', '2026-12-26', '00:00'],
    ['brindar el 31 de diciembre a las 12 de la noche', '2027-01-01', '00:00'],
    ['brindar mañana a las 24:00', '2026-12-25', '00:00'],
    ['brindar mañana a medianoche', '2026-12-25', '00:00'],
    ['brindar esta noche a la 1', '2026-12-24', '01:00'],
    ['brindar mañana a las 2 de la noche', '2026-12-25', '02:00'],
    // Un cuarto de hora antes de las doce todavía es ese día.
    ['brindar mañana a las 12 menos cuarto de la noche', '2026-12-24', '23:45'],
    // La madrugada y las 0:00 son del día que se dice.
    ['brindar mañana a la 1 de la madrugada', '2026-12-24', '01:00'],
    ['brindar mañana a las 0:00', '2026-12-24', '00:00'],
  ])('«%s»', (input, date, time) => {
    expect(parse(input, XMAS)).toMatchObject({ title: 'brindar', date, time })
  })

  test.each([
    ['fiesta de las 10 a las 12 de la noche', '22:00', 120],
    ['fiesta de las 10 a la 1 de la noche', '22:00', 180],
    ['fiesta esta noche de las 9 a las 11', '21:00', 120],
    ['fiesta esta noche de las 10 a las 2', '22:00', 240],
  ])('tramo: «%s»', (input, time, duration) => {
    expect(parse(input, XMAS)).toMatchObject({ title: 'fiesta', date: '2026-12-23', time, duration })
  })
})

describe('el día dicho en el aviso es del aviso', () => {
  const at = (day: string, time: string) => ({ kind: 'at', at: toInstant(day, time) })
  const onTime = { kind: 'before', minutes: 0 }

  test.each([
    ['médico el lunes, avísame mañana a las 9', null, [at('2026-12-24', '09:00')]],
    ['médico el lunes a las 9, recuérdamelo el domingo a las 20:00', '09:00', [at('2026-12-27', '20:00')]],
    ['médico el lunes a las 9, recuérdamelo el domingo por la noche a las 10', '09:00', [at('2026-12-27', '22:00')]],
    ['médico el lunes, avísame a las 9 de mañana', null, [at('2026-12-24', '09:00')]],
    ['médico el lunes, avísame a las 10 de la mañana del domingo', null, [at('2026-12-27', '10:00')]],
    ['médico el lunes, avísame esta noche', null, [at('2026-12-23', '21:00')]],
    ['médico el lunes, avísame hoy a las 8', null, [at('2026-12-23', '20:00')]],
    ['médico el lunes, recuérdamelo el día 26 a las 11', null, [at('2026-12-26', '11:00')]],
    ['médico el lunes, avísame ese mismo día a las 8', null, [at('2026-12-28', '08:00')]],
    ['médico el lunes a las 12, avísame esa misma mañana', '12:00', [at('2026-12-28', '09:00')]],
    ['médico el lunes, avísame en 2 días', null, [at('2026-12-25', '09:00')]],
    // Sin hora, a las 9; "la víspera" y "la noche anterior", a las 21:00 del día de antes.
    ['médico el lunes, avísame el día antes', null, [at('2026-12-27', '09:00')]],
    ['médico el lunes, avísame dos días antes y el mismo día', null, [at('2026-12-26', '09:00'), at('2026-12-28', '09:00')]],
    ['médico el lunes, avísame mañana', null, [at('2026-12-24', '09:00')]],
    ['médico el lunes a las 12 y recuérdamelo el domingo', '12:00', [at('2026-12-27', '09:00')]],
    ['médico el lunes a las 12, también avísame el domingo', '12:00', [at('2026-12-27', '09:00')]],
    ['médico el lunes a las 9 y recuérdamelo la noche anterior', '09:00', [at('2026-12-27', '21:00')]],
    ['médico el lunes a las 9, avísame la víspera', '09:00', [at('2026-12-27', '21:00')]],
    ['médico el lunes a las 9, avísame la noche anterior a las 8', '09:00', [at('2026-12-27', '20:00')]],
    ['médico el lunes a las 9, recuérdamelo la noche de antes', '09:00', [at('2026-12-27', '21:00')]],
    // Varios seguidos.
    ['médico el lunes, avísame mañana a las 9 y el domingo a las 20:00', null, [at('2026-12-24', '09:00'), at('2026-12-27', '20:00')]],
    ['médico el lunes, avísame el sábado y el domingo', null, [at('2026-12-26', '09:00'), at('2026-12-27', '09:00')]],
    ['médico el lunes, avísame el sábado y el domingo a las 20:00', null, [at('2026-12-26', '20:00'), at('2026-12-27', '20:00')]],
  ])('«%s»', (input, time, reminders) => {
    expect(parse(input, XMAS)).toMatchObject({ title: 'médico', date: '2026-12-28', time, reminders })
  })

  test('si no se dice otro día, la tarea es para el del aviso', () => {
    expect(parse('comprar pan, recuérdamelo mañana a las 9', XMAS)).toMatchObject({
      title: 'comprar pan',
      date: '2026-12-24',
      time: null,
      reminders: [at('2026-12-24', '09:00')],
      label: 'Mañana 9:00',
    })
    expect(parse('cena a las 21, avísame mañana a las 12', XMAS)).toMatchObject({ date: '2026-12-24', time: '21:00', reminders: [at('2026-12-24', '12:00')] })
    expect(parse('recuérdame mañana llamar a Ana', XMAS)).toMatchObject({ title: 'Llamar a Ana', date: '2026-12-24', reminders: [at('2026-12-24', '09:00')] })
    // La hora de la tarea ya avisa: el día es suyo y no hay otro aviso a las 9.
    expect(parse('recuérdame el viernes recoger el traje a las 18', XMAS)).toMatchObject({ date: '2026-12-25', time: '18:00', reminders: [onTime] })
    // Las 9 de hoy ya pasaron: queda el día.
    expect(parse('llamar a Ana, recuérdamelo hoy', XMAS)).toMatchObject({ title: 'llamar a Ana', date: '2026-12-23', reminders: [] })
  })

  test('la petición que abre la frase con día y hora los da a la tarea, si no se dicen otros', () => {
    const task = { title: 'Llamar a Ana', date: '2026-12-25', time: '10:00', reminders: [onTime], label: 'Vie 25 dic 10:00' }
    expect(parse('recuérdame el viernes a las 10 llamar a Ana', XMAS)).toMatchObject(task)
    expect(parse('recuérdame el viernes a las 10 que llame a Ana', XMAS)).toMatchObject(task)
    expect(parse('bueno, recuérdame a las 10 del viernes que tengo que llamar a Ana', XMAS)).toMatchObject(task)
    expect(parse('¿me puedes recordar el viernes a las 10 llamar a Ana?', XMAS)).toMatchObject(task)
    expect(parse('recuérdame el viernes a las 10 llamar a Ana y avísame media hora antes', XMAS)).toMatchObject({ ...task, reminders: [{ kind: 'before', minutes: 30 }], label: 'Vie 25 dic 10:00 · 30 min antes' })
    expect(parse('recuérdame esta noche sacar la basura', XMAS)).toMatchObject({ title: 'Sacar la basura', date: '2026-12-23', time: '21:00' })
    expect(parse('recuérdame mañana por la tarde sacar la basura', XMAS)).toMatchObject({ title: 'Sacar la basura', date: '2026-12-24', time: '18:00' })
    // Con otro día, cada uno el suyo.
    expect(parse('recuérdame el viernes a las 10 que el lunes tengo médico', XMAS)).toMatchObject({
      title: 'Médico',
      date: '2026-12-28',
      time: null,
      reminders: [at('2026-12-25', '10:00')],
    })
  })

  test('la petición sola, con su día y su hora, es la tarea', () => {
    expect(parse('avísame mañana a las 9', XMAS)).toMatchObject({ title: 'avísame', date: '2026-12-24', time: '09:00', reminders: [onTime] })
    expect(parse('avísame a las 9', XMAS)).toMatchObject({ title: 'avísame', date: '2026-12-24', time: '09:00', reminders: [onTime] })
  })

  test('la petición se lleva su «que» y el verbo queda en infinitivo', () => {
    expect(parse('recuérdame a las 5 que llame a Ana', XMAS)).toMatchObject({ title: 'Llamar a Ana', reminders: [at('2026-12-23', '17:00')] })
    expect(parse('avísame el domingo a las 9 de sacar la basura', XMAS)).toMatchObject({ title: 'Sacar la basura', date: '2026-12-27' })
  })

  test('el día que va detrás de «que» es de la tarea, no del aviso', () => {
    expect(parse('recuérdame que mañana tengo que llamar a Ana', XMAS)).toMatchObject({ title: 'Llamar a Ana', date: '2026-12-24', reminders: [] })
    expect(parse('recuérdame que el lunes a las 9 tengo médico', XMAS)).toMatchObject({ title: 'Médico', date: '2026-12-28', time: '09:00', reminders: [onTime] })
    expect(parse('avísame a las 9 y mañana comprar pan', XMAS)).toMatchObject({ title: 'Comprar pan', date: '2026-12-24', reminders: [at('2026-12-24', '09:00')] })
    expect(parse('el lunes a las 9 avísame de que tengo que llamar a Ana', XMAS)).toMatchObject({ title: 'Llamar a Ana', date: '2026-12-28', time: '09:00' })
  })

  test('«el 30» delante de la petición es un día', () => {
    expect(parse('cumpleaños de Ana el 30, avísame el día antes', XMAS)).toMatchObject({ title: 'cumpleaños de Ana', date: '2026-12-30', reminders: [at('2026-12-29', '09:00')] })
    expect(parse('cumpleaños de Ana el 30 y recuérdamelo mañana', XMAS)).toMatchObject({ title: 'cumpleaños de Ana', date: '2026-12-30', reminders: [at('2026-12-24', '09:00')] })
    expect(parse('aparcar en el 5, avísame a las 17', XMAS)).toMatchObject({ title: 'aparcar en el 5', date: '2026-12-23' })
  })

  test('recordarle algo a alguien es la tarea', () => {
    expect(parse('recordar mañana a Juan la cita', XMAS)).toMatchObject({ title: 'recordar a Juan la cita', date: '2026-12-24', reminders: [] })
  })

  test('una hora de aviso sin día que ya pasó es de mañana', () => {
    expect(parse('comprar pan, avísame a las 8', XMAS)).toMatchObject({ date: '2026-12-24', reminders: [at('2026-12-24', '08:00')] })
    // Con varios, la tarea es para el día del primero que suena.
    expect(parse('tomar la pastilla, avísame a las 9 y a las 21', XMAS)).toMatchObject({ date: '2026-12-23', reminders: [at('2026-12-24', '09:00'), at('2026-12-23', '21:00')] })
  })

  test('semanas antes a una hora', () => {
    expect(parse('renovar el seguro el 15 de enero, recuérdamelo una semana antes a las 9', XMAS)).toMatchObject({
      title: 'renovar el seguro',
      date: '2027-01-15',
      time: null,
      reminders: [at('2027-01-08', '09:00')],
    })
  })

  test('la petición sola no se queda al final del título', () => {
    expect(parse('cena el viernes a las 21, recuérdamelo', XMAS)).toMatchObject({ title: 'cena', time: '21:00', reminders: [onTime] })
    expect(parse('llamar a Ana mañana y avísame', XMAS)).toMatchObject({ title: 'llamar a Ana', date: '2026-12-24', reminders: [] })
    expect(parse('algo que recordar mañana', XMAS).title).toBe('algo que recordar')
  })

  test('la etiqueta dice el día del aviso si no es el de la tarea', () => {
    expect(parse('médico el lunes, avísame mañana a las 9', XMAS).label).toBe('Lun 28 dic · Mañana 9:00')
    expect(parse('médico el lunes, avísame a las 9', XMAS).label).toBe('Lun 28 dic 9:00')
  })
})

describe('el día se lleva su preposición', () => {
  test.each([
    ['preparar la reunión del viernes', 'preparar la reunión', '2026-12-25'],
    ['estudiar para el examen del lunes', 'estudiar para el examen', '2026-12-28'],
    ['terminar para el viernes el informe', 'terminar el informe', '2026-12-25'],
    ['llevar para mañana el libro', 'llevar el libro', '2026-12-24'],
    ['pasar la cita al lunes', 'pasar la cita', '2026-12-28'],
    ['repasar la agenda de este viernes', 'repasar la agenda', '2026-12-25'],
    ['firmar el acta del próximo lunes', 'firmar el acta', '2026-12-28'],
    ['buscar piso a partir del lunes', 'buscar piso', '2026-12-28'],
    ['reservar la cena del 30/12', 'reservar la cena', '2026-12-30'],
    ['reservar la cena del sábado 26', 'reservar la cena', '2026-12-26'],
    ['pagar la factura del 30 dic', 'pagar la factura', '2026-12-30'],
    ['plan para el día 30', 'plan', '2026-12-30'],
  ])('«%s»', (input, title, date) => {
    expect(parse(input, XMAS)).toMatchObject({ title, date })
  })

  // Un límite es su propio día, como «antes del día 15»: el título queda limpio y la fecha es esa.
  test.each([
    ['entregar el informe antes del viernes', '2026-12-25'],
    ['entregar el informe antes del próximo lunes', '2026-12-28'],
    ['entregar el informe antes de mañana', '2026-12-24'],
    ['entregar el informe antes del 30/12', '2026-12-30'],
    ['entregar el informe antes del 30 de diciembre', '2026-12-30'],
  ])('límite: «%s»', (input, date) => {
    expect(parse(input, XMAS)).toMatchObject({ title: 'entregar el informe', date, time: null })
  })

  test('«a primera hora del lunes»', () => {
    expect(parse('llamar al banco a primera hora del lunes', XMAS)).toMatchObject({ title: 'llamar al banco', date: '2026-12-28', time: '08:00' })
  })

  test('un día ya pasado o «la mañana» no son una fecha', () => {
    expect(parse('revisar el acta del viernes pasado', XMAS)).toEqual(literal('revisar el acta del viernes pasado'))
    expect(parse('estudiar toda la mañana', XMAS)).toEqual(literal('estudiar toda la mañana'))
    expect(parse('comprar cola mañana', XMAS)).toMatchObject({ title: 'comprar cola', date: '2026-12-24' })
    expect(parse('reunión de una hora y media mañana', XMAS)).toMatchObject({ title: 'reunión', date: '2026-12-24', duration: 90 })
  })
})

describe('la franja pegada al día', () => {
  test.each([
    ['cena el viernes noche', 'cena', '2026-12-25', '21:00'],
    ['cena viernes noche', 'cena', '2026-12-25', '21:00'],
    ['cena el viernes 25 noche a las 10', 'cena', '2026-12-25', '22:00'],
    ['gimnasio mañana tarde', 'gimnasio', '2026-12-24', '18:00'],
    ['gimnasio mañana a la tarde', 'gimnasio', '2026-12-24', '18:00'],
    ['gimnasio mañana a la mañana', 'gimnasio', '2026-12-24', '09:00'],
    ['gimnasio lunes mañana', 'gimnasio', '2026-12-28', '09:00'],
    ['gimnasio hoy noche', 'gimnasio', '2026-12-23', '21:00'],
    ['firmar el acta en la mañana del lunes', 'firmar el acta', '2026-12-28', '09:00'],
    // Dicho de víspera, «jueves mañana» es mañana jueves; y una «noche de pelis» no es una hora.
    ['gimnasio jueves mañana', 'gimnasio', '2026-12-24', null],
    ['viernes noche de pelis', 'noche de pelis', '2026-12-25', null],
    ['mañana ir a la noche de los museos', 'Noche de los museos', '2026-12-24', null],
    ['llegar tarde el viernes', 'llegar tarde', '2026-12-25', null],
  ])('«%s»', (input, title, date, time) => {
    expect(parse(input, XMAS)).toMatchObject({ title, date, time })
  })

  test('también en el aviso', () => {
    expect(parse('médico el lunes, avísame el domingo noche', XMAS)).toMatchObject({ title: 'médico', reminders: [{ kind: 'at', at: toInstant('2026-12-27', '21:00') }] })
  })
})

describe('el fin de semana que viene no es la semana que viene', () => {
  const [weekend, following] = [
    { date: '2026-12-26', until: '2026-12-27' },
    { date: '2027-01-02', until: '2027-01-03' },
  ]

  // Entre semana, el que viene es el primero que llega, como «este» y «el próximo».
  test.each(['el fin de semana que viene', 'fin de semana que viene', 'el finde que viene', 'el próximo finde', 'para el fin de semana que viene'])('un miércoles, «%s»', (when) => {
    expect(parse(`limpiar el garaje ${when}`, XMAS)).toMatchObject({ title: 'limpiar el garaje', ...weekend })
  })

  test('en fin de semana es el siguiente', () => {
    const saturday = toInstant('2026-12-26', '12:00')
    expect(parse('limpiar el garaje el fin de semana que viene', saturday)).toMatchObject({ title: 'limpiar el garaje', ...following })
    expect(parse('limpiar el garaje el próximo finde', saturday)).toMatchObject(following)
    expect(parse('limpiar el garaje este fin de semana', saturday)).toMatchObject(weekend)
  })

  test('con un día detrás es ese día, y la semana que viene sigue siendo la semana', () => {
    expect(parse('comida el sábado del fin de semana que viene', XMAS)).toMatchObject({ title: 'comida', date: '2026-12-26' })
    expect(parse('limpiar el garaje la semana que viene', XMAS)).toMatchObject({ date: '2026-12-28', until: '2027-01-03' })
    expect(parse('reservar un fin de semana en la nieve', XMAS)).toEqual(literal('reservar un fin de semana en la nieve'))
  })
})
