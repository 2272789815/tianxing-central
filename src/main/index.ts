import { app, shell, BrowserWindow, ipcMain, Tray, Menu, globalShortcut, nativeImage, dialog } from 'electron'
import { join, basename, normalize, dirname } from 'path'
import { spawn } from 'child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync, statSync, copyFileSync } from 'fs'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import WebSocket from 'ws'
import { homedir } from 'os'

// ── Gateway Config ──────────────────────────────────────────────────────────
const FALLBACK_GATEWAY_TOKEN = process.env['OPENCLAW_GATEWAY_TOKEN'] || ''
const FALLBACK_GATEWAY_PORT = Number(process.env['OPENCLAW_GATEWAY_PORT'] || 18789)
const GATEWAY_PROTOCOL = 3
const APP_CLIENT_ID = 'openclaw-tui' // treated as operator UI without browser-origin enforcement

function readGatewayRuntimeConfig(): { token: string; port: number; url: string } {
  try {
    const configPath = join(homedir(), '.openclaw', 'openclaw.json')
    const cfg = JSON.parse(readFileSync(configPath, 'utf8'))
    const token = typeof cfg?.gateway?.auth?.token === 'string' && cfg.gateway.auth.token.trim()
      ? cfg.gateway.auth.token.trim()
      : FALLBACK_GATEWAY_TOKEN
    const port = typeof cfg?.gateway?.port === 'number' && Number.isFinite(cfg.gateway.port)
      ? cfg.gateway.port
      : FALLBACK_GATEWAY_PORT
    return { token, port, url: `ws://127.0.0.1:${port}` }
  } catch (err) {
    console.warn('[Gateway] Failed to read OpenClaw config, using fallback gateway settings:', err)
    return { token: FALLBACK_GATEWAY_TOKEN, port: FALLBACK_GATEWAY_PORT, url: `ws://127.0.0.1:${FALLBACK_GATEWAY_PORT}` }
  }
}

const gatewayConfig = readGatewayRuntimeConfig()
const GATEWAY_TOKEN = gatewayConfig.token
const GATEWAY_PORT = gatewayConfig.port
const GATEWAY_URL = gatewayConfig.url

// ── State ────────────────────────────────────────────────────────────────────
let gatewayWs: WebSocket | null = null
let gatewayNonce: string | null = null
let gatewayConnectRequestId: string | null = null
let gatewayConnected = false
let gatewayReconnectTimer: ReturnType<typeof setTimeout> | null = null
let gatewayReconnectDelayMs = 1000
let gatewayConnectionSeq = 0
let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let pendingRequests = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void; timeout: ReturnType<typeof setTimeout> }>()
const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
  })
}

// ── Window ───────────────────────────────────────────────────────────────────
function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    autoHideMenuBar: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow!.show())

  mainWindow.on('close', (e) => {
    if (mainWindow && !app.isQuitting) {
      e.preventDefault()
      mainWindow!.hide()
    }
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// ── Tray ─────────────────────────────────────────────────────────────────────
function createTray(): void {
  const iconDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAABHNCSVQICAgIfAhkiAAAAAlwSFlzAAAAdgAAAHYBTnsmCAAAABl0RVh0U29mdHdhcmUAd3d3Lmlua3NjYXBlLm9yZ5vuPBoAAAFSSURBVDiNpZMxTsNAEEXfbOzYCQNHUFAQigIKGgoaGhoKbsAFuAEH4ALcgI6ChoaChoZQBVAQcICQkBYF2WN2drZ3YCFpoy97Z3/3zW5nEEII8TMEYAhMgeSN3xC4BK7/kPeBR2ABjICL3/oRMAeWwByo/RB/D6yABTAB5kDtH74BZsAYmAANoP0H3wAzYASMgbp//BaYAyNgBNT/4BtgBoyAEdD4g2+AhW/7/z7YAE0/wI3v+y9g6dv+e2ANzH1B6z/+L2Du2/4DYO5b/3tgDiz8AK1/+rew9G3/PTADln6A9h/8CFj5AfbAPdDyg+yAW+/3b4Gl7/s3wNq3/WNg5QfYew/s/LZ/DSz94F//x4+BtR9g7wPs/Y/0BdiHIPsQZB+C7EOQfQiyD0H2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg+BEH2Icg'
  const icon = nativeImage.createFromDataURL(iconDataUrl)
  tray = new Tray(icon)

  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '显示 天行中枢系统', click: () => { mainWindow?.show(); mainWindow?.focus() } },
    { label: '新建会话', click: () => { mainWindow?.show(); mainWindow?.webContents.send('tray:new-session') } },
    { type: 'separator' },
    { label: '退出', click: () => { if (mainWindow) { mainWindow.webContents.session.destroy() }; app.isQuitting = true; app.quit() } }
  ]))
  tray.setToolTip('天行中枢系统')
  tray.on('double-click', () => { mainWindow?.show(); mainWindow?.focus() })
}

