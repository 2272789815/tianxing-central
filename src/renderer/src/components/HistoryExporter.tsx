import { useState, useEffect } from 'react'
import type { AgentProfile } from '../lib/agents'
import { listRuntimeSessions } from '../lib/sessions'

interface ChatMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
  timestamp: number
}

interface ChatSession {
  id: string
  agentName: string
  agentRole: string
  messages: ChatMessage[]
  updatedAt: number
}

interface HistoryExporterProps {
  agents?: AgentProfile[]
}

function HistoryExporter({ agents = [] }: HistoryExporterProps): JSX.Element {
  const [allSessions, setAllSessions] = useState<ChatSession[]>([])
  const [sessionsList, setSessionsList] = useState<ChatSession[]>([])
  const [selectedSession, setSelectedSession] = useState<ChatSession | null>(null)
  const [selectedAgent, setSelectedAgent] = useState<string>('all')
  const [timeRange, setTimeRange] = useState<'all' | 'today' | 'week' | 'month'>('all')
  const [exportFormat, setExportFormat] = useState<'md' | 'txt'>('md')
  const [preview, setPreview] = useState<string>('')

  useEffect(() => {
    listRuntimeSessions().then((sessions) => {
      const normalized = sessions.map((session) => ({
        id: session.id,
        agentName: session.agentName,
        agentRole: session.agentRole,
        messages: session.messages,
        updatedAt: session.updatedAt
      }))
      setAllSessions(normalized)
    }).catch(() => {
      setAllSessions([])
    })
  }, [])

  useEffect(() => {
    const filtered = selectedAgent === 'all' ? allSessions : allSessions.filter((session) => session.agentName === selectedAgent || session.id === selectedAgent)
    setSessionsList(filtered)
    setSelectedSession((current) => current && filtered.some((session) => session.id === current.id) ? current : filtered[0] ?? null)
  }, [allSessions, selectedAgent])

  useEffect(() => {
    if (!selectedSession) { setPreview(''); return }
    const filtered = filterMessagesByTime(selectedSession.messages)
    setPreview(formatAsMarkdown(selectedSession, filtered))
  }, [selectedSession, timeRange])

  const filterMessagesByTime = (messages: ChatMessage[]): ChatMessage[] => {
    const now = Date.now()
    const cutoffs: Record<string, number> = { today: now - 86400000, week: now - 7 * 86400000, month: now - 30 * 86400000, all: 0 }
    return messages.filter((m) => m.timestamp >= (cutoffs[timeRange] || 0))
  }

  const formatAsMarkdown = (session: ChatSession, messages: ChatMessage[]): string => `# 对话历史导出\n\n- **Agent**: ${session.agentName} (${session.agentRole})\n- **时间范围**: ${timeRange === 'all' ? '全部' : timeRange === 'today' ? '今天' : timeRange === 'week' ? '最近一周' : '最近一月'}\n- **导出时间**: ${new Date().toLocaleString('zh-CN')}\n- **消息数**: ${messages.length}\n\n---\n\n${messages.map((m) => { const time = new Date(m.timestamp).toLocaleString('zh-CN'); const role = m.role === 'user' ? '👤 用户' : m.role === 'assistant' ? '🤖 Agent' : '⚙️ 系统'; return `## ${role} · ${time}\n\n${m.content}\n` }).join('\n---\n\n')}`

  const handleExport = () => {
    if (!preview) return
    const blob = new Blob([preview], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `chat-history-${selectedSession?.agentName || 'export'}-${new Date().toISOString().slice(0, 10)}.${exportFormat}`
    a.click()
    URL.revokeObjectURL(url)
  }

  const totalMessages = sessionsList.reduce((sum, s) => sum + s.messages.length, 0)

  return (
    <div className="flex h-full flex-col p-6 text-slate-100">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-[0.22em] text-cyan-300/70">Archive Export</div>
          <h2 className="mt-1 text-xl font-bold text-white">对话历史导出</h2>
          <p className="mt-1 text-sm text-slate-500">集中查看、筛选并导出所有 Agent 会话记录</p>
        </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-500">
              查看对象
              <select
                value={selectedAgent}
                onChange={(e) => setSelectedAgent(e.target.value)}
                className="rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-sm text-slate-200 outline-none focus:border-cyan-300/50"
              >
                <option value="all">全部 Agent</option>
                {agents.map((agent) => (
                  <option key={agent.sessionId} value={agent.name}>{agent.name}</option>
                ))}
              </select>
            </label>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-400">{sessionsList.length} / {allSessions.length} 会话 · {totalMessages} 消息</div>
          </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-5 overflow-hidden">
        <aside className="flex w-80 flex-col overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950/45 shadow-xl shadow-black/20">
          <div className="border-b border-white/10 p-4">
            <h3 className="text-sm font-semibold text-slate-200">会话列表</h3>
            <p className="mt-1 text-xs text-slate-600">选择一个会话生成预览</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {sessionsList.length === 0 && <div className="rounded-3xl border border-dashed border-white/10 p-8 text-center text-xs text-slate-600">暂无会话记录</div>}
            {sessionsList.map((session) => (
              <button key={session.id} onClick={() => setSelectedSession(session)} className={`mb-2 w-full rounded-2xl p-3 text-left transition ${selectedSession?.id === session.id ? 'bg-cyan-400/10 text-cyan-100 ring-1 ring-cyan-300/25' : 'bg-white/[0.035] text-slate-300 hover:bg-white/[0.07]'}`}>
                <div className="truncate text-sm font-medium">{session.agentName}</div>
                <div className="mt-1 text-xs text-slate-600">{session.messages.length} 条 · {new Date(session.updatedAt).toLocaleDateString('zh-CN')}</div>
              </button>
            ))}
          </div>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950/45 shadow-xl shadow-black/20">
          {!selectedSession ? (
            <div className="flex flex-1 items-center justify-center text-center text-slate-600"><div><div className="mb-3 text-4xl">📤</div><p>选择左侧会话预览导出内容</p></div></div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-4 border-b border-white/10 bg-white/[0.03] px-4 py-3">
                <label className="flex items-center gap-2 text-xs text-slate-500">时间范围<select value={timeRange} onChange={(e) => setTimeRange(e.target.value as typeof timeRange)} className="rounded-xl border border-white/10 bg-slate-900 px-2 py-1 text-sm text-slate-200 outline-none focus:border-cyan-300/50"><option value="all">全部</option><option value="today">今天</option><option value="week">最近一周</option><option value="month">最近一月</option></select></label>
                <label className="flex items-center gap-2 text-xs text-slate-500">格式<select value={exportFormat} onChange={(e) => setExportFormat(e.target.value as 'md' | 'txt')} className="rounded-xl border border-white/10 bg-slate-900 px-2 py-1 text-sm text-slate-200 outline-none focus:border-cyan-300/50"><option value="md">Markdown (.md)</option><option value="txt">文本 (.txt)</option></select></label>
                <div className="ml-auto flex items-center gap-2"><span className="text-xs text-slate-600">{filterMessagesByTime(selectedSession.messages).length} 条消息</span><button onClick={handleExport} className="rounded-2xl bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300">导出文件</button></div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-5"><pre className="min-h-full whitespace-pre-wrap rounded-3xl border border-white/10 bg-slate-950/60 p-5 font-mono text-sm leading-6 text-slate-300">{preview}</pre></div>
            </>
          )}
        </main>
      </div>

      <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-xs text-slate-500">提示：会话记录从 Office 运行时设置缓存读取，聊天时会自动保存最近 100 个会话快照。</div>
    </div>
  )
}

export default HistoryExporter
