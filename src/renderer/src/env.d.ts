/// <reference types="vite/client" />

import type { ModelCatalog } from './lib/models'
import type { AgentProfile } from './lib/agents'

interface WorkspaceFile {
  name: string
  path: string
  kind: 'file' | 'directory'
  size?: number
  updatedAt?: number
}

interface RuntimeSettings {
  tools: unknown[]
  skills: unknown[]
  agents?: unknown[]
  sessions?: unknown[]
  visibility?: unknown
  updatedAt: number
}

interface ModelDiagnosticsModel {
  id: string
  name: string
  api?: string | null
  input?: string[]
  contextWindow?: number
  maxTokens?: number
  reasoning?: boolean
}

interface ModelDiagnosticsProvider {
  id: string
  sources: string[]
  baseUrl: string | null
  api: string | null
  auth?: string | null
  authHeader?: boolean | null
  credentialPresent: boolean
  modelCount: number
  models: ModelDiagnosticsModel[]
}

interface ModelDiagnosticsState {
  ok: boolean
  loadedAt: string
  config: { path: string; ok: boolean; error?: string }
  models: { path: string; ok: boolean; error?: string }
  defaults: {
    model: unknown
    imageModel: unknown
    imageGenerationModel: unknown
    configuredModelKeys: string[]
  }
  providers: ModelDiagnosticsProvider[]
}

interface PersistedModelTestResult {
  target: string
  testedAt: string
  result: NonNullable<ModelTestEnvelope['result']>
}

interface ModelTestHistoryEnvelope {
  ok: boolean
  path: string
  results: Record<string, PersistedModelTestResult>
}

interface ModelTestEnvelope {
  ok: boolean
  result?: {
    target: string
    status: 'ok' | 'http_error' | 'timeout' | 'error'
    httpStatus?: number
    latencyMs: number
    api: string
    url: string
    error?: string
    responsePreview?: string
    parsedKind?: string[] | null
  }
  error?: string
}

interface AddModelInput {
  template?: 'openai-compatible' | 'anthropic-compatible' | 'openrouter' | 'minimax'
  providerId: string
  baseUrl: string
  apiKey: string
  api: 'openai-completions' | 'anthropic-messages' | 'openai-codex-responses'
  modelId: string
  modelName?: string
  input?: string[]
  contextWindow?: number
  maxTokens?: number
  reasoning?: boolean
  addToAllowedModels?: boolean
  setAsDefault?: boolean
}

interface AddModelPreview {
  ok: boolean
  input: Record<string, unknown>
  summary: {
    action: string
    providerId: string
    modelFullId: string
    providerExists: boolean
    modelExists: boolean
    filesChanged: string[]
    addToAllowedModels: boolean
    setAsDefault: boolean
  }
  sanitizedPatch: unknown
}

interface AddModelApplyResult {
  ok: boolean
  preview: AddModelPreview
  backups: string[]
  modelFullId: string
  filesChanged: string[]
}

interface OfficeDiagnostics {
  gateway: { reachable: boolean; connected: boolean; url: string }
  paths: { openclawHome: string; workspaceRoot: string; settingsPath: string; settingsExists: boolean }
  counts: { models: number; agents: number; sessions: number; tools: number; skills: number; memoryFiles: number }
  model: { primary: string; fallbacks: string[]; source: string }
  toolPolicy: { source: 'office-settings' | 'openclaw-config' | 'mixed'; officeTools: number; officeSkills: number; note: string }
  capabilities: {
    sessionList: 'office-cache' | 'gateway'
    toolPolicy: 'office-preference' | 'core-config'
    modelOverride: 'ui-only' | 'gateway-supported'
  }
  updatedAt: number
}

interface Window {
  electronAPI: {
    gateway: {
      connect: () => Promise<{ status: 'ok' | 'error'; port: number; url: string; reachable: boolean }>
      send: (message: unknown) => Promise<{ ok: boolean; reply: string; runId?: string; status?: string }>
      onEvent: (eventName: string, callback: (data: unknown) => void) => void
      offEvent: (eventName: string, callback: (data: unknown) => void) => void
    }
    models: {
      list: () => Promise<ModelCatalog>
      diagnostics: (options?: { provider?: string }) => Promise<ModelDiagnosticsState>
      test: (target: string, timeout?: number) => Promise<ModelTestEnvelope>
      testHistory: () => Promise<ModelTestHistoryEnvelope>
      previewAdd: (input: AddModelInput) => Promise<AddModelPreview>
      applyAdd: (input: AddModelInput) => Promise<AddModelApplyResult>
    }
    fs: {
      list: (relativePath?: string) => Promise<WorkspaceFile[]>
      listMemory: () => Promise<WorkspaceFile[]>
      readFile: (relativePath: string) => Promise<string>
      writeFile: (relativePath: string, content: string) => Promise<{ ok: true; path: string }>
    }
    settings: {
      load: () => Promise<RuntimeSettings>
      save: (next: Partial<RuntimeSettings>) => Promise<RuntimeSettings>
    }
    agents: {
      list: () => Promise<AgentProfile[]>
    }
    sessions: {
      list: () => Promise<unknown[]>
    }
    diagnostics: {
      get: () => Promise<OfficeDiagnostics>
    }
    dialog: {
      openFile: (options?: { filters?: { name: string; extensions: string[] }[] }) => Promise<{ canceled: boolean; filePaths: string[] }>
    }
    platform: string
  }
}
