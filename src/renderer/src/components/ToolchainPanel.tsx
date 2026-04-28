import { useState, useEffect } from 'react'
import { useToast } from '../contexts/ToastContext'

interface Tool {
  id: string
  name: string
  description: string
  enabled: boolean
  category: string
}

interface SkillInfo {
  id: string
  name: string
  location: string
  enabled: boolean
}

const DEFAULT_TOOLS: Tool[] = [
  { id: 'web-search', name: '网络搜索', description: '实时搜索互联网内容', enabled: true, category: 'search' },
  { id: 'calculator', name: '计算器', description: '执行数学计算', enabled: true, category: 'utility' },
  { id: 'file-read', name: '文件读取', description: '读取本地文件内容', enabled: true, category: 'file' },
  { id: 'code-run', name: '代码执行', description: '运行 Python/JS 代码片段', enabled: false, category: 'execution' },
  { id: 'image-gen', name: '图片生成', description: '调用图片生成模型', enabled: true, category: 'media' },
  { id: 'weather', name: '天气查询', description: '获取天气预报', enabled: true, category: 'info' }
]

const DEFAULT_SKILLS: SkillInfo[] = [
  { id: 'github', name: 'GitHub', location: '~/AppData/Roaming/npm/node_modules/openclaw/skills/github', enabled: true },
  { id: 'weather', name: '天气', location: '~/AppData/Roaming/npm/node_modules/openclaw/skills/weather', enabled: true },
  { id: 'gh-issues', name: 'GH Issues', location: '~/AppData/Roaming/npm/node_modules/openclaw/skills/gh-issues', enabled: true },
  { id: 'desktop-control', name: '桌面控制', location: 'C:/home/node/.openclaw/workspace/skills/desktop-control', enabled: true },
  { id: 'taskflow', name: 'TaskFlow', location: '~/AppData/Roaming/npm/node_modules/openclaw/skills/taskflow', enabled: true },
  { id: 'healthcheck', name: '健康检查', location: '~/AppData/Roaming/npm/node_modules/openclaw/skills/healthcheck', enabled: false }
]

function ToolchainPanel(): JSX.Element {
  const { showToast } = useToast()
  const [tools, setTools] = useState<Tool[]>(DEFAULT_TOOLS)
  const [skills, setSkills] = useState<SkillInfo[]>(DEFAULT_SKILLS)
  const [activeTab, setActiveTab] = useState<'tools' | 'skills'>('tools')
  const [persistedAt, setPersistedAt] = useState<number>(0)

  useEffect(() => {
    window.electronAPI.settings.load()
      .then((settings) => {
        setTools(Array.isArray(settings.tools) && settings.tools.length > 0 ? settings.tools as Tool[] : DEFAULT_TOOLS)
        setSkills(Array.isArray(settings.skills) && settings.skills.length > 0 ? settings.skills as SkillInfo[] : DEFAULT_SKILLS)
        setPersistedAt(settings.updatedAt || 0)
      })
      .catch(() => {
        const savedTools = localStorage.getItem('openclaw_tools_config')
        const savedSkills = localStorage.getItem('openclaw_skills_config')
        if (savedTools) setTools(JSON.parse(savedTools))
        if (savedSkills) setSkills(JSON.parse(savedSkills))
      })
  }, [])

  const persist = (next: { tools?: Tool[]; skills?: SkillInfo[] }) => {
    window.electronAPI.settings.save(next).then((settings) => {
      setPersistedAt(settings.updatedAt)
      showToast({ title: '工具链偏好已保存', tone: 'success' })
    }).catch((err) => {
      if (next.tools) localStorage.setItem('openclaw_tools_config', JSON.stringify(next.tools))
      if (next.skills) localStorage.setItem('openclaw_skills_config', JSON.stringify(next.skills))
      showToast({ title: '工具链偏好保存失败，已回退到本地缓存', detail: err instanceof Error ? err.message : String(err), tone: 'warning' })
    })
  }

  const toggleTool = (id: string) => {
    setTools((prev) => {
      const updated = prev.map((t) => (t.id === id ? { ...t, enabled: !t.enabled } : t))
      persist({ tools: updated })
      return updated
    })
  }

  const toggleSkill = (id: string) => {
    setSkills((prev) => {
      const updated = prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
      persist({ skills: updated })
      return updated
    })
  }

  return (
    <div className="flex h-full flex-col p-5 text-slate-100">
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="text-xs uppercase tracking-[0.22em] text-cyan-300/70">Tool Matrix</div>
          <h2 className="mt-1 text-xl font-bold text-white">工具链矩阵</h2>
          <p className="mt-1 text-sm text-slate-500">管理本地工具、技能和中枢能力开关</p>
        </div>
        <div className="flex rounded-2xl border border-white/10 bg-slate-950/60 p-1">
          {(['tools', 'skills'] as const).map((tab) => (
            <button key={tab} onClick={() => setActiveTab(tab)} className={`rounded-xl px-4 py-2 text-sm transition ${activeTab === tab ? 'bg-cyan-400 text-slate-950' : 'text-slate-400 hover:text-white'}`}>
              {tab === 'tools' ? '工具插件' : '技能 Skill'}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {activeTab === 'tools' && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {tools.map((tool) => (
              <article key={tool.id} className={`rounded-3xl border p-4 transition ${tool.enabled ? 'border-cyan-300/20 bg-cyan-400/10' : 'border-white/10 bg-white/[0.03] opacity-70'}`}>
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div><div className="font-medium text-white">{tool.name}</div><div className="mt-1 text-xs text-slate-500">{tool.description}</div></div>
                  <span className="rounded-full bg-white/10 px-2 py-1 text-[11px] text-slate-300">{tool.category}</span>
                </div>
                <button onClick={() => toggleTool(tool.id)} className={`w-full rounded-2xl px-3 py-2 text-xs font-semibold transition ${tool.enabled ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300' : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'}`}>{tool.enabled ? '已启用' : '已禁用'}</button>
              </article>
            ))}
          </div>
        )}

        {activeTab === 'skills' && (
          <div className="space-y-3">
            {skills.map((skill) => (
              <article key={skill.id} className={`flex items-center justify-between gap-4 rounded-3xl border p-4 transition ${skill.enabled ? 'border-emerald-300/20 bg-emerald-400/10' : 'border-white/10 bg-white/[0.03] opacity-70'}`}>
                <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="font-medium text-white">{skill.name}</span><span className={`rounded-full px-2 py-0.5 text-xs ${skill.enabled ? 'bg-emerald-400/15 text-emerald-200' : 'bg-white/10 text-slate-500'}`}>{skill.enabled ? '已启用' : '已禁用'}</span></div><p className="mt-1 truncate text-xs text-slate-500">{skill.location}</p></div>
                <button onClick={() => toggleSkill(skill.id)} className={`rounded-2xl px-4 py-2 text-xs font-semibold transition ${skill.enabled ? 'bg-rose-400 text-slate-950 hover:bg-rose-300' : 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'}`}>{skill.enabled ? '禁用' : '启用'}</button>
              </article>
            ))}
          </div>
        )}
      </div>

      <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-xs text-slate-500">
        设置已持久化到 OpenClaw agent 配置缓存{persistedAt ? ` · ${new Date(persistedAt).toLocaleString('zh-CN')}` : ''}。当前为 Office 运行时偏好，不直接修改核心安全策略。
      </div>
    </div>
  )
}

export default ToolchainPanel
