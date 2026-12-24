import { describe, expect, test } from 'vitest'
import type { AppState, Routine, Task } from '../types'
import { toInstant } from './date'
import { DIGEST_DAYS, ROUTINE_DAYS, badgeCount, checkInEntries, digestEntries, notificationBody, routineEntries, upcomingSchedule } from './schedule'

const TODAY = '2026-09-11'
const NOW = toInstant(TODAY, '10:00')
const MINUTE = 60_000

const task = (partial: Partial<Task> & { id: string }): Task => ({
  title: partial.id,
  done: false,
  date: TODAY,
  until: null,
  time: null,
  duration: null,
  reminders: [],
  sectionId: null,
  order: 0,
  createdAt: 0,
  importance: 1,
  completedAt: null,
  ...partial,
})

const stateOf = (tasks: Task[], digest = { enabled: false, time: '08:30' }): AppState => ({
  schemaVersion: 4,
  tasks,
  sections: [{ id: 's1', name: 'Trabajo', order: 0, collapsed: false }],
  places: [],
  routines: [],
  notes: [],
  noteFolders: [],
  shopping: { items: [], history: [], placeId: null },
  baskets: [],
  collapsed: { overdue: false, backlog: false, routines: false },
  settings: { digest, calendar: { enabled: false, hidden: [], export: null, done: [] }, stats: { level: null, cohort: null }, dictation: false, theme: 'auto', language: 'es', welcome: 0, dayStart: '00:00' },
})

describe('notificationBody', () => {
  const at = (time: string, date = TODAY) => toInstant(date, time)

  test('con hora: ahora, en unos minutos, más tarde hoy u otro día', () => {
    const t = task({ id: 'a', time: '17:00' })
    expect(notificationBody(t, at('17:00'), [])).toBe('Ahora · 17:00')
    expect(notificationBody(t, at('16:50'), [])).toBe('En 10 min · 17:00')
    expect(notificationBody(t, at('09:00'), [])).toBe('Hoy a las 17:00')
    expect(notificationBody(t, at('17:00', '2026-09-10'), [])).toBe('Mañana a las 17:00')
  })

  test('pospuesta después de su hora', () => {
    const t = task({ id: 'a', time: '17:00' })
    expect(notificationBody(t, at('17:10'), [])).toBe('Era a las 17:00')
    expect(notificationBody(t, at('09:00', '2026-09-12'), [])).toBe('Pendiente desde ayer')
  })

  test('sin hora: para hoy, para otro día, atrasada o sin fecha', () => {
    expect(notificationBody(task({ id: 'a' }), NOW, [])).toBe('Para hoy')
    expect(notificationBody(task({ id: 'a', date: '2026-09-12' }), NOW, [])).toBe('Para mañana')
    expect(notificationBody(task({ id: 'a', date: '2026-09-05' }), NOW, [])).toMatch(/^Pendiente desde el 5 /)
    expect(notificationBody(task({ id: 'a', date: null }), NOW, [])).toBe('De la bandeja')
  })

  test('añade la sección', () => {
    const sections = stateOf([]).sections
    expect(notificationBody(task({ id: 'a', sectionId: 's1' }), NOW, sections)).toBe('Para hoy · Trabajo')
  })
})

