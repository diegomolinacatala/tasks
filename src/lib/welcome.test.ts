import { describe, expect, test } from 'vitest'
import type { PlateId } from './welcome'
import { FULL_WELCOME, PLATE_SINCE, WELCOME_VERSION, availablePlates, normalizeWelcome, platesAfter, welcomeOnLaunch } from './welcome'

describe('welcomeOnLaunch', () => {
  test('la primera vez, entera y presentando la app', () => {
    expect(welcomeOnLaunch(true, 0)).toEqual({ after: 0, news: false })
    expect(welcomeOnLaunch(true, 0)).toBe(FULL_WELCOME)
  })

  test('quien actualiza sin haberla visto nunca la ve entera, como novedades', () => {
    expect(welcomeOnLaunch(false, 0)).toEqual({ after: 0, news: true })
  })

  test('quien ya vio la versión actual no la vuelve a ver', () => {
    expect(welcomeOnLaunch(false, WELCOME_VERSION)).toBeNull()
    expect(welcomeOnLaunch(false, WELCOME_VERSION + 3)).toBeNull()
  })

  test('tras una actualización con láminas nuevas, solo lo posterior a lo visto', () => {
    expect(welcomeOnLaunch(false, WELCOME_VERSION - 1)).toEqual({ after: WELCOME_VERSION - 1, news: true })
  })

  test('sin lugares (la PWA), la lámina de los lugares no cuenta como nueva', () => {
    expect(availablePlates(false, false)).not.toContain('places')
    expect(availablePlates(true, true)).toContain('places')
    // Quien vio la 6 en la PWA ve la 7 (el horario y la cesta son de las dos); quien vio la 5 en el
    // iPhone ve también los lugares. Sin las de la 7, quien vio la 5 en la PWA no tiene nada nuevo.
    const before7 = (calendar: boolean, places: boolean) => availablePlates(calendar, places).filter((id) => PLATE_SINCE[id] < 7 || id === 'places')
    expect(welcomeOnLaunch(false, 5, before7(false, false))).toBeNull()
    expect(welcomeOnLaunch(false, 5, before7(true, true))).toEqual({ after: 5, news: true })
    expect(welcomeOnLaunch(false, 6, availablePlates(false, false))).toEqual({ after: 6, news: true })
  })

  test('sin el widget de dictar (la PWA), su lámina no cuenta como nueva', () => {
    expect(availablePlates(false, false, false)).not.toContain('dictate')
    expect(availablePlates(true, true, true)).toContain('dictate')
    // Por defecto va con los lugares: donde hay lugares hay iPhone.
    expect(availablePlates(true, true)).toContain('dictate')
    expect(availablePlates(false, false)).not.toContain('dictate')
  })

  test('sin calendario (la PWA), la lámina del calendario no cuenta como nueva', () => {
    expect(availablePlates(false)).not.toContain('calendar')
    // Sin Gestos (la 5) ni lo de la 1.8 (la 7) de por medio, lo único posterior a la 4 es el calendario: en
    // la PWA no cuenta.
    const butSwipe = (calendar: boolean) => availablePlates(calendar).filter((id) => id !== 'swipe' && PLATE_SINCE[id] < 7)
    expect(welcomeOnLaunch(false, 3, butSwipe(false))).toBeNull()
    expect(welcomeOnLaunch(false, 3, butSwipe(true))).toEqual({ after: 3, news: true })
    expect(welcomeOnLaunch(false, 2, availablePlates(false))).toEqual({ after: 2, news: true })
    expect(welcomeOnLaunch(false, WELCOME_VERSION, availablePlates(false))).toBeNull()
  })
})

describe('la 1.9: vincular y las cestas compartidas', () => {
  test('quien vio la 1.8 (la 7) ve solo vincular y las cestas compartidas, en el iPhone y en la web', () => {
    const order: PlateId[] = ['write', 'details', 'dictate', 'swipe', 'day', 'month', 'routine', 'basket', 'link', 'shared', 'places', 'suggest', 'calendar']
    const plates = order.map((id) => ({ id }))
    expect(platesAfter(plates, 7).map((plate) => plate.id)).toEqual(['link', 'shared'])
    expect(welcomeOnLaunch(false, 7, availablePlates(true, true, true))).toEqual({ after: 7, news: true })
    expect(welcomeOnLaunch(false, 7, availablePlates(false, false, false))).toEqual({ after: 7, news: true })
  })

  test('sin servidor no existen, y no cuentan como nuevas', () => {
    expect(availablePlates(true, true, true, false)).not.toContain('link')
    expect(availablePlates(true, true, true, false)).not.toContain('shared')
    expect(availablePlates(true, true, true)).toContain('link')
    const before9 = (sync: boolean) => availablePlates(true, true, true, sync).filter((id) => PLATE_SINCE[id] < 9)
    expect(welcomeOnLaunch(false, 7, before9(false))).toBeNull()
    expect(welcomeOnLaunch(false, 7, before9(true))).toEqual({ after: 7, news: true })
  })
})

