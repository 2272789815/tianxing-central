import { useState, useEffect } from 'react'
import type { AgentProfile } from '../lib/agents'
import { useToast } from '../contexts/ToastContext'

interface MemoryBrowserProps {
  activeAgent?: AgentProfile | null
}

interface MemoryFile {
  name: string
  path: string
  content?: string
}

function MemoryBrowser({ activeAgent }: MemoryBrowserProps): JSX.Element {
  const { showToast } = useToast()
  const [memoryFiles, setMemoryFiles] = useState<MemoryFile[]>([])
  const [selectedFile, setSelectedFile] = useState<MemoryFile | null>(null)
  const [fileContent, setFileContent] = useState<string>('')
  const [isEditing, setIsEditing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    setError(null)

    if (activeAgent && window.electronAPI?.fs) {
      window.electronAPI.fs.listMemory().then((files) => {
        setMemoryFiles(files.filter((file) => file.kind === 'file').map((file) => ({ name: file.name, path: file.path })))
        setLoading(false)
      }).catch((err) => {
        showToast({ title: '记忆文件列表读取失败', detail: err instanceof Error ? err.message : String(err), tone: 'warning' })
        setMemoryFiles([
          { name: 'MEMORY.md', path: 'memory/MEMORY.md' },
          { name: '2026-04-25.md', path: 'memory/2026-04-25.md' },
          { name: '2026-04-24.md', path: 'memory/2026-04-24.md' }
        ])
        setLoading(false)
      })
    } else {
      setMemoryFiles([
        { name: 'MEMORY.md', path: 'memory/MEMORY.md' },
        { name: '2026-04-25.md', path: 'memory/2026-04-25.md' },
        { name: '2026-04-24.md', path: 'memory/2026-04-24.md' }
      ])
      setLoading(false)
    }
  }, [activeAgent])

  const handleFileSelect = async (file: MemoryFile) => {
    setSelectedFile(file)
    setIsEditing(false)

    if (window.electronAPI?.fs) {
      try {
        const content = await window.electronAPI.fs.readFile(file.path)
        setFileContent(content)
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err)
        setFileContent(`[无法读取文件: ${file.path}]\n\n${detail}`)
        showToast({ title: '记忆文件读取失败', detail: file.path, tone: 'error' })
      }
    } else {
      setFileContent(`[预览模式] 当前版本未开放直接文件读取。\n\n路径: ${file.path}\n\n可在后续版本接入 Gateway 文件 API 后编辑。`)
    }
  }

  const handleSave = () => {
    if (!selectedFile || !window.electronAPI?.fs) return
    window.electronAPI.fs.writeFile(selectedFile.path, fileContent)
      .then(() => {
        setIsEditing(false)
        showToast({ title: '记忆文件已保存', detail: selectedFile.path, tone: 'success' })
      })
      .catch((err) => {
        const detail = err instanceof Error ? err.message : String(err)
        setError(`保存失败：${detail}`)
        showToast({ title: '记忆文件保存失败', detail, tone: 'error' })
      })
  }

  return (
    <div className="grid h-full grid-cols-[320px_1fr] gap-5 p-6 text-slate-100">
      <aside className="flex min-h-0 flex-col overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950/55 shadow-2xl shadow-black/25 backdrop-blur-xl">
        <div className="border-b border-white/10 p-5">
          <div className="text-xs uppercase tracking-[0.24em] text-cyan-300/70">Memory Vault</div>
          <h2 className="mt-2 text-xl font-bold text-white">记忆中心</h2>
          <p className="mt-1 text-sm text-slate-500">
            {activeAgent ? `${activeAgent.name} · ${activeAgent.role}` : '未选择 Agent · 预览模式'}
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {loading && <div className="rounded-2xl bg-white/[0.04] p-3 text-sm text-slate-400">加载中...</div>}
          {!loading && memoryFiles.length === 0 && <div className="rounded-2xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-600">暂无记忆文件</div>}
          <div className="space-y-2">
            {memoryFiles.map((file) => (
              <button
                key={file.path}
                onClick={() => void handleFileSelect(file)}
                className={`w-full rounded-2xl p-3 text-left transition ${
                  selectedFile?.path === file.path
                    ? 'bg-cyan-400/10 text-cyan-100 ring-1 ring-cyan-300/25'
                    : 'bg-white/[0.03] text-slate-400 hover:bg-white/[0.07] hover:text-slate-100'
                }`}
              >
                <div className="truncate text-sm font-medium">{file.name}</div>
                <div className="mt-1 truncate text-xs text-slate-600">{file.path}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-white/10 p-3">
          <button onClick={() => { setSelectedFile(null); setFileContent('') }} className="w-full rounded-2xl border border-white/10 bg-white/[0.04] py-2 text-xs text-slate-400 transition hover:bg-white/10 hover:text-white">
            清空选择
          </button>
        </div>
      </aside>

      <main className="min-h-0 overflow-hidden rounded-[2rem] border border-white/10 bg-slate-950/45 shadow-2xl shadow-black/25 backdrop-blur-xl">
        {error && <div className="border-b border-rose-300/20 bg-rose-400/10 p-3 text-sm text-rose-100">{error}</div>}

        {!selectedFile ? (
          <div className="flex h-full items-center justify-center p-8 text-center">
            <div>
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-cyan-400/10 text-3xl ring-1 ring-cyan-300/20">🧠</div>
              <h3 className="text-lg font-semibold text-white">选择一份记忆文件</h3>
              <p className="mt-2 max-w-md text-sm text-slate-500">在左侧选择 MEMORY 或日记文件，查看中枢系统的上下文资产。</p>
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <div className="text-sm font-semibold text-white">{selectedFile.name}</div>
                <div className="mt-1 text-xs text-slate-500">{selectedFile.path}{isEditing ? ' · 编辑模式' : ''}</div>
              </div>
              <div className="flex items-center gap-2">
                {!isEditing && window.electronAPI?.fs && <button onClick={() => setIsEditing(true)} className="rounded-2xl bg-cyan-400 px-3 py-2 text-xs font-semibold text-slate-950">编辑</button>}
                {isEditing && (
                  <>
                    <button onClick={() => { setIsEditing(false); void handleFileSelect(selectedFile) }} className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-slate-200">取消</button>
                    <button onClick={handleSave} className="rounded-2xl bg-emerald-400 px-3 py-2 text-xs font-semibold text-slate-950">保存</button>
                  </>
                )}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {isEditing ? (
                <textarea value={fileContent} onChange={(e) => setFileContent(e.target.value)} className="h-full w-full resize-none rounded-3xl border border-white/10 bg-slate-950/70 p-4 font-mono text-sm text-slate-200 outline-none focus:border-cyan-300/50" placeholder="输入记忆内容..." />
              ) : (
                <pre className="min-h-full whitespace-pre-wrap rounded-3xl border border-white/10 bg-slate-950/55 p-5 font-mono text-sm leading-6 text-slate-300">{fileContent || '[空文件]'}</pre>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

export default MemoryBrowser
