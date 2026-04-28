import { useEffect, useMemo, useState } from 'react'
import { useToast } from '../contexts/ToastContext'

type TestStatus = 'pending' | 'pass' | 'fail'

interface TestCase {
  id: string
  title: string
  description: string
  area: string
  status: TestStatus
  note: string
}

const DEFAULT_TESTS: TestCase[] = [
  { id: 'diagnostics', title: '系统诊断页', description: '打开系统诊断，确认 Gateway、模型、Agent、Session、路径信息可见。', area: '系统', status: 'pending', note: '' },
  { id: 'agent-save', title: 'Agent 注册表保存', description: '进入设置 → 智能体，新增/编辑 Agent，保存后返回工作台确认生效。', area: 'Agent', status: 'pending', note: '' },
  { id: 'model-compare', title: '多模型会诊', description: '点击顶部“对比”，选择至少两个 Agent，输入问题并确认每列能发起请求。', area: '模型', status: 'pending', note: '' },
  { id: 'memory-read', title: '记忆中心读取', description: '进入记忆中心，选择 MEMORY.md 或 memory/*.md，确认内容可预览。', area: '记忆', status: 'pending', note: '' },
  { id: 'memory-write', title: '记忆中心写入', description: '编辑一个测试文件或安全内容，保存后重新打开确认内容保留。', area: '记忆', status: 'pending', note: '' },
  { id: 'chat-save', title: '聊天快照保存', description: '进入任一 Agent 会话发送消息，确认无保存失败 toast。', area: '会话', status: 'pending', note: '' },
  { id: 'history-export', title: '历史导出', description: '进入历史导出，确认刚才会话出现，并能导出 Markdown/TXT。', area: '会话', status: 'pending', note: '' },
  { id: 'toolchain-save', title: '工具链偏好保存', description: '进入设置 → 工具链，切换一个工具/技能，确认出现保存成功 toast。', area: '设置', status: 'pending', note: '' },
  { id: 'visibility-save', title: '协作可见性保存', description: '进入设置 → 协作可见性，切换预设或开关，确认出现保存成功 toast。', area: '设置', status: 'pending', note: '' },
  { id: 'file-drop', title: '文件拖拽上传', description: '在聊天页拖入小文本/图片，确认浮层预览和发送按钮显示正常。', area: '附件', status: 'pending', note: '' },
  { id: 'toast-errors', title: '错误提示可见', description: '断网/关 Gateway 或触发读取失败时，确认右上角 Toast 能说明问题。', area: '反馈', status: 'pending', note: '' }
]

const statusStyle: Record<TestStatus, string> = {
  pending: 'border-white/10 bg-white/[0.035] text-slate-400',
  pass: 'border-emerald-300/20 bg-emerald-400/10 text-emerald-100',
  fail: 'border-rose-300/20 bg-rose-400/10 text-rose-100'
}

const statusLabel: Record<TestStatus, string> = {
  pending: '待测',
  pass: '通过',
  fail: '失败'
}

