import { describe, expect, test } from 'vitest'
import type { NoteLine } from '../../types'
import {
  MAX_INDENT,
  blockText,
  byPosition,
  cleanFolderName,
  cleanHref,
  cleanSpans,
  isBlank,
  newLine,
  normalizeBlocks,
  normalizeLine,
  normalizeNote,
  normalizeNotes,
  receivedBlock,
  reuseBlocks,
  sameLine,
} from './model'

const line = (id: string, text = id, extra: Partial<NoteLine> = {}): NoteLine => ({ ...newLine('body', text), id, ...extra })

describe('cleanHref', () => {
  test('solo direcciones que se pueden abrir sin peligro', () => {
    expect(cleanHref(' https://example.com/a?b=1 ')).toBe('https://example.com/a?b=1')
    expect(cleanHref('mailto:hola@example.com')).toBe('mailto:hola@example.com')
    expect(cleanHref('tel:+34600000000')).toBe('tel:+34600000000')
    for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'file:///etc/passwd', '//example.com', 'https://', 'https://a b', 7, null]) {
      expect(cleanHref(bad)).toBeNull()
    }
  })
})

describe('cleanSpans', () => {
  test('una sola forma para el mismo texto: sin vacíos, con los iguales unidos y las marcas en su orden', () => {
    expect(cleanSpans(['Hola', '', ' mundo'])).toEqual(['Hola mundo'])
    expect(cleanSpans([['a', 'ib'], ['b', 'bi'], ['c', '']])).toEqual([['ab', 'bi'], 'c'])
    expect(cleanSpans([['web', '', 'https://example.com']])).toEqual([['web', '', 'https://example.com']])
  })

  test('nada de fuera entra tal cual: ni marcas desconocidas, ni enlaces peligrosos, ni saltos', () => {
    expect(cleanSpans([['a\nb', 'xbz', 'javascript:alert(1)'], 3, null, { text: 'x' }])).toEqual([['a b', 'b']])
    expect(cleanSpans('texto')).toEqual([])
  })
})

describe('normalizeLine', () => {
  test('la sangría solo en listas y texto, y la marca solo en casillas', () => {
    expect(normalizeLine({ id: 'a', kind: 'bullet', text: ['x'], indent: 40, checked: true })).toEqual({ id: 'a', kind: 'bullet', text: ['x'], indent: MAX_INDENT })
    expect(normalizeLine({ id: 'a', kind: 'title', text: ['x'], indent: 2 })).toEqual({ id: 'a', kind: 'title', text: ['x'] })
    expect(normalizeLine({ id: 'a', kind: 'check', text: [], checked: true })).toEqual({ id: 'a', kind: 'check', text: [], checked: true })
  })

  test('lo de una versión más nueva se guarda entero y se entiende al actualizar', () => {
    const future = { id: 'a', kind: 'drawing', strokes: [[1, 2]], pos: 'V' }
    const kept = normalizeLine(future)
    expect(kept).toEqual({ id: 'a', kind: 'opaque', text: [], raw: { kind: 'drawing', strokes: [[1, 2]] } })
    expect(normalizeLine(kept)).toEqual(kept)
    expect(normalizeLine({ id: 'a', kind: 'opaque', text: [], raw: { kind: 'body', text: ['ya se sabe'] } })).toEqual({ id: 'a', kind: 'body', text: ['ya se sabe'] })
  })

  test('sin id o sin tipo no es una línea', () => {
    for (const bad of [null, 'x', {}, { id: 'a' }, { kind: 'body' }, { id: '', kind: 'body' }, { id: 'a', kind: 'opaque' }]) expect(normalizeLine(bad)).toBeNull()
  })
})

describe('normalizeBlocks', () => {
  test('conserva el orden, da sitio a lo que no lo tiene y descarta los ids repetidos', () => {
    const blocks = normalizeBlocks([{ ...line('a'), pos: 'V' }, line('b'), { ...line('a', 'otra'), pos: 'W' }, { ...line('c'), pos: 'VV' }])
    expect(blocks.map((block) => block.id)).toEqual(['a', 'b', 'c'])
    expect([...blocks].sort(byPosition)).toEqual(blocks)
    expect(blocks[0]!.pos).toBe('V')
    expect(blocks[2]!.pos).toBe('VV')
  })

  test('algo que no es una lista son cero líneas', () => {
    expect(normalizeBlocks('hola')).toEqual([])
  })

  test('cargar no toca el sitio de nadie: dos líneas añadidas a la vez en dos dispositivos lo comparten', () => {
    const stored = [
      { ...line('a'), pos: 'V' },
      { ...line('b'), pos: 'V01' },
      { ...line('c'), pos: 'V01' },
      { ...line('d'), pos: 'V02' },
    ]
    expect(normalizeBlocks(stored)).toEqual(stored)
  })
})

