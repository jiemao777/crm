# OKKI 对齐项目工作交接

交接日期：2026-10-12，Asia/Shanghai。工作目录：`F:/AIcrm`。

## 先读结论

用户要求客户和邮件模块在功能、配置、界面、权限上对齐 OKKI，并已要求暂停后交给其他 Agent。当前目标“完成剩余部分”为 `paused`。本次交接仅读取状态和写文档；没有恢复实施。接手 Agent 应先报告范围和差距，收到用户继续指令后再修改。

整体 1:1 尚未完成。部分功能已实现并有本地测试，但源站跨角色、真实供应商和若干业务语义仍未验证。不要把测试数、构建成功、菜单齐全或本地健康当作整体完成证明。没有可靠的剩余任务数量或完成百分比。

当前分支 `main`，HEAD `502d5c9`。交接时 `git status --porcelain` 有 1,322 条变更/未跟踪项，包含长期工作成果。没有本次提交。保留整个工作区和私有运行证据；不要 reset、clean、覆盖旧改动或自动提交。

## 用户已经确定的约束

- 本地必须用独立公司工作区和独立数据库，避免污染原业务数据。
- 客户文件上传沿用客户编辑权限，不另设上传权限。
- 参考 OKKI：`https://crm.xiaoman.cn/dashboard`。源站只读，不修改客户、成员、权限，不发送邮件。
- 浏览器使用用户指定的腾讯 BSK。基于原生交互、页面公开 DOM 或截图；不读 Cookie、存储、私有页面对象或隐藏接口。
- 用户找不到已有多联系人测试客户。多联系人查重的 OKKI 行为仍未验证，不能要求用户反复寻找，也不能在源业务里制造测试数据。
- 过去只授权过一封特定内容的 `eric@ingcho.com` 自发自收测试邮件，该授权不覆盖新的真实邮件测试。邮箱地址也不证明现有连接可用。
- `erp.pangoogroup.com` 是用户后来确认弄错的其他项目，不属于本项目排查范围。
- 没有部署线上、合并 PR、修改原库或新外部发送授权。

## 仓库规则

遵循根 `AGENTS.md`。它提到的 `instruction.ctf.md` 在交接时不存在；保持 normal 模式，不自行启用 red-team。

按修改范围读取 `docs/design.md`、`docs/api.md`、`docs/environment.md`；涉及 Agent 再读 `docs/agent.md` 和安装版 eve 文档。相关技能在 `F:/AIcrm/.agents/skills`。

代码不新增注释，React 不直接使用 `useEffect`。UI 组件和样式以 `packages/ui` 为准。智能分析属于 `apps/agent`，API 只负责事件、HTTP、权限、存储和同步。配置使用根 `.env`，变量同时记入 `.env.example`，API 读取的变量声明进 `apps/api/src/config/env.validation.ts`。不要输出凭据或完整私有配置。不要 coauthor 提交。

## 当前运行环境：本次已核验

| 项目 | 当前值 |
| --- | --- |
| 工作区 | OKKI Test，slug `okki-test` |
| 独立数据库 | `127.0.0.1:55440/crm_ingcho_preview_isolated_c174cd8e6ee745838ace16f90eee609b` |
| 原业务数据库 | `crm_ingcho_preview_20261005_db2925`，保留，不操作 |
| 前端 / API / Agent | `localhost:3200` / `localhost:3001` / `127.0.0.1:2010` |
| 前端构建目录 | `apps/app/.next-mail-copy-direction-20261012` |
| BUILD_ID | `uYapOXnJlSCsaUEp0vviE` |
| 监督进程 | PID 76316；本次查到进程仍存在 |
| 子进程 | Agent 103764、API 100132、App 90344；本次均存在 |
| 独立 Agent 目录 | `.pi-runtime/agent-okki-test` |
| 外部行为 | 真实发信、自动同步、后台 Agent 工作关闭 |

交接时只读健康探测 10 轮、40 次请求全部成功。PID 会变化，接手时重新核验，不能凭状态文件判断存活。

