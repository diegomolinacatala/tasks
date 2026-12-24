import { describe, expect, test } from 'vitest'
import type { ComposeTarget } from '../../lib/compose'
import { composeTargets } from '../../lib/compose'
import { toInstant } from '../../lib/date'
import { parseTask } from '../../lib/parse'
import { typedDraft } from './typedDraft'

// Viernes.
const TODAY = '2026-09-11'
const NOW = toInstant(TODAY, '10:00')

const draftOf = (text: string, target?: ComposeTarget) => typedDraft(parseTask(text, NOW, null), target)
const [today, , inbox] = composeTargets(TODAY, TODAY)
const [groceries] = composeTargets(TODAY, TODAY, { id: 'compra', name: 'Compra' })

describe('la tarea de lo escrito en la barra', () => {
  test('lleva todo lo entendido, también el plazo', () => {
    expect(draftOf('Renovar el DNI esta semana', today)).toEqual({
      title: 'Renovar el DNI',
      date: TODAY,
      until: '2026-09-13',
      time: null,
      duration: null,
      reminders: [],
    })
    expect(draftOf('Gimnasio mañana de 7 a 8 de la tarde', today)).toMatchObject({ date: '2026-09-12', time: '19:00', duration: 60 })
  })

  test('lo que no dice día va al destino elegido', () => {
    expect(draftOf('Comprar pan', today).date).toBe(TODAY)
    expect(draftOf('Comprar pan', inbox).date).toBeNull()
    expect(draftOf('Comprar pan').date).toBeNull()
  })

  test('la sección del destino, solo con día', () => {
    expect(draftOf('Comprar pan', groceries)).toMatchObject({ date: TODAY, sectionId: 'compra' })
    expect(draftOf('Comprar pan mañana', groceries)).toMatchObject({ date: '2026-09-12', sectionId: 'compra' })
    expect(draftOf('Comprar pan', today)).not.toHaveProperty('sectionId')
  })
})
