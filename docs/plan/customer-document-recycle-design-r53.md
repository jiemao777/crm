# 文档回收站第一版设计稿

日期：2026-10-20。范围：客户文档的软删除、30 天保留、恢复与到期清理。**本稿只做设计，不含实现**；实现在确认后单独一批，写入只走隔离 QA 合成数据，不提交 commit。

## 1. 已确认的第一版规则

| 决策 | 规则 |
| --- | --- |
| 保留期 | 固定 30 天，从删除时间起算；恢复后清除删除状态。不按套餐区分，不加配置入口。界面显示预计清理时间。 |
| 恢复权限 | 具备 `manage_recycle_bin`，且对所属客户有读取与文档写入（=`company:update`）权限。删除者身份本身不授予恢复权限。全部检查在服务端。 |
| 同名文件 | 恢复原文档，不复制物理文件。同目录存在同名有效文档时自动加“（恢复 1）”等后缀并记录改名。 |
| 客户已进公海 | 按当前公海权限（`customer_pool` 的 `read` + `update`，且范围 `all`）判断，通过则恢复，否则拒绝。 |
| 客户已进回收箱 | 阻止单文档恢复，提示先恢复客户。客户永久删除或不存在同样拒绝。 |
| 原文件夹不存在 | 恢复到原客户根目录并明确提示；仍存在则回原位置。 |

## 2. 现状（代码事实）

- `CustomerDocument.status`：`PENDING / READY / DELETING / DELETED`；`deletedAt` 已有字段。
- 删除是**物理删除**：`beginDeletion` 把状态置 `DELETING` 并预留 → 删文件 → `finishReservedDeletion` 置 `DELETED`。没有可恢复状态。
- `CustomerDocumentRecoveryService` 每 30 秒巡检：续做中断的 `DELETING`、检查暂存分片与遗留引用。它是崩溃自愈，不是用户回收站。
- 读取路径绝大多数已过滤 `status: "READY"`（20 处），因此新增“可回收删除”状态天然被排除；但仍有若干查询未过滤状态（上传去重、合并迁移、巡检、引用清理），需要逐点确认。
- 客户级回收站已存在（`CustomerRecycleEntry/Receipt/State`、`/settings/recycle`、`manage_recycle_bin`），文档没有对应物。
- 操作历史（客户详情“操作历史”页签）来自 `CustomerHistoryEvent`（`COMPANY_EDIT / CONTACT_CREATE / CONTACT_EDIT`）与 `CustomerPoolEvent`，文档操作目前不进入任何历史。

## 3. 数据模型变更

### 3.1 状态机

```
PENDING ──(上传完成)──▶ READY
READY ──(删除)──▶ TRASHED ──(恢复)──▶ READY
TRASHED ──(到期/claim)──▶ PURGING ──(文件删除成功)──▶ PURGED
PURGING ──(文件删除失败/超时回滚)──▶ TRASHED（记录失败原因，等下次重试）
```

- 新增 `TRASHED`、`PURGING`、`PURGED`；保留 `DELETING`、`DELETED` 以兼容存量与自愈逻辑。
- 迁移映射：存量 `DELETED` → `PURGED`（文件已删，作为墓碑保留）；`DELETING` 保持，由自愈服务收尾；`READY/PENDING` 不变。
- 不可恢复的状态只有 `PURGING/PURGED`；`TRASHED` 一律可尝试恢复。

### 3.2 `CustomerDocument` 新增字段

| 字段 | 类型 | 用途 |
| --- | --- | --- |
| `deletedAt` | `DateTime?` | 已有，删除时间（软删除时写入） |
| `purgeAfter` | `DateTime?` | 固定 `deletedAt + 30 天`；写入时计算并持久化，界面直接显示 |
| `restoredAt` | `DateTime?` | 最近一次恢复时间 |
| `restoreCount` | `Int @default(0)` | 恢复次数，用于同名后缀与审计 |
| `purgeFailedReason` | `String?` | 最近一次清理失败原因 |
| `purgeAttemptCount` | `Int @default(0)` | 清理尝试次数 |
| `originalFolderId` | `String?` | 删除时的文件夹，供“原位置/根目录”判断 |

新增索引：`@@index([status, purgeAfter])`（清理扫描）、`@@index([companyId, status, deletedAt])`（回收站列表）。

### 3.3 新增操作历史表

```prisma
model CustomerDocumentEvent {
  id         String   @id @default(cuid())
  documentId String
  companyId  String?
  kind       CustomerDocumentEventKind
  actorId    String
  actorName  String?
  detail     Json
  createdAt  DateTime @default(now())

  @@index([documentId, createdAt])
  @@index([companyId, createdAt])
  @@map("customerDocumentEvent")
}
```

`CustomerDocumentEventKind`：`TRASH`、`RESTORE`、`RESTORE_RENAMED`、`RESTORE_TO_ROOT`、`PURGE`、`PURGE_FAILED`。

