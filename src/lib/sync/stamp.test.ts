import { describe, expect, it } from 'vitest'
import type { Fields } from './records'
import { Clock, MAX_GONE, broughtBack, canonical, isAhead, isLive, merge, parseStamped, sameFields, sameStamped, stampLocal, valueOf } from './stamp'
import type { Stamped } from './stamp'

const DAY = 24 * 60 * 60 * 1000

/** Un cambio hecho sobre lo sellado, que el estado ya enseñaba. */
const edit = (prev: Stamped | undefined, key: string, next: Fields | null, t: number): Stamped => stampLocal(prev, key, valueOf(prev), next, t)!

describe('canonical', () => {
  it('da el mismo texto con las claves en otro orden', () => {
    expect(canonical({ b: 1, a: [1, { d: 2, c: 3 }] })).toBe(canonical({ a: [1, { c: 3, d: 2 }], b: 1 }))
  })

  it('ignora lo indefinido dentro de un objeto', () => {
    expect(canonical({ a: 1, b: undefined })).toBe(canonical({ a: 1 }))
  })
})

describe('sameFields', () => {
  it('un campo en nulo es como si no estuviera', () => {
    expect(sameFields({ a: 1, b: null }, { a: 1 })).toBe(true)
    expect(sameFields({ a: 1 }, { a: 1, b: 2 })).toBe(false)
  })

  it('un registro que no está no es uno vacío', () => {
    expect(sameFields(null, null)).toBe(true)
    expect(sameFields(null, {})).toBe(false)
  })
})

describe('stampLocal', () => {
  it('sella solo los campos que cambian', () => {
    const first = edit(undefined, 't:1', { title: 'Pan', done: false }, 10)
    const second = edit(first, 't:1', { title: 'Pan', done: true }, 20)
    expect(second.f.title).toEqual(['Pan', 10])
    expect(second.f.done).toEqual([true, 20])
  })

  it('devuelve el mismo objeto si no cambia nada', () => {
    const first = edit(undefined, 't:1', { title: 'Pan' }, 10)
    expect(edit(first, 't:1', { title: 'Pan' }, 20)).toBe(first)
  })

  it('borrar deja una lápida con lo que se veía de cada campo', () => {
    const first = edit(edit(undefined, 't:1', { title: 'Pan', done: false }, 10), 't:1', { title: 'Pan', done: true }, 20)
    const gone = edit(first, 't:1', null, 30)
    expect(gone.x).toEqual({ t: 30, seen: 20, at: { title: 10, done: 20 } })
    expect(gone.f.title).toEqual(['Pan', 10])
    expect(isLive(gone)).toBe(false)
    expect(valueOf(gone)).toBeNull()
  })

  it('volver a crearlo tras borrarlo lo revive entero', () => {
    const gone = edit(edit(undefined, 't:1', { title: 'Pan' }, 10), 't:1', null, 30)
    const back = edit(gone, 't:1', { title: 'Pan' }, 40)
    expect(isLive(back)).toBe(true)
    expect(valueOf(back)).toEqual({ title: 'Pan' })
  })

  it('lo que el estado aún no enseña no es un cambio hecho aquí', () => {
    const stamped = edit(undefined, 't:1', { title: 'Pan integral', done: false }, 50)
    // El estado sigue con el título de antes y aquí solo se ha tachado.
    const next = stampLocal(stamped, 't:1', { title: 'Pan', done: false }, { title: 'Pan', done: true }, 60)!
    expect(next.f.title).toEqual(['Pan integral', 50])
    expect(next.f.done).toEqual([true, 60])
  })

  it('un campo que esta versión no conoce se queda como llegó', () => {
    const newer = edit(undefined, 't:1', { title: 'Pan', color: 'rojo' }, 10)
    const next = stampLocal(newer, 't:1', { title: 'Pan' }, { title: 'Pan de molde' }, 20)!
    expect(next.f.color).toEqual(['rojo', 10])
    expect(next.f.title).toEqual(['Pan de molde', 20])
  })

  it('una línea de nota que desaparece queda en nulo', () => {
    const note = edit(undefined, 'n:1', { pinned: false, 'b:a': { text: ['Uno'] }, 'b:b': { text: ['Dos'] } }, 10)
    const next = edit(note, 'n:1', { pinned: false, 'b:a': { text: ['Uno'] } }, 20)
    expect(next.f['b:b']).toEqual([null, 20])
    expect(next.f['b:a']).toEqual([{ text: ['Uno'] }, 10])
  })

  it('una línea recibida que el estado aún no enseña no se da por borrada', () => {
    const note = edit(undefined, 'n:1', { 'b:a': { text: ['Uno'] }, 'b:b': { text: ['Dos'] } }, 10)
    const next = stampLocal(note, 'n:1', { 'b:a': { text: ['Uno'] } }, { 'b:a': { text: ['Uno!'] } }, 20)!
    expect(next.f['b:b']).toEqual([{ text: ['Dos'] }, 10])
  })

  it('las líneas borradas hace mucho se olvidan', () => {
    const note = edit(edit(undefined, 'n:1', { 'b:a': 1, 'b:b': 2 }, 10), 'n:1', { 'b:a': 1 }, 20)
    const later = edit(note, 'n:1', { 'b:a': 3 }, 20 + 181 * DAY)
    expect(later.f).not.toHaveProperty('b:b')
    expect(edit(note, 'n:1', { 'b:a': 3 }, 20 + 179 * DAY).f).toHaveProperty('b:b')
  })

  it('no guarda más líneas borradas que las últimas', () => {
    const lines = Object.fromEntries(Array.from({ length: MAX_GONE + 50 }, (_, index) => [`b:${index}`, index]))
    const note = edit(undefined, 'n:1', { 'b:a': 1, ...lines }, 10)
    expect(Object.keys(edit(note, 'n:1', { 'b:a': 1 }, 20).f)).toHaveLength(MAX_GONE + 1)
  })

  it('una nota borrada del todo no guarda lo que decía, y vuelve entera si alguien la editó sin saberlo', () => {
    const note = edit(undefined, 'n:1', { pinned: false, 'b:a': 'Uno', 'b:b': 'Dos' }, 10)
    const gone = edit(note, 'n:1', null, 30)
    expect(gone.f).toEqual({})
    expect(merge(gone, note).f).toEqual({})
    const edited = edit(note, 'n:1', { pinned: false, 'b:a': 'Uno!', 'b:b': 'Dos' }, 20)
    expect(valueOf(merge(gone, edited))).toEqual({ pinned: false, 'b:a': 'Uno!', 'b:b': 'Dos' })
    expect(valueOf(merge(edited, gone))).toEqual(valueOf(merge(gone, edited)))
  })

  it('al retomar, lo sellado más tarde que lo guardado manda', () => {
    const stamped = edit(undefined, 't:1', { title: 'Pan integral' }, 50)
    expect(stampLocal(stamped, 't:1', { title: 'Pan' }, { title: 'Leche' }, 40)).toBe(stamped)
    expect(stampLocal(stamped, 't:1', { title: 'Pan' }, null, 40)).toBe(stamped)
  })
})

