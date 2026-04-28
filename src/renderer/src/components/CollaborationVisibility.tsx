import { useState, useCallback } from 'react'

interface VisibilitySettings {
  consultationVisibleToMain: boolean
  broadcastAgentsCanSeeEachOther: boolean
  maxDelegationPerRound: number
  maxBroadcastPerRound: number
  showProgressInMainSession: boolean
}

interface CollaborationVisibilityProps {
  activeAgent?: string | null
  settings: VisibilitySettings
  onChange: (settings: VisibilitySettings) => void
}

const PRESETS = [
  { id: 'safe', label: '🛡️ 安全模式', description: '完全隔离，防死循环严格，适合生产环境', settings: { consultationVisibleToMain: false, broadcastAgentsCanSeeEachOther: false, maxDelegationPerRound: 3, maxBroadcastPerRound: 2, showProgressInMainSession: false } },
  { id: 'balanced', label: '⚖️ 平衡模式', description: '主会话可见结果，Agent 互见受控，适合日常使用', settings: { consultationVisibleToMain: true, broadcastAgentsCanSeeEachOther: true, maxDelegationPerRound: 5, maxBroadcastPerRound: 3, showProgressInMainSession: true } },
  { id: 'open', label: '🚀 开放模式', description: '完全可见，高限制，适合调试', settings: { consultationVisibleToMain: true, broadcastAgentsCanSeeEachOther: true, maxDelegationPerRound: 20, maxBroadcastPerRound: 20, showProgressInMainSession: true } }
]

function CollaborationVisibility({ activeAgent, settings, onChange }: CollaborationVisibilityProps): JSX.Element {
  const [activePreset, setActivePreset] = useState<string | null>(null)

  const applyPreset = useCallback((presetId: string) => { const preset = PRESETS.find((p) => p.id === presetId); if (preset) { setActivePreset(presetId); onChange(preset.settings) } }, [onChange])
  const updateSetting = useCallback(<K extends keyof VisibilitySettings>(key: K, value: VisibilitySettings[K]) => { setActivePreset(null); onChange({ ...settings, [key]: value }) }, [settings, onChange])

  return (
    <div className="flex h-full flex-col overflow-hidden text-slate-100">
      <div className="border-b border-white/10 bg-white/[0.03] px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs uppercase tracking-[0.22em] text-cyan-300/70">Collaboration Guard</div>
            <h2 className="mt-1 text-sm font-semibold text-white">协作可见性控制</h2>
            {activeAgent && <p className="mt-0.5 text-xs text-slate-500">当前 Agent：{activeAgent} · 实时生效</p>}
          </div>
          <span className="rounded-full bg-cyan-400/10 px-2.5 py-1 text-xs text-cyan-200 ring-1 ring-cyan-300/20">协作安全层</span>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5">
        <section>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">快速预设</h3>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {PRESETS.map((preset) => (
              <button key={preset.id} onClick={() => applyPreset(preset.id)} className={`rounded-3xl border p-4 text-left transition ${activePreset === preset.id ? 'border-cyan-300/40 bg-cyan-400/10 shadow-lg shadow-cyan-950/30' : 'border-white/10 bg-white/[0.035] hover:border-white/20 hover:bg-white/[0.06]'}`}>
                <p className="mb-1 text-sm font-medium text-white">{preset.label}</p>
                <p className="text-xs leading-5 text-slate-500">{preset.description}</p>
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">可见性开关</h3>
          <div className="space-y-3">
            <ToggleRow label="会诊结果主会话可见" description="子 Agent 的回复结果会展示在主会话中" checked={settings.consultationVisibleToMain} onChange={(v) => updateSetting('consultationVisibleToMain', v)} />
            <ToggleRow label="广播模式 Agent 互见" description="多个 Agent 可以看到彼此的回答（可能产生连锁反应）" checked={settings.broadcastAgentsCanSeeEachOther} onChange={(v) => updateSetting('broadcastAgentsCanSeeEachOther', v)} />
            <ToggleRow label="主会话显示协作进度" description="在主会话实时展示子任务的执行状态" checked={settings.showProgressInMainSession} onChange={(v) => updateSetting('showProgressInMainSession', v)} />
          </div>
        </section>

        <section>
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">防死循环保护</h3>
          <div className="space-y-5 rounded-3xl border border-white/10 bg-white/[0.035] p-5">
            <RangeControl label="单轮最大委派次数" value={settings.maxDelegationPerRound} onChange={(value) => updateSetting('maxDelegationPerRound', value)} hint="超过后强制终止委派链" />
            <RangeControl label="单轮最大广播次数" value={settings.maxBroadcastPerRound} onChange={(value) => updateSetting('maxBroadcastPerRound', value)} hint="超过后强制终止广播轮次" />
          </div>
        </section>

        <section className="rounded-3xl border border-white/10 bg-white/[0.035] p-5">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">当前安全状态</h3>
          <div className="flex flex-wrap gap-2">
            <StatusBadge label="防重复" active={settings.maxDelegationPerRound <= 5} color="green" />
            <StatusBadge label="防广播风暴" active={settings.maxBroadcastPerRound <= 3} color="green" />
            <StatusBadge label="结果隔离" active={!settings.consultationVisibleToMain} color="amber" />
            <StatusBadge label="互见" active={settings.broadcastAgentsCanSeeEachOther} color={settings.broadcastAgentsCanSeeEachOther ? 'red' : 'green'} />
          </div>
        </section>
      </div>
    </div>
  )
}

function RangeControl({ label, value, hint, onChange }: { label: string; value: number; hint: string; onChange: (value: number) => void }): JSX.Element {
  return <div><div className="mb-2 flex items-center justify-between"><label className="text-sm text-slate-300">{label}</label><span className="rounded-full bg-cyan-400/10 px-2.5 py-1 font-mono text-sm text-cyan-200">{value}</span></div><input type="range" min={1} max={20} value={Math.min(value, 20)} onChange={(e) => onChange(parseInt(e.target.value))} className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-cyan-400" /><p className="mt-1 text-xs text-slate-600">{hint}</p></div>
}

function ToggleRow({ label, description, checked, onChange }: { label: string; description: string; checked: boolean; onChange: (v: boolean) => void }): JSX.Element {
  return <div className="flex items-start justify-between gap-4 rounded-3xl border border-white/10 bg-white/[0.035] p-4"><div><p className="text-sm text-slate-100">{label}</p><p className="mt-0.5 text-xs leading-5 text-slate-500">{description}</p></div><button role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className={`relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full transition focus:outline-none focus:ring-2 focus:ring-cyan-300/20 ${checked ? 'bg-cyan-400' : 'bg-slate-700'}`}><span className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow transition ${checked ? 'translate-x-5' : 'translate-x-0'}`} /></button></div>
}

function StatusBadge({ label, active, color }: { label: string; active: boolean; color: 'green' | 'amber' | 'red' }): JSX.Element {
  const colors = { green: 'bg-emerald-400/10 text-emerald-200 ring-emerald-300/20', amber: 'bg-amber-400/10 text-amber-200 ring-amber-300/20', red: 'bg-rose-400/10 text-rose-200 ring-rose-300/20' }
  return <span className={`rounded-full px-2.5 py-1 text-xs ring-1 ${colors[color]} ${active ? 'opacity-100' : 'opacity-40'}`}>{active ? '🟢' : '⚪'} {label}</span>
}

export default CollaborationVisibility
export type { VisibilitySettings }
