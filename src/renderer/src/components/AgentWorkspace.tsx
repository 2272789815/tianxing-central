import { useState, useEffect } from 'react'
import type { AgentProfile } from '../lib/agents'
import { getModelLabel } from '../lib/models'
import { useModelCatalog } from '../contexts/ModelCatalogContext'
import { sendGatewayMessage } from '../lib/gateway'
import { waitForGatewayRunReply } from '../lib/gatewayRun'
import CollaborationPanel from './CollaborationPanel'
import CollaborationResultsPanel from './CollaborationResultsPanel'
import {
  appendCollaborationEvent,
  clearCollaborationEvents,
  getCollaborationEvents,
  updateCollaborationEvent,
  type CollaborationEvent,
  type ConsultationTurn
} from '../lib/collaboration'

type CollaborationMode = 'single' | 'delegation' | 'consultation'
type AgentStatusFilter = 'all' | 'idle' | 'busy' | 'offline'
type AgentRoleFilter = 'all' | AgentProfile['role']

interface AgentWorkspaceProps {
  agents: AgentProfile[]
  onEnterSession: (agent: AgentProfile) => void
  onMarkResolved?: (title: string) => void
  onSummarizeToSession?: (event: CollaborationEvent) => void
}

const roleLabel: Record<AgentProfile['role'], string> = {
  manager: '调度',
  engineer: '研发',
  tester: '质检',
  custom: '自定义'
}

function getRoleLabel(agent: AgentProfile): string {
  if (agent.role === 'custom') return agent.customRoleLabel || '自定义'
  return roleLabel[agent.role]
}

