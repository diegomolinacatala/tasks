import { describe, expect, test } from 'vitest'
import type { AppState, Note, Section, Task } from '../types'
import { emptyState } from '../state/reducer'
import { addDays, toInstant } from './date'
import type { Routine } from '../types'
import { setLanguage } from './i18n'
import { newLine } from './notes/model'
import { WIDGET_DAYS, WIDGET_MAX_INBOX, WIDGET_MAX_NOTES, WIDGET_MAX_TASKS, routineSettles, widgetSnapshot, widgetToggles } from './widget'

const TODAY = '2026-09-16'
const NOW = toInstant(TODAY, '10:00')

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

const section = (id: string, order: number): Section => ({ id, name: id, order, collapsed: false })

const stateWith = (tasks: Task[], sections: Section[] = []): AppState => ({ ...emptyState(), tasks, sections })

const ids = (state: AppState) => widgetSnapshot(state, NOW).tasks.map((item) => item.id)

describe('widgetSnapshot', () => {
  test('lleva solo lo que el widget puede enseñar', () => {
    const snapshot = widgetSnapshot(
      stateWith([task({ id: 'hoy', title: 'Comprar pan', time: '17:00', importance: 4, reminders: [{ id: 'r', kind: 'before', minutes: 10 }] })]),
      NOW,
    )
    expect(snapshot).toEqual({
      version: 1,
      tasks: [{ id: 'hoy', title: 'Comprar pan', date: TODAY, time: '17:00', done: false, importance: 4 }],
      routines: [],
      inbox: [],
      notes: [],
      language: 'es',
      dayShift: 0,
    })
  })

  test('las notas, como en su lista: las fijadas arriba y después las últimas, sin las eliminadas', () => {
    const note = (id: string, updatedAt: number, extra: Partial<Note> = {}): Note => ({
      id,
      blocks: [
        { ...newLine('title', id), id: `${id}-1`, pos: 'a' },
        { ...newLine('body', `Texto de ${id}`), id: `${id}-2`, pos: 'b' },
      ],
      folderId: null,
      pinned: false,
      taskId: null,
      createdAt: 0,
      updatedAt,
      deletedAt: null,
      ...extra,
    })
    const notes = [note('vieja', 10), note('nueva', 30), note('fijada', 5, { pinned: true }), note('borrada', 40, { deletedAt: 50 })]
    expect(widgetSnapshot({ ...emptyState(), notes }, NOW).notes).toEqual([
      { id: 'fijada', title: 'fijada', snippet: 'Texto de fijada', at: 5, pinned: true },
      { id: 'nueva', title: 'nueva', snippet: 'Texto de nueva', at: 30, pinned: false },
      { id: 'vieja', title: 'vieja', snippet: 'Texto de vieja', at: 10, pinned: false },
    ])
    const many = Array.from({ length: 30 }, (_, index) => note(`n${index}`, index))
    expect(widgetSnapshot({ ...emptyState(), notes: many }, NOW).notes).toHaveLength(WIDGET_MAX_NOTES)
  })

  test('lo atrasado pendiente entra; lo atrasado hecho y lo sin fecha, no', () => {
    const state = stateWith([
      task({ id: 'atrasada', date: '2026-09-10' }),
      task({ id: 'hecha-ayer', date: '2026-09-15', done: true }),
      task({ id: 'sin-fecha', date: null }),
      task({ id: 'hecha-hoy', done: true }),
    ])
    expect(ids(state)).toEqual(['atrasada', 'hecha-hoy'])
  })

  test('incluye los próximos días para que el widget cambie de día sin abrir la app', () => {
    const state = stateWith([
      task({ id: 'ultimo', date: addDays(TODAY, WIDGET_DAYS) }),
      task({ id: 'fuera', date: addDays(TODAY, WIDGET_DAYS + 1) }),
      task({ id: 'manana', date: addDays(TODAY, 1), done: true }),
    ])
    expect(ids(state)).toEqual(['manana', 'ultimo'])
  })

  test('ordena por día y, dentro del día, como la pantalla principal: raíz y después secciones', () => {
    const state = stateWith(
      [
        task({ id: 'casa-1', sectionId: 'casa', order: 1 }),
        task({ id: 'trabajo-0', sectionId: 'trabajo', order: 0 }),
        task({ id: 'raiz-1', order: 1 }),
        task({ id: 'raiz-0', order: 0 }),
        task({ id: 'casa-0', sectionId: 'casa', order: 0 }),
        task({ id: 'manana', date: addDays(TODAY, 1) }),
      ],
      [section('trabajo', 1), section('casa', 0)],
    )
    expect(ids(state)).toEqual(['raiz-0', 'raiz-1', 'casa-0', 'casa-1', 'trabajo-0', 'manana'])
  })

  test('lo atrasado va por fecha y orden, sin mirar la sección, como el bloque Atrasadas', () => {
    const state = stateWith(
      [
        task({ id: 'b', date: '2026-09-14', sectionId: 'casa', order: 0 }),
        task({ id: 'a', date: '2026-09-14', order: 1 }),
        task({ id: 'antigua', date: '2026-09-01', order: 5 }),
      ],
      [section('casa', 0)],
    )
    expect(ids(state)).toEqual(['antigua', 'b', 'a'])
  })

  test('recorta por el final: lo lejano sobra antes que lo de hoy', () => {
    const many = Array.from({ length: WIDGET_MAX_TASKS }, (_, index) => task({ id: `lejos-${index}`, date: addDays(TODAY, 3), order: index }))
    const state = stateWith([...many, task({ id: 'hoy' })])
    const result = ids(state)
    expect(result).toHaveLength(WIDGET_MAX_TASKS)
    expect(result[0]).toBe('hoy')
  })

  test('no depende de la hora del día: misma foto en todo el día', () => {
    const state = stateWith([task({ id: 'a' })])
    expect(widgetSnapshot(state, toInstant(TODAY, '00:01'))).toEqual(widgetSnapshot(state, toInstant(TODAY, '23:59')))
  })
})

