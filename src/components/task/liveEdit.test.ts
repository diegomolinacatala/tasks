import { describe, expect, test } from 'vitest'
import { changesOf, edited, followed, settled, startEdit } from './liveEdit'

interface Fields {
  name: string
  aliases: string[]
  radius: number
}

const saved: Fields = { name: 'Casa', aliases: ['el piso'], radius: 100 }

describe('campos de un panel que también cambian desde fuera', () => {
  test('sin tocar nada no hay nada que guardar, aunque en otro dispositivo haya cambiado', () => {
    const open = startEdit(saved)
    const later = followed(open, { ...saved, name: 'Hogar' })
    expect(later.value.name).toBe('Hogar')
    expect(changesOf(later)).toEqual({})
  })

  test('lo que se está escribiendo no se pierde, y lo demás enseña lo que llega', () => {
    const typing = edited(startEdit(saved), { name: 'Casa nueva' })
    const later = followed(typing, { name: 'Hogar', aliases: ['el piso', 'casita'], radius: 200 })
    expect(later.value).toEqual({ name: 'Casa nueva', aliases: ['el piso', 'casita'], radius: 200 })
    expect(changesOf(later)).toEqual({ name: 'Casa nueva' })
  })

  test('escribir y volver a dejarlo como estaba no es un cambio', () => {
    const back = edited(edited(startEdit(saved), { name: 'Cas' }), { name: 'Casa' })
    expect(changesOf(back)).toEqual({})
  })

  test('las listas se comparan por su contenido', () => {
    const open = startEdit(saved)
    expect(changesOf(edited(open, { aliases: ['el piso'] }))).toEqual({})
    expect(changesOf(edited(open, { aliases: [] }))).toEqual({ aliases: [] })
    // Nada nuevo: la misma referencia, para no repintar.
    expect(followed(open, { ...saved, aliases: ['el piso'] })).toBe(open)
  })

  test('guardado lo escrito, el campo vuelve a seguir lo que llegue', () => {
    const stored = settled(edited(startEdit(saved), { name: 'Casa  nueva' }), { name: 'Casa  nueva' })
    expect(changesOf(stored)).toEqual({})
    // Al guardarlo se han quitado los espacios de más: se ve como ha quedado.
    expect(followed(stored, { ...saved, name: 'Casa nueva' }).value.name).toBe('Casa nueva')
  })
})