// ── Global Shortcut ───────────────────────────────────────────────────────────
function registerGlobalShortcuts(): void {
  const ret = globalShortcut.register('CommandOrControl+Shift+O', () => {
    if (mainWindow.isVisible()) mainWindow.focus()
    else mainWindow.show()
  })
  if (!ret) console.log('[天行中枢系统] Global shortcut registration failed')
}

// ── Gateway WebSocket handshake ────────────────────────────────────────────────
function gatewaySend(obj: unknown): void {
  if (gatewayWs && gatewayWs.readyState === WebSocket.OPEN) {
    gatewayWs.send(JSON.stringify(obj))
  }
}

function sendConnectRequest(): void {
  if (!gatewayNonce) return
  const id = randomId()
  gatewayConnectRequestId = id
  const params = {
    minProtocol: GATEWAY_PROTOCOL,
    maxProtocol: GATEWAY_PROTOCOL,
    client: {
      id: APP_CLIENT_ID,
      displayName: '天行中枢系统',
      version: '1.0.0',
      platform: process.platform,
      deviceFamily: 'desktop',
      mode: 'ui',
      instanceId: randomId()
    },
    caps: [],
    auth: { token: GATEWAY_TOKEN },
    role: 'operator',
    scopes: ['operator.admin'],
    device: undefined
  }
  gatewaySend({ type: 'req', id, method: 'connect', params })
}

function handleGatewayMessage(raw: string): void {
  let msg: any
  try { msg = JSON.parse(raw) } catch { return }

  if (msg.type === 'event' && msg.event === 'connect.challenge') {
    gatewayNonce = msg.payload?.nonce ?? null
    console.log('[Gateway] Got challenge, nonce:', gatewayNonce)
    sendConnectRequest()
    return
  }

  if (msg.type === 'res' && msg.id) {
    if (msg.id === gatewayConnectRequestId) {
      gatewayConnectRequestId = null
      if (msg.ok) {
        gatewayConnected = true
        gatewayReconnectDelayMs = 1000
        console.log('[Gateway] Connected and authenticated')
      } else {
        gatewayConnected = false
        console.warn('[Gateway] Connect rejected:', msg.error?.message ?? msg.error)
      }
      emitGatewayStatus()
      return
    }
    const pending = pendingRequests.get(msg.id)
    if (pending) {
      clearTimeout(pending.timeout)
      pendingRequests.delete(msg.id)
      if (msg.ok) pending.resolve(msg.payload)
      else pending.reject(new Error(msg.error?.message ?? 'gateway error'))
    }
    return
  }

  if (msg.type === 'event') {
    console.log('[Gateway] Event:', msg.event)
    mainWindow?.webContents.send('gateway:event', msg)
  }
}

function emitGatewayStatus(): void {
  mainWindow?.webContents.send('gateway:status', checkGatewayStatus())
}

function clearGatewayReconnectTimer(): void {
  if (gatewayReconnectTimer) {
    clearTimeout(gatewayReconnectTimer)
    gatewayReconnectTimer = null
  }
}

function scheduleGatewayReconnect(reason = 'disconnected'): void {
  if (app.isQuitting || gatewayReconnectTimer) return
  const delay = gatewayReconnectDelayMs
  console.log(`[Gateway] Reconnect scheduled in ${delay}ms (${reason})`)
  gatewayReconnectTimer = setTimeout(() => {
    gatewayReconnectTimer = null
    connectGateway({ force: true, reason: 'auto-reconnect' })
  }, delay)
  gatewayReconnectDelayMs = Math.min(gatewayReconnectDelayMs * 1.6, 15000)
}

function safeCloseGatewaySocket(ws: WebSocket | null): void {
  if (!ws) return
  try {
    ws.removeAllListeners()
    ws.on('error', () => {})
    if (ws.readyState === WebSocket.CONNECTING) ws.terminate()
    else if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CLOSING) ws.close()
  } catch (err) {
    console.warn('[Gateway] ignored socket close error:', err)
  }
}

function waitForGatewayConnected(timeoutMs = 3000): Promise<boolean> {
  if (gatewayConnected) return Promise.resolve(true)
  const ws = gatewayWs
  if (!ws) return Promise.resolve(false)
  return new Promise((resolve) => {
    let done = false
    const finish = (value: boolean) => {
      if (done) return
      done = true
      clearTimeout(timer)
      ws.off('open', onOpen)
      ws.off('close', onClose)
      ws.off('error', onError)
      resolve(value)
    }
    const timer = setTimeout(() => finish(gatewayConnected), timeoutMs)
    const onOpen = () => finish(true)
    const onClose = () => finish(false)
    const onError = () => finish(false)
    ws.once('open', onOpen)
    ws.once('close', onClose)
    ws.once('error', onError)
  })
}

