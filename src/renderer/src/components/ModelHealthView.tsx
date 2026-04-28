import { useEffect, useMemo, useState } from 'react'

type Provider = ModelDiagnosticsProvider
type TestResult = NonNullable<ModelTestEnvelope['result']>

function statusTone(status?: string): string {
  if (status === 'ok') return 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100'
  if (status === 'timeout') return 'border-amber-400/30 bg-amber-500/10 text-amber-100'
  if (status === 'http_error') return 'border-orange-400/30 bg-orange-500/10 text-orange-100'
  if (status === 'error') return 'border-rose-400/30 bg-rose-500/10 text-rose-100'
  return 'border-white/10 bg-white/[0.04] text-slate-300'
}

function statusLabel(status?: string): string {
  if (status === 'ok') return '可用'
  if (status === 'timeout') return '超时'
  if (status === 'http_error') return 'HTTP 错误'
  if (status === 'error') return '异常'
  return '未测试'
}

const MODEL_TEMPLATES: Record<string, Partial<AddModelInput> & { label: string; description: string }> = {
  'openai-compatible': {
    label: 'OpenAI 兼容',
    description: '适合 /v1/chat/completions 接口',
    api: 'openai-completions',
    baseUrl: 'https://api.example.com/v1',
    contextWindow: 128000,
    maxTokens: 8192,
    input: ['text']
  },
  'anthropic-compatible': {
    label: 'Anthropic Messages 兼容',
    description: '适合 /v1/messages 接口或 Anthropic adapter',
    api: 'anthropic-messages',
    baseUrl: 'https://api.example.com/v1',
    contextWindow: 128000,
    maxTokens: 8192,
    input: ['text']
  },
  openrouter: {
    label: 'OpenRouter',
    description: '预填 OpenRouter base URL',
    providerId: 'openrouter',
    api: 'openai-completions',
    baseUrl: 'https://openrouter.ai/v1',
    contextWindow: 200000,
    maxTokens: 8192,
    input: ['text']
  },
  minimax: {
    label: 'MiniMax',
    description: '预填 MiniMax OpenAI 兼容接口',
    providerId: 'minimax',
    api: 'openai-completions',
    baseUrl: 'https://api.minimax.chat/v1',
    contextWindow: 204800,
    maxTokens: 131072,
    input: ['text', 'image'],
    reasoning: true
  }
}

const DEFAULT_ADD_MODEL_FORM: AddModelInput = {
  template: 'openai-compatible',
  providerId: '',
  baseUrl: 'https://api.example.com/v1',
  apiKey: '',
  api: 'openai-completions',
  modelId: '',
  modelName: '',
  input: ['text'],
  contextWindow: 128000,
  maxTokens: 8192,
  reasoning: false,
  addToAllowedModels: true,
  setAsDefault: false
}

