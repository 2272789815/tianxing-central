import { useEffect, useState } from 'react'
import ToolchainPanel from './ToolchainPanel'
import CollaborationVisibility, { type VisibilitySettings } from './CollaborationVisibility'
import AgentManager from './AgentManager'
import { useToast } from '../contexts/ToastContext'
import type { AgentProfile } from '../lib/agents'

const DEFAULT_VISIBILITY: VisibilitySettings = {
  consultationVisibleToMain: true,
  broadcastAgentsCanSeeEachOther: true,
  maxDelegationPerRound: 5,
  maxBroadcastPerRound: 3,
  showProgressInMainSession: true
}

function loadVisibilitySettings(): VisibilitySettings {
  try {
    const stored = localStorage.getItem('openclaw_collab_visibility')
    if (stored) return { ...DEFAULT_VISIBILITY, ...JSON.parse(stored) }
  } catch {}
  return DEFAULT_VISIBILITY
}

function SettingsView({ activeAgent, agents, onAgentsChanged }: { activeAgent?: string | null; agents: AgentProfile[]; onAgentsChanged: (agents: AgentProfile[]) => void }): JSX.Element {
  const { showToast } = useToast()
  const [activeTab, setActiveTab] = useState<'agents' | 'toolchain' | 'visibility'>('agents')
  const [visibility, setVisibility] = useState<VisibilitySettings>(loadVisibilitySettings)

  useEffect(() => {
    window.electronAPI.settings.load().then((settings) => {
      if (settings.visibility) setVisibility({ ...DEFAULT_VISIBILITY, ...(settings.visibility as Partial<VisibilitySettings>) })
    }).catch(() => {})
  }, [])

  const handleVisibilityChange = (next: VisibilitySettings) => {
    setVisibility(next)
    localStorage.setItem('openclaw_collab_visibility', JSON.stringify(next))
    window.electronAPI.settings.save({ visibility: next })
      .then(() => showToast({ title: '协作可见性已保存', tone: 'success' }))
      .catch((err) => showToast({ title: '协作可见性保存失败', detail: err instanceof Error ? err.message : String(err), tone: 'error' }))
  }

  const tabs = [
    { id: 'agents' as const, label: '智能体', icon: '🧬', desc: '注册表、角色与模型' },
    { id: 'toolchain' as const, label: '工具链', icon: '🔧', desc: '插件、技能与本地能力' },
    { id: 'visibility' as const, label: '协作可见性', icon: '🔒', desc: '广播、会诊、防循环策略' }
  ]

  return (
    <div className="flex h-full flex-col overflow-hidden p-6 text-slate-100">
      <header className="mb-5 rounded-[2rem] border border-white/10 bg-slate-950/55 p-5 shadow-2xl shadow-black/25 backdrop-blur-xl">
        <div className="text-xs uppercase tracking-[0.25em] text-cyan-300/70">System Console</div>
        <h2 className="mt-2 text-2xl font-bold text-white">中枢系统设置</h2>
        <p className="mt-1 text-sm text-slate-500">
          当前 Agent：{activeAgent ?? '未指定'} · 管理天行中枢系统的工具链、协作边界和可见性策略
        </p>
      </header>

      <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-3">
        {tabs.map((tab) => {
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-3xl border p-4 text-left transition ${
                active
                  ? 'border-cyan-300/30 bg-cyan-400/10 text-cyan-50 shadow-[0_0_30px_rgba(34,211,238,0.08)]'
                  : 'border-white/10 bg-white/[0.04] text-slate-400 hover:bg-white/[0.07] hover:text-slate-100'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="text-xl">{tab.icon}</span>
                <div>
                  <div className="text-sm font-semibold">{tab.label}</div>
                  <div className="mt-1 text-xs opacity-70">{tab.desc}</div>
                </div>
              </div>
            </button>
          )
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950/35 shadow-xl shadow-black/20 backdrop-blur">
        {activeTab === 'agents' && <AgentManager agents={agents} onAgentsChanged={onAgentsChanged} />}
        {activeTab === 'toolchain' && <ToolchainPanel />}
        {activeTab === 'visibility' && (
          <CollaborationVisibility activeAgent={activeAgent} settings={visibility} onChange={handleVisibilityChange} />
        )}
      </div>
    </div>
  )
}

export default SettingsView