describe('upcomingSchedule', () => {
  test('ordena, excluye completadas, pasadas e inactivas', () => {
    const state = stateOf([
      task({ id: 'a', title: 'Llamar', time: '12:00', reminders: [{ id: 'a1', kind: 'before', minutes: 0 }] }),
      task({ id: 'b', reminders: [{ id: 'b1', kind: 'at', at: NOW + MINUTE }, { id: 'b2', kind: 'at', at: NOW - 1 }] }),
      task({ id: 'c', done: true, reminders: [{ id: 'c1', kind: 'at', at: NOW + MINUTE }] }),
      task({ id: 'd', date: null, reminders: [{ id: 'd1', kind: 'before', minutes: 0 }] }),
    ])
    const schedule = upcomingSchedule(state, NOW)
    expect(schedule.map((entry) => entry.id)).toEqual(['b1', 'a1'])
    expect(schedule[1]).toMatchObject({ taskId: 'a', title: 'Llamar', body: 'Ahora · 12:00' })
    expect(schedule[0]!.body).toBe('Para hoy')
  })

  test('marca como atrasado el aviso que suena cuando el día de la tarea ya pasó', () => {
    const tomorrowAt = toInstant('2026-09-12', '09:00')
    const state = stateOf([
      task({ id: 'hoy', reminders: [{ id: 'h', kind: 'at', at: NOW + MINUTE }] }),
      task({ id: 'pospuesta', reminders: [{ id: 'p', kind: 'at', at: tomorrowAt }] }),
      task({ id: 'sin', date: null, reminders: [{ id: 's', kind: 'at', at: tomorrowAt }] }),
    ])
    const overdue = Object.fromEntries(upcomingSchedule(state, NOW).map((entry) => [entry.id, entry.overdue]))
    expect(overdue).toEqual({ h: false, p: true, s: false })
  })

  test('recorta al máximo indicado', () => {
    const reminders = Array.from({ length: 5 }, (_, i) => ({ id: `r${i}`, kind: 'at' as const, at: NOW + (i + 1) * MINUTE }))
    expect(upcomingSchedule(stateOf([task({ id: 'a', reminders })]), NOW, 3)).toHaveLength(3)
  })

  test('el badge cuenta lo pendiente con fecha hasta el día del aviso', () => {
    const tomorrowAt = toInstant('2026-09-12', '09:00')
    const state = stateOf([
      task({ id: 'hoy' }),
      task({ id: 'atrasada', date: '2026-09-01' }),
      task({ id: 'manana', date: '2026-09-12', reminders: [{ id: 'm1', kind: 'at', at: tomorrowAt }] }),
      task({ id: 'sin', date: null }),
      task({ id: 'hecha', done: true }),
    ])
    expect(badgeCount(state.tasks, NOW)).toBe(2)
    expect(upcomingSchedule(state, NOW)[0]!.badge).toBe(3)
  })

  test('mezcla resumen diario y recordatorios por orden de hora', () => {
    const state = stateOf(
      [task({ id: 'm', date: '2026-09-12', reminders: [{ id: 'r', kind: 'at', at: toInstant('2026-09-12', '07:00') }] })],
      { enabled: true, time: '08:30' },
    )
    expect(upcomingSchedule(state, NOW).map((entry) => entry.id).slice(0, 3)).toEqual(['r', 'digest-20260912', 'digest-20260913'])
  })
})

describe('digestEntries', () => {
  const enabled = { enabled: true, time: '08:30' }

  test('desactivado no programa nada', () => {
    expect(digestEntries(stateOf([task({ id: 'a' })]), NOW)).toEqual([])
  })

  test('uno por día con tareas, desde mañana si la hora de hoy ya pasó', () => {
    const state = stateOf(
      [
        task({ id: 'b', title: 'Pan', date: '2026-09-12', order: 1 }),
        task({ id: 'a', title: 'Llamar', date: '2026-09-12', time: '17:00', order: 2 }),
        task({ id: 'c', title: 'Luz', date: '2026-09-12', order: 0 }),
        task({ id: 'd', title: 'Gym', date: '2026-09-12', order: 3 }),
        task({ id: 'x', date: '2026-09-12', done: true }),
      ],
      enabled,
    )
    const entries = digestEntries(state, NOW)
    // Mañana es el primero; los días siguientes esas tareas ya contarían como atrasadas.
    expect(entries.map((entry) => entry.id)).toEqual(['12', '13', '14', '15', '16', '17'].map((d) => `digest-202609${d}`))
    expect(entries[0]).toEqual({
      id: 'digest-20260912',
      taskId: null,
      at: toInstant('2026-09-12', '08:30'),
      title: '4 tareas para hoy',
      body: '17:00 Llamar · Luz · Pan · +1',
      overdue: false,
    })
  })

  test('si no caben todas, adelanta las más importantes', () => {
    const state = stateOf(
      [
        task({ id: 'a', title: 'Llamar', date: '2026-09-12', time: '09:00', order: 0 }),
        task({ id: 'b', title: 'Pan', date: '2026-09-12', order: 1 }),
        task({ id: 'c', title: 'Luz', date: '2026-09-12', order: 2 }),
        task({ id: 'd', title: 'Informe', date: '2026-09-12', order: 3, importance: 7 }),
      ],
      enabled,
    )
    expect(digestEntries(state, NOW)[0]!.body).toBe('Informe · 9:00 Llamar · Pan · +1')
  })

  test('cuenta lo que para ese día estará atrasado', () => {
    const state = stateOf([task({ id: 'hoy', date: TODAY }), task({ id: 'm', date: '2026-09-13' })], enabled)
    const [tomorrow, dayAfter] = digestEntries(state, NOW)
    expect(tomorrow).toMatchObject({ title: 'Nada nuevo para hoy · 1 atrasada', body: '', overdue: true })
    expect(dayAfter).toMatchObject({ title: '1 tarea para hoy · 1 atrasada', body: 'm', overdue: true })
  })

  test('no pasa de una semana', () => {
    const tasks = Array.from({ length: 10 }, (_, i) => task({ id: `t${i}`, date: `2026-09-${String(12 + i).padStart(2, '0')}` }))
    expect(digestEntries(stateOf(tasks, { enabled: true, time: '23:00' }), NOW).length).toBeLessThanOrEqual(DIGEST_DAYS)
  })
})

