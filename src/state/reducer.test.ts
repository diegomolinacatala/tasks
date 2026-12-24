import { describe, expect, test } from 'vitest'
import { toInstant } from '../lib/date'
import { inScope, placementsOf } from '../lib/order'
import type { AppState, Place, SharedBasket, ShoppingItem, Task } from '../types'
import type { Action } from './actions'
import { emptyState, reducer } from './reducer'
import { tasksOn } from './selectors'

const TODAY = '2026-09-11'

const run = (state: AppState, ...actions: Action[]) => actions.reduce(reducer, state)

const withTasks = (...titles: string[]): AppState =>
  run(emptyState(), ...titles.map((title): Action => ({ type: 'task/add', title, date: TODAY, sectionId: null })))

const titles = (state: AppState) => inScope(state.tasks, `${TODAY}::root`).map((task) => task.title)

describe('task/add', () => {
  test('añade al final del día', () => {
    expect(titles(withTasks('uno', 'dos'))).toEqual(['uno', 'dos'])
  })

  test('normaliza espacios', () => {
    const state = run(emptyState(), { type: 'task/add', title: '  hola   mundo  ', date: null, sectionId: null })
    expect(state.tasks[0]!.title).toBe('hola mundo')
  })

  test('ignora títulos vacíos', () => {
    const state = run(emptyState(), { type: 'task/add', title: '   ', date: TODAY, sectionId: null })
    expect(state.tasks).toHaveLength(0)
  })

  test('no muta el estado anterior', () => {
    const before = emptyState()
    run(before, { type: 'task/add', title: 'x', date: TODAY, sectionId: null })
    expect(before.tasks).toHaveLength(0)
  })

  test('con importancia, la acota; sin ella, la normal', () => {
    const state = run(
      emptyState(),
      { type: 'task/add', title: 'a', date: TODAY, sectionId: null, importance: 7 },
      { type: 'task/add', title: 'b', date: TODAY, sectionId: null, importance: 40 },
      { type: 'task/add', title: 'c', date: TODAY, sectionId: null },
    )
    expect(state.tasks.map((task) => task.importance)).toEqual([7, 10, 1])
  })

  test('una sección que no existe se queda en ninguna', () => {
    const state = run(emptyState(), { type: 'task/add', title: 'a', date: TODAY, sectionId: 'fantasma' })
    expect(state.tasks[0]!.sectionId).toBeNull()
  })

  test('un id que ya existe no crea otra tarea: aplicar la bandeja dos veces no duplica', () => {
    const once = run(emptyState(), { type: 'task/add', id: 'siri', title: 'Comprar pan', date: null, sectionId: null })
    expect(reducer(once, { type: 'task/add', id: 'siri', title: 'Otra', date: TODAY, sectionId: null })).toBe(once)
  })
})

describe('task/toggle', () => {
  test('marca y desmarca registrando el momento', () => {
    const state = withTasks('uno')
    const id = state.tasks[0]!.id
    const done = reducer(state, { type: 'task/toggle', id })
    expect(done.tasks[0]!.done).toBe(true)
    expect(done.tasks[0]!.completedAt).toBeTypeOf('number')

    const undone = reducer(done, { type: 'task/toggle', id })
    expect(undone.tasks[0]!.done).toBe(false)
    expect(undone.tasks[0]!.completedAt).toBeNull()
  })
})

describe('task/reopen', () => {
  test('deshace un tachado; si ya estaba pendiente, no cambia nada', () => {
    const state = withTasks('uno')
    const id = state.tasks[0]!.id
    const done = reducer(state, { type: 'task/toggle', id })
    const reopened = reducer(done, { type: 'task/reopen', id })
    expect(reopened.tasks[0]).toMatchObject({ done: false, completedAt: null })
    // El "Deshacer" de un aviso viejo: entre medias ya se había destachado en otro sitio.
    expect(reducer(reopened, { type: 'task/reopen', id })).toBe(reopened)
    expect(reducer(done, { type: 'task/reopen', id: 'nadie' })).toBe(done)
  })
})

describe('task/remove y task/restore', () => {
  test('borrar y deshacer devuelve la tarea intacta', () => {
    const state = withTasks('uno', 'dos')
    const victim = state.tasks[1] as Task
    const removed = reducer(state, { type: 'task/remove', id: victim.id })
    expect(removed.tasks).toHaveLength(1)

    const restored = reducer(removed, { type: 'task/restore', task: victim })
    expect(titles(restored)).toEqual(['uno', 'dos'])
  })

  test('restaurar dos veces no duplica', () => {
    const state = withTasks('uno')
    const restored = reducer(state, { type: 'task/restore', task: state.tasks[0]! })
    expect(restored.tasks).toHaveLength(1)
  })
})

describe('board/commit', () => {
  test('reescribe sección y orden en una sola pasada', () => {
    const state = withTasks('uno', 'dos', 'tres')
    const [a, b, c] = state.tasks as [Task, Task, Task]
    const next = reducer(state, {
      type: 'board/commit',
      columns: [
        { date: TODAY, sectionId: null, ids: [c.id] },
        { date: TODAY, sectionId: 'work', ids: [b.id, a.id] },
      ],
    })

    expect(inScope(next.tasks, `${TODAY}::root`).map((t) => t.title)).toEqual(['tres'])
    expect(inScope(next.tasks, `${TODAY}::work`).map((t) => t.title)).toEqual(['dos', 'uno'])
  })

  test('las tareas fuera del tablero no se tocan', () => {
    const state = run(withTasks('hoy'), { type: 'task/add', title: 'suelta', date: null, sectionId: null })
    const loose = state.tasks.find((t) => t.title === 'suelta')!
    const next = reducer(state, {
      type: 'board/commit',
      columns: [{ date: TODAY, sectionId: null, ids: [] }],
    })
    expect(next.tasks.find((t) => t.id === loose.id)).toEqual(loose)
  })
})

describe('board/commit entre bloques', () => {
  test('una columna sin fecha manda la tarea al backlog', () => {
    const state = withTasks('uno')
    const id = state.tasks[0]!.id
    const next = reducer(state, {
      type: 'board/commit',
      columns: [
        { date: TODAY, sectionId: null, ids: [] },
        { date: null, sectionId: null, ids: [id] },
      ],
    })
    expect(next.tasks[0]!.date).toBeNull()
    expect(next.tasks[0]!.order).toBe(0)
  })

  test('una tarea atrasada conserva su fecha si no entra en ninguna columna', () => {
    const state = run(emptyState(), { type: 'task/add', title: 'vieja', date: '2026-09-01', sectionId: null })
    const next = reducer(state, { type: 'board/commit', columns: [{ date: TODAY, sectionId: null, ids: [] }] })
    expect(next.tasks[0]!.date).toBe('2026-09-01')
  })
})

