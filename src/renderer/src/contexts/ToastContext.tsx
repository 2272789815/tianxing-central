import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

type ToastTone = 'success' | 'error' | 'info' | 'warning'

interface Toast {
  id: string
  title: string
  detail?: string
  tone: ToastTone
  createdAt: number
}

interface ToastInput {
  title: string
  detail?: string
  tone?: ToastTone
}

interface ToastContextValue {
  showToast: (toast: ToastInput) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const toneClasses: Record<ToastTone, string> = {
  success: 'border-emerald-300/25 bg-emerald-400/12 text-emerald-50',
  error: 'border-rose-300/25 bg-rose-400/12 text-rose-50',
  info: 'border-cyan-300/25 bg-cyan-400/12 text-cyan-50',
  warning: 'border-amber-300/25 bg-amber-400/12 text-amber-50'
}

const toneIcon: Record<ToastTone, string> = {
  success: '✅',
  error: '⚠️',
  info: 'ℹ️',
  warning: '🟡'
}

function ToastProvider({ children }: { children: ReactNode }): JSX.Element {
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id))
  }, [])

  const showToast = useCallback((input: ToastInput) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const toast: Toast = {
      id,
      title: input.title,
      detail: input.detail,
      tone: input.tone || 'info',
      createdAt: Date.now()
    }
    setToasts((prev) => [toast, ...prev].slice(0, 5))
    window.setTimeout(() => dismiss(id), input.tone === 'error' ? 7000 : 4200)
  }, [dismiss])

  const value = useMemo(() => ({ showToast }), [showToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-5 top-20 z-[80] flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-3">
        {toasts.map((toast) => (
          <div key={toast.id} className={`pointer-events-auto overflow-hidden rounded-3xl border p-4 shadow-2xl shadow-black/35 backdrop-blur-xl ${toneClasses[toast.tone]}`}>
            <div className="flex items-start gap-3">
              <span className="mt-0.5 text-lg">{toneIcon[toast.tone]}</span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">{toast.title}</div>
                {toast.detail && <div className="mt-1 whitespace-pre-wrap text-xs leading-5 opacity-75">{toast.detail}</div>}
              </div>
              <button onClick={() => dismiss(toast.id)} className="rounded-full px-2 text-sm opacity-60 transition hover:bg-white/10 hover:opacity-100">×</button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function useToast(): ToastContextValue {
  const value = useContext(ToastContext)
  if (!value) {
    return { showToast: () => undefined }
  }
  return value
}

export { ToastProvider, useToast }
export type { ToastInput, ToastTone }
