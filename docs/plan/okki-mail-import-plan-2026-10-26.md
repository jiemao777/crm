# 小满历史邮件导入 Pangoo（本地）计划

日期：2026-10-26。输入是已完成的导出：`.pi-runtime/okki-mail-export/`，54,860 个 `.eml`、26.44 GB、5 个邮箱、50,847 个唯一 Message-ID。目标环境是本地 Pangoo（`http://localhost:3300/pangoo`，库 `crm_ingcho_preview_pangoo_20261021`，管理员 `peter@pangoogroup.com`，7,838 家客户、8,579 位联系人）。

本计划只做导入。不改根 `.env`，不连 Ubuntu，不连原站，Pangoo 四项开关保持关闭，不建客户、不发信、不开自动同步。

## 1. 输入事实

| 项 | 值 |
| --- | --- |
| 文件 | 54,860 `.eml`，26.44 GB |
| 唯一 Message-ID | 50,847（重复 3,801，多出 4,013 份副本） |
| 同邮箱内重复 | 412（maisie 的 317 封试跑与小满旧件重叠） |
| 跨邮箱重复 | 3,389（同事互发，属正常，导入时各归各人） |
| 无 Message-ID | 2 |
| 超 50 MiB 单封上限 | 0 |
| 缺口 | `7481317508`（服务端"系统繁忙"）；`info@yongkang-med.com` 按用户决定排除，仅留 5 封试跑样本 |

## 2. 代码事实（决定导入结果，先写清楚）

1. 限额：单封 ≤50 MiB；单次导入 ≤2 GiB、≤100,000 条；每用户"导入暂存"配额 4 GiB（`mail-import.contracts.ts:25-28`）。worker 全局串行，5 秒轮询（`mail-import.service.ts:88-98`）。
2. 归属：每个 job 绑定 `userId` + 可选 `mailboxAccountId` + 单个 `folderId`；导入后消息一律 `isRead=true`、`starred=false`（`mail-import.service.ts:728-750`、`mail-import-parser.ts:87-88`）。
3. 方向：`direction` 由 `From` 与目标地址比较得出；没有 `mailboxAccountId` 时目标地址退化为用户邮箱（`mail-import.service.ts:615-619`、`validateTarget`）。**因此每个邮箱必须有地址匹配的 mailboxAccount，否则已发送邮件会被判成收件。**
4. 去重：按 `rfcMessageId`（兼容 `originalRfcMessageId`），且只在该用户自己的邮件范围内；命中即标 `DUPLICATE`，不写入（`mail-import.service.ts:629-673`）。
5. 每个线程无条件创建一条 `Activity`（`mail-ingestion.service.ts:496-529`），不受 `skipAutomation` / `skipRules` 影响。抽样 400 封，约 1.01 封/线程 —— 全量约 **5.4 万条动态**，绝大多数 `companyId`/`contactId` 为空。
6. 客户关联只从"同一 `rootMessageId` 的既有线程"继承；导入本身不按往来邮箱匹配客户或联系人；`autoCreate` 固定 false，不会建客户。
7. 正文与附件都进 Postgres：`EmailMessage` 存正文，`EmailAttachment.content` 是 `Bytes`（`schema.prisma:1872-1887`、`mail-ingestion.service.ts:806-821`）。按 400 封抽样外推：正文约 8.5 GB、附件约 12.7 GB。
8. 上传接口：`POST /api/mail/imports/upload?options=<json>`，multipart 字段名 `file`，支持 EML / ZIP / PST / MBOX（`mail-import.controller.ts:18-40`、`mail-import-storage.ts:91-149`）。

## 3. 六个必须先定的决定

| 编号 | 问题 | 建议 |
| --- | --- | --- |
| D1 | 归属人：5 个邮箱分别归哪个 CRM 用户 | 先全部归管理员，导入完成后再决定是否按成员分发；本地 Pangoo 只有 1 个账号，按人分发要先建账号 |
| D2 | 文件夹：是否保留 收件箱/已发送/草稿 + 7 个自定义文件夹 | 保留。一个文件夹一个 job，便于对账，也避免"全部塞进收件箱" |
| D3 | 动态：是否接受约 5.4 万条 `Activity` | **已决定（2026-10-26）：导入不建 Activity。** 已改为 `source === "import"` 时默认 `createActivity=false`（`mail-ingestion.service.ts`），导入入口显式传 `false`（`mail-import.service.ts`） |
| D4 | 客户关联：是否导入后按参与人邮箱回填 company/contact | 放二期。先保证邮件进得去、数量对得上 |
| D5 | 存储：C 盘剩 15 GB，库要涨约 20 GB | 先解决。把 Postgres 数据目录迁到 F/D 或加盘，再开始导入 |
| D6 | 范围：是否含垃圾箱、已删除、自定义文件夹、草稿 | 按导出结果全导（不含垃圾箱/已删除，导出里也没有） |