describe('merge', () => {
  it('se queda campo a campo con lo más reciente', () => {
    const base = edit(undefined, 't:1', { title: 'Pan', done: false }, 10)
    const phone = edit(base, 't:1', { title: 'Pan', done: true }, 20)
    const pc = edit(base, 't:1', { title: 'Pan integral', done: false }, 25)
    const merged = merge(phone, pc)
    expect(valueOf(merged)).toEqual({ title: 'Pan integral', done: true })
    expect(merge(pc, phone)).toEqual(merged)
  })

  it('una edición que quien borró no había visto gana al borrado', () => {
    const base = edit(undefined, 't:1', { title: 'Pan' }, 10)
    const deleted = edit(base, 't:1', null, 30)
    const edited = edit(base, 't:1', { title: 'Pan integral' }, 20)
    expect(valueOf(merge(deleted, edited))).toEqual({ title: 'Pan integral' })
    expect(valueOf(merge(edited, deleted))).toEqual({ title: 'Pan integral' })
  })

  it('gana aunque quien borró hubiera tocado otro campo más tarde', () => {
    const base = edit(undefined, 't:1', { title: 'Pan', done: false }, 10)
    const edited = edit(base, 't:1', { title: 'Pan integral', done: false }, 20)
    // Aquí se tachó a las 25 (después de la edición, sin haberla visto) y se borró a las 30.
    const deleted = edit(edit(base, 't:1', { title: 'Pan', done: true }, 25), 't:1', null, 30)
    expect(valueOf(merge(deleted, edited))).toEqual({ title: 'Pan integral', done: true })
    expect(merge(deleted, edited)).toEqual(merge(edited, deleted))
  })

  it('el borrado gana a lo que ya había visto', () => {
    const edited = edit(edit(undefined, 't:1', { title: 'Pan' }, 10), 't:1', { title: 'Pan integral' }, 20)
    const deleted = edit(edited, 't:1', null, 30)
    expect(valueOf(merge(edited, deleted))).toBeNull()
  })

  it('borrada en los dos a la vez se queda borrada, aunque cada uno viera algo distinto', () => {
    const base = edit(undefined, 't:1', { title: 'Pan', done: false }, 10)
    const phone = edit(edit(base, 't:1', { title: 'Pan', done: true }, 20), 't:1', null, 30)
    const pc = edit(edit(base, 't:1', { title: 'Pan integral', done: false }, 25), 't:1', null, 28)
    expect(valueOf(merge(phone, pc))).toBeNull()
    expect(merge(phone, pc)).toEqual(merge(pc, phone))
  })

  it('la misma lápida que vuelve de la 1.9 sin el detalle lo conserva', () => {
    const gone = edit(edit(undefined, 't:1', { title: 'Pan' }, 10), 't:1', null, 30)
    const old: Stamped = { ...gone, x: { t: 30, seen: 10 } }
    expect(sameStamped(merge(gone, old), gone)).toBe(true)
    expect(sameStamped(merge(old, gone), gone)).toBe(true)
  })

  it('una lápida de la 1.9 cuenta con la hora más reciente que vio', () => {
    const base = edit(undefined, 't:1', { title: 'Pan', done: false }, 10)
    const old: Stamped = { ...base, x: { t: 30, seen: 10 } }
    const mine = edit(base, 't:1', null, 40)
    expect(merge(old, mine).x).toEqual({ t: 40, seen: 10 })
    expect(valueOf(merge(old, edit(base, 't:1', { title: 'Pan', done: true }, 20)))).toEqual({ title: 'Pan', done: true })
  })

  it('con la misma hora los dos lados eligen lo mismo', () => {
    const a = edit(undefined, 'k', { v: 'a' }, 10)
    const b = edit(undefined, 'k', { v: 'b' }, 10)
    expect(merge(a, b)).toEqual(merge(b, a))
  })

  it('mezclar dos veces lo mismo no cambia nada', () => {
    const a = edit(edit(undefined, 'n:1', { 'b:a': 1, 'b:b': 2 }, 10), 'n:1', { 'b:a': 3 }, 20)
    const b = edit(edit(undefined, 'n:1', { 'b:a': 1, 'b:b': 2 }, 10), 'n:1', { 'b:a': 1, 'b:b': 2, 'b:c': 4 }, 25)
    const merged = merge(a, b)
    expect(merge(merged, a)).toEqual(merged)
    expect(merge(merged, b)).toEqual(merged)
    expect(valueOf(merged)).toEqual({ 'b:a': 3, 'b:b': null, 'b:c': 4 })
  })
})

