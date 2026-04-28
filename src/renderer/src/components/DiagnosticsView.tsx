import { useEffect, useState } from 'react'
import { useModelCatalog } from '../contexts/ModelCatalogContext'
import GatewayStatusBadge from './GatewayStatusBadge'
import { useToast } from '../contexts/ToastContext'

interface DiagnosticItemProps {
  label: string
  value: string | number | boolean
  tone?: 'normal' | 'good' | 'warn'
}

function DiagnosticItem({ label, value, tone = 'normal' }: DiagnosticItemProps): JSX.Element {
  const color = tone === 'good' ? 'text-emerald-200' : tone === 'warn' ? 'text-amber-200' : 'text-slate-200'
  return (
    <div className="rounded-3xl border border-white/10 bg-white/[0.035] p-4">
      <div className="text-xs uppercase tracking-[0.16em] text-slate-600">{label}</div>
      <div className={`mt-2 break-all text-sm font-medium ${color}`}>{String(value)}</div>
    </div>
  )
}

function DiagnosticsView(): JSX.Element {
  const { catalog } = useModelCatalog()
  const { showToast } = useToast()
  const [diagnostics, setDiagnostics] = useState<Awaited<ReturnType<typeof window.electronAPI.diagnostics.get>> | null>(null)
  const [loading, setLoading] = useState(false)

  const load = () => {
    setLoading(true)
    window.electronAPI.diagnostics.get()
      .then(setDiagnostics)
      .catch((err) => showToast({ title: '诊断信息读取失败', detail: err instanceof Error ? err.message : String(err), tone: 'error' }))
      .finally(() => setLoading(false))
  }

  useEffect(() => load(), [])

  const copyReport = () => {
    if (!diagnostics) return
    const report = [
      '# 天行中枢系统诊断报告',
      '',
      `时间: ${new Date(diagnostics.updatedAt).toLocaleString('zh-CN')}`,
      `Gateway: ${diagnostics.gateway.connected ? 'connected' : 'disconnected'} (${diagnostics.gateway.url})`,
      `模型: ${diagnostics.model.primary} / ${diagnostics.model.source}`,
      `数量: models=${diagnostics.counts.models}, agents=${diagnostics.counts.agents}, sessions=${diagnostics.counts.sessions}, memory=${diagnostics.counts.memoryFiles}`,
      `Session 列表来源: ${diagnostics.capabilities.sessionList}`,
      `工具策略来源: ${diagnostics.capabilities.toolPolicy}`,
      `工具策略备注: ${diagnostics.toolPolicy.note}`,
      `OpenClaw Home: ${diagnostics.paths.openclawHome}`,
      `Workspace: ${diagnostics.paths.workspaceRoot}`,
      `Settings: ${diagnostics.paths.settingsPath} (${diagnostics.paths.settingsExists ? 'exists' : 'missing'})`,
      '',
      '验证命令:',
      'npm run lint',
      'npm run verify'
    ].join('\n')
    navigator.clipboard.writeText(report).then(() => showToast({ title: '诊断报告已复制', tone: 'success' })).catch(() => showToast({ title: '复制失败', tone: 'error' }))
  }

  return (
    <div className="flex h-full flex-col overflow-hidden p-6 text-slate-100">
      <header className="mb-5 rounded-[2rem] border border-white/10 bg-slate-950/55 p-5 shadow-2xl shadow-black/25 backdrop-blur-xl">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <div className="text-xs uppercase tracking-[0.25em] text-cyan-300/70">System Diagnostics</div>
            <h2 className="mt-2 text-2xl font-bold text-white">系统诊断</h2>
            <p className="mt-1 text-sm text-slate-500">集中查看 Gateway、模型、Agent、Session、配置路径和自动化检查入口。</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <GatewayStatusBadge />
            <button onClick={load} disabled={loading} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-slate-300 transition hover:bg-white/10 disabled:opacity-50">{loading ? '刷新中...' : '刷新诊断'}</button>
            <button onClick={copyReport} disabled={!diagnostics} className="rounded-2xl bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50">复制报告</button>
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto space-y-5">
        {!diagnostics ? (
          <div className="rounded-[2rem] border border-dashed border-white/10 p-12 text-center text-slate-600">{loading ? '读取诊断信息中...' : '暂无诊断信息'}</div>
        ) : (
          <>
            <section>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">运行状态</h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                <DiagnosticItem label="Gateway" value={diagnostics.gateway.connected ? '在线' : '离线'} tone={diagnostics.gateway.connected ? 'good' : 'warn'} />
                <DiagnosticItem label="Gateway URL" value={diagnostics.gateway.url} />
                <DiagnosticItem label="模型来源" value={diagnostics.model.source} />
                <DiagnosticItem label="主模型" value={diagnostics.model.primary} />
              </div>
            </section>

            <section>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">资源计数</h3>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <DiagnosticItem label="模型" value={diagnostics.counts.models} tone={diagnostics.counts.models > 0 ? 'good' : 'warn'} />
                <DiagnosticItem label="Agent" value={diagnostics.counts.agents} tone={diagnostics.counts.agents > 0 ? 'good' : 'warn'} />
                <DiagnosticItem label="Session" value={diagnostics.counts.sessions} />
                <DiagnosticItem label="工具" value={diagnostics.counts.tools} />
                <DiagnosticItem label="技能" value={diagnostics.counts.skills} />
                <DiagnosticItem label="记忆文件" value={diagnostics.counts.memoryFiles} tone={diagnostics.counts.memoryFiles > 0 ? 'good' : 'warn'} />
              </div>
            </section>

            <section>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">能力边界</h3>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                <DiagnosticItem label="Session 列表来源" value={diagnostics.capabilities.sessionList === 'gateway' ? 'Gateway API' : 'Office 缓存'} tone={diagnostics.capabilities.sessionList === 'gateway' ? 'good' : 'warn'} />
                <DiagnosticItem label="工具策略来源" value={diagnostics.capabilities.toolPolicy === 'core-config' ? 'OpenClaw 核心配置' : 'Office 偏好'} tone={diagnostics.capabilities.toolPolicy === 'core-config' ? 'good' : 'warn'} />
                <DiagnosticItem label="Office 工具偏好" value={diagnostics.toolPolicy.officeTools} />
                <DiagnosticItem label="Office 技能偏好" value={diagnostics.toolPolicy.officeSkills} />
              </div>
              <div className="mt-3 rounded-3xl border border-amber-300/20 bg-amber-400/10 p-4 text-sm leading-6 text-amber-100">
                {diagnostics.toolPolicy.note}
              </div>
            </section>

            <section>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">路径与配置</h3>
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                <DiagnosticItem label="OpenClaw Home" value={diagnostics.paths.openclawHome} />
                <DiagnosticItem label="Workspace" value={diagnostics.paths.workspaceRoot} />
                <DiagnosticItem label="Office Settings" value={diagnostics.paths.settingsPath} />
                <DiagnosticItem label="Settings 文件" value={diagnostics.paths.settingsExists ? '存在' : '尚未创建'} tone={diagnostics.paths.settingsExists ? 'good' : 'warn'} />
              </div>
            </section>

            <section className="rounded-[2rem] border border-white/10 bg-slate-950/45 p-5">
              <h3 className="text-sm font-semibold text-white">自动化检查</h3>
              <p className="mt-1 text-sm text-slate-500">手测前建议在项目目录运行以下命令：</p>
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                <code className="rounded-2xl border border-white/10 bg-slate-950/70 p-4 text-sm text-cyan-200">npm run lint</code>
                <code className="rounded-2xl border border-white/10 bg-slate-950/70 p-4 text-sm text-cyan-200">npm run verify</code>
              </div>
              <p className="mt-4 text-xs text-slate-600">当前渲染层模型目录：{catalog.models.length} 个，Provider source: {catalog.source}</p>
            </section>
          </>
        )}
      </div>
    </div>
  )
}

export default DiagnosticsView
