# 客户与邮件目标推进记录（2026-10-13）

C6本地公海跨页全选已实现、发布和实际页面验收：211全选、200执行边界、分页保留、关键词/国家/权限变化清空、取消回到当页均通过。最新版本 `.next-codex-c6-public-crosspage-r5-20261013`，BUILD_ID `cr29K3nCIkyVXdo4TVf7m`，健康156/0，无迁移，发信继续关闭。原站执行上限仍缺具体授权，C6不整项关闭；见 [公海跨页验收](okki-c6-public-crosspage-verification-2026-10-13.md)。

最新 C7 进展：用户选择的本地企业资料卡已实现、发布并完成私海/公海实际页面与撤权检查，见 [验收记录](okki-c7-local-company-card-verification-2026-10-13.md)。只显示已保存资料，外部企业匹配和工商字段未实现；新增联系人、关键词推荐仍未完成。C7 状态和 29 项计数不变，真实发送、自动同步和后台 Agent 保持关闭。当前构建为 `.next-codex-c7-local-company-card-20261013`，BUILD_ID `TAFAfbiArep_cBUarghbH`，健康检查 148/0；旧构建信息为历史记录。

C7 缓存契约补证已完成：企业卡八字段、描述truthy筛选及外部企业跳转定位；本地缺可信工商字段投影，普通摘要不能替代。REA34脚本解析，语义partial；原站请求0、写入0，未改变应用或权限。内容范围问题仍未回复，目标active、计数不变，见企业卡契约记录。

第三版繁体已发布并完成本版5个检查（分类、公海时间、主管时区两档、正文原值）。解决本地2010端口冲突及API旧地址保护，Agent/API桥接改用2012、原历史和根.env保留，整体健康48/0。原32任务与1359生产文件哈希不变，158表仅rateLimit差异，样本/会话清理、临时库0，发信关闭。目标active，源站与其他待验门槛不关闭，见繁体验收及端口恢复记录。

繁体 r2 已取得 8 个实际检查，自动翻译干扰已消除；完整回执与边界见繁体验收记录。补了邮箱分类标签变量的漏转，类型通过，r3 构建通过、尚未发布。公海、主管数据和邮件正文仍待本批验收，不能用空状态代替。第二轮样本、凭据、会话已清理，英文恢复，原32任务不变，发信关闭、计数不变、目标active。

繁体第一版发布后原生验收发现 Chrome 自动翻译干扰，修正版 `.next-codex-goal-traditional-ui-r2-20261013` 已发布，健康48/0，18测试/5023断言与类型重检通过。原生复验未完成，M13不关闭。第一轮样本、凭据和会话已清理，英语恢复，原32任务不变，158表仅rateLimit变化，临时库0。下一步用新自有会话和 codex-hant-r2 样本复验，见繁体验收记录；下方未发布描述为早期状态。

M13 繁体代码与独立构建通过：18 测试/5023 断言，app/API 类型检查通过，1359 源文件构建期间未变。尚未切换预览或做实际页面验收；新构建 `.next-codex-goal-traditional-ui-20261013`，运行版本仍为报价 PDF 构建。158 表和原 32 任务未变，临时库 0，真实发信关闭，计数不变，目标 active。下一步做语言切换/刷新、客户/邮件业务文本保留及日期时区页面验收，见 [繁体代码与构建记录](okki-goal-m13-traditional-ui-verification-2026-10-13.md)。

2026-10-13 标准测试入口收尾：集成测试先校验拥有库和关闭的父发信/同步/Agent开关，拒绝预览与保留库；Windows路径统一、回收HTTP归集成。修正旧夹具后客户邮件163文件/510单元测试/69167断言通过；两个标准入口隔离集成通过，临时库清零。生产1356源文件哈希和预览版本不变，158表未变、原32任务保留，真实发信关闭。见 [标准测试入口验收](okki-goal-standard-test-runner-verification-2026-10-13.md)。目标active，计数不变。

2026-10-13 M13报价PDF预填已发布 `.next-codex-goal-quotation-pdf-20261013`（无迁移、发信关闭），实际预览草稿与67663字节PDF核对、关闭后持久化和发送禁用通过。SQL70测试/446断言、单元11断言、5个组件浏览器场景通过（另2可选浏览器跳过）；稳定健康48/0，启动阶段5次Agent拒连另留回执。样本和本次拥有任务已清理，原有32任务未变、158表仅rateLimit变化。PDF是本地默认，原站附件契约未证，M13和目标不关闭。见 [报价PDF验收](okki-goal-m13-quotation-pdf-verification-2026-10-13.md)。下方旧构建与“无附件/格式待选择”为历史。

