# G5 / G6 / G8 处理建议（2026-10-15）

前置：已读 `docs/design.md`（UI/交互规则）；本地 schema 与代码检索结果见下。**本文件只给建议与设计草案，未改任何产品代码。**

## 一句话结论

| 项 | 建议 | 理由（基于本地代码检索） |
| --- | --- | --- |
| **G5 自定义字段** | **暂不做** | 本地 schema 固定（`Company`/`Contact`/`Deal` 等字段写死）。做自定义字段要动：动态字段存储、所有详情/表单渲染、筛选与列偏好、导入导出映射、判重字段、Agent 读取范围、权限。属**单独立项**级别，且当前业务没有提出需求 |
| **G6 客户成交规则** | **暂不做（属产品定义）** | 本地已有 `CustomerStage`（客户阶段）+ `Deal`（商机/成交）+ 成交相关仪表盘。原站的"成交规则"回答的是"什么算成交"，本地的答案已经由阶段/Deal 状态决定——这是**产品口径**，不是对齐缺口。要做应先定业务口径 |
| **G6 写跟进设置** | **✅ 建议做（小）** | 本地活动表有 `occurredAt`（跟进时间），当前允许填写/修改。原站该设置是「提交跟进记录时默认提交时间，不允许修改」，直接影响审计口径与公海回收判断 |
| **G6 布局设置** | **不做** | 本地详情页是固定的 Sheet/workspace 布局（`packages/ui` 统一控制），OKKI 的 AI 布局对本产品无对应价值 |
| **G8 线索无效原因** | **不做（无宿主语义）** | 本地**没有"无效线索"状态与流程**（检索：无 Inquiry 状态枚举、无 无效/invalid 业务字段，只有 access 层的输入校验）。单独加一张原因表没有落点：没有地方用它 |
| **G7 来源清单** | 已定性为产品决策 | 原站内置 8 个系统来源；本地用户自定义。要不要内置自动来源是产品选择 |

## 建议做的那一项：写跟进设置（设计草案，待确认后实施）

**目标行为**：在客户 / 联系人 / 商机记录里提交跟进记录时，「跟进时间」默认取**服务端当前时间**，且**不允许修改**（与 OKKI 一致）。设置关闭时，保留现在的可手动填写时间行为。

**范围**

| 层 | 改动 |
| --- | --- |
| 存储 | 复用本仓库既有的客户设置存储模式（先查现有 settings 实现，不新造 key-value 机制） |
| API | 读/写该设置（权限沿用客户设置的管理权限）；`activities` 创建路径读取设置，决定 `occurredAt` 是否强制为当前时间并忽略客户端传值 |
| UI | 客户设置新增「写跟进设置」页签（与现有 15 页签同构，`packages/ui` 组件，无自定义样式），一个开关 + 说明文案；固定文案支持 zh / zh-Hant / en |
| 测试 | 单元：默认时间与不可修改；集成：设置读写 + 活动创建行为（隔离库）；页面：预览环境实际提交一次跟进记录验收 |
| 不做 | 不修改任何历史活动数据；不动公海回收判断的既有逻辑（只在活动创建时生效） |

**风险**：低。唯一影响面是活动创建路径；若客户端原本会传自定义时间，行为会变成被忽略（这正是原站语义），需在界面上明确提示不可修改。

**实施前置（仓库规则）**：读 `docs/api.md` 相关章节；UI 只用 `packages/ui`；不加注释；React 不用 `useEffect`；tRPC 契约与类型生成；隔离工作区与库；不 coauthor 提交。

## 需要你确认两点

1. 同意**只做「写跟进设置」**这一项，其余四项（G5 / G6 成交规则 / G6 布局设置 / G8）按上表"暂不做"归档？
2. 「跟进时间」按原站语义做成**不可修改**，还是**默认当前时间但允许修改**？（原站是不可修改）


## 实施记录（2026-10-15，用户确认：只做「写跟进设置」，跟进时间不可修改）

### 先修正我自己的判断

动手前核实代码发现：**本地原本就没有"可修改的跟进时间"入口**——

- 活动 composer（`apps/app/components/crm/timeline/activity-composer.tsx`）只提交 `type/subject/body/dueAt`，**从不发送 `occurredAt`**；
- 批量写跟进（`customer-bulk-follow-up.service.ts:297`）是 `const at = new Date()`，契约里没有时间字段；
- 全仓 `apps/app` 里 `occurredAt` 只出现在**展示**处（timeline、公海跟进列表）。