function connectGateway(options: { force?: boolean; reason?: string } = {}): void {
  if (gatewayWs && (gatewayWs.readyState === WebSocket.OPEN || gatewayWs.readyState === WebSocket.CONNECTING)) {
    if (!options.force || gatewayWs.readyState === WebSocket.CONNECTING) return
  }

  clearGatewayReconnectTimer()
  const seq = ++gatewayConnectionSeq

  if (gatewayWs) {
    safeCloseGatewaySocket(gatewayWs)
  }

  gatewayConnected = false
  gatewayConnectRequestId = null
  gatewayNonce = null
  emitGatewayStatus()

  const url = `${GATEWAY_URL}?token=${encodeURIComponent(GATEWAY_TOKEN)}`
  console.log(`[Gateway] Connecting (${options.reason ?? 'manual/startup'}) -> ${GATEWAY_URL}`)
  gatewayWs = new WebSocket(url) // no origin header needed for local ws

  gatewayWs.on('open', () => {
    if (seq !== gatewayConnectionSeq) return
    console.log('[Gateway] WebSocket opened')
    gatewayConnected = false
    emitGatewayStatus()
  })

  gatewayWs.on('message', (data) => {
    if (seq !== gatewayConnectionSeq) return
    handleGatewayMessage(data.toString())
  })

  gatewayWs.on('close', (code, reason) => {
    if (seq !== gatewayConnectionSeq) return
    const reasonText = reason?.toString() ?? ''
    console.log(`[Gateway] Closed: code=${code} reason=${reasonText}`)
    gatewayConnected = false
    gatewayConnectRequestId = null
    gatewayNonce = null
    mainWindow?.webContents.send('gateway:closed', { code, reason: reasonText })
    emitGatewayStatus()

    for (const [_id, p] of pendingRequests) {
      clearTimeout(p.timeout)
      p.reject(new Error(`gateway closed (${code})`))
    }
    pendingRequests.clear()
    scheduleGatewayReconnect(`close:${code}`)
  })

  gatewayWs.on('error', (err) => {
    if (seq !== gatewayConnectionSeq) return
    console.error('[Gateway] WebSocket error:', err)
    gatewayConnected = false
    mainWindow?.webContents.send('gateway:error', err.message)
    emitGatewayStatus()
  })
}

function gatewayRequest(method: string, params: unknown, timeoutMs = 30000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (!gatewayConnected || !gatewayWs || gatewayWs.readyState !== WebSocket.OPEN) {
      reject(new Error('gateway not connected'))
      return
    }
    const id = randomId()
    const timeout = setTimeout(() => {
      pendingRequests.delete(id)
      reject(new Error(`gateway request timeout: ${method}`))
    }, timeoutMs)

    pendingRequests.set(id, { resolve, reject, timeout })
    gatewaySend({ type: 'req', id, method, params })
  })
}

function checkGatewayStatus(): { status: 'ok' | 'error'; port: number; url: string; reachable: boolean; connected: boolean } {
  return {
    status: gatewayConnected ? 'ok' : 'error',
    port: GATEWAY_PORT,
    url: GATEWAY_URL,
    reachable: gatewayConnected,
    connected: gatewayConnected
  }
}

type GatewayRunStatus = 'started' | 'running' | 'queued' | 'completed' | 'failed' | 'error'

interface GatewayNormalizedResult {
  ok: boolean
  reply: string
  runId?: string
  status?: GatewayRunStatus | string
}

interface ModelInfo {
  id: string
  name: string
  provider: string
  providerLabel: string
  fullId: string
  contextWindow?: number
  maxTokens?: number
  input?: string[]
  reasoning?: boolean
}

interface ModelCatalog {
  models: ModelInfo[]
  primary: string
  fallbacks: string[]
  source: 'gateway-config' | 'runtime-cache' | 'fallback'
  updatedAt: number
}

const FALLBACK_MODEL_CATALOG: ModelCatalog = {
  models: [
    {
      id: 'gpt-5.5',
      name: 'gpt-5.5',
      provider: 'Test',
      providerLabel: 'Test',
      fullId: 'Test/gpt-5.5',
      input: ['text'],
      contextWindow: 204800,
      maxTokens: 131072
    },
    {
      id: 'MiniMax-M2.7',
      name: 'MiniMax M2.7',
      provider: 'minimax',
      providerLabel: 'minimax',
      fullId: 'minimax/MiniMax-M2.7',
      input: ['text', 'image'],
      contextWindow: 204800,
      maxTokens: 131072,
      reasoning: true
    }
  ],
  primary: 'Test/gpt-5.5',
  fallbacks: ['minimax/MiniMax-M2.7'],
  source: 'fallback',
  updatedAt: Date.now()
}

function getOpenClawHome(): string {
  return join(app.getPath('home'), '.openclaw')
}

function readJsonIfExists(path: string): any | null {
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (err) {
    console.warn(`[天行中枢系统] Failed to read JSON: ${path}`, err)
    return null
  }
}

