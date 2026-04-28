import type { CollaborationEvent } from '../lib/collaboration'

interface CollaborationPanelProps {
  events: CollaborationEvent[]
  onRefresh?: () => void
  onClear?: () => void
}

function CollaborationPanel({ events, onRefresh, onClear }: CollaborationPanelProps): JSX.Element {
  const eventTypeLabel = (type: CollaborationEvent['type']) => {
    if (type === 'delegation') return '委派'
    if (type === 'consultation') return '会诊'
    if (type === 'task-push') return '任务推送'
    return '会话跳转'
  }

  const eventTypeClass = (type: CollaborationEvent['type']) => {
    if (type === 'delegation') return 'bg-emerald-400/10 text-emerald-200 ring-1 ring-emerald-300/20'
    if (type === 'consultation') return 'bg-violet-400/10 text-violet-200 ring-1 ring-violet-300/20'
    if (type === 'task-push') return 'bg-cyan-400/10 text-cyan-200 ring-1 ring-cyan-300/20'
    return 'bg-amber-400/10 text-amber-200 ring-1 ring-amber-300/20'
  }

  return (
    <section className="rounded-3xl border border-white/10 bg-slate-950/45 p-5 shadow-xl shadow-black/20">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-white">协作事件流</h3>
          <span className="text-xs text-slate-500">最近 {events.length} 条中枢调度记录</span>
        </div>
        <div className="flex gap-2">
          <button onClick={onRefresh} className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-300 transition hover:bg-white/10">刷新</button>
          <button onClick={onClear} className="rounded-2xl bg-rose-400/15 px-3 py-2 text-xs text-rose-100 ring-1 ring-rose-300/20 transition hover:bg-rose-400/25">清空</button>
        </div>
      </div>

      {events.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/10 py-10 text-center text-sm text-slate-600">暂无协作事件</div>
      ) : (
        <div className="max-h-80 space-y-3 overflow-auto pr-1">
          {events.map((event) => (
            <article key={event.id} className="rounded-3xl border border-white/10 bg-white/[0.035] p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className={`rounded-full px-2.5 py-1 text-xs ${eventTypeClass(event.type)}`}>{eventTypeLabel(event.type)}</span>
                <span className="text-xs text-slate-600">{new Date(event.createdAt).toLocaleTimeString('zh-CN')}</span>
              </div>
              <div className="mb-1 text-sm font-medium text-slate-100">{event.title}</div>
              <div className="text-xs leading-5 text-slate-500">{event.detail}</div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

export default CollaborationPanel