- 不建外键到 `CustomerDocument`，保证清理后历史仍在；`companyId` 同样只是值，不级联删除。
- `detail` 记录：原文件 ID、原名、新名、原文件夹、实际落点、失败原因、请求 ID。
- 保留策略：与文档记录同寿（清理后仍保留）；后续如需裁剪，单独定义保留期。

## 4. 权限模型

| 动作 | 服务端检查（顺序） |
| --- | --- |
| 删除（移入回收站） | 沿用现状：`company`（或公海 `customer_pool`）的 `delete_document` + 记录范围 + 客户在私海/公海有效 |
| 回收站列表 | `manage_recycle_bin`；只返回当前用户**可读**客户的文档（私海按 `company:read` 范围，公海按 `customer_pool:read` 且 `all`） |
| 恢复 | `manage_recycle_bin` → 文档存在 → 客户状态（私海/公海/回收箱）→ 客户读取权限 → 文档写入（`company:update` / `customer_pool:update`） |
| 到期清理 | 系统任务，无用户身份；写操作历史时 `actorId = system`、`actorName = "系统"` |

- 删除者身份与恢复权限无关；不得用“我是删除者”绕过。
- 所有判定在 API 内执行，UI 只做可见性提示；UI 隐藏不视为授权。
- 公海客户的恢复必须同时满足 `customer_pool` 的 `read` 与 `update`，且范围是 `all`（现有 `requireCustomerDocumentAccess` 对公海就是这个要求）。

## 5. 软删除立即生效

新增 `isolated` 帮助函数（建议 `apps/api/src/companies/customer-document-visibility.ts`）：

```ts
export const ACTIVE_DOCUMENT_STATUS = ["PENDING", "READY"] as const;
export const trashedDocumentWhere = { status: { in: ["TRASHED", "PURGING", "PURGED"] } };
```

所有面向用户的查询必须显式使用 `status: { in: ACTIVE_DOCUMENT_STATUS }`（或现有 `"READY"`）。已核对 21 处查询点，需处理如下：

| 位置 | 现状 | 第一版要求 |
| --- | --- | --- |
| `customer-documents.service.ts` 列表/文件夹树/ZIP/下载（49/96/144/164/219/247/349/395/500/529/546） | 已过滤 `READY` | 保持不变，回归覆盖 |
| `customer-document-upload.service.ts:304` 上传回执 | 按 id 查 | 只认 `PENDING/READY`；被回收的同名文件不阻挡上传 |
| `customer-document-request-receipt.ts:142` 重复检测 | 未过滤状态 | 排除 `TRASHED/PURGING/PURGED` |
| `customer-document-persistence.ts:84/97` | `READY` | 保持 |
| `customer-merge-documents.ts:27` 合并迁移 | 未过滤状态 | **迁移所有未清理文档（含 TRASHED）**，保留 `purgeAfter`；`PURGED` 不迁移 |
| `customer-documents.service.ts:210/218/242` 巡检与引用 | 部分未过滤 | 巡检只处理 `PENDING/READY/DELETING`；`TRASHED` 文件属于“应当存在”，不得判为遗留 |
| `customer-schedule-attachments.ts:10` | `READY` | 保持 |
| `activities.service.ts:272`、`customer-bulk-follow-up.service.ts:241` 附件引用 | `READY` | 保持 |

验收要求：列表、搜索（文件名）、单个下载、ZIP、文件夹内计数、商机/日程附件引用在删除后**立即**看不到该文档；回收站内可见。

## 6. 恢复流程

输入：`documentId` + 客户端 `requestId`（幂等）。

1. `manage_recycle_bin` 校验；`requestId` 幂等表命中则直接返回上次结果。
2. 读取文档：不存在 → 404；`PURGED` → 409“文档已到期清理，无法恢复”；`PURGING` → 409“文档正在清理，请稍后重试”；`READY/PENDING` → 409“文档不在回收站”。
3. 客户判定：
   - `companyId` 为空或客户不存在 → 409“原客户已不存在，无法恢复”。
   - 客户在回收箱（存在 `CustomerRecycleEntry`）→ 409“客户在回收箱中，请先恢复客户”。
   - 客户在公海 → 校验 `customer_pool` 读取与写入（`all`），不通过 → 403。
   - 客户在私海 → 校验 `company:read` 与 `company:update`，不通过 → 403。
