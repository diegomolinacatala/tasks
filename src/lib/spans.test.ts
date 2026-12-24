import { afterEach, beforeAll, describe, expect, test } from 'vitest'
import { toInstant } from './date'
import { setLanguage } from './i18n'
import { parseTask, provideEnglish } from './parse'
import * as englishParser from './parseEn'
import { daysRange } from './period'

/** Tramos de horas y de días, duraciones compuestas y lo que se les parece sin serlo, en los dos idiomas. */

// Jueves 24 de diciembre de 2026, 10:00 hora local.
const NOW = toInstant('2026-12-24', '10:00')

const parse = (input: string) => parseTask(input, NOW)
const literal = (title: string) => ({ title, date: null, time: null, duration: null, reminders: [], label: null })

beforeAll(() => provideEnglish(englishParser))
afterEach(() => setLanguage('es'))

describe('de una hora a otra', () => {
  test.each([
    ['reunión 19:00-20:00', 'reunión', '2026-12-24', '19:00', 60],
    ['reunión de 9:00-10:30', 'reunión', '2026-12-25', '09:00', 90],
    ['clase 19:00 a 20:00', 'clase', '2026-12-24', '19:00', 60],
    ['cine 19:00 - 21:30', 'cine', '2026-12-24', '19:00', 150],
    ['clase 10-12h', 'clase', '2026-12-25', '10:00', 120],
    ['clase 5-7 de la tarde', 'clase', '2026-12-24', '17:00', 120],
    ['reunión a las 5-7', 'reunión', '2026-12-24', '17:00', 120],
    ['tren 10 de la mañana a 12 del mediodía', 'tren', '2026-12-25', '10:00', 120],
    ['cena a las 21:00 hasta las 23:00', 'cena', '2026-12-24', '21:00', 120],
  ])('«%s»', (input, title, date, time, duration) => {
    expect(parse(input)).toMatchObject({ title, date, time, duration })
  })

  test.each(['partido 3-2', 'comprar 5-7 manzanas', 'dormir 7-8h', 'cita 10-12-2026', 'comprar de 5 a 7 manzanas', 'correr 1h30'])('«%s» no lleva horas', (input) => {
    expect(parse(input)).toEqual(literal(input))
  })

  test('una hora y a quién, o cuántos, no son un tramo', () => {
    expect(parse('llamar a las 5 de la tarde a 3 personas')).toMatchObject({ title: 'llamar a 3 personas', time: '17:00', duration: null })
    expect(parse('mesa 21:30 para 4 personas')).toMatchObject({ title: 'mesa para 4 personas', time: '21:30', duration: null })
  })

  test('en inglés', () => {
    setLanguage('en')
    expect(parse('meeting 19:00-20:00')).toMatchObject({ title: 'meeting', time: '19:00', duration: 60 })
    expect(parse('buy 5-7 apples')).toEqual(literal('buy 5-7 apples'))
  })
})

describe('horas y minutos', () => {
  test.each([
    ['llamar en 2 horas y 30 minutos', '12:30'],
    ['llamar en 1 hora y 15 min', '11:15'],
    ['llamar en 2 horas 15 minutos', '12:15'],
    ['llamar en 1h30', '11:30'],
    ['llamar dentro de 1 hora y cuarto', '11:15'],
  ])('«%s» avisa a las %s', (input, time) => {
    expect(parse(input)).toMatchObject({ title: 'llamar', date: '2026-12-24', reminders: [{ kind: 'at', at: toInstant('2026-12-24', time) }] })
  })

  test('lo que dura y lo que se avisa antes', () => {
    expect(parse('correr mañana a las 9 durante 1h 30min')).toMatchObject({ title: 'correr', time: '09:00', duration: 90 })
    expect(parse('correr durante 1h30 mañana a las 9')).toMatchObject({ title: 'correr', time: '09:00', duration: 90 })
    expect(parse('avísame 1 hora y 30 minutos antes del vuelo mañana a las 10')).toMatchObject({ title: 'vuelo', time: '10:00', reminders: [{ kind: 'before', minutes: 90 }] })
  })

  test('otra cantidad detrás no se suma', () => {
    expect(parse('avisar en 2 horas y 30 personas').title).toContain('30 personas')
    expect(parse('yoga a las 9 y 30 minutos de cinta')).toMatchObject({ title: 'yoga y 30 minutos de cinta', time: '09:00' })
    expect(parse('tren a las 17h30')).toMatchObject({ title: 'tren', time: '17:30' })
  })

  test('en inglés', () => {
    setLanguage('en')
    expect(parse('call in 2 hours and 30 minutes')).toMatchObject({ title: 'call', reminders: [{ kind: 'at', at: toInstant('2026-12-24', '12:30') }] })
    expect(parse('call in 1 hour 15 minutes')).toMatchObject({ title: 'call', reminders: [{ kind: 'at', at: toInstant('2026-12-24', '11:15') }] })
    expect(parse('call in an hour and 10 minutes')).toMatchObject({ title: 'call', reminders: [{ kind: 'at', at: toInstant('2026-12-24', '11:10') }] })
    expect(parse('run tomorrow at 9am for 1h 30m')).toMatchObject({ title: 'run', duration: 90 })
    expect(parse('run tomorrow at 9am for 1h30')).toMatchObject({ title: 'run', duration: 90 })
    expect(parse('call in an hour and a half')).toMatchObject({ reminders: [{ kind: 'at', at: toInstant('2026-12-24', '11:30') }] })
  })
})

