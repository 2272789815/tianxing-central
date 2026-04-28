interface GatewayRunEvent {
  event?: unknown
  runId?: unknown
  status?: unknown
  content?: unknown
  reply?: unknown
  text?: unknown
  message?: unknown
  payload?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function asSafeString(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() ? value : undefined
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return undefined
}

function readNestedString(source: unknown, path: string[]): string | undefined {
  let current: unknown = source
  for (const key of path) {
    if (!isRecord(current)) return undefined
    current = current[key]
  }
  return asSafeString(current)
}

function contentPartsToText(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined
  const text = value
    .map((part) => {
      if (typeof part === 'string') return part
      if (!isRecord(part)) return ''
      return asSafeString(part.text) ?? asSafeString(part.content) ?? ''
    })
    .filter(Boolean)
    .join('\n')
    .trim()
  return text || undefined
}

function messageLikeToText(value: unknown): string | undefined {
  if (!isRecord(value)) return undefined
  return (
    asSafeString(value.content) ??
    asSafeString(value.text) ??
    contentPartsToText(value.content) ??
    contentPartsToText(value.parts)
  )
}

function getEventName(event: GatewayRunEvent): string | undefined {
  return asSafeString(event.event)
}

function getEventRunId(event: GatewayRunEvent): string | undefined {
  return asSafeString(event.runId) ?? readNestedString(event.payload, ['runId'])
}

function getEventStatus(event: GatewayRunEvent): string | undefined {
  return asSafeString(event.status) ?? readNestedString(event.payload, ['status'])
}

function getEventContent(event: GatewayRunEvent): string | undefined {
  return (
    asSafeString(event.content) ??
    asSafeString(event.reply) ??
    asSafeString(event.text) ??
    messageLikeToText(event.message) ??
    readNestedString(event.payload, ['content']) ??
    readNestedString(event.payload, ['reply']) ??
    readNestedString(event.payload, ['text']) ??
    readNestedString(event.payload, ['errorMessage']) ??
    (isRecord(event.payload) ? messageLikeToText(event.payload.message) : undefined)
  )
}

export function isFinalGatewayStatus(status?: string): boolean {
  const normalized = status?.toLowerCase()
  return normalized === 'completed' || normalized === 'complete' || normalized === 'done' || normalized === 'success' || normalized === 'succeeded' || normalized === 'finished' || normalized === 'finish' || normalized === 'stopped' || normalized === 'idle' || normalized === 'failed' || normalized === 'error' || normalized === 'cancelled' || normalized === 'canceled'
}

export function mergeGatewayStreamContent(previous: string, next: string): string {
  if (!previous) return next
  if (!next) return previous
  if (previous === next) return previous
  if (next.startsWith(previous)) return next
  if (previous.endsWith(next)) return previous
  return `${previous}${next}`
}

export function waitForGatewayRunReply(runId: string, onPartial?: (text: string) => void, timeoutMs = 240_000, idleMs = 5_000): Promise<string> {
  if (!window.electronAPI?.gateway?.onEvent) return Promise.resolve('')
  return new Promise((resolve, reject) => {
    let response = ''
    let settled = false
    let idleTimer: ReturnType<typeof setTimeout> | null = null
    const clearIdleTimer = () => {
      if (!idleTimer) return
      clearTimeout(idleTimer)
      idleTimer = null
    }
    const cleanup = () => {
      window.electronAPI?.gateway?.offEvent?.('*', handleEvent)
      clearTimeout(timer)
      clearIdleTimer()
    }
    const finish = (value: string) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(value.trim())
    }
    const fail = (err: Error) => {
      if (settled) return
      settled = true
      cleanup()
      reject(err)
    }
    const armIdleFinish = () => {
      clearIdleTimer()
      idleTimer = setTimeout(() => {
        if (response.trim()) finish(response)
      }, idleMs)
    }
    const timer = setTimeout(() => {
      if (response.trim()) finish(response)
      else fail(new Error(`等待模型回复超时（runId=${runId}）`))
    }, timeoutMs)
    const handleEvent = (data: unknown) => {
      try {
        const event = data as GatewayRunEvent
        const eventName = getEventName(event)
        if (eventName && !eventName.startsWith('chat')) return
        if (getEventRunId(event) !== runId) return
        const status = getEventStatus(event)
        const content = getEventContent(event)
        if (content) {
          response = mergeGatewayStreamContent(response, content)
          onPartial?.(response)
          armIdleFinish()
        }
        if (isFinalGatewayStatus(status)) finish(response)
      } catch (err) {
        fail(err instanceof Error ? err : new Error(String(err)))
      }
    }
    window.electronAPI.gateway.onEvent('*', handleEvent)
  })
}