describe('board/commit con plazos traídos hasta hoy', () => {
  const TOMORROW = '2026-09-12'
  // Dos plazos ya empezados, lo de hoy y, hecho hoy, otro plazo y otra tarea.
  const board = (): AppState =>
    run(
      emptyState(),
      { type: 'task/add', id: 'p1', title: 'p1', date: '2026-09-07', until: '2026-09-13', sectionId: null },
      { type: 'task/add', id: 'p2', title: 'p2', date: '2026-09-09', until: '2026-09-18', sectionId: null },
      { type: 'task/add', id: 'a', title: 'a', date: TODAY, sectionId: null },
      { type: 'task/add', id: 'b', title: 'b', date: TODAY, sectionId: null },
    )
  const shown = (state: AppState) => tasksOn(state, TODAY, TODAY).map((task) => task.id)
  const drop = (state: AppState, moved: string, ids: string[]) =>
    reducer(state, { type: 'board/commit', moved, columns: [{ date: TODAY, sectionId: null, ids }] })
  /** Todo lo que se puede hacer con un arrastre: cada tarea, en cada puesto. */
  const everyDrop = (ids: string[]) =>
    ids.flatMap((moved) => {
      const rest = ids.filter((id) => id !== moved)
      return ids
        .map((_, index) => ({ moved, ids: [...rest.slice(0, index), moved, ...rest.slice(index)] }))
        .filter((option) => option.ids.join() !== ids.join())
    })
  /** Los días de cada tarea, con la movida ya en hoy. */
  const days = (state: AppState, moved?: string) =>
    Object.fromEntries(state.tasks.map((task) => [task.id, [task.id === moved ? TODAY : task.date, task.until]]))

  test('se ven como se dejaron y solo cambia de día la que se ha movido, también al repetirlo', () => {
    const start = board()
    expect(shown(start)).toEqual(['p1', 'p2', 'a', 'b'])
    for (const first of everyDrop(shown(start))) {
      const once = drop(start, first.moved, first.ids)
      expect(shown(once)).toEqual(first.ids)
      expect(days(once)).toEqual(days(start, first.moved))
      for (const second of everyDrop(first.ids)) {
        const twice = drop(once, second.moved, second.ids)
        expect(shown(twice)).toEqual(second.ids)
        expect(days(twice)).toEqual(days(once, second.moved))
      }
    }
  })

  test('la movida conserva el final de su plazo', () => {
    const next = drop(board(), 'p1', ['p2', 'p1', 'a', 'b'])
    expect(next.tasks.find((task) => task.id === 'p1')).toMatchObject({ date: TODAY, until: '2026-09-13' })
  })

  test('lo hecho también se queda como se deja', () => {
    // Hechas hoy: su día sale de cuándo se tacharon.
    const at = toInstant(TODAY, '09:00')
    const start: AppState = { ...board(), tasks: board().tasks.map((task) => (task.id === 'p2' || task.id === 'b' ? { ...task, done: true, completedAt: at } : task)) }
    expect(shown(start)).toEqual(['p1', 'a', 'p2', 'b'])
    expect(shown(drop(start, 'b', ['p1', 'a', 'b', 'p2']))).toEqual(['p1', 'a', 'b', 'p2'])
    expect(shown(drop(start, 'a', ['a', 'p1', 'p2', 'b']))).toEqual(['a', 'p1', 'p2', 'b'])
  })

  test('lo dejado entre dos plazos sigue ahí al añadir, mover o traer otras', () => {
    const start = run(board(), { type: 'task/add', id: 'vieja', title: 'vieja', date: '2026-09-09', sectionId: null })
    const placed = drop(start, 'b', ['p1', 'b', 'p2', 'a'])
    const without = (state: AppState, ...others: string[]) => shown(state).filter((id) => !others.includes(id))

    expect(shown(run(placed, { type: 'task/add', id: 'n', title: 'n', date: TODAY, sectionId: null }))).toEqual(['p1', 'b', 'p2', 'a', 'n'])
    expect(shown(run(placed, { type: 'task/move', id: 'a', date: TOMORROW, sectionId: null }))).toEqual(['p1', 'b', 'p2'])
    // Lo atrasado del día en que empezó p2 pasa a hoy: ni p2 ni b se mueven de su sitio.
    const brought = run(placed, { type: 'tasks/reschedule', ids: ['vieja'], date: TODAY })
    expect(without(brought, 'vieja')).toEqual(['p1', 'b', 'p2', 'a'])
    // Mañana los plazos siguen en el orden en que se dejaron, y lo que se lleva allí no se cuela entre ellos.
    const moved = run(placed, { type: 'task/move', id: 'b', date: TOMORROW, sectionId: null })
    expect(tasksOn(moved, TOMORROW, TOMORROW).map((task) => task.id)).toEqual(['p1', 'p2', 'b'])
  })

  test('deshacer un cambio de día la devuelve entre los dos plazos', () => {
    const placed = drop(board(), 'b', ['p1', 'b', 'p2', 'a'])
    const before = placementsOf(placed.tasks, ['b'])
    const moved = run(placed, { type: 'task/move', id: 'b', date: TOMORROW, sectionId: null })
    expect(shown(moved)).toEqual(['p1', 'p2', 'a'])
    expect(shown(run(moved, { type: 'tasks/place', placements: before }))).toEqual(['p1', 'b', 'p2', 'a'])
  })

  test('la que no se ha movido conserva su sección aunque ya no exista', () => {
    const lost: AppState = { ...board(), tasks: board().tasks.map((task) => (task.id === 'a' ? { ...task, sectionId: 'borrada' } : task)) }
    const next = drop(lost, 'b', ['p1', 'p2', 'b', 'a'])
    expect(next.tasks.find((task) => task.id === 'a')).toMatchObject({ sectionId: 'borrada', date: TODAY })
    expect(shown(next)).toEqual(['p1', 'p2', 'b', 'a'])
  })
})

describe('block/toggle', () => {
  test('pliega y despliega cada bloque por separado', () => {
    const plegado = reducer(emptyState(), { type: 'block/toggle', block: 'backlog' })
    expect(plegado.collapsed).toEqual({ overdue: false, backlog: true, routines: false })
    expect(reducer(plegado, { type: 'block/toggle', block: 'backlog' }).collapsed.backlog).toBe(false)
  })
})

describe('secciones', () => {
  test('se crean con orden incremental', () => {
    const state = run(emptyState(), { type: 'section/add', name: 'Casa' }, { type: 'section/add', name: 'Trabajo' })
    expect(state.sections.map((s) => s.order)).toEqual([0, 1])
  })

  test('borrar una sección devuelve sus tareas a la raíz del día', () => {
    const withSection = run(emptyState(), { type: 'section/add', name: 'Trabajo' })
    const sectionId = withSection.sections[0]!.id
    const state = run(
      withSection,
      { type: 'task/add', title: 'raíz', date: TODAY, sectionId: null },
      { type: 'task/add', title: 'dentro', date: TODAY, sectionId },
      { type: 'section/remove', id: sectionId },
    )

    expect(state.sections).toHaveLength(0)
    expect(titles(state)).toEqual(['raíz', 'dentro'])
  })

  test('colapsar alterna el estado', () => {
    const state = run(emptyState(), { type: 'section/add', name: 'Casa' })
    const id = state.sections[0]!.id
    expect(reducer(state, { type: 'section/toggle', id }).sections[0]!.collapsed).toBe(true)
  })
})