describe('receivedBlock', () => {
  test('el id es el del registro y un sitio imposible va al final', () => {
    expect(receivedBlock('a', { kind: 'body', text: ['x'], pos: 'V', id: 'otro' })).toEqual({ id: 'a', kind: 'body', text: ['x'], pos: 'V' })
    expect(receivedBlock('a', { kind: 'body', text: ['x'], pos: '!!' })?.pos).toBe('z')
    expect(receivedBlock('a', 'x')).toBeNull()
  })
})

describe('normalizeNote', () => {
  test('rellena lo que falta', () => {
    const note = normalizeNote({ id: 'n', blocks: [line('a')], createdAt: 5 })
    expect(note).toMatchObject({ id: 'n', folderId: null, pinned: false, taskId: null, createdAt: 5, updatedAt: 5, deletedAt: null })
  })

  test('sin líneas no es una nota', () => {
    expect(normalizeNote({ id: 'n', blocks: [] })).toBeNull()
    expect(normalizeNote({ id: 'n' })).toBeNull()
  })
})

describe('normalizeNotes', () => {
  test('una copia de antes de las notas no trae ninguna', () => {
    expect(normalizeNotes(undefined, undefined)).toEqual({ notes: [], noteFolders: [] })
  })

  test('ids únicos, y la nota conserva la carpeta aunque aún no haya llegado', () => {
    const raw = { id: 'n', blocks: [line('a')], folderId: 'viajes' }
    const { notes, noteFolders } = normalizeNotes([raw, raw, 3], [{ id: 'f', name: '  Mis   cosas ', order: 1 }, { id: 'f', name: 'Otra' }, { id: 'g', name: ' ' }])
    expect(notes).toHaveLength(1)
    expect(notes[0]!.folderId).toBe('viajes')
    expect(noteFolders).toEqual([{ id: 'f', name: 'Mis cosas', order: 1 }])
  })
})

describe('isBlank', () => {
  test('solo si no hay nada escrito', () => {
    expect(isBlank([newLine('title'), newLine('check', '  ')])).toBe(true)
    expect(isBlank([newLine('title'), newLine('body', 'x')])).toBe(false)
    expect(isBlank([{ id: 'a', kind: 'opaque', text: [], raw: { kind: 'drawing' } }])).toBe(false)
  })
})

describe('sameLine', () => {
  test('mira lo que se ve, no el sitio ni cómo esté escrito el trozo', () => {
    expect(sameLine(line('a', 'x'), { ...line('a'), text: [['x', '']] })).toBe(true)
    expect(sameLine(line('a', 'x', { indent: 0 }), line('a', 'x'))).toBe(true)
    expect(sameLine(line('a', 'x'), line('a', 'y'))).toBe(false)
    expect(sameLine({ ...line('a', 'x'), kind: 'check' }, { ...line('a', 'x'), kind: 'check', checked: true })).toBe(false)
  })
})

describe('reuseBlocks', () => {
  const before = normalizeBlocks([line('a'), line('b'), line('c')])

  test('sin cambios, la misma lista', () => {
    expect(reuseBlocks(before, [line('a'), line('b'), line('c')])).toBe(before)
  })

  test('solo cambia el objeto de la línea tocada', () => {
    const after = reuseBlocks(before, [line('a'), line('b', 'B'), line('c')])
    expect(after[0]).toBe(before[0])
    expect(after[1]).toEqual({ ...before[1], text: ['B'] })
    expect(after[2]).toBe(before[2])
  })

  test('una línea en medio y otra movida no tocan el sitio de las demás', () => {
    const after = reuseBlocks(before, [line('c'), line('a'), line('nueva'), line('b')])
    expect(after.map(blockText)).toEqual(['c', 'a', 'nueva', 'b'])
    expect([...after].sort(byPosition)).toEqual(after)
    expect(after[1]).toBe(before[0])
    expect(after[3]).toBe(before[1])
    expect(after[0]!.pos).not.toBe(before[2]!.pos)
  })
})

describe('cleanFolderName', () => {
  test('en una línea y sin pasarse', () => {
    expect(cleanFolderName('  Casa \n de  campo ')).toBe('Casa de campo')
    expect(cleanFolderName('x'.repeat(100))).toHaveLength(40)
    expect(cleanFolderName(null)).toBe('')
  })
})