function collectModelsFromProviders(providers: Record<string, any> | undefined): ModelInfo[] {
  if (!providers || typeof providers !== 'object') return []
  const models: ModelInfo[] = []
  for (const [provider, providerConfig] of Object.entries(providers)) {
    const providerModels = Array.isArray(providerConfig?.models) ? providerConfig.models : []
    for (const model of providerModels) {
      if (!model?.id) continue
      models.push({
        id: String(model.id),
        name: String(model.name || model.id),
        provider,
        providerLabel: provider,
        fullId: `${provider}/${model.id}`,
        contextWindow: typeof model.contextWindow === 'number' ? model.contextWindow : undefined,
        maxTokens: typeof model.maxTokens === 'number' ? model.maxTokens : undefined,
        input: Array.isArray(model.input) ? model.input.map(String) : undefined,
        reasoning: typeof model.reasoning === 'boolean' ? model.reasoning : undefined
      })
    }
  }
  return models
}

function uniqueModels(models: ModelInfo[]): ModelInfo[] {
  const map = new Map<string, ModelInfo>()
  for (const model of models) {
    if (!map.has(model.fullId)) map.set(model.fullId, model)
  }
  return [...map.values()].sort((a, b) => a.fullId.localeCompare(b.fullId))
}

function listModels(): ModelCatalog {
  const home = getOpenClawHome()
  const config = readJsonIfExists(join(home, 'openclaw.json'))
  const agentModels = readJsonIfExists(join(home, 'agents', 'main', 'agent', 'models.json'))
  const configModels = collectModelsFromProviders(config?.models?.providers)
  const agentModelList = collectModelsFromProviders(agentModels?.providers)
  const primary = String(config?.agents?.defaults?.model?.primary || FALLBACK_MODEL_CATALOG.primary)
  const fallbacks = Array.isArray(config?.agents?.defaults?.model?.fallbacks)
    ? config.agents.defaults.model.fallbacks.map(String)
    : FALLBACK_MODEL_CATALOG.fallbacks

  const mergedModels = uniqueModels([...configModels, ...agentModelList])
  if (mergedModels.length === 0) return { ...FALLBACK_MODEL_CATALOG, updatedAt: Date.now() }

  return {
    models: mergedModels,
    primary,
    fallbacks,
    source: 'gateway-config',
    updatedAt: Date.now()
  }
}

type ModelDiagnosticsOptions = {
  provider?: string
  target?: string
  timeout?: number
}

type ModelApiAdapter = 'openai-completions' | 'anthropic-messages' | 'openai-codex-responses'

interface AddModelInput {
  template?: 'openai-compatible' | 'anthropic-compatible' | 'openrouter' | 'minimax'
  providerId: string
  baseUrl: string
  apiKey: string
  api: ModelApiAdapter
  modelId: string
  modelName?: string
  input?: string[]
  contextWindow?: number
  maxTokens?: number
  reasoning?: boolean
  addToAllowedModels?: boolean
  setAsDefault?: boolean
}

function sanitizeId(value: string, label: string): string {
  const next = value.trim()
  if (!next) throw new Error(`${label} is required`)
  if (!/^[A-Za-z0-9._:-]+$/.test(next)) throw new Error(`${label} can only contain letters, numbers, dot, underscore, colon, or hyphen`)
  return next
}

function normalizeBaseUrl(value: string): string {
  const next = value.trim().replace(/\/$/, '')
  if (!next) throw new Error('baseUrl is required')
  const url = new URL(next)
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('baseUrl must be http or https')
  return next
}

function normalizeApi(value: string): ModelApiAdapter {
  if (value === 'openai-completions' || value === 'anthropic-messages' || value === 'openai-codex-responses') return value
  throw new Error('unsupported api adapter')
}

function normalizePositiveNumber(value: unknown, fallback: number): number {
  const next = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(next) && next > 0 ? Math.floor(next) : fallback
}

function normalizeAddModelInput(input: AddModelInput): Required<Omit<AddModelInput, 'template' | 'modelName'>> & { template?: AddModelInput['template']; modelName: string } {
  const providerId = sanitizeId(String(input.providerId || ''), 'providerId')
  const modelId = sanitizeId(String(input.modelId || ''), 'modelId')
  const baseUrl = normalizeBaseUrl(String(input.baseUrl || ''))
  const apiKey = String(input.apiKey || '').trim()
  if (!apiKey) throw new Error('apiKey is required')
  const api = normalizeApi(String(input.api || 'openai-completions'))
  const modelName = String(input.modelName || modelId).trim() || modelId
  const inputModes = Array.isArray(input.input) && input.input.length > 0 ? input.input.map(String).filter(Boolean) : ['text']
  return {
    template: input.template,
    providerId,
    baseUrl,
    apiKey,
    api,
    modelId,
    modelName,
    input: inputModes,
    contextWindow: normalizePositiveNumber(input.contextWindow, 128000),
    maxTokens: normalizePositiveNumber(input.maxTokens, 8192),
    reasoning: Boolean(input.reasoning),
    addToAllowedModels: input.addToAllowedModels !== false,
    setAsDefault: Boolean(input.setAsDefault)
  }
}

function maskSecretForPreview(value: string): string {
  if (!value) return ''
  if (value.length <= 8) return '••••'
  return `${value.slice(0, 4)}…${value.slice(-4)}`
}