describe('state/restore', () => {
  const link = { room: 'a'.repeat(32), key: 'clave', member: 'yo', token: 'secreto', owner: true }
  const basket = (id: string, placeId: string | null): SharedBasket => ({ id, name: id, items: [], history: [], placeId, order: 0, link })
  const shop: Place = { id: 'tienda', name: 'Mercadona', aliases: [], location: null, radius: 100 }
  const saved: AppState = { ...withTasks('uno'), places: [shop], baskets: [basket('piso', 'tienda'), basket('familia', null)] }

  test('vuelve lo que había, menos las cestas compartidas, que han seguido vivas', () => {
    const milk: ShoppingItem = { id: 'leche', name: 'Leche', qty: null, done: false, order: 0, createdAt: 0, doneAt: null }
    const cleared = reducer(saved, { type: 'state/clear' })
    // Mientras tanto alguien ha apuntado leche en una y de la otra te han echado.
    const later: AppState = { ...cleared, baskets: cleared.baskets.filter((item) => item.id === 'piso').map((item) => ({ ...item, items: [milk] })) }
    const back = reducer(later, { type: 'state/restore', state: saved, replaced: null })
    expect(titles(back)).toEqual(['uno'])
    expect(back.baskets).toEqual([{ ...basket('piso', 'tienda'), items: [milk] }])
  })

  test('la tienda de una cesta vuelve con su lugar; la elegida después se queda si el lugar existe', () => {
    const withTwo: AppState = { ...saved, places: [shop, { ...shop, id: 'otra', name: 'Lidl' }] }
    const restored = (placeId: string | null, state: AppState) =>
      reducer({ ...emptyState(), baskets: [basket('piso', placeId)] }, { type: 'state/restore', state, replaced: null }).baskets[0]!.placeId
    expect(restored(null, withTwo)).toBe('tienda')
    expect(restored('otra', withTwo)).toBe('otra')
    // La de un lugar creado entre medias se va con él: vuelve la de antes.
    expect(restored('nuevo', withTwo)).toBe('tienda')
    expect(restored(null, { ...saved, places: [] })).toBeNull()
  })
})

describe('state/clear', () => {
  test('deja el estado vacío y versionado', () => {
    const state = reducer(withTasks('uno'), { type: 'state/clear' })
    expect(state).toEqual(emptyState())
  })
})

describe('task/rename', () => {
  test('cambia el título', () => {
    const state = withTasks('viejo')
    const next = reducer(state, { type: 'task/rename', id: state.tasks[0]!.id, title: 'nuevo' })
    expect(next.tasks[0]!.title).toBe('nuevo')
  })

  test('ignora títulos en blanco', () => {
    const state = withTasks('viejo')
    const next = reducer(state, { type: 'task/rename', id: state.tasks[0]!.id, title: '  ' })
    expect(next.tasks[0]!.title).toBe('viejo')
  })
})

describe('task/move', () => {
  test('manda una tarea al backlog', () => {
    const state = withTasks('uno')
    const next = reducer(state, { type: 'task/move', id: state.tasks[0]!.id, date: null, sectionId: null })
    expect(next.tasks[0]!.date).toBeNull()
  })

  test('volver a elegir el mismo día y sección no la manda al final', () => {
    const state = withTasks('uno', 'dos', 'tres')
    const first = state.tasks[0]!
    expect(reducer(state, { type: 'task/move', id: first.id, date: TODAY, sectionId: null })).toBe(state)
    expect(titles(state)).toEqual(['uno', 'dos', 'tres'])
  })

  test('una tarea sin fecha pierde la sección', () => {
    const withSection = run(emptyState(), { type: 'section/add', name: 'Casa', id: 'casa' })
    const state = run(withSection, { type: 'task/add', title: 'uno', date: TODAY, sectionId: 'casa' })
    const id = state.tasks[0]!.id
    expect(reducer(state, { type: 'task/move', id, date: null, sectionId: 'casa' }).tasks[0]!.sectionId).toBeNull()
  })
})

describe('task/importance', () => {
  test('una tarea nueva nace con importancia normal', () => {
    expect(withTasks('uno').tasks[0]!.importance).toBe(1)
  })

  test('cambia la importancia dentro de la escala del 1 al 10', () => {
    const state = withTasks('uno')
    const id = state.tasks[0]!.id
    expect(reducer(state, { type: 'task/importance', id, importance: 7 }).tasks[0]!.importance).toBe(7)
    expect(reducer(state, { type: 'task/importance', id, importance: 40 }).tasks[0]!.importance).toBe(10)
    expect(reducer(state, { type: 'task/importance', id, importance: -3 }).tasks[0]!.importance).toBe(1)
  })

  test('la misma importancia o un valor que no es número no crean estado nuevo', () => {
    const state = withTasks('uno')
    const id = state.tasks[0]!.id
    expect(reducer(state, { type: 'task/importance', id, importance: 1 })).toBe(state)
    expect(reducer(state, { type: 'task/importance', id, importance: Number.NaN })).toBe(state)
  })

  test('no cambia el orden: importancia es tamaño, no posición', () => {
    const state = withTasks('uno', 'dos')
    const next = reducer(state, { type: 'task/importance', id: state.tasks[1]!.id, importance: 9 })
    expect(titles(next)).toEqual(['uno', 'dos'])
  })
})

describe('tasks/reschedule y tasks/place', () => {
  const YESTERDAY = '2026-09-10'
  const overdue = () =>
    run(
      emptyState(),
      { type: 'section/add', name: 'Casa', id: 'casa' },
      { type: 'task/add', id: 'hoy', title: 'hoy', date: TODAY, sectionId: null },
      { type: 'task/add', id: 'a', title: 'a', date: YESTERDAY, sectionId: null },
      { type: 'task/add', id: 'b', title: 'b', date: YESTERDAY, sectionId: 'casa' },
      { type: 'task/add', id: 'c', title: 'c', date: YESTERDAY, sectionId: null },
    )

  test('pasa lo atrasado a hoy, arriba y conservando la sección', () => {
    const next = reducer(overdue(), { type: 'tasks/reschedule', ids: ['a', 'b'], date: TODAY })
    expect(titles(next)).toEqual(['a', 'hoy'])
    expect(inScope(next.tasks, `${TODAY}::casa`).map((task) => task.id)).toEqual(['b'])
    expect(inScope(next.tasks, `${YESTERDAY}::root`).map((task) => task.id)).toEqual(['c'])
  })

  test('nada que mover no crea estado nuevo', () => {
    const state = overdue()
    expect(reducer(state, { type: 'tasks/reschedule', ids: ['hoy', 'nadie'], date: TODAY })).toBe(state)
    expect(reducer(state, { type: 'tasks/place', placements: [{ id: 'nadie', date: TODAY, sectionId: null, index: 0 }] })).toBe(state)
  })

  test('deshacer las devuelve a su día y su sitio', () => {
    const state = overdue()
    const before = placementsOf(state.tasks, ['a', 'b', 'c'])
    const moved = reducer(state, { type: 'tasks/reschedule', ids: ['a', 'b', 'c'], date: TODAY })
    const undone = reducer(moved, { type: 'tasks/place', placements: before })
    const where = (s: AppState) => s.tasks.map(({ id, date, sectionId }) => ({ id, date, sectionId }))
    expect(where(undone)).toEqual(where(state))
    expect(inScope(undone.tasks, `${YESTERDAY}::root`).map((task) => task.id)).toEqual(['a', 'c'])
  })
})

describe('acciones sin efecto', () => {
  test('no crean estado nuevo: ni guardado ni sincronización de más', () => {
    const state = withTasks('uno', 'dos')
    const [a, b] = state.tasks as [Task, Task]
    expect(reducer(state, { type: 'task/rename', id: a.id, title: 'uno' })).toBe(state)
    expect(reducer(state, { type: 'task/toggle', id: 'nadie' })).toBe(state)
    expect(
      reducer(state, { type: 'board/commit', columns: [{ date: TODAY, sectionId: null, ids: [a.id, b.id] }] }),
    ).toBe(state)
  })

  test('crear una tarea sin fecha ignora la sección', () => {
    const state = run(emptyState(), { type: 'task/add', title: 'x', date: null, sectionId: 'casa' })
    expect(state.tasks[0]!.sectionId).toBeNull()
  })
})

