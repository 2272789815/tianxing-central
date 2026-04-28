import { useState, useCallback } from 'react'
import type { AgentProfile } from '../lib/agents'
import { getModelLabel } from '../lib/models'
import { useModelCatalog } from '../contexts/ModelCatalogContext'

interface CompareResult {
  agentName: string
  model: string
  response: string
  status: 'pending' | 'loading' | 'done' | 'error'
  timestamp: number
}

interface GatewaySendResult {
  ok: boolean
  reply: string
  runId?: string
  status?: string
}

interface GatewayCompareEvent {
  event?: unknown
  runId?: unknown
  status?: unknown
  content?: unknown
  reply?: unknown
  text?: unknown
  message?: unknown
  payload?: unknown
}

interface MultiModelCompareProps {
  onClose: () => void
  agents: AgentProfile[]
  onGatewaySend: (message: { text: string; model?: string; sessionId?: string }) => Promise<GatewaySendResult>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function asSafeString(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() ? value : undefined
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return undefined
}

function readNestedString(source: unknown, path: string[]): string | undefined {
  let current: unknown = source
  for (const key of path) {
    if (!isRecord(current)) return undefined
    current = current[key]
  }
  return asSafeString(current)
}

function contentPartsToText(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined
  const text = value
    .map((part) => {
      if (typeof part === 'string') return part
      if (!isRecord(part)) return ''
      return asSafeString(part.text) ?? asSafeString(part.content) ?? ''
    })
    .filter(Boolean)
    .join('\n')
    .trim()
  return text || undefined
}

function messageLikeToText(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined
  return (
    asSafeString(value.content) ??
    asSafeString(value.text) ??
    contentPartsToText(value.content) ??
    contentPartsToText(value.parts)
  )
}

function getEventName(event: GatewayCompareEvent): string | undefined {
  return asSafeString(event.event)
}

function getEventRunId(event: GatewayCompareEvent): string | undefined {
  return asSafeString(event.runId) ?? readNestedString(event.payload, ['runId'])
}

function getEventStatus(event: GatewayCompareEvent): string | undefined {
  return asSafeString(event.status) ?? readNestedString(event.payload, ['status'])
}

function getEventContent(event: GatewayCompareEvent): string | undefined {
  return (
    asSafeString(event.content) ??
    asSafeString(event.reply) ??
    asSafeString(event.text) ??
    messageLikeToText(event.message) ??
    readNestedString(event.payload, ['content']) ??
    readNestedString(event.payload, ['reply']) ??
    readNestedString(event.payload, ['text']) ??
    readNestedString(event.payload, ['errorMessage']) ??
    (isRecord(event.payload) ? messageLikeToText(event.payload.message) : undefined)
  )
}

function isFinalStatus(status?: string): boolean {
  const normalized = status?.toLowerCase()
  return normalized === 'completed' || normalized === 'complete' || normalized === 'done' || normalized === 'success' || normalized === 'succeeded' || normalized === 'finished' || normalized === 'finish' || normalized === 'stopped' || normalized === 'idle' || normalized === 'failed' || normalized === 'error' || normalized === 'cancelled' || normalized === 'canceled'
}

function mergeStreamContent(previous: string, next: string): string {
  if (!previous) return next
  if (!next) return previous
  if (previous === next) return previous
  if (next.startsWith(previous)) return next
  if (previous.endsWith(next)) return previous
  return `${previous}${next}`
}

function waitForRunReply(runId: string, onPartial?: (text: string) => void, timeoutMs = 240_000, idleMs = 5_000): Promise<string> {
  if (!window.electronAPI?.gateway?.onEvent) return Promise.resolve('')
  return new Promise((resolve, reject) => {
    let response = ''
    let settled = false
    let idleTimer: ReturnType<typeof setTimeout> | null = null
    const clearIdleTimer = () => {
      if (!idleTimer) return
      clearTimeout(idleTimer)
      idleTimer = null
    }
    const armIdleFinish = () => {
      clearIdleTimer()
      idleTimer = setTimeout(() => {
        if (response.trim()) finish(response)
      }, idleMs)
    }
    const cleanup = () => {
      window.electronAPI?.gateway?.offEvent?.('*', handleEvent)
      clearTimeout(timer)
      clearIdleTimer()
    }
    const finish = (value: string) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(value.trim())
    }
    const fail = (err: Error) => {
      if (settled) return
      settled = true
      cleanup()
      reject(err)
    }
    const timer = setTimeout(() => {
      if (response.trim()) finish(response)
      else fail(new Error(`等待模型回复超时（runId=${runId}）`))
    }, timeoutMs)
    const handleEvent = (data: unknown) => {
      try {
        const event = data as GatewayCompareEvent
        const eventName = getEventName(event)
        if (eventName && !eventName.startsWith('chat')) return
        if (getEventRunId(event) !== runId) return
        const status = getEventStatus(event)
        const content = getEventContent(event)
        if (content) {
          response = mergeStreamContent(response, content)
          onPartial?.(response)
          armIdleFinish()
        }
        if (isFinalStatus(status)) finish(response)
      } catch (err) {
        fail(err instanceof Error ? err : new Error(String(err)))
      }
    }
    window.electronAPI.gateway.onEvent('*', handleEvent)
  })
}

