# Task Plan

## Goal
今天推进天行中枢任务看板最终版方向：把任务看板从三列便签升级为可执行、可追踪、可恢复的任务卡片系统，并继续打通会议任务导入；分段实现但以用户当天可测试为目标。

## Phases
- [x] Phase 1: 读取并确认桌面任务清单需求方向
- [x] Phase 2: 升级 Task 数据模型与 TaskBoard UI 为五泳道任务卡片系统
- [x] Phase 3: 增加任务详情侧栏、状态校验、执行日志、阻塞/恢复字段
- [x] Phase 4: 改造 DB 保存为 taskJson 兼容完整 Task 字段，同时保留旧字段迁移
- [x] Phase 5: 改造会议任务导入为新版 Task 字段，保留限量和去重
- [x] Phase 6: 跑 build / smoke / lint 验证
- [x] Phase 7: 增强“草案勾选/编辑导入”
- [x] Phase 8: 继续增强执行闭环：继续任务、阻塞恢复、任务输出/产物记录
- [x] Phase 9: 真正调用指定 Agent 执行任务并写回日志/产物
- [x] Phase 10: 补全任务/会话双向链接、首页摘要、恢复上下文包
- [x] Phase 11: 任务看板中文化与详情侧栏减拥挤
- [x] Phase 12: 详情侧栏改为 Tab 分页，进一步降低拥挤感
- [x] Phase 13: 详情改为覆盖式大抽屉 / 近全屏详情模式

## Errors
| Time | Error | Recovery |
|---|---|---|
| 2026-04-26 15:40 | planning init bash unavailable on Windows | Manually created planning files |
| 2026-04-26 16:12 | JSX parse error from extra `}` after consultationStarted block | Removed extra brace, reran build/smoke/lint successfully |
| 2026-04-26 23:20 | JSX parse error from extra `}` after TaskBoard description truncation | Removed extra brace, reran build/smoke/lint successfully |
| 2026-04-27 19:56 | PowerShell 不支持当前调用方式里的 `npm run smoke && npm run lint` | 分开执行 `npm run smoke` 和 `npm run lint`，均通过 |
| 2026-04-27 20:59 | 任务看板中文化中途 lint 发现 `executorTypeLabel` 未使用，随后会话超时/killed | 恢复后把执行类型/状态/日志/恢复包都接入中文标签，重新 build/smoke/lint 通过 |
