# 工作台后续改进清单（2026-11-26）

前一轮已上线：Pangoo 3300 `.next-pangoo-workbench-fixes-20261126`，Ingcho 3201 `.next-ingcho-workbench-fixes-20261126`，记录见 [environment.md](../environment.md)。以下为该轮评审提出的建议。

## 发布与验收结果

上海时间 2026-11-27 00:48，Pangoo 3300 与 Ingcho 3201 已完成第 1 至 6 项，并完成第 8 项浏览器验收。第 7 项数据库聚合优化按要求延期。

- 以老板和 Eric 分别检查两个工作区的效率新版与经典原版。1408、1024、390 像素宽度下均无整页横向溢出。四项指标在 1408 像素排成一行，在较窄视口排成两行。「所有人」视图中团队报告在左栏首位。
- 两位账号验收时个人任务数都是 0，从指标卡可直接打开「我的任务」。自动化测试分别以 23 条同截止时间的逾期和今日任务验证分页，覆盖上一页末条已完成、不同用户隔离和末页结束。
- 前后端类型检查、工作台日期及任务测试、日程集成测试通过。两边的新构建清单、登录、会话、健康检查均返回 200，旧构建清单返回 404。发布脚本验证了迁移数和根配置。
- [Pangoo 发布回执](../../.scratch/workbench-followups-20261126/pangoo-deploy-receipt.json) · [Ingcho 发布回执](../../.scratch/workbench-followups-20261126/ingcho-deploy-receipt.json) · [浏览器截图目录](../../.scratch/workbench-followups-20261126/)

## 共同约束

- 遵守 [design.md](../design.md) 中「工作台」与「效率新版与经典原版共存」两节：只用 `dashboard.summary`、`dashboard.insights`、`mailWork.summary` 及现有提醒接口已返回的数据，不造数据、不放空壳入口。
- 两套外观都要回归：效率新版组件在 `lark-workbench.tsx`，共用卡片在 `dashboard-summary.tsx`、`workbench-priorities.tsx`、`workbench-insights.tsx`、`workbench-agenda.tsx`。
- 新文案只写简体中文；不写代码注释；共享样式变体放在 `packages/ui`。
- 商机入口已隐藏（2026-11-25），新功能不得重新链接商机。
- 发布沿用 `.scratch/workbench-fixes-20261126/` 中的 `build.mjs`、`cutover-pangoo.ps1`、`cutover-ingcho.ps1`：先构建到新目录，再 `-Step check`，最后 `-Step deploy`。Ingcho 只在本机发布。

## 1. 任务的「今日」口径（需用户先确认）

现状：`dashboard.summary` 的今日与逾期边界、问候语时间使用浏览器时区（`use-workbench-summary.ts` 传入 `Intl` 时区）。请款、订单、回款已统一为上海日期（`apps/app/lib/business-date.ts`，API 侧 `dashboard-workbench.ts` 的 `businessDay`／`businessMonth`）。在美国打开工作台时「今天」与上海相差 15～16 小时。

建议：确认后改为固定 `Asia/Shanghai`，或改为个人邮件时区偏好（`mail-preferences.ts` 的 `DEFAULT_MAIL_TIME_ZONE`）。日程卡 `workbench-agenda.tsx` 的日期分组同步检查。

## 2. 指标卡可点击

现状：`LarkKpiStrip` 四张卡只展示。

建议：按权限包成链接，无权限时保持纯展示。
- 待回款 → 应收报表（需 `finance_report/read/all`）
- 本月已回款 → 收款列表（`receipts`）
- 跟进及时率 → 任务规则页 `/settings/tasks`（沿用 `customerTaskRuleAccess`）
- 待处理任务 → 定位到页面内「跟进任务」卡的「我的任务」页签

需要可见焦点态和可访问名称，悬停态通过共享变体提供。

## 3. 逾期任务超过 10 条后无法查看

现状：`dashboard.service.ts` 的 `overdueTasks`／`todayTasks` 均 `take: 10`，卡片只提示「显示前 10 项」。系统没有任务列表页。

建议：在「我的任务」组内提供「加载更多」，新增分页只读查询（游标按 `dueAt, id`），沿用 `personalTasks` 条件与访问范围；或在 API 文档登记后新增 `dashboard.tasks` 分页接口。不新增独立页面。

## 4. 重点客户纳入回款与公海信号

现状：`priorityCustomers` 只按个人待办截止时间和进行中订单的预计交货日期排序（`comparePriorityCustomers`）。

建议：把「有已过期未收回款期次」和「7 天内将掉公海」的客户纳入候选，排序优先级建议为：逾期回款 > 待办截止 > 将掉公海 > 交货日期。数据来源已存在（`dashboard.insights` 的 `receivables.upcoming`、`poolSoon`），合并时注意两个接口的 `scope` 一致，并在 `InfoTip` 中更新排序说明。

## 5. 「全部」视图的布局

现状：切到「全部」时团队报告固定排在左栏最后（`LarkWorkbenchColumns` 强制 `team` 置底），首屏仍是个人待办。

建议：「全部」视图下把团队报告提到左栏第一位，个人待办下移；「我」视图不变。只调整顺序，不改卡片内容。

## 6. 轮询频率统一

现状：上一轮已把提醒类改为 60 秒，但日程卡 `workbench-agenda.tsx` 仍 30 秒、`workbench-schedule-reminders.tsx` 仍 15 秒。

建议：统一为 60 秒。TanStack 默认后台标签页不轮询，无需额外处理。

## 7. 经营数据查询改为数据库聚合（暂不急）

现状：`dashboard-insights.service.ts` 的 `receivables` 与 `teamReport` 每次读取全部进行中订单到内存再汇总，每位打开工作台的用户每 5 分钟执行一次。Pangoo 目前约 800 余张订单。

建议：订单量达到数千前改为 SQL 聚合，结果须与 `summarizeOrderCny`／`orderAmountCny` 口径一致，并补对比测试。

## 8. 浏览器视觉验收

上一轮只做了接口与页面可达检查。按 design.md 第 12 节在 1408×800、1024、390 三个宽度截图检查：指标卡换行与截断、「全部」视图标签、问候语、跟进时效卡、窄屏两栏折叠；同时抽查经典原版无回归。

## 验收

- `apps/api`：`bun test test/dashboard-workbench.spec.ts` 及相关单元测试通过，`bunx tsc --noEmit` 通过。
- `apps/app`：`bunx tsc --noEmit` 通过。
- 两工作区发布回执：新构建 200、旧构建 404、登录／认证／API 健康 200、迁移数不变、根 `.env` 不变。
