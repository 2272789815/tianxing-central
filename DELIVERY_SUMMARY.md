# 天行中枢系统交付总结

## 已完成

### 1. 品牌与视觉

- 项目命名统一为“天行中枢系统”
- 修复 Tailwind 未生效问题
- 补充 `postcss.config.js`
- 主界面、工作台、任务看板、设置页、记忆中心、工具链、协作面板、多模型对比、历史导出、诊断页、手测清单完成统一视觉

### 2. 动态模型链路

- 主进程读取 OpenClaw 配置和 runtime 模型缓存
- 前端 ModelCatalogContext 统一提供模型目录
- UI 不再硬编码旧模型
- Gateway `chat.send` 参数携带 `model`

### 3. Agent 与多模型

- Agent 注册表可视化编辑
- Agent 配置持久化
- 工作台使用运行时 Agent 列表
- 多模型会诊使用运行时 Agent 并传递 model override

### 4. 文件与记忆

- workspace 安全文件 API
- 路径防逃逸
- 记忆文件列表、预览、编辑、保存
- 文件大小预览限制

### 5. 设置与持久化

- Office 设置持久化到 `office-settings.json`
- 工具链偏好持久化
- 技能偏好持久化
- 协作可见性持久化
- 聊天 session 快照持久化

### 6. 反馈与诊断

- 全局 Toast 通知
- 系统诊断页
- 复制诊断报告
- 手测清单
- 测试报告导出

### 7. 自动化验证

- ESLint 9 flat config
- `npm run smoke`
- `npm run verify`
- 结构化源码断言
- 旧 demo 样式残留扫描

## 最终验证

- `npm run lint` ✅
- `npm run verify` ✅

## 后续 TODO

### 高优先级

1. 接入真实 Gateway session list API，替换当前 Office settings cache。
2. 确认 Gateway `chat.send` 对 `model` override 的真实支持情况。
3. 工具链/技能开关如果需要影响核心行为，应接 OpenClaw 正式配置/策略接口。
4. 做一轮完整人工手测，使用内置“手测清单”导出报告。

### 中优先级

1. Agent 注册表增加导入/导出。
2. 历史导出增加搜索和批量导出。
3. 记忆中心增加新建文件、删除文件、变更 diff。
4. 诊断页增加一键打开配置目录。
5. 多模型会诊增加差异高亮。

### 低优先级

1. 打包 Windows 安装包。
2. 增加自动更新。
3. 增加端到端 UI 测试。
4. 增加主题切换。

## 建议手测入口

1. 系统诊断
2. 手测清单
3. 设置 → 智能体
4. 智能体工作台
5. 顶部多模型会诊
6. 记忆中心
7. 历史导出
