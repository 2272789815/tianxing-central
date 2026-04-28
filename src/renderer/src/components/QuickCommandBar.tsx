import { useState, useEffect, useRef } from 'react'

interface QuickCommand {
  id: string
  title: string
  content: string
  category: string
}

const DEFAULT_COMMANDS: QuickCommand[] = [
  { id: '1', title: '代码审查', content: '请审查以下代码的质量、安全性和性能问题：', category: '编程' },
  { id: '2', title: '总结文档', content: '请用简洁的语言总结以下文档的主要内容：', category: '写作' },
  { id: '3', title: '翻译', content: '请将以下内容翻译成中文：', category: '翻译' },
  { id: '4', title: '解释代码', content: '请详细解释以下代码的工作原理：', category: '编程' }
]

interface QuickCommandBarProps {
  onClose: () => void
}

function QuickCommandBar({ onClose }: QuickCommandBarProps): JSX.Element {
  const [search, setSearch] = useState('')
  const [commands, setCommands] = useState(DEFAULT_COMMANDS)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  const filtered = commands.filter((c) => c.title.includes(search) || c.content.includes(search) || c.category.includes(search))

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/75 px-4 pt-24 backdrop-blur-xl" onClick={onClose}>
      <div className="w-full max-w-2xl overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950/90 shadow-2xl shadow-black/60" onClick={(e) => e.stopPropagation()}>
        <div className="border-b border-white/10 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <div className="text-xs uppercase tracking-[0.22em] text-cyan-300/70">Command Palette</div>
              <h2 className="mt-1 text-lg font-bold text-white">快捷指令</h2>
            </div>
            <button onClick={onClose} className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-slate-300 transition hover:bg-white/10 hover:text-white">Esc</button>
          </div>
          <input ref={inputRef} type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索快捷指令、场景或模板..." className="w-full rounded-2xl border border-white/10 bg-slate-900/70 px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-cyan-300/50 focus:ring-2 focus:ring-cyan-300/10" />
        </div>

        <div className="max-h-[26rem] overflow-y-auto p-3">
          {filtered.map((cmd) => (
            <button key={cmd.id} className="group flex w-full items-center gap-3 rounded-3xl border border-transparent px-3 py-3 text-left transition hover:border-cyan-300/20 hover:bg-cyan-400/10">
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-slate-300 ring-1 ring-white/10 group-hover:bg-cyan-300/15 group-hover:text-cyan-100">{cmd.category}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-white">{cmd.title}</p>
                <p className="mt-0.5 truncate text-sm text-slate-500">{cmd.content}</p>
              </div>
              <span className="text-xs text-slate-700 group-hover:text-cyan-300">Enter</span>
            </button>
          ))}
          {filtered.length === 0 && <div className="rounded-3xl border border-dashed border-white/10 p-10 text-center text-sm text-slate-600">未找到匹配的指令</div>}
        </div>

        <div className="flex items-center justify-between border-t border-white/10 px-4 py-3 text-xs text-slate-500">
          <span>Enter 选中 · Esc 关闭</span>
          <button onClick={() => setCommands([...commands, { id: String(Date.now()), title: '新指令', content: '', category: '自定义' }])} className="rounded-full bg-cyan-400/10 px-3 py-1.5 text-cyan-200 ring-1 ring-cyan-300/20 transition hover:bg-cyan-400/20">+ 新建</button>
        </div>
      </div>
    </div>
  )
}

export default QuickCommandBar