私有配置：`.scratch/ingcho-local-runtime.json`、`.scratch/isolated-workspace-runtime.json`、根 `.env`。只检查必要字段，不整份输出。

运行日志目录：`C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview`，主要文件为 `supervisor.json`、`manifest.json`、`service-lifecycle.jsonl`、`api-local.log`、`app-local.log`、`agent-local.log`。

Agent 工作流历史属于独立运行目录。刷新源码使用 `node .scratch/prepare-isolated-agent.mjs --refresh`，保留历史，不复制原 Agent 的工作流数据。

## 最新一批：邮件副本方向

这是暂停前最后实施的批次。代码、迁移和前端已部署到独立环境；浏览器验收仍有一个记录缺口。详细记录脚本没成功，所以旧邮件日志未追加本批列表/详情阶段。

### 已实施

- `packages/db/prisma/schema.prisma`：`EmailMessageSync.direction` 可空字段，新增 `[mailboxAccountId, direction]` 索引。
- 迁移 `20261012233000_mail_copy_direction` 已应用独立数据库。已有副本保持 NULL，没有批量改写旧方向。
- `apps/api/src/mail/mail-ingestion.service.ts`：创建和重同步副本时保存解析方向。
- `apps/api/src/google/conversation.service.ts`：SMTP 发件副本写 OUTBOUND；详情可接收并验证可选 `mailboxAccountId`。
- `apps/api/src/companies/customer-mail-reply-task-{generation,reconcile,completion}.service.ts` 和 `customer-mail-reply-tasks.service.ts`：以来源副本方向判断回复任务，NULL 回退原方向；来源副本不存在则不能完成任务。
- `apps/api/src/mail/mail-copy-direction.ts`：副本范围、方向谓词和投影辅助函数。
- `mail-folder-access.ts`、`mail-search.ts`、`mail-list.ts`：列表、文件夹筛选和计数使用当前可读副本，mine/shared 约束相应邮箱归属，投影不返回内部 syncs。
- `google.contracts.ts`、`google.router.ts`：详情的可选邮箱参数已贯通，tRPC 类型重新生成，33 路由、416 过程。
- `apps/app/app/(app)/[slug]/mail/mailbox.tsx`：详情查询传入当前选择的邮箱。

这些语义仍需要代码审查和更完整场景复验，不能据此宣布所有邮件显示、筛选、授权已经与 OKKI 一致。

### 直接证据

| 证据文件 | 已证明的范围 |
| --- | --- |
| `.scratch/mail-copy-direction-migration-deployment.json` | deploy/diff 均 0；迁移前备份；151 张表原有列数据摘要一致；无新增表 |
| `.scratch/mail-copy-direction-result.json`、对应 `.log` | Gmail 实际 SQL 82 断言；临时库清理已核验 |
| `.scratch/mail-reply-copy-direction-result.json`、对应 `.log` | 回复任务模型实际 SQL 116 断言；临时库清理已核验 |
| `.scratch/mail-copy-view-result.json`、对应 `.log` | 真实 member + scoped Prisma，84 断言：收发/共享、双邮箱、搜索、详情、计数、不可读邮箱、撤权、旧 NULL 回退 |
| `.scratch/next-mail-copy-direction-20261012-build-result.json` | 前端构建通过；1,284 个生产文件构建前后无变化 |

API/App 类型检查通过。相关 Gmail、入库、回复任务重整和恢复单元测试 30 项、93 断言通过。

迁移备份：`.pi-runtime/backups/mail-copy-direction-before-1791760394317.dump`。迁移回执里 `servicesRestarted:false` 是迁移时记录；后续已经启动监督 76316，不代表当前未发布。

### 浏览器验收缺口：接手优先闭合

腾讯 BSK 会话 `qmve` 已停止，临时成员、角色、公司、邮件和两个邮箱均清理。

已保存公开页面快照：