describe('scope/reorder', () => {
  test('reescribe el orden del scope', () => {
    const state = withTasks('uno', 'dos')
    const [a, b] = state.tasks as [Task, Task]
    const next = reducer(state, { type: 'scope/reorder', scope: `${TODAY}::root`, ids: [b.id, a.id] })
    expect(titles(next)).toEqual(['dos', 'uno'])
  })
})

describe('sections/reorder', () => {
  test('aplica el nuevo orden', () => {
    const state = run(emptyState(), { type: 'section/add', name: 'A' }, { type: 'section/add', name: 'B' })
    const [a, b] = state.sections
    const next = reducer(state, { type: 'sections/reorder', ids: [b!.id, a!.id] })
    expect(next.sections.find((s) => s.id === b!.id)!.order).toBe(0)
  })

  test('ignora secciones que no aparecen en la lista', () => {
    const state = run(emptyState(), { type: 'section/add', name: 'A' })
    const next = reducer(state, { type: 'sections/reorder', ids: ['otro'] })
    expect(next.sections[0]!.order).toBe(0)
  })
})

describe('section/rename', () => {
  test('cambia el nombre y respeta los vacíos', () => {
    const state = run(emptyState(), { type: 'section/add', name: 'Casa' })
    const id = state.sections[0]!.id
    expect(reducer(state, { type: 'section/rename', id, name: 'Hogar' }).sections[0]!.name).toBe('Hogar')
    expect(reducer(state, { type: 'section/rename', id, name: ' ' }).sections[0]!.name).toBe('Casa')
  })

  test('ignora secciones sin nombre al crearlas', () => {
    expect(reducer(emptyState(), { type: 'section/add', name: '  ' }).sections).toHaveLength(0)
  })
})

describe('state/replace', () => {
  test('sustituye el estado completo', () => {
    const imported = withTasks('importada')
    expect(reducer(emptyState(), { type: 'state/replace', state: imported })).toEqual(imported)
  })

  test('al cargar lo guardado conserva el permiso del dictado', () => {
    const saved = reducer(withTasks('guardada'), { type: 'settings/dictation', allowed: true })
    expect(reducer(emptyState(), { type: 'state/replace', state: saved }).settings.dictation).toBe(true)
  })
})

describe('state/import', () => {
  test('el permiso del dictado es de este dispositivo: importar una copia no lo cambia', () => {
    const allowed = reducer(emptyState(), { type: 'settings/dictation', allowed: true })
    const fromElsewhere = withTasks('importada')
    const imported = reducer(allowed, { type: 'state/import', state: fromElsewhere })
    expect(imported.tasks.map((task) => task.title)).toEqual(['importada'])
    expect(imported.settings.dictation).toBe(true)
    const granted = reducer(fromElsewhere, { type: 'settings/dictation', allowed: true })
    expect(reducer(emptyState(), { type: 'state/import', state: granted }).settings.dictation).toBe(false)
  })
})

describe('settings/dictation', () => {
  test('sin permiso por defecto; se da y se retira', () => {
    expect(emptyState().settings.dictation).toBe(false)
    const allowed = reducer(emptyState(), { type: 'settings/dictation', allowed: true })
    expect(allowed.settings.dictation).toBe(true)
    expect(reducer(allowed, { type: 'settings/dictation', allowed: false }).settings.dictation).toBe(false)
  })

  test('repetirlo no cambia nada y no toca el resumen diario', () => {
    const allowed = reducer(emptyState(), { type: 'settings/dictation', allowed: true })
    expect(reducer(allowed, { type: 'settings/dictation', allowed: true })).toBe(allowed)
    expect(allowed.settings.digest).toEqual(emptyState().settings.digest)
  })
})

describe('settings/stats', () => {
  test('sin elegir no cuenta: la cohorte solo se fija si se cuenta, y una vez', () => {
    expect(emptyState().settings.stats).toEqual({ level: null, cohort: null })
    const unasked = reducer(emptyState(), { type: 'settings/stats', cohort: '2026-11-02' })
    expect(unasked.settings.stats.cohort).toBeNull()
    const declined = reducer(emptyState(), { type: 'settings/stats', level: 'off', cohort: '2026-11-02' })
    expect(declined.settings.stats).toEqual({ level: 'off', cohort: null })
    const basic = reducer(emptyState(), { type: 'settings/stats', level: 'basic' })
    const counted = reducer(basic, { type: 'settings/stats', cohort: '2026-11-02' })
    expect(counted.settings.stats).toEqual({ level: 'basic', cohort: '2026-11-02' })
    expect(reducer(counted, { type: 'settings/stats', cohort: '2026-11-09' }).settings.stats.cohort).toBe('2026-11-02')
    // Apagarlas no borra la cohorte: si vuelve a contar, sigue siendo la misma semana de empezar.
    expect(reducer(counted, { type: 'settings/stats', level: 'off' }).settings.stats).toEqual({ level: 'off', cohort: '2026-11-02' })
    // Aceptarlas y fijar la semana en una sola acción.
    const both = reducer(emptyState(), { type: 'settings/stats', level: 'full', cohort: '2026-11-02' })
    expect(both.settings.stats).toEqual({ level: 'full', cohort: '2026-11-02' })
  })
})

describe('task/add con hora y recordatorios', () => {
  test('guarda la hora válida y asigna id a cada recordatorio', () => {
    const state = run(emptyState(), {
      type: 'task/add',
      title: 'llamar',
      date: TODAY,
      sectionId: null,
      time: '17:00',
      reminders: [
        { kind: 'before', minutes: 0 },
        { kind: 'before', minutes: 0 },
        { kind: 'at', at: 1 },
      ],
    })
    const task = state.tasks[0]!
    expect(task.time).toBe('17:00')
    expect(task.reminders.map((r) => r.kind)).toEqual(['before', 'at'])
    expect(new Set(task.reminders.map((r) => r.id)).size).toBe(2)
  })

  test('descarta horas inválidas y arranca sin recordatorios por defecto', () => {
    const state = run(emptyState(), { type: 'task/add', title: 'x', date: TODAY, sectionId: null, time: '25:00' })
    expect(state.tasks[0]!.time).toBeNull()
    expect(state.tasks[0]!.reminders).toEqual([])
  })
})

describe('task/setTime', () => {
  test('pone y quita la hora', () => {
    const state = withTasks('uno')
    const id = state.tasks[0]!.id
    const timed = reducer(state, { type: 'task/setTime', id, time: '09:30' })
    expect(timed.tasks[0]!.time).toBe('09:30')
    expect(reducer(timed, { type: 'task/setTime', id, time: null }).tasks[0]!.time).toBeNull()
  })

  test('quitar la hora quita también la duración', () => {
    const state = withTasks('uno')
    const id = state.tasks[0]!.id
    const timed = reducer(reducer(state, { type: 'task/setTime', id, time: '09:30' }), { type: 'task/setDuration', id, duration: 60 })
    expect(timed.tasks[0]!.duration).toBe(60)
    const untimed = reducer(timed, { type: 'task/setTime', id, time: null })
    expect(untimed.tasks[0]!.duration).toBeNull()
  })

  test('ignora horas inválidas y cambios nulos sin crear estado nuevo', () => {
    const state = withTasks('uno')
    const id = state.tasks[0]!.id
    expect(reducer(state, { type: 'task/setTime', id, time: '9:30' })).toBe(state)
    expect(reducer(state, { type: 'task/setTime', id, time: null })).toBe(state)
  })
})

