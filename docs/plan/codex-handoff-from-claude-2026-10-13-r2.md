# Claude → Codex 交接（第二轮，2026-10-13）

**最新交接见 [第三轮交接](codex-handoff-from-claude-2026-10-13-r3.md)，运行版本与下一步以其为准。**

接手以 [Codex → Claude Code 最新交接](claude-code-handoff-from-codex-2026-10-13.md) 为准；本文件保留历史验收，旧运行版本及待办可能已被覆盖。

最新 C7 进展：用户选择的本地企业资料卡已实现、发布并完成私海/公海实际页面与撤权检查，见 [验收记录](okki-c7-local-company-card-verification-2026-10-13.md)。只显示已保存资料，外部企业匹配和工商字段未实现；新增联系人、关键词推荐仍未完成。C7 状态和 29 项计数不变，真实发送、自动同步和后台 Agent 保持关闭。当前构建为 `.next-codex-c7-local-company-card-20261013`，BUILD_ID `TAFAfbiArep_cBUarghbH`，健康检查 148/0；旧构建信息为历史记录。

本文件的当前状态已按 Codex 目标模式验收回执统一；第二节保留 Claude 六批工作的历史记录。只做客户和邮件，真实发信、自动同步和后台 Agent 保持关闭。目标因剩余原站/外部/原生验收证据门槛进入 blocked，详见目标完成审计；没有标记完成，不能把本地通过算成原站闭合。非本轮自有 BSK 会话不得按全局清理。

历史繁体验收：r2 八项、r3 五项实际检查分别保存；r3 已发布并补齐主管、公海、正文和分类，后被当前企业卡构建替代。Agent 2010 端口冲突恢复至 2012，详细失败、恢复和保护负例见 [端口恢复](okki-goal-agent-port-recovery-2026-10-13.md)。

接手前先读仓库规则、docs/api.md、docs/design.md、docs/environment.md 和 [总验收表](okki-acceptance-matrix-2026-10-12.md)。工作区有大量此前未提交改动，不 reset、clean、暂存或覆盖。

## 一、当前运行与验收状态

- 预览 http://localhost:3200/okki-test，构建 `.next-codex-c7-local-company-card-20261013`，BUILD_ID `TAFAfbiArep_cBUarghbH`，Agent2012。当前企业卡构建健康148/0；前版r3健康48/0是历史证据，两个基线不混用。
- 预览库 `crm_ingcho_preview_isolated_c174cd8e6ee745838ace16f90eee609b`，已有迁移全部部署，最近迁移 `20261014050000_mail_party_phrase_search`。后续修复不新增迁移。
- 运行 PID 必须从 supervisor.json 重新读取并核对命令和创建时间，不能沿用交接里的 PID。
- 公海当地时间和下属邮件时区已完成真实页面补验，见 [目标推进记录](okki-goal-customer-mail-progress-2026-10-13.md)。
- M4 映射旧 Zoho 账户的精确 source 副本已修复删除确认与恢复，SQL 91、MIME 23 断言通过并发布；模糊来源和真实外部账户仍缺证据，见 [旧 Zoho 验收](okki-goal-legacy-zoho-verification-2026-10-13.md)。
- M13 已知错误中文提示和报价 PDF 草稿预填均已发布。报价 SQL 70 测试、446 断言，单元 11 断言，5 个组件浏览器场景及实际预览通过；另 2 可选浏览器测试跳过。见 [中文提示](okki-goal-m13-errors-verification-2026-10-13.md)、[报价 PDF](okki-goal-m13-quotation-pdf-verification-2026-10-13.md)。PDF 是本地默认，原站附件契约未证。
- 客户与邮件测试已改用运行器拥有的随机库，见 [邮件隔离](okki-goal-mail-test-isolation-2026-10-13.md)、[客户隔离](okki-goal-customer-test-isolation-2026-10-13.md)。标准入口也拒绝预览库，客户邮件 163 文件、510 单元测试、69167 断言通过，两个标准入口集成共 7 测试、64 断言通过，见 [标准入口验收](okki-goal-standard-test-runner-verification-2026-10-13.md)。
- 最新标准入口回执记录：生产 1356 文件哈希未变，158 张表未变，原有 32 条 AgentTask 未变，运行器命名范围的 55441 临时库为 0。此前页面样本清理后的表差异仅 rateLimit；不混用两次比较的基线。
- 28 条孤立任务仍保留。递归查找没有取得确切拥有回执，不能凭前缀或实体缺失删除。保留 55441 服务和 3 条无主联系人；本轮自有 BSK 会话已停止。

## 二、Claude 本轮六批历史记录

