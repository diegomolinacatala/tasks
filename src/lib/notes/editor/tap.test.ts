import { describe, expect, it } from 'vitest'
import { newLine } from '../model'
import { skipsWord } from './tap'
import { editorState } from './testing'

const LINES = ['La compra', 'Queso fresco', 'Azafrán', 'Llamar a Carlota', 'Hola, qué tal'].map((text, index) => newLine(index ? 'check' : 'title', text))

/** ¿Se ha saltado iOS una palabra al ir de donde estaba el dedo a donde ha dejado el cursor? Cada sitio, línea y letra. */
const skips = (finger: [number, number], caret: [number, number]) => {
  const [from, to] = [finger, caret].map((place) => editorState(LINES, place).selection.head)
  return skipsWord(editorState(LINES).doc, from!, to!)
}

describe('un toque en un iPhone', () => {
  it('lleva el cursor al borde de la palabra tocada', () => {
    expect(skips([1, 3], [1, 5])).toBe(false)
    expect(skips([1, 7], [1, 6])).toBe(false)
    expect(skips([1, 5], [1, 5])).toBe(false)
  })

  it('entre dos palabras, lo lleva a la siguiente', () => {
    expect(skips([3, 6], [3, 7])).toBe(false)
    expect(skips([4, 4], [4, 6])).toBe(false)
  })

  it('pero antes de la última se va a otra línea, a veces varias más abajo', () => {
    expect(skips([1, 5], [3, 0])).toBe(true)
    expect(skips([0, 2], [1, 0])).toBe(true)
  })

  it('o al final de la nota, si ya no hay otra', () => {
    expect(skips([4, 9], [4, 13])).toBe(true)
  })
})
