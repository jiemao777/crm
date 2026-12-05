# WP10 任务设置验收

企业管理 → 流程规则管理 → 任务设置打开 `/settings/tasks`。「跟进客户」和「回复邮件」共用同一张八列表格，支持搜索、分页、新建、编辑、删除和启停。两类规则继续使用各自的编辑器、写接口和版本校验。状态开关保留原规则的执行人、目标条件、时限、提醒及邮件生效时段。历史规则的目标或时段无效时，页面提示先编辑修复。

入口为 `apps/app/app/(app)/[slug]/settings/tasks/page.tsx`。它复用 `companies/settings/customer-task-rule-settings.tsx`，通过 `apps/app/lib/customer-task-rule-status.ts` 组装带版本的启停请求。旧 `/companies/settings?tab=follow-task-rules` 保留既有列表和编辑器。API 和数据库沿用现有实现。

| 验收 | 结果 |
| --- | --- |
| 独立预览 | 新建两种规则、切换状态、刷新检查持久化、清理验收记录。匿名跳转、侧栏入口、旧深链和 1408、1024、390 三档视口均通过。 |
| 组件 | 8 项通过，含两类编辑器与开关、加载、空列表、只读、拒绝访问、旧版本冲突和读取失败重试。运行 `node .scratch/enterprise-parity/WP10/check-interactions.cjs`。 |
| 单测和数据库 | 状态更新单测 `apps/app/test/customer-task-rule-status.spec.ts` 3 项通过。隔离 PostgreSQL 的 `customer-task-rule-list.integration.spec.ts`、`customer-task-context.integration.spec.ts` 共 2 项、58 个断言通过。 |

原站截图为 994×542（归档记录的视口为 988×536）。本地沿用表格列顺序，顶部使用一行任务说明。任务类型只提供本地支持的跟进和邮件。独立预览关闭了邮件发送与后台任务，本轮验收范围为规则管理和存储。

在 `apps/app` 运行 `bun test test/customer-task-rule-status.spec.ts` 可复跑启停单测。在根目录运行 `& ./.scratch/enterprise-parity/WP34510/check-integration.ps1` 可复跑规则列表和个人任务权限的数据库测试。

[原站截图](../../.scratch/enterprise-parity/WP10/source-tasks.png) · [宽屏](../../.scratch/enterprise-parity/WP10/local-1408.png) · [中屏](../../.scratch/enterprise-parity/WP10/local-1024.png) · [手机](../../.scratch/enterprise-parity/WP10/local-390.png) · [组件检查](../../.scratch/enterprise-parity/WP10/interactions.json) · [联合浏览器验收](../../.scratch/enterprise-parity/WP34510/ui-results.json)