describe('parseStamped', () => {
  it('acepta un registro bien formado', () => {
    const gone = edit(edit(undefined, 't:1', { title: 'Pan' }, 10), 't:1', null, 20)
    expect(parseStamped(JSON.parse(JSON.stringify(gone)))).toEqual(gone)
    expect(parseStamped({ key: 't:1', f: {}, x: { t: 5, seen: 3 } })).toEqual({ key: 't:1', f: {}, x: { t: 5, seen: 3 } })
  })

  it('rechaza lo mal formado', () => {
    expect(parseStamped(null)).toBeNull()
    expect(parseStamped({ key: 't:1', f: { a: [1] } })).toBeNull()
    expect(parseStamped({ key: 't:1', f: { a: [1, Number.NaN] } })).toBeNull()
    expect(parseStamped({ key: 't:1', f: {}, x: { t: 'x' } })).toBeNull()
    expect(parseStamped({ key: 't:1', f: {}, x: { t: 5, seen: 3, at: { a: 'x' } } })).toBeNull()
  })
})

describe('isAhead', () => {
  const now = 1_000_000

  it('una hora imposible pararía el reloj de todos', () => {
    expect(isAhead({ key: 'k', f: { a: [1, 1e308] } }, now)).toBe(true)
    expect(isAhead({ key: 'k', f: { a: [1, now + 2 * DAY] } }, now)).toBe(true)
    expect(isAhead({ key: 'k', f: {}, x: { t: now + 2 * DAY, seen: 1 } }, now)).toBe(true)
    expect(isAhead({ key: 'k', f: {}, x: { t: 5, seen: 1, at: { a: now + 2 * DAY } } }, now)).toBe(true)
  })

  it('un reloj adelantado unas horas, no', () => {
    expect(isAhead({ key: 'k', f: { a: [1, now + 3_600_000] }, x: { t: now, seen: 1 } }, now)).toBe(false)
  })
})

describe('broughtBack', () => {
  it('lo sellado en el futuro pasa a ahora; lo demás ni se toca', () => {
    const now = 1000
    const fine = { key: 'k', f: { a: [1, now] as [unknown, number] } }
    expect(broughtBack(fine, now)).toBe(fine)
    const back = broughtBack({ key: 'k', f: { a: [1, 5], b: [2, now + 3 * DAY] }, x: { t: now + 2 * DAY, seen: 5, at: { a: 5, b: now + 3 * DAY } } }, now)
    expect(back).toEqual({ key: 'k', f: { a: [1, 5], b: [2, now] }, x: { t: now, seen: 5, at: { a: 5, b: now } } })
  })
})

describe('Clock', () => {
  it('nunca va hacia atrás y escribe por delante de lo visto', () => {
    let now = 100
    const clock = new Clock(0, () => now)
    expect(clock.tick()).toBe(100)
    expect(clock.tick()).toBe(101)
    clock.observe(500)
    expect(clock.tick()).toBe(501)
    now = 50
    expect(clock.tick()).toBe(502)
    clock.observe(1e308)
    expect(clock.tick()).toBe(503)
  })
})