2026-10-13 客户测试工程收尾：24个旧固定库入口已改为运行器拥有库，18套回归60测试/2509断言通过、无跳过，API类型通过；修复4套夹具对预存工作区的依赖。直接查55441随机临时库0，生产源/预览不变，32条遗留任务未变。真实发信关闭，计数不变，目标active。见 [客户测试隔离验收](okki-goal-customer-test-isolation-2026-10-13.md)。

2026-10-13 邮件测试工程收尾：21套测试已脱离旧保留库，独立随机库180测试/1383断言通过（另2可选浏览器跳过）、API类型通过；直接查55441运行器随机库0。生产源/预览构建不变，发信关闭。32条遗留任务未变，28条孤立任务无确切归属回执，保留。客户侧测试入口待继续迁移，目标active，验收计数不变。见 [邮件测试隔离验收](okki-goal-mail-test-isolation-2026-10-13.md)。

最新M13：31条已知英文提示中文呈现已接入并发布 `.next-codex-goal-mail-errors-20261013`，真实中英文版本冲突提示/拒绝写入通过。繁体能力核对为当前无此模式，报价附件格式仍待选择，目标active。见 [本批验收](okki-goal-m13-errors-verification-2026-10-13.md)。

后续 M4 更新：映射账户的旧Zoho副本已补精确source删除/恢复并发布；SQL91、MIME23断言通过，生产sync入口已验证。下方“当前未改旧逻辑”是对照阶段快照。模糊source=zoho仍不改，真实联调暂缓，目标active。见 [旧Zoho修复](okki-goal-legacy-zoho-verification-2026-10-13.md)。

用户要求以目标模式完成剩余工作。目标已建立并保持 active，不能将“当前约束下做过一批”记为全部完成。只做客户和邮件；真实发信、外部联调、自动同步、后台 Agent 关闭。原站写操作、系统通知权限和系统剪贴板仍不改。

## 本批已完成

### 两处真实页面验收

使用 BSK 自有会话 wern、独立预览及拥有的临时成员/部门/邮箱样本，未访问原站。

- C14：具有公海 all-read 的临时成员打开马来西亚公海客户，看到 `Wed 12:50 AM (estimated from country)`。公海详情当地时间推算页面缺口已补，公海动态默认设置未改。
- M6：下属邮件使用实际部门管理范围和下属自己的邮箱副本。样本分别为上海自然日零点前后半小时，默认显示 `Oct 14, 2026, 12:30 AM` 和 `Oct 13, 2026, 11:30 PM`；改为洛杉矶后为 `Oct 13, 2026, 9:30 AM` 和 `Oct 13, 2026, 8:30 AM`；恢复上海后回到原结果。浏览器本身为洛杉矶时区。
- 个人邮件时区本次由拥有夹具写入完整、有效的个人偏好后导航读取，未再次测试设置页下拉保存（Claude 已有该页面链路验收）。两次初始失败来自夹具错误的偏好 JSON 结构，不能算产品失败或通过；修正为默认完整值之后才记录切换通过。查询旧错误时按默认时区回退的问题仍可作为后续错误呈现核查点，不据此修改产品。

私有完整观察及回执：`.scratch/codex-goal-browser/`。两个大项仍待验收，原站规则对照未因此完成。

### 邮件测试固定库依赖

已改造 `mailFixture`、`mail-http-worker` 和 `mail-compose-preferences.integration.spec.ts`，不再访问固定保留库。

新共享 guard 只接受 127.0.0.1:55441、`crm_main_products_test_<32位hex>`，且必须与运行器的 OWNED_TEST_DATABASE 完全一致，自动同步及 Agent 后台必须关闭。旧保留库、远程地址、伪造标记、开启后台均拒绝。运行器创建、标记、schema-only 复制和最终删库核验提供拥有证明。

HTTP 测试子进程仅为了模拟送信将自己的 MAIL_SENDING_ENABLED 设为 true；ZohoSmtpService 与 GoogleSyncService 均为测试桩，系统通知 SMTP 主机清空、送信队列关闭、Agent URL 指向本机不可用端口。没有真实供应商凭据或网络投递。**独立预览和父运行器的真实发送开关仍为 false**，没有修改根 .env。

| 验证 | 结果 |
| --- | --- |
| 邮件工作流 HTTP/SQL | 16 通过、137 断言；1 个可选 Chrome 测试跳过 |
| 个人写信偏好 SQL | 8 通过、37 断言 |
| 旧库/远端/错误标记及后台 guard | 1 通过、6 断言 |
| Zoho MIME 单元回归 | 5 通过、23 断言 |
| 供应商删除/Gmail 标签 SQL 回归 | 2 通过、53 断言 |
| api/app 类型检查 | 5 任务通过 |