describe('widgetToggles', () => {
  const tasks = [task({ id: 'pendiente' }), task({ id: 'hecha', done: true })]

  test('alterna solo lo que el widget dejó distinto', () => {
    expect(
      widgetToggles(tasks, [
        { taskId: 'pendiente', done: true },
        { taskId: 'hecha', done: true },
      ]),
    ).toEqual(['pendiente'])
  })

  test('desmarcar desde el widget también cuenta', () => {
    expect(widgetToggles(tasks, [{ taskId: 'hecha', done: false }])).toEqual(['hecha'])
  })

  test('ignora tareas borradas desde entonces', () => {
    expect(widgetToggles(tasks, [{ taskId: 'borrada', done: true }])).toEqual([])
  })

  test('con la misma tarea repetida manda la última', () => {
    expect(
      widgetToggles(tasks, [
        { taskId: 'pendiente', done: true },
        { taskId: 'pendiente', done: false },
      ]),
    ).toEqual([])
  })
})

describe('rutinas en el widget', () => {
  const routine = (partial: Partial<Routine> & { id: string }): Routine => ({
    title: partial.id,
    emoji: null,
    days: [1, 2, 3, 4, 5, 6, 7],
    time: null,
    done: [],
    order: 0,
    createdAt: 0,
    ...partial,
  })

  test('van en orden de hora, con su emoji y el diario de la última semana', () => {
    const state = {
      ...emptyState(),
      routines: [
        routine({ id: 'tarde', time: '18:00', done: ['2026-01-01', addDays(TODAY, -3), TODAY] }),
        routine({ id: 'manana', emoji: '☕', time: '10:00', days: [1, 3] }),
      ],
    }
    expect(widgetSnapshot(state, NOW).routines).toEqual([
      { id: 'manana', title: 'manana', emoji: '☕', time: '10:00', days: [1, 3], done: [] },
      { id: 'tarde', title: 'tarde', emoji: null, time: '18:00', days: [1, 2, 3, 4, 5, 6, 7], done: [addDays(TODAY, -3), TODAY] },
    ])
  })

  test('routineSettles deja solo lo que existe y cambia', () => {
    const routines = [routine({ id: 'a', done: [TODAY] }), routine({ id: 'b' })]
    expect(
      routineSettles(routines, [
        { routineId: 'a', date: TODAY, done: true },
        { routineId: 'b', date: TODAY, done: true },
        { routineId: 'borrada', date: TODAY, done: true },
      ]),
    ).toEqual([{ routineId: 'b', date: TODAY, done: true }])
  })
})