describe('la 2.0: las notas', () => {
  test('quien vio la 1.9 (la 8) ve solo las notas, en el iPhone y en la web, con servidor o sin él', () => {
    const plates = availablePlates(true).map((id) => ({ id }))
    expect(platesAfter(plates, 8).map((plate) => plate.id)).toEqual(['notes'])
    expect(welcomeOnLaunch(false, 8, availablePlates(true))).toEqual({ after: 8, news: true })
    expect(welcomeOnLaunch(false, 8, availablePlates(false, false, false, false))).toEqual({ after: 8, news: true })
  })
})

describe('platesAfter', () => {
  const plates: { id: PlateId }[] = [
    { id: 'write' },
    { id: 'details' },
    { id: 'dictate' },
    { id: 'swipe' },
    { id: 'day' },
    { id: 'month' },
    { id: 'routine' },
    { id: 'basket' },
    { id: 'notes' },
    { id: 'link' },
    { id: 'shared' },
    { id: 'places' },
    { id: 'suggest' },
    { id: 'calendar' },
  ]

  test('con 0 van todas, en su orden', () => {
    expect(platesAfter(plates, 0).map((plate) => plate.id)).toEqual([
      'write',
      'details',
      'dictate',
      'swipe',
      'day',
      'month',
      'routine',
      'basket',
      'notes',
      'link',
      'shared',
      'places',
      'suggest',
      'calendar',
    ])
  })

  test('quien vio la 1.7 (la 6) ve lo de la 1.8 (dictar, el horario, la cesta y los lugares), lo de la 1.9 y las notas', () => {
    expect(platesAfter(plates, 6).map((plate) => plate.id)).toEqual(['dictate', 'day', 'basket', 'notes', 'link', 'shared', 'places'])
  })

  test('quien vio la de la 1.2 ve lo de después: la ficha, los gestos (versión 5), los lugares, las sugerencias, el calendario y lo de la 1.8', () => {
    expect(platesAfter(plates, 1).map((plate) => plate.id)).toEqual(['details', 'dictate', 'swipe', 'day', 'basket', 'notes', 'link', 'shared', 'places', 'suggest', 'calendar'])
  })

  test('quien vio la de la 1.4 ve los gestos, los lugares, el calendario y lo de la 1.8', () => {
    expect(platesAfter(plates, 3).map((plate) => plate.id)).toEqual(['dictate', 'swipe', 'day', 'basket', 'notes', 'link', 'shared', 'places', 'calendar'])
  })

  test('sin el calendario, los lugares ni dictar (la PWA), quien vio la de la 1.4 tiene los gestos, el horario y la cesta', () => {
    const web = plates.filter((plate) => plate.id !== 'calendar' && plate.id !== 'places' && plate.id !== 'dictate')
    expect(platesAfter(web, 3).map((plate) => plate.id)).toEqual(['swipe', 'day', 'basket', 'notes', 'link', 'shared'])
  })

  test('con la versión actual no queda ninguna', () => {
    expect(platesAfter(plates, WELCOME_VERSION)).toEqual([])
  })

  test('solo las que entraron después de lo visto', () => {
    const since = (id: PlateId) => PLATE_SINCE[id]
    const after = WELCOME_VERSION - 1
    expect(platesAfter(plates, after).every((plate) => since(plate.id) > after)).toBe(true)
    expect(platesAfter(plates, after).length).toBeGreaterThan(0)
  })
})

describe('WELCOME_VERSION', () => {
  test('es la de la lámina más reciente', () => {
    expect(WELCOME_VERSION).toBe(Math.max(...Object.values(PLATE_SINCE)))
    expect(WELCOME_VERSION).toBeGreaterThanOrEqual(1)
  })
})

describe('normalizeWelcome', () => {
  test('lo que no es un entero positivo cuenta como no vista', () => {
    expect(normalizeWelcome(undefined)).toBe(0)
    expect(normalizeWelcome(null)).toBe(0)
    expect(normalizeWelcome('2')).toBe(0)
    expect(normalizeWelcome(-1)).toBe(0)
    expect(normalizeWelcome(1.5)).toBe(0)
    expect(normalizeWelcome(Number.NaN)).toBe(0)
  })

  test('respeta la versión vista', () => {
    expect(normalizeWelcome(1)).toBe(1)
    expect(normalizeWelcome(7)).toBe(7)
  })
})
