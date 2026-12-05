# 客户详情交接：r29

## 这一版做了什么

把日程卡片的「紧凑概览 + 展开」抽成可测试的展示组件，并补上**渲染证据**：

- 新增 `apps/app/components/crm/customer-schedule-summary.tsx`：接收 rows、语言、locale、now，负责前 3 条折叠、`展开全部 N 条 / 收起`、原生日程点击打开详情；`customer-schedules.tsx` 只保留查询、历史、创建与详情对话框。
- 新增 `apps/app/test/customer-schedule-summary.spec.tsx`（`renderToStaticMarkup`）：5 测试 17 断言——折叠只出现 3 条、第 4 条不渲染、`aria-expanded="false"`、`展开全部 4 条`、同日/全天格式、≤3 条无展开按钮、英文标签、只有原生日程可点。

## 当前运行状态

| 项目 | 值 |
| --- | --- |
| 构建目录 | `apps/app/.next-customer-tabs-r29` |
| BUILD_ID | `LiUjcu53PIHS4J_-VIWK7` |
| API / App | 经 `start-ingcho-local.mjs --api-app-only` 重启，健康 `database: up` |
| 页面 | `http://127.0.0.1:3200/ingcho/companies` 200，服务的是 r29 |
| 四旗 | 全 `false`；Agent 未启动 |
| 业务摘要 | 切换回执一致：27 / 25 / 1063 / 1、迁移 171 |

## 阻塞：浏览器验收工具不可用

本轮尝试用 bsk 复核 r29 的抽屉与日程卡片时，Agent Window 出现异常并且无法恢复：

- 页面已 hydrate（DOM 上有 React fiber，静态 chunk 45/45 返回 200），但**页面自身不再发起任何 `/api/trpc` 请求**（resource 条目为 0）。
- 同一窗口里手动 `fetch('/api/trpc/access.me…')` 返回 200，说明网络与 API 正常；因此问题在 Agent Window/daemon 侧，不是应用代码。
- 尝试 `bsk daemon restart` 失败：`cannot start an independent Windows daemon; job object breakaway denied (os error 5)`，daemon 已停止，本会话无法再启动。

因此：**日程卡片的真实数据浏览器验收、联系人排序取证、历史分类行截图**都无法在本轮完成，需要用户在独立终端执行 `bsk daemon start --foreground`（或重启 bsk 宿主）后再继续。

应用本身已通过：app 444 测试、三端类型检查、独立构建、r29 安全切换（业务摘要与迁移数量前后一致）。

## 仍未完成

1. 浏览器验收（被 bsk 阻塞）：日程紧凑行真实数据、联系人排序、历史分类行。
2. 局部 fixture 撤权测试 ≠ 完整权限矩阵验收。

整体任务 #11 保持进行中；Agent、AI 背调、外部匹配继续暂停。

## 补充（同轮稍后）

bsk daemon 已用 `bsk daemon start --foreground`（作为本会话后台任务）重新拉起，浏览器验收恢复：

- 抽屉内容正常（innerText 1977 字符），包含「模板」「计划日程 (0)」「写跟进」「操作历史」等；network capture 显示抽屉的 `access.me,access.recordPermissions,companies.byId` 合批请求 200/234ms。
- 之前几次读到空抽屉，是冷启动首次合批尚未完成时读取的假阴性，不是应用缺陷。
- 联系人页签核实：有「添加联系人」「主要联系人」与行点击；**没有观察到的排序控件**，因此不新增排序交互（不凭感觉补）。
- 截图：`.scratch/customer-profile-r21/r29-activity-final.png`（本模型无法读图，几何与文本以 DOM/网络捕获为准）。

## 补充二：隔离 fixture 截图与全绿复跑

**重跑基线**：app 444 测试通过；app / api / ui 三端 `check-types` 通过。

**日程紧凑行（真实渲染截图）**：运行现成的隔离 harness `bun run test/customer-schedules.browser-server.ts`（127.0.0.1:6156），点「有日程」后：
- 折叠态：只显示 `日程 1/2/3`，按钮为「展开全部 5 条」；
- 点开后：`日程 1–5` 全部显示，按钮变「收起」。
- 截图：`fixture-schedules-compact.png`、`fixture-schedules-expanded.png`。

**历史分类行（真实渲染截图）**：`customer-groups.browser-server.ts` 增加 `--classification` 开关（仅测试 fixture：首条历史带 `customerType` 变更），打开 `/private-history` 并展开首条：
- 表格行渲染为 `客户分类 | 潜在客户 | 买家`（字段标签 + 前后枚举值都正确）。
- 截图：`fixture-history-classification.png`。
- 该开关只影响隔离 harness 的 mock 数据，不涉及业务库。

本模型无法读图，以上验收以 DOM 文本为准，截图作留档。回执：`.scratch/customer-profile-r21/fixture-evidence.json`。
