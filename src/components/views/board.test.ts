import { describe, expect, test } from 'vitest'
import { OVERDUE, ROOT } from '../dnd/ids'
import { findColumn, hasMoved } from './board'

const start = { [OVERDUE]: ['vieja', 'otra'], [ROOT]: ['a', 'b'], casa: ['c'] }

describe('findColumn', () => {
  test('la columna de la tarea, o ninguna', () => {
    expect(findColumn(start, 'c')).toBe('casa')
    expect(findColumn(start, 'nadie')).toBeNull()
  })
})

describe('hasMoved', () => {
  test('soltada donde estaba no se ha movido', () => {
    expect(hasMoved(start, { ...start, [ROOT]: ['a', 'b'] }, 'a')).toBe(false)
  })

  test('otro puesto u otra columna, sí', () => {
    expect(hasMoved(start, { ...start, [ROOT]: ['b', 'a'] }, 'a')).toBe(true)
    expect(hasMoved(start, { ...start, [ROOT]: ['b'], casa: ['a', 'c'] }, 'a')).toBe(true)
    expect(hasMoved(start, { ...start, [OVERDUE]: ['otra'], [ROOT]: ['vieja', 'a', 'b'] }, 'vieja')).toBe(true)
  })

  test('dentro de lo atrasado no hay sitio que cambiar', () => {
    expect(hasMoved(start, { ...start, [OVERDUE]: ['otra', 'vieja'] }, 'vieja')).toBe(false)
  })
})
