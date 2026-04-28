import type { CollaborationEvent } from '../lib/collaboration'

interface CollaborationResultsPanelProps {
  events: CollaborationEvent[]
  onMarkResolved?: (eventId: string) => void
  onSummarizeToSession?: (eventId: string) => void
}

const statusLabel: Record<string, string> = {
  pending: '待处理',
  running: '会诊中',
  done: '已完成',
  error: '有错误',
  resolved: '已回填'
}

const turnStatusLabel: Record<string, string> = {
  pending: '等待发言',
  speaking: '发言中',
  done: '已发言',
  error: '错误'
}

function CollaborationResultsPanel({ events, onMarkResolved, onSummarizeToSession }: CollaborationResultsPanelProps): JSX.Element {
  const resultCandidates = events.filter((event) => event.type === 'delegation' || event.type === 'consultation')

  return (
    <section className="rounded-3xl border border-white/10 bg-slate-950/45 p-5 shadow-xl shadow-black/20">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-white">结果回流中心</h3>
          <span className="text-xs text-slate-500">待处理 {resultCandidates.filter((event) => event.status !== 'resolved').length} 项</span>
        </div>
        <span className="rounded-full bg-amber-400/10 px-2.5 py-1 text-xs text-amber-200 ring-1 ring-amber-300/20">Review</span>
      </div>

      {resultCandidates.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/10 py-10 text-center text-sm text-slate-600">暂无待回流结果</div>
      ) : (
        <div className="max-h-[520px] space-y-3 overflow-y-auto pr-1">
          {resultCandidates.slice(0, 5).map((event) => (
            <article key={event.id} className="rounded-3xl border border-white/10 bg-white/[0.035] p-4">
              <div className="mb-1 flex items-start justify-between gap-3">
                <div className="text-sm font-medium text-white">{event.title}</div>
                <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] ${event.status === 'done' || event.status === 'resolved' ? 'bg-emerald-400/10 text-emerald-200' : event.status === 'running' ? 'bg-cyan-400/10 text-cyan-200' : event.status === 'error' ? 'bg-rose-400/10 text-rose-200' : 'bg-amber-400/10 text-amber-100'}`}>{statusLabel[event.status || 'pending']}</span>
              </div>
              <div className="mb-3 text-xs leading-5 text-slate-500">{event.detail}</div>

              {event.transcript && event.transcript.length > 0 ? (
                <div className="mb-3 space-y-2">
                  {event.transcript.map((turn) => (
                    <div key={turn.agentId} className="rounded-2xl border border-white/10 bg-slate-950/45 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-slate-100">{turn.agentName} · {turn.role}</div>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] ${turn.status === 'done' ? 'bg-emerald-400/10 text-emerald-200' : turn.status === 'speaking' ? 'bg-cyan-400/10 text-cyan-200' : turn.status === 'error' ? 'bg-rose-400/10 text-rose-200' : 'bg-white/[0.06] text-slate-400'}`}>{turnStatusLabel[turn.status]}</span>
                      </div>
                      <div className="max-h-36 overflow-y-auto whitespace-pre-wrap text-xs leading-5 text-slate-300">
                        {turn.response || '等待本轮发言...'}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mb-3 rounded-2xl bg-amber-400/10 px-3 py-2 text-xs text-amber-100">状态：待回填 / 待汇总</div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => onMarkResolved?.(event.id)} disabled={event.status === 'running'} className="rounded-2xl bg-emerald-400 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50">回填主控台</button>
                <button onClick={() => onSummarizeToSession?.(event.id)} disabled={event.status === 'running'} className="rounded-2xl bg-violet-400 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-violet-300 disabled:cursor-not-allowed disabled:opacity-50">汇总到会话</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

export default CollaborationResultsPanel
