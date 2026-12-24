import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Invitation } from '../../lib/sync/links'
import { keepInvite, keptInvite } from './keptInvite'

const ROOM = 'sala'
const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 10, 27)
const invitation: Invitation = { room: ROOM, key: 'clave', invite: 'invitacion', scope: 'basket' }

let kept: Map<string, string>

beforeEach(() => {
  kept = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  })
})

afterEach(() => vi.unstubAllGlobals())

describe('la invitación guardada de una cesta', () => {
  test('se reutiliza hasta un día antes de caducar', () => {
    keepInvite(ROOM, invitation, ['yo', 'iban'], NOW)
    expect(keptInvite(ROOM, ['yo', 'iban'], NOW + 5 * DAY)).toEqual(invitation)
    expect(keptInvite(ROOM, ['yo', 'iban'], NOW + 6 * DAY + 1)).toBeNull()
  })

  test('si falta alguien (lo echaron desde otro dispositivo), ya no vale y se olvida', () => {
    keepInvite(ROOM, invitation, ['yo', 'iban'], NOW)
    expect(keptInvite(ROOM, ['yo'], NOW)).toBeNull()
    expect(kept.size).toBe(0)
  })

  test('quien entra después cuenta: si luego lo echan, tampoco vale', () => {
    keepInvite(ROOM, invitation, ['yo'], NOW)
    expect(keptInvite(ROOM, ['yo', 'sarita'], NOW)).toEqual(invitation)
    expect(keptInvite(ROOM, ['yo'], NOW)).toBeNull()
  })

  test('volver a mirarla no alarga lo que vale', () => {
    keepInvite(ROOM, invitation, ['yo'], NOW)
    keptInvite(ROOM, ['yo'], NOW + 5 * DAY)
    expect(keptInvite(ROOM, ['yo'], NOW + 7 * DAY)).toBeNull()
  })

  test('sin poder leer quién está, se enseña la que hay', () => {
    keepInvite(ROOM, invitation, ['yo', 'iban'], NOW)
    expect(keptInvite(ROOM, [], NOW)).toEqual(invitation)
    expect(keptInvite(ROOM, ['yo'], NOW)).toBeNull()
  })

  test('una de antes, sin saber quién estaba, se cambia por otra', () => {
    kept.set(`tasks:invite:${ROOM}`, JSON.stringify({ invitation, at: NOW }))
    expect(keptInvite(ROOM, ['yo'], NOW)).toBeNull()
  })

  test('nada guardado, algo roto o de otra cesta: ninguna', () => {
    expect(keptInvite(ROOM, ['yo'], NOW)).toBeNull()
    kept.set(`tasks:invite:${ROOM}`, '{')
    expect(keptInvite(ROOM, ['yo'], NOW)).toBeNull()
    keepInvite(ROOM, { ...invitation, room: 'otra' }, ['yo'], NOW)
    expect(keptInvite(ROOM, ['yo'], NOW)).toBeNull()
  })
})
