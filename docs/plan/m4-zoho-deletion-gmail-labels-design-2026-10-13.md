# M4 设计：Zoho 删除同步与 Gmail 自定义标签（2026-10-13，已确认并实施）

用户确认按建议方案实施，结果见 [M4 验收](okki-m4-provider-deletion-labels-verification-2026-10-13.md)。真实 Zoho/Gmail 联调继续暂缓，实施后的结论只能是“模拟供应商响应 + 隔离数据库验收”，M4 仍为待验收。

## 现状（代码核实）

- **Gmail**：`gmail-sync.service.ts` 增量读取 History；`messagesDeleted` 把对应副本写 `providerDeletedAt`，`labelsAdded/labelsRemoved` 只触发重新抓取。抓取时只认 `TRASH/SPAM/SENT` 三个标签，映射为 `mailboxAccountFolder` 并写入副本唯一的 `folderId`。自定义标签全部丢失。
- **Zoho（IMAP）**：`zoho-mail.service.ts` 只同步 INBOX 和 SENT，按 `UIDVALIDITY + lastUid` 只抓新邮件，从不发现删除或移出。每个“账户+文件夹”一条副本（`source = zoho:<账户>:<文件夹>`），`providerMessageId` 存 UID。
- 读取侧已统一：`providerDeletedAt` 不为空的副本在邮箱列表、搜索、访问判断中都不算可见（`packages/db/src/mail-access.ts`、`mail-search.ts`）。邮件行本身保留，不物理删除。
- 本地个人分类是 `MailFolder`（用户自己的 CRM 文件夹），与供应商文件夹 `mailboxAccountFolder` 是两张表，互不影响。

## 供应商依据

- Gmail `users.history.list`：`messageDeleted` 只表示永久删除（“deleted (not Trashed)”）；移入垃圾箱是加 `TRASH` 标签。过期的 `startHistoryId` 返回 404，需要全量同步（现有代码按“暂停待复核”处理，保留）。
- Gmail 标签：分 SYSTEM 和 USER 两类，一封邮件可有多个标签。`labels.list` 只返回 id、name、type、两种可见性，可用现有 `gmail.readonly` 权限读取，不需要新增 OAuth 权限。
- Zoho IMAP 官方说明没有列出 CONDSTORE/QRESYNC 等扩展；“Auto-Expunge”关闭时，客户端删除的邮件会带删除标记留在服务器上，直到被清除。因此不能假定 Zoho 支持 QRESYNC。

## 方案 A：Zoho 删除和移出

1. **检测方式**：每次同步 INBOX/SENT 时，对已同步范围 `1:lastUid` 执行 `UID SEARCH`，得到服务器上仍存在的 UID，与本地该文件夹未删除副本的 UID 比对。所有 IMAP 服务器都支持，不依赖扩展。服务器若声明 QRESYNC，以后可改用增量的 VANISHED，作为优化，不在本轮做。
2. **只把“已不存在”当删除**：带 `\Deleted` 标记但尚未清除的邮件不算删除（Zoho 关闭自动清除时可能撤销）。移到未同步的文件夹（如垃圾箱、归档）在 IMAP 里与删除无法区分，统一记为“已不在该文件夹”。
3. **两次确认**：第一次发现缺失只记 `providerMissingAt`（新增可空列），下一次同步仍缺失才写 `providerDeletedAt`。期间重新出现则清除。防止一次异常的搜索结果批量隐藏邮件。
4. **同一 Message-ID 多份**：标记前，在该文件夹按 `HEADER Message-ID` 搜一次；若仍有同 ID 的其他 UID，就把副本改指向该 UID，而不是删除。
5. **安全边界**：搜索失败、返回异常或 UIDVALIDITY 变化时一律不标记，沿用现有“暂停、不推进”的规则。每次最多处理 200 个缺失副本，其余下次继续。只影响该用户、该账户、该文件夹的副本；其他用户的副本、其他文件夹的副本、SMTP 发送记录都不动。
6. **恢复**：邮件移回后会有新 UID，按现有入库合并逻辑找到同 RFC 的旧副本，清除 `providerDeletedAt` 并更新 UID。实施时确认 Zoho 路径也走这段（目前恢复逻辑的一部分只对 Gmail 生效）。
7. **旧版 `zohoMailbox` 路径**（没有账户的旧连接）本轮不改，记为差异。

## 方案 B：Gmail 自定义标签

1. `mailboxAccountFolder` 新增可空列 `providerId`（Gmail 标签 id）和 `name`（显示名）。新增关联表 `emailMessageSyncLabel(syncId, folderId)`，因为一封邮件可有多个标签，而副本只有一个 `folderId`。
2. 每次 Gmail 同步读一次 `labels.list`：新建或更新 USER 标签（按 id 匹配，改名只改显示名）；标签已删除的，删除本地标签定义及关联，邮件本身不动。`labelListVisibility = labelHide` 的标签不显示。
3. 抓取邮件时按 `labelIds` 整体替换该副本的标签关联；`labelsAdded/labelsRemoved` 本来就触发重新抓取，所以同一套逻辑覆盖增删。现有 `TRASH/SPAM/SENT` 的处理和 v1 游标重放、失败不推进的保护保持不变。
4. 邮件页文件夹列表在对应 Gmail 账户下显示这些标签（只读），点击按标签过滤；计数和可见性仍走现有读取范围，看不到的邮件不计入。CRM 内不提供给 Gmail 加、删标签，也不把供应商标签写进本地 `MailFolder`。
5. 系统分类标签（`CATEGORY_*`、`IMPORTANT`）本轮不显示，避免与本地分类重复。

## 迁移

新增两列（`emailMessageSync.providerMissingAt`、`mailboxAccountFolder.providerId/name`）和一张关联表，都是可空或新增，不改现有数据。按惯例：先备份独立预览，应用后核对原表数据摘要，再发布。克隆结构时注意不要重复添加已有的 `providerDeletedAt`。

## 验收计划（模拟供应商 + 拥有临时库）

覆盖：当前邮箱副本删除、其他用户副本不受影响、同 RFC 多副本、重复和迟到事件、缺失一次后恢复、两次确认、搜索失败不标记、UIDVALIDITY 变化暂停、分页/单次上限、撤权后不可见；标签新建/改名/删除、多标签、标签增删事件、隐藏标签、读取范围计数。邮件页标签列表做一次组件浏览器验收。真实 Zoho/Gmail 结果仍待外部联调。

## 需要确认

1. 方案 A 的检测方式（全量 UID 比对 + 两次确认），是否同意。
2. 方案 B 是否本轮就做；它包含界面改动（邮件页新增只读标签列表）。
3. 已有语义：供应商删除后，该副本对其所有者在邮箱和客户时间线中都不可见，但邮件行保留，移回后恢复。这是 Codex 已实施的 Gmail 行为，Zoho 会保持一致。是否接受，还是希望客户时间线保留已在邮箱中删除的往来记录。
4. 是否允许不登录、只读取 Zoho 服务器公开能力列表（一次匿名连接）。建议不做，继续视为外部联调暂缓。