describe('task/schedule', () => {
  const YESTERDAY = '2026-09-10'

  test('pone día, hora y duración, y avisa a la hora si no tenía avisos relativos', () => {
    const state = run(emptyState(), { type: 'task/add', title: 'uno', date: null, sectionId: null })
    const id = state.tasks[0]!.id
    const next = reducer(state, { type: 'task/schedule', id, date: TODAY, time: '10:00', duration: 60, reminderId: 'r-hora' })
    expect(next.tasks[0]).toMatchObject({ date: TODAY, time: '10:00', duration: 60, reminders: [{ id: 'r-hora', kind: 'before', minutes: 0 }] })
    expect(state.tasks[0]!.date).toBeNull()
  })

  test('con un aviso relativo ya puesto no añade otro; sin reminderId tampoco', () => {
    const base = run(emptyState(), { type: 'task/add', title: 'uno', date: TODAY, sectionId: null, reminders: [{ kind: 'before', minutes: 15 }] })
    const id = base.tasks[0]!.id
    const scheduled = reducer(base, { type: 'task/schedule', id, date: TODAY, time: '10:00', duration: null, reminderId: 'r-hora' })
    expect(scheduled.tasks[0]!.reminders.map((reminder) => reminder.id)).toEqual(base.tasks[0]!.reminders.map((reminder) => reminder.id))
    const plain = run(emptyState(), { type: 'task/add', title: 'dos', date: TODAY, sectionId: null })
    expect(reducer(plain, { type: 'task/schedule', id: plain.tasks[0]!.id, date: TODAY, time: '10:00', duration: null }).tasks[0]!.reminders).toEqual([])
  })

  test('de otro día pasa a este con su sección; en el mismo conserva su sitio', () => {
    const withSection = run(emptyState(), { type: 'section/add', name: 'Trabajo', id: 'trabajo' })
    const state = run(
      withSection,
      { type: 'task/add', title: 'vieja', date: YESTERDAY, sectionId: 'trabajo' },
      { type: 'task/add', title: 'a', date: TODAY, sectionId: null },
      { type: 'task/add', title: 'b', date: TODAY, sectionId: null },
    )
    const old = state.tasks.find((task) => task.title === 'vieja')!
    const moved = reducer(state, { type: 'task/schedule', id: old.id, date: TODAY, time: '09:00', duration: 30 })
    expect(moved.tasks.find((task) => task.title === 'vieja')).toMatchObject({ date: TODAY, sectionId: 'trabajo', time: '09:00', duration: 30 })
    const first = state.tasks.find((task) => task.title === 'a')!
    const same = reducer(state, { type: 'task/schedule', id: first.id, date: TODAY, time: '09:00', duration: null })
    expect(titles(same)).toEqual(['a', 'b'])
  })

  test('con plazo: a un día dentro de él lo conserva; fuera, se queda solo en ese día', () => {
    const state = run(emptyState(), { type: 'task/add', title: 'semana', date: '2026-09-07', sectionId: null, until: '2026-09-13' })
    const id = state.tasks[0]!.id
    expect(reducer(state, { type: 'task/schedule', id, date: TODAY, time: '10:00', duration: null }).tasks[0]).toMatchObject({ date: TODAY, until: '2026-09-13', time: '10:00' })
    expect(reducer(state, { type: 'task/schedule', id, date: '2026-09-20', time: '10:00', duration: null }).tasks[0]).toMatchObject({ date: '2026-09-20', until: null })
  })

  test('una que ya tenía hora y duración las cambia por las nuevas', () => {
    const state = run(emptyState(), { type: 'task/add', title: 'uno', date: TODAY, sectionId: null, time: '09:00', duration: 30 })
    const id = state.tasks[0]!.id
    expect(reducer(state, { type: 'task/schedule', id, date: TODAY, time: '16:45', duration: 60 }).tasks[0]).toMatchObject({ time: '16:45', duration: 60 })
    expect(reducer(state, { type: 'task/schedule', id, date: TODAY, time: '16:45', duration: null }).tasks[0]).toMatchObject({ time: '16:45', duration: null })
  })

  test('acota la duración y descarta lo inválido', () => {
    const state = withTasks('uno')
    const id = state.tasks[0]!.id
    expect(reducer(state, { type: 'task/schedule', id, date: TODAY, time: '10:00', duration: 2 }).tasks[0]!.duration).toBe(5)
    expect(reducer(state, { type: 'task/schedule', id, date: 'hoy', time: '10:00', duration: null })).toBe(state)
    expect(reducer(state, { type: 'task/schedule', id, date: TODAY, time: '25:00', duration: null })).toBe(state)
    expect(reducer(state, { type: 'task/schedule', id: 'nadie', date: TODAY, time: '10:00', duration: null })).toBe(state)
  })

  test('deshacer: volver a su sitio, quitar la hora y el aviso que trajo', () => {
    const state = run(emptyState(), { type: 'task/add', title: 'uno', date: null, sectionId: null }, { type: 'task/add', title: 'dos', date: null, sectionId: null })
    const task = state.tasks[0]!
    const before = placementsOf(state.tasks, [task.id])
    const scheduled = reducer(state, { type: 'task/schedule', id: task.id, date: TODAY, time: '10:00', duration: 60, reminderId: 'r-hora' })
    const undone = run(
      scheduled,
      { type: 'tasks/place', placements: before },
      { type: 'task/setTime', id: task.id, time: task.time },
      { type: 'reminder/remove', taskId: task.id, reminderId: 'r-hora' },
    )
    expect(undone.tasks.find((item) => item.id === task.id)).toMatchObject({ date: null, time: null, duration: null, reminders: [] })
    expect(inScope(undone.tasks, 'backlog').map((item) => item.title)).toEqual(['uno', 'dos'])
  })
})