## 4. 分批方式

按"邮箱 × 文件夹"切 job，每个 job 先打包成 zip，控制在 1.8 GiB / 9 万条以内（留余量）。按体积估算约 16–20 个 job，例如：

| 邮箱 | 文件夹 | 文件数 | 约体积 | job 数 |
| --- | --- | --- | --- | --- |
| 32100180 | receive | 21,578 | 6.5 GB | 4 |
| 32100180 | send | 8,060 | 约 5 GB | 3 |
| 32100180 | f-alibaba | 5,065 | 约 2 GB | 2 |
| 32100180 | draft / 其余 6 个自定义 | 1,315 + 1,765 | 约 1.5 GB | 2 |
| 48541016 | imap-inbox | 8,454 | 约 4 GB | 3 |
| 48541016 | receive-old | 6,201 | 约 4 GB | 3 |
| 48541016 | 其余 | 370 | 约 1 GB | 1 |
| 48155677 / 48382720 / 48153832 | 全部 | 2,047 | 约 0.5 GB | 1 |

同一用户同时只允许一个 job 在跑，所以按邮箱串行，跨用户可并行。

## 5. 阶段

### P0 预检与备份（不写入）
1. 起本机 PostgreSQL（55440）、Pangoo API/App（3300/3301），确认管理员能登录。
2. 全库 `pg_dump` 到 `.scratch/pangoo-local-runtime/before-mail-import.dump`，记录大小与哈希。
3. 盘点 Pangoo 现有 `user`、`mailboxAccount`、`mailboxAccountFolder`、`emailMessage` 数量；确认库里没有同源邮件（避免与既有副本互相判重）。
4. 复核磁盘：库所在盘可用空间 ≥ 30 GB，导出原件所在盘不再写入。
5. 冻结：导入期间不启自动同步、不开发信。

### P1 建目标对象（可回滚）
1. 为 5 个邮箱各建一个 `mailboxAccount`（地址与导出邮箱一致，`enabled`），归属 D1 决定的用户。
2. 按 D2 在每个账号下建文件夹：收件箱、已发送、草稿，以及 7 个自定义文件夹（alibaba、xiaoman-sys、simplesite、lysine、india-yeast、sgs-israel、y2023）。
3. 记录全部新建对象的 id 到 `.scratch/okki-mail-import/targets.json`，供对账与回滚。

### P2 试导（300–500 封，必须先过）
从 2 个邮箱、3 个文件夹里选 400 封：含附件、内嵌图、中文主题、23 MB 大附件、已发送、2015 年最旧一封。
判定标准（全部通过才继续）：
- `imported + duplicate + failed` 等于该 job 的条目数；
- 抽 10 封核对：主题、发件人、时间、附件名、附件数、正文摘要；
- 已发送邮件的 `direction` 是 `OUTBOUND`，收件是 `INBOUND`；
- 文件夹落位正确，列表里是已读；
- 作业详情页数字与预期一致；
- 记录 Activity 实际增量（验证 D3 的估算）。

### P3 全量导入
1. 顺序：32100180 → 48541016 → 48155677 → 48382720 → 48153832；每个邮箱内 receive → send → draft → 自定义。
2. 每个 job 上传后等状态到 `COMPLETED`，把 job id、计数、耗时写进 `import-log.jsonl`。
3. 失败条目不整体重试 job，先用 `retry` 只重跑 `FAILED` 条目；连续 3 个 job 失败即停，报告。
4. 任何 401/403/登录失效立即停，等人工重新登录，不换账号、不并发。

### P4 对账与验收
1. 总量：`sum(imported) + sum(duplicate) + sum(failed) = 54,860`，逐邮箱逐文件夹与导出清单对齐，差额逐项说明。
2. 抽样：随机 100 封，比对主题/时间/附件数量；随机 20 个附件下载并校验大小。
3. 抽查 3 个客户：时间线、邮件会话、正文渲染、附件可下载。
4. 记录库体积增量与附件总量，和 P0 的备份对比。

