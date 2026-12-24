import { Activity, Suspense, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { finishBoot } from './lib/boot'
import { track, trackBoot } from './lib/stats/bus'
import { shouldAskStats } from './lib/stats/settings'
import type { ComposeTarget } from './lib/compose'
import { composeTargets } from './lib/compose'
import { relativeLabel, shortTime } from './lib/date'
import { periodLabel } from './lib/period'
import { capitalize } from './lib/title'
import { INBOX_EVENT } from './lib/inbox'
import { SAVE_FAILED_EVENT } from './lib/persistence'
import { draftsFromInterpreted } from './lib/interpret'
import type { ParsedTask } from './lib/parse'
import { parseSpoken, warmUpParser } from './lib/parse'
import { isNative, showsPlaces } from './lib/platform'
import { haptic } from './lib/platform/feedback'
import { parseRoutine } from './lib/repeat'
import { applyTheme } from './lib/theme'
import type { WelcomeRun } from './lib/welcome'
import { FULL_WELCOME, WELCOME_VERSION, availablePlates, welcomeOnLaunch } from './lib/welcome'
import { showsCalendar } from './lib/platform/calendar'
import { TodayContext, useRoutineDay, useToday } from './hooks/useToday'
import { useCopy, useLanguage } from './state/LanguageProvider'
import { useAppState, useDispatch, useFirstRun } from './state/StoreProvider'
import { isOverdue } from './state/selectors'
import type { TabId, Task, TaskDraft } from './types'
import { Composer } from './components/compose/Composer'
import { SizingContext } from './components/importance/sizing'
import { useAddTasks } from './components/compose/useAddTasks'
import { usePush } from './components/push/pushContext'
import { useAddRoutines } from './components/routines/useAddRoutines'
import { useNotificationActions } from './components/push/useNotificationActions'
import { TabBar } from './components/shell/TabBar'
import {
  BasketPanel,
  BasketPopover,
  CalendarExportSync,
  FeedbackMode,
  InboxView,
  NativeInbox,
  NativeWidget,
  NoteStage,
  NotesDock,
  NotesView,
  PlaceTasksSheet,
  PlacesView,
  RoutineSheet,
  SectionSheet,
  SettingsView,
  StatsPrompt,
  StatsRunner,
  TaskSheet,
  UpdatePrompt,
  Welcome,
  loadSheets,
} from './components/shell/screens'
import { useDesktopKeys } from './components/shell/useDesktopKeys'
import { useDock } from './components/shell/useDock'
import { useKeyboardInset } from './components/shell/useKeyboardInset'
import { useNativeActions } from './components/shell/useNativeActions'
import { useOpenNote } from './components/shell/useOpenNote'
import type { RowActions } from './components/task/rowActions'
import type { TaskOrigin } from './components/task/TaskSheet'
import { OPEN_TASK_EVENT, RowActionsContext } from './components/task/rowActions'
import { useTaskActions } from './components/task/useTaskActions'
import { HereLocatorProvider } from './components/places/HereLocator'
import { pendingCount } from './lib/shopping'
import { OPEN_BASKET_EVENT, openBasket as openBasketTab } from './lib/basketTab'
import { useDesktop } from './lib/desktop'
import { dayToSee, isInView } from './lib/landing'
import { newNoteFolder } from './lib/notes/folder'
import { openNote } from './lib/notes/open'
import { revealRow } from './lib/reveal'
import { DesktopNav } from './components/shell/DesktopNav'
import { HeaderButtons } from './components/shell/HeaderButtons'
import { Skeleton } from './components/ui/Skeleton'
import { useToast } from './components/ui/Toast'
import { AgendaView } from './components/views/AgendaView'
import './components/shell/shell.css'

const COPY = {
  es: {
    undo: 'Deshacer',
    view: 'Ver',
    inbox: 'Bandeja',
    noDate: 'Sin fecha',
    many: (count: number, titles: string) => `${count} tareas: ${titles}`,
    noSection: 'sin sección',
    stopWriting: 'Dejar de escribir',
    schedule: 'Horario',
    scheduleFailed: 'No se han podido programar los avisos. Se reintenta solo.',
    saveFailed: 'No se está guardando. Libera espacio en el dispositivo o exporta una copia.',
    exportNow: 'Exportar',
  },
  en: {
    undo: 'Undo',
    view: 'View',
    inbox: 'Inbox',
    noDate: 'No date',
    many: (count: number, titles: string) => `${count} tasks: ${titles}`,
    noSection: 'no section',
    stopWriting: 'Stop writing',
    schedule: 'Schedule',
    scheduleFailed: 'Reminders couldn’t be scheduled. It’ll retry on its own.',
    saveFailed: 'Changes aren’t being saved. Free up space on your device or export a backup.',
    exportNow: 'Export',
  },
} as const

/** El Worker: avisos, dictado y el buzón de sugerencias. Sin él (en local), no hay sugerencias. */
const API_URL = import.meta.env.VITE_PUSH_API

/** Lo que se espera tras el arranque para preparar el analizador (la entrada de la app dura menos). */
const WARM_UP_MS = 1200
/** …y para pedir Notas (con su editor), que así se abren en el mismo toque. */
const NOTES_LOAD_MS = 2600

/** Las pestañas donde se escribe y se ordena: llevan el compositor y el modo "Aa". */
const WRITING: ReadonlySet<TabId> = new Set(['inbox', 'agenda'])

/** Tocar el velo (o cualquier cosa que no sea la barra) suelta el teclado. */
const stopComposing = () => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}

