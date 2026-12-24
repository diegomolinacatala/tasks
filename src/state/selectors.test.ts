import { describe, expect, test } from 'vitest'
import type { AppState, Section, Task } from '../types'
import {
  backlogTasks,
  findSection,
  findTask,
  foldDone,
  groupsFor,
  isOverdue,
  overdueTasks,
  progressOf,
  sortedSections,
  tasksOn,
  untimedGroupsFor,
} from './selectors'

const TODAY = '2026-09-11'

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

const state: AppState = {
  schemaVersion: 1,
  tasks: [
    task({ id: 'b', order: 1 }),
    task({ id: 'a', order: 0 }),
    task({ id: 'done', order: 0, done: true }),
    task({ id: 'work', order: 0, sectionId: 's1' }),
    task({ id: 'otro-dia', date: '2026-09-12' }),
    task({ id: 'suelta', date: null }),
  ],
  sections: [section('s2', 1), section('s1', 0)],
  places: [],
  routines: [],
  notes: [],
  noteFolders: [],
  shopping: { items: [], history: [], placeId: null },
  baskets: [],
  collapsed: { overdue: false, backlog: false, routines: false },
  settings: { digest: { enabled: false, time: '08:30' }, calendar: { enabled: false, hidden: [], export: null, done: [] }, stats: { level: null, cohort: null }, dictation: false, theme: 'auto', language: 'es', welcome: 0, dayStart: '00:00' },
}

describe('sortedSections', () => {
  test('respeta el orden guardado', () => {
    expect(sortedSections(state).map((s) => s.id)).toEqual(['s1', 's2'])
  })
})

describe('tasksOn', () => {
  test('filtra por día y deja lo completado al final', () => {
    // El orden es relativo a cada sección, así que la lista plana solo garantiza
    // que lo pendiente va antes que lo completado.
    expect(tasksOn(state, TODAY, TODAY).map((t) => t.id)).toEqual(['a', 'work', 'b', 'done'])
  })

  test('un día sin tareas devuelve lista vacía', () => {
    expect(tasksOn(state, '2030-01-01', TODAY)).toEqual([])
  })
})

describe('backlogTasks', () => {
  test('solo las tareas sin fecha', () => {
    expect(backlogTasks(state).map((t) => t.id)).toEqual(['suelta'])
  })
})

describe('groupsFor', () => {
  test('la raíz va primero y luego las secciones en orden', () => {
    const groups = groupsFor(state, TODAY, TODAY)
    expect(groups.map((g) => g.section?.id ?? 'root')).toEqual(['root', 's1', 's2'])
    expect(groups[0]!.tasks.map((t) => t.id)).toEqual(['a', 'b', 'done'])
    expect(groups[1]!.tasks.map((t) => t.id)).toEqual(['work'])
    expect(groups[2]!.tasks).toEqual([])
  })

  test('lo de una sección que ya no existe se ve en la raíz: nada del día se queda sin sitio', () => {
    // La sección se borró en otro dispositivo mientras en este se le añadía algo.
    const orphan: AppState = {
      ...state,
      tasks: [...state.tasks, task({ id: 'huerfana', order: 2, sectionId: 'borrada' }), task({ id: 'con-hora', time: '10:00', sectionId: 'borrada' })],
    }
    const groups = groupsFor(orphan, TODAY, TODAY)
    expect(groups[0]!.tasks.map((t) => t.id)).toEqual(['a', 'con-hora', 'b', 'huerfana', 'done'])
    expect(groups.flatMap((group) => group.tasks)).toHaveLength(tasksOn(orphan, TODAY, TODAY).length)
    expect(untimedGroupsFor(orphan, TODAY, TODAY)[0]!.tasks.map((t) => t.id)).toEqual(['a', 'b', 'huerfana', 'done'])
  })
})