- `.scratch/mail-copy-browser-receiver-list.json`：收件邮箱的收件列表存在邮件。
- `.scratch/mail-copy-browser-receiver-detail.json`：详情正文渲染。
- `.scratch/mail-copy-browser-sender-inbox.json`：发件邮箱的收件列表为空。
- `.scratch/mail-copy-browser-sender-list.json`：发件邮箱的已发送列表存在邮件。
- `.scratch/mail-copy-browser-sender-detail.json`：详情正文渲染。
- `.scratch/mail-copy-browser-receiver-sent.json`：文件名错误地暗示已发送，实际快照是收件箱，有邮件。

原因已查到：邮箱选择事件在 `mailbox.tsx` 会执行 `setFolder("inbox")`。切到收件邮箱后立即看到的空态是查询切换过程，不能证明其已发送列表为空。需要重新建立拥有测试夹具，显式点击收件邮箱“已发送”，等查询完成后再记录。

`.scratch/record-mail-copy-view.mjs` 目前因此失败，诊断 `receiverSentEmpty:false`。**不要直接重跑它或删除断言来产出通过回执。** 它成功后会追加日志，现尚未执行成功。`.scratch/mail-copy-browser-result.json` 不能作为通过证据。

清理证明：`.scratch/mail-copy-browser-cleanup.json`、`.scratch/member-browser-cleanup.json`；本次读取均为 `cleanupVerified:true`，权限策略设置恢复、原成员角色不变。`.scratch/member-browser-owned.json` 和 `.scratch/mail-copy-browser-owned.json` 本次检查均不存在。

已发送列表仍显示发件人的行文案是当前既有行为，本批没有改变联系人显示逻辑；若要对齐 OKKI 收件人展示，需要另行核对源站与列表字段，不能把方向 SQL 测试当作这项 UI 已完成。

## 历史工作：用日志定位，再核对当前源码

两个主日志很长，包含历史失败、当时未部署、随后修复的段落，不能把所有历史“待完成”拼成当前任务清单：

- `docs/plan/okki-mail-remaining-2026-10-08.md`
- `docs/plan/okki-customer-merge-parity-2026-10-12.md`

历史已记录的主要工作：

| 领域 | 已记录的进展 | 仍需区分的范围 |
| --- | --- | --- |
| UI | OKKI 蓝色及多套全局配色、邮件和客户界面多轮调整 | 源站逐页完整视觉验收尚无完整清单 |
| 邮件权限 | 回复入口、共享说明、撤权、读取/代发/附件的独立检查 | 部门层级、管理角色、跨角色源站行为未全部验证 |
| 邮件设置及操作 | 偏好、模板、快速文本、多邮箱等已有大量代码 | 不能从代码存在推断全部源站行为相同，需盘点每项 |
| Gmail | 标签历史事件、SENT 别名方向、已发送历史回填、精确时间窗口、旧单邮箱方向修复 | 真实 Google 验收、删除事件、全部文件夹/标签语义仍需复核 |
| 客户查重/公海组 | 匹配范围、默认组记忆、无组公共兜底、批量编辑、导入任务恢复 | 多联系人源站查重、阿里店铺自动建档组优先级等未证实 |
| 客户合并 | 字段来源选择及多类关联迁移、事务回滚、历史及审计 | 跟进人组兼容、资源授权迁移、同名目录等源站语义仍需核对 |
| 日历/Agent | 当前组/权限复核、完整参会名单移除、会议任务绑定事件及失效取消 | 真实供应商、模型完整运行不在本地 SQL 证明范围 |
| 通知 | 个人偏好、部分邮件/公海通知及分页恢复 | 多类云盘/工作报告通知缺源站与模块证据 |

历史关键证据入口：`.scratch/gmail-backfill-browser-result.json`、`.scratch/meeting-task-event-migration-deployment.json`、`.scratch/calendar-meeting-task-event-result.json` 及相应日志。公海/查重最新大回归历史记录为 334 断言；读取对应当前回执和脚本再决定是否复跑，避免凭数字判断全部完成。

## 已知未闭合的全量范围

