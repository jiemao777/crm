# G2-B 工作台 KPI 卡设计（2026-10-15）

范围：工作台（`总览`）新增**两张及时性指标卡**。**不做**原站的页签体系（商机跟进/数据洞察/审批/跟单协同）与汇率计算器。

## 指标定义（本地口径，明确写出）

原站只给出标签（`客户及时跟进率` / `邮件及时回复率`），**没有给出计算口径**。因此这里定义**本地口径**并在界面上写明「本地口径 · 最近 30 天」，避免把推测当原站语义：

| 指标 | 数据源 | 口径 |
| --- | --- | --- |
| **客户及时跟进率** | `CustomerFollowTask` | 取 `executorId = 当前用户` 且 `dueAt ∈ (now-30d, now]` 的任务：**按时完成** = `completedAt <= dueAt`；**逾期完成** = `completedAt > dueAt`；**逾期未完成** = `status = PENDING` 且 `dueAt < now`。比率 = 按时完成 / (按时完成 + 逾期完成 + 逾期未完成) |
| **邮件及时回复率** | `CustomerMailReplyTask` | 同上口径，字段与判据一致 |

- 分母为 0 时比率为 `null`，界面显示 `—`（**不显示 0**，避免"编造的零"）。
- 时间窗口固定 30 天（写在响应里，界面显示）。
- 只算**当前用户**（对应现有「我的待回复 / 我的到期跟进」卡的私有口径）；团队口径留待以后，需要先解决"可读范围"定义。

## 改动清单

| 层 | 改动 |
| --- | --- |
| API 纯函数 | 新增 `apps/api/src/dashboard/workbench-timeliness.ts`：`timelinessRates(rows, windowStart, now)` → `{ onTime, late, overdue, rate }`；易测、无 IO |
| API 服务 | `dashboard.service.ts` 的 `summary()` 里按上述条件各查一次（只 select `status/dueAt/completedAt`），结果放进返回值的 `timeliness` 字段 |
| 契约 | **无需改** `dashboard.contracts.ts`（输入不变；返回类型由服务推导，客户端自动拿到新字段） |
| UI | `dashboard-summary.tsx` 新增「关键指标」卡：两行指标（名称 + 比率 + 分母 + 窗口说明），空分母显示 `—`，加载显示既有 `Spinner`；标签进 i18n（zh / zh-Hant / en） |
| UI 复用 | `packages/ui` 的 `Card`/`DashboardGrid`/`DashboardSection`，不新增样式、不写注释 |
| 测试 | 单元：纯函数边界（无任务、全按时、含逾期完成、含逾期未完成、`completedAt = dueAt` 算按时、窗口边界）；集成：种任务行后调 `dashboard.summary` 核对计数与比率 |
| 验收 | 预览页面看卡；隔离库种数据后核对；测后清理 |

## 不做

- 原站的「生成邮件 / 忽略」**不需要新做**：`mailWork.change`（status/owner/snooze）与邮件阅读回信路径已存在；工作台卡片已经链接到该处理面。
- 不新增页签、不做汇率计算器（需要外汇数据源，按 `capabilities.ts` 模式，缺 key 就隐藏——留待以后再议）。


## 实施记录（2026-10-15，已上线隔离预览）

| 层 | 文件 | 改动 |
| --- | --- | --- |
| API 纯函数 | `apps/api/src/dashboard/workbench-timeliness.ts`（新） | `timelinessRates(rows, windowStart, now)`：按时/逾期完成/逾期未完成 + 比率；`CANCELED` 跳过；分母 0 → `rate: null` |
| API 服务 | `apps/api/src/dashboard/dashboard.service.ts` | `summary()` 增补 30 天窗口的两条 `findMany`（`CustomerFollowTask`/`CustomerMailReplyTask`，`executorId = 当前用户`，`dueAt ∈ (now-30d, now]`）+ 返回 `timeliness` |
| UI | `apps/app/app/(app)/[slug]/dashboard-summary.tsx` | 业绩概览下方新增 `DashboardSection`「关键指标」+ 一张卡：两列指标（比率 + 按时/逾期/未完成计数 + 窗口说明）；空分母显示 `—` |
| i18n | `apps/app/lib/i18n-core.ts`、`apps/app/lib/traditional-ui-text.ts` | 5 个新键（zh/en）+ zh-Hant 映射 |
| 测试 | `apps/api/test/workbench-timeliness.spec.ts`（单元）、`apps/api/test/customer-workbench-timeliness.integration.spec.ts`（集成） | 单元：无任务/全按时/逾期完成/逾期未完成/取消跳过/窗口边界/`completedAt = dueAt` 算按时；集成：种 4 条跟进任务 + 2 条回复任务 → 断言 `{onTime:1, late:1, overdue:1, rate:1/3}` 与 `{onTime:1, late:0, overdue:1, rate:1/2}` |

### 验证证据

| 项目 | 结果 |
| --- | --- |
| 单元 spec | `bun test test/workbench-timeliness.spec.ts` → 1 pass |
| 集成 spec（独立拥有库） | `testPassed: true`、`schemaDiff 0`、`cleanupVerified: true` → `.scratch/workbench-timeliness-result.json` |
| 标准单元入口 | `bun scripts/test-runner.ts unit customer-mail` → **511 pass / 0 fail** |
| i18n 测试 | `bun test test/i18n.spec.ts` → 5 pass（含"繁中覆盖每个字典键"） |
| 类型检查 | apps/api、apps/app `tsc --noEmit` 均通过 |
| 前端构建 | `node .scratch/build-customer-matching-release.mjs .next-g2-workbench-kpi-r2-20261015` → `passed: true`，BUILD_ID `TJGibGZELe7apvO_3VK_C`，构建期源码零变化 |
| API 运行态 | `dashboard.summary` 返回 `timeliness{windowDays:30,followUp,mailReply}`，空库时 `rate:null` |
| 页面验收 | 种一条"按时完成"的回复任务后：页面显示 `邮件及时回复率 100% · 按时 1`、`客户及时跟进率 —`；标题不重复、窗口说明为「本地口径 · 最近 30 天 · 仅本人」；截图 `.scratch/okki-parity-diff/g2-workbench-kpi-card.png`；回执 `.scratch/okki-parity-diff/g2-kpi-acceptance.json`（`cleanedUp: true`） |

### 上线状态与回滚

- 预览已切到构建 `.next-g2-workbench-kpi-r2-20261015`（`.scratch/ingcho-local-runtime.json` 的 `appBuildDir`；旧值备份在 `.scratch/ingcho-local-runtime.pre-g2.json`），整栈已按文档流程重启，3200/3001/2012 健康。
- 回滚：把 `appBuildDir` 改回旧目录并重启整栈。

### 未做（原站 G2 的其余部分）

- 页签体系（商机跟进 / 数据洞察 / 审批 / 跟单协同）、`工作台配置`/`显示设置`、时区切换按钮。
- 汇率计算器（需要外汇数据源；按 `capabilities.ts` 模式，缺 key 应隐藏）。
- 「商机跟进」视图（Deal + 任务汇总）——本次未做。
- 原站「生成邮件 / 忽略」不需要新做：`mailWork.change`（status/owner/snooze）与邮件阅读回信路径已存在。