describe('de un día a otro', () => {
  test.each([
    ['vacaciones del lunes 28 al jueves 31', '2026-12-28', '2026-12-31'],
    ['vacaciones entre el 28 y el 31 de diciembre', '2026-12-28', '2026-12-31'],
    ['vacaciones del 28/12 al 3/1', '2026-12-28', '2027-01-03'],
    ['vacaciones del 28 de diciembre al 3', '2026-12-28', '2027-01-03'],
    ['vacaciones del 5 al 9 ene', '2027-01-05', '2027-01-09'],
    // Ya ha empezado: es este, no el del año que viene.
    ['vacaciones del 21 al 27 de diciembre', '2026-12-24', '2026-12-27'],
    ['vacaciones del 22 al 26', '2026-12-24', '2026-12-26'],
    ['vacaciones del 5 al 9', '2027-01-05', '2027-01-09'],
  ])('«%s»', (input, date, until) => {
    expect(parse(input)).toMatchObject({ title: 'vacaciones', date, until })
  })

  test('el último día ya solo es ese día', () => {
    const task = parse('viaje del 21 al 24 de diciembre')
    expect(task).toMatchObject({ title: 'viaje', date: '2026-12-24' })
    expect(task.until).toBeUndefined()
  })

  test.each([
    ['trip from Dec 27 to Dec 30', '2026-12-27', '2026-12-30'],
    ['trip Dec 28 - Jan 3', '2026-12-28', '2027-01-03'],
    ['trip March 3-5', '2027-03-03', '2027-03-05'],
    ['trip Dec 20-27', '2026-12-24', '2026-12-27'],
    ['trip between Dec 27 and 30', '2026-12-27', '2026-12-30'],
    ['trip from 5 to 9 march', '2027-03-05', '2027-03-09'],
    ['trip from the 5th to the 9th', '2027-01-05', '2027-01-09'],
    ['trip from monday 28 to thursday 31', '2026-12-28', '2026-12-31'],
  ])('en inglés, «%s»', (input, date, until) => {
    setLanguage('en')
    expect(parse(input)).toMatchObject({ title: 'trip', date, until })
  })

  test('en inglés, un día con su tramo de horas sigue siendo un día', () => {
    setLanguage('en')
    expect(parse('meeting March 3 5-7pm')).toMatchObject({ title: 'meeting', date: '2027-03-03', time: '17:00', duration: 120 })
  })

  test('daysRange', () => {
    expect(daysRange('2027-01-01', { day: 28 }, { day: 3 })).toEqual({ start: '2027-01-28', end: '2027-02-03', kind: 'range' })
    expect(daysRange('2027-01-01', { day: 28 }, { day: 3, month: 1 })).toEqual({ start: '2027-01-01', end: '2027-01-03', kind: 'range' })
    expect(daysRange('2026-12-24', { day: 5, month: 1 }, { day: 3, month: 10 })).toBeNull()
    expect(daysRange('2026-12-24', { day: 40 }, { day: 41 })).toBeNull()
  })
})

describe('lo que parece un día y no lo es', () => {
  test('Domingo puede ser una persona', () => {
    expect(parse('llamar a Domingo mañana')).toMatchObject({ title: 'llamar a Domingo', date: '2026-12-25', time: null })
    expect(parse('cenar con Domingo el viernes')).toMatchObject({ title: 'cenar con Domingo', date: '2026-12-25' })
    expect(parse('llamar a Domingo')).toEqual(literal('llamar a Domingo'))
    expect(parse('misa el domingo')).toMatchObject({ title: 'misa', date: '2026-12-27' })
    expect(parse('casa rural del sábado al domingo')).toMatchObject({ title: 'casa rural', date: '2026-12-26', until: '2026-12-27' })
  })

  test('en inglés, lo que se cuenta con un ordinal', () => {
    setLanguage('en')
    expect(parse('clean the 5th floor')).toEqual(literal('clean the 5th floor'))
    expect(parse('meet on the 5th floor')).toEqual(literal('meet on the 5th floor'))
    expect(parse('pay rent on the 5th')).toMatchObject({ title: 'pay rent', date: '2027-01-05' })
  })
})