4. 物理文件校验：按 `storageKey` 读取并核对 `byteSize` 与 `sha256`；缺失 → 409“文档文件已不可用，无法恢复”，**文档保持 TRASHED**，写 `PURGE_FAILED`? 否——写 `RESTORE_FAILED` 事件（新增 kind），不改变状态。
5. 落点：`originalFolderId` 指向的文件夹仍存在 → 回到该文件夹；不存在 → 根目录，并在结果里返回 `folderFallback: true`。
6. 同名处理：同客户同文件夹内存在同名 `PENDING/READY` 文档 → 生成 `名称（恢复 N）`，N 从 1 递增直到不冲突；后续按扩展名插入（`合同（恢复 1）.pdf`）。
7. 原子写回：`updateMany({ where: { id, status: "TRASHED", version }, data: { status: "READY", deletedAt: null, purgeAfter: null, restoredAt: now, restoreCount: +1, folderId, name, version: +1 } })`；`count !== 1` → 409“文档状态已变化，请刷新后重试”。
8. 事件：`RESTORE`；若改名追加 `RESTORE_RENAMED`（detail 记原名/新名）；若回根目录追加 `RESTORE_TO_ROOT`。
9. 返回：`{ id, name, folderId, renamed, folderFallback, restoredAt }`。

## 7. 到期清理

- 扫描：`status = TRASHED AND purgeAfter <= now()`，按 `purgeAfter, id` 升序分页（每批 100，游标持续推进）。
- 抢占：`updateMany({ where: { id, status: "TRASHED", version }, data: { status: "PURGING", version: +1, purgeAttemptCount: +1 } })`；`count === 0` 跳过（已被恢复或已被其他执行者抢占）。
- 删除文件：复用 `deleteCustomerDocumentStorage`；成功 → `PURGING → PURGED`，写 `purgedAt`，`storageKey` 保留（墓碑），写 `PURGE` 事件。
- 失败：`PURGING → TRASHED` 回滚，写 `purgeFailedReason` 与 `PURGE_FAILED` 事件；下次扫描再试。**不允许**先删记录后删文件。
- 超时自愈：`PURGING` 超过 10 分钟未结束的，由巡检回滚到 `TRASHED` 并记失败原因（防止进程崩溃留下永久 `PURGING`）。
- 与恢复互斥：恢复只接受 `TRASHED`，清理先把 `TRASHED` 抢占为 `PURGING`；两者都是带版本的条件更新，**不可能同时成功**。
- 到期判定使用服务端时钟；`purgeAfter` 在删除时一次性计算，不受时区影响（UTC 存储，界面按用户时区展示）。

## 8. 操作历史

- 写入 `CustomerDocumentEvent`：删除、恢复、恢复改名、恢复到根目录、到期清理、清理失败、（新增）恢复失败。
- 每条含 `actorId/actorName`（系统任务为 `system/系统`）、`createdAt`、`detail`（原名/新名、文件夹、原因、请求 ID）。
- 展示：
  - 回收站列表每行提供“历史”入口，按时间倒序显示该文档事件；
  - 客户详情“操作历史”页签在**后续批次**接入文档事件（第一版不改该页签的数据源，避免与 `CustomerHistoryEvent` 双写）。
- 结果字段：成功/失败、失败原因、是否改名、是否回根目录。

## 9. 界面

- 文档页签删除确认文案：`移入回收站，30 天后自动清理（预计 {日期}）`；删除成功后列表立即移除该行。
- 回收站入口：`/settings/recycle` 增加“文档”页签（与客户回收站并列）。列：客户、文件名、大小、删除人、删除时间、预计清理时间、操作（恢复/历史）。
- 恢复结果提示：
  - 普通恢复：`已恢复“{name}”`；
  - 改名：`已恢复为“{name}（恢复 1）”，原名称已被占用`；
  - 回根目录：`原文件夹已不存在，已恢复到根目录`；
  - 失败：按服务端错误码显示，不显示成功。
- 空态：`回收站为空`；无权限：`当前角色没有文档回收站权限`；客户在回收箱：`客户在回收箱中，请先恢复客户`。
- 文案需补繁体映射（`traditional-ui-text.ts`），并覆盖 `zh / zh-Hant / en` 三语。

## 10. API 契约（草案）

| 类型 | 名称 | 输入 | 输出 |
| --- | --- | --- | --- |
| mutation | `companies.documentTrash` | `{ companyId, documentId, version }` | `{ id, purgeAfter }` |
| query | `companies.documentRecycleList` | `{ companyId?, page, pageSize, q? }` | 行：`{ id, name, companyId, companyName, byteSize, deletedAt, purgeAfter, deletedBy, folderPath }` + `total` |
| mutation | `companies.documentRestore` | `{ documentId, requestId }` | 见 §6.9 |
| query | `companies.documentRecycleHistory` | `{ documentId }` | `CustomerDocumentEvent[]`（分页） |

- 删除沿用现有 HTTP `DELETE /api/customer-documents/private|public/:companyId/:documentId`，语义从“物理删除”改为“移入回收站”；物理删除只保留给清理任务内部。
- 错误码：403 无权限；404 文档/客户不存在；409 状态冲突（已清理、清理中、不在回收站、客户在回收箱、文件缺失）。

