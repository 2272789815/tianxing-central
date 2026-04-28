import { useEffect, useState } from 'react'
import { DEFAULT_AGENTS, type AgentProfile, type AgentRole } from '../lib/agents'
import { useModelCatalog } from '../contexts/ModelCatalogContext'
import { getModelLabel } from '../lib/models'
import { useToast } from '../contexts/ToastContext'

interface AgentManagerProps {
  agents: AgentProfile[]
  onAgentsChanged: (agents: AgentProfile[]) => void
}

const ROLE_OPTIONS: { value: AgentRole; label: string }[] = [
  { value: 'manager', label: '项目经理' },
  { value: 'engineer', label: '研发工程师' },
  { value: 'tester', label: '测试工程师' },
  { value: 'custom', label: '自定义' }
]

function describeModel(modelId: string, catalog: ReturnType<typeof useModelCatalog>['catalog']): string {
  const model = catalog.models.find((item) => item.fullId === modelId)
  if (!model) return '模型来自配置缓存，当前无法读取详细能力。'
  const features = [
    model.input?.includes('image') ? '支持图片' : '文本模型',
    model.reasoning ? '支持推理' : '常规回复',
    model.contextWindow ? `上下文 ${Math.round(model.contextWindow / 1000)}k` : null
  ].filter(Boolean)
  return `${model.fullId} · ${features.join(' · ')}`
}

