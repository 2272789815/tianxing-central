import { useCallback, useMemo, useState } from 'react'
import type { AgentProfile } from '../lib/agents'
import { sendGatewayMessage } from '../lib/gateway'
import { waitForGatewayRunReply } from '../lib/gatewayRun'
import { getModelLabel } from '../lib/models'
import { useModelCatalog } from '../contexts/ModelCatalogContext'

type MeetingMode = 'single' | 'roundtable'

type MeetingTurnStatus = 'pending' | 'speaking' | 'done' | 'error'

interface MeetingTurn {
  agentId: string
  agentName: string
  role: string
  model: string
  response: string
  status: MeetingTurnStatus
}

interface MeetingRoomModalProps {
  agents: AgentProfile[]
  onClose: () => void
  onSummarize?: (summary: string) => void
}

const roleText: Record<AgentProfile['role'], string> = {
  manager: '项目经理',
  engineer: '研发工程师',
  tester: '测试工程师',
  custom: '自定义角色'
}

function getAgentRoleLabel(agent: AgentProfile): string {
  if (agent.role === 'custom') return agent.customRoleLabel || '自定义角色'
  return roleText[agent.role]
}

function MeetingRoomModal({ agents, onClose, onSummarize }: MeetingRoomModalProps): JSX.Element {
  const { catalog } = useModelCatalog()
  const availableAgents = useMemo(() => agents.filter((agent) => agent.status !== 'offline'), [agents])
  const [selectedAgentIds, setSelectedAgentIds] = useState<string[]>(availableAgents.slice(0, 3).map((agent) => agent.id))
  const [speakerId, setSpeakerId] = useState(availableAgents[0]?.id ?? '')
  const [mode, setMode] = useState<MeetingMode>('roundtable')
  const [topic, setTopic] = useState('')
  const [turns, setTurns] = useState<MeetingTurn[]>([])
  const [isRunning, setIsRunning] = useState(false)
  const [notice, setNotice] = useState('')

  const selectedAgents = availableAgents.filter((agent) => selectedAgentIds.includes(agent.id))
  const activeSpeaker = availableAgents.find((agent) => agent.id === speakerId) ?? selectedAgents[0]

  const toggleAgent = useCallback((agent: AgentProfile) => {
    setSelectedAgentIds((prev) => {
      if (prev.includes(agent.id)) {
        const next = prev.filter((id) => id !== agent.id)
        if (speakerId === agent.id) setSpeakerId(next[0] ?? '')
        return next
      }
      if (!speakerId) setSpeakerId(agent.id)
      return [...prev, agent.id]
    })
  }, [speakerId])

  const updateTurn = useCallback((agentId: string, patch: Partial<MeetingTurn>) => {
    setTurns((prev) => prev.map((turn) => (turn.agentId === agentId ? { ...turn, ...patch } : turn)))
  }, [])

  const askAgent = useCallback(async (agent: AgentProfile, prompt: string, agentIdsForTurnReset?: AgentProfile[]) => {
    if (agentIdsForTurnReset) {
      setTurns(agentIdsForTurnReset.map((item) => ({
        agentId: item.id,
        agentName: item.name,
        role: getAgentRoleLabel(item),
        model: item.model,
        response: '',
        status: item.id === agent.id ? 'speaking' : 'pending'
      })))
    } else {
      setTurns((prev) => {
        const exists = prev.some((turn) => turn.agentId === agent.id)
        if (exists) return prev.map((turn) => (turn.agentId === agent.id ? { ...turn, response: '', status: 'speaking' } : turn))
        return [...prev, { agentId: agent.id, agentName: agent.name, role: getAgentRoleLabel(agent), model: agent.model, response: '', status: 'speaking' }]
      })
    }

    try {
      const result = await sendGatewayMessage({ text: prompt, model: agent.model, sessionId: agent.sessionId })
      let finalReply = result.reply?.trim() || ''
      if (result.ok && !finalReply && result.runId) {
        finalReply = await waitForGatewayRunReply(result.runId, (partial) => updateTurn(agent.id, { response: partial, status: 'speaking' }))
      }
      if (!result.ok) finalReply = `错误：${result.reply || 'Gateway 返回失败'}`
      updateTurn(agent.id, { response: finalReply || '没有收到可显示回复。', status: result.ok && finalReply ? 'done' : 'error' })
      return finalReply
    } catch (err) {
      const message = `请求失败：${err instanceof Error ? err.message : String(err)}`
      updateTurn(agent.id, { response: message, status: 'error' })
      return message
    }
  }, [updateTurn])

  const runSingle = useCallback(async () => {
    if (!topic.trim() || !activeSpeaker || isRunning) return
    setIsRunning(true)
    setNotice(`${activeSpeaker.name} 正在单独回答...`)
    await askAgent(activeSpeaker, [
      '你正在会议室中被主持人指定发言。请只代表你自己回答，不要模拟其他成员。',
      `你的身份：${activeSpeaker.name}（${getAgentRoleLabel(activeSpeaker)}）`,
      `主持人问题：${topic.trim()}`,
      '请给出清晰、可执行、有立场的回答。'
    ].join('\n\n'), [activeSpeaker])
    setNotice(`${activeSpeaker.name} 已完成回答。`)
    setIsRunning(false)
  }, [activeSpeaker, askAgent, isRunning, topic])

  const runRoundtable = useCallback(async () => {
    if (!topic.trim() || selectedAgents.length < 2 || isRunning) return
    setIsRunning(true)
    setNotice('圆桌会议开始：成员将按顺序发言，后发言者会参考前序观点。')
    const meetingAgents = selectedAgents
    setTurns(meetingAgents.map((agent) => ({
      agentId: agent.id,
      agentName: agent.name,
      role: getAgentRoleLabel(agent),
      model: agent.model,
      response: '',
      status: 'pending'
    })))

    const completed: MeetingTurn[] = []
    for (const [index, agent] of meetingAgents.entries()) {
      updateTurn(agent.id, { status: 'speaking', response: '' })
      const priorDiscussion = completed
        .filter((turn) => turn.response.trim())
        .map((turn) => `【${turn.agentName}】\n${turn.response.trim()}`)
        .join('\n\n')
      const prompt = [
        '你正在参加一个多智能体会议室。规则：不要抢答；只在轮到你时发言；必须先理解主持人的问题和前面成员的观点，再给出自己的补充、修正或反驳。',
        `当前发言顺序：${index + 1}/${meetingAgents.length}`,
        `你的身份：${agent.name}（${getAgentRoleLabel(agent)}）`,
        `主持人问题：${topic.trim()}`,
        priorDiscussion ? `前序发言：\n${priorDiscussion}` : '前序发言：暂无，你是第一位发言者。',
        '请给出你的会议发言。不要简单重复前序内容；如有不同意见请说明原因；最后给出可执行建议。'
      ].join('\n\n')
      const response = await askAgent(agent, prompt)
      completed.push({ agentId: agent.id, agentName: agent.name, role: getAgentRoleLabel(agent), model: agent.model, response, status: response.startsWith('错误') || response.startsWith('请求失败') ? 'error' : 'done' })
    }
    setNotice('圆桌会议已完成，可复制或汇总到会话。')
    setIsRunning(false)
  }, [askAgent, isRunning, selectedAgents, topic, updateTurn])

  const summary = useMemo(() => {
    if (!topic.trim() || turns.length === 0) return ''
    return [`会议议题：${topic.trim()}`, ...turns.map((turn) => `【${turn.agentName} · ${turn.role}】\n${turn.response || '未发言'}`)].join('\n\n')
  }, [topic, turns])

  const canRunSingle = Boolean(topic.trim() && activeSpeaker && !isRunning)
  const canRunRoundtable = Boolean(topic.trim() && selectedAgents.length >= 2 && !isRunning)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-6 backdrop-blur-xl">
      <div className="flex h-[92vh] w-[96vw] max-w-7xl flex-col overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950/95 shadow-2xl shadow-black/70">
        <header className="flex items-center justify-between border-b border-white/10 px-6 py-5">
          <div>
            <div className="text-xs uppercase tracking-[0.24em] text-violet-300/70">Meeting Room</div>
            <h2 className="mt-1 text-xl font-bold text-white">多智能体会议室</h2>
            <p className="mt-1 text-sm text-slate-500">先选择参会模型，再指定单人回答或发起顺序圆桌商议。</p>
          </div>
          <button onClick={onClose} disabled={isRunning} className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50">✕</button>
        </header>

        <section className="border-b border-white/10 p-5">
          <div className="mb-4 flex flex-wrap gap-2">
            {availableAgents.map((agent) => {
              const selected = selectedAgentIds.includes(agent.id)
              const speaking = speakerId === agent.id
              return (
                <button key={agent.id} onClick={() => toggleAgent(agent)} disabled={isRunning} className={`rounded-2xl px-3 py-2 text-left text-xs transition ${selected ? 'bg-violet-400 text-slate-950' : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'}`}>
                  <span className="font-semibold">{selected ? '✓ ' : ''}{agent.name}</span>
                  <span className="ml-2 opacity-75">{getModelLabel(catalog.models, agent.model)}</span>
                  {speaking && <span className="ml-2 rounded-full bg-slate-950/20 px-1.5 py-0.5">指定</span>}
                </button>
              )
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
            <textarea value={topic} onChange={(e) => setTopic(e.target.value)} disabled={isRunning} rows={4} className="w-full resize-none rounded-3xl border border-white/10 bg-slate-900/70 px-4 py-3 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-violet-300/60" placeholder="在这里提出会议议题，例如：这个功能应该怎么设计？有哪些风险？" />
            <div className="rounded-3xl border border-white/10 bg-white/[0.035] p-4">
              <div className="mb-2 text-xs text-slate-500">会议模式</div>
              <div className="mb-3 grid grid-cols-2 gap-2">
                <button onClick={() => setMode('single')} disabled={isRunning} className={`rounded-2xl px-3 py-2 text-xs font-semibold ${mode === 'single' ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.06] text-slate-300'}`}>指定发言</button>
                <button onClick={() => setMode('roundtable')} disabled={isRunning} className={`rounded-2xl px-3 py-2 text-xs font-semibold ${mode === 'roundtable' ? 'bg-violet-400 text-slate-950' : 'bg-white/[0.06] text-slate-300'}`}>圆桌商议</button>
              </div>
              {mode === 'single' && (
                <select value={speakerId} onChange={(e) => setSpeakerId(e.target.value)} disabled={isRunning} className="mb-3 w-full rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-200 outline-none">
                  {selectedAgents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                </select>
              )}
              <button onClick={mode === 'single' ? runSingle : runRoundtable} disabled={mode === 'single' ? !canRunSingle : !canRunRoundtable} className="w-full rounded-2xl bg-violet-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-violet-300 disabled:cursor-not-allowed disabled:opacity-50">
                {isRunning ? '会议进行中...' : mode === 'single' ? '让指定模型回答' : '开始圆桌商议'}
              </button>
              <div className="mt-3 text-xs leading-5 text-slate-500">
                {mode === 'single' ? '指定发言只调用一个模型。' : '圆桌商议会按选择顺序逐个发言，后者会看到前者观点。'}
              </div>
            </div>
          </div>
          {notice && <div className="mt-4 rounded-2xl border border-violet-300/20 bg-violet-400/10 px-3 py-2 text-sm text-violet-100">{notice}</div>}
        </section>

        <main className="min-h-0 flex-1 overflow-y-auto p-5">
          {turns.length === 0 ? (
            <div className="flex h-full items-center justify-center text-center text-slate-500">
              <div>
                <div className="mb-4 text-5xl">🏛️</div>
                <div className="text-sm">选择成员并提出议题后，会议记录会显示在这里。</div>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-3">
              {turns.map((turn) => (
                <article key={turn.agentId} className="flex min-h-[260px] flex-col rounded-3xl border border-white/10 bg-slate-900/60">
                  <div className="border-b border-white/10 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold text-white">{turn.agentName}</div>
                        <div className="mt-1 text-xs text-slate-500">{turn.role} · {getModelLabel(catalog.models, turn.model)}</div>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-xs ${turn.status === 'done' ? 'bg-emerald-400/10 text-emerald-200' : turn.status === 'error' ? 'bg-rose-400/10 text-rose-200' : turn.status === 'speaking' ? 'bg-cyan-400/10 text-cyan-200' : 'bg-white/[0.06] text-slate-400'}`}>{turn.status === 'pending' ? '等待' : turn.status === 'speaking' ? '发言中' : turn.status === 'done' ? '完成' : '错误'}</span>
                    </div>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto p-4 text-sm leading-6 text-slate-300">
                    <p className="whitespace-pre-wrap">{turn.response || (turn.status === 'speaking' ? '正在组织发言...' : '等待发言...')}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </main>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 px-6 py-4">
          <button onClick={() => navigator.clipboard.writeText(summary)} disabled={!summary} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-slate-300 transition hover:bg-white/10 disabled:opacity-50">复制会议记录</button>
          <button onClick={() => summary && onSummarize?.(summary)} disabled={!summary || isRunning} className="rounded-2xl bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50">汇总到会话</button>
        </footer>
      </div>
    </div>
  )
}

export default MeetingRoomModal