describe('recordatorios', () => {
  test('añadir y quitar sin mutar', () => {
    const state = withTasks('uno')
    const taskId = state.tasks[0]!.id
    const added = reducer(state, { type: 'reminder/add', taskId, reminder: { kind: 'at', at: 5 } })
    expect(state.tasks[0]!.reminders).toEqual([])
    const reminderId = added.tasks[0]!.reminders[0]!.id
    const removed = reducer(added, { type: 'reminder/remove', taskId, reminderId })
    expect(removed.tasks[0]!.reminders).toEqual([])
  })

  test('quitar uno inexistente devuelve el mismo estado', () => {
    const state = withTasks('uno')
    expect(reducer(state, { type: 'reminder/remove', taskId: state.tasks[0]!.id, reminderId: 'x' })).toBe(state)
    expect(reducer(state, { type: 'reminder/add', taskId: 'nadie', reminder: { kind: 'at', at: 5 } })).toBe(state)
  })

  test('posponer sustituye los avisos ya sonados', () => {
    const state = withTasks('uno')
    const id = state.tasks[0]!.id
    const next = run(
      state,
      { type: 'reminder/add', taskId: id, reminder: { kind: 'at', at: 100 } },
      { type: 'task/snooze', id, at: 900, now: 500 },
    )
    expect(next.tasks[0]!.reminders.map((r) => (r.kind === 'at' ? r.at : null))).toEqual([900])
  })

  test('posponer con id propio se deshace quitando ese aviso: lo que haya cambiado entre medias se queda', () => {
    const state = withTasks('uno')
    const id = state.tasks[0]!.id
    const next = run(state, { type: 'task/snooze', id, at: 900, now: 500, reminderId: 'luego' })
    expect(next.tasks[0]!.reminders).toEqual([{ id: 'luego', kind: 'at', at: 900 }])
    const undone = run(next, { type: 'task/rename', id, title: 'otro' }, { type: 'reminder/remove', taskId: id, reminderId: 'luego' })
    expect(undone.tasks[0]).toMatchObject({ title: 'otro', reminders: [] })
  })

  test('mandar a sin fecha conserva los recordatorios', () => {
    const state = run(withTasks('uno'), { type: 'task/setTime', id: withTasks('uno').tasks[0]!.id, time: '10:00' })
    const id = state.tasks[0]!.id
    const next = run(
      state,
      { type: 'reminder/add', taskId: id, reminder: { kind: 'before', minutes: 0 } },
      { type: 'task/move', id, date: null, sectionId: null },
    )
    expect(next.tasks[0]!.reminders).toHaveLength(1)
  })
})

describe('lugares', () => {
  test('place/restore devuelve el lugar y los avisos que se llevó borrarlo', () => {
    const base = run(withTasks('uno'), { type: 'place/add', id: 'p1', name: 'Mercadona' })
    const id = base.tasks[0]!.id
    const withReminder = reducer(base, { type: 'reminder/add', taskId: id, reminder: { kind: 'place', placeId: 'p1', on: 'arrive' } })
    const reminder = withReminder.tasks[0]!.reminders[0]!
    const removed = reducer(withReminder, { type: 'place/remove', id: 'p1' })
    expect(removed.tasks[0]!.reminders).toHaveLength(0)
    const place = withReminder.places[0]!
    const restored = reducer(removed, { type: 'place/restore', place, reminders: [{ taskId: id, reminder }] })
    expect(restored.places).toEqual([place])
    expect(restored.tasks[0]!.reminders).toEqual([reminder])
    // Ya está: repetirlo no duplica nada.
    expect(reducer(restored, { type: 'place/restore', place, reminders: [{ taskId: id, reminder }] })).toBe(restored)
  })

  const location = { lat: 39.47, lng: -0.38, address: 'Calle Colón 1' }

  test('añadir guarda el nombre limpio, sin ubicación y con el radio por defecto', () => {
    const state = run(emptyState(), { type: 'place/add', id: 'p1', name: '  Mercadona  ' })
    expect(state.places).toEqual([{ id: 'p1', name: 'Mercadona', aliases: [], location: null, radius: 150 }])
  })

  test('no añade nombres vacíos ni repetidos', () => {
    const state = run(emptyState(), { type: 'place/add', id: 'p1', name: 'Mercadona' })
    expect(reducer(state, { type: 'place/add', id: 'p2', name: '   ' })).toBe(state)
    expect(reducer(state, { type: 'place/add', id: 'p2', name: 'mercadona' })).toBe(state)
  })

  test('actualizar cambia ubicación, radio y nombre sin mutar', () => {
    const state = run(emptyState(), { type: 'place/add', id: 'p1', name: 'Mercadona' })
    const next = reducer(state, { type: 'place/update', id: 'p1', name: 'Mercadona Colón', location, radius: 5 })
    expect(state.places[0]!.location).toBeNull()
    expect(next.places[0]).toEqual({ id: 'p1', name: 'Mercadona Colón', aliases: [], location, radius: 20 })
    expect(reducer(next, { type: 'place/update', id: 'nadie', radius: 300 })).toBe(next)
  })

  test('renombrar con el nombre de otro lugar conserva el nombre actual', () => {
    const state = run(
      emptyState(),
      { type: 'place/add', id: 'p1', name: 'Mercadona' },
      { type: 'place/add', id: 'p2', name: 'Lidl' },
      { type: 'place/update', id: 'p2', name: 'mercadona', radius: 300 },
    )
    expect(state.places.map((place) => [place.name, place.radius])).toEqual([
      ['Mercadona', 150],
      ['Lidl', 300],
    ])
  })

  test('borrar un lugar quita sus avisos de las tareas', () => {
    const state = run(
      emptyState(),
      { type: 'place/add', id: 'p1', name: 'Mercadona' },
      {
        type: 'task/add',
        title: 'pan',
        date: null,
        sectionId: null,
        reminders: [
          { kind: 'place', placeId: 'p1', on: 'arrive' },
          { kind: 'at', at: 5 },
        ],
      },
      { type: 'place/remove', id: 'p1' },
    )
    expect(state.places).toEqual([])
    expect(state.tasks[0]!.reminders.map((reminder) => reminder.kind)).toEqual(['at'])
  })
})

describe('duración', () => {
  const withMeeting = (duration: number | null = null) =>
    run(emptyState(), { type: 'task/add', title: 'Reunión', date: TODAY, sectionId: null, time: '17:30', duration })

  const only = (state: AppState) => state.tasks[0]!

  test('se guarda al crear la tarea y se sanea', () => {
    expect(only(withMeeting(60)).duration).toBe(60)
    expect(only(withMeeting()).duration).toBeNull()
    expect(only(withMeeting(1)).duration).toBe(5)
  })

  test('se pone y se quita desde el panel', () => {
    const start = withMeeting()
    const { id } = only(start)
    const set = run(start, { type: 'task/setDuration', id, duration: 90 })
    expect(only(set).duration).toBe(90)
    expect(only(run(set, { type: 'task/setDuration', id, duration: null })).duration).toBeNull()
  })

  test('poner la misma duración no cambia el estado', () => {
    const state = withMeeting(60)
    expect(run(state, { type: 'task/setDuration', id: only(state).id, duration: 60 })).toBe(state)
  })

  test('«Todavía no» alarga la tarea para volver a preguntar', () => {
    const state = withMeeting(60)
    const now = toInstant(TODAY, '18:30')
    expect(only(run(state, { type: 'task/extend', id: only(state).id, now })).duration).toBe(75)
  })

  test('alargar una tarea sin duración no hace nada', () => {
    const state = withMeeting()
    expect(run(state, { type: 'task/extend', id: only(state).id, now: Date.now() })).toBe(state)
  })
})

