# r53 批次 16：客户列表详情抽屉恢复

日期：2026-10-20（本机时区；构建回执为 2026-10-21 UTC）。未提交 commit。

## 范围与原站证据

本批按用户明确要求恢复本地客户列表普通点击打开右侧详情抽屉，保留列表背景和筛选。

只读查看原站公海 `/crm/customer/public` 与私海 `/crm/customer/list`。本次会话中，点击客户名称（黄龙、墨西哥酵母）实际新开 `/crm/customer/personal?company_id=…` 独立详情标签；私海点击联系人单元格未观察到抽屉。没有修改原站配置或客户资料。因此本次恢复属于用户指定的本地交互，不声称原站当前名称点击行为与本地一致。

## 实现

- `apps/app/app/(app)/[slug]/companies/companies-table.tsx`：客户名称普通点击阻止整页导航并调用现有 `useOpenRecord`；行点击同样打开公司记录。保留链接 href 和修饰键点击的原生行为。悬停继续预取记录，移除整页路由预取。
- 复用 `RecordSheetHost`、`CompanySheet` 与现有 URL 状态栈；未新建详情实现。只改变 `record` 等详情参数，列表查询、排序、分页等参数不清空，背景列表保持挂载。
- `apps/app/components/detail-sheet.tsx`：客户抽屉增加 Escape 事件处理，内部菜单、列表框、弹出层或嵌套对话框不由外层抢先关闭。
- 独立详情路由与抽屉“打开完整详情”入口保留；公海专用详情入口未改。

## 最终运行构建

| 环境 | 构建目录 | BUILD_ID |
| --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-drawer-r53-batch16-r2` | `6TFWIKW5lkrIfLVN7GYH6` |
| QA 3320 / API 3012 | `.next-customer-drawer-r53-batch16-qa-r2` | `rHI-MdhFthEOSQvjAxZar` |

主预览复用 Docker 恢复后的工作副本，恢复背景见 [Docker 恢复交接](docker-preview-recovery-20261020.md)。QA 使用原生 PostgreSQL 55441 的既有隔离库；未重建数据库、未重新播种整库。主预览通过已有 Chrome 登录会话验收，QA 使用既有 `/qa-login` 合成用户入口。

## 验收记录

首轮 r1 已实际验证：主预览 `q=Chris` → 点击 Chris → 右侧详情与列表并存 → 关闭保留筛选；行点击也打开抽屉。QA `q=R53` 6 条 → 打开文档客户 → 关闭保留筛选和行勾选；切换文档标签、刷新、浏览器返回/前进均恢复正确。组合 `q=R53&rating=unassigned` 保留。1408×1000 右侧抽屉、390×844 沿用移动端底部抽屉，关闭可用。两边无框架错误或相关控制台错误。

最终 r2 两边生产构建通过（含 TypeScript），app 452 项通过、0 失败。主预览与 QA 服务均实际返回新 BUILD_ID，API 数据库健康正常。最终 r2 复验：

| 项目 | 结果 |
| --- | --- |
| 主预览名称点击、关闭、刷新 | `q=Chris` 始终保留，关闭回到列表，刷新恢复 Chris 抽屉 |
| QA 名称点击、行点击 | 组合 `q=R53&rating=unassigned` 下均打开右侧详情 |
| QA 关闭及勾选 | 关闭后组合筛选不变，文档客户 checkbox 仍为 checked |
| QA 标签、刷新、返回/前进 | 文档标签与 record 参数刷新可恢复；返回关闭，前进恢复相同客户及标签 |
| QA 390×844 | 底部抽屉标题和关闭按钮可见；关闭后组合筛选仍保留，dialogs 为 0 |
| 页面健康 | 两边页面标题正确、列表与详情非空、无框架错误、控制台 warn/error 均为空 |
| Escape | 用户在 Chrome 主预览人工确认“Escape 可以关闭”；与自动化结果分开记录 |

键盘边界：自动化发送 Escape 未取得稳定关闭结果，不能据此断言产品键盘故障；最终关闭结论来自用户人工验收。Enter 激活关闭按钮也已观察到生效。嵌套菜单的 Escape 优先级仅做代码审查，未逐项运行时验收。

## 环境与数据边界

- 四个邮件/后台开关均为 `false`，Agent 未启动；没有发送邮件或调用模型。
- 主预览切换前后：27 客户 / 25 联系人 / 1063 邮件 / 1 邮箱 / 174 迁移，四张业务表摘要完全相同。
- 根 `.env` SHA-256：`d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`；HEAD `502d5c9`。
- 未运行迁移，未提交、未暂存，不覆盖先前批次工作区修改。
- 定向 `git diff --check` 发现客户列表文件既有第 538 行空白行带 tab；该行不在本批编辑范围，未扩散格式化。

## 证据与回退

证据目录：`C:/Users/Chen/AppData/Local/Temp/aicrm-r53-batch16/`。`source-list.png` 为原站；首轮 `main-drawer.png`、`qa-drawer.png`、`qa-mobile.png`；最终构建、测试、同名三张截图及 `browser-checks.json` 在 `r2/`，主预览切换回执在 `r2/main-release/`。临时目录可能被系统清理，长期结论以本文及实际构建为准。

启动入口仍是 `.scratch/start-ingcho-local.mjs --api-app-only` 与既有 QA 启动器；运行 profile 已选最终构建。回退需核对实时 PID 所属后停止对应进程，将主 profile/manifest 与 QA profile 恢复到批次 15 r2，再启动。不能盲跑旧 PID 或旧切换脚本。

P3 与文档回收站仍不在本批范围。
