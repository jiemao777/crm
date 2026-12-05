# r53 跨模块回归最终交接

日期：2026-10-21。工作区：`F:\AIcrm`。主预览与独立 QA 均在最终构建上打开。写入只发生在 QA 合成数据；原站保持只读；未提交 commit；P3 未开工。

## 结论

- 客户筛选 → 详情跟进 → 邮件关联 → 日程 → 文档 → 草稿 → 合并 → 动态统计的主链路已跑通。
- 发现并修复 1 个已证实缺陷：提交“下次跟进日程”后，动态已更新，但客户详情的“计划日程”卡片不刷新；修复后同日程卡片在 187ms 内从 3 更新到 4，刷新后也保持。
- 单发、群发、定时发送只做了隔离校验、权限和状态检查；发送入口不可用，`emailSendAttempt=0`、`mailSendJob=0`、`mailBulkJob=0`，没有真实发信。
- 真实投递结果、真实退信、跨用户邮箱授权仍为未验，分别受发送开关关闭、无真实退信样本和 QA 只有单一可发邮箱限制。
- P3 收件人禁用/疑似无效仍是独立方案，本轮未改 schema、API、UI 或发送路径。

## 运行版本

| 环境 | 地址 | 构建目录 | BUILD_ID |
| --- | --- | --- | --- |
| 主预览 / API | `http://127.0.0.1:3200/ingcho` / `3001` | `.next-customer-columns-r53-batch15-r2` | `nlzAx_ytBObUwfJb6zxno` |
| 独立 QA / API | `http://127.0.0.1:3320/quality-test` / `3012` | `.next-customer-columns-r53-batch15-qa-r2` | `e5k4CRJr-LATSvpAh2Aoh` |

