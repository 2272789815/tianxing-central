# 双路线改进计划：OpenClaw 与天行中枢系统

创建时间：2026-04-27 22:45 GMT+8

## Goal

基于今天对 `ccswitch` / `cccs` / `ccapi` / `claudectx` 的调研，形成两版明天可执行的改进计划：

1. **OpenClaw 原生改进计划**：偏底层能力，面向模型 provider 管理、真实调用测试、profile 切换、fallback/auto 选择。
2. **天行中枢系统改进计划**：偏产品界面和任务流，面向模型管理页、任务看板模型选择、健康状态可视化、用户可操作性。

要求：今晚只产出计划，不实现；明天按计划开工。

## Phases

- [x] Phase 1: 总结外部工具调研结论
- [x] Phase 2: 制定 OpenClaw 原生改进计划
- [x] Phase 3: 制定天行中枢系统改进计划
- [x] Phase 4: 标注优先级、依赖、风险和明天第一步

## Errors

| Time | Error | Decision |
|---|---|---|
| 2026-04-27 22:45 | memory_search 未命中刚写入的记忆 | 直接使用当前会话上下文和 `memory/2026-04-27.md` 中已写内容继续规划 |

## Current Decision

不建议直接把 `ccapi` / `claudectx` 等工具作为 OpenClaw 依赖；建议吸收其设计，做 OpenClaw 原生能力，并在天行中枢系统里提供可视化入口。
