# r53 批次 1 遗留：跟进与关联业务补齐

日期：2026-10-20。本批把批次 1 的“详情快捷文本、商机关联、批量按客户选联系人”补齐到本地可支持范围，并把批量失败/重复提交规则实测清楚；未提交 commit。下一批：**文档与邮件剩余差异（批次 6 遗留）**。

## 当前运行

| 环境 | 构建目录 | BUILD_ID | 进程 |
| --- | --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-followup-r53-batch9-r1` | `1_Vm2N1rCFXrQKHq8a0jY` | supervisor 66064 / API 66108 / App 63320 |
| QA 3320 / API 3012 | `.next-customer-followup-r53-batch9-qa-r1` | `YDVpb2xOuVEzEv7lznJfP` | API 18096 / App 13256 |

主预览库 `crm_ingcho_preview_view_86b1264bc6b281e0`（55440，27 客户）；QA 库 `crm_nonempty_20261019_b7a50190b4c64a2ba02fac189b510036`（55441）。Agent 离线，四个开关 false。

## 新增能力

1. **详情快捷文本**：详情写跟进头部新增“快捷文本”弹层，复用批量侧同一数据源（`companies.followUpSnippets` / `saveFollowUpSnippets`）；可选择已保存文本插入正文，也可新建并保存。
2. **详情关联商机**：详情写跟进工具栏新增“关联商机”，列出当前客户的商机（新增 `deals.list.companyId` 过滤），选择后随活动写入 `dealId`。服务端原有 `assertDealAccess` 与“商机必须属于同一客户”校验继续生效。
3. **批量按客户选联系人**：批量写跟进的联系人入口改为按客户选择。新增 `companies.lookup`（按 id 批量取客户名与主联系人，带读取范围），批量契约新增 `contacts: [{companyId, contactId}]`；服务端校验联系人属于该客户、可按联系人权限读取，未指定时仍用主联系人。
4. **批量失败与重复提交规则**（实测，不改代码）：
   - 活动写入在单个事务内完成，**整批原子**；任一客户无权限即整批失败，不产生部分客户记录。
   - 同一 `requestId` + 相同内容重复提交：不新增活动，返回原计数。
   - 日程按 `sha256(requestId:companyId)` 派生 requestId 幂等创建；活动事务成功但日程创建失败时，重试同一 `requestId` 不会重复写活动，只会补齐日程。

## 本批增量文件

- `apps/api/src/companies/companies.contracts.ts`（`companyLookupInput`）
- `apps/api/src/companies/companies.router.ts`、`companies.service.ts`（`lookup`）
- `apps/api/src/companies/customer-bulk-follow-up.contracts.ts`（`contacts`）
- `apps/api/src/companies/customer-bulk-follow-up.service.ts`（按客户联系人校验与写入）
- `apps/api/src/deals/deals.contracts.ts`、`deals.service.ts`（`companyId` 过滤）
- `apps/api/src/generated/server.ts`（`bun run trpc:generate` 重新生成，37 routers / 472 procedures）
- `apps/app/components/crm/timeline/activity-composer.tsx`（快捷文本、商机关联）
- `apps/app/components/crm/customer-bulk-follow-up.tsx`（按客户联系人选择器）
- `apps/api/test/customer-bulk-follow-up-contacts.spec.ts`（新增 3 项）

## 验收证据

| 项目 | 结果 |
| --- | --- |
| 详情快捷文本 | 头部出现“快捷文本”，弹层列出已存文本“r53-b1 快捷文本已验收”、有新建输入与“保存快捷文本” |
| 详情商机关联 | 客户 `nonempty-customer` 的弹层列出“不关联商机 / 2026 年秋季厨房用品采购…”，选择后提交成功 |
| 详情写入读回 | 活动 `cmvgw2t8e0000you8u03fy1bu`，`dealId = nonempty-deal`，正文为本次输入 |
| 批量联系人入口 | 默认显示“跟进联系人: 主联系人”；打开后按客户列出两行，可分别为每个客户选择联系人 |
| 批量按客户写入 | 选“QA C”后提交：`r53-b6-merge-b → r53-b6-merge-c-contact`，`nonempty-customer → r53-b1-contact`（默认主联系人），两客户各 1 条 |
| 重复提交 | 同一 requestId 连续两次 → 活动 `R53-B9 幂等重复提交` 仍为 1 条；不同内容的第二次请求单独 1 条 |
| 日程幂等 | 同一 requestId 两次调用均返回 `scheduleCount:1`，该客户“下次跟进”日程只新增 1 条（按 `requestId` 去重，库中共 3 条分别对应 3 个不同 requestId） |
| 自动验证 | 新增 3 项契约测试通过；app 452 项通过、0 失败（10981 断言/91 文件）；app、api、ui 类型检查通过；主预览与 QA 生产构建通过（含 Next 类型检查） |
| 主库不变 | 27 客户 / 25 联系人 / 1063 邮件 / 1 邮箱摘要与切换前一致；174 迁移 |

回执与截图：`.scratch/r53-batch9/local/`（`detail.json`、`bulk.json`、`idempotency.json`、`idempotency-db.json`、`b9-*.png`）。构建/切换：`C:/Users/Chen/AppData/Local/Temp/aicrm-r53-batch9/`。

## 未完成

1. **详情撰写内“下次跟进日程”未实现**：需要与跟进写入同一事务或可重试的创建合同，避免“跟进已保存而日程失败”。本批未用两次客户端调用的方式伪造原子性。
2. **邮件关联（往来邮件选择器）未实现**：`Activity.emailThreadId` 唯一，把已有会话挂到活动需要新的线程—活动合同与去重规则，现有实现不支持“手动选择已有邮件线程”。
3. 批量弹窗的失败提示仍按整批原子呈现；若将来支持部分成功，需要单独的逐客户状态与审计。

## 接手提示

- 新增客户级查询走 `companies.lookup`（带读取范围，最多 200 id），不要用列表接口反查。
- 批量联系人必须通过 `contacts` 显式传入；服务端逐项校验归属与权限，不要在前端假定主联系人。
- 幂等键是 `requestId`（活动）与 `sha256(requestId:companyId)`（日程），改动时不要换算法，否则历史重试会重复写入。