function MultiModelCompare({ onClose, agents, onGatewaySend }: MultiModelCompareProps): JSX.Element {
  const { catalog } = useModelCatalog()
  const [question, setQuestion] = useState('')
  const [selectedAgents, setSelectedAgents] = useState<AgentProfile[]>(agents.slice(0, 2))
  const [results, setResults] = useState<CompareResult[]>([])
  const [isRunning, setIsRunning] = useState(false)

  const toggleAgent = useCallback((agent: AgentProfile) => {
    setSelectedAgents((prev) => {
      const isSelected = prev.some((a) => a.name === agent.name)
      if (isSelected) return prev.length <= 2 ? prev : prev.filter((a) => a.name !== agent.name)
      return [...prev, agent]
    })
  }, [])

  const updateResult = useCallback((agentName: string, patch: Partial<CompareResult>) => {
    setResults((prev) => prev.map((result) => (result.agentName === agentName ? { ...result, ...patch, timestamp: Date.now() } : result)))
  }, [])

  const runCompare = useCallback(async () => {
    if (!question.trim() || selectedAgents.length < 2) return
    setIsRunning(true)
    setResults(selectedAgents.map((agent) => ({ agentName: agent.name, model: agent.model, response: '', status: 'pending', timestamp: Date.now() })))

    await Promise.all(selectedAgents.map(async (agent) => {
      try {
        updateResult(agent.name, { status: 'loading', response: '' })
        const result = await onGatewaySend({ text: question, model: agent.model, sessionId: agent.sessionId })
        if (!result.ok) {
          updateResult(agent.name, { response: `错误：${result.reply || 'Gateway 返回失败'}`, status: 'error' })
          return
        }
        if (result.reply?.trim()) {
          updateResult(agent.name, { response: result.reply.trim(), status: 'done' })
          return
        }
        if (result.runId) {
          updateResult(agent.name, { response: `任务已启动，等待最终回复...\nrunId=${result.runId}`, status: 'loading' })
          const finalReply = await waitForRunReply(result.runId, (partial) => updateResult(agent.name, { response: partial, status: 'loading' }))
          updateResult(agent.name, {
            response: finalReply || `任务已完成，但没有收到可显示的回复内容。\nrunId=${result.runId}`,
            status: finalReply ? 'done' : 'error'
          })
          return
        }
        updateResult(agent.name, { response: 'Gateway 返回成功，但没有 reply 或 runId。', status: 'error' })
      } catch (err) {
        updateResult(agent.name, { response: `请求失败：${err instanceof Error ? err.message : String(err)}`, status: 'error' })
      }
    }))
    setIsRunning(false)
  }, [question, selectedAgents, onGatewaySend, updateResult])

  const availableAgents = agents.length > 0 ? agents : selectedAgents

  const statusLabel: Record<CompareResult['status'], string> = { pending: '等待', loading: '生成中', done: '完成', error: '错误' }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-6 backdrop-blur-xl">
      <div className="flex h-[90vh] w-[95vw] max-w-7xl flex-col overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950/90 shadow-2xl shadow-black/60">
        <header className="flex items-center justify-between border-b border-white/10 px-6 py-5">
          <div>
            <div className="text-xs uppercase tracking-[0.24em] text-cyan-300/70">Model Arena</div>
            <h2 className="mt-1 text-xl font-bold text-white">多模型会诊竞技场</h2>
            <p className="mt-1 text-sm text-slate-500">选择多个 Agent，以同一问题并行拉起对比视角。</p>
          </div>
          <button onClick={onClose} className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-slate-300 transition hover:bg-white/10 hover:text-white">✕</button>
        </header>

        <section className="border-b border-white/10 p-5">
          <textarea className="w-full resize-none rounded-3xl border border-white/10 bg-slate-900/70 px-4 py-3 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-300/60" placeholder="输入你的问题，多个 Agent 将同时回答..." rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} disabled={isRunning} />
          <div className="mt-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap gap-2">
              {availableAgents.map((agent) => {
                const isSelected = selectedAgents.some((a) => a.name === agent.name)
                return (
                  <button key={agent.name} onClick={() => toggleAgent(agent)} disabled={isRunning} className={`rounded-full px-3 py-2 text-xs font-medium transition ${isSelected ? 'bg-cyan-400 text-slate-950' : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'}`}>
                    {isSelected ? '✓ ' : ''}{agent.name} · {getModelLabel(catalog.models, agent.model)}
                  </button>
                )
              })}
            </div>
            <button onClick={runCompare} disabled={!question.trim() || selectedAgents.length < 2 || isRunning} className="rounded-2xl bg-cyan-400 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50">
              {isRunning ? '对比中...' : '开始会诊'}
            </button>
          </div>
        </section>

        <main className="min-h-0 flex-1 overflow-hidden">
          {results.length === 0 ? (
            <div className="flex h-full items-center justify-center text-center text-slate-500">
              <div>
                <div className="mb-4 text-5xl">⚖️</div>
                <div className="text-sm">输入问题并选择 Agent 后开始会诊</div>
              </div>
            </div>
          ) : (
            <div className="h-full overflow-x-auto p-4">
              <div className="flex h-full min-w-max gap-4" style={{ minWidth: `${results.length * 390}px` }}>
                {results.map((result) => (
                  <article key={result.agentName} className="flex w-[380px] flex-shrink-0 flex-col overflow-hidden rounded-3xl border border-white/10 bg-slate-900/60">
                    <div className="border-b border-white/10 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-white">{result.agentName}</div>
                          <div className="mt-1 text-xs text-slate-500">{getModelLabel(catalog.models, result.model)}</div>
                        </div>
                        <span className={`rounded-full px-2.5 py-1 text-xs ${result.status === 'done' ? 'bg-emerald-400/10 text-emerald-200' : result.status === 'error' ? 'bg-rose-400/10 text-rose-200' : 'bg-cyan-400/10 text-cyan-200'}`}>{statusLabel[result.status]}</span>
                      </div>
                    </div>
                    <div className="min-h-0 flex-1 overflow-y-auto p-4 text-sm leading-6 text-slate-300">
                      {result.status === 'pending' && <p className="italic text-slate-600">等待发送...</p>}
                      {result.status === 'loading' && <p className="whitespace-pre-wrap text-cyan-200">{result.response || '生成回答中...'}</p>}
                      {result.status === 'done' && <p className="whitespace-pre-wrap">{result.response}</p>}
                      {result.status === 'error' && <p className="whitespace-pre-wrap text-rose-300">{result.response}</p>}
                    </div>
                    {result.status === 'done' && <button onClick={() => navigator.clipboard.writeText(result.response)} className="border-t border-white/10 px-4 py-3 text-xs text-slate-400 transition hover:bg-white/[0.04] hover:text-white">复制结果</button>}
                  </article>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

export default MultiModelCompare
