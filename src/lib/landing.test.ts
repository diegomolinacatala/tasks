import { describe, expect, test } from 'vitest'
import { dayToSee, isInView } from './landing'
import type { View } from './landing'

const TODAY = '2026-12-23'
const view = (over: Partial<View> = {}): View => ({ tab: 'agenda', day: TODAY, today: TODAY, desktop: false, ...over })
const task = (date: string | null, until: string | null = null) => ({ date, until })

describe('isInView', () => {
  test('en la Agenda se ve lo del día elegido', () => {
    expect(isInView(task(TODAY), view())).toBe(true)
    expect(isInView(task('2026-12-24'), view())).toBe(false)
    expect(isInView(task('2026-12-24'), view({ day: '2026-12-24' }))).toBe(true)
  })

  test('un plazo en marcha se ve en hoy, no en su primer día', () => {
    const week = task('2026-12-21', '2026-12-27')
    expect(isInView(week, view())).toBe(true)
    expect(isInView(week, view({ day: '2026-12-21' }))).toBe(false)
  })

  test('un plazo que aún no ha empezado se ve en su primer día', () => {
    expect(isInView(task('2026-12-28', '2027-01-03'), view())).toBe(false)
    expect(isInView(task('2026-12-28', '2027-01-03'), view({ day: '2026-12-28' }))).toBe(true)
  })

  test('lo atrasado se ve en hoy, salvo que esté hecho', () => {
    expect(isInView(task('2026-12-20'), view())).toBe(true)
    expect(isInView({ ...task('2026-12-20'), done: true, completedAt: null }, view())).toBe(false)
    expect(isInView(task('2026-12-20'), view({ day: '2026-12-22' }))).toBe(false)
  })

  test('sin fecha se ve en la Bandeja', () => {
    expect(isInView(task(null), view({ tab: 'inbox' }))).toBe(true)
    expect(isInView(task(null), view())).toBe(false)
    expect(isInView(task(TODAY), view({ tab: 'inbox' }))).toBe(false)
  })

  test('en un ordenador la Bandeja y la Agenda están a la vez', () => {
    expect(isInView(task(null), view({ desktop: true }))).toBe(true)
    expect(isInView(task(TODAY), view({ tab: 'inbox', desktop: true }))).toBe(true)
    expect(isInView(task('2026-12-24'), view({ desktop: true }))).toBe(false)
  })

  test('en las demás pestañas no se ve ninguna', () => {
    expect(isInView(task(TODAY), view({ tab: 'notes' }))).toBe(false)
    expect(isInView(task(null), view({ tab: 'places', desktop: true }))).toBe(false)
  })
})

describe('dayToSee', () => {
  test('el suyo; con plazo en marcha, hoy', () => {
    expect(dayToSee(task('2026-12-26'), TODAY)).toBe('2026-12-26')
    expect(dayToSee(task('2026-12-21', '2026-12-27'), TODAY)).toBe(TODAY)
    expect(dayToSee(task(null), TODAY)).toBeNull()
  })
})