describe('isOverdue', () => {
  test('solo lo pendiente de un día anterior', () => {
    expect(isOverdue(task({ id: 'a', date: '2026-09-10' }), TODAY)).toBe(true)
    expect(isOverdue(task({ id: 'b', date: '2026-09-10', done: true }), TODAY)).toBe(false)
    expect(isOverdue(task({ id: 'c', date: TODAY }), TODAY)).toBe(false)
    expect(isOverdue(task({ id: 'd', date: '2026-09-12' }), TODAY)).toBe(false)
    expect(isOverdue(task({ id: 'e', date: null }), TODAY)).toBe(false)
  })
})

describe('overdueTasks', () => {
  const atrasadas: AppState = {
    ...state,
    tasks: [
      task({ id: 'ayer', date: '2026-09-10' }),
      task({ id: 'antesdeayer', date: '2026-09-09' }),
      task({ id: 'hecha', date: '2026-09-09', done: true }),
      task({ id: 'hoy', date: TODAY }),
    ],
  }

  test('de la más antigua a la más reciente, sin las completadas', () => {
    expect(overdueTasks(atrasadas, TODAY).map((t) => t.id)).toEqual(['antesdeayer', 'ayer'])
  })

  test('sin atrasos devuelve lista vacía', () => {
    expect(overdueTasks({ ...state, tasks: [task({ id: 'hoy' })] }, TODAY)).toEqual([])
  })
})

describe('findTask / findSection', () => {
  test('devuelven null cuando no hay id o no existe', () => {
    expect(findTask(state, null)).toBeNull()
    expect(findTask(state, 'fantasma')).toBeNull()
    expect(findSection(state, null)).toBeNull()
    expect(findSection(state, 's1')?.id).toBe('s1')
  })
})

describe('progressOf', () => {
  test('cuenta completadas y calcula la proporción', () => {
    expect(progressOf(tasksOn(state, TODAY, TODAY))).toEqual({ total: 4, done: 1, ratio: 0.25 })
  })

  test('una lista vacía no divide por cero', () => {
    expect(progressOf([])).toEqual({ total: 0, done: 0, ratio: 0 })
  })
})

describe('foldDone', () => {
  test('lo hecho antes de hoy va aparte; lo pendiente y lo hecho hoy, a la vista', () => {
    const today = new Date(2026, 8, 11, 12).getTime()
    const yesterday = new Date(2026, 8, 10, 22).getTime()
    const tasks = [
      task({ id: 'p', date: null }),
      task({ id: 'hoy', date: null, done: true, completedAt: today }),
      task({ id: 'ayer', date: null, done: true, completedAt: yesterday }),
      task({ id: 'antigua', date: null, done: true, completedAt: null }),
    ]
    const { shown, earlier } = foldDone(tasks, TODAY)
    expect(shown.map((t) => t.id)).toEqual(['p', 'hoy'])
    expect(earlier.map((t) => t.id)).toEqual(['ayer', 'antigua'])
  })
})

describe('tareas con plazo', () => {
  const withPeriod: AppState = {
    ...state,
    tasks: [
      task({ id: 'hoy', order: 0 }),
      task({ id: 'plazo', date: '2026-09-07', until: '2026-09-13', order: 5 }),
      task({ id: 'acabado', date: '2026-09-01', until: '2026-09-04' }),
    ],
  }

  test('lo que el plazo trae a hoy sale arriba y no está atrasado', () => {
    expect(tasksOn(withPeriod, TODAY, TODAY).map((t) => t.id)).toEqual(['plazo', 'hoy'])
    expect(tasksOn(withPeriod, '2026-09-07', TODAY)).toEqual([])
    expect(isOverdue(withPeriod.tasks[1]!, TODAY)).toBe(false)
  })

  test('con el plazo acabado, atrasada desde su último día', () => {
    expect(overdueTasks(withPeriod, TODAY).map((t) => t.id)).toEqual(['acabado'])
    expect(tasksOn(withPeriod, '2026-09-04', TODAY).map((t) => t.id)).toEqual(['acabado'])
  })
})
