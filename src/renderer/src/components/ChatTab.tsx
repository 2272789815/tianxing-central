import { useState, useRef, useEffect } from 'react'
import { useModelCatalog } from '../contexts/ModelCatalogContext'
import { getModelLabel } from '../lib/models'
import { sendGatewayMessage } from '../lib/gateway'
import { listRuntimeSessions, upsertRuntimeSession } from '../lib/sessions'
import { useToast } from '../contexts/ToastContext'
import { Tab } from './TabPanel'

interface ChatTabProps {
  tab: Tab
  onModelChange: (model: string) => void
  systemNotice?: string | null
  onSystemNoticeConsumed?: () => void
}

interface Message {
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: number
}


interface GatewayChatEvent {
  event?: unknown
  runId?: unknown
  status?: unknown
  content?: unknown
  reply?: unknown
  text?: unknown
  message?: unknown
  payload?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function asSafeString(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() ? value : undefined
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return undefined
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

function readNestedString(source: unknown, path: string[]): string | undefined {
  let current: unknown = source
  for (const key of path) {
    if (!isRecord(current)) return undefined
    current = current[key]
  }
  return asSafeString(current)
}

function getEventName(event: GatewayChatEvent): string | undefined {
  return asSafeString(event.event)
}

function getEventRunId(event: GatewayChatEvent): string | undefined {
  return asSafeString(event.runId) ?? readNestedString(event.payload, ['runId'])
}

function getEventStatus(event: GatewayChatEvent): string | undefined {
  return asSafeString(event.status) ?? readNestedString(event.payload, ['status'])
}

function getEventContent(event: GatewayChatEvent): string | undefined {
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
  return status === 'completed' || status === 'complete' || status === 'done' || status === 'success' || status === 'failed' || status === 'error'
}

function mergeStreamContent(previous: string, next: string): string {
  if (!previous) return next
  if (!next) return previous
  if (previous === next) return previous
  if (next.startsWith(previous)) return next
  if (previous.endsWith(next)) return previous
  return `${previous}${next}`
}

function ChatTab({ tab, onModelChange, systemNotice, onSystemNoticeConsumed }: ChatTabProps): JSX.Element {
  const { catalog } = useModelCatalog()
  const { showToast } = useToast()
  const activeModelLabel = getModelLabel(catalog.models, tab.model)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [hasLoadedSession, setHasLoadedSession] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const pendingRunId = useRef<string | null>(null)
  const activeStreamRunId = useRef<string | null>(null)
  const directStreamActiveUntil = useRef(0)
  const isLoadingRef = useRef(false)
  const seenEventFingerprints = useRef<Map<string, number>>(new Map())

  const setLoading = (next: boolean) => {
    isLoadingRef.current = next
    setIsLoading(next)
  }

  useEffect(() => {
    let cancelled = false
    setHasLoadedSession(false)
    listRuntimeSessions().then((sessions) => {
      if (cancelled) return
      const existing = sessions.find((session) => session.id === tab.id)
      setMessages(existing?.messages ?? [])
    }).catch(() => {
      if (cancelled) return
      const key = `openclaw_sessions_${tab.agentName || tab.title}`
      const stored = localStorage.getItem(key)
      if (!stored) {
        setMessages([])
        return
      }
      try {
        const sessions = JSON.parse(stored) as Array<{ id: string; messages?: Message[] }>
        const existing = sessions.find((session) => session.id === tab.id)
        setMessages(existing?.messages ?? [])
      } catch {
        setMessages([])
      }
    }).finally(() => {
      if (!cancelled) setHasLoadedSession(true)
    })
    return () => { cancelled = true }
  }, [tab.id, tab.agentName, tab.title])

  useEffect(() => {
    if (!hasLoadedSession || messages.length === 0) return
    const session = {
      id: tab.id,
      agentName: tab.agentName || tab.title,
      agentRole: tab.agentRole || 'custom',
      title: tab.title,
      model: tab.model,
      messages,
      updatedAt: Date.now()
    }
    upsertRuntimeSession(session).catch((err) => {
      const key = `openclaw_sessions_${session.agentName}`
      const stored = localStorage.getItem(key)
      const existing = stored ? JSON.parse(stored) : []
      const next = [session, ...existing.filter((item: { id: string }) => item.id !== session.id)].slice(0, 100)
      localStorage.setItem(key, JSON.stringify(next))
      showToast({ title: '会话快照保存失败，已回退到本地缓存', detail: err instanceof Error ? err.message : String(err), tone: 'warning' })
    })
  }, [hasLoadedSession, messages, tab.id, tab.agentName, tab.agentRole, tab.title, tab.model])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    if (!window.electronAPI?.gateway?.onEvent) return
    const handleChatEvent = (data: unknown) => {
      try {
        const event = data as GatewayChatEvent
        const eventName = getEventName(event)
        if (eventName && !eventName.startsWith('chat')) return
        const runId = getEventRunId(event)
        const status = getEventStatus(event)
        const content = getEventContent(event)

        if (!content) {
          if (isFinalStatus(status) && (!runId || runId === pendingRunId.current || runId === activeStreamRunId.current)) {
            pendingRunId.current = null
            activeStreamRunId.current = null
            directStreamActiveUntil.current = 0
            setLoading(false)
          }
          return
        }

        const now = Date.now()
        const fingerprint = `${runId || 'no-run'}:${status || 'no-status'}:${content}`
        const previousSeenAt = seenEventFingerprints.current.get(fingerprint)
        if (previousSeenAt && now - previousSeenAt < 10_000) return

        const matchesPendingRun = Boolean(runId && pendingRunId.current === runId)
        const matchesActiveStream = Boolean(runId && activeStreamRunId.current === runId)
        const acceptableEarlyRunReply = Boolean(runId && !pendingRunId.current && isLoadingRef.current)
        const acceptableDirectReply = !runId && (isLoadingRef.current || now < directStreamActiveUntil.current)
        if (!matchesPendingRun && !matchesActiveStream && !acceptableEarlyRunReply && !acceptableDirectReply) return

        seenEventFingerprints.current.set(fingerprint, now)
        for (const [key, seenAt] of seenEventFingerprints.current) {
          if (now - seenAt > 30_000) seenEventFingerprints.current.delete(key)
        }

        if (runId) activeStreamRunId.current = runId
        else directStreamActiveUntil.current = now + 30_000
        pendingRunId.current = null

        setMessages((prev) => {
          const last = prev[prev.length - 1]
          if (last?.role === 'assistant' && last.content === '处理中...') {
            return [...prev.slice(0, -1), { role: 'assistant', content, timestamp: now }]
          }
          if (last?.role === 'assistant') {
            const merged = mergeStreamContent(last.content, content)
            if (merged === last.content) return prev
            return [...prev.slice(0, -1), { ...last, content: merged, timestamp: now }]
          }
          return [...prev, { role: 'assistant', content, timestamp: now }]
        })

        if (isFinalStatus(status)) {
          activeStreamRunId.current = null
          directStreamActiveUntil.current = 0
        }
        setLoading(false)
      } catch (err) {
        console.error('[ChatTab] failed to handle gateway event', err, data)
      }
    }
    window.electronAPI.gateway.onEvent('*', handleChatEvent)
    return () => { window.electronAPI?.gateway?.offEvent?.('*', handleChatEvent) }
  }, [])

