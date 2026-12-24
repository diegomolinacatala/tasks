import { describe, expect, test } from 'vitest'
import { clip, oneLine } from './clip'

describe('clip', () => {
  test('lo que cabe se queda como está', () => {
    expect(clip('hola', 4)).toBe('hola')
    expect(clip('', 3)).toBe('')
  })

  test('corta por la letra pedida', () => {
    expect(clip('hola', 2)).toBe('ho')
  })

  test('un emoji entra entero o no entra: nunca media pareja', () => {
    expect(clip('ab🎉cd', 3)).toBe('ab')
    expect(clip('ab🎉cd', 4)).toBe('ab🎉')
    expect(JSON.stringify(clip('🎉🎉', 3))).not.toContain('\\ud')
  })
})

describe('oneLine', () => {
  test('junta los espacios y los saltos, y recorta', () => {
    expect(oneLine('  dos\n  líneas  ')).toBe('dos líneas')
    expect(oneLine(' ab  cd ', 4)).toBe('ab c')
    expect(oneLine('a 🎉', 3)).toBe('a ')
  })
})
