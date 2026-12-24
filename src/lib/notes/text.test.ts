import { describe, expect, test } from 'vitest'
import type { Note, NoteBlockKind, NoteLine } from '../../types'
import { newLine, normalizeNote } from './model'
import { checkProgress, noteTitle, numberLabels, plainText, summaryOf } from './text'

const note = (...lines: NoteLine[]): Note => normalizeNote({ id: 'n', blocks: lines })!
const at = (kind: NoteBlockKind, indent = 0) => ({ kind, indent })

describe('summaryOf', () => {
  test('el título es la primera línea con texto y el resumen, la siguiente', () => {
    const summary = summaryOf(note(newLine('title'), newLine('body', '  Viaje a   Lisboa '), newLine(), newLine('check', 'Billetes'), newLine('body', 'Hotel')))
    expect(summary.title).toBe('Viaje a Lisboa')
    expect(summary.snippet).toBe('Billetes')
    expect(summary.folded).toBe('viaje a lisboa\nbilletes\nhotel')
  })

  test('vacía, sin título; y cada nota se resume una vez', () => {
    const empty = note(newLine('title'))
    expect(noteTitle(empty)).toBe('')
    expect(summaryOf(empty)).toBe(summaryOf(empty))
  })
})

describe('numberLabels', () => {
  test('cada lista cuenta desde uno', () => {
    expect(numberLabels([at('number'), at('number'), at('body'), at('number')])).toEqual([1, 2, null, 1])
  })

  test('cada nivel lleva su cuenta, y lo de dentro no corta lo de fuera', () => {
    expect(numberLabels([at('number'), at('number', 1), at('number', 1), at('number'), at('number', 1)])).toEqual([1, 1, 2, 2, 1])
  })

  test('otra viñeta en el mismo nivel la corta; más adentro, no', () => {
    expect(numberLabels([at('number'), at('bullet'), at('number')])).toEqual([1, null, 1])
    expect(numberLabels([at('number'), at('bullet', 1), at('number')])).toEqual([1, null, 2])
  })
})

describe('plainText', () => {
  test('las viñetas, los números, las casillas y la sangría se escriben', () => {
    const text = plainText([
      newLine('title', 'Compra'),
      newLine('bullet', 'uno'),
      { ...newLine('dash', 'dos'), indent: 1 },
      newLine('number', 'tres'),
      newLine('number', 'cuatro'),
      newLine('check', 'pan'),
      { ...newLine('check', 'leche'), checked: true },
      newLine(),
    ])
    expect(text).toBe('Compra\n• uno\n   – dos\n1. tres\n2. cuatro\n☐ pan\n☑ leche')
  })
})

describe('checkProgress', () => {
  test('cuántas van de las que tienen texto', () => {
    expect(checkProgress([newLine('check', 'a'), { ...newLine('check', 'b'), checked: true }, newLine('check')])).toEqual({ done: 1, total: 2 })
    expect(checkProgress([newLine('body', 'a')])).toBeNull()
  })
})
