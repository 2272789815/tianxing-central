type View = 'workspace' | 'meeting' | 'models' | 'tasks' | 'memory' | 'settings' | 'history' | 'diagnostics' | 'checklist'

interface SidebarProps {
  currentView: View
  onViewChange: (view: View) => void
  gatewayStatus: 'connected' | 'disconnected'
}

function Sidebar({ currentView, onViewChange, gatewayStatus }: SidebarProps): JSX.Element {
  const navItems: { id: View; label: string; icon: string; description: string }[] = [
    { id: 'workspace', label: '智能体工作台', icon: '🧩', description: '协作与会诊' },
    { id: 'meeting', label: '会议室', icon: '🏛️', description: '多模型讨论' },
    { id: 'models', label: '模型健康', icon: '🧪', description: 'Provider 测试' },
    { id: 'tasks', label: '任务看板', icon: '📋', description: '任务驱动' },
    { id: 'memory', label: '记忆中心', icon: '🧠', description: '上下文资产' },
    { id: 'history', label: '历史导出', icon: '📤', description: '会话归档' },
    { id: 'diagnostics', label: '系统诊断', icon: '🩺', description: '健康状态' },
    { id: 'checklist', label: '手测清单', icon: '✅', description: '测试报告' },
    { id: 'settings', label: '设置', icon: '⚙️', description: '工具与策略' }
  ]

  return (
    <aside className="w-64 border-r border-white/10 bg-slate-950/70 p-4 shadow-2xl shadow-black/30 backdrop-blur-xl flex flex-col">
      <div className="mb-6 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-cyan-400/15 text-xl ring-1 ring-cyan-300/30">
            ◈
          </div>
          <div>
            <div className="text-sm font-semibold tracking-wide text-white">天行中枢系统</div>
            <div className="text-xs text-slate-500">Tianxing AI Command Hub</div>
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-2">
        {navItems.map((item) => {
          const active = currentView === item.id
          return (
            <button
              key={item.id}
              onClick={() => onViewChange(item.id)}
              className={`group w-full rounded-2xl px-3 py-3 text-left transition ${
                active
                  ? 'bg-cyan-400/15 text-cyan-100 ring-1 ring-cyan-300/30 shadow-[0_0_30px_rgba(34,211,238,0.08)]'
                  : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-100'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="text-lg">{item.icon}</span>
                <div className="min-w-0">
                  <div className="text-sm font-medium">{item.label}</div>
                  <div className="text-xs text-slate-500 group-hover:text-slate-400">{item.description}</div>
                </div>
              </div>
            </button>
          )
        })}
      </nav>

      <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
        <div className="flex items-center justify-between">
          <span className="text-xs uppercase tracking-[0.18em] text-slate-500">Gateway</span>
          <span className={`h-2.5 w-2.5 rounded-full ${gatewayStatus === 'connected' ? 'bg-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.8)]' : 'bg-rose-400'}`} />
        </div>
        <div className="mt-2 text-sm font-medium text-slate-200">
          {gatewayStatus === 'connected' ? '在线运行' : '离线 / 待连接'}
        </div>
        <div className="mt-1 text-xs text-slate-500">ws://127.0.0.1:18789</div>
      </div>
    </aside>
  )
}

export default Sidebar