1. 客户、邮件全模块的明确验收清单，含配置默认值、角色能力和页面行为。
2. OKKI 部门主管/下级部门/管理角色的读取、代发、下载规则及现有角色迁移。当前管理员看得到菜单不证明其他角色的权限。
3. 多联系人查重源站行为；客户合并跟进人是否加入主客户组、异常人员去留、授权关联迁移；客户转移/复制的完整语义。
4. 公海客户邮件读取和套餐差异；阿里店铺自动建档组设置，当前未找到完整接入。
5. 邮件原生文件夹、标签、删除事件、搜索范围及匹配方式的完整对照；本批方向以外的读取/自动化链消费者也需查全。
6. 导入、延迟/定时、群发、追踪、真实提供商发送及取消的逐项验收。已有代码或模拟测试不能代替真实链路；新的外部发送需明确授权。
7. 云盘额度、日报/周报/月报/提交通知等缺少源站证据或现成模块的部分。

这是已知缺口，不是穷尽清单。接手第一阶段应得到逐项有证据的差距表，再估算工作量，避免继续无限追加散点修复。

## 接手步骤与完成条件

1. 先只读：核验运行配置、进程、工作区、工作树和最近构建。完成条件：确认当前独立环境及未提交成果没有丢失。
2. 建立客户和邮件的总验收表：每项列 OKKI 证据、本地源码、测试/浏览器证据、差异和状态。状态采用已验证/已实现待验证/未实现/源行为未知。完成条件：原始用户范围全部有条目，不用本批局部清单替代全范围。
3. 给用户简短报告，确认下一阶段范围与验收边界，再恢复修改。不要自行恢复 paused 目标。
4. 优先闭合上面的浏览器记录缺口并审查邮件方向读链。完成条件：显式选择收件邮箱已发送后稳定空态、正确回执、测试夹具和会话清理核验。
5. 根据总表分批实施。每批先明确源行为、接口、默认值、角色和验收场景，完成后更新总表。不能只新增菜单或通过窄测试就标完成。

## 常用工具与部署方式

PowerShell；Bun：`C:/Users/Chen/AppData/Roaming/npm/node_modules/bun/bin/bun.exe`；BSK：`C:/Users/Chen/.local/bin/bsk.exe`。

有意义的最近测试：

```powershell
node .scratch/check-mail-copy-view.mjs
node .scratch/check-mail-copy-direction.mjs
node .scratch/check-mail-reply-copy-direction.mjs
```

这些运行器只从独立 55440 克隆 schema 到 55441 随机 `crm_main_products_test_<32hex>`，按需应用新列迁移，测试后删除并核验。旧 `.scratch/check-mail-reply-model.mjs` 使用旧基线缺方向列，曾失败，不能原样当当前回归运行器。更多旧脚本可能同样过时，先检查 guard 和 schema。

类型检查在相应目录执行：

```powershell
node --max-old-space-size=4096 ../../node_modules/typescript/bin/tsc --noEmit
```

前端发布使用独立构建目录：`node .scratch/build-customer-matching-release.mjs .next-<name>`。构建期间冻结生产源码修改，查看回执必须 `passed:true`、`changedSources:[]`。测试和文档不在该生产快照内。

需要重启时先核验监督真实身份，再执行 `.scratch/restart-ui-plan-preview.ps1 -StopOnly`，最后 `node .scratch/start-ingcho-local.mjs --agent-built`。Agent 源码变化先刷新独立副本。不要因为预热的 ECONNREFUSED 或观察超时就重复启动；复查同一进程并等待就绪。

BSK 每次创建自有 session，使用当前 snapshot 的 `@eN` 引用，PowerShell 引号写 `'@eN'`。切换后等待页面稳定再判定。停止自有 session，不干扰用户其他窗口。夹具工具 `.scratch/mail-copy-browser-owned.mjs` 包含 seed/fill/cleanup，原始随机密码只在私有文件中，fill 不输出密码。重新 seed 前检查空数据 guard 及旧夹具是否存在。

`.scratch` 和 `.pi-runtime` 包含接手需要的本地证据及私有配置，可能未跟踪/被忽略。交给同一机器的新 Agent 可直接读取；换机器时另行安全打包，不能只传 Git 分支，也不要把凭据写进公开交接材料。