describe('rutinas', () => {
  const withRoutine = () =>
    run(emptyState(), { type: 'routine/add', id: 'r', title: '  Tomar   creatina ', days: [7, 1, 1, 9], time: '10:00' })
  const routineOf = (state: AppState) => state.routines[0]!

  test('routine/add sanea título, días y hora', () => {
    expect(routineOf(withRoutine())).toMatchObject({ id: 'r', title: 'Tomar creatina', days: [1, 7], time: '10:00', done: [] })
  })

  test('sin título o con id repetido no añade nada', () => {
    const state = withRoutine()
    expect(run(state, { type: 'routine/add', title: '   ', days: [1], time: null })).toBe(state)
    expect(run(state, { type: 'routine/add', id: 'r', title: 'Otra', days: [1], time: null })).toBe(state)
  })

  test('una hora que no es hora se queda sin hora', () => {
    const state = run(emptyState(), { type: 'routine/add', title: 'Leer', days: [], time: '26:00' })
    expect(routineOf(state)).toMatchObject({ time: null, days: [1, 2, 3, 4, 5, 6, 7] })
  })

  test('routine/toggle tacha y destacha ese día', () => {
    const done = run(withRoutine(), { type: 'routine/toggle', id: 'r', date: TODAY })
    expect(routineOf(done).done).toEqual([TODAY])
    expect(routineOf(run(done, { type: 'routine/toggle', id: 'r', date: TODAY })).done).toEqual([])
  })

  test('routine/set es idempotente', () => {
    const done = run(withRoutine(), { type: 'routine/set', id: 'r', date: TODAY, done: true })
    expect(run(done, { type: 'routine/set', id: 'r', date: TODAY, done: true })).toBe(done)
    expect(routineOf(run(done, { type: 'routine/set', id: 'r', date: TODAY, done: false })).done).toEqual([])
  })

  test('un día mal formado no toca nada', () => {
    const state = withRoutine()
    expect(run(state, { type: 'routine/toggle', id: 'r', date: 'hoy' })).toBe(state)
  })

  test('routine/update cambia lo que llega y deja lo demás', () => {
    const state = run(withRoutine(), { type: 'routine/update', id: 'r', days: [1, 2, 3, 4, 5], time: null })
    expect(routineOf(state)).toMatchObject({ title: 'Tomar creatina', days: [1, 2, 3, 4, 5], time: null })
  })

  test('routine/update sin cambios devuelve el mismo estado', () => {
    const state = withRoutine()
    expect(run(state, { type: 'routine/update', id: 'r', title: 'Tomar creatina', days: [7, 1] })).toBe(state)
  })

  test('nace sin emoji salvo que se le dé uno, y solo uno', () => {
    expect(routineOf(withRoutine()).emoji).toBeNull()
    const state = run(emptyState(), { type: 'routine/add', title: 'Leer', days: [1], time: null, emoji: '📖 y más 📚' })
    expect(routineOf(state).emoji).toBe('📖')
  })

  test('routine/update pone, cambia y quita el emoji sin tocar lo demás', () => {
    const set = run(withRoutine(), { type: 'routine/update', id: 'r', emoji: '💊' })
    expect(routineOf(set)).toMatchObject({ emoji: '💊', title: 'Tomar creatina', days: [1, 7], time: '10:00' })
    expect(run(set, { type: 'routine/update', id: 'r', emoji: '💊' })).toBe(set)
    expect(routineOf(run(set, { type: 'routine/update', id: 'r', days: [1] })).emoji).toBe('💊')
    expect(routineOf(run(set, { type: 'routine/update', id: 'r', emoji: null })).emoji).toBeNull()
    expect(routineOf(run(set, { type: 'routine/update', id: 'r', emoji: 'no' })).emoji).toBeNull()
  })

  test('borrar y deshacer', () => {
    const state = withRoutine()
    const routine = routineOf(state)
    const removed = run(state, { type: 'routine/remove', id: 'r' })
    expect(removed.routines).toEqual([])
    expect(run(removed, { type: 'routine/restore', routine }).routines).toEqual([routine])
  })

  test('no pasa del tope', () => {
    const many = Array.from({ length: 60 }, (_, index): Action => ({ type: 'routine/add', title: `r${index}`, days: [1], time: null }))
    expect(run(emptyState(), ...many).routines).toHaveLength(50)
  })
})

describe('apariencia', () => {
  test('settings/dayStart guarda una hora válida y nada más', () => {
    expect(emptyState().settings.dayStart).toBe('00:00')
    const state = run(emptyState(), { type: 'settings/dayStart', time: '04:30' })
    expect(state.settings.dayStart).toBe('04:30')
    expect(run(state, { type: 'settings/dayStart', time: '25:00' })).toBe(state)
    expect(run(state, { type: 'settings/dayStart', time: '04:30' })).toBe(state)
  })

  test('settings/theme guarda la elegida', () => {
    expect(run(emptyState(), { type: 'settings/theme', theme: 'dark' }).settings.theme).toBe('dark')
  })

  test('la misma apariencia no cambia el estado', () => {
    const state = emptyState()
    expect(run(state, { type: 'settings/theme', theme: state.settings.theme })).toBe(state)
  })

  test('importar una copia no cambia la apariencia de este dispositivo', () => {
    const dark = run(emptyState(), { type: 'settings/theme', theme: 'dark' })
    const other = { ...emptyState(), settings: { ...emptyState().settings, theme: 'light' as const } }
    expect(run(dark, { type: 'state/import', state: other }).settings.theme).toBe('dark')
  })

  test('borrarlo todo tampoco', () => {
    const dark = run(emptyState(), { type: 'settings/theme', theme: 'dark' }, { type: 'task/add', title: 'x', date: null, sectionId: null })
    const cleared = run(dark, { type: 'state/clear' })
    expect(cleared.tasks).toEqual([])
    expect(cleared.settings.theme).toBe('dark')
  })
})

describe('bienvenida vista', () => {
  test('una instalación nueva no la ha visto', () => {
    expect(emptyState().settings.welcome).toBe(0)
  })

  test('settings/welcome guarda la versión vista y nunca vuelve atrás', () => {
    const seen = run(emptyState(), { type: 'settings/welcome', version: 2 })
    expect(seen.settings.welcome).toBe(2)
    expect(run(seen, { type: 'settings/welcome', version: 1 })).toBe(seen)
    expect(run(seen, { type: 'settings/welcome', version: 2 })).toBe(seen)
    expect(run(seen, { type: 'settings/welcome', version: 3 }).settings.welcome).toBe(3)
  })

  test('una versión que no es válida no cambia nada', () => {
    const state = emptyState()
    expect(run(state, { type: 'settings/welcome', version: -4 })).toBe(state)
    expect(run(state, { type: 'settings/welcome', version: 1.5 })).toBe(state)
  })

  test('es de este dispositivo: ni importar una copia ni borrarlo todo la cambian', () => {
    const seen = run(emptyState(), { type: 'settings/welcome', version: 2 })
    expect(run(seen, { type: 'state/import', state: emptyState() }).settings.welcome).toBe(2)
    expect(run(seen, { type: 'state/clear' }).settings.welcome).toBe(2)
    const elsewhere = run(emptyState(), { type: 'settings/welcome', version: 5 })
    expect(run(emptyState(), { type: 'state/import', state: elsewhere }).settings.welcome).toBe(0)
  })
})

