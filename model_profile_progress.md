# Progress: 双路线模型管理改进计划

## 2026-04-27 22:45

- 用户要求今晚先出两版改进计划，明天再实现：
  1. 针对 OpenClaw 的底层/原生改进计划。
  2. 针对天行中枢系统的产品/UI/任务流改进计划。
- 已创建规划文件：
  - `openclaw-office/model_profile_improvement_plan.md`
  - `openclaw-office/model_profile_findings.md`
  - `openclaw-office/model_profile_progress.md`
- 当前结论：重点参考 `ccapi` 的 `ping/test/auto/use` 思路，但实现为 OpenClaw 原生能力；天行中枢系统只做可视化入口和任务流集成。

## 2026-04-28 18:56

- 用户确认开始实现。
- 先探查 OpenClaw 已有 CLI 能力，发现 OpenClaw 2026.4.15 已内置 `openclaw models` 命令：
  - `openclaw models list`
  - `openclaw models status`
  - `openclaw models status --probe`
  - `openclaw models set/fallbacks/auth/aliases/...`
- 已读关键 dist 文件：
  - `dist/run-main-BBeVm29G.js`：路由里已有 `models-list` 和 `models-status`。
  - `dist/models-o0sJLje6.js`：已有 `modelsListCommand`、`modelsStatusCommand`，并且 `models status --probe` 内部会用 `runEmbeddedPiAgent` 做 live probe，prompt 为 `Reply with OK. Do not use tools.`。
- 验证结果：
  - `openclaw models --help` 正常。
  - `openclaw models status --help` 正常，支持 `--probe`、`--probe-provider`、`--probe-timeout`、`--probe-concurrency`、`--probe-max-tokens`、`--json`。
  - `openclaw models list --help` 正常。
  - `openclaw models status --plain` 正常，当前默认模型为 `test/gpt-5.5`。
  - `openclaw models status --json` 正常，能输出 auth/provider 概览；suanlidao auth 来源显示为 `models.json: ~\.openclaw\agents\main\agent\models.json`，key 已被 mask。
  - `openclaw models list --provider suanlidao --json` 和 `--plain` 都长时间无输出，最终被 SIGKILL。初步判断：`models list` 可能在执行模型 registry/discovery/availability lookup 时卡住，不适合作为 UI 快速路径。
  - `openclaw models status --probe --probe-provider suanlidao --probe-timeout 200000 --probe-concurrency 1 --probe-max-tokens 8 --json` 长时间无输出，手动 kill。说明现有 live probe 能力存在，但对 suanlidao 这类慢 provider 的 CLI 体验不够可控。
- 当前技术决策：不要马上改全局 npm 安装包；先在 `openclaw-office` 或 workspace 做一个可控的模型诊断原型脚本/API：
  1. 直接读取 active OpenClaw config/model registry，安全列出 provider/model/api/base/auth-present。
  2. 用可控 timeout 测试指定模型，输出 JSON 行或完整 JSON，适合中枢 UI 消费。
  3. 若原型稳定，再决定是否集成成 OpenClaw CLI 子命令或中枢内置工具。

## 2026-04-28 19:32-19:45

- 用户要求“分阶段完成”，新建实现计划：`openclaw-office/model_profile_implementation_plan.md`。
- 完成 Phase 1/2：
  - 新增 `openclaw-office/tools/model-diagnostics.mjs`。
  - 新增 `openclaw-office/model_diagnostics_contract.md`。
- 原型能力：
  - `status`：读取 `openclaw.json` 与 agent `models.json`，合并 provider，输出默认模型和 provider 列表。
  - `list --provider <id>`：快速列出指定 provider，不走 OpenClaw registry/discovery 慢路径。
  - `test <provider/model> --timeout <ms>`：直接发 minimal completion 请求，强制 timeout，输出 `ok/http_error/timeout/error`。
- 安全处理：
  - 不写配置。
  - 不输出 key/token preview，只输出 `credentialPresent`。
  - response/error 做基础 redaction。
- 实测结果：
  - `node openclaw-office/tools/model-diagnostics.mjs status`：OK，识别 13 个 provider。
  - `node openclaw-office/tools/model-diagnostics.mjs list --provider suanlidao`：OK，识别 deepseek-v3.2 与 doubao-seed-2.0-code。
  - `node openclaw-office/tools/model-diagnostics.mjs test minimax/MiniMax-M2.7 --timeout 15000`：OK，HTTP 200，约 1370ms。
  - `node openclaw-office/tools/model-diagnostics.mjs test Test/gpt-5.5 --timeout 5000`：HTTP 503，错误为 `model_not_found` / no available channel。
  - `node openclaw-office/tools/model-diagnostics.mjs test suanlidao/deepseek-v3.2 --timeout 10000`：timeout。
  - `node openclaw-office/tools/model-diagnostics.mjs test suanlidao/doubao-seed-2.0-code --timeout 10000`：timeout。
