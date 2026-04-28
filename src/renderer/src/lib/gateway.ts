export interface GatewayConnectResult {
  status: 'ok' | 'error'
  port: number
  url: string
  reachable: boolean
}

export interface GatewaySendResult {
  ok: boolean
  reply: string
  runId?: string
  status?: string
}

export async function connectGateway(): Promise<GatewayConnectResult> {
  return window.electronAPI.gateway.connect()
}

export async function sendGatewayMessage(message: {
  text: string
  model?: string
  sessionId?: string
}): Promise<GatewaySendResult> {
  return window.electronAPI.gateway.send(message)
}