也就是说：原站「提交跟进记录时默认提交时间，不允许修改」这一条，**本地行为上已经等价**，不需要新建设置页签（建了也是一个控制不了任何东西的开关）。

### 实际做的改动（把 API 的唯一口子按「不可修改」语义关掉）

| 文件 | 改动 |
| --- | --- |
| `apps/api/src/activities/activities.contracts.ts` | 从 `activityCreateInput` 移除 `occurredAt`（客户端不能再指定跟进时间） |
| `apps/api/src/activities/activities.service.ts` | 创建活动改为 `occurredAt: new Date()`（服务端提交时间） |
| `apps/api/test/customer-followup-time.integration.spec.ts` | 新增：调用方带上 2001 年的时间，落库时间必须落在本次调用的 `[before, after]` 区间内 |

**无需数据库迁移**：`prisma migrate diff` exitCode 0（schema 未变）。生成的 `apps/api/src/generated/server.ts` 无需重新生成（它按引用导入契约）。

### 验证证据

| 项目 | 结果 | 回执 |
| --- | --- | --- |
| 新增集成 spec（独立拥有库） | **passed**，schemaDiff 0，临时库已清理 | `.scratch/activity-followup-time-result.json` |
| 回归：`customer-activity-settings.integration.spec.ts` | **passed**，schemaDiff 0，临时库已清理 | `.scratch/activity-settings-regress-result.json` |
| 标准单元入口 `bun scripts/test-runner.ts unit customer-mail` | **511 pass / 0 fail**（163 文件，69171 断言） | 终端输出 |
| API 类型检查 `tsc --noEmit` | 通过 | — |

**一个跑法坑（记下来）**：`run-owned-suite.mjs apps/api <name> scripts/test-runner.ts integration customer-mail` 会把**整套**集成 spec 跑在**同一个**拥有库上，而每个 spec 都假定自己第一个创建 `WORKSPACE_ID` 组织 → 96 个 `organization.create` 唯一约束失败（含新 spec），属**跑法问题不是回归**。集成 spec 必须逐个用独立拥有库跑（`node .scratch/run-owned-spec.mjs <spec> <name> --standard-runner`）。

### 仍未做

- 预览环境（127.0.0.1:3001）仍在跑旧代码（bun 无 watch，进程 00:46 启动）；要让改动生效需要按 `HANDOFF-OKKI-2026-10-12.md` 的重启流程重启 API，然后再做一次"实际提交跟进记录"的页面验收。
- 未做 OKKI 的「写跟进设置」页签（如上：本地行为已等价，页签只会是个空开关）。

### 运行时验收（2026-10-15，重启孤立 API 后）

**重启途中排掉一个环境故障**：按文档重启 API 时发现 `C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/manifest.json` **丢失**，导致 API 子进程启动即崩（`ENOENT ... manifest.json`，日志可见），监督进程按退避反复重试（8s→16s→30s）。补齐该文件（内容就是 `.scratch/ingcho-local-runtime.json` 的原样副本）后，监督在下一轮重试自动把 API 拉起（新 PID 45108，`/health` 200）。
**教训**：`manifest.json` 只在**整栈启动**时写入（`start-ingcho-local.mjs` 仅当文件不存在才写），子进程级重启不会补写；它丢了要么手工补（等于 runtime profile），要么走完整重启流程。未重启前端与 agent（本次改动不需要）。

| 验收 | 做法 | 结果 |
| --- | --- | --- |
| API 级 | `POST /api/dev-session`(204) → 建一个临时客户 → `POST /api/trpc/activities.create` 带 `occurredAt: 2001-02-03T04:05:06Z` | **200**；落库 `occurredAt` = 当前时刻、落在调用窗口 `[before, after]` 内、与传入值不同；临时客户与活动已删除（残留 0）→ 回执 `.scratch/okki-parity-diff/followup-time-acceptance.json` |
| 页面级 | bsk 自有会话打开该客户详情，在 composer 写入文本并提交 | 落库时间同样为提交时刻且在窗口内；测试数据已清理 → `.scratch/okki-parity-diff/ui-followup-time-acceptance.json` |
| 环境健康 | 3200 / 3001、3001`/health`、2012 | 200 / 404（根路径）/ 200 / 200 |

**顺带纠正一处早前的说法**：`.env` 的 `ALLOWED_SIGN_IN` 首项是 `eric@ingcho.com`，所以 `POST /api/dev-session` 签发的是**这个已存在 owner 账号**的会话，不是新建 `dev@` 用户。此前中文态截图实际是以 **owner** 身份拍摄的（这也解释了为什么设置页所有页签都可见）。
