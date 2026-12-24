import { lazy, useEffect } from 'react'
import type { ComponentType } from 'react'
import type { WelcomeRun } from '../../lib/welcome'

/**
 * Lo que no se ve al arrancar va en su propio trozo: la Bandeja y los paneles se piden en cuanto la agenda está
 * pintada (abrirlos no espera a nada); Lugares y Ajustes, la primera vez que se abren.
 */

const loadInbox = () => import('../views/InboxView')
const loadBasket = () => import('../shopping/BasketPopover')
const loadNotes = () => import('../notes')

export const loadSheets = (): Promise<unknown> =>
  Promise.all([loadInbox(), import('../task/TaskSheet'), import('../section/SectionSheet'), loadBasket()])

export const BasketPopover = lazy(() => loadBasket().then((module) => ({ default: module.BasketPopover })))
export const BasketPanel = lazy(() => import('../shopping/BasketPanel').then((module) => ({ default: module.BasketPanel })))
export const InboxView = lazy(() => loadInbox().then((module) => ({ default: module.InboxView })))
export const TaskSheet = lazy(() => import('../task/TaskSheet').then((module) => ({ default: module.TaskSheet })))
export const SectionSheet = lazy(() => import('../section/SectionSheet').then((module) => ({ default: module.SectionSheet })))
export const RoutineSheet = lazy(() => import('../routines/RoutineSheet').then((module) => ({ default: module.RoutineSheet })))
export const PlacesView = lazy(() => import('../places/PlacesView').then((module) => ({ default: module.PlacesView })))
export const SettingsView = lazy(() => import('../settings/SettingsView').then((module) => ({ default: module.SettingsView })))
export const FeedbackMode = lazy(() => import('../feedback/FeedbackMode').then((module) => ({ default: module.FeedbackMode })))
export const PlaceTasksSheet = lazy(() => import('../places/PlaceTasksSheet').then((module) => ({ default: module.PlaceTasksSheet })))
export const NativeWidget = lazy(() => import('../widget/NativeWidget').then((module) => ({ default: module.NativeWidget })))
export const NativeInbox = lazy(() => import('./NativeInbox').then((module) => ({ default: module.NativeInbox })))

// Notas: la lista, el botón de escribir y la nota abierta comparten trozo (con el editor).
export const NotesView = lazy(() => loadNotes().then((module) => ({ default: module.NotesView })))
export const NotesDock = lazy(() => loadNotes().then((module) => ({ default: module.NotesDock })))
export const NoteStage = lazy(() => loadNotes().then((module) => ({ default: module.NoteStage })))

// Avisa de las versiones nuevas de la App Store (en local, con una de muestra si se pide).
export const UpdatePrompt = lazy(() => import('../update/UpdatePrompt').then((module) => ({ default: module.UpdatePrompt })))
// Las tareas con hora al calendario del iPhone, si se ha elegido uno (en local, al de muestra).
// Solo hace algo con el permiso del calendario.
export const CalendarExportSync = lazy(() => import('../calendar/CalendarExportSync').then((module) => ({ default: module.CalendarExportSync })))
// Estadísticas anónimas: el recolector (solo si están encendidas) y la ficha que pide el detalle, una vez.
export const StatsRunner = lazy(() => import('../stats/StatsRunner').then((module) => ({ default: module.StatsRunner })))
export const StatsPrompt = lazy(() => import('../stats/StatsPrompt').then((module) => ({ default: module.StatsPrompt })))

// La bienvenida sale la primera vez, tras una actualización que traiga láminas nuevas y desde Ajustes.
// Si su trozo no llegara a cargarse (o tardara más de la cuenta), la app se abre igual (y no se da por vista).
const WELCOME_LOAD_MS = 8000

interface WelcomeHandlers {
  run: WelcomeRun
  quick?: boolean
  askStats?: boolean
  onReady?: () => void
  onDone: () => void
  onUnavailable: () => void
}

function WelcomeUnavailable({ onReady, onUnavailable }: WelcomeHandlers) {
  useEffect(() => {
    onReady?.()
    onUnavailable()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export const Welcome = lazy<ComponentType<WelcomeHandlers>>(() =>
  Promise.race([
    import('../welcome/Welcome').then((module) => ({ default: module.Welcome })),
    new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('welcome timeout')), WELCOME_LOAD_MS)),
  ]).catch(() => ({ default: WelcomeUnavailable })),
)