function buildModelConfig(input: ReturnType<typeof normalizeAddModelInput>): any {
  return {
    id: input.modelId,
    name: input.modelName,
    input: input.input,
    contextWindow: input.contextWindow,
    maxTokens: input.maxTokens,
    reasoning: input.reasoning,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    api: input.api
  }
}

function buildProviderConfig(input: ReturnType<typeof normalizeAddModelInput>): any {
  return {
    baseUrl: input.baseUrl,
    apiKey: input.apiKey,
    api: input.api,
    models: [buildModelConfig(input)]
  }
}

function previewAddModel(input: AddModelInput): unknown {
  const normalized = normalizeAddModelInput(input)
  const home = getOpenClawHome()
  const configPath = join(home, 'openclaw.json')
  const agentModelsPath = join(home, 'agents', 'main', 'agent', 'models.json')
  const config = readJsonIfExists(configPath) || {}
  const agentModels = readJsonIfExists(agentModelsPath) || {}
  const modelFullId = `${normalized.providerId}/${normalized.modelId}`
  const providerExists = Boolean(config?.models?.providers?.[normalized.providerId] || agentModels?.providers?.[normalized.providerId])
  const modelExists = [
    ...(config?.models?.providers?.[normalized.providerId]?.models || []),
    ...(agentModels?.providers?.[normalized.providerId]?.models || [])
  ].some((model: any) => model?.id === normalized.modelId)

  return {
    ok: true,
    input: {
      ...normalized,
      apiKey: maskSecretForPreview(normalized.apiKey)
    },
    summary: {
      action: providerExists ? modelExists ? 'update-existing-model' : 'append-model-to-provider' : 'add-provider-and-model',
      providerId: normalized.providerId,
      modelFullId,
      providerExists,
      modelExists,
      filesChanged: [configPath, agentModelsPath],
      addToAllowedModels: normalized.addToAllowedModels,
      setAsDefault: normalized.setAsDefault
    },
    sanitizedPatch: {
      provider: {
        ...buildProviderConfig(normalized),
        apiKey: maskSecretForPreview(normalized.apiKey)
      },
      agentsDefaultsModelEntry: normalized.addToAllowedModels ? { [modelFullId]: {} } : null,
      defaultModel: normalized.setAsDefault ? modelFullId : null
    }
  }
}

function mergeProvider(target: any, input: ReturnType<typeof normalizeAddModelInput>): void {
  target.providers ??= {}
  const provider = target.providers[input.providerId] ?? { baseUrl: input.baseUrl, apiKey: input.apiKey, api: input.api, models: [] }
  provider.baseUrl = input.baseUrl
  provider.apiKey = input.apiKey
  provider.api = input.api
  provider.models = Array.isArray(provider.models) ? provider.models : []
  const modelConfig = buildModelConfig(input)
  const index = provider.models.findIndex((model: any) => model?.id === input.modelId)
  if (index >= 0) provider.models[index] = { ...provider.models[index], ...modelConfig }
  else provider.models.push(modelConfig)
  target.providers[input.providerId] = provider
}

function backupFileIfExists(file: string): string | null {
  if (!existsSync(file)) return null
  const backup = `${file}.bak-model-manager-${new Date().toISOString().replace(/[:.]/g, '-')}`
  copyFileSync(file, backup)
  return backup
}

function applyAddModel(input: AddModelInput): unknown {
  const normalized = normalizeAddModelInput(input)
  const home = getOpenClawHome()
  const configPath = join(home, 'openclaw.json')
  const agentModelsPath = join(home, 'agents', 'main', 'agent', 'models.json')
  const config = readJsonIfExists(configPath) || {}
  const agentModels = readJsonIfExists(agentModelsPath) || {}
  const modelFullId = `${normalized.providerId}/${normalized.modelId}`

  const preview = previewAddModel(input)
  const backups = [backupFileIfExists(configPath), backupFileIfExists(agentModelsPath)].filter(Boolean)

  config.models ??= {}
  mergeProvider(config.models, normalized)
  config.agents ??= {}
  config.agents.defaults ??= {}
  config.agents.defaults.models ??= {}
  if (normalized.addToAllowedModels) config.agents.defaults.models[modelFullId] = {
    ...(config.agents.defaults.models[modelFullId] || {})
  }
  if (normalized.setAsDefault) config.agents.defaults.model = {
    ...(typeof config.agents.defaults.model === 'object' && config.agents.defaults.model ? config.agents.defaults.model : {}),
    primary: modelFullId
  }

  agentModels.providers ??= {}
  mergeProvider(agentModels, normalized)

  mkdirSync(dirname(configPath), { recursive: true })
  mkdirSync(dirname(agentModelsPath), { recursive: true })
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
  writeFileSync(agentModelsPath, `${JSON.stringify(agentModels, null, 2)}\n`, 'utf8')

  JSON.parse(readFileSync(configPath, 'utf8'))
  JSON.parse(readFileSync(agentModelsPath, 'utf8'))

  return {
    ok: true,
    preview,
    backups,
    modelFullId,
    filesChanged: [configPath, agentModelsPath]
  }
}