- 下一阶段：接入天行中枢系统 UI/API，优先做只读模型健康页或本地 IPC handler。

## 2026-04-28 19:42-19:48

- Phase 3/4/5 推进完成：
  - UI 新增“模型健康”页面：`src/renderer/src/components/ModelHealthView.tsx`。
  - Sidebar 新增入口：`模型健康`。
  - Main IPC 新增：`models:diagnostics`、`models:test`。
  - Preload API 新增：`window.electronAPI.models.diagnostics/test`。
  - Type 声明更新：`src/renderer/src/env.d.ts`。
  - `listModels()` 改为合并读取 `openclaw.json` 与 agent `models.json`。
  - 构建验证：`npm run build` 通过。
- OpenClaw CLI 上游方案已写入：`openclaw-office/openclaw_models_cli_upstream_proposal.md`。
- Phase 5 的“fallback 策略”本轮不写配置，只记录建议：当前 fallbacks 为空，后续 UI 可根据健康测试推荐 `minimax/MiniMax-M2.7` 作为 fallback，但必须经用户确认再写入。

## 2026-04-28 20:27-20:36

- 用户提出希望模型健康模块可以直接按模板填写 URL / 模型 ID / Key，然后自动添加 OpenClaw 可用模型。
- 已完成 Phase 6：模型配置写入向导。
- Main 侧新增：
  - `models:previewAdd`：校验输入并生成脱敏写入预览，不改文件。
  - `models:applyAdd`：备份后写入 `openclaw.json` 与 `agents/main/agent/models.json`。
- Preload 暴露：
  - `window.electronAPI.models.previewAdd(input)`
  - `window.electronAPI.models.applyAdd(input)`
- UI 侧新增“+ 添加模型”面板，支持模板：
  - OpenAI 兼容
  - Anthropic Messages 兼容
  - OpenRouter
  - MiniMax
- 写入安全策略：
  - providerId/modelId 字符集校验。
  - baseUrl 必须是 http/https。
  - api 必须是受支持 adapter。
  - apiKey 必填，但预览只显示脱敏版。
  - 写入前自动备份两个配置文件，后缀 `.bak-model-manager-<timestamp>`。
  - 写入后重新 parse JSON 确认文件有效。
- `npm run build` 通过。

## 2026-04-28 20:48

- 用户反馈模型健康页检索出来很多不认识的模型，期望默认只看到当前 OpenClaw 配置启用的 6 个模型：
  - `Test/gpt-5.5`
  - `minimax/MiniMax-M2.7`
  - `minimax/MiniMax-VL-01`
  - `suanlidao/deepseek-v3.2`
  - `suanlidao/doubao-seed-2.0-code`
  - `openai/gemini-3.1-pro-high`
- 结论：原 UI 默认展示所有从 `openclaw.json` + agent `models.json` 发现到的模型，混入了候选 catalog，不适合默认展示。
- 修复：模型健康页默认只显示 `state.defaults.configuredModelKeys` 中的已配置模型；新增“显示全部发现模型”开关用于高级排查。
- 用户以为后台能看到测试数据；实际旧版测试结果只存在 renderer state，不会持久化。
- 修复：新增 `models:testHistory`，`models:test` 成功后写入 `openclaw-office/model-test-results.json`，页面加载时回读历史测试结果和测试时间。
- `npm run build` 通过。

- 用户截图显示模型健康页 Provider 为 `-` 且按钮一直是“刷新中...”。
- 排查发现命令行直接运行 `node openclaw-office/tools/model-diagnostics.mjs status` 能读到 13 个 provider，说明不是配置没有数据。
- 根因：Electron main 中 `runModelDiagnostics()` 用了 `process.execPath` 启动子进程；在 Electron 环境中它可能指向 Electron 可执行文件而不是 Node，导致诊断子进程无法正常返回，UI 一直 loading。
- 修复：新增 `resolveNodeExecutable()`，优先使用 `npm_node_execpath` / `NODE` / `node`；同时给诊断子进程加 timeout，避免页面无限“刷新中”。
- 重新运行 `npm run build`，构建通过。
