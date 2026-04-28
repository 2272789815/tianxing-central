import { useModelCatalog } from '../contexts/ModelCatalogContext'
import { getModelLabel } from '../lib/models'

function ModelSwitcher(): JSX.Element {
  const { catalog, isLoading, error, refresh } = useModelCatalog()
  const primaryLabel = getModelLabel(catalog.models, catalog.primary)

  return (
    <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-2 py-1 shadow-inner shadow-black/20 backdrop-blur">
      <div className="flex items-center gap-2 px-2">
        <span className="h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.8)]" />
        <div className="leading-tight">
          <div className="text-[11px] uppercase tracking-[0.18em] text-slate-500">Gateway Model</div>
          <div className="max-w-[220px] truncate text-xs font-medium text-slate-100">
            {isLoading ? '读取模型配置...' : primaryLabel}
          </div>
        </div>
      </div>
      <button
        onClick={() => void refresh()}
        className="rounded-full px-2 py-1 text-xs text-slate-400 transition hover:bg-white/10 hover:text-white"
        title={error ? `读取失败：${error}` : `来源：${catalog.source}`}
      >
        ↻
      </button>
    </div>
  )
}

export default ModelSwitcher