function getModelDiagnosticsScriptPath(): string {
  const workspaceScript = join(getWorkspaceRoot(), 'openclaw-office', 'tools', 'model-diagnostics.mjs')
  if (existsSync(workspaceScript)) return workspaceScript
  return join(app.getAppPath(), 'tools', 'model-diagnostics.mjs')
}

function resolveNodeExecutable(): string {
  return process.env['npm_node_execpath'] || process.env['NODE'] || 'node'
}

function runModelDiagnostics(command: 'status' | 'list' | 'test', options: ModelDiagnosticsOptions = {}): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const script = getModelDiagnosticsScriptPath()
    if (!existsSync(script)) {
      reject(new Error(`model diagnostics script not found: ${script}`))
      return
    }

    const args = [script, command]
    if (command === 'test') {
      if (!options.target) {
        reject(new Error('missing model test target'))
        return
      }
      args.push(options.target)
    }
    if (options.provider) args.push('--provider', options.provider)
    if (options.timeout) args.push('--timeout', String(options.timeout))

    const child = spawn(resolveNodeExecutable(), args, {
      cwd: getWorkspaceRoot(),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    const timeout = setTimeout(() => {
      try { child.kill() } catch {}
      reject(new Error(`model diagnostics timeout: ${command}`))
    }, command === 'test' ? Math.max((options.timeout || 15000) + 5000, 10000) : 10000)
    let settled = false
    let stdout = ''
    let stderr = ''
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      fn()
    }
    child.stdout.on('data', (chunk) => { stdout += String(chunk) })
    child.stderr.on('data', (chunk) => { stderr += String(chunk) })
    child.on('error', (err) => finish(() => reject(err)))
    child.on('close', () => finish(() => {
      const text = stdout.trim() || stderr.trim()
      try {
        resolve(JSON.parse(text))
      } catch {
        reject(new Error(text || 'model diagnostics returned no output'))
      }
    }))
  })
}

function getModelTestHistoryPath(): string {
  return join(getOpenClawHome(), 'workspace', 'openclaw-office', 'model-test-results.json')
}

function readModelTestHistory(): { ok: true; path: string; results: Record<string, unknown> } {
  const file = getModelTestHistoryPath()
  const parsed = readJsonIfExists(file)
  return { ok: true, path: file, results: parsed?.results && typeof parsed.results === 'object' ? parsed.results : {} }
}

