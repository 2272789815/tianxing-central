# 双路线实现计划：OpenClaw 与天行中枢系统

创建时间：2026-04-28 19:32 GMT+8

## Goal

分阶段完成模型管理/Provider 测试能力改进，先做低风险可控原型，再决定是否集成到 OpenClaw CLI 和天行中枢系统。

当前阶段只做 **Phase 1：可控模型诊断原型**：

- 不改 OpenClaw 全局 npm 安装包。
- 不做长时间无输出任务。
- 读取配置时必须避免泄漏完整 API key。
- 输出稳定 JSON，供后续中枢 UI 调用。

## Phases

- [x] Phase 1: 做 workspace 级模型诊断原型脚本，支持 list/status/test，带超时和脱敏 JSON 输出。
- [x] Phase 2: 用原型验证 suanlidao / 当前默认模型等关键 provider，沉淀结果与问题。
- [x] Phase 3: 设计中枢 UI 接入协议/API 形态，不急着改 UI。
- [x] Phase 4: 评估是否需要把原型上游集成进 OpenClaw CLI，给出补丁方案。
- [x] Phase 5: 天行中枢系统落地模型管理页/任务模型选择/fallback 策略。
- [x] Phase 6: 模型配置写入向导：模板表单、预览、安全备份、确认写入、刷新和测试。

## Phase Results

### Phase 1/2

完成 workspace 原型：`openclaw-office/tools/model-diagnostics.mjs`，并验证关键 provider。

### Phase 3

已不只停留在协议设计，实际完成了天行中枢只读 UI 接入：

- Main IPC：`models:diagnostics`、`models:test`。
- Preload API：`window.electronAPI.models.diagnostics/test`。
- Renderer：新增 `ModelHealthView`。
- Sidebar：新增“模型健康”入口。
- `listModels()` 同时合并读取 `openclaw.json` 与 agent `models.json`，避免 UI 模型列表少于实际 provider。
- `npm run build` 通过。

### Phase 4

完成 OpenClaw CLI 上游集成评估，方案写入：

- `openclaw-office/openclaw_models_cli_upstream_proposal.md`

结论：当前不直接改全局 OpenClaw npm 安装包；建议未来新增 `openclaw models inspect`、`openclaw models test <provider/model>`、`openclaw models doctor --fast/--live`，并保持现有 `models status --probe` 不变。

### Phase 5

第一版落地范围已完成：

- 模型管理页：已新增“模型健康”页面，支持 provider/model 列表和单模型测试。
- 任务模型选择：现有任务看板通过 `AgentProfile.model` 传给 `sendGatewayMessage`，模型来源现在由 `listModels()` 合并后的完整 catalog 支撑；下一步可在任务详情里增加显式模型下拉。
- Fallback 策略：当前 OpenClaw config 的 fallbacks 为空；本轮不写配置。建议后续在 UI 加“推荐 fallback”但需用户确认后写入。

### Phase 6

用户提出希望在模型健康模块里直接按模板填写 URL / 模型 ID / Key，然后自动添加可用模型。执行策略：

- 先实现 `models:previewAdd`：生成脱敏写入预览，不改文件。
- 再实现 `models:applyAdd`：自动备份 `openclaw.json` 和 agent `models.json` 后写入。
- UI 增加“添加模型”面板，支持 OpenAI 兼容 / Anthropic Messages / OpenRouter / MiniMax 模板。
- 写入后刷新模型健康页；测试仍由用户点击单模型“测试”触发。

Phase 6 已完成：

- Main 新增安全写入能力：`models:previewAdd` 与 `models:applyAdd`。
- 写入前校验 providerId/modelId/baseUrl/api/apiKey。
- 写入前生成脱敏预览，不输出完整 key。
- 应用写入时自动备份 `openclaw.json` 与 `agents/main/agent/models.json`，备份后缀为 `.bak-model-manager-<timestamp>`。
- 同时写入主配置 `models.providers`、`agents.defaults.models` 和 agent `models.json`。
- UI 新增“+ 添加模型”面板，支持 OpenAI 兼容、Anthropic Messages、OpenRouter、MiniMax 模板。
- `npm run build` 通过。

## Errors

| Time | Error | Decision |
|---|---|---|
| 2026-04-28 18:56 | `openclaw models list --provider suanlidao` 长时间无输出后被 kill | 不把现有 `models list` 作为中枢快速路径，先做可控原型 |
| 2026-04-28 18:56 | `openclaw models status --probe --probe-provider suanlidao` 长时间无输出 | 原型必须强制 timeout，并尽量早输出结构化进度/错误 |
| 2026-04-28 19:38 | 原型输出过 `credentialPreview`，虽然已遮蔽但仍没必要 | 删除所有 credential preview，只保留 `credentialPresent` 布尔值 |
| 2026-04-28 20:40 | 模型健康页一直显示“刷新中”，Provider 为 `-`，但命令行脚本可读到 13 个 provider | Electron main 中 `runModelDiagnostics()` 用了 `process.execPath`，在 Electron 环境可能指向 Electron 可执行文件而不是 Node；改为 `resolveNodeExecutable()` 优先用 `npm_node_execpath` / `NODE` / `node`，并给诊断子进程加 timeout |

## Current Decision

Phase 1 先实现 `openclaw-office/tools/model-diagnostics.mjs`：

```bash
node openclaw-office/tools/model-diagnostics.mjs list
node openclaw-office/tools/model-diagnostics.mjs status
node openclaw-office/tools/model-diagnostics.mjs test <provider/model> --timeout 30000
```

如果无法安全调用真实模型，至少先完成配置解析、脱敏输出、timeout 框架和错误分类。
