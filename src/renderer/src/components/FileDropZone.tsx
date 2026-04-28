import { useState, useCallback, useRef } from 'react'

interface DroppedFile {
  id: string
  name: string
  type: string
  size: number
  dataUrl?: string
  textContent?: string
}

interface FileDropZoneProps {
  onFilesDropped: (files: DroppedFile[]) => void
  children: React.ReactNode
  disabled?: boolean
}

function FileDropZone({ onFilesDropped, children, disabled }: FileDropZoneProps): JSX.Element {
  const [isDragOver, setIsDragOver] = useState(false)
  const [pendingFiles, setPendingFiles] = useState<DroppedFile[]>([])
  const dropRef = useRef<HTMLDivElement>(null)

  const fileToDataUrl = (file: File): Promise<string> => new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })

  const processFiles = useCallback(async (fileList: FileList): Promise<DroppedFile[]> => {
    const files: DroppedFile[] = []
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i]
      const dropped: DroppedFile = { id: `${Date.now()}-${i}`, name: file.name, type: file.type || 'application/octet-stream', size: file.size }
      if (file.type.startsWith('text/') || file.size < 1024 * 512) {
        try {
          if (file.type.startsWith('text/') || ['.md', '.txt', '.json'].some((ext) => file.name.endsWith(ext))) dropped.textContent = await file.text()
          else if (file.type.startsWith('image/')) dropped.dataUrl = await fileToDataUrl(file)
        } catch {}
      }
      files.push(dropped)
    }
    return files
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent) => { if (!disabled) { e.preventDefault(); e.stopPropagation(); setIsDragOver(true) } }, [disabled])
  const handleDragLeave = useCallback((e: React.DragEvent) => { if (!disabled) { e.preventDefault(); e.stopPropagation(); if (e.currentTarget === dropRef.current) setIsDragOver(false) } }, [disabled])
  const handleDrop = useCallback(async (e: React.DragEvent) => { if (!disabled) { e.preventDefault(); e.stopPropagation(); setIsDragOver(false); if (e.dataTransfer.files?.length) setPendingFiles(await processFiles(e.dataTransfer.files)) } }, [disabled, processFiles])
  const handleFileInput = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => { if (!disabled && e.target.files) { setPendingFiles(await processFiles(e.target.files)); e.target.value = '' } }, [disabled, processFiles])
  const confirmFiles = useCallback(() => { if (pendingFiles.length) { onFilesDropped(pendingFiles); setPendingFiles([]) } }, [pendingFiles, onFilesDropped])

  const formatSize = (bytes: number): string => bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  const getFileIcon = (file: DroppedFile): string => file.type.startsWith('image/') ? '🖼️' : file.type.startsWith('text/') ? '📄' : file.type === 'application/pdf' ? '📕' : '📎'

  return (
    <div ref={dropRef} className="relative h-full" onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
      {children}

      {isDragOver && !disabled && (
        <div className="absolute inset-0 z-50 flex items-center justify-center rounded-[2rem] border-2 border-dashed border-cyan-300/70 bg-cyan-400/15 shadow-[inset_0_0_80px_rgba(34,211,238,0.18)] backdrop-blur-sm pointer-events-none">
          <div className="text-center">
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-3xl bg-cyan-300/15 text-4xl ring-1 ring-cyan-200/30">📥</div>
            <p className="font-semibold text-cyan-100">释放文件，接入当前 Agent</p>
            <p className="mt-1 text-xs text-cyan-200/70">支持文本、图片和轻量附件预览</p>
          </div>
        </div>
      )}

      {pendingFiles.length > 0 && (
        <div className="absolute bottom-4 left-4 right-4 z-40 overflow-hidden rounded-[1.75rem] border border-white/10 bg-slate-950/90 shadow-2xl shadow-black/50 backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/10 bg-white/[0.04] px-4 py-3">
            <span className="text-sm font-medium text-slate-100">📎 已选择 {pendingFiles.length} 个文件</span>
            <div className="flex gap-2">
              <button onClick={() => setPendingFiles([])} className="rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-300 transition hover:bg-white/10">取消</button>
              <button onClick={confirmFiles} className="rounded-2xl bg-cyan-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300">发送给 Agent</button>
            </div>
          </div>

          <div className="flex max-h-48 gap-3 overflow-x-auto p-3">
            {pendingFiles.map((file) => (
              <div key={file.id} className="w-40 flex-shrink-0 rounded-3xl border border-white/10 bg-white/[0.04] p-2">
                {file.type.startsWith('image/') && file.dataUrl ? (
                  <div className="mb-2 flex h-24 w-full items-center justify-center overflow-hidden rounded-2xl bg-slate-900/70"><img src={file.dataUrl} alt={file.name} className="h-full w-full object-contain" /></div>
                ) : (
                  <div className="mb-2 flex h-24 w-full items-center justify-center rounded-2xl bg-slate-900/70 text-3xl">{getFileIcon(file)}</div>
                )}
                <p className="truncate text-xs text-slate-200" title={file.name}>{file.name}</p>
                <p className="mt-0.5 text-xs text-slate-600">{formatSize(file.size)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      <input type="file" multiple className="hidden" id="file-upload-input" onChange={handleFileInput} disabled={disabled} />
    </div>
  )
}

export default FileDropZone
export type { DroppedFile }
