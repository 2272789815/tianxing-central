# Findings: 模型配置切换与测试能力调研

## Key Findings

- `ksred/ccswitch`：主要是 git worktree/session 管理，不是 API provider 切换器。对多任务隔离有参考价值，但不是我们当前模型接入问题的核心解法。
- `breakstring/cccs`：Claude Code 桌面托盘配置切换器，切换 `~/.claude/settings.json` 及同目录 profile 文件。适合参考“profile 状态显示/一键切换/配置匹配检测”。
- `4xian/claude-codex-api` / `@4xian/ccapi`：最值得参考。能力包括 API 配置切换、环境变量管理、延迟测试、真实可用性测试、自动选择最优配置。与 OpenClaw 的 provider/model 管理诉求高度相关。
- `foxj77/claudectx`：完整 Claude Code profile 管理器，包含 `settings.json`、`CLAUDE.md`、权限、MCP、备份、回滚、导入导出、健康检查。适合参考 profile 生命周期设计。

## Technical Decisions

- OpenClaw 不应直接依赖这些工具，因为它们主要操作 Claude Code 的 `~/.claude/settings.json` 和环境变量；OpenClaw 的主配置是 `C:\Users\YoullGain\.openclaw\openclaw.json`。
- 应做 OpenClaw 原生版能力：`models list/test/ping/auto/profile`。
- 天行中枢系统应把这些底层能力产品化为“模型管理 / Provider 健康 / 任务执行模型选择 / 自动 fallback 策略”。

## Open Questions

- OpenClaw 当前 CLI 是否已有模型测试命令；若无，需要加在哪一层：CLI command、Gateway API、还是 agent runtime helper？
- OpenClaw provider adapter 是否能统一暴露 dry-run / minimal completion 测试接口？
- 是否允许 UI 写入 `openclaw.json`，还是必须通过 gateway/CLI 安全写入？

## 2026-04-28 Implementation Findings

- OpenClaw 2026.4.15 已有 `openclaw models status --probe`，但 suanlidao 探测会长时间无输出，不适合直接作为天行中枢 UI 的同步快速诊断接口。
- `C:\Users\YoullGain\.openclaw\openclaw.json` 内有 `models.providers`，包含 `Test`、`test`、`openai`、`minimax`、`suanlidao` 等 provider；`agents.defaults.models` 列出当前配置/允许模型。
- `C:\Users\YoullGain\.openclaw\agents\main\agent\models.json` 也有 provider 定义，数量更多；OpenClaw status 显示 suanlidao auth 来源是这里。
- 原型脚本应优先合并读取 `openclaw.json` 与 agent `models.json`，并对 `apiKey/token/secret/password/auth` 字段严格脱敏。
- 已完成 `openclaw-office/tools/model-diagnostics.mjs` 原型，支持 `status/list/test`，输出 JSON，强制 timeout。
- 为避免泄漏，原型最终不输出 credential preview，只输出 `credentialPresent`。
- 验证结果：`minimax/MiniMax-M2.7` 可用，约 1370ms；`Test/gpt-5.5` 返回 503/model_not_found；`suanlidao/deepseek-v3.2` 与 `suanlidao/doubao-seed-2.0-code` 10s timeout。
- UI 契约已写入 `openclaw-office/model_diagnostics_contract.md`。
- 天行中枢 UI 已接入只读模型健康页：`src/renderer/src/components/ModelHealthView.tsx`。
- Electron main 已增加 IPC：`models:diagnostics`、`models:test`，通过 child process 调用原型脚本，避免 renderer 直接读敏感配置。
- `listModels()` 已改为合并读取 `openclaw.json` 与 `agents/main/agent/models.json`，解决之前模型 catalog 只看主配置的问题。
- `npm run build` 已通过。