  const sendMessage = async () => {
    if (!input.trim() || isLoading) return
    const userMessage: Message = { role: 'user', content: input.trim(), timestamp: Date.now() }
    setMessages((prev) => [...prev, userMessage])
    setInput('')
    setLoading(true)
    pendingRunId.current = null // reset before sending to avoid stale value
    activeStreamRunId.current = null
    directStreamActiveUntil.current = Date.now() + 30_000

    try {
      const data = await sendGatewayMessage({
        text: userMessage.content,
        model: tab.model,
        sessionId: tab.id
      })

      if (data.runId && !data.reply) {
        pendingRunId.current = data.runId
        return
      }

      const assistantMessage: Message = {
        role: 'assistant',
        content: data.reply || (data.runId ? '任务已启动，等待最终回复...' : '无响应'),
        timestamp: Date.now()
      }
      setMessages((prev) => [...prev, assistantMessage])
      activeStreamRunId.current = null
      directStreamActiveUntil.current = 0
      setLoading(false)
      if (!data.ok) showToast({ title: 'Gateway 回复失败', detail: data.reply || '未知错误', tone: 'error' })
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'assistant', content: `错误: ${String(err)}`, timestamp: Date.now() }])
      showToast({ title: '消息发送失败', detail: err instanceof Error ? err.message : String(err), tone: 'error' })
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!tab.sourceTaskTitle) return
    setMessages((prev) => {
      const exists = prev.some((msg) => msg.role === 'system' && msg.content.includes(tab.sourceTaskTitle ?? ''))
      if (exists) return prev
      return [
        {
          role: 'system',
          content: `系统提示：当前会话由任务「${tab.sourceTaskTitle}」触发进入，可在此继续处理该任务。`,
          timestamp: Date.now()
        },
        ...prev
      ]
    })
  }, [tab.sourceTaskTitle])

  useEffect(() => {
    if (!systemNotice || !hasLoadedSession) return
    setMessages((prev) => {
      const exists = prev.some((msg) => msg.role === 'system' && msg.content === systemNotice)
      if (exists) return prev
      return [{ role: 'system', content: systemNotice, timestamp: Date.now() }, ...prev]
    })
    onSystemNoticeConsumed?.()
  }, [systemNotice, hasLoadedSession, onSystemNoticeConsumed])

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-4 border-b border-white/10 bg-slate-950/35 px-5 py-4 backdrop-blur">
        <div>
          <div className="text-sm font-semibold text-slate-100">{tab.agentName ? `${tab.agentName} 会话` : tab.title}</div>
          <div className="mt-1 text-xs text-slate-500">{tab.agentRole ? `角色：${tab.agentRole}` : '通用会话'} · 实际请求模型：{activeModelLabel}</div>
          {tab.sourceTaskTitle && (
            <div className="mt-1 text-xs text-sky-300">来源任务：{tab.sourceTaskTitle}</div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">实际模型:</span>
          <select
            value={tab.model}
            onChange={(e) => onModelChange(e.target.value)}
            className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-slate-200 outline-none transition focus:border-cyan-400/60"
          >
            {catalog.models.map((m) => (
              <option key={m.fullId} value={m.fullId}>{m.fullId}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {messages.length === 0 && (
          <div className="text-center text-slate-500 mt-20">
            <p className="text-lg mb-2">
              👋 开始和 {tab.agentName ?? activeModelLabel} 对话吧
            </p>
            <p className="text-sm">
              当前显示模型：{activeModelLabel} · 会话ID：{tab.id}
            </p>
            {tab.sourceTaskTitle && (
              <p className="text-xs text-sky-300 mt-2">该会话由任务「{tab.sourceTaskTitle}」触发进入</p>
            )}
          </div>
        )}
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[70%] rounded-3xl px-4 py-3 text-sm leading-6 shadow-lg shadow-black/20 ${
                msg.role === 'user'
                  ? 'bg-cyan-400 text-slate-950'
                  : msg.role === 'system'
                    ? 'border border-amber-300/20 bg-amber-400/10 text-amber-100'
                    : 'border border-white/10 bg-white/[0.06] text-slate-100'
              }`}
            >
              <p className="whitespace-pre-wrap">{msg.content}</p>
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-white/10 bg-white/8 px-4 py-2 text-slate-400 shadow-lg shadow-black/20">
              <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-cyan-300" />处理中...
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-white/10 bg-slate-950/35 p-4 backdrop-blur">
        <div className="flex gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void sendMessage()
              }
            }}
            placeholder={`给 ${tab.agentName ?? '当前会话'} 发送消息...`}
            rows={2}
            className="flex-1 resize-none rounded-2xl border border-white/10 bg-slate-950/55 px-4 py-3 text-white placeholder-slate-500 outline-none transition focus:border-cyan-400/60 focus:ring-2 focus:ring-cyan-400/10"
          />
          <button
            onClick={() => void sendMessage()}
            disabled={!input.trim() || isLoading}
            className="rounded-2xl bg-cyan-500 px-6 py-2 font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            发送
          </button>
        </div>
      </div>
    </div>
  )
}

export default ChatTab
