#!/usr/bin/env node
/**
 * Workspace-level OpenClaw model diagnostics prototype.
 *
 * Safe defaults:
 * - read-only
 * - masks credentials
 * - hard timeout for live tests
 * - JSON output for UI consumption
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const DEFAULT_CONFIG = path.join(os.homedir(), '.openclaw', 'openclaw.json');
const DEFAULT_AGENT_MODELS = path.join(os.homedir(), '.openclaw', 'agents', 'main', 'agent', 'models.json');
const DEFAULT_TIMEOUT_MS = 30_000;

function usage(exitCode = 0) {
  const text = `Usage:
  node openclaw-office/tools/model-diagnostics.mjs list [--provider <id>] [--config <path>] [--models <path>]
  node openclaw-office/tools/model-diagnostics.mjs status [--config <path>] [--models <path>]
  node openclaw-office/tools/model-diagnostics.mjs test <provider/model> [--timeout <ms>] [--config <path>] [--models <path>]

Output is JSON. Credentials are never printed.`;
  console.log(text);
  process.exit(exitCode);
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = {
    command,
    positional: undefined,
    provider: undefined,
    config: DEFAULT_CONFIG,
    models: DEFAULT_AGENT_MODELS,
    timeout: DEFAULT_TIMEOUT_MS,
  };
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    const next = rest[i + 1];
    if (arg === '--provider') { opts.provider = next; i += 1; continue; }
    if (arg === '--config') { opts.config = next; i += 1; continue; }
    if (arg === '--models') { opts.models = next; i += 1; continue; }
    if (arg === '--timeout') { opts.timeout = Number(next); i += 1; continue; }
    if (arg === '--help' || arg === '-h') usage(0);
    if (!arg.startsWith('-') && !opts.positional) { opts.positional = arg; continue; }
    throw new Error(`Unknown argument: ${arg}`);
  }
  if (!command) usage(1);
  if (!Number.isFinite(opts.timeout) || opts.timeout <= 0) throw new Error('--timeout must be a positive number');
  return opts;
}

async function readJsonMaybe(file) {
  try {
    return { ok: true, value: JSON.parse(await fs.readFile(file, 'utf8')), path: file };
  } catch (error) {
    return { ok: false, error: error?.message ?? String(error), path: file };
  }
}

function maskSecret(value) {
  if (typeof value !== 'string' || value.length === 0) return value ? '[present]' : null;
  if (value.length <= 10) return `${value.slice(0, 2)}…${value.slice(-2)}`;
  return `${value.slice(0, 6)}…${value.slice(-6)}`;
}

function hasCredential(provider) {
  return Boolean(provider?.apiKey || provider?.token || provider?.key || provider?.authToken);
}

function sanitizeProvider(provider) {
  return {
    baseUrl: provider?.baseUrl ?? null,
    api: provider?.api ?? null,
    auth: provider?.auth ?? null,
    authHeader: provider?.authHeader ?? null,
    credentialPresent: hasCredential(provider),
  };
}

function normalizeModelEntry(model, providerApi) {
  if (typeof model === 'string') return { id: model, name: model, api: providerApi ?? null };
  return {
    id: model?.id ?? model?.name ?? null,
    name: model?.name ?? model?.id ?? null,
    api: model?.api ?? providerApi ?? null,
    input: Array.isArray(model?.input) ? model.input : undefined,
    contextWindow: model?.contextWindow,
    maxTokens: model?.maxTokens,
    reasoning: model?.reasoning,
  };
}

function collectProviders(openclawConfig, agentModels) {
  const merged = new Map();
  const add = (source, providers = {}) => {
    for (const [id, provider] of Object.entries(providers || {})) {
      const existing = merged.get(id) || { id, sources: [], raw: {}, models: [] };
      existing.sources.push(source);
      existing.raw = { ...existing.raw, ...provider };
      const providerApi = provider?.api ?? existing.raw?.api;
      const models = Array.isArray(provider?.models) ? provider.models : [];
      for (const model of models) {
        const normalized = normalizeModelEntry(model, providerApi);
        if (normalized.id && !existing.models.some((m) => m.id === normalized.id)) existing.models.push(normalized);
      }
      merged.set(id, existing);
    }
  };
  add('openclaw.json', openclawConfig?.models?.providers);
  add('agent/models.json', agentModels?.providers);
  return [...merged.values()].map((entry) => ({
    id: entry.id,
    sources: [...new Set(entry.sources)],
    ...sanitizeProvider(entry.raw),
    modelCount: entry.models.length,
    models: entry.models,
  })).sort((a, b) => a.id.localeCompare(b.id));
}

async function loadState(opts) {
  const [cfg, agentModels] = await Promise.all([readJsonMaybe(opts.config), readJsonMaybe(opts.models)]);
  const providers = collectProviders(cfg.ok ? cfg.value : {}, agentModels.ok ? agentModels.value : {});
  const defaults = cfg.ok ? cfg.value?.agents?.defaults ?? {} : {};
  return {
    loadedAt: new Date().toISOString(),
    config: { path: opts.config, ok: cfg.ok, error: cfg.ok ? undefined : cfg.error },
    models: { path: opts.models, ok: agentModels.ok, error: agentModels.ok ? undefined : agentModels.error },
    defaults: {
      model: defaults?.model ?? null,
      imageModel: defaults?.imageModel ?? null,
      imageGenerationModel: defaults?.imageGenerationModel ?? null,
      configuredModelKeys: Object.keys(defaults?.models ?? {}),
    },
    providers,
  };
}

function findTarget(state, target) {
  const slash = target?.indexOf('/') ?? -1;
  if (slash <= 0) throw new Error('Target must look like provider/model');
  const providerId = target.slice(0, slash);
  const modelId = target.slice(slash + 1);
  const provider = state.providers.find((p) => p.id === providerId)
    ?? state.providers.find((p) => p.id.toLowerCase() === providerId.toLowerCase());
  if (!provider) throw new Error(`Provider not found: ${providerId}`);
  const model = provider.models.find((m) => m.id === modelId || m.name === modelId);
  if (!model) throw new Error(`Model not found under ${provider.id}: ${modelId}`);
  return { provider, model };
}

function buildRequest(provider, model) {
  const api = model.api ?? provider.api;
  const baseUrl = (provider.baseUrl || '').replace(/\/$/, '');
  if (!baseUrl) throw new Error('Provider has no baseUrl');
  if (!provider.credentialPresent) throw new Error('Provider has no credential');
  if (api === 'anthropic-messages') {
    return {
      api,
      url: `${baseUrl}/messages`,
      body: {
        model: model.id,
        max_tokens: 8,
        messages: [{ role: 'user', content: 'Reply with OK only.' }],
      },
    };
  }
  if (!api || api === 'openai-completions') {
    return {
      api: api ?? 'openai-completions',
      url: `${baseUrl}/chat/completions`,
      body: {
        model: model.id,
        max_tokens: 8,
        messages: [{ role: 'user', content: 'Reply with OK only.' }],
      },
    };
  }
  throw new Error(`Live test unsupported for api adapter: ${api}`);
}

async function getRawProvider(opts, providerId) {
  const [cfg, agentModels] = await Promise.all([readJsonMaybe(opts.config), readJsonMaybe(opts.models)]);
  return agentModels.value?.providers?.[providerId]
    ?? cfg.value?.models?.providers?.[providerId]
    ?? Object.entries(agentModels.value?.providers ?? {}).find(([id]) => id.toLowerCase() === providerId.toLowerCase())?.[1]
    ?? Object.entries(cfg.value?.models?.providers ?? {}).find(([id]) => id.toLowerCase() === providerId.toLowerCase())?.[1]
    ?? null;
}

async function liveTest(opts, state) {
  const { provider, model } = findTarget(state, opts.positional);
  const rawProvider = await getRawProvider(opts, provider.id);
  const request = buildRequest({ ...provider, apiKey: rawProvider?.apiKey, token: rawProvider?.token, key: rawProvider?.key, authToken: rawProvider?.authToken }, model);
  const credential = rawProvider?.apiKey || rawProvider?.token || rawProvider?.key || rawProvider?.authToken;
  const controller = new AbortController();
  const started = Date.now();
  const timer = setTimeout(() => {
    controller.abort(new Error(`timeout after ${opts.timeout}ms`));
  }, opts.timeout);
  try {
    const res = await fetch(request.url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${credential}`,
        'x-api-key': credential,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(request.body),
    });
    clearTimeout(timer);
    const text = await res.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = null; }
    return {
      target: `${provider.id}/${model.id}`,
      status: res.ok ? 'ok' : 'http_error',
      httpStatus: res.status,
      latencyMs: Date.now() - started,
      api: request.api,
      url: request.url.replace(/\/[^/]*$/, '/…'),
      responsePreview: redactText(text).slice(0, 800),
      parsedKind: parsed ? Object.keys(parsed).slice(0, 10) : null,
    };
  } catch (error) {
    clearTimeout(timer);
    const elapsed = Date.now() - started;
    const isTimeout = elapsed >= opts.timeout * 0.9 || String(error?.message ?? '').toLowerCase().includes('timeout');
    return {
      target: `${provider.id}/${model.id}`,
      status: isTimeout ? 'timeout' : 'error',
      latencyMs: elapsed,
      api: request.api,
      url: request.url.replace(/\/[^/]*$/, '/…'),
      error: redactText(error?.message ?? String(error)),
    };
  }
}

function redactText(text) {
  if (!text) return text;
  return String(text)
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const state = await loadState(opts);
  if (opts.command === 'status') {
    console.log(JSON.stringify({ ok: true, ...state }, null, 2));
    return;
  }
  if (opts.command === 'list') {
    const providers = opts.provider ? state.providers.filter((p) => p.id.toLowerCase() === opts.provider.toLowerCase()) : state.providers;
    console.log(JSON.stringify({ ok: true, count: providers.length, providers }, null, 2));
    return;
  }
  if (opts.command === 'test') {
    if (!opts.positional) throw new Error('Missing target provider/model');
    const result = await liveTest(opts, state);
    console.log(JSON.stringify({ ok: result.status === 'ok', result }, null, 2));
    return;
  }
  usage(1);
}

main().catch((error) => {
  console.error(JSON.stringify({ ok: false, error: redactText(error?.message ?? String(error)) }, null, 2));
  process.exit(1);
});
