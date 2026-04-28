import { useEffect, useState } from 'react'
import { connectGateway, type GatewayConnectResult } from '../lib/gateway'

interface GatewayStatusBadgeProps {
  compact?: boolean
}

function GatewayStatusBadge({ compact = false }: GatewayStatusBadgeProps): JSX.Element {
  const [status, setStatus] = useState<GatewayConnectResult | null>(null)
  const [lastUpdate, setLastUpdate] = useState<number>(0)

  const refresh = () => {
    connectGateway()
      .then((result) => {
        setStatus(result)
        setLastUpdate(Date.now())
      })
      .catch(() => {
        setStatus({ status: 'error', port: 18789, url: 'ws://127.0.0.1:18789', reachable: false })
        setLastUpdate(Date.now())
      })
  }

  useEffect(() => {
    const applyStatus = (result: GatewayConnectResult) => {
      setStatus(result)
      setLastUpdate(Date.now())
    }
    const offlineStatus: GatewayConnectResult = { status: 'error', port: 18789, url: 'ws://127.0.0.1:18789', reachable: false }
    const handleStatusEvent = (data: unknown) => {
      const payload = (data as { payload?: GatewayConnectResult }).payload ?? data as GatewayConnectResult
      applyStatus(payload)
    }
    const handleOfflineEvent = () => applyStatus(offlineStatus)
    refresh()
    window.electronAPI?.gateway?.onEvent?.('gateway.status', handleStatusEvent)
    window.electronAPI?.gateway?.onEvent?.('gateway.closed', handleOfflineEvent)
    window.electronAPI?.gateway?.onEvent?.('gateway.error', handleOfflineEvent)
    const intervalId = setInterval(refresh, 15000)
    return () => {
      clearInterval(intervalId)
      window.electronAPI?.gateway?.offEvent?.('gateway.status', handleStatusEvent)
      window.electronAPI?.gateway?.offEvent?.('gateway.closed', handleOfflineEvent)
      window.electronAPI?.gateway?.offEvent?.('gateway.error', handleOfflineEvent)
    }
  }, [])

  if (!status) {
    return <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-slate-400">检测中...</span>
  }

  if (compact) {
    return (
      <div className="flex items-center gap-1.5" title={status.reachable ? `已连接 ${status.url}` : 'Gateway 未连接'}>
        <span className={`h-2 w-2 rounded-full ${status.reachable ? 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.85)]' : 'bg-rose-400 shadow-[0_0_12px_rgba(251,113,133,0.65)]'}`} />
        {!status.reachable && <span className="text-xs text-slate-500">离线</span>}
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 rounded-full border border-white/10 bg-slate-950/45 px-3 py-1.5 shadow-lg shadow-black/20 backdrop-blur-xl">
      <span className={`h-2.5 w-2.5 rounded-full ${status.reachable ? 'animate-pulse bg-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.9)]' : 'bg-rose-400 shadow-[0_0_14px_rgba(251,113,133,0.7)]'}`} />
      <span className="text-xs font-medium text-slate-200">{status.reachable ? 'Gateway 在线' : 'Gateway 离线'}</span>
      {status.reachable && <span className="hidden text-xs text-slate-600 lg:inline">:{status.port}</span>}
      {!status.reachable && <button onClick={refresh} className="text-xs text-cyan-300 transition hover:text-cyan-100">重试</button>}
      {lastUpdate > 0 && <span className="hidden text-xs text-slate-700 xl:inline">{Math.round((Date.now() - lastUpdate) / 1000)}s</span>}
    </div>
  )
}

export default GatewayStatusBadge