### P5 客户关联回填（可选，二期）
按"参与人邮箱 = 联系人邮箱"匹配 `contact`/`company`，回填 `EmailThread.companyId/contactId`，只处理置信度高的精确匹配，写回填报告，不建新客户。

### P6 收尾
1. 写 `docs/plan/okki-mail-import-handoff-2026-10-26.md`：job 清单、计数、差额、验收结论。
2. 保留导入暂存 zip 到验收通过后再删，删前确认 `mailImportJob.storageDeletedAt` 已置位。
3. 告知用户：Pangoo 四项仍关闭；原站与 Ubuntu 未动。

## 6. 时间与容量

- 解析入库：按 0.3–0.8 秒/封估，54,860 封约 **5–12 小时**（大附件邮件更慢）。
- 上传：26 GB 分 16–20 批，本机内网，约 1–2 小时。
- 库增量：正文约 8.5 GB + 附件约 12.7 GB + 索引/WAL，预留 **25 GB** 比较稳。
- 导出原件 26.44 GB 继续留在 `.pi-runtime/okki-mail-export/`，验收前不删。

## 7. 风险

| 风险 | 影响 | 处置 |
| --- | --- | --- |
| 磁盘不足 | 导入中途库写满，事务失败、实例不可用 | P0 必须先加空间或迁移数据目录；导入中每 2 小时看一次剩余空间 |
| 动态洪水 | 约 5.4 万条无客户关联的 Activity 污染时间线 | D3 先定；不先定就不要开跑 |
| 方向判错 | 已发送被判成收件，客户时间线错位 | 每个邮箱必须建匹配地址的 mailboxAccount；P2 专门验这一项 |
| 导入不可逆 | 没有"按 job 删除"功能 | 依赖 P0 全库备份；job id 全程记录 |
| 重复副本 | 412 封同邮箱重复会被判 DUPLICATE | 预期行为，不报错、不强行写入 |
| 钓鱼/垃圾邮件 | 历史收件箱里有大量伪造 DHL/PO 邮件 | 可以入库；验收时不要双击附件，附件只做下载和大小校验 |
| 50 MiB 上限 | 本批 0 封超限 | 无需处理；如后续新增年份再查 |

## 8. 回滚

1. 导入前 dump 是唯一可靠回退点：`pg_restore` 整库恢复，恢复到导入前状态。
2. 不接受"按 job 精确删除"作为回滚手段：删除邮件会连带 thread/activity/attachment，需要单独设计与授权。
3. 新建的 mailboxAccount 与 folder 可单独删除，不影响已有数据。

## 9. 不在本计划内

- 开 Pangoo 发信、发送队列、自动同步、后台 Agent；
- 按客户/联系人自动建关联（二期）；
- 导入 `info@yongkang-med.com` 剩余 3,393 封（用户已决定排除）；
- 重试 `7481317508`（服务端拒绝，需用户在原站手动导出）；
- 发布 Ubuntu、连原站、改根 `.env`。

## 10. 待用户确认

1. **D1 归属**：5 个邮箱全部归管理员 `peter@pangoogroup.com`，还是先建成员账号再按人分？
2. **D3 动态**：已按建议实现（导入不建 Activity），等待导入验收时复核。
3. **D5 存储**：把 Postgres 数据目录迁到 F/D，还是加一块盘？这一步不做完，P3 不能开始。

## 11. 实施记录（2026-10-26）

### D3：导入不建 Activity（已实现）

- `apps/api/src/mail/mail-ingestion.service.ts`：`MailboxConfig` 增加 `createActivity?: boolean`；`forMailbox` 归一化为 `config.createActivity ?? config.source !== "import"`；原来无条件创建/更新 `Activity` 的代码块改为受该开关控制。
- `apps/api/src/mail-import/mail-import.service.ts`：导入入口显式传 `createActivity: false`。
- 测试：`apps/api/test/mail-ingestion.spec.ts` 的导入用例新增 `expect(state.activityCreate).toBeUndefined()`；该文件 14 项通过，`apps/api` 单独 `tsc --noEmit` 通过。
- 未验证：`mail-import.integration.spec.ts` 需要 55440 数据库，本轮机器上 PostgreSQL 与 Docker 均未运行，留到 P2 一起跑。
- 影响面：只有 `source === "import"` 受影响；Gmail/Zoho 同步、发信写入仍按原逻辑创建与更新 Activity（既有用例覆盖）。