| 项 | 内容 | 记录 |
| --- | --- | --- |
| M13 | 删除/移动/归档/举报/恢复后导航 13 项页面通过；修复按钮与 `mail.update`/`mail.delete` 不一致（无权限仍显示、点击 403），撤销仅在有删除权限时显示 | [M13 导航](okki-m13-navigation-verification-2026-10-13.md) |
| M5/M6 取证 | 原站收发件人为短语前缀匹配；显示、分组、日期筛选按 UTC+8 自然日；原站每次整页加载自动写 `USER_LANGUAGE` | [M5/M6 取证](okki-m5m6-source-evidence-2026-10-13.md) |
| M5/M6 开发 | 收发件人改为短语前缀（新迁移，`fromSearch`/`recipientSearch` 取代旧地址词与收件人姓名列）；邮件个人时区 `timeZone` 偏好（默认 Asia/Shanghai），用于邮箱与下属邮件的时间、分组、日期搜索、最近往来 | [M5/M6 验收](okki-m5m6-phrase-timezone-verification-2026-10-13.md) |
| C6 取证 | 原站此前意外 `SetFieldList` 已落库，“全部客户”现按公司名称降序（用户决定不恢复） | [C6 核对](okki-c6-preference-readback-2026-10-13.md) |
| C7/C14 取证 | 用户批准打开私海、公海详情各 1 个（2 次 `CreateAsyncTask`）：原站 Tips 类型、公海动态展示他人邮件、当地时间按国家推算 | [C7/C14 取证](okki-c7c14-detail-evidence-2026-10-13.md) |
| C7/C14 开发 | “邮件未被查看”Tips（`customerMailTrail.unopenedTips`）；未存时区按单一时区国家推算当地时间（`@crm/db/customer-time-zone`）；公海动态默认值按用户决定不改 | [C7/C14 验收](okki-c7c14-unopened-localtime-verification-2026-10-13.md) |

计数不变：29 项中 1 已关闭、14 本地已验收但原站证据不可得、14 待验收，另列 M2c/C1 两项未知。

## 三、本轮主要代码改动

- 邮件：`apps/app/app/(app)/[slug]/mail/mailbox.tsx`（权限按钮、时区）、`subordinates/subordinate-mail.tsx`、`subordinate-recent-groups.tsx`、`apps/app/lib/mail-date-groups.ts`、`mail-search.ts`、新 `mail-time-zone.ts`、`settings/mail/mail-settings.tsx`（邮件时区下拉）；`apps/api/src/mail/mail-address-terms.ts`、`mail-search.ts`、`mail-failed-attempts.ts`；`packages/db/src/mail-preferences.ts`、`apps/api/src/mail-settings/mail-settings.contracts.ts`。
- 迁移 `packages/db/prisma/migrations/20261014050000_mail_party_phrase_search`（已部署）；schema `EmailMessage.fromSearch/recipientSearch`。
- 客户：`apps/api/src/companies/customer-mail-unopened-tips.ts`、`customer-mail-trail.service.ts/.router.ts`、`apps/app/components/crm/customer-tips.tsx`；`packages/db/src/customer-time-zone.ts`（新导出）、`customer-country-regions.ts`（`customerCountryIso2`）、`company-sheet.tsx`、`customer-pool-detail.tsx`、`i18n-core.ts`（`company.localTimeInferred`）。
- 测试：`mail-address-terms.spec.ts`、`mail-party-name-search`、`mail-failure-attachment-filter`、`mail-advanced-search`（更新）；`mail-date-groups.test.ts`、`mail-search-params.spec.ts`、`mail-settings.contracts.spec.ts`；新 `customer-mail-unopened-tips.integration.spec.ts`、`packages/db/test/customer-time-zone.spec.ts`。
- 文档：`docs/api.md`（短语前缀、邮件时区、未被查看 Tips）、`docs/design.md`（权限按钮、邮件时区、当地时间推算）。

## 四、剩余工作与下一步

1. M13 本地已知错误、PDF预填、繁体与实际页面补验完成到记录范围，原站契约和原生剪贴板仍缺证。当前版本为企业卡构建；不要重新发布旧 r3。
2. C7 本地企业资料卡已按用户回复实现并发布，见 [验收记录](okki-c7-local-company-card-verification-2026-10-13.md)。新增联系人、关键词推荐未实现；外部企业身份和 sales/foundedYear/employees 仍缺来源，不用采购额、创建年、联系人数量代替。
3. M4 仍需模糊旧副本身份的可靠映射证据和真实 Zoho/Gmail 联调。当前约束下不连接真实账户，不猜历史归属。
4. C14 多时区国家的原站选择规则未证，本地不猜时区。公海当地时间页面已经补验，原站动态默认差异继续按用户决定保留。
5. C6 的源站 200 上限仍不可达；跨客群点击涉及未知写入，不自行执行。M5/M6 的源站符号匹配和收件人/抄送显示仍需对照证据。
6. 原生剪贴板、系统通知、真实发信与外部追踪仍未验收，分别需要明确授权或开启对应联调。原站导航/保存结果涉及写操作，也需授权。M14、M17、C11 的算法、关键词与历史缺口不猜、不伪造。