## 11. 迁移与回滚

1. 迁移：新增枚举值与字段 → 回填 `DELETED → PURGED`（`purgedAt = deletedAt`）→ 为 `TRASHED` 建索引。
2. 上线顺序：先迁移与写入路径（删除改为软删除），再开清理任务，最后开放回收站入口。
3. 回滚：关闭清理任务 → 回收站入口隐藏 → 软删除文档可一次性物理清理（脚本按 `status = TRASHED` 批量走既有物理删除流程）。回滚脚本必须先跑空跑模式核对数量。

## 12. QA 验收矩阵

| 编号 | 场景 | 步骤 | 期望 |
| --- | --- | --- | --- |
| D1 | 正常删除恢复 | 删除 → 列表/搜索/下载/ZIP/附件引用 → 回收站 → 恢复 | 删除后五处立即不可见；回收站可见并显示预计清理时间；恢复后原 ID、上传者、来源、文件夹不变 |
| D2 | 跨用户权限 | 用无 `manage_recycle_bin` 的成员访问回收站/恢复；用有权限但无客户读取的成员访问 | 分别 403；列表不返回无权客户；恢复被拒且文档仍 TRASHED |
| D3 | 同名冲突 | 删除 A.txt → 新建同名 A.txt → 恢复 | 恢复为 `A（恢复 1）.txt`，事件记录原名/新名，两条并存 |
| D4 | 目录缺失 | 删除文档 → 删除其文件夹 → 恢复 | 恢复到根目录，返回 `folderFallback`，提示文案正确，事件 `RESTORE_TO_ROOT` |
| D5 | 客户状态变化 | 删除后把客户移入公海/回收箱/永久删除，分别恢复 | 公海：有池权限可恢复，无则 403；回收箱：409 提示先恢复客户；永久删除：409 |
| D6 | 文件缺失 | 删除后移除磁盘文件 → 恢复 | 409“文件已不可用”，文档仍 TRASHED，事件 `RESTORE_FAILED`，界面不显示成功 |
| D7 | 恢复与清理并发 | 同一文档同时触发恢复与到期清理 | 只有一方成功：清理抢占成功则恢复 409；恢复成功则清理跳过；记录与文件状态一致 |
| D8 | 到期边界 | `purgeAfter` 到点前/后各触发一次清理 | 未到点不清理；到点后清理成功并写 `PURGE`；`PURGED` 不可恢复 |
| D9 | 清理失败重试 | 清理时让文件删除失败 | 状态回 `TRASHED`、`purgeFailedReason` 记录、`PURGE_FAILED` 事件；下次重试成功；无“记录已删文件仍在” |
| D10 | 清理超时自愈 | 手工把状态置 `PURGING` 超 10 分钟 | 巡检回滚 `TRASHED` 并记录原因 |
| D11 | 历史完整性 | 完成 D1/D3/D4/D8/D9 | 事件含操作者、时间、结果、改名/根目录标记 |
| D12 | 三语与空态 | 回收站在 zh/zh-Hant/en 下列表、空态、无权限、错误提示 | 无未翻译文案、无钥匙泄漏、无横向溢出 |

## 13. 原站差异

- **未核实**：本次只读探测进入原站客户列表（`/crm/customer/public`）后未继续，未能确认原站是否存在文档回收站、保留期与恢复权限规则。因此本稿规则按用户给定作为**本地第一版约定**，不声称与原站一致。
- 若要核实，需要的路径：原站客户详情 → 文档 → 删除一个合成文件 → 检查是否出现回收站入口与保留期文案；或查看原站“企业管理/回收站”是否有文档页签。原站为只读使用，不在其中做删除操作。

## 14. 实现决定与风险

以下第 2–5 项在第一版按“实现决定”执行，若与预期不符请在实现前指出；第 1 项是主要风险。

1. **查询点遗漏（风险）**：21 处查询中 6 处未按状态过滤，若遗漏会导致已删除文档仍出现在合并、去重或附件引用里。实现时逐点改并加集成测试。
2. **合并时迁移 TRASHED 文档**（保留 `deletedAt/purgeAfter/originalFolderId`），`PURGED` 不迁移。理由：合并后客户仍是同一实体，恢复必须可用；若合并后客户被永久删除，恢复按“客户不存在”拒绝。
3. **墓碑保留**：`PURGED` 行保留文件名、大小、上传者、删除/清理时间与历史，不保留物理文件；第一版不提供“彻底抹除记录”入口。
4. **回收站可见范围**：按“当前用户可读客户”过滤；仅持 `manage_recycle_bin` 但读不到该客户的用户看不到其文档。如需要“回收站管理员看全部”，需单列规则。
5. **邮件归档文档**（`source: MAIL`）与手工上传文档统一处理，同样进入回收站，不按来源区别对待。