describe('checkInEntries: preguntar al acabar', () => {
  const meeting = (partial: Partial<Task> = {}) =>
    task({ id: 'r', title: 'Reunión con Jorge', time: '17:30', duration: 60, ...partial })

  test('una tarea que dura pregunta a la hora de acabar', () => {
    const [entry] = checkInEntries(stateOf([meeting()]), NOW)
    expect(entry).toEqual({
      id: 'ask-r',
      taskId: 'r',
      at: toInstant(TODAY, '18:30'),
      title: 'Reunión con Jorge',
      body: '¿Has acabado? · 17:30–18:30',
      overdue: false,
      ask: true,
    })
  })

  test('sin duración, hecha o con el final ya pasado no se pregunta nada', () => {
    expect(checkInEntries(stateOf([meeting({ duration: null })]), NOW)).toEqual([])
    expect(checkInEntries(stateOf([meeting({ done: true })]), NOW)).toEqual([])
    expect(checkInEntries(stateOf([meeting({ time: '08:00' })]), NOW)).toEqual([])
  })

  test('entra en la agenda que se sube, en su sitio por hora', () => {
    const state = stateOf([meeting({ reminders: [{ id: 'r1', kind: 'before', minutes: 0 }] })])
    expect(upcomingSchedule(state, NOW).map((entry) => entry.id)).toEqual(['r1', 'ask-r'])
  })
})

describe('routineEntries: avisos de las rutinas', () => {
  const routine = (partial: Partial<Routine> & { id: string }): Routine => ({
    title: partial.id,
    emoji: null,
    days: [1, 2, 3, 4, 5, 6, 7],
    time: '11:00',
    done: [],
    order: 0,
    createdAt: 0,
    ...partial,
  })
  const withRoutines = (...routines: Routine[]): AppState => ({ ...stateOf([]), routines })

  test('uno a su hora cada día que toca, desde ahora', () => {
    const entries = routineEntries(withRoutines(routine({ id: 'creatina', title: 'Creatina', time: '11:00' })), NOW)
    expect(entries).toHaveLength(ROUTINE_DAYS)
    expect(entries[0]).toEqual({
      id: 'routine-creatina-20260911',
      taskId: null,
      at: toInstant(TODAY, '11:00'),
      title: 'Creatina',
      body: 'Cada día',
      overdue: false,
      routine: { id: 'creatina', date: TODAY },
    })
  })

  test('el aviso lleva el emoji y la racha que se juega, no la hora que ya es', () => {
    const entries = routineEntries(withRoutines(routine({ id: 'r', emoji: '💊', done: ['2026-09-09', '2026-09-10'] })), NOW)
    expect(entries[0]?.body).toBe('💊 · Cada día · racha de 2')
  })

  test('lo ya hecho ese día o su hora pasada no avisa', () => {
    const entries = routineEntries(withRoutines(routine({ id: 'r', time: '09:00' }), routine({ id: 'hecha', done: [TODAY] })), NOW)
    expect(entries.some((entry) => entry.routine?.date === TODAY)).toBe(false)
  })

  test('solo los días que toca; sin hora, ningún aviso', () => {
    // 2026-09-11 es viernes: los lunes caen el 14.
    const entries = routineEntries(withRoutines(routine({ id: 'lunes', days: [1] }), routine({ id: 'sin-hora', time: null })), NOW)
    expect(entries.map((entry) => entry.routine?.date)).toEqual(['2026-09-14'])
  })

  test('entran en la agenda completa, sin tocar el número del icono', () => {
    const [entry] = upcomingSchedule(withRoutines(routine({ id: 'r' })), NOW)
    expect(entry).toMatchObject({ routine: { id: 'r' }, badge: 0 })
  })

  test('con el día empezando a las 4, el aviso de la 1:00 es de la víspera y suena de madrugada', () => {
    const base = withRoutines(routine({ id: 'tarde', time: '01:00', done: [TODAY] }))
    const state: AppState = { ...base, settings: { ...base.settings, dayStart: '04:00' } }
    const [first] = routineEntries(state, NOW)
    // Hoy (11) ya está hecha: el siguiente es el del 12, que suena la madrugada del 13.
    expect(first).toMatchObject({ id: 'routine-tarde-20260912', routine: { date: '2026-09-12' } })
    expect(first!.at).toBe(toInstant('2026-09-13', '01:00'))
  })
})

