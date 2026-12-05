# r53 权限运行时验收

日期：2026-10-20。在隔离 QA 上临时启用权限策略、创建受限角色并切换当前用户角色，验证读取范围、写操作拒绝、导出拒绝与权限撤销后的界面状态，最后完整恢复原配置。未写主预览库，未提交 commit。

## 环境

| 环境 | 构建目录 | BUILD_ID |
| --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-access-r53-batch11-r1` | `ksndGYCVOBqMrdZymLG5s` |
| QA 3320 / API 3012 | `.next-customer-access-r53-batch11-qa-r1` | `SHQU_7pYI3T26xczBjDTt` |

QA 库 `crm_nonempty_20261019_b7a50190b4c64a2ba02fac189b510036`（55441）；四个开关 false；主预览 27 客户摘要与切换前后一致。

## 方法

复用批次 6 的临时角色做法，不新增产品或接口：

1. `access-control.mjs restrict`：备份 `accessPolicy` / `member` / `accessMember` 到 `.scratch/r53-batch11/local/access-before.json`，创建临时角色 `r53-b11-readonly`（`company/contact/followup/mail` 的 `read`，范围 `own`），启用策略并把 `quality-owner` 指到该角色，成员角色降为 `member`。
2. `access-control.mjs revoke`：把当前用户切到只有 `settings read` 的 `r53-b11-none`，模拟撤销读取。
3. `access-control.mjs restore`：按备份回写策略、成员与授权，删除两个临时角色。

浏览器验证使用 QA 现有的 `quality-owner` 会话；策略在服务端每次请求重新计算，无需重启。

## 结果

### 1. 受限只读角色

| 项目 | 结果 |
| --- | --- |
| 列表范围 | 11 个客户中只显示 **10** 个：`own` 范围排除了归 `r53-b4-target` 的 1 个 |
| 编辑入口 | 详情页无“编辑”按钮 |
| 导出入口 | 列表无导出入口；`/companies/export` 显示“需要客户读取和导出权限。” |
| 文档上传 | 详情文档区无“上传”按钮 |
| 写跟进 | 折叠输入仍显示但为 **disabled**；“快捷文本”为 disabled |
| `companies.update` | 403 “没有执行此操作的权限” |
| `companies.bulkFollowUp` | 403 同上 |
| `activities.create` | 403 同上 |
| 派生请求 | `users.list`、`customerFields.list`、`companies.poolForecast`、文档缩略图 403；列表与详情仍可读，未白屏 |

### 2. 撤销读取

| 项目 | 结果 |
| --- | --- |
| 列表 | 显示“当前角色没有客户读取权限”（本批新增分支，见下） |
| 详情 | “无法加载该记录 / 当前角色没有此操作权限 / 重试” |
| 导出页 | 仍显示“需要客户读取和导出权限。” |
| 越权更新 | 403 |

### 3. 恢复

`accessPolicy` 无记录、`accessRole` 0 条、`accessMember` 无记录，与验收前一致；`member.role` 回到 `owner`。列表恢复 11 个客户，详情“编辑”按钮与写跟进输入框恢复可用。

## 代码变更

- `apps/app/app/(app)/[slug]/companies/companies-table.tsx`：无 `company:read` 时渲染“当前角色没有客户读取权限”，不再显示“0 个客户”。
- `apps/app/lib/traditional-ui-text.ts`：补该文案的繁体映射。

原因：撤销读取后列表此前与“真的没有客户”无法区分；详情页已有明确拒绝态，列表没有。

## 验收

| 项目 | 结果 |
| --- | --- |
| 定向验证 | 三阶段浏览器实测，证据 `access-readonly.json`、`access-readonly-detail.json`、`access-revoked.json`、`access-denied-ui.json`、`access-restored.json` |
| 自动验证 | app 452 项通过、0 失败；app 类型检查通过；主预览与 QA 生产构建通过 |
| 环境复原 | QA 权限表恢复为空；主库未写入；四个开关与 `.env` 未变 |

## 边界

- 只验证了当前用户被整体降权的情形；**跨用户**（A 读不到 B 的客户、共享/部门范围）沿用既有单测，未在浏览器复测。
- 列表行的写操作按钮（如行内编辑）只在无权限时隐藏，未逐个点开验证二次确认拦截；写接口 403 已覆盖。
- 撤销读取后 `companies.list` 批次整体 403，页面按拒绝态渲染；未验证“部分字段不可读”的降级展示。

## 恢复说明

若验收中断，执行 `bun .scratch/r53-batch11/access-control.mjs restore` 即可回到验收前配置（依赖 `local/access-before.json`，该文件写入后不再覆盖）。