上述验证合计 32 个测试通过、256 断言，另有 1 个跳过；不表示全仓测试通过。其余硬编码旧库的测试仍待逐套改造。SQL 回执：`.scratch/codex-goal-mail-owned-first-result.json`、`codex-goal-compose-owned-first-result.json`、`codex-goal-m4-regression-result.json`，均 schema diff=0、cleanupVerified=true。

## M4：旧 Zoho 路径对照

这是当前仓库 legacy zohoMailbox 与新 MailboxAccount 路径的源代码对照，不是供应商运行或原站逆向证据。共享实现 `apps/api/src/zoho/zoho-mail.service.ts`、`apps/api/src/mail/mail-ingestion.service.ts`。

| 边界 | legacy zohoMailbox | 新 MailboxAccount |
| --- | --- | --- |
| 配置/状态 | zohoMailbox 与 zohoMailboxFolder；可映射 legacyZohoMailboxId 对应账户 | mailboxAccount 与 mailboxAccountFolder |
| 公共处理 | IMAP 连接、完整 MIME 解析、Message-ID 去重、收发方向、每轮新邮件80条、UIDVALIDITY 改变暂停 | 相同共享逻辑 |
| 初次绑定 | 从 uidNext-1 建立游标，保留过去历史不自动导入 | 相同 |
| 文件夹身份 | legacyFolderIds=true；旧文件夹关联写入 emailMessageFolder，EmailMessageSync.folderId=null | EmailMessageSync.folderId 指向 mailboxAccountFolder |
| 副本键 | 无映射账户时 source=zoho；有映射账户可包含账户/旧文件夹，但 folderId 仍为null | source 包含账户和文件夹，且 folderId 为明确关联 |
| 删除比对 | syncFolder 只在传入 mailboxAccountId 时调用 reconcileFolder，所以旧路径不会比对 | 同文件夹 1:lastUid UID 列表，两次缺失确认；重复 Message-ID 改指向；失败不隐藏；每轮缺失最多200条 |
| 恢复 | 共享 ingestion 有恢复代码，但旧路径不主动产生相应删除状态，不能等同新路径完整恢复验收 | 已有模拟供应商/SQL 删除后移回恢复验收 |

不能直接把新路径删除查询复制到旧路径：新查询依赖非空 folderId、账户与精确 source；无映射账户时旧 source=zoho 跨文件夹不具备同等身份边界。需先确定旧副本如何可靠对应原文件夹，才能修改删除行为。当前未改旧 Zoho 产品逻辑、未迁移、未同步真实账户。代码层对照已完成，legacy 删除支持和真实联调仍未完成，M4 保持待验收。

## 清理核查

- 直接查询 55441：本运行器模式 `crm_main_products_test_<32位hex>` 的随机库数量为0。只证明该模式，不声称服务上没有其他库。
- 临时公海客户、部门及下属先删除并恢复样本邮箱归属，再运行原拥有夹具 cleanup。账号、消息、线程、同步、邮箱、文件夹、黑名单计数全部0；凭据文件已删除；BSK wern 已停止。
- 158 个业务表前后摘要只 rateLimit 改变，AgentTask 与原三条无主联系人未改。55441 服务保留。
- AgentTask 只读查到32条，其中28条关联客户/联系人已不存在。本批没有删掉它们。“孤立”不等于有确切的当前拥有证明；后续继续匹配原始夹具身份，无法匹配的保持待确认。
- 本批整理摘要时误用了上一批脚本，覆盖了旧 Tips 的前置摘要；已将本批快照分离至 `codex-goal-pages-digest-before.json`，并使用新专用脚本。业务数据未受影响。上一批原前置摘要未能恢复，旧最终验收回执仍保留，不能拿本批摘要重建旧证明。

本批没有改产品运行代码或发布新预览；继续运行 `.next-c7-unopened-tz-20261013`。

## 尚未完成的目标工作

1. M4：可靠旧文件夹/副本身份与删除支持，真实 Zoho/Gmail 结果暂缓。
2. M13：中文服务端提示、报价附件、繁体能力范围核对；原生剪贴板需额外允许覆盖，原站导航需源站写授权。
3. 其余测试的保留库依赖逐套迁移，不在旧库执行。
4. 28条旧孤立任务的原始拥有证据与可安全清理范围。
5. M2b/M10 的真实系统通知、M3b/M7–M9/M11 的真实账户/投递、C1/M2c 及客户权限/算法对照仍受既有约束阻挡。

计数保持 1/14/14，M2c/C1 两项未知另列；目标 active，不声称全部完成。