function AgentWorkspace({ agents, onEnterSession, onMarkResolved, onSummarizeToSession }: AgentWorkspaceProps): JSX.Element {
  const { catalog } = useModelCatalog()
  const [consultationTopic, setConsultationTopic] = useState('如何优化天行中枢系统的多智能体协作体验？')
  const [consultationStarted, setConsultationStarted] = useState(false)
  const [delegationMessage, setDelegationMessage] = useState('')
  const [events, setEvents] = useState<CollaborationEvent[]>([])
  const [mode, setMode] = useState<CollaborationMode>('single')
  const [statusFilter, setStatusFilter] = useState<AgentStatusFilter>('all')
  const [roleFilter, setRoleFilter] = useState<AgentRoleFilter>('all')
  const [resultMessage, setResultMessage] = useState('')
  const [meetingRunning, setMeetingRunning] = useState(false)

  useEffect(() => {
    setEvents(getCollaborationEvents())
  }, [])

  const refreshEvents = () => setEvents(getCollaborationEvents())
  const clearEvents = () => {
    clearCollaborationEvents()
    setEvents([])
  }

  const handleDelegation = (agent: AgentProfile) => {
    setMode('delegation')
    setDelegationMessage(`已将任务委派给 ${agent.name}，后续结果将回填到主控台。`)
    setEvents(
      appendCollaborationEvent({
        type: 'delegation',
        title: `委派给 ${agent.name}`,
        detail: `任务已发送到 ${agent.name}（${agent.role}）处理。`
      })
    )
  }

  const handleConsultation = async () => {
    const meetingAgents = agents.filter((agent) => agent.status !== 'offline').slice(0, 3)
    if (!consultationTopic.trim() || meetingAgents.length === 0 || meetingRunning) return

    setMode('consultation')
    setConsultationStarted(true)
    setMeetingRunning(true)
    setResultMessage('会议室已启动：Agent 将按顺序发言，后续发言者会参考前序观点。')

    const initialTranscript: ConsultationTurn[] = meetingAgents.map((agent) => ({
      agentId: agent.id,
      agentName: agent.name,
      role: getRoleLabel(agent),
      model: agent.model,
      response: '',
      status: 'pending'
    }))
    const nextEvents = appendCollaborationEvent({
      type: 'consultation',
      title: '会议室会诊',
      detail: consultationTopic.trim(),
      status: 'running',
      transcript: initialTranscript
    })
    setEvents(nextEvents)
    const eventId = nextEvents[0].id
    let transcript = initialTranscript

    const persistTranscript = (patch: Partial<CollaborationEvent> = {}) => {
      setEvents(updateCollaborationEvent(eventId, { transcript, ...patch }))
    }

    for (const [index, agent] of meetingAgents.entries()) {
      transcript = transcript.map((turn) => (turn.agentId === agent.id ? { ...turn, status: 'speaking', startedAt: Date.now() } : turn))
      persistTranscript({ status: 'running' })

      const priorDiscussion = transcript
        .filter((turn) => turn.response.trim())
        .map((turn) => `【${turn.agentName}】\n${turn.response.trim()}`)
        .join('\n\n')
      const prompt = [
        '你正在参加一个多智能体会议室。规则：不要抢答；只在轮到你时发言；必须先理解用户问题和前面成员的观点，再给出自己的补充、修正或反驳。',
        `当前发言顺序：${index + 1}/${meetingAgents.length}`,
        `你的身份：${agent.name}（${getRoleLabel(agent)}）`,
        `用户议题：${consultationTopic.trim()}`,
        priorDiscussion ? `前序发言：\n${priorDiscussion}` : '前序发言：暂无，你是第一位发言者。',
        '请给出你的会议发言。要求：观点明确、不要重复前序内容、如有不同意见请说明原因，最后给出可执行建议。'
      ].join('\n\n')

      try {
        const result = await sendGatewayMessage({ text: prompt, model: agent.model, sessionId: agent.sessionId })
        let finalReply = result.reply?.trim() || ''
        if (result.ok && !finalReply && result.runId) {
          finalReply = await waitForGatewayRunReply(result.runId, (partial) => {
            transcript = transcript.map((turn) => (turn.agentId === agent.id ? { ...turn, response: partial, status: 'speaking' } : turn))
            persistTranscript({ status: 'running' })
          })
        }
        if (!result.ok) finalReply = `错误：${result.reply || 'Gateway 返回失败'}`
        transcript = transcript.map((turn) => (turn.agentId === agent.id ? {
          ...turn,
          response: finalReply || '本轮没有收到可显示回复。',
          status: result.ok && finalReply ? 'done' : 'error',
          completedAt: Date.now()
        } : turn))
        persistTranscript({ status: transcript.some((turn) => turn.status === 'error') ? 'error' : 'running' })
      } catch (err) {
        transcript = transcript.map((turn) => (turn.agentId === agent.id ? {
          ...turn,
          response: `请求失败：${err instanceof Error ? err.message : String(err)}`,
          status: 'error',
          completedAt: Date.now()
        } : turn))
        persistTranscript({ status: 'error' })
      }
    }

    const summary = transcript.map((turn) => `【${turn.agentName}】\n${turn.response}`).join('\n\n')
    setEvents(updateCollaborationEvent(eventId, {
      status: transcript.some((turn) => turn.status === 'error') ? 'error' : 'done',
      transcript,
      summary
    }))
    setResultMessage('会议室会诊已完成，可在结果回流中心查看每位 Agent 的顺序发言，并汇总到会话。')
    setMeetingRunning(false)
  }

  const handleMarkResolved = (eventId: string) => {
    const target = events.find((event) => event.id === eventId)
    if (!target) return
    const title = target.title.replace('委派给 ', '').replace('专家会诊：', '')
    setResultMessage(`已将结果「${target.title}」回填到主控台，任务状态已更新。`)
    setEvents(updateCollaborationEvent(eventId, { status: 'resolved' }))
    onMarkResolved?.(title)
  }

  const handleSummarizeToSession = (eventId: string) => {
    const target = events.find((event) => event.id === eventId)
    if (!target) return
    setResultMessage(`已将结果「${target.title}」汇总到当前会话。`)
    onSummarizeToSession?.(target)
  }

  const filteredAgents = agents.filter((agent) => {
    const statusMatch = statusFilter === 'all' || agent.status === statusFilter
    const roleMatch = roleFilter === 'all' || agent.role === roleFilter
    return statusMatch && roleMatch
  })

  const idleCount = agents.filter((agent) => agent.status === 'idle').length
  const busyCount = agents.filter((agent) => agent.status === 'busy').length
  const todayEventCount = events.filter((event) => new Date(event.createdAt).toDateString() === new Date().toDateString()).length
  const modeText = mode === 'single' ? '单智能体巡航' : mode === 'delegation' ? '任务委派中' : '专家会诊中'

  return (
    <div className="h-full overflow-auto p-6 text-slate-100">
      <section className="relative mb-6 overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950/55 p-6 shadow-2xl shadow-black/30 backdrop-blur-xl">
        <div className="absolute -right-16 -top-20 h-56 w-56 rounded-full bg-cyan-400/20 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-32 w-64 rounded-full bg-violet-500/10 blur-3xl" />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-3 inline-flex rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1 text-xs font-medium text-cyan-100">
              天行中枢 · Agent Command Matrix
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-white">多智能体指挥台</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
              聚合调度、研发、质检三类智能体，以任务、会诊和结果回填为核心，构建你的本地 AI 作战中枢。
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
              <div className="text-2xl font-bold text-emerald-300">{idleCount}</div>
              <div className="text-xs text-slate-500">空闲</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
              <div className="text-2xl font-bold text-amber-300">{busyCount}</div>
              <div className="text-xs text-slate-500">忙碌</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
              <div className="text-2xl font-bold text-cyan-300">{todayEventCount}</div>
              <div className="text-xs text-slate-500">今日事件</div>
            </div>
          </div>
        </div>
      </section>

      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-3xl border border-white/10 bg-white/[0.04] p-3 backdrop-blur">
        <div className="mr-auto px-2">
          <div className="text-xs uppercase tracking-[0.2em] text-slate-500">Mode</div>
          <div className="text-sm font-medium text-slate-200">{modeText}</div>
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as AgentStatusFilter)} className="rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2 text-sm text-slate-200 outline-none">
          <option value="all">全部状态</option>
          <option value="idle">空闲</option>
          <option value="busy">忙碌</option>
          <option value="offline">离线</option>
        </select>
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as AgentRoleFilter)} className="rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2 text-sm text-slate-200 outline-none">
          <option value="all">全部角色</option>
          <option value="manager">项目经理</option>
          <option value="engineer">研发工程师</option>
          <option value="tester">测试工程师</option>
          <option value="custom">自定义</option>
        </select>
      </div>

      {(delegationMessage || resultMessage) && (
        <div className="mb-5 grid gap-3">
          {delegationMessage && <div className="rounded-2xl border border-emerald-300/20 bg-emerald-400/10 p-3 text-sm text-emerald-100">{delegationMessage}</div>}
          {resultMessage && <div className="rounded-2xl border border-amber-300/20 bg-amber-400/10 p-3 text-sm text-amber-100">{resultMessage}</div>}
        </div>
      )}

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filteredAgents.map((agent) => (
          <article key={agent.id} className="group overflow-hidden rounded-3xl border border-white/10 bg-slate-950/45 p-5 shadow-xl shadow-black/20 transition hover:-translate-y-1 hover:border-cyan-300/30 hover:bg-slate-900/70">
            <div className="mb-5 flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-400/10 text-xl ring-1 ring-cyan-300/20">
                  {agent.role === 'manager' ? '🧭' : agent.role === 'engineer' ? '⚙️' : '🧪'}
                </div>
                <div>
                  <h3 className="font-semibold text-white">{agent.name}</h3>
                  <p className="mt-1 text-xs text-slate-500">{agent.description}</p>
                </div>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs ${agent.status === 'busy' ? 'bg-amber-400/10 text-amber-200 ring-1 ring-amber-300/20' : agent.status === 'offline' ? 'bg-rose-400/10 text-rose-200 ring-1 ring-rose-300/20' : 'bg-emerald-400/10 text-emerald-200 ring-1 ring-emerald-300/20'}`}>
                {agent.status === 'busy' ? '忙碌' : agent.status === 'offline' ? '离线' : '空闲'}
              </span>
            </div>
            <div className="mb-5 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-2xl bg-white/[0.04] p-3 text-slate-400">角色<br /><span className="text-slate-100">{getRoleLabel(agent)}</span></div>
              <div className="rounded-2xl bg-white/[0.04] p-3 text-slate-400">模型<br /><span className="text-slate-100">{getModelLabel(catalog.models, agent.model)}</span></div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => onEnterSession(agent)} className="flex-1 rounded-2xl bg-cyan-400 px-3 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300">进入会话</button>
              <button onClick={() => handleDelegation(agent)} className="flex-1 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/10">委派任务</button>
            </div>
          </article>
        ))}
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-3xl border border-white/10 bg-slate-950/45 p-5 shadow-xl shadow-black/20">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold text-white">任务委派链路</h3>
            <span className="rounded-full bg-emerald-400/10 px-2 py-1 text-xs text-emerald-200">闭环预览</span>
          </div>
          <div className="space-y-3 text-sm text-slate-300">
            <div className="rounded-2xl bg-white/[0.04] p-3">① 主控台拆解目标并选择目标 Agent</div>
            <div className="rounded-2xl bg-white/[0.04] p-3">② 子 Agent 执行任务，输出可回填结果</div>
            <div className="rounded-2xl bg-white/[0.04] p-3">③ 汇总进入当前会话或任务看板状态</div>
          </div>
        </section>

        <section className="rounded-3xl border border-white/10 bg-slate-950/45 p-5 shadow-xl shadow-black/20">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold text-white">专家会诊广播</h3>
            <button onClick={handleConsultation} disabled={meetingRunning || !consultationTopic.trim()} className="rounded-2xl bg-violet-400 px-3 py-2 text-sm font-semibold text-slate-950 transition hover:bg-violet-300 disabled:cursor-not-allowed disabled:opacity-50">{meetingRunning ? '会诊中...' : '发起会诊'}</button>
          </div>
          <textarea value={consultationTopic} onChange={(e) => setConsultationTopic(e.target.value)} rows={3} className="mb-4 w-full rounded-2xl border border-white/10 bg-slate-950/70 p-3 text-sm text-slate-100 outline-none transition focus:border-violet-300/60" />
          <div className="grid grid-cols-3 gap-2 text-center text-sm text-slate-300">
            <div className="rounded-2xl bg-white/[0.04] p-3">项目经理</div>
            <div className="rounded-2xl bg-white/[0.04] p-3">研发工程师</div>
            <div className="rounded-2xl bg-white/[0.04] p-3">测试工程师</div>
          </div>
          {consultationStarted && <div className="mt-4 rounded-2xl border border-violet-300/20 bg-violet-400/10 p-3 text-sm text-violet-100">{meetingRunning ? '会议室进行中：Agent 正在按顺序发言。' : `已发起专家会诊：${consultationTopic}`}</div>}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <CollaborationPanel events={events} onRefresh={refreshEvents} onClear={clearEvents} />
        <CollaborationResultsPanel events={events} onMarkResolved={handleMarkResolved} onSummarizeToSession={handleSummarizeToSession} />
      </div>
    </div>
  )
}

export default AgentWorkspace