function TestChecklistView(): JSX.Element {
  const { showToast } = useToast()
  const [tests, setTests] = useState<TestCase[]>(DEFAULT_TESTS)

  useEffect(() => {
    const stored = localStorage.getItem('tianxing_test_checklist')
    if (!stored) return
    try {
      setTests(JSON.parse(stored))
    } catch {}
  }, [])

  useEffect(() => {
    localStorage.setItem('tianxing_test_checklist', JSON.stringify(tests))
  }, [tests])

  const stats = useMemo(() => {
    const pass = tests.filter((item) => item.status === 'pass').length
    const fail = tests.filter((item) => item.status === 'fail').length
    const pending = tests.length - pass - fail
    return { pass, fail, pending, total: tests.length, percent: Math.round((pass / tests.length) * 100) }
  }, [tests])

  const setStatus = (id: string, status: TestStatus) => {
    setTests((prev) => prev.map((item) => item.id === id ? { ...item, status } : item))
  }

  const updateNote = (id: string, note: string) => {
    setTests((prev) => prev.map((item) => item.id === id ? { ...item, note } : item))
  }

  const reset = () => {
    setTests(DEFAULT_TESTS)
    showToast({ title: '手测清单已重置', tone: 'info' })
  }

  const exportReport = () => {
    const lines = [
      '# 天行中枢系统手测报告',
      '',
      `导出时间: ${new Date().toLocaleString('zh-CN')}`,
      `通过率: ${stats.percent}% (${stats.pass}/${stats.total})`,
      `失败: ${stats.fail}`,
      `待测: ${stats.pending}`,
      '',
      '---',
      '',
      ...tests.flatMap((item) => [
        `## ${statusLabel[item.status]} · ${item.title}`,
        '',
        `- 区域: ${item.area}`,
        `- 说明: ${item.description}`,
        `- 备注: ${item.note || '无'}`,
        ''
      ])
    ].join('\n')

    const blob = new Blob([lines], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `tianxing-test-report-${new Date().toISOString().slice(0, 10)}.md`
    a.click()
    URL.revokeObjectURL(url)
    showToast({ title: '手测报告已导出', tone: 'success' })
  }

  return (
    <div className="flex h-full flex-col overflow-hidden p-6 text-slate-100">
      <header className="mb-5 rounded-[2rem] border border-white/10 bg-slate-950/55 p-5 shadow-2xl shadow-black/25 backdrop-blur-xl">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <div className="text-xs uppercase tracking-[0.25em] text-cyan-300/70">Manual QA</div>
            <h2 className="mt-2 text-2xl font-bold text-white">手测清单</h2>
            <p className="mt-1 text-sm text-slate-500">逐项验证天行中枢系统核心功能，记录失败备注并导出测试报告。</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={reset} className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-slate-300 transition hover:bg-white/10">重置</button>
            <button onClick={exportReport} className="rounded-2xl bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300">导出报告</button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-3xl border border-white/10 bg-white/[0.035] p-4"><div className="text-xs text-slate-500">通过率</div><div className="mt-1 text-2xl font-bold text-cyan-100">{stats.percent}%</div></div>
          <div className="rounded-3xl border border-emerald-300/20 bg-emerald-400/10 p-4"><div className="text-xs text-emerald-200/70">通过</div><div className="mt-1 text-2xl font-bold text-emerald-100">{stats.pass}</div></div>
          <div className="rounded-3xl border border-rose-300/20 bg-rose-400/10 p-4"><div className="text-xs text-rose-200/70">失败</div><div className="mt-1 text-2xl font-bold text-rose-100">{stats.fail}</div></div>
          <div className="rounded-3xl border border-white/10 bg-white/[0.035] p-4"><div className="text-xs text-slate-500">待测</div><div className="mt-1 text-2xl font-bold text-slate-200">{stats.pending}</div></div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto space-y-3 pr-1">
        {tests.map((item) => (
          <article key={item.id} className={`rounded-3xl border p-4 ${statusStyle[item.status]}`}>
            <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-slate-200 ring-1 ring-white/10">{item.area}</span>
                  <span className="rounded-full bg-slate-950/45 px-2.5 py-1 text-xs">{statusLabel[item.status]}</span>
                </div>
                <h3 className="mt-3 text-base font-semibold text-white">{item.title}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-400">{item.description}</p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setStatus(item.id, 'pending')} className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-300 hover:bg-white/10">待测</button>
                <button onClick={() => setStatus(item.id, 'pass')} className="rounded-2xl bg-emerald-400 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-300">通过</button>
                <button onClick={() => setStatus(item.id, 'fail')} className="rounded-2xl bg-rose-400 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-rose-300">失败</button>
              </div>
            </div>
            <textarea value={item.note} onChange={(e) => updateNote(item.id, e.target.value)} rows={2} placeholder="备注：失败现象、截图说明、复现步骤..." className="mt-3 w-full resize-none rounded-2xl border border-white/10 bg-slate-950/55 px-3 py-2 text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-300/50" />
          </article>
        ))}
      </div>
    </div>
  )
}

export default TestChecklistView
