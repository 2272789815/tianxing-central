export interface ModelInfo {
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

export interface ModelCatalog {
  models: ModelInfo[]
  primary: string
  fallbacks: string[]
  source: 'gateway-config' | 'runtime-cache' | 'fallback'
  updatedAt: number
}

export const FALLBACK_MODELS: ModelInfo[] = [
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
]

export const FALLBACK_MODEL_CATALOG: ModelCatalog = {
  models: FALLBACK_MODELS,
  primary: 'Test/gpt-5.5',
  fallbacks: ['minimax/MiniMax-M2.7'],
  source: 'fallback',
  updatedAt: Date.now()
}

export function getModelLabel(models: ModelInfo[], fullId?: string): string {
  if (!fullId) return 'Gateway 默认模型'
  const model = models.find((item) => item.fullId === fullId)
  return model ? `${model.name} · ${model.providerLabel}` : fullId
}