function persistModelTestResult(envelope: any): void {
  const result = envelope?.result
  const target = result?.target
  if (!target) return
  const file = getModelTestHistoryPath()
  const current = readModelTestHistory().results
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify({
    updatedAt: new Date().toISOString(),
    results: {
      ...current,
      [target]: {
        target,
        testedAt: new Date().toISOString(),
        result
      }
    }
  }, null, 2)}\n`, 'utf8')
}

async function testModelWithPersistence(target: string, timeout?: number): Promise<unknown> {
  const envelope = await runModelDiagnostics('test', { target, timeout })
  persistModelTestResult(envelope)
  return envelope
}

type WorkspaceFile = {
  name: string
  path: string
  kind: 'file' | 'directory'
  size?: number
  updatedAt?: number
}

function getWorkspaceRoot(): string {
  return join(getOpenClawHome(), 'workspace')
}

function resolveWorkspacePath(relativePath = ''): string {
  const root = normalize(getWorkspaceRoot())
  const target = normalize(join(root, relativePath || ''))
  if (target !== root && !target.startsWith(`${root}\\`) && !target.startsWith(`${root}/`)) {
    throw new Error('path escapes workspace')
  }
  return target
}

function toWorkspaceRelative(absolutePath: string): string {
  const root = normalize(getWorkspaceRoot())
  const normalized = normalize(absolutePath)
  return normalized === root ? '' : normalized.slice(root.length + 1).replace(/\\/g, '/')
}

function listWorkspaceFiles(relativePath = ''): WorkspaceFile[] {
  const dir = resolveWorkspacePath(relativePath)
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => !entry.name.startsWith('.') || entry.name === '.openclaw')
    .map((entry) => {
      const absolute = join(dir, entry.name)
      const stat = existsSync(absolute) ? statSync(absolute) : null
      return {
        name: entry.name,
        path: toWorkspaceRelative(absolute),
        kind: entry.isDirectory() ? 'directory' : 'file',
        size: stat?.size,
        updatedAt: stat?.mtimeMs
      }
    })
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'directory' ? -1 : 1))
}

function readWorkspaceFile(relativePath: string): string {
  const target = resolveWorkspacePath(relativePath)
  if (!existsSync(target)) throw new Error('file not found')
  const stat = statSync(target)
  if (!stat.isFile()) throw new Error('not a file')
  if (stat.size > 1024 * 1024) throw new Error('file too large to preview')
  return readFileSync(target, 'utf8')
}

function writeWorkspaceFile(relativePath: string, content: string): { ok: true; path: string } {
  const target = resolveWorkspacePath(relativePath)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content, 'utf8')
  return { ok: true, path: toWorkspaceRelative(target) }
}

function listMemoryFiles(): WorkspaceFile[] {
  const rootFiles: WorkspaceFile[] = []
  for (const file of ['MEMORY.md', 'USER.md', 'TOOLS.md', 'HEARTBEAT.md']) {
    const target = resolveWorkspacePath(file)
    if (existsSync(target)) {
      const stat = statSync(target)
      rootFiles.push({ name: file, path: file, kind: 'file', size: stat.size, updatedAt: stat.mtimeMs })
    }
  }
  const daily = listWorkspaceFiles('memory').filter((file) => file.kind === 'file').map((file) => ({ ...file, name: `memory/${basename(file.path)}` }))
  return [...rootFiles, ...daily].sort((a, b) => a.name.localeCompare(b.name))
}

interface RuntimeAgentProfile {
  id: string
  name: string
  role: AgentRole
  description: string
  model: string
  status: 'idle' | 'busy' | 'offline'
  sessionId: string
}

type AgentRole = 'manager' | 'engineer' | 'tester' | 'custom'

function listRuntimeAgents(): RuntimeAgentProfile[] {
  const settings = readRuntimeSettings()
  if (Array.isArray(settings.agents) && settings.agents.length > 0) return settings.agents as RuntimeAgentProfile[]

  const catalog = listModels()
  const defaultModel = catalog.primary || FALLBACK_MODEL_CATALOG.primary
  return [
    { id: 'pm-1', name: '项目经理', role: 'manager', description: '负责任务拆解、调度和汇总', model: defaultModel, status: 'idle', sessionId: 'office-pm-1' },
    { id: 'eng-1', name: '研发工程师', role: 'engineer', description: '负责实现代码与技术方案', model: defaultModel, status: 'idle', sessionId: 'office-eng-1' },
    { id: 'qa-1', name: '测试工程师', role: 'tester', description: '负责验证、测试与质量把关', model: defaultModel, status: 'idle', sessionId: 'office-qa-1' }
  ]
}

function listRuntimeSessions(): any[] {
  const settings = readRuntimeSettings()
  if (Array.isArray(settings.sessions)) return settings.sessions
  return []
}

function getToolPolicySnapshot(): ToolPolicySnapshot {
  const settings = readRuntimeSettings()
  return {
    source: 'office-settings',
    officeTools: settings.tools.length,
    officeSkills: settings.skills.length,
    note: '当前工具链/技能开关保存为 Office 运行时偏好，不直接修改 OpenClaw 核心工具安全策略。'
  }
}

interface RuntimeSettings {
  tools: any[]
  skills: any[]
  agents?: any[]
  sessions?: any[]
  visibility?: any
  updatedAt: number
}

interface ToolPolicySnapshot {
  source: 'office-settings' | 'openclaw-config' | 'mixed'
  officeTools: number
  officeSkills: number
  note: string
}

interface OfficeDiagnostics {
  gateway: { reachable: boolean; connected: boolean; url: string }
  paths: { openclawHome: string; workspaceRoot: string; settingsPath: string; settingsExists: boolean }
  counts: { models: number; agents: number; sessions: number; tools: number; skills: number; memoryFiles: number }
  model: { primary: string; fallbacks: string[]; source: string }
  toolPolicy: ToolPolicySnapshot
  capabilities: {
    sessionList: 'office-cache' | 'gateway'
    toolPolicy: 'office-preference' | 'core-config'
    modelOverride: 'ui-only' | 'gateway-supported'
  }
  updatedAt: number
}

function getRuntimeSettingsPath(): string {
  return join(getOpenClawHome(), 'agents', 'main', 'agent', 'office-settings.json')
}

function readRuntimeSettings(): RuntimeSettings {
  const stored = readJsonIfExists(getRuntimeSettingsPath())
  return {
    tools: Array.isArray(stored?.tools) ? stored.tools : [],
    skills: Array.isArray(stored?.skills) ? stored.skills : [],
    agents: Array.isArray(stored?.agents) ? stored.agents : undefined,
    sessions: Array.isArray(stored?.sessions) ? stored.sessions : undefined,
    visibility: stored?.visibility,
    updatedAt: typeof stored?.updatedAt === 'number' ? stored.updatedAt : 0
  }
}

function writeRuntimeSettings(next: Partial<RuntimeSettings>): RuntimeSettings {
  const current = readRuntimeSettings()
  const merged: RuntimeSettings = { ...current, ...next, updatedAt: Date.now() }
  const path = getRuntimeSettingsPath()
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(merged, null, 2), 'utf8')
  return merged
}

function getOfficeDiagnostics(): OfficeDiagnostics {
  const settings = readRuntimeSettings()
  const catalog = listModels()
  const agents = listRuntimeAgents()
  const sessions = listRuntimeSessions()
  const memoryFiles = listMemoryFiles()
  const settingsPath = getRuntimeSettingsPath()
  return {
    gateway: { ...checkGatewayStatus(), url: GATEWAY_URL },
    paths: {
      openclawHome: getOpenClawHome(),
      workspaceRoot: getWorkspaceRoot(),
      settingsPath,
      settingsExists: existsSync(settingsPath)
    },
    counts: {
      models: catalog.models.length,
      agents: agents.length,
      sessions: sessions.length,
      tools: settings.tools.length,
      skills: settings.skills.length,
      memoryFiles: memoryFiles.length
    },
    model: {
      primary: catalog.primary,
      fallbacks: catalog.fallbacks,
      source: catalog.source
    },
    toolPolicy: getToolPolicySnapshot(),
    capabilities: {
      sessionList: 'office-cache',
      toolPolicy: 'office-preference',
      modelOverride: 'gateway-supported'
    },
    updatedAt: Date.now()
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function getString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function normalizeGatewayResult(result: unknown): GatewayNormalizedResult {
  if (!isRecord(result)) {
    return { ok: true, reply: getString(result) ?? String(result ?? '') }
  }

  const runId = getString(result.runId) ?? getString(result.id)
  const status = getString(result.status)
  const reply =
    getString(result.reply) ??
    getString(result.content) ??
    getString(result.text) ??
    (isRecord(result.message) ? getString(result.message.content) : undefined) ??
    (isRecord(result.payload) ? getString(result.payload.reply) ?? getString(result.payload.content) ?? getString(result.payload.text) : undefined)

  if (reply) return { ok: true, reply, runId, status }

  if (runId && ['started', 'running', 'queued'].includes(status ?? '')) {
    return { ok: true, reply: '', runId, status }
  }

  return { ok: true, reply: JSON.stringify(result), runId, status }
}

async function sendGatewayMessage(payload: { text: string; model?: string; sessionId?: string }): Promise<GatewayNormalizedResult> {
  if (!gatewayConnected) return { ok: false, reply: 'Gateway 未连接' }
  const sessionKey = payload.sessionId ?? 'main'
  try {
    const selectedModel = payload.model?.trim()
    if (selectedModel) {
      await gatewayRequest('sessions.patch', {
        key: sessionKey,
        model: selectedModel
      })
    }

    const result = await gatewayRequest('chat.send', {
      sessionKey,
      message: payload.text,
      idempotencyKey: randomId()
    })
    return normalizeGatewayResult(result)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, reply: msg }
  }
}

// ── App Lifecycle ─────────────────────────────────────────────────────────────
declare module 'electron' {
  interface App { isQuitting?: boolean }
}

function randomId(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

if (gotSingleInstanceLock) app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.openclaw.office')
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))

  createWindow()
  createTray()
  registerGlobalShortcuts()
  connectGateway({ reason: 'startup' })

  ipcMain.handle('gateway:connect', async () => {
    if (!gatewayWs || gatewayWs.readyState === WebSocket.CLOSED || gatewayWs.readyState === WebSocket.CLOSING) {
      connectGateway({ force: true, reason: 'manual-refresh' })
    } else if (gatewayWs.readyState === WebSocket.OPEN && !gatewayConnected) {
      connectGateway({ force: true, reason: 'manual-refresh-open-but-not-authenticated' })
    }
    await waitForGatewayConnected(3000)
    return checkGatewayStatus()
  })
  ipcMain.handle('gateway:send', async (_event, message) => sendGatewayMessage(message))
  ipcMain.handle('models:list', async () => listModels())
  ipcMain.handle('models:diagnostics', async (_event, options?: ModelDiagnosticsOptions) => runModelDiagnostics('status', options || {}))
  ipcMain.handle('models:test', async (_event, target: string, timeout?: number) => testModelWithPersistence(target, timeout))
  ipcMain.handle('models:testHistory', async () => readModelTestHistory())
  ipcMain.handle('models:previewAdd', async (_event, input: AddModelInput) => previewAddModel(input))
  ipcMain.handle('models:applyAdd', async (_event, input: AddModelInput) => applyAddModel(input))
  ipcMain.handle('fs:list', async (_event, relativePath?: string) => listWorkspaceFiles(relativePath || ''))
  ipcMain.handle('fs:listMemory', async () => listMemoryFiles())
  ipcMain.handle('fs:readFile', async (_event, relativePath: string) => readWorkspaceFile(relativePath))
  ipcMain.handle('fs:writeFile', async (_event, relativePath: string, content: string) => writeWorkspaceFile(relativePath, content))
  ipcMain.handle('settings:load', async () => readRuntimeSettings())
  ipcMain.handle('settings:save', async (_event, next: Partial<RuntimeSettings>) => writeRuntimeSettings(next))
  ipcMain.handle('agents:list', async () => listRuntimeAgents())
  ipcMain.handle('sessions:list', async () => listRuntimeSessions())
  ipcMain.handle('diagnostics:get', async () => getOfficeDiagnostics())
  ipcMain.handle('dialog:openFile', async (_event, options) => {
    if (!mainWindow) return { canceled: true, filePaths: [] }
    return dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: options?.filters || [{ name: '所有文件', extensions: ['*'] }]
    })
  })

  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })

app.on('before-quit', () => {
  app.isQuitting = true
  safeCloseGatewaySocket(gatewayWs)
  globalShortcut.unregisterAll()
})