describe('la Bandeja en el widget', () => {
  test('lleva lo que no tiene fecha, en el orden de la app y lo pendiente primero', () => {
    const state = stateWith([
      task({ id: 'segunda', date: null, order: 2, importance: 6 }),
      task({ id: 'hecha', date: null, order: 0, done: true }),
      task({ id: 'primera', date: null, order: 1 }),
      task({ id: 'con-fecha', date: TODAY }),
    ])
    expect(widgetSnapshot(state, NOW).inbox).toEqual([
      { id: 'primera', title: 'primera', done: false, importance: 1 },
      { id: 'segunda', title: 'segunda', done: false, importance: 6 },
      { id: 'hecha', title: 'hecha', done: true, importance: 1 },
    ])
  })

  test('tiene tope, para no escribir fotos enormes', () => {
    const many = Array.from({ length: WIDGET_MAX_INBOX + 5 }, (_, index) => task({ id: `t${index}`, date: null, order: index }))
    expect(widgetSnapshot(stateWith(many), NOW).inbox).toHaveLength(WIDGET_MAX_INBOX)
  })

  test('tachar desde el widget una tarea de la Bandeja se aplica como las de hoy', () => {
    const tasks = [task({ id: 'b', date: null })]
    expect(widgetToggles(tasks, [{ taskId: 'b', done: true }])).toEqual(['b'])
  })

  test('lleva el idioma de la app para los textos del widget', () => {
    setLanguage('en')
    try {
      expect(widgetSnapshot(stateWith([]), NOW).language).toBe('en')
    } finally {
      setLanguage('es')
    }
  })
})

describe('tareas con plazo', () => {
  test('pendiente, va con su primer día y el final del plazo: el widget la enseña cada día de él', () => {
    const snapshot = widgetSnapshot(stateWith([task({ id: 'p', date: '2026-09-14', until: '2026-09-18' })]), NOW)
    expect(snapshot.tasks).toEqual([{ id: 'p', title: 'p', date: '2026-09-14', until: '2026-09-18', time: null, done: false, importance: 1 }])
  })

  test('hecha, solo el día en que se hizo', () => {
    const done = task({ id: 'p', date: '2026-09-10', until: '2026-09-18', done: true, completedAt: NOW })
    expect(widgetSnapshot(stateWith([done]), NOW).tasks).toEqual([{ id: 'p', title: 'p', date: TODAY, time: null, done: true, importance: 1 }])
  })
})

describe('el calendario en el widget', () => {
  const meeting = {
    key: `reunion@${toInstant(TODAY, '17:00')}`,
    id: 'reunion',
    calendarId: 'trabajo',
    title: 'Reunión',
    start: toInstant(TODAY, '17:00'),
    end: toInstant(TODAY, '18:00'),
    allDay: false,
    color: '#1a73e8',
    location: null,
  }
  const far = { ...meeting, key: 'lejos', start: toInstant(addDays(TODAY, 20), '09:00'), end: toInstant(addDays(TODAY, 20), '10:00') }

  test('encendido, lleva qué calendarios oculta y los eventos de la semana', () => {
    const state = { ...emptyState(), settings: { ...emptyState().settings, calendar: { enabled: true, hidden: ['festivos'], export: null, done: [] } } }
    const snapshot = widgetSnapshot(state, NOW, [meeting, far])
    expect(snapshot.calendar).toEqual({ hidden: ['festivos'] })
    expect(snapshot.events).toEqual([{ id: meeting.key, title: 'Reunión', start: meeting.start, end: meeting.end, allDay: false, color: '#1a73e8' }])
  })

  test('apagado, nada de calendario', () => {
    expect(widgetSnapshot(emptyState(), NOW, [meeting])).not.toHaveProperty('calendar')
  })

  test('encendido pero sin eventos a mano (Siri, avisos), el widget sigue leyendo el calendario', () => {
    const on = { ...emptyState(), settings: { ...emptyState().settings, calendar: { enabled: true, hidden: ['festivos'], export: null, done: [] } } }
    const snapshot = widgetSnapshot(on, NOW, null)
    expect(snapshot.calendar).toEqual({ hidden: ['festivos'] })
    expect(snapshot).not.toHaveProperty('events')
  })

  test('lleva los eventos hechos, para que el widget no los enseñe; también uno que empezó ayer y sigue hoy', () => {
    const overnight = `guardia@${toInstant(addDays(TODAY, -1), '22:00')}`
    const tomorrow = `manana@${toInstant(addDays(TODAY, 1), '09:00')}`
    const done = [overnight, meeting.key, tomorrow]
    const state = { ...emptyState(), settings: { ...emptyState().settings, calendar: { enabled: true, hidden: [], export: null, done } } }
    const snapshot = widgetSnapshot(state, NOW, [meeting])
    expect(snapshot.calendar).toEqual({ hidden: [], done })
    // La foto lleva el evento igual: es el widget el que no lo enseña (también con EventKit).
    expect(snapshot.events).toHaveLength(1)
  })

  test('sin nada hecho, no lleva la lista', () => {
    const state = { ...emptyState(), settings: { ...emptyState().settings, calendar: { enabled: true, hidden: [], export: null, done: [] } } }
    expect(widgetSnapshot(state, NOW, null).calendar).toEqual({ hidden: [] })
  })
})
