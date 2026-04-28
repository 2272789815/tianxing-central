# 天行中枢系统

基于 OpenClaw Gateway 的 Electron 桌面端 AI 指挥中心。当前项目已从原始 OpenClaw Office 重构为“天行中枢系统”，重点解决：

- 后台模型配置变更后，桌面端仍显示旧模型的问题
- 旧 demo 风格界面不美观、不统一的问题
- Agent、记忆、设置、历史导出缺少真实持久化的问题
- 手动测试缺少诊断和 checklist 的问题

## 当前能力

### 视觉与体验

- 深色玻璃态“天行中枢系统”统一视觉
- 多智能体指挥台
- 任务调度看板
- 模型健康检查与模型配置写入向导
- 记忆中心
- 工具链矩阵
- 协作可见性控制
- 多模型会诊竞技场
- 历史导出
- 系统诊断
- 手测清单
- 全局 Toast 通知

### 模型与 Gateway

- 动态读取 OpenClaw 模型配置
- 支持从以下来源合并模型目录：
  - `%USERPROFILE%/.openclaw/openclaw.json`
  - `%USERPROFILE%/.openclaw/agents/main/agent/models.json`
- 模型健康页默认只展示 `agents.defaults.models` 中已配置启用的模型
- 可切换查看全部发现到的 provider/model
- 支持单模型真实调用测试，测试结果可持久化到本地忽略文件
- 支持通过模板添加模型配置：OpenAI 兼容、Anthropic Messages、OpenRouter、MiniMax
- 添加模型时采用“预览 → 自动备份 → 确认写入 → JSON 校验 → 刷新”的安全流程
- `chat.send` 会携带 `model` 参数，支持模型覆盖链路
- Gateway 在线状态显示

### Agent 与会话

- Agent 注册表可视化编辑
- Agent 可新增、删除、恢复默认、修改角色/模型/状态/职责
- Agent 配置持久化到：
  - `%USERPROFILE%/.openclaw/agents/main/agent/office-settings.json`
- 聊天快照自动保存
- 历史导出支持 Markdown/TXT

### 文件与记忆

- 安全 workspace 文件 API
- 路径限制在：
  - `%USERPROFILE%/.openclaw/workspace`
- 记忆文件列表读取
- 记忆文件预览与编辑
- 单文件预览限制 1MB

### 测试与诊断

- ESLint 9 flat config
- 自动化 smoke 检查
- 系统诊断页
- 模型健康检查页
- 手测 checklist
- Markdown 测试报告导出

## 常用命令

```bash
npm run dev       # 开发模式
npm run build     # 生产构建
npm run smoke     # 结构化冒烟检查
npm run verify    # build + smoke
npm run lint      # ESLint 检查
npm run build:win # Windows 打包
```

手测前建议运行：

```bash
npm run lint
npm run verify
```

## 推荐手测流程

1. 启动 OpenClaw Gateway。
2. 启动天行中枢系统：
   ```bash
   npm run dev
   ```
3. 打开“系统诊断”页，确认：
   - Gateway 在线
   - 模型数量正常
   - Agent 数量正常
   - `office-settings.json` 路径正确
4. 打开“模型健康”页，确认已配置模型、测试结果和添加模型向导正常。
5. 打开“手测清单”页。
6. 按内置测试逐项执行。
7. 对失败项填写备注。
8. 导出 Markdown 测试报告。

## 关键文件

```text
src/main/index.ts                         # Electron 主进程、Gateway、IPC、文件/设置/诊断 API
src/preload/index.ts                      # contextBridge 暴露 API
src/renderer/src/App.tsx                  # 主 UI 路由与页面入口
src/renderer/src/contexts/ModelCatalogContext.tsx
src/renderer/src/contexts/ToastContext.tsx
src/renderer/src/components/AgentWorkspace.tsx
src/renderer/src/components/AgentManager.tsx
src/renderer/src/components/MemoryBrowser.tsx
src/renderer/src/components/DiagnosticsView.tsx
src/renderer/src/components/ModelHealthView.tsx
src/renderer/src/components/TestChecklistView.tsx
scripts/smoke-check.cjs                   # 自动化冒烟检查
```

## 运行时配置

Office 运行时配置保存到：

```text
%USERPROFILE%/.openclaw/agents/main/agent/office-settings.json
```

目前包含：

- `agents`
- `sessions`
- `tools`
- `skills`
- `visibility`
- `updatedAt`

## 注意事项

- 工具链/技能开关当前是 Office 运行时偏好，不直接修改 OpenClaw 核心安全策略。
- `sessions:list` 当前读取 Office 缓存，为后续真实 Gateway session API 预留入口。
- 多模型会诊已经传递 `model` 参数，但最终是否生效取决于 Gateway `chat.send` 对 model override 的支持。
- 记忆中心只允许访问 workspace 内文件，避免越权读取。
- 模型配置写入会自动备份 OpenClaw 配置文件，备份文件不会进入 Git。
- API Key、模型测试结果、本地环境文件不会提交到公开仓库。

## 验收测试清单

第一版可执行的验收测试清单位于：

```text
FINAL_TEST_CHECKLIST.md
```

覆盖范围包括：启动诊断、Agent 注册表、多模型会诊、任务看板、历史导出、记忆中心、设置持久化、文件拖拽、手测报告、自动回归和可知边界确认。
