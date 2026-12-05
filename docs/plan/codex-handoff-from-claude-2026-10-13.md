# Claude → Codex 交接（2026-10-13）

**最新交接见 [第三轮交接](codex-handoff-from-claude-2026-10-13-r3.md)，运行版本与下一步以其为准。**

**最新交接见 [第二轮交接](codex-handoff-from-claude-2026-10-13-r2.md)，以其为准；下文为过程记录。**

## 2026-10-13 Claude C7/C14 开发批

新增 `customerMailTrail.unopenedTips` 与 Tips 卡片“邮件未被查看”，新增 `@crm/db/customer-time-zone`（未存时区按单一时区国家推算）。已发布 `.next-c7-unopened-tz-20261013`（BUILD_ID `vjoeByGaA4-sFrBud0KGF`）。注意：登录时自动补全会给拥有样本联系人排 `identify` 任务，清理时需一并删除；此前批次遗留若干同类孤立任务未处理。详见 [验收](okki-c7c14-unopened-localtime-verification-2026-10-13.md)。

## 2026-10-13 Claude C7/C14 取证

用户批准打开私海、公海详情各 1 个（2 次 `CreateAsyncTask`）。原站 Tips 类型、公海动态、当地时间来源已取证；三项可选开发（未被查看 Tips、按国家推算时区、公海动态默认值）待用户决定。详见 [C7/C14 取证](okki-c7c14-detail-evidence-2026-10-13.md)。

## 2026-10-13 Claude C6 只读核对

原站此前意外 `SetFieldList` 已落库：“全部客户”现按公司名称降序（列表请求 `sort_scene=setting`）。C7/C14 剩余项需打开原站客户详情（自动 `aiAgentWrite/CreateAsyncTask`），C6 跨客群核对需点击客群（写入未知），均待用户决定。详见 [C6 核对](okki-c6-preference-readback-2026-10-13.md)。

## 2026-10-13 Claude M5/M6 开发批

收发件人改为短语前缀（迁移 `20261014050000_mail_party_phrase_search` 已部署，删除旧的地址词与收件人姓名列，改为 `fromSearch`/`recipientSearch`），邮件时间、分组和日期搜索改为个人 `timeZone` 偏好（默认 Asia/Shanghai）。已发布 `.next-mail-phrase-tz-20261013`（BUILD_ID `JJbXpotZHnf1sl5V4jbSQ`），健康 76/0，页面 28 项通过，样本已清理。`mail-compose-preferences` 规格绑定保留库未运行。下一项：C6/C7。详见 [验收](okki-m5m6-phrase-timezone-verification-2026-10-13.md)。

## 2026-10-13 Claude M5/M6 取证批

原站只读取证完成，未改代码：收发件人为短语前缀匹配（与本地整词地址、子串显示名不同）；显示、分组、日期筛选按 UTC+8 自然日（本地按浏览器时区）；“发件人和收件人”为 `sender`/`receiver` 同时满足，收件人显示名命中未证。原站每次整页加载自动 `UserWrite/saveUserSetting key=USER_LANGUAGE`（幂等写），收件箱会预取 4 封内容，应直接打开 `/pro/mail/search?…`。是否改匹配规则和时区待用户决定。详见 [M5/M6 取证](okki-m5m6-source-evidence-2026-10-13.md)。

## 2026-10-13 Claude M13 导航批

按用户确认的顺序 M13 → M5/M6 → C6/C7 → M4，M13 先只做导航验收。独立预览真实页面删除/移动/归档/举报/恢复后导航 13 项通过；修复 `mailbox.tsx` 中无 `mail.delete`/`mail.update` 仍显示回收站、归档、已读切换按钮和撤销（点击 403）的问题，3 种权限复验通过。已发布 `.next-m13-navigation-20261013`（BUILD_ID `i61JGoOYcHBV8kpFrGFx_`），健康 76 请求 0 失败，样本已清理，摘要只有 `rateLimit` 变化。原生剪贴板需用户授权；服务端提示本地化和报价附件预填待用户决定。详见 [M13 导航验收](okki-m13-navigation-verification-2026-10-13.md)。下一项：M5/M6 原站只读对照（不打开邮件正文）。

最新实现：用户选择的真实 MailWork 待回复/逾期邮件 Tips 已完成、验收、发布 `.next-codex-customer-tips-20261013`，无需新迁移、真实发信关闭。88 SQL断言、11生产页面、48健康请求0失败、样本清理完成。完整源站生成规则仍未知，C7/C14整项计数不变；见 [Tips 本地验收](okki-customer-tips-local-verification-2026-10-13.md)。下方取证阶段缺口为历史快照。

2026-10-13 Tips 续查：真实前端消费契约已通过公开脚本及 REA 定位，尚缺本地 feeds 的真实来源/生成规则和非空运行时验收，未实现空 Tips。见 [Tips 契约与缺口](okki-customer-tips-contract-2026-10-13.md)。未发布新构建，C7/C14 和计数不变，真实发信继续关闭。