describe('plazos', () => {
  const added = run(emptyState(), { type: 'task/add', id: 'p', title: 'Llamar al banco', date: TODAY, until: '2026-09-13', sectionId: null })
  const until = (state: AppState) => state.tasks[0]!.until

  test('se guarda al añadir solo si acaba después del día', () => {
    expect(until(added)).toBe('2026-09-13')
    expect(until(run(emptyState(), { type: 'task/add', title: 'x', date: TODAY, until: TODAY, sectionId: null }))).toBeNull()
    expect(until(run(emptyState(), { type: 'task/add', title: 'x', date: null, until: '2026-09-13', sectionId: null }))).toBeNull()
  })

  test('se pone y se quita; repetirlo no cambia nada', () => {
    const cleared = reducer(added, { type: 'task/until', id: 'p', until: null })
    expect(until(cleared)).toBeNull()
    expect(until(reducer(cleared, { type: 'task/until', id: 'p', until: '2026-09-20' }))).toBe('2026-09-20')
    expect(reducer(added, { type: 'task/until', id: 'p', until: '2026-09-13' })).toBe(added)
    expect(reducer(added, { type: 'task/until', id: 'p', until: 'viernes' })).toBe(added)
  })

  test('moverla dentro del plazo lo conserva; más allá, pasa a ser solo de ese día', () => {
    expect(until(reducer(added, { type: 'task/move', id: 'p', date: '2026-09-12', sectionId: null }))).toBe('2026-09-13')
    expect(until(reducer(added, { type: 'task/move', id: 'p', date: '2026-09-14', sectionId: null }))).toBeNull()
    expect(until(reducer(added, { type: 'task/move', id: 'p', date: null, sectionId: null }))).toBeNull()
  })

  test('deshacer devuelve también el plazo', () => {
    const moved = reducer(added, { type: 'task/move', id: 'p', date: '2026-09-20', sectionId: null })
    const back = reducer(moved, { type: 'task/move', id: 'p', date: TODAY, sectionId: null, until: '2026-09-13' })
    expect(back.tasks[0]).toMatchObject({ date: TODAY, until: '2026-09-13' })
  })

  test('pasar a hoy lo que se quedó sin hacer después del plazo lo deja solo para hoy', () => {
    const late = run(emptyState(), { type: 'task/add', id: 'p', title: 'x', date: '2026-09-01', until: '2026-09-04', sectionId: null })
    const moved = reducer(late, { type: 'tasks/reschedule', ids: ['p'], date: TODAY })
    expect(moved.tasks[0]).toMatchObject({ date: TODAY, until: null })
    const undone = reducer(moved, { type: 'tasks/place', placements: placementsOf(late.tasks, ['p']) })
    expect(undone.tasks[0]).toMatchObject({ date: '2026-09-01', until: '2026-09-04' })
  })

  test('soltarla en el día que se ve la deja en él con el mismo final', () => {
    const carried = run(emptyState(), { type: 'task/add', id: 'p', title: 'x', date: '2026-09-07', until: '2026-09-13', sectionId: null })
    const dropped = reducer(carried, { type: 'board/commit', columns: [{ date: TODAY, sectionId: null, ids: ['p'] }] })
    expect(dropped.tasks[0]).toMatchObject({ date: TODAY, until: '2026-09-13' })
  })
})

describe('el calendario del iPhone', () => {
  const on = (state: AppState) => reducer(state, { type: 'settings/calendar', enabled: true })

  test('se enciende y se apaga sin tocar los ocultos', () => {
    const hidden = reducer(on(emptyState()), { type: 'settings/calendar', hidden: ['festivos'] })
    expect(hidden.settings.calendar).toEqual({ enabled: true, hidden: ['festivos'], export: null, done: [] })
    expect(reducer(hidden, { type: 'settings/calendar', enabled: false }).settings.calendar).toEqual({ enabled: false, hidden: ['festivos'], export: null, done: [] })
  })

  test('el calendario donde van las tareas se elige y se quita sin tocar lo demás', () => {
    const chosen = reducer(on(emptyState()), { type: 'settings/calendar', export: 'trabajo' })
    expect(chosen.settings.calendar).toEqual({ enabled: true, hidden: [], export: 'trabajo', done: [] })
    expect(reducer(chosen, { type: 'settings/calendar', export: null }).settings.calendar.export).toBeNull()
    expect(reducer(chosen, { type: 'settings/calendar', export: 'trabajo' })).toBe(chosen)
  })

  test('lo que no cambia nada devuelve el mismo estado', () => {
    const state = on(emptyState())
    expect(reducer(state, { type: 'settings/calendar', enabled: true })).toBe(state)
    expect(reducer(state, { type: 'settings/calendar', hidden: [] })).toBe(state)
  })

  test('es de este dispositivo: importar una copia o borrarlo todo no lo cambia', () => {
    const state = reducer(on(emptyState()), { type: 'settings/calendar', hidden: ['trabajo'] })
    const elsewhere = { ...emptyState(), settings: { ...emptyState().settings, calendar: { enabled: false, hidden: ['otro'], export: 'x', done: [] } } }
    expect(reducer(state, { type: 'state/import', state: elsewhere }).settings.calendar).toEqual({ enabled: true, hidden: ['trabajo'], export: null, done: [] })
    expect(reducer(state, { type: 'state/clear' }).settings.calendar).toEqual({ enabled: true, hidden: ['trabajo'], export: null, done: [] })
  })
})

describe('event/set', () => {
  const meeting = `reunion@${toInstant(TODAY, '17:00')}`
  const call = `llamada@${toInstant(TODAY, '09:00')}`
  const mark = (state: AppState, key: string, done = true): AppState => reducer(state, { type: 'event/set', key, done })
  const marked = () => mark(reducer(emptyState(), { type: 'settings/calendar', enabled: true, export: 'tasks' }), meeting)

  test('marca y desmarca un evento como hecho', () => {
    const state = marked()
    expect(state.settings.calendar.done).toEqual([meeting])
    expect(mark(state, meeting, false).settings.calendar.done).toEqual([])
  })

  test('lo que ya está así devuelve el mismo estado', () => {
    const state = marked()
    expect(mark(state, meeting)).toBe(state)
    const empty = emptyState()
    expect(mark(empty, call, false)).toBe(empty)
  })

  test('una clave sin inicio no se marca', () => {
    const state = emptyState()
    expect(mark(state, 'sin-inicio')).toBe(state)
  })

  test('no muta el estado anterior', () => {
    const before = marked()
    const snapshot = structuredClone(before)
    mark(before, call)
    mark(before, meeting, false)
    expect(before).toEqual(snapshot)
  })

  test('cambiar el resto del calendario conserva lo hecho', () => {
    const state = marked()
    const hidden = reducer(state, { type: 'settings/calendar', hidden: ['festivos'] })
    expect(hidden.settings.calendar).toEqual({ enabled: true, hidden: ['festivos'], export: 'tasks', done: [meeting] })
    expect(hidden.settings.calendar.done).toBe(state.settings.calendar.done)
    expect(reducer(hidden, { type: 'settings/calendar', enabled: false, export: null }).settings.calendar.done).toEqual([meeting])
  })

  test('importar una copia lo conserva; borrarlo todo lo quita y deja el resto del calendario', () => {
    const state = marked()
    const elsewhere = { ...emptyState(), settings: { ...emptyState().settings, calendar: { enabled: false, hidden: [], export: null, done: [call] } } }
    expect(reducer(state, { type: 'state/import', state: elsewhere }).settings.calendar.done).toEqual([meeting])
    expect(reducer(state, { type: 'state/clear' }).settings.calendar).toEqual({ enabled: true, hidden: [], export: 'tasks', done: [] })
  })
})

describe('el + de una sección', () => {
  test('la tarea cae en esa sección del día', () => {
    const withSection = reducer(emptyState(), { type: 'section/add', name: 'Compra' })
    const id = withSection.sections[0]!.id
    const added = reducer(withSection, { type: 'task/add', title: 'Leche', date: '2026-10-08', sectionId: id })
    expect(added.tasks[0]).toMatchObject({ title: 'Leche', date: '2026-10-08', sectionId: id })
  })
})
