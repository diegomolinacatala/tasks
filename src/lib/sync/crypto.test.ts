import { afterEach, describe, expect, it, vi } from 'vitest'
import { newRoomKey, recordId, roomKeys, seal, sealPacked, unseal } from './crypto'

const NOTE = { key: 'n:1', f: { 'b:a': [{ text: ['Lista de la compra ✓'.repeat(500)] }, 10] } }

afterEach(() => void vi.unstubAllGlobals())

describe('sellar y abrir', () => {
  it('lo sellado se abre con la misma clave y solo con ella', async () => {
    const [mine, other] = await Promise.all([roomKeys(newRoomKey()), roomKeys(newRoomKey())])
    const box = await seal(mine.enc, { a: 'ñ' })
    expect(await unseal(mine.enc, box)).toEqual({ a: 'ñ' })
    expect(await unseal(other.enc, box)).toBeNull()
    expect(await unseal(mine.enc, 'no es nada')).toBeNull()
  })

  it('comprimido ocupa menos y se abre igual', async () => {
    const { enc } = await roomKeys(newRoomKey())
    const [packed, plain] = await Promise.all([sealPacked(enc, NOTE), seal(enc, NOTE)])
    expect(packed.length).toBeLessThan(plain.length / 10)
    expect(await unseal(enc, packed)).toEqual(NOTE)
  })

  it('la 1.9 no entiende lo comprimido: no es JSON', async () => {
    const { enc } = await roomKeys(newRoomKey())
    const bytes = Uint8Array.from(atob((await sealPacked(enc, NOTE)).replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, enc, bytes.slice(12))
    expect(() => JSON.parse(new TextDecoder().decode(data)) as unknown).toThrow()
  })

  it('en un navegador que no sabe comprimir va tal cual, y la 1.9 tampoco lo entiende', async () => {
    const { enc } = await roomKeys(newRoomKey())
    vi.stubGlobal('CompressionStream', undefined)
    const box = await sealPacked(enc, NOTE)
    vi.unstubAllGlobals()
    expect(box.length).toBeGreaterThan(JSON.stringify(NOTE).length)
    expect(await unseal(enc, box)).toEqual(NOTE)
    const bytes = Uint8Array.from(atob(box.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0))
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, enc, bytes.slice(12))
    expect(() => JSON.parse(new TextDecoder().decode(data)) as unknown).toThrow()
  })

  it('no infla sin límite', async () => {
    const { enc } = await roomKeys(newRoomKey())
    expect(await unseal(enc, await sealPacked(enc, 'a'.repeat(17 * 1024 * 1024)))).toBeNull()
  })
})

describe('recordId', () => {
  it('el mismo registro da el mismo nombre y no dice qué es', async () => {
    const key = newRoomKey()
    const [a, b] = await Promise.all([roomKeys(key), roomKeys(key)])
    const id = await recordId(a, 't:1')
    expect(id).toBe(await recordId(b, 't:1'))
    expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(await recordId(a, 't:2')).not.toBe(id)
  })
})