function AgentManager({ agents, onAgentsChanged }: AgentManagerProps): JSX.Element {
  const { catalog } = useModelCatalog()
  const { showToast } = useToast()
  const [drafts, setDrafts] = useState<AgentProfile[]>(agents)
  const [savedAt, setSavedAt] = useState<number>(0)
  const [highlightAgentId, setHighlightAgentId] = useState<string | null>(null)

  useEffect(() => setDrafts(agents), [agents])

  const updateAgent = (id: string, patch: Partial<AgentProfile>) => {
    setDrafts((prev) => prev.map((agent) => (agent.id === id ? { ...agent, ...patch } : agent)))
  }

  const addAgent = () => {
    const id = `agent-${Date.now()}`
    const model = catalog.primary || catalog.models[0]?.fullId || 'Test/gpt-5.5'
    setDrafts((prev) => {
      const next = [
        ...prev,
        {
          id,
          name: '新智能体',
          role: 'custom' as const,
          customRoleLabel: '自定义角色',
          description: '描述这个智能体的职责和边界',
          model,
          status: 'idle' as const,
          sessionId: `office-${id}`
        }
      ]
      return next
    })
    setHighlightAgentId(id)
    showToast({ title: '已新增 Agent 草稿', detail: '请完善名称、角色和模型后保存注册表。', tone: 'success' })
  }

  const removeAgent = (id: string) => {
    setDrafts((prev) => prev.length <= 1 ? prev : prev.filter((agent) => agent.id !== id))
  }

  const resetDefaults = () => {
    setDrafts(DEFAULT_AGENTS)
    setHighlightAgentId(null)
    showToast({ title: '已恢复默认 Agent 草稿', detail: '点击保存注册表后生效。', tone: 'success' })
  }

  const save = async () => {
    try {
      const normalized = drafts.map((agent) => ({
        ...agent,
        name: agent.name.trim() || '未命名 Agent',
        description: agent.description.trim() || '暂无职责描述',
        customRoleLabel: agent.role === 'custom' ? (agent.customRoleLabel?.trim() || '自定义角色') : undefined,
        sessionId: agent.sessionId || `office-${agent.id}`
      }))
      const settings = await window.electronAPI.settings.save({ agents: normalized })
      const persisted = Array.isArray(settings.agents) ? settings.agents as AgentProfile[] : normalized
      setDrafts(persisted)
      setSavedAt(settings.updatedAt)
      onAgentsChanged(persisted)
      setHighlightAgentId(null)
      showToast({ title: 'Agent 注册表已保存', detail: `已写入并回读 ${persisted.length} 个智能体`, tone: 'success' })
    } catch (err) {
      showToast({ title: 'Agent 注册表保存失败', detail: err instanceof Error ? err.message : String(err), tone: 'error' })
    }
  }

  return (
    <div className="flex h-full flex-col p-5 text-slate-100">
      <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <div className="text-xs uppercase tracking-[0.22em] text-cyan-300/70">Agent Registry</div>
          <h2 className="mt-1 text-xl font-bold text-white">智能体注册表</h2>
          <p className="mt-1 text-sm text-slate-500">编辑工作台使用的 Agent 列表。模型列表仅读取 openclaw.json 中你手动配置的模型；当前 Agent 模型是 Office 偏好/归档标记，Gateway chat.send 仍按 OpenClaw 会话实际模型执行。</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={addAgent} className="rounded-2xl bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300">＋ 新增 Agent 草稿</button>
          <button onClick={resetDefaults} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-slate-300 transition hover:bg-white/10">恢复默认</button>
          <button onClick={() => void save()} className="rounded-2xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300">保存注册表</button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        {drafts.map((agent) => (
          <article key={agent.id} className={`rounded-3xl border p-4 transition ${highlightAgentId === agent.id ? 'border-cyan-300/45 bg-cyan-400/10 shadow-[0_0_30px_rgba(34,211,238,0.12)]' : 'border-white/10 bg-white/[0.035]'}`}>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-white">{agent.name || '未命名 Agent'}</div>
                <div className="mt-1 text-xs text-slate-500">{agent.sessionId} · {getModelLabel(catalog.models, agent.model)}</div>
              </div>
              <button onClick={() => removeAgent(agent.id)} className="rounded-2xl bg-rose-400/10 px-3 py-2 text-xs text-rose-200 ring-1 ring-rose-300/20 transition hover:bg-rose-400/20">删除</button>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-4">
              <label className="space-y-1 text-xs text-slate-500">名称
                <input value={agent.name} onChange={(e) => updateAgent(agent.id, { name: e.target.value })} className="w-full rounded-2xl border border-white/10 bg-slate-950/55 px-3 py-2 text-sm text-white outline-none focus:border-cyan-300/50" />
              </label>
              <label className="space-y-1 text-xs text-slate-500">角色
                <select value={agent.role} onChange={(e) => updateAgent(agent.id, { role: e.target.value as AgentRole })} className="w-full rounded-2xl border border-white/10 bg-slate-950/55 px-3 py-2 text-sm text-white outline-none focus:border-cyan-300/50">
                  {ROLE_OPTIONS.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
                </select>
              </label>
              {agent.role === 'custom' && (
                <label className="space-y-1 text-xs text-slate-500">自定义角色名
                  <input value={agent.customRoleLabel ?? ''} onChange={(e) => updateAgent(agent.id, { customRoleLabel: e.target.value })} placeholder="例如：产品经理 / 文案 / 运维" className="w-full rounded-2xl border border-white/10 bg-slate-950/55 px-3 py-2 text-sm text-white outline-none focus:border-cyan-300/50" />
                </label>
              )}
              <label className="space-y-1 text-xs text-slate-500">模型
                <select value={agent.model} onChange={(e) => updateAgent(agent.id, { model: e.target.value })} className="w-full rounded-2xl border border-white/10 bg-slate-950/55 px-3 py-2 text-sm text-white outline-none focus:border-cyan-300/50">
                  {catalog.models.map((model) => <option key={model.fullId} value={model.fullId}>{model.fullId}</option>)}
                </select>
                <span className="block text-[11px] leading-5 text-amber-300/80">{describeModel(agent.model, catalog)}。注意：当前 chat.send 不支持按 Agent 覆盖模型，此处用于工作台标记与后续接入真实切模。</span>
              </label>
              <label className="space-y-1 text-xs text-slate-500">状态（手动标记）
                <select value={agent.status} onChange={(e) => updateAgent(agent.id, { status: e.target.value as AgentProfile['status'] })} className="w-full rounded-2xl border border-white/10 bg-slate-950/55 px-3 py-2 text-sm text-white outline-none focus:border-cyan-300/50">
                  <option value="idle">空闲（手动）</option><option value="busy">忙碌（手动）</option><option value="offline">离线（手动）</option>
                </select>
                <span className="block text-[11px] leading-5 text-slate-600">当前版本尚未接入实时运行态，避免误解为自动状态。</span>
              </label>
            </div>

            <label className="mt-3 block space-y-1 text-xs text-slate-500">职责描述
              <textarea value={agent.description} onChange={(e) => updateAgent(agent.id, { description: e.target.value })} rows={2} className="w-full resize-none rounded-2xl border border-white/10 bg-slate-950/55 px-3 py-2 text-sm text-white outline-none focus:border-cyan-300/50" />
            </label>
          </article>
        ))}
      </div>

      <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-xs text-slate-500">
        Agent 注册表保存到 Office 运行时设置缓存{savedAt ? ` · ${new Date(savedAt).toLocaleString('zh-CN')}` : ''}。当前草稿 {drafts.length} 个；保存后会回读写入结果并同步到工作台/多模型会诊/诊断页。
      </div>
    </div>
  )
}

export default AgentManager