describe('tareas con plazo', () => {
  // Del lunes 7 al domingo 13; hoy es viernes 11.
  const period = (partial: Partial<Task> = {}) => task({ id: 'p', date: '2026-09-07', until: '2026-09-13', ...partial })

  test('el aviso a la hora suena cada día que queda, con su id por día', () => {
    const entries = upcomingSchedule(stateOf([period({ time: '18:00', reminders: [{ id: 'r', kind: 'before', minutes: 0 }] })]), NOW)
    expect(entries.map((entry) => [entry.id, entry.at])).toEqual([
      ['r-20260911', toInstant('2026-09-11', '18:00')],
      ['r-20260912', toInstant('2026-09-12', '18:00')],
      ['r-20260913', toInstant('2026-09-13', '18:00')],
    ])
    expect(entries.every((entry) => !entry.overdue && entry.taskId === 'p')).toBe(true)
    expect(entries[0]?.body).toBe('Ahora · 18:00')
  })

  test('un aviso de días antes empieza por el primer día que aún no ha avisado', () => {
    const days = (count: number) => {
      const long = period({ date: '2026-09-01', until: '2026-09-30', time: '09:00', reminders: [{ id: 'r', kind: 'before', minutes: count * 1440 }] })
      return upcomingSchedule(stateOf([long]), NOW).map((entry) => [entry.id, entry.at])
    }
    // Hoy a las 9 ya sonó el de mañana; el siguiente es, mañana, el de pasado.
    expect(days(1)[0]).toEqual(['r-20260913', toInstant('2026-09-12', '09:00')])
    expect(days(7)[0]).toEqual(['r-20260919', toInstant('2026-09-12', '09:00')])
    expect(days(7)).toHaveLength(days(0).length)
  })

  test('hecha, no suena', () => {
    const done = period({ time: '18:00', done: true, reminders: [{ id: 'r', kind: 'before', minutes: 0 }] })
    expect(upcomingSchedule(stateOf([done]), NOW)).toEqual([])
  })

  test('sin hora, el aviso dice hasta cuándo vale', () => {
    expect(notificationBody(period(), NOW, [])).toBe('Hasta el domingo')
    expect(notificationBody(period(), toInstant('2026-09-13', '9:00'), [])).toBe('Último día')
    expect(notificationBody(period(), toInstant('2026-09-14', '9:00'), [])).toBe('Pendiente desde ayer')
  })

  test('el resumen la cuenta como de cada día del plazo, y atrasada solo después', () => {
    const entries = digestEntries(stateOf([period()], { enabled: true, time: '08:30' }), toInstant(TODAY, '07:00'))
    const byDay = new Map(entries.map((entry) => [entry.id, entry.title]))
    expect(byDay.get('digest-20260911')).toBe('1 tarea para hoy')
    expect(byDay.get('digest-20260913')).toBe('1 tarea para hoy')
    expect(byDay.get('digest-20260914')).toBe('Nada nuevo para hoy · 1 atrasada')
  })

  test('el aviso de cierre es el del día en que está', () => {
    const [ask] = checkInEntries(stateOf([period({ time: '17:00', duration: 60 })]), NOW)
    expect(ask?.at).toBe(toInstant(TODAY, '18:00'))
  })

  test('cuenta para el número del icono como lo de hoy', () => {
    expect(badgeCount([period(), period({ id: 'futura', date: '2026-09-14', until: '2026-09-18' })], NOW)).toBe(1)
  })
})
