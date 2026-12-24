import { describe, expect, it } from 'vitest'
import { linksIn, toHref } from './links'

const found = (text: string) => linksIn(text).map(({ from, to, href }) => [text.slice(from, to), href])

describe('linksIn', () => {
  it('encuentra direcciones y correos escritos tal cual', () => {
    expect(found('mira https://tasks.app/a?b=1 y www.renfe.com, o escribe a hola@correo.es.')).toEqual([
      ['https://tasks.app/a?b=1', 'https://tasks.app/a?b=1'],
      ['www.renfe.com', 'https://www.renfe.com'],
      ['hola@correo.es', 'mailto:hola@correo.es'],
    ])
  })

  it('el punto final y el paréntesis de la frase no son de la dirección', () => {
    expect(found('(ver https://es.wikipedia.org/wiki/Pan_(alimento)).')).toEqual([
      ['https://es.wikipedia.org/wiki/Pan_(alimento)', 'https://es.wikipedia.org/wiki/Pan_(alimento)'],
    ])
    expect(found('(ver https://tasks.app)')).toEqual([['https://tasks.app', 'https://tasks.app']])
  })

  it('una dirección con arroba es una sola', () => {
    expect(found('https://mastodon.social/@tasks@app.es')).toHaveLength(1)
  })

  it('un texto corriente no lleva ninguna', () => {
    expect(linksIn('Pan, leche y 2 kg de arroz. A las 10:30')).toEqual([])
    expect(linksIn('nos vemos @ casa')).toEqual([])
  })
})

describe('toHref', () => {
  it('completa lo que se escribe a mano', () => {
    expect(toHref(' tasks.app/hola ')).toBe('https://tasks.app/hola')
    expect(toHref('https://tasks.app')).toBe('https://tasks.app')
    expect(toHref('hola@correo.es')).toBe('mailto:hola@correo.es')
    expect(toHref('tel:600100200')).toBe('tel:600100200')
  })

  it('lo que no es una dirección (o no es de fiar) no vale', () => {
    for (const bad of ['', 'dos palabras', 'pan', 'javascript:alert(1)', 'data:text/html,hola', 'file:///etc/passwd']) expect(toHref(bad)).toBeNull()
  })
})
