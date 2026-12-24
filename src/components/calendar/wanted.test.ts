import { afterEach, describe, expect, test, vi } from 'vitest'
import { rememberCalendarWanted, takeCalendarWanted } from './wanted'

const stubStorage = () => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  })
  return kept
}

afterEach(() => vi.unstubAllGlobals())

describe('el calendario que se fue a permitir en los Ajustes del iPhone', () => {
  test('se recuerda hasta usarlo, y una sola vez', () => {
    const kept = stubStorage()
    rememberCalendarWanted()
    expect(takeCalendarWanted()).toBe(true)
    expect(takeCalendarWanted()).toBe(false)
    expect(kept.size).toBe(0)
  })

  test('sin haber ido a permitirlo, no se enciende nada', () => {
    stubStorage()
    expect(takeCalendarWanted()).toBe(false)
  })

  test('sin localStorage no falla: se enciende a mano', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(() => rememberCalendarWanted()).not.toThrow()
    expect(takeCalendarWanted()).toBe(false)
  })
})
