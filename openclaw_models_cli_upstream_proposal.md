# OpenClaw Models CLI Upstream Proposal

创建时间：2026-04-28 19:43 GMT+8

## 背景

OpenClaw 2026.4.15 已有：

```bash
openclaw models list
openclaw models status
openclaw models status --probe
```

但本次验证发现两个 UI/自动化不友好的点：

1. `openclaw models list --provider suanlidao --json|--plain` 可能在 registry/discovery/availability lookup 阶段长时间无输出。
2. `openclaw models status --probe --probe-provider suanlidao` 也可能长时间无输出，不适合作为天行中枢同步快速健康检查。

因此不建议立刻把 workspace 原型整体塞进 OpenClaw；更好的上游方向是补一个 **fast/read-only/live-test** 子命令层。

## 建议新增命令

### 1. `openclaw models inspect`

快速读取本地配置，不做网络 discovery。

```bash
openclaw models inspect
openclaw models inspect --provider suanlidao
openclaw models inspect --json
```

要求：

- 只读。
- 合并 `openclaw.json` 与 agent `models.json`。
- 不打印 API key/token。
- 输出 provider/baseUrl/api/modelCount/models/credentialPresent。
- 不访问远程 registry，不做 availability lookup。

### 2. `openclaw models test <provider/model>`

针对单个模型做 minimal live request。

```bash
openclaw models test minimax/MiniMax-M2.7 --timeout 15000 --json
openclaw models test suanlidao/deepseek-v3.2 --timeout 10000 --json
```

要求：

- 默认 timeout 15s，可配置。
- 输出 `ok/http_error/timeout/error`。
- 输出 latencyMs/httpStatus/api/url-redacted/error-redacted。
- 严格脱敏 response/error 中的 key/token。
- 不走 full agent runtime，不调用工具，不写 transcript。

### 3. `openclaw models doctor --fast`

批量检查 provider 配置完整性，不默认 live test。

```bash
openclaw models doctor --fast --json
openclaw models doctor --live --provider suanlidao --timeout 10000 --json
```

`--fast`：只看本地配置。  
`--live`：对候选模型做有限并发 live test。

## 不建议的做法

- 不建议让 UI 直接调用 `models status --probe` 作为唯一健康检查，因为它会进入 embedded agent probe 路径，行为更重、输出更晚。
- 不建议在 `models list` 里混入 live test；list 应该保持快速、可预测。
- 不建议打印任何 credential preview，即使是 mask 后的前后缀也没有必要。

## 可以复用的 workspace 原型

当前原型：

```bash
openclaw-office/tools/model-diagnostics.mjs
```

可作为上游实现参考，但进入 OpenClaw 时应该改成 TypeScript 模块，并复用现有配置读取/SecretRef/provider adapter 体系。

## 迁移建议

1. 把配置合并/脱敏逻辑放到 `src/commands/models/inspect.*`。
2. 把 live request 构造放到 `src/commands/models/test.*`。
3. CLI 路由层加入：
   - `models-inspect`
   - `models-test`
   - 可选 `models-doctor`
4. 保持 `models status --probe` 原行为不变，避免破坏现有用户。
5. 天行中枢在检测到新 CLI 可用后，可从 workspace 脚本切换到 `openclaw models inspect/test --json`。

## 当前验证结论

- 需要上游集成，但优先级低于中枢 UI 只读健康页。
- 当前 workspace 原型足以支撑 UI 第一版。
- 上游集成前应先定位 `models list --provider suanlidao` 卡住的具体原因；可能是 catalog availability/discovery 远程请求缺 timeout 或输出阶段太晚。
