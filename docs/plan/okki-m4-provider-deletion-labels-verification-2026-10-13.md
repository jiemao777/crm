# M4 Zoho 删除同步与 Gmail 自定义标签验收（2026-10-13）

按 [设计](m4-zoho-deletion-gmail-labels-design-2026-10-13.md) 实施，用户确认采用建议方案：Zoho 全量 UID 比对加两次确认；Gmail 标签本轮实施；沿用“供应商删除只隐藏副本、邮件行保留”的既有语义；不连接 Zoho。结果只代表模拟供应商响应加隔离数据库，真实 Zoho/Gmail 联调仍暂缓，M4 保持**待验收**。29 项计数不变。

## 改动

- 迁移 `20261014010000_mail_provider_missing_and_labels`：`emailMessageSync.providerMissingAt`、`mailboxAccountFolder.providerId/name`（账户内 providerId 唯一）、新表 `emailMessageSyncLabel`。只新增，不改现有数据。
- `zoho-mail.service.ts`：同步账户的 INBOX/SENT 时先对已同步范围 `1:lastUid` 做 `UID SEARCH`，首次缺失记 `providerMissingAt`，连续第二次缺失才写 `providerDeletedAt`；重新出现清除；隐藏前按 Message-ID 搜索并改指向仍存在的重复 UID；列表失败不改；每次最多 200 个。
- `mail-ingestion.service.ts`：恢复副本时的扩展访问范围由仅 Gmail 扩到 Zoho，并清除 `providerMissingAt`。原因：用户主动触发的 Zoho 同步在其访问范围内运行，已删除副本对其不可见，邮件移回时会找不到旧副本。
- `gmail.client.ts`、`gmail-sync.service.ts`：每次增量同步读 `labels.list`，可见的 USER 标签建为供应商文件夹（路径 `label:<id>`，可改名）；Gmail 侧删除或隐藏的标签连同关联删除；抓取邮件时按 `labelIds` 整体替换关联；读取标签失败时关联不变。
- `mail-search.ts`、`mail-list.ts`、`conversation.service.ts`：文件夹过滤和计数识别标签关联，计数返回显示名。
- `mailbox.tsx`：文件夹列表、高级搜索文件夹选项和列表标题显示标签名。
- `docs/api.md` 记录了规则。

## 验证

| 类型 | 结果 |
| --- | --- |
| 新集成测试 `mail-provider-deletion-labels.integration.spec.ts` | 2 测试 / 53 断言通过 |
| 迁移与 Prisma 模型差异 | 拥有库应用迁移后 `migrate diff` 无差异 |
| 单元测试 zoho-mail、gmail-sync、gmail-read-receipt-attachments | 22 通过 |
| 回归（每个用独立拥有库） | gmail-label-state 116、高级搜索 26/135、副本视角 84、下属邮件 86、客户回复模型 116、往来偏好 26、公海回收 32/1021，全部通过 |
| 类型检查 app + api | 通过 |
| 预览真实页面（BSK） | 邮件页显示两个标签名；标签计数和收件箱计数都排除供应商已删除副本；点击标签只列出带标签的邮件，URL 为 `?folder=label:Label_A`；空标签显示“没有会话” |

Zoho 测试覆盖：首次缺失只挂起、重新出现清除、列表失败不标记、第二次缺失隐藏、同一邮件在 SENT 的副本和其他用户的副本不受影响、邮件行保留、其他用户仍可见、重复 Message-ID 改指向、在启用的访问范围内移回后恢复同一副本、UIDVALIDITY 变化仍暂停。Gmail 测试覆盖：系统与隐藏标签不建、多标签、改名保留同一文件夹、标签移除事件、读取标签失败不改关联、Gmail 删除标签后清除关联但邮件保留、本地 `MailFolder` 不变、永久删除后标签计数为 0、无权用户看不到。

不能运行的相关测试：`mail-accounts`、`mail-upgrades`、`mail-automation` 等仍硬编码共享固定库，本轮未改造。

## 发布与清理

- 独立预览迁移：先备份 `.pi-runtime/backups/claude-provider-labels-before-1791884638690.dump`，部署和模型差异均为 0，158 张原表数据摘要不变，仅新增 `emailMessageSyncLabel`；回执 `.scratch/claude-provider-labels-migration-deployment.json`。
- 新构建 `.next-m4-provider-labels-20261013`（BUILD_ID `NK1dQzGHda0upLNH-P9DV`），按进程身份重启自有守护进程，健康检查 76 请求 0 失败。真实发信、自动同步、后台任务保持关闭。
- 页面验收夹具 `.scratch/provider-labels-browser-owned.mjs`：清理后邮件、线程、副本、标签、账户、文件夹和临时用户均为 0；157 张表摘要只有登录产生的 `rateLimit` 变化。BSK 会话已停止。所有拥有临时库删除并核实。
- 证据：`.scratch/okki-m4-provider-labels-20261013/`（截图）、`.scratch/provider-deletion-labels-r3-result.json`、`.scratch/m4-reg-*-result.json`。

## 仍待验收

- 真实 Zoho 删除、自动清除关闭时的行为，以及 Zoho 是否支持 QRESYNC：外部联调暂缓。
- 真实 Gmail 标签及历史事件：外部联调暂缓。
- 移到未同步文件夹与删除无法区分；旧版 `zohoMailbox` 连接不做删除比对。
- 页面中已有的“CRM CRM 归档/回收站”重复前缀是既有问题，本轮未改。