## 2026-10-13 C6/M5/M6 最新更新

C6 列顺序、公海视图偏好和并发保护已补齐，失败快照发件人姓名遗漏已修复。14 项生产页面、六套 SQL/HTTP 376 断言、5 个单元测试/28 断言通过；已发布 `.next-codex-c6-mail-final-20261013`，真实发信继续关闭，样本已清理。计数 1/14/14 加 2 未知不变。详见 [C6/M5/M6 边界验收](okki-c6-mail-boundaries-verification-2026-10-13.md)。下方旧开发缺口与构建为历史快照，以本段和当前矩阵为准。

## 2026-10-13 Codex 第五批最新更新

两个迁移已部署，现已发布 `.next-codex-batch5-url-20261013`（BUILD_ID `npGWe4WoPAq8BEnEmeHJa`）。两个测试夹具失败已修复，另修只读成员保存列偏好及 URL 旧排序方向回写。三项生产页面 14 项检查通过，五套 SQL/HTTP 共 290 断言，健康 40 请求 0 失败，拥有样本及临时库已清理。M5/M6/C6 仍待验收，计数 1/14/14 加 2 未知不变。详见 [第五批验收](okki-batch5-verification-2026-10-13.md)。下方未部署警告和旧缺口均为交接时快照，由本段及当前表覆盖。

接手前请先读仓库规则（AGENTS.md、docs/api.md、docs/design.md、docs/environment.md），再读本文件和 [剩余项交接](claude-code-handoff-remaining-2026-10-13.md)。只做客户和邮件；没有提交，工作区仍有大量此前未提交改动，不能 reset、clean 或覆盖。

## 一、最要紧：当前运行状态与磁盘代码不一致

- 正在运行的预览：构建 `.next-m4-provider-labels-20261013`（BUILD_ID `NK1dQzGHda0upLNH-P9DV`），守护进程 PID 42644（`start-ingcho-local.mjs --supervise --agent-built`）。最近健康检查 76 请求 0 失败。
- 独立预览库已应用到 `20261014010000_mail_provider_missing_and_labels`。
- **磁盘上的代码已包含第五批改动，依赖两个尚未部署的迁移**：`20261014020000_mail_recipient_names`（`emailMessage.recipientNames` 列和触发器）和 `20261014030000_customer_list_preferences`（`customerListPreference` 表）。
- 如果 API 从源码重启（守护进程重启、崩溃自恢复或手工重启），新代码会查询不存在的列/表而报错。**重启或发布前，必须先部署这两个迁移。** 部署脚本已备好：`node .scratch/deploy-isolated-batch5-migrations.mjs`（先备份，核对 158 张原表数据摘要、模型差异和新增表 `customerListPreference`，回执 `.scratch/claude-batch5-migration-deployment.json`）。尚未运行。

## 二、本会话已完成（均已验证、清理）

| 批次 | 内容 | 记录 |
| --- | --- | --- |
| M13 页面链路 | 真实服务+拥有库：模板/签名、场景继承与邮箱覆盖、字体、前缀合并、粘贴三态、冻结草稿、模板删除、报价入口，18 项 | [M13 页面验收](okki-m13-library-compose-verification-2026-10-13.md) |
| M4 | Zoho 删除比对（两次确认）、Gmail 自定义标签；迁移已部署并发布 | [M4 验收](okki-m4-provider-deletion-labels-verification-2026-10-13.md) |
| 第三批取证 | Tips、M5 收发件人显示名、M6 分组、C6 列偏好按客群保存；原站详情页自动发出一次 `aiAgentWrite/CreateAsyncTask` | [第三批取证](okki-batch3-source-evidence-2026-10-13.md) |

29 项计数不变：1 已关闭、14 本地已验收但原站证据不可得、14 待验收，另列 M2c/C1 两项未知。

## 三、第五批（开发中，未发布）

用户确认的三项：

1. **收发件人匹配显示名**：地址仍按整词；发件人 `fromName`、收件人新列 `recipientNames`（To/CC 姓名小写，换行拼接，Bcc 不含），不区分大小写、部分匹配，LIKE 通配符已转义（Prisma `contains` 不会转义 `%`/`_`，测试发现）。改动：`apps/api/src/mail/mail-search.ts`、`mail-address-terms.ts`（`mailPartyName/mailPartyPattern/mailPartyMatches`）、`mail-failed-attempts.ts`、迁移 `20261014020000_mail_recipient_names`、`mail-search-dialog.tsx` 标签改为“姓名或邮箱”。
2. **邮件列表日期分组**：`apps/app/lib/mail-date-groups.ts`（今天/昨天/本月/YYYY年MM月，标题带“N 个会话”，本地按会话列出，所以不写“封”），`mailbox.tsx` 接入；`docs/design.md` 已写明。
3. **客户列表列配置按视图保存**：模型 `CustomerListPreference(userId, view, hiddenColumns, sort, dir, version)`，视图为 `scope:mine|all|followed` 或本人 `segment:<id>`；`companies.listPreference/saveListPreference`（版本冲突返回 CONFLICT，他人或已删客群 NOT_FOUND）；`packages/ui` 的 `DataTable` 新增可选 `columnVisibility` 受控属性；`companies-table.tsx` 中 URL 参数优先，其次保存值，再次默认；修改时保存到服务端并清除对应 URL 覆盖；读取失败时退回原 URL 行为。`docs/api.md` 已写明。

