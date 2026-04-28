import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { FALLBACK_MODEL_CATALOG, type ModelCatalog } from '../lib/models'

interface ModelCatalogContextValue {
  catalog: ModelCatalog
  isLoading: boolean
  error: string | null
  refresh: () => Promise<void>
}

const ModelCatalogContext = createContext<ModelCatalogContextValue | null>(null)

export function ModelCatalogProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const [catalog, setCatalog] = useState<ModelCatalog>(FALLBACK_MODEL_CATALOG)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setIsLoading(true)
    try {
      const next = await window.electronAPI.models.list()
      setCatalog(next)
      setError(null)
    } catch (err) {
      setCatalog(FALLBACK_MODEL_CATALOG)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const value = useMemo(() => ({ catalog, isLoading, error, refresh }), [catalog, isLoading, error, refresh])

  return <ModelCatalogContext.Provider value={value}>{children}</ModelCatalogContext.Provider>
}

export function useModelCatalog(): ModelCatalogContextValue {
  const value = useContext(ModelCatalogContext)
  if (!value) {
    throw new Error('useModelCatalog must be used inside ModelCatalogProvider')
  }
  return value
}