计数仍为 29 项中的 1 已关闭、14 本地已验收且原站证据不可得、14 待验收；另 M2c/C1 两项未知。剩余证据或开发未完成前，目标不标记 complete。

## 五、工具与经验（避免重复踩坑）

- 拥有库运行器：`node .scratch/run-owned-spec.mjs test/<spec> <名> [迁移目录…]`，`OWNED_ICU=1` 建 ICU 库（西里尔大小写需要）。结果在 `.scratch/<名>-result.json`。
- 预览样本脚本（都基于 `member-browser-owned.mjs`，含 seed/fill/cleanup，部分有 grants/state）：`m13-navigation-browser-owned.mjs`、`phrase-search-browser-owned.mjs`、`mail-time-zone-browser-owned.mjs`、`c7-unopened-browser-owned.mjs`；前后用 `recent-address-digest.mjs before|after`。
- 迁移部署：`.scratch/deploy-isolated-phrase-search-migration.mjs` 为最新模板（备份、数据摘要、模型差异、新列核对）。部署后 API 必须立即重启。
- 发布：`node .scratch/build-customer-matching-release.mjs .next-<名>`；选择脚本 `sed 's/codex-customer-tips-20261013/<名>/g' .scratch/select-codex-tips-release.mjs`；核对 supervisor.json 中 PID 命令行后 `taskkill //PID <pid> //T //F`；`node .scratch/start-ingcho-local.mjs --agent-built`；等待约 60 秒再 `runtime-health-probe.mjs 10`（Agent 启动较慢，过早会 ECONNREFUSED）。
- 坑：
  - 多数源文件和 `docs/api.md` 为 CRLF，部分为 LF；脚本编辑前先归一化换行，写回时恢复。
  - 直接用 pg 客户端写无时区时间戳时，传 JS `Date` 会按本机（洛杉矶）时区序列化，要传 `toISOString()`。Prisma 无此问题。
  - 登录会触发自动补全，为拥有样本中的联系人排 `identify` AgentTask（后台 Agent 关闭，不执行）；清理时按 id/联系人精确删除，否则摘要显示 `agentTask` 变化。此前批次遗留若干同类孤立任务未处理。
  - PostgreSQL `[[:alnum:]]` 在 C 区域库不认非 ASCII，会删掉西里尔姓名；搜索词改用显式分隔字符集。
  - `mail-compose-preferences.integration.spec.ts` 已改为拥有库；旧版直接绑定保留库的运行方式禁止使用。标准集成入口要求拥有库标记和关闭的父发信/同步/Agent开关。
  - `contact` 无 `name` 字段，用 `firstName`；`bun test` 不做类型检查，测试夹具字段错误只在运行时暴露。
  - BSK 下拉选项靠得近时可能点到相邻项，选择前 `scroll-to` 并在保存后从库里核对值。
  - 邮箱 URL 的 `address` 参数只在 `addressMatch=ANY` 时生效。

## 六、约束（保持）

- 只用独立工作区 okki-test 与上述预览库；不碰 `crm_ingcho_preview_20261005_db2925` 和 `crm_access_control_20261006`；测试只用 55441 随机库；保留 55441 服务和 3 条无主联系人。
- 原站 crm.xiaoman.cn 只读：打开任何客户详情（私海或公海）都会自动写 `aiAgentWrite/CreateAsyncTask`；点列表表头或列设置会写 `SetFieldList`；每次整页加载会写 `USER_LANGUAGE`（幂等）；打开收件箱会预取 4 封邮件内容，取证时直接打开 `/pro/mail/search?…`。用户对详情的批准只限那 2 次，再次操作前必须先问。不打开邮件正文，BSK 不用 `tab list`，只用自有会话。
- 真实发信、自动同步、后台 Agent 保持关闭；不改浏览器通知权限；不覆盖系统剪贴板。
- 不提交、不加 coauthor；不写代码注释；UI 只用 `packages/ui`，不加 className 覆盖；不用 `useEffect`；只有根目录一个 `.env`；私有证据只放 `.scratch`。