- 两边生产构建 TypeScript 通过；`next-env.d.ts` 已恢复；`.env` 哈希仍为 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`。
- `MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED` 保持 false。
- Git HEAD `502d5c9`，工作区未提交。主预览 27 客户；QA 回归后 12 客户（含本轮合成合并数据），10 个草稿。

## 本轮修复

| 项目 | 内容 |
| --- | --- |
| 现象 | `r53-b5-timeline` 提交带下次日程的跟进后，时间轴正文可见，但“计划日程”仍显示旧数量，等待 20 秒仍未刷新；重新加载后才正确 |
| 根因 | `cache.activity()` 只失效动态、列表和 `companies.byId`，没有失效 `companies.schedules`；跟进活动创建日程时日程查询保持旧缓存 |
| 修改 | `apps/app/lib/trpc/cache.ts`：`cache.activity()` 的等待失效集加入 `trpc.companies.schedules.pathKey()` |
| 修复前证据 | `.scratch/r53-final-regression/next-followup-timing.json`：`before=2`、20,053ms 后仍为 `计划日程 (2)`、`noteInHistory=true` |
| 修复后证据 | `.scratch/r53-final-regression/next-followup-after-fix.json`：`before=3`、187ms 后 `计划日程 (4)`；`next-followup-after-fix-reload.json` 显示正文和 4 条日程均保留 |
| 结论 | 已修复并在最终 QA 构建实际页面验收 |

## 回归结果

| 环节 | 操作与证据 | 结果 |
| --- | --- | --- |
| 普通筛选 | QA 基线 11；`?name=R53` → 5；清空 → 11；星级未分配 → 10；5 星 → 0；`scope=mine` → 10；`scope=followed` → 0 | 已验收 |
| 高级筛选 | `name contains R53` OR `name contains Atlas` → 6；`criteria` 保留在 URL | 已验收 |
| 详情跟进 | 写入合成正文；提交后时间轴出现；刷新后保留 | 已验收 |
| 下次跟进日程 | 全天日程 `2026-10-28` 创建；详情读回 `计划日程`；DB 行 `cmvhh9vt7002dp8u8okp9ir1q` | 已验收；本轮修复了卡片刷新 |
| 邮件关联 | 往来邮件选择器列出 15 封；选第 1 封后 chip 为 `往来邮件 · 2026 QA 邮件 two-4`；活动 `cmvhhbcqh002gp8u83xseko6q` 的 `meta.relatedEmails` 含 `r53-b5-mail-two-4`；刷新后仍显示 | 已验收；单封邮件快照为本地适配 |
| 文档 | `r53-b6-docs` 共 24 条、分页 `第 2 / 2 页`；上传 37B 文件为 `READY`；下载内容一致；`确认删除` 后 UI 消失、DB `status=DELETED` 且有 `deletedAt` | 已验收 |
| 合并 | A/B：B 删除，两个联系人转到 A；另建 D/E，D 的联系人、活动、文档全部转到 E，D 删除 | 已验收 |
| 动态统计 | `r53-b5-timeline`：全部 92、跟进 75、邮件 15、会议 0、待办 1、已完成 1；筛选和搜索收窄正确 | 已验收 |
| 文档/草稿设置 | `/settings/mail`、`/settings/mail-accounts`、`/settings/mail-organization`、`/settings/connections`、`/settings/access`、`/settings/members` 均可打开，无阻塞错误 | 已验收 |
| 合并后页面 | 合并完成时有 1 次删除源记录后的 404 资源请求，页面回到可用状态；无 pageerror | 本地适配风险 |

## 邮件专项

| 项目 | 结果 |
| --- | --- |
| 收件人建议 | To 输入 `r53` 出现 7 条联系人建议；选择后生成收件人 chip |
| To/Cc/Bcc | To 1 个；Cc 分号+空格输入拆成 2 个 chip；Bcc 1 个 chip |
| 非法地址 | Bcc 输入 `not-an-email` 出现 toast/行内 `请输入有效的邮箱地址。`，不生成 chip，输入保留供修正 |
| 附件 | 第二个文件输入为附件入口；上传后出现附件 chip，草稿恢复后仍存在 |
| 草稿刷新恢复 | 收件人、主题、正文、附件全部恢复；关闭后草稿在列表；丢弃后列表消失 |
| 发信状态 | 发件邮箱显示“当前邮箱或运行环境无法发信”；`发送` 按钮 disabled；`群发` disabled；未调用发送 mutation |
| 发送队列/历史 | 队列“暂无发送任务”；“我的发送核对 → 发送记录”为“没有发送记录” |
| 邮箱权限 | 设置页显示唯一邮箱 `r53-b6-sender@example.invalid`，`查看: ✓ · 代发/发件: — · 下载附件: ✓`；授权弹窗可打开，当前无授权成员 |

## 发送边界

- 单发：保留草稿、校验收件人和附件，发送按钮禁用，未产生发送记录。
- 群发：选择 2 个收件人后 `群发` 仍禁用；未进入群发提交，未产生 `mailBulkJob`。
- 定时：发送复核弹窗只在可发送状态出现；本轮不触发；`mailSendJob=0`。
- 测试后 DB：`emailSendAttempt=0`、`mailSendJob=0`、`mailBulkJob=0`；没有 SMTP 投递，也没有真实邮件。
- 真实投递、SMTP 接受/退信、打开追踪均未验证；`未验`，不是“通过”。

## 结果分类

| 分类 | 项目 |
| --- | --- |
| 已验收 | 普通/高级筛选；详情跟进；下次跟进日程；邮件关联；文档上传下载删除；合并（联系人/活动/文档）；动态统计；To/Cc/Bcc；非法地址；收件人建议；附件；草稿恢复；设置页；发送队列空态 |
| 本地适配 | 邮件关联使用 `activity.meta.relatedEmails` 快照，提交后不能解除；原站为“商机/往来邮件”双页签，本地商机仍为独立选择器；列设置“应用到其它客群”的目标范围是本地约定；下次日程固定标题/无多人参与和备注；合并确认后源页面可能出现一次 404 资源请求 |
| 未验 | 真实单发/群发/定时投递及 SMTP 结果；真实退信/打开/回复数据；跨用户邮箱授权（QA 只有单一可发邮箱，未完成第二账号全链路）；发送历史的实际成功/失败结果 |
| 数据依赖 | 退信样本、provider bounce 字段、幂等与隐私/保留规则（P3.3/P3.4 前置）；真实投递回执 |

## 差异表

本表只列 r53 批次 13–15 与本轮回归修复；工作区仍有大量更早的未提交改动，未混入本表。

| 范围 | 文件 | 变化 | 状态 |
| --- | --- | --- | --- |
| 下次跟进日程/契约 | `apps/api/src/activities/activities.contracts.ts`、`activities.service.ts`、`apps/api/src/companies/customer-bulk-follow-up.contracts.ts`、`customer-bulk-follow-up.service.ts` | 活动创建可携带 `nextFollowUp`；确定性 `requestId` 幂等创建日程；批量复用 | 已验收 |
| 下次跟进日程/UI | `apps/app/components/crm/timeline/activity-composer.tsx`、`apps/app/components/crm/customer-bulk-follow-up.tsx` | 详情编辑器日程入口、全天/定时、失败重试提示 | 已验收 |
| 邮件关联 | `apps/api/src/activities/activities.contracts.ts`、`activities.service.ts`、`apps/app/components/crm/timeline/activity-composer.tsx`、`timeline-entry.tsx` | `emailMessageIds` 校验、活动 `meta.relatedEmails` 快照、chip 展示/解除 | 已验收（本地适配） |
| 列设置应用 | `apps/api/src/companies/customer-list-preferences.contracts.ts`、`customer-list-preferences.service.ts`、`apps/app/app/(app)/[slug]/companies/companies-table.tsx` | “确定并应用到其它客群”：hiddenColumns + columnOrder，多视图 upsert | 已验收 |
| 回归修复 | `apps/app/lib/trpc/cache.ts` | `cache.activity()` 失效 `companies.schedules`，修复日程卡片不刷新 | 已修复并验收 |
| 文档 | `docs/plan/customer-schedule-composer-handoff-r53-batch13.md`、`customer-mail-link-handoff-r53-batch14.md`、`customer-columns-apply-handoff-r53-batch15.md`、`mail-recipient-suppression-p3.md`、本文件 | 批次交接、P3 方案、最终回归记录 | 未提交 |

## 交接与下一步

1. 代码和构建均未提交；不要执行 `git add -A`，工作区包含大量更早改动。
2. 若继续发送能力，先配置可用的独立发件邮箱和第二个测试账号，再验证单发、群发、定时、邮箱授权与发送历史；不要打开四个开关做真实发送，除非用户明确授权。
3. P3 仍是独立提案，不能把本轮回归通过当作 P3.1/P3.2 的开工授权；P3.3/P3.4 需要 provider、退信字段、幂等、隐私/保留规则和真实样本。
4. QA 中保留了本轮合成记录：合并后的客户、跟进正文、日程、测试文档软删除记录；主预览未写入。
5. 回归证据集中在 `.scratch/r53-final-regression/`；构建回执在 `C:/Users/Chen/AppData/Local/Temp/aicrm-r53-final-r2/`。
