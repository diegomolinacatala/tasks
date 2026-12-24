import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { Dispatch, ReactNode } from 'react'
import { captureLayout, changesLayout, playLayout } from '../lib/flip'
import { createPersister } from '../lib/persistence'
import type { Persister } from '../lib/persistence'
import { setCollecting, trackAction } from '../lib/stats/bus'
import { isCounting } from '../lib/stats/settings'
import type { AppState } from '../types'
import type { Action } from './actions'
import { emptyState, reducer } from './reducer'

const StateContext = createContext<AppState | null>(null)
const DispatchContext = createContext<Dispatch<Action> | null>(null)
const FirstRunContext = createContext(false)
const PersisterContext = createContext<Persister | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, rawDispatch] = useReducer(reducer, null, emptyState)
  const [hydrated, setHydrated] = useState(false)
  const [firstRun, setFirstRun] = useState(false)
  const persister = useRef(createPersister()).current

  // Lo que mueve filas se anota antes y se anima después de pintar (lib/flip.ts): así completar,
  // borrar o pasar a hoy desliza la lista desde cualquier sitio que despache la acción.
  const dispatch = useCallback<Dispatch<Action>>((action) => {
    if (changesLayout(action.type)) captureLayout()
    // Las estadísticas cuentan el tipo de cada acción (y la forma de lo que crea), nunca su contenido.
    trackAction(action)
    rawDispatch(action)
  }, [])

  useLayoutEffect(() => {
    playLayout()
  }, [state])

  useEffect(() => {
    let cancelled = false
    void persister.load().then((loaded) => {
      if (cancelled) return
      // Las estadísticas se deciden aquí, sin esperar a su trozo: si este dispositivo no eligió contar, lo que
      // esperaba en la cola se tira ya (y no llegaría al recolector si se aceptan más tarde en esta sesión).
      setCollecting(isCounting(loaded.state.settings.stats.level))
      dispatch({ type: 'state/replace', state: loaded.state })
      setFirstRun(loaded.fresh)
      setHydrated(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (hydrated) persister.save(state)
  }, [state, hydrated, persister])

  useEffect(() => {
    const flush = () => persister.flush()
    // El sistema puede matar la pestaña sin previo aviso al pasar a segundo plano.
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flush)
      flush()
    }
  }, [persister])

  const value = useMemo(() => state, [state])

  if (!hydrated) return null

  return (
    <StateContext.Provider value={value}>
      <DispatchContext.Provider value={dispatch}>
        <PersisterContext.Provider value={persister}>
          <FirstRunContext.Provider value={firstRun}>{children}</FirstRunContext.Provider>
        </PersisterContext.Provider>
      </DispatchContext.Provider>
    </StateContext.Provider>
  )
}

/** No había nada guardado al arrancar: instalación nueva, toca la bienvenida. */
export const useFirstRun = (): boolean => useContext(FirstRunContext)

/** El guardado, para lo que se escribe con el estado o no puede esperar a la siguiente escritura. */
export function usePersister(): Persister {
  const persister = useContext(PersisterContext)
  if (!persister) throw new Error('usePersister debe usarse dentro de <StoreProvider>')
  return persister
}

export function useAppState(): AppState {
  const state = useContext(StateContext)
  if (!state) throw new Error('useAppState debe usarse dentro de <StoreProvider>')
  return state
}

export function useDispatch(): Dispatch<Action> {
  const dispatch = useContext(DispatchContext)
  if (!dispatch) throw new Error('useDispatch debe usarse dentro de <StoreProvider>')
  return dispatch
}
