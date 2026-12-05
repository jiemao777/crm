# UI-B Agent 离线修复与本机收尾验收（2026-10-17）

用户回复“是的”，明确同意将“Agent 不可用时显示离线提示并停止无效会话流重连”纳入第 3 步。该修复及最终本机候选验收已通过，**固定计划第 3 步完成**。Ubuntu 未发布、未访问；Pangoo 未导入或启用。既有暂缓范围不变。

## 当前运行版本

| 项目 | 当前结果 |
| --- | --- |
| 本机入口 | `http://localhost:3200/ingcho` |
| App 目录／BUILD_ID | `.next-quality-local-20261017-r4`／`lFFfczAgT06q8yOEeJ1fo` |
| Supervisor／API／App PID | 43256／79244／15080 |
| 启动方式 | 既有启动器 `--api-app-only`，未启动 Agent |
| Agent 2012 | 无监听 |
| API 四项开关 | 启动 guard 直接读取均为字符串 `false`；App 继承启动器关闭配置，未另做进程内读取 |
| 工作副本 | `crm_ingcho_preview_view_86b1264bc6b281e0`／55440，未换库 |
| 主 profile／Temp manifest／实际页面 | 均为上述 r4，运行回执完整 |

r8、r9、质量 r1 和中间 r3 构建均保留。r1／r3 是历史候选，不将它们各自的证据冒充 r4。回退时只选择明确记录的构建，用既有启动器保持 `--api-app-only`；不能使用会启动 Agent 的旧重启脚本。API 运行工作区源码，切 App 目录不代表回退 API。

## 复现、原因与修复

命令 `cd apps/app && bun test ./test/agent-offline.spec.ts` 最初稳定失败：一次 `loadThread` 在 1.5 秒内尝试 **12 次**失败流请求，期望为 1。证据：[red.log](../../.scratch/execution-20261017-offline-r3/red.log)。

核对了 SDK 默认重连、页面查询重复触发、离线后 live session 挂载三个方向。最小复现没有 React、页面轮询或多个调用者，仍触发 12 次请求，确认 SDK 默认流重连是这段突发请求的直接来源。页面中的摘要读取也调用 `loadThread`，所以即使没有主动打开助手仍可能发生。没有证明旧 r8 在相同状态下的错误次数，不将它描述为 r1 独有回归。

按安装版本的 eve 文档与类型实现限定修复：

- 新增经现有登录会话校验的 `GET /api/agent/health`。由 App 服务端检查固定配置的 Agent 健康端点，使用短时桥接身份、不转发 Cookie、不跟随重定向、2 秒超时、`no-store`。响应只含 `available` 布尔值，不返回地址、令牌或底层错误。匿名请求为 401；配置缺失或 Agent 不可用为正常能力状态 `available:false`。
- `loadThread` 先检查可用性。已知离线时直接使用原有权限过滤的会话归档，不发起流请求。
- 已安装 SDK 的 `snapshot()` 没有重连策略参数。改用其公开 `stream({follow:false, streamReconnectPolicy:{reconnect:false}})` 有界读取，并使用 SDK 更新的会话 cursor；没有手写 NDJSON、修补依赖或改 Agent 运行时。在线完整前缀、continuation token 和 cursor 有回归测试。
- 助手显示离线提示、提供显式“重新连接”。不自动轮询离线状态；已知离线时禁用发送、建议问题和待答选项，但保留可编辑的本地草稿及归档内容。手动重连失败不清空草稿。
- 发送流也显式关闭自动重连；错误后再检查可用性，不把所有业务错误直接归为 Agent 离线。未改原 `/eve/v1/*` 代理的 401／502 语义，也没有过滤应用错误来通过控制台门槛。
- 新固定文案支持 zh、zh-Hant、en。繁体映射是项目的精确文本表，不是自动简繁转换，已补上新提示的映射与回归断言。

产品文件为 `apps/app/lib/agent-session.ts`、`apps/app/lib/agent-health.ts`、`apps/app/app/api/agent/health/route.ts`、`apps/app/components/crm/agent-thread.tsx`、`apps/app/lib/i18n-core.ts`、`apps/app/lib/traditional-ui-text.ts`、`apps/app/test/agent-offline.spec.ts`。未改产品 Nest API、Agent 工具、schema 或环境变量。

## 最终 r4 验收

证据目录：[execution-20261017-offline-r4](../../.scratch/execution-20261017-offline-r4/)。