已通过的验证：

- 类型检查 app+api 通过；改动文件 Biome 通过（`mail-list.ts` 等文件中的导入排序/非空断言提示是既有问题）。
- 单元：`mail-date-groups.test.ts` 2、`mail-address-terms.spec.ts` 3（含新用例）。
- 新集成：`mail-party-name-search` 22 断言（ICU 库）、`customer-list-preferences` 15 断言。
- 回归（拥有库，两个新迁移，模型差异 0）：高级搜索 26/135、下属 86、副本视角 84、Gmail 标签 116、供应商删除/标签 53、客户回复模型 116、往来偏好 26、公海回收 32/1021、批量字段 HTTP 104、查重 HTTP 66。
- 回收 HTTP 首轮失败原因是测试夹具缺少新服务，已在 `customer-pool-release`、`customer-bulk-fields-http`、`customer-duplicate-search-http`、`support/customer-schedules-http.ts` 中补注册。

还没做：

1. `customer-following-exit-owned-http` 和 `customer-schedules-owned-http` 失败：`support/customer-schedules-http.ts` 一直缺 `CustomerBulkFollowUpService`（第 12 个参数），**不是本批引入**；补注册后重跑。
2. 部署两个迁移（脚本见上），然后构建新目录（如 `node .scratch/build-customer-matching-release.mjs .next-batch5-...`）、用 `sed 's/rea-advice-filters-20261012/<名>/g' .scratch/select-rea-advice-filters-release.mjs` 生成选择脚本、核对守护进程 PID 命令行后 `taskkill //PID <pid> //T //F`、`node .scratch/start-ingcho-local.mjs --agent-built`、`node .scratch/runtime-health-probe.mjs 10`。
3. 预览真实页面验收（BSK）：邮件分组标题、显示名搜索、客户列表列和排序按视图保存并刷新保留、URL 覆盖、切换我的/团队/客群。可参照 `.scratch/provider-labels-browser-owned.mjs`（拥有成员登录、种子数据、清理）和 `.scratch/recent-address-digest.mjs before|after`（应只有 `rateLimit` 变化）。
4. 写本批验收记录，更新总验收表 M5/M6/C6 行、剩余范围和剩余项交接；三项仍应保持待验收（原站对照仍有不可得部分）。
5. 本地已知限制：非 ASCII 姓名大小写依赖数据库区域设置，C 区域只折叠 ASCII（独立预览为 en_US.utf8，测试运行器用 `OWNED_ICU=1` 建 ICU 库）；列顺序本地不可配置；公海列表未接入视图偏好。

## 四、工具与脚本

- 拥有库运行器：`node .scratch/run-owned-spec.mjs test/<spec>.integration.spec.ts <名> [迁移目录…]`，可加环境变量 `OWNED_ICU=1`；从独立预览克隆结构，应用列出的迁移，跑 `prisma migrate diff`，运行后删除并核实。
- 浏览器夹具运行器：`node .scratch/owned-db-fixture.mjs <名> test/<x>.browser-server.ts [--stylesheet …]`。M13 夹具：`apps/app/test/mail-library-compose.browser-server.ts`。
- BSK 辅助：`.scratch/bsk-type.sh`（逐字按键）、`.scratch/bsk-choose.sh`（下拉选择）、`.scratch/bsk-lib.sh`。

## 五、约束（保持）

- 只用独立工作区 okki-test 和 55440 上的 `crm_ingcho_preview_isolated_c174cd8e6ee745838ace16f90eee609b`；不碰 `crm_ingcho_preview_20261005_db2925` 和 `crm_access_control_20261006`；测试只用 55441 随机库；保留 55441 服务和 3 条无主联系人。
- 原站只读：**打开客户详情会自动写 AI 异步任务，点列表表头/列设置会写 `SetFieldList`**，再次操作前需用户确认；不打开邮件正文；BSK 不用 `tab list`。
- 真实发信、自动同步、后台 Agent 保持关闭；不改浏览器通知权限；不提交、不加 coauthor；不写代码注释；UI 只用 `packages/ui`；不用 `useEffect`；只有根目录一个 `.env`。

## 六、清理状态

本会话所有 55441 随机库均已删除并核实（每个回执 `cleanupVerified: true`），无结构转储残留；BSK 会话 mxem、sjde、cpao 已停止；预览夹具数据已清理，摘要只有 `rateLimit` 变化。