export function App() {
  const state = useAppState()
  const dispatch = useDispatch()
  const today = useToday()
  // Las rutinas cambian de día a la hora elegida (medianoche si no): lo tachado de madrugada es de ayer.
  const routineToday = useRoutineDay(state.settings.dayStart)
  const typing = useKeyboardInset()
  const toast = useToast()
  const addTasks = useAddTasks()
  const actions = useTaskActions()
  const push = usePush()
  const copy = useCopy(COPY)
  const language = useLanguage()
  // La PWA no puede avisar por lugar: allí esas frases se dejan tal cual.
  const places = isNative ? state.places : null

  const [tab, setTab] = useState<TabId>('agenda')
  // La barra de pestañas cambia al momento; la pestaña nueva se prepara sin bloquear el toque (en un
  // móvil modesto, montar una lista larga se nota) y aparece en cuanto está.
  const shownTab = useDeferredValue(tab)
  // Cada pestaña se monta la primera vez que se abre y después se conserva (con su scroll).
  const [visited, setVisited] = useState<ReadonlySet<TabId>>(() => new Set<TabId>(['agenda']))
  const [day, setDay] = useState(today)
  const [taskId, setTaskId] = useState<string | null>(null)
  const [fromNotification, setFromNotification] = useState(false)
  const [sectionId, setSectionId] = useState<string | null>(null)
  const [routineId, setRoutineId] = useState<string | null>(null)
  const [routineLoaded, setRoutineLoaded] = useState(false)
  const [placeId, setPlaceId] = useState<string | null>(null)
  const [focusRequest, setFocusRequest] = useState(0)
  // El widget o el control del micrófono: la barra empieza a escuchar en cuanto está delante.
  const [dictateRequest, setDictateRequest] = useState(0)
  // El + de una sección de la Agenda: la barra se abre con esa sección como destino.
  const [composeSection, setComposeSection] = useState<string | null>(null)
  const focusComposer = useRef<(() => void) | null>(null)
  // Modo "Aa": las filas enseñan su mando de importancia en lugar del asa de mover.
  const [sizing, setSizing] = useState(false)
  // En un ordenador, Bandeja, Agenda y la cesta a la vez, en columnas (`lib/desktop.ts`).
  const desktop = useDesktop()
  const [deskOpenedAt] = useState(() => Date.now())
  const [devicesRequest, setDevicesRequest] = useState(0)
  // La cesta (la lista de la compra), desplegada desde su icono; se monta la primera vez que se abre.
  const [basketOpen, setBasketOpen] = useState(false)
  const [basketUsed, setBasketUsed] = useState(false)
  // Notas ya está pedida: la nota abierta (y su editor) se monta sin esperar a nada.
  const [notesReady, setNotesReady] = useState(false)
  // La barra de escribir tiene el foco: las pestañas se apartan y la lista queda tras un velo.
  const [composing, setComposing] = useState(false)
  // Modo sugerencia (desde Ajustes): ir a cualquier sitio, rodearlo y escribir qué cambiarías.
  const [suggesting, setSuggesting] = useState(false)
  // La bienvenida: entera la primera vez, con lo nuevo tras actualizar, y a petición desde Ajustes.
  const firstRun = useFirstRun()
  const [welcome, setWelcome] = useState<WelcomeRun | null>(() =>
    welcomeOnLaunch(firstRun, state.settings.welcome, availablePlates(showsCalendar, showsPlaces, isNative || import.meta.env.DEV, Boolean(import.meta.env.VITE_PUSH_API))),
  )
  // Tras el primer cambio de pestaña, las pestañas entran con su animación (en el arranque, no).
  const [switched, setSwitched] = useState(false)
  const scrollers = useRef<Partial<Record<TabId, HTMLDivElement | null>>>({})
  const scrollTops = useRef<Partial<Record<TabId, number>>>({})
  // La pestaña actual también en un ref: un "Ver" de un aviso antiguo no debe guardar el scroll de otra.
  const currentTab = useRef(tab)

  useEffect(() => applyTheme(state.settings.theme), [state.settings.theme])

  // Qué pestañas se ven (estadísticas: pantallas, ya con «Solo visitas»).
  useEffect(() => track(`view/${shownTab}`), [shownTab])

  useEffect(() => {
    // Ya hay estado pintado: se funde el arranque (#boot) y la app entra. Con bienvenida lo funde
    // ella cuando está pintada (`onReady`): así no llega a verse la app vacía por debajo.
    if (!welcome) {
      finishBoot()
      // Con bienvenida, el arranque espera a su trozo: no dice cuánto tarda la app en abrir.
      trackBoot(performance.now())
    }
    if (isNative) void import('./lib/platform/shell').then(({ showApp }) => showApp())
    void loadSheets()
    // Con la app ya entrada, en un rato libre: la primera tecla en la barra no espera a compilar nada.
    const warm = window.setTimeout(() => warmUpParser(Date.now()), WARM_UP_MS)
    const notes = window.setTimeout(() => setNotesReady(true), NOTES_LOAD_MS)
    return () => {
      window.clearTimeout(warm)
      window.clearTimeout(notes)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Si los avisos no se pueden programar, se dice una vez (no en cada reintento); Ajustes lo repite.
  const scheduleFailed = useRef(false)
  useEffect(() => {
    if (push.syncFailed && !scheduleFailed.current) toast({ message: copy.scheduleFailed, tone: 'error' })
    scheduleFailed.current = push.syncFailed
  }, [push.syncFailed]) // eslint-disable-line react-hooks/exhaustive-deps

  // Pasada la medianoche con la app abierta, si se miraba "hoy", se sigue mirando hoy.
  const previousToday = useRef(today)
  useEffect(() => {
    const previous = previousToday.current
    if (previous === today) return
    previousToday.current = today
    setDay((current) => (current === previous ? today : current))
  }, [today])

  // Al volver a una pestaña, su scroll donde estaba: oculta pierde la posición. Si estaba arriba no
  // se toca: escribir `scrollTop` obliga a calcular el diseño de golpe, y en un móvil modesto se nota.
  useLayoutEffect(() => {
    const node = scrollers.current[shownTab]
    const top = scrollTops.current[shownTab] ?? 0
    if (node && top > 0) node.scrollTop = top
  }, [shownTab])

  // En un ordenador la Bandeja y la Agenda son la misma pantalla: la pestaña es siempre la Agenda.
  const onDesktop = useRef(desktop)
  onDesktop.current = desktop
  const go = useCallback((asked: TabId) => {
    const next = onDesktop.current && asked === 'inbox' ? 'agenda' : asked
    const leaving = currentTab.current
    if (leaving === next) return
    scrollTops.current[leaving] = scrollers.current[leaving]?.scrollTop ?? 0
    currentTab.current = next
    setVisited((current) => (current.has(next) ? current : new Set([...current, next])))
    setTab(next)
    setSwitched(true)
    haptic('selection')
    if (!WRITING.has(next)) setSizing(false)
  }, [])

  // Si el estado deja de guardarse, lo hecho desde entonces se perdería al cerrar: hay que decirlo.
  useEffect(() => {
    const onFail = () => toast({ message: copy.saveFailed, actionLabel: copy.exportNow, tone: 'error', onAction: () => go('settings') })
    window.addEventListener(SAVE_FAILED_EVENT, onFail)
    return () => window.removeEventListener(SAVE_FAILED_EVENT, onFail)
  }, [toast, copy, go])

  // Cerrada (acabada o saltada): esta versión queda vista y no vuelve a salir sola.
  // Desde Ajustes la portada no tiene que esperar a ninguna pantalla de arranque.
  const [welcomeQuick, setWelcomeQuick] = useState(false)
  const closeWelcome = useCallback(() => {
    setWelcome(null)
    setWelcomeQuick(false)
    dispatch({ type: 'settings/welcome', version: WELCOME_VERSION })
  }, [dispatch])

  const [agendaReset, setAgendaReset] = useState(0)
  const reselect = (current: TabId) => {
    scrollers.current[current]?.scrollTo({ top: 0, behavior: 'smooth' })
    if (current === 'agenda') {
      setDay(today)
      setAgendaReset((count) => count + 1)
    }
  }

  const openTask = useCallback((id: string | null) => {
    setFromNotification(false)
    setTaskId(id)
  }, [])

  // El panel de un lugar (por encima de App) abre una tarea con un aviso del DOM.
  useEffect(() => {
    const onOpen = (event: Event) => {
      const id = (event as CustomEvent<unknown>).detail
      if (typeof id === 'string') openTask(id)
    }
    window.addEventListener(OPEN_TASK_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_TASK_EVENT, onOpen)
  }, [openTask])

  const openRoutine = useCallback((id: string | null) => {
    if (id !== null) setRoutineLoaded(true)
    setRoutineId(id)
  }, [])
  const { addRoutine, makeRoutine } = useAddRoutines({ openTask, openRoutine })

  const rowActions = useMemo<RowActions>(
    () => ({
      toggle: actions.toggle,
      remove: actions.remove,
      open: openTask,
      setImportance: actions.setImportance,
      toggleRoutine: actions.toggleRoutine,
      removeRoutine: actions.removeRoutine,
      openRoutine,
    }),
    [actions, openTask, openRoutine],
  )

  const { note, close: closeNote, back: leaveNote } = useOpenNote(() => {
    closeSheets()
    // En un ordenador la nota se abre al lado de su lista.
    if (desktop) go('notes')
  })

  /** Los enlaces de fuera (widget, acceso rápido, avisos) no deben caer detrás de un panel o una nota abiertos. */
  const closeSheets = useCallback(() => {
    setTaskId(null)
    setSectionId(null)
    setRoutineId(null)
    setPlaceId(null)
    setBasketOpen(false)
    closeNote()
  }, [closeNote])

  const openBasket = useCallback(() => {
    setBasketUsed(true)
    setBasketOpen(true)
  }, [])
  const closeBasket = useCallback(() => setBasketOpen(false), [])

  // Desde fuera (un aviso, el panel de un lugar): la cesta se despliega de su icono, que solo está en la
  // Bandeja y la Agenda; desde otra pestaña, a la Agenda.
  const showBasket = useCallback(() => {
    closeSheets()
    if (!WRITING.has(currentTab.current)) go('agenda')
    // En el escritorio la cesta ya está a la vista, en su columna.
    if (!desktop) openBasket()
  }, [closeSheets, go, openBasket, desktop])

  // Una invitación aceptada o una cesta nueva piden enseñar la cesta (`openBasket` de `lib/basketTab`).
  useEffect(() => {
    window.addEventListener(OPEN_BASKET_EVENT, showBasket)
    return () => window.removeEventListener(OPEN_BASKET_EVENT, showBasket)
  }, [showBasket])

  useNotificationActions({
    onOpenTask: (id) => {
      closeSheets()
      setFromNotification(true)
      setTaskId(id)
    },
    onOpenPlace: (id) => {
      closeSheets()
      setPlaceId(id)
    },
    onOpenBasket: openBasketTab,
    onOpenRoutine: () => {
      closeSheets()
      go('inbox')
    },
    onOpenToday: () => {
      closeSheets()
      setDay(today)
      go('agenda')
    },
    paused: welcome !== null,
  })

  const view = { tab, day, today, desktop }
  /** Lleva a donde está la tarea: su día (hoy, si es un plazo en marcha) o la Bandeja. */
  const see = (task: Pick<Task, 'date' | 'until'>) => {
    const target = dayToSee(task, today)
    if (target) setDay(target)
    go(target ? 'agenda' : 'inbox')
  }

  /**
   * Si la tarea cae fuera de lo que se está viendo, se dice adónde ha ido y se ofrece ir (cerrando
   * la barra y llevando la vista a la fila). Si cae en una sección plegada, se despliega. Si entra por
   * el + de una sección pero lleva hora, va al Horario: se dice.
   */
  const addTask = (draft: TaskDraft) => {
    const section = draft.sectionId ? state.sections.find((item) => item.id === draft.sectionId) : undefined
    if (section?.collapsed) dispatch({ type: 'section/toggle', id: section.id })
    const added = addTasks([draft])
    const [id] = added.tasks
    const { date } = draft
    const placed = { date, until: draft.until ?? null }
    if (isInView(placed, view)) {
      if (section && draft.time) toast({ message: `${draft.title} → ${copy.schedule} · ${shortTime(draft.time)}` })
      return
    }
    toast({
      message: `${draft.title} → ${date ? (draft.until ? periodLabel(date, draft.until, today) : capitalize(relativeLabel(date, today))) : copy.inbox}`,
      actionLabel: copy.view,
      onAction: () => {
        stopComposing()
        see(placed)
        if (id) revealRow(id)
      },
    })
  }

  /**
   * Al cerrar el panel de una tarea que cambió de día o de sección: si ya no está en lo que se ve (otro
   * día, la Bandeja), se dice adónde ha ido y se ofrece ir; si al quitarle el día perdió la sección, también.
   */
  const relocated = (task: Task, from: TaskOrigin) => {
    // Desde un lugar, una nota o los ajustes no se está mirando ninguna lista de tareas.
    const here = !WRITING.has(tab) || isInView(task, view)
    const lostSection = task.date === null && from.sectionId !== null
    if (here && !lostSection) return
    const where = task.date ? (task.until ? periodLabel(task.date, task.until, today) : capitalize(relativeLabel(task.date, today))) : copy.inbox
    const message = `${task.title} → ${where}${lostSection ? ` · ${copy.noSection}` : ''}`
    if (here) {
      toast({ message })
      return
    }
    toast({
      message,
      actionLabel: copy.view,
      onAction: () => {
        see(task)
        revealRow(task.id)
      },
    })
  }

  /**
   * Lo dictado o pedido a Siri se crea sin pasos intermedios; el toast dice qué se ha entendido y
   * adónde ha ido. Deshacer quita también los lugares que nacieron con ello, si nadie más los usa.
   */
  const addSpoken = (drafts: ParsedTask[]) => {
    if (!drafts.length) return
    track('add/voice')
    const added = addTasks(drafts)
    const [first] = drafts
    const where = first?.date ? '' : ` · ${copy.inbox}`
    toast({
      message:
        drafts.length === 1 && first
          ? `${first.title} · ${first.label || copy.noDate}${first.label ? '' : where}`
          : copy.many(drafts.length, drafts.map((draft) => draft.title).join(', ')),
      actionLabel: copy.undo,
      onAction: () => {
        added.tasks.forEach((id) => dispatch({ type: 'task/remove', id }))
        added.places.forEach((id) => dispatch({ type: 'place/remove', id }))
      },
    })
  }

  // "Todos los días…" es una rutina; si no, lo que entendió la IA del servidor manda y, si no hay
  // nada válido, el analizador local. La IA solo entiende español: en inglés, siempre el local.
  // Lo que no dice día cae donde dice la barra (`target`), igual que lo tecleado.
  const addFromVoice = (text: string, interpreted: unknown, target?: ComposeTarget) => {
    const now = Date.now()
    const routine = parseRoutine(text, now)
    // Si la rutina no cabe (ya hay 50), lo dicho no se pierde: queda como tarea.
    if (routine && addRoutine(routine)) return
    const understood = language === 'es' ? draftsFromInterpreted(interpreted, now, places, text) : null
    const drafts = understood ?? [parseSpoken(text, now, places)].filter((draft) => draft.title)
    const placed = drafts.map((draft) =>
      draft.date === null && !draft.until && target?.date
        ? { ...draft, date: target.date, ...(target.sectionId ? { sectionId: target.sectionId } : {}) }
        : draft,
    )
    addSpoken(placed)
  }

  useNativeActions({
    onAdd: (text) => addSpoken([parseSpoken(text, Date.now(), places)].filter((draft) => draft.title)),
    onCompose: (inbox) => {
      closeSheets()
      if (inbox) go('inbox')
      else if (!WRITING.has(tab)) go('agenda')
      // La barra pide el foco cuando el panel que hubiera ya no está delante.
      requestAnimationFrame(() => setFocusRequest((count) => count + 1))
    },
    onDictate: () => {
      closeSheets()
      setDay(today)
      go('agenda')
      requestAnimationFrame(() => setDictateRequest((count) => count + 1))
    },
    onWeek: () => {
      closeSheets()
      go('agenda')
    },
    onToday: () => {
      closeSheets()
      setDay(today)
      go('agenda')
    },
    onOpenTask: (id) => {
      closeSheets()
      openTask(id)
    },
    onInbox: () => window.dispatchEvent(new Event(INBOX_EVENT)),
    onRoutines: () => {
      closeSheets()
      go('inbox')
    },
    onBacklog: () => {
      closeSheets()
      go('inbox')
    },
    onNote: (id) => {
      go('notes')
      // La del widget puede haberse borrado en otro dispositivo: entonces, la lista.
      if (!id) openNote()
      else if (state.notes.some((note) => note.id === id)) openNote({ id })
      else closeSheets()
    },
    onNotes: () => {
      closeSheets()
      go('notes')
    },
  })

  const hasOverdue = useMemo(() => state.tasks.some((task) => isOverdue(task, today)), [state.tasks, today])
  const basketCount = pendingCount(state.shopping.items) + state.baskets.reduce((sum, basket) => sum + pendingCount(basket.items), 0)
  // Lo de la barra de escribir va con la pestaña que se ve, no con la que se acaba de tocar.
  const writing = WRITING.has(shownTab)
  const inAgenda = shownTab === 'agenda'
  const inNotes = shownTab === 'notes'
  const board = desktop && writing
  // Con una nota abierta encima, lo de debajo no se toca ni se lee.
  const covered = note !== null && !desktop

  // En el escritorio la Bandeja se ve junto a la Agenda desde el principio, y no es una pestaña aparte.
  useEffect(() => {
    if (!desktop) return
    setVisited((current) => (current.has('inbox') ? current : new Set([...current, 'inbox'])))
    if (currentTab.current === 'inbox') go('agenda')
  }, [desktop, go])

  useDesktopKeys(desktop, () => {
    if (currentTab.current === 'notes') return openNote({ folderId: newNoteFolder() })
    if (!WRITING.has(currentTab.current)) go('agenda')
    setFocusRequest((count) => count + 1)
  })
  // Adónde puede ir lo escrito: primero donde se está mirando, después los sitios de siempre.
  const section = inAgenda && composeSection ? state.sections.find((item) => item.id === composeSection) : undefined
  const targets = useMemo(
    () => composeTargets(inAgenda ? day : null, today, section ? { id: section.id, name: section.name } : null),
    [inAgenda, day, today, section, language],
  )

  /** El + de una sección: la barra se abre ahí mismo (en el mismo toque, para que salga el teclado). */
  const addToSection = useCallback((id: string) => {
    setComposeSection(id)
    focusComposer.current?.()
  }, [])

  const onComposing = useCallback((active: boolean) => setComposing(active), [])
  // Atendida: si la barra se vuelve a montar (otra pestaña y vuelta), no empieza a escuchar sola.
  const onDictated = useCallback(() => setDictateRequest(0), [])
  const onFocused = useCallback(() => setFocusRequest(0), [])
  // La sección deja de ser el destino cuando la barra se vacía (o se cambia de día o de pestaña), no
  // al soltar el teclado: mientras haya algo escrito, lo elegido sigue valiendo.
  const onComposerReset = useCallback(() => setComposeSection(null), [])
  useEffect(() => setComposeSection(null), [day, tab])

  const dock = useDock(writing ? 'composer' : inNotes ? 'notes' : '', typing || (writing && composing))

  const pane = (id: TabId, content: ReactNode) =>
    visited.has(id) && (
      <Activity mode={shownTab === id || (board && WRITING.has(id)) ? 'visible' : 'hidden'}>
        <div
          data-pane={id}
          className="app__scroll"
          ref={(node) => {
            scrollers.current[id] = node
          }}
        >
          <Suspense fallback={<Skeleton />}>{content}</Suspense>
        </div>
      </Activity>
    )

  return (
    <TodayContext.Provider value={today}>
    <HereLocatorProvider>
    <RowActionsContext.Provider value={rowActions}>
      <div
        inert={welcome !== null}
        data-welcome={welcome !== null ? '' : undefined}
        data-screen={writing && composing ? 'composer' : shownTab}
        className={`app ${typing ? 'is-typing' : ''} ${sizing ? 'is-sizing' : ''} ${switched ? 'has-switched' : ''} ${
          writing ? 'has-composer' : inNotes && !desktop ? 'has-fab' : ''
        } ${writing && composing ? 'is-composing' : ''} ${basketOpen ? 'has-basket' : ''} ${desktop ? 'is-desktop' : ''} ${board ? 'is-board' : ''}`}
      >
        {desktop && (
          <DesktopNav
            tab={shownTab}
            onChange={(next) => (next === currentTab.current ? reselect(next) : go(next))}
            onLink={() => {
              go('settings')
              setDevicesRequest((count) => count + 1)
            }}
          />
        )}
        {writing && (
          <HeaderButtons
            basketCount={desktop ? null : basketCount}
            basketOpen={basketOpen}
            onBasket={openBasket}
            sizing={sizing}
            onSizing={setSizing}
            covered={covered}
          />
        )}

        <main className="app__views" inert={covered}>
          <SizingContext.Provider value={sizing}>
            {pane('inbox', <InboxView today={today} routineDay={routineToday} />)}
            {pane(
              'agenda',
              <AgendaView
                day={day}
                today={today}
                routineDay={routineToday}
                resetSignal={agendaReset}
                onSelectDay={setDay}
                onOpenSection={setSectionId}
                onAddToSection={addToSection}
              />,
            )}
            {pane('notes', <NotesView today={today} openId={note?.id ?? null} desktop={desktop} />)}
            {pane('places', <PlacesView />)}
            {pane(
              'settings',
              <SettingsView
                onWelcome={() => {
                  setWelcomeQuick(true)
                  setWelcome(FULL_WELCOME)
                }}
                onSuggest={API_URL ? () => setSuggesting(true) : undefined}
                devicesRequest={devicesRequest}
              />,
            )}
          </SizingContext.Provider>
          {board && (
            <aside className="app__side" data-screen="basket">
              <div className="basket__panel is-inline">
                <Suspense fallback={null}>
                  <BasketPanel openedAt={deskOpenedAt} inline />
                </Suspense>
              </div>
            </aside>
          )}
          {/* Mientras se escribe, la lista se aparta tras un velo de papel; tocarlo suelta la barra. */}
          <button type="button" className="app__veil" tabIndex={-1} aria-label={copy.stopWriting} aria-hidden={!composing} onClick={stopComposing} />
        </main>

        <div className="app__bar" inert={covered}>
          {inNotes && !desktop && (
            <div className="app__dock is-fab" ref={dock}>
              <Suspense fallback={null}>
                <NotesDock />
              </Suspense>
            </div>
          )}
          {writing && (
            <div className="app__dock" ref={dock}>
              <Composer
                targets={targets}
                today={today}
                places={places}
                focusRequest={focusRequest}
                onFocused={onFocused}
                focusRef={focusComposer}
                // Con la bienvenida delante se espera a cerrarla, como los avisos tocados.
                dictateRequest={welcome ? 0 : dictateRequest}
                onDictated={onDictated}
                onSubmit={addTask}
                onRoutine={addRoutine}
                onVoice={addFromVoice}
                onComposing={onComposing}
                onReset={onComposerReset}
                onPlacesHint={() => go('places')}
              />
            </div>
          )}
          <TabBar tab={tab} overdue={hasOverdue} onChange={go} onReselect={reselect} />
        </div>

        {(notesReady || note !== null || visited.has('notes')) && (!desktop || inNotes) && (
          <Suspense fallback={null}>
            <NoteStage open={note} inline={desktop} fromNotes={inNotes} onClose={leaveNote} />
          </Suspense>
        )}

        <Suspense fallback={null}>
          <TaskSheet
            taskId={taskId}
            fromNotification={fromNotification}
            onClose={() => openTask(null)}
            onMakeRoutine={makeRoutine}
            onRelocated={relocated}
          />
          <SectionSheet sectionId={sectionId} onClose={() => setSectionId(null)} />
          {routineLoaded && <RoutineSheet routineId={routineId} today={routineToday} onClose={() => setRoutineId(null)} />}
          {basketUsed && <BasketPopover open={basketOpen} onClose={closeBasket} />}
        </Suspense>
        {(isNative || import.meta.env.DEV) && (
          <Suspense fallback={null}>
            <UpdatePrompt paused={welcome !== null || suggesting || composing || taskId !== null || routineId !== null || sectionId !== null || basketOpen || note !== null} />
          </Suspense>
        )}
        {API_URL && (
          <Suspense fallback={null}>
            <StatsRunner apiBase={API_URL} paused={suggesting} />
            <StatsPrompt paused={welcome !== null || suggesting || composing || taskId !== null || routineId !== null || sectionId !== null || basketOpen || note !== null} />
          </Suspense>
        )}
        {/* También con el ajuste quitado: así borra lo que había añadido. */}
        {showsCalendar && (
          <Suspense fallback={null}>
            <CalendarExportSync />
          </Suspense>
        )}
        {isNative && (
          <Suspense fallback={null}>
            <PlaceTasksSheet placeId={placeId} onOpenTask={openTask} onOpenBasket={openBasketTab} onClose={() => setPlaceId(null)} />
            <NativeWidget today={today} />
            <NativeInbox />
          </Suspense>
        )}
      </div>
      {suggesting && API_URL && (
        <Suspense fallback={null}>
          <FeedbackMode tab={tab} api={API_URL} onDone={() => setSuggesting(false)} />
        </Suspense>
      )}
      {welcome && (
        <Suspense fallback={null}>
          <Welcome
            run={welcome}
            quick={welcomeQuick}
            askStats={Boolean(API_URL) && shouldAskStats(state.settings.stats)}
            onReady={finishBoot}
            onDone={closeWelcome}
            onUnavailable={() => setWelcome(null)}
          />
        </Suspense>
      )}
    </RowActionsContext.Provider>
    </HereLocatorProvider>
    </TodayContext.Provider>
  )
}
