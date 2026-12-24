import type { IsoDate, TabId, Task } from '../types'
import { lastDay, shownDay } from './period'

/** Lo que se tiene delante: la pestaña, el día elegido en la Agenda y si es un ordenador (Bandeja y Agenda a la vez). */
export interface View {
  tab: TabId
  day: IsoDate
  today: IsoDate
  desktop: boolean
}

type Placed = Pick<Task, 'date' | 'until'> & Partial<Pick<Task, 'done' | 'completedAt'>>

/** La tarea está en lo que se ve: su día (el de hoy, si es un plazo en marcha), lo atrasado en hoy o la Bandeja. */
export function isInView(task: Placed, { tab, day, today, desktop }: View): boolean {
  const board = tab === 'agenda' || tab === 'inbox'
  if (task.date === null) return tab === 'inbox' || (desktop && board)
  if (tab !== 'agenda' && !(desktop && board)) return false
  return dayToSee(task, today) === day || (day === today && !task.done && (lastDay(task) ?? today) < today)
}

/** El día al que hay que ir para verla. */
export const dayToSee = (task: Placed, today: IsoDate): IsoDate | null => shownDay({ ...task, done: task.done ?? false, completedAt: task.completedAt ?? null }, today)
