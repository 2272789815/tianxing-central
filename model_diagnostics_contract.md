# Model Diagnostics Prototype Contract

File:

```bash
openclaw-office/tools/model-diagnostics.mjs
```

## Commands

```bash
node openclaw-office/tools/model-diagnostics.mjs status
node openclaw-office/tools/model-diagnostics.mjs list
node openclaw-office/tools/model-diagnostics.mjs list --provider suanlidao
node openclaw-office/tools/model-diagnostics.mjs test minimax/MiniMax-M2.7 --timeout 15000
node openclaw-office/tools/model-diagnostics.mjs test suanlidao/deepseek-v3.2 --timeout 10000
```

## Safety

- Read-only.
- Does not modify OpenClaw config.
- Does not print API keys, tokens, SecretRefs, passwords, or masked previews.
- Only exposes `credentialPresent: true/false`.
- Live tests always have a hard timeout.

## JSON Output Shape

### `status`

```json
{
  "ok": true,
  "loadedAt": "ISO timestamp",
  "config": { "path": "...", "ok": true },
  "models": { "path": "...", "ok": true },
  "defaults": {
    "model": { "primary": "Test/gpt-5.5", "fallbacks": [] },
    "configuredModelKeys": ["..."]
  },
  "providers": []
}
```

### `list`

```json
{
  "ok": true,
  "count": 1,
  "providers": [
    {
      "id": "suanlidao",
      "sources": ["openclaw.json", "agent/models.json"],
      "baseUrl": "https://api.mytokenland.com/v1",
      "api": "anthropic-messages",
      "credentialPresent": true,
      "modelCount": 2,
      "models": []
    }
  ]
}
```

### `test`

```json
{
  "ok": false,
  "result": {
    "target": "suanlidao/deepseek-v3.2",
    "status": "timeout | ok | http_error | error",
    "httpStatus": 200,
    "latencyMs": 10007,
    "api": "anthropic-messages",
    "url": "https://api.mytokenland.com/v1/…",
    "error": "timeout after 10000ms"
  }
}
```

## Current Validation Results

- `status`: OK, detects 13 providers.
- `list --provider suanlidao`: OK, returns 2 models, no credential leakage.
- `test minimax/MiniMax-M2.7 --timeout 15000`: OK, HTTP 200, ~1370ms.
- `test Test/gpt-5.5 --timeout 5000`: HTTP 503, `model_not_found` / no available channel.
- `test suanlidao/deepseek-v3.2 --timeout 10000`: timeout.
- `test suanlidao/doubao-seed-2.0-code --timeout 10000`: timeout.

## Suggested UI Mapping

- `ok`: green.
- `http_error`: red/orange with HTTP code and sanitized provider error.
- `timeout`: orange, user can retry with longer timeout.
- `error`: red, show sanitized error.
- `latencyMs`: display as response time.