| 检查 | 结果／证据 |
| --- | --- |
| 前端全量单元 | **330 pass／0 fail，10,539 断言，64 文件**；[日志](../../.scratch/execution-20261017-offline-r4/app-unit-all.log)。数据库指向端口 1，四开关关闭，不是真实集成或发信验收 |
| TypeScript | `tsc --noEmit --incremental false` 退出 0；[日志](../../.scratch/execution-20261017-offline-r4/typecheck.log) |
| 三语新文案 | [copy-check.log](../../.scratch/execution-20261017-offline-r4/copy-check.log) 与永久单元测试均通过 |
| 独立构建 | [build.json](../../.scratch/execution-20261017-offline-r4/build.json)；805 个选定源码／配置文件构建前后哈希一致；`next-env.d.ts` 自动改写后恢复原字节并与备份哈希核对 |
| 实际候选页面 | **9 场景／70 检查通过**；[回执](../../.scratch/execution-20261017-offline-r4/r1-actual-browser.json)。客户、邮件、公海、联系人、工作台、询盘、设置、邮件设置及真实客户详情 |
| 离线交互 | **13 检查通过**；[回执](../../.scratch/execution-20261017-offline-r4/r1-offline-interactions.json)。离线提示、禁用发送、可编辑草稿、手动重连失败仍保留草稿、等待 15 秒、390px 无文档溢出且提示滚入实际视口 |
| 已有会话 | 全局助手显示归档的 **4 条消息**，离线提示及禁用发送成立；[回执](../../.scratch/execution-20261017-offline-r4/global-offline-state.json) |
| 完整控制台门槛 | **107 条、未截断、应用错误 0**；[完整记录](../../.scratch/execution-20261017-offline-r4/full-actual-console.json)。沿用既有门槛，仅排除浏览器扩展来源，不忽略 502 |
| 独立定向网络 | **91 请求、0 丢弃、2 次可用性请求均 200、0 会话流请求**，显式重连后等待 15 秒；无 mock、rule 或 replay；[回执](../../.scratch/execution-20261017-offline-r4/focused-r1/focused-network-verification.json) |
| 运行与保护 | 60 次 API／App 健康检查、0 失败，每次 App 核对 BUILD_ID；匿名能力查询 401；[回执](../../.scratch/execution-20261017-offline-r4/operational-verification.json) |
| 业务数据 | 全部浏览器操作结束后，27 公司／25 联系人／1,063 邮件消息／1 邮箱的有序全行摘要及数量不变，170 迁移；[最终核对](../../.scratch/execution-20261017-offline-r4/business-final.json)。不是全库无写入断言 |
| 汇总 | [quality-verification.json](../../.scratch/execution-20261017-offline-r4/quality-verification.json)：`passed:true`、`qualityGatePassed:true`、`stage3Complete:true` |

实际邮件列表有数据，CRM 归档／回收站无重复前缀，阅读区仍为空。没有打开邮件正文、发消息、发信、同步、保存业务表单、改语言偏好或登出用户。自有 Agent Window `kqyz` 和定向捕获窗口均已停止，清理回执无失败。没有借用用户标签或提取凭据。

可视截图：[桌面离线与草稿](../../.scratch/execution-20261017-offline-r4/r1-offline-retry-desktop.png)、[390px 提示与重连入口](../../.scratch/execution-20261017-offline-r4/r1-offline-narrow.png)、[全局归档](../../.scratch/execution-20261017-offline-r4/global-offline-history.png)。截图含本地业务信息，仅保存在项目内。

## 保留的失败与证据边界

- 中间 r3 已通过页面检查，但补查发现新提示缺少繁体精确映射，因此没有将该候选作为最终收尾版；补齐后重新测试、构建及实际复验为 r4。
- r3 构建首次回执校验错误地把 `next-env.d.ts` 与被 `rg --files` 忽略的缺失条目比较，导致校验脚本失败。构建本身退出 0；直接与原字节备份比对通过。原回执及补充校验保留。r4 改正此校验，首次通过。
- r3 切换时跨 C/F 盘 `rename` 报 `EXDEV`，发生在已核实的旧服务停止后、新服务启动前。核对停止状态及原数据后，改成复制、哈希核对、删除旧回执再恢复启动。r4 使用修正流程，无此失败。
- 第一轮离线交互的空控制台响应没有 `entries` 属性，脚本误调用 `.filter`；控件检查已通过但不把该轮记为完整通过。修正响应形状处理后独立重跑，原失败文件保留。
- 第一次定向捕获点击后未观察到聊天展开，测试失败并停止自有窗口；原因未证实。随后在联系人页等待可见状态、按 fresh observation 操作并完整重跑通过，不把首次失败称为已证产品问题。
- r4 全页面网络捕获达到 8 MiB 上限，保留 555 请求、丢弃 383 请求；**不能声称全页面网络完整或全网络零失败**。独立定向捕获无丢弃，只证明其特定离线／显式重连窗口；完整 107 条控制台门槛另有直接记录。
- 全三语多路由和宽度回归的早期隔离 QA 属于 [质量 R1](ui-b-quality-2026-10-17.md) 的另一个 BUILD_ID。本轮 r4 实际页面使用原有简体偏好，新增三语文案通过单元／直接调用核对，未把旧 QA 结果冒充 r4 的完整三语浏览器测试。
- 按授权保持真实 Agent 停止，因此未测试真实在线 Agent 的启动、恢复后发送或真实模型响应；在线 cursor 逻辑只有 SDK mock 回归证据。无新外部补验。
- R1 的 259 文件及 R2 的 108 文件仍逐个哈希匹配。根 `.env` SHA256 保持 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`。无 Git 操作、委派、Ubuntu 连接、导入或开关启用。

## 下一步

固定计划第 1–3 步已完成。下一步可准备 UI-B 发布包、备份和回滚方案；**正式切换 Ubuntu 仍需发布授权**，不能将本机验收当成已发布。Pangoo 等待导出文件，邮箱绑定、启用和整机冷启动各自按原门槛执行。