function ModelHealthView(): JSX.Element {
  const [state, setState] = useState<ModelDiagnosticsState | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [testing, setTesting] = useState<string | null>(null)
  const [results, setResults] = useState<Record<string, TestResult>>({})
  const [testTimes, setTestTimes] = useState<Record<string, string>>({})
  const [providerFilter, setProviderFilter] = useState('')
  const [showAllDiscovered, setShowAllDiscovered] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [addForm, setAddForm] = useState<AddModelInput>(DEFAULT_ADD_MODEL_FORM)
  const [preview, setPreview] = useState<AddModelPreview | null>(null)
  const [addError, setAddError] = useState<string | null>(null)
  const [isPreviewing, setIsPreviewing] = useState(false)
  const [isApplying, setIsApplying] = useState(false)
  const [applyResult, setApplyResult] = useState<AddModelApplyResult | null>(null)

  const load = async () => {
    setIsLoading(true)
    setError(null)
    try {
      const [next, history] = await Promise.all([
        window.electronAPI.models.diagnostics(),
        window.electronAPI.models.testHistory().catch(() => null)
      ])
      setState(next)
      if (history?.results) {
        const nextResults: Record<string, TestResult> = {}
        const nextTimes: Record<string, string> = {}
        for (const [target, entry] of Object.entries(history.results)) {
          nextResults[target] = entry.result
          nextTimes[target] = entry.testedAt
        }
        setResults(nextResults)
        setTestTimes(nextTimes)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const configuredModelKeys = useMemo(() => new Set(state?.defaults.configuredModelKeys ?? []), [state])

  const displayProviders = useMemo(() => {
    const all = state?.providers ?? []
    const scoped = showAllDiscovered ? all : all
      .map((provider) => ({
        ...provider,
        models: provider.models.filter((model) => configuredModelKeys.has(`${provider.id}/${model.id}`)),
        modelCount: provider.models.filter((model) => configuredModelKeys.has(`${provider.id}/${model.id}`)).length
      }))
      .filter((provider) => provider.models.length > 0)
    const needle = providerFilter.trim().toLowerCase()
    if (!needle) return scoped
    return scoped.filter((provider) =>
      provider.id.toLowerCase().includes(needle) ||
      provider.models.some((model) => `${provider.id}/${model.id}`.toLowerCase().includes(needle))
    )
  }, [configuredModelKeys, providerFilter, showAllDiscovered, state])

  const testModel = async (provider: Provider, modelId: string) => {
    const target = `${provider.id}/${modelId}`
    setTesting(target)
    try {
      const envelope = await window.electronAPI.models.test(target, 15000)
      if (envelope.result) {
        setResults((prev) => ({ ...prev, [target]: envelope.result! }))
        setTestTimes((prev) => ({ ...prev, [target]: new Date().toISOString() }))
      } else {
        setResults((prev) => ({
          ...prev,
          [target]: {
            target,
            status: 'error',
            latencyMs: 0,
            api: provider.api || 'unknown',
            url: provider.baseUrl || '',
            error: envelope.error || 'unknown error'
          }
        }))
      }
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [target]: {
          target,
          status: 'error',
          latencyMs: 0,
          api: provider.api || 'unknown',
          url: provider.baseUrl || '',
          error: err instanceof Error ? err.message : String(err)
        }
      }))
    } finally {
      setTesting(null)
    }
  }

  const summary = useMemo(() => {
    const values = Object.values(results)
    return {
      tested: values.length,
      ok: values.filter((item) => item.status === 'ok').length,
      timeout: values.filter((item) => item.status === 'timeout').length,
      failed: values.filter((item) => item.status === 'http_error' || item.status === 'error').length
    }
  }, [results])

  const updateAddForm = <K extends keyof AddModelInput>(key: K, value: AddModelInput[K]) => {
    setAddForm((prev) => ({ ...prev, [key]: value }))
    setPreview(null)
    setApplyResult(null)
    setAddError(null)
  }

  const applyTemplate = (templateId: keyof typeof MODEL_TEMPLATES) => {
    const template = MODEL_TEMPLATES[templateId]
    setAddForm((prev) => ({
      ...prev,
      ...template,
      template: templateId as AddModelInput['template'],
      apiKey: prev.apiKey,
      modelId: prev.modelId,
      modelName: prev.modelName
    }))
    setPreview(null)
    setApplyResult(null)
    setAddError(null)
  }

  const previewAddModel = async () => {
    setIsPreviewing(true)
    setAddError(null)
    setApplyResult(null)
    try {
      const next = await window.electronAPI.models.previewAdd(addForm)
      setPreview(next)
    } catch (err) {
      setAddError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsPreviewing(false)
    }
  }

  const applyAddModel = async () => {
    setIsApplying(true)
    setAddError(null)
    try {
      const result = await window.electronAPI.models.applyAdd(addForm)
      setApplyResult(result)
      setPreview(null)
      setProviderFilter(addForm.providerId)
      await load()
    } catch (err) {
      setAddError(err instanceof Error ? err.message : String(err))
    } finally {
      setIsApplying(false)
    }
  }

  return (
    <div className="h-full overflow-auto p-6">
      <div className="mx-auto flex max-w-7xl flex-col gap-5">
        <div className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 shadow-2xl shadow-black/20">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs uppercase tracking-[0.22em] text-cyan-300/70">Model Health</div>
              <h1 className="mt-2 text-2xl font-semibold text-white">模型健康检查</h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
                诊断 OpenClaw 当前模型配置，支持单模型真实调用测试；也可以通过模板安全添加新模型，写入前会预览并自动备份。
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowAddForm((value) => !value)}
                className="rounded-2xl border border-emerald-300/25 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-100 transition hover:bg-emerald-400/20"
              >
                {showAddForm ? '收起添加' : '+ 添加模型'}
              </button>
              <button
                onClick={() => void load()}
                className="rounded-2xl border border-cyan-300/25 bg-cyan-400/10 px-4 py-2 text-sm text-cyan-100 transition hover:bg-cyan-400/20"
              >
                {isLoading ? '刷新中...' : '刷新配置'}
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
              <div className="text-xs text-slate-500">Provider</div>
              <div className="mt-1 text-2xl font-semibold text-white">{state?.providers.length ?? '-'}</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
              <div className="text-xs text-slate-500">已测试</div>
              <div className="mt-1 text-2xl font-semibold text-white">{summary.tested}</div>
            </div>
            <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-4">
              <div className="text-xs text-emerald-200/70">可用</div>
              <div className="mt-1 text-2xl font-semibold text-emerald-100">{summary.ok}</div>
            </div>
            <div className="rounded-2xl border border-amber-400/20 bg-amber-500/10 p-4">
              <div className="text-xs text-amber-200/70">超时/失败</div>
              <div className="mt-1 text-2xl font-semibold text-amber-100">{summary.timeout + summary.failed}</div>
            </div>
          </div>

          {state && (
            <div className="mt-4 rounded-2xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
              <div>默认模型：<span className="text-cyan-100">{String((state.defaults.model as { primary?: string } | null)?.primary || '未配置')}</span></div>
              <div className="mt-1 text-xs text-slate-500">配置来源：{state.config.path} / {state.models.path}</div>
              <div className="mt-1 text-xs text-slate-500">当前视图：{showAllDiscovered ? `全部发现模型（${state.providers.reduce((sum, provider) => sum + provider.models.length, 0)}）` : `已配置模型（${configuredModelKeys.size}）`}</div>
            </div>
          )}
        </div>

        {showAddForm && (
          <div className="rounded-3xl border border-emerald-300/20 bg-emerald-500/[0.055] p-6 shadow-2xl shadow-black/20">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="text-xs uppercase tracking-[0.22em] text-emerald-300/70">Add Model Wizard</div>
                <h2 className="mt-2 text-xl font-semibold text-white">添加 OpenClaw 模型</h2>
                <p className="mt-2 text-sm text-slate-400">按模板填写 URL / Key / 模型 ID。点击“生成预览”不会写文件；只有确认应用才会备份并写入。</p>
              </div>
            </div>

            <div className="mt-5 grid gap-3 md:grid-cols-4">
              {Object.entries(MODEL_TEMPLATES).map(([id, template]) => (
                <button
                  key={id}
                  onClick={() => applyTemplate(id as keyof typeof MODEL_TEMPLATES)}
                  className={`rounded-2xl border p-4 text-left transition ${addForm.template === id ? 'border-emerald-300/40 bg-emerald-400/15 text-emerald-50' : 'border-white/10 bg-slate-950/40 text-slate-300 hover:bg-white/8'}`}
                >
                  <div className="text-sm font-semibold">{template.label}</div>
                  <div className="mt-1 text-xs text-slate-500">{template.description}</div>
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              <label className="text-sm text-slate-300">
                Provider 名称
                <input value={addForm.providerId} onChange={(e) => updateAddForm('providerId', e.target.value)} placeholder="例如 mytokenland" className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none focus:border-emerald-300/40" />
              </label>
              <label className="text-sm text-slate-300">
                Base URL
                <input value={addForm.baseUrl} onChange={(e) => updateAddForm('baseUrl', e.target.value)} placeholder="https://api.example.com/v1" className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none focus:border-emerald-300/40" />
              </label>
              <label className="text-sm text-slate-300">
                API Key
                <input type="password" value={addForm.apiKey} onChange={(e) => updateAddForm('apiKey', e.target.value)} placeholder="sk-..." className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none focus:border-emerald-300/40" />
              </label>
              <label className="text-sm text-slate-300">
                API 类型
                <select value={addForm.api} onChange={(e) => updateAddForm('api', e.target.value as AddModelInput['api'])} className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none focus:border-emerald-300/40">
                  <option value="openai-completions">openai-completions</option>
                  <option value="anthropic-messages">anthropic-messages</option>
                  <option value="openai-codex-responses">openai-codex-responses</option>
                </select>
              </label>
              <label className="text-sm text-slate-300">
                模型 ID
                <input value={addForm.modelId} onChange={(e) => updateAddForm('modelId', e.target.value)} placeholder="例如 deepseek-v3.2" className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none focus:border-emerald-300/40" />
              </label>
              <label className="text-sm text-slate-300">
                显示名称
                <input value={addForm.modelName || ''} onChange={(e) => updateAddForm('modelName', e.target.value)} placeholder="不填则使用模型 ID" className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none focus:border-emerald-300/40" />
              </label>
              <label className="text-sm text-slate-300">
                上下文长度
                <input type="number" value={addForm.contextWindow || 128000} onChange={(e) => updateAddForm('contextWindow', Number(e.target.value))} className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none focus:border-emerald-300/40" />
              </label>
              <label className="text-sm text-slate-300">
                最大输出 Token
                <input type="number" value={addForm.maxTokens || 8192} onChange={(e) => updateAddForm('maxTokens', Number(e.target.value))} className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-3 text-white outline-none focus:border-emerald-300/40" />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap gap-3 text-sm text-slate-300">
              <label className="flex items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-2">
                <input type="checkbox" checked={addForm.input?.includes('image') || false} onChange={(e) => updateAddForm('input', e.target.checked ? ['text', 'image'] : ['text'])} />
                支持图片输入
              </label>
              <label className="flex items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-2">
                <input type="checkbox" checked={Boolean(addForm.reasoning)} onChange={(e) => updateAddForm('reasoning', e.target.checked)} />
                Reasoning 模型
              </label>
              <label className="flex items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-2">
                <input type="checkbox" checked={addForm.addToAllowedModels !== false} onChange={(e) => updateAddForm('addToAllowedModels', e.target.checked)} />
                加入可选模型列表
              </label>
              <label className="flex items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-2">
                <input type="checkbox" checked={Boolean(addForm.setAsDefault)} onChange={(e) => updateAddForm('setAsDefault', e.target.checked)} />
                设为默认模型
              </label>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <button onClick={() => void previewAddModel()} disabled={isPreviewing || isApplying} className="rounded-2xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50">
                {isPreviewing ? '生成中...' : '生成预览'}
              </button>
              <button onClick={() => { setPreview(null); setApplyResult(null); setAddError(null); setAddForm(DEFAULT_ADD_MODEL_FORM) }} className="rounded-2xl border border-white/10 bg-white/8 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/15">
                清空
              </button>
            </div>

            {addError && <div className="mt-4 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-rose-100">{addError}</div>}

            {preview && (
              <div className="mt-5 rounded-2xl border border-amber-300/25 bg-amber-400/10 p-4">
                <div className="text-sm font-semibold text-amber-100">写入预览：{preview.summary.modelFullId}</div>
                <div className="mt-2 text-xs text-amber-100/80">
                  动作：{preview.summary.action} · Provider 已存在：{preview.summary.providerExists ? '是' : '否'} · 模型已存在：{preview.summary.modelExists ? '是' : '否'}
                </div>
                <div className="mt-2 text-xs text-slate-400">将修改：{preview.summary.filesChanged.join(' / ')}</div>
                <pre className="mt-3 max-h-72 overflow-auto rounded-2xl bg-slate-950/70 p-4 text-xs text-slate-200">{JSON.stringify(preview.sanitizedPatch, null, 2)}</pre>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button onClick={() => void applyAddModel()} disabled={isApplying} className="rounded-2xl bg-amber-300 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-200 disabled:opacity-50">
                    {isApplying ? '写入中...' : '确认备份并写入'}
                  </button>
                  <span className="text-xs text-amber-100/70">会自动备份 openclaw.json 和 agent models.json。</span>
                </div>
              </div>
            )}

            {applyResult && (
              <div className="mt-5 rounded-2xl border border-emerald-300/25 bg-emerald-400/10 p-4 text-sm text-emerald-100">
                已写入：{applyResult.modelFullId}
                <div className="mt-1 text-xs text-emerald-100/70">备份：{applyResult.backups.join(' / ') || '无旧文件'}</div>
              </div>
            )}
          </div>
        )}

        {error && <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-rose-100">{error}</div>}

        <div className="flex flex-wrap items-center gap-3">
          <input
            value={providerFilter}
            onChange={(event) => setProviderFilter(event.target.value)}
            placeholder="筛选 provider / model，例如 suanlidao"
            className="min-w-[260px] flex-1 rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-cyan-300/40"
          />
          <label className="flex items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-sm text-slate-300">
            <input type="checkbox" checked={showAllDiscovered} onChange={(event) => setShowAllDiscovered(event.target.checked)} />
            显示全部发现模型
          </label>
        </div>

        {!showAllDiscovered && state && configuredModelKeys.size === 0 && (
          <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-amber-100">当前 OpenClaw 没有配置 agents.defaults.models，所以已配置视图为空。可以打开“显示全部发现模型”。</div>
        )}

        <div className="grid gap-4">
          {displayProviders.map((provider) => (
            <div key={provider.id} className="rounded-3xl border border-white/10 bg-white/[0.035] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold text-white">{provider.id}</h2>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${provider.credentialPresent ? 'bg-emerald-500/15 text-emerald-200' : 'bg-rose-500/15 text-rose-200'}`}>
                      {provider.credentialPresent ? '凭据存在' : '无凭据'}
                    </span>
                    <span className="rounded-full bg-white/8 px-2 py-0.5 text-xs text-slate-300">{provider.api || 'unknown api'}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">{provider.baseUrl || 'no baseUrl'} · {provider.sources.join(' + ')}</div>
                </div>
                <div className="text-sm text-slate-400">{provider.modelCount} models</div>
              </div>

              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {provider.models.map((model) => {
                  const target = `${provider.id}/${model.id}`
                  const result = results[target]
                  const isTesting = testing === target
                  return (
                    <div key={target} className="rounded-2xl border border-white/10 bg-slate-950/45 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-slate-100">{model.name || model.id}</div>
                          <div className="mt-1 truncate text-xs text-slate-500">{target}</div>
                          <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-400">
                            {model.contextWindow && <span>ctx {model.contextWindow.toLocaleString()}</span>}
                            {model.maxTokens && <span>max {model.maxTokens.toLocaleString()}</span>}
                            {model.reasoning && <span>reasoning</span>}
                            {model.input?.map((input) => <span key={input}>{input}</span>)}
                          </div>
                        </div>
                        <button
                          disabled={Boolean(testing)}
                          onClick={() => void testModel(provider, model.id)}
                          className="rounded-xl border border-white/10 bg-white/8 px-3 py-1.5 text-xs text-slate-200 transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {isTesting ? '测试中...' : '测试'}
                        </button>
                      </div>

                      <div className={`mt-3 rounded-xl border px-3 py-2 text-xs ${statusTone(result?.status)}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>{statusLabel(result?.status)}</span>
                          {result && <span>{result.latencyMs}ms{result.httpStatus ? ` · HTTP ${result.httpStatus}` : ''}{testTimes[target] ? ` · ${new Date(testTimes[target]).toLocaleString('zh-CN')}` : ''}</span>}
                        </div>
                        {(result?.error || result?.responsePreview) && (
                          <pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap break-words text-[11px] opacity-80">
                            {result.error || result.responsePreview}
                          </pre>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default ModelHealthView
