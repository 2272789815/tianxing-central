import { contextBridge, ipcRenderer } from 'electron'

const gatewayEvents = new Map<string, Set<(data: unknown) => void>>()

function dispatchGatewayEvent(data: unknown): void {
  const eventName = (data as { event?: string }).event
  if (eventName) gatewayEvents.get(eventName)?.forEach(cb => cb(data))
  gatewayEvents.get('*')?.forEach(cb => cb(data))
}

ipcRenderer.on('gateway:event', (_event, data) => {
  dispatchGatewayEvent(data)
})

ipcRenderer.on('gateway:status', (_event, data) => {
  dispatchGatewayEvent({ event: 'gateway.status', payload: data, ...data })
})

ipcRenderer.on('gateway:closed', (_event, data) => {
  dispatchGatewayEvent({ event: 'gateway.closed', payload: data, ...data })
})

ipcRenderer.on('gateway:error', (_event, data) => {
  dispatchGatewayEvent({ event: 'gateway.error', payload: data })
})

contextBridge.exposeInMainWorld('electronAPI', {
  gateway: {
    connect: () => ipcRenderer.invoke('gateway:connect'),
    send: (message: unknown) => ipcRenderer.invoke('gateway:send', message),
    onEvent: (eventName: string, callback: (data: unknown) => void) => {
      if (!gatewayEvents.has(eventName)) gatewayEvents.set(eventName, new Set())
      gatewayEvents.get(eventName)!.add(callback)
    },
    offEvent: (eventName: string, callback: (data: unknown) => void) => {
      gatewayEvents.get(eventName)?.delete(callback)
    }
  },
  models: {
    list: () => ipcRenderer.invoke('models:list'),
    diagnostics: (options?: { provider?: string }) => ipcRenderer.invoke('models:diagnostics', options),
    test: (target: string, timeout?: number) => ipcRenderer.invoke('models:test', target, timeout),
    testHistory: () => ipcRenderer.invoke('models:testHistory'),
    previewAdd: (input: unknown) => ipcRenderer.invoke('models:previewAdd', input),
    applyAdd: (input: unknown) => ipcRenderer.invoke('models:applyAdd', input)
  },
  fs: {
    list: (relativePath?: string) => ipcRenderer.invoke('fs:list', relativePath),
    listMemory: () => ipcRenderer.invoke('fs:listMemory'),
    readFile: (relativePath: string) => ipcRenderer.invoke('fs:readFile', relativePath),
    writeFile: (relativePath: string, content: string) => ipcRenderer.invoke('fs:writeFile', relativePath, content)
  },
  settings: {
    load: () => ipcRenderer.invoke('settings:load'),
    save: (next: unknown) => ipcRenderer.invoke('settings:save', next)
  },
  agents: {
    list: () => ipcRenderer.invoke('agents:list')
  },
  sessions: {
    list: () => ipcRenderer.invoke('sessions:list')
  },
  diagnostics: {
    get: () => ipcRenderer.invoke('diagnostics:get')
  },
  dialog: {
    openFile: (options?: { filters?: { name: string; extensions: string[] }[] }) =>
      ipcRenderer.invoke('dialog:openFile', options)
  },
  platform: process.platform
})
