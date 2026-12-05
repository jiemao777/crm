# WP6 销售订单设置验收

[企业管理 → 交易管理 → 销售订单设置](http://127.0.0.1:3312/owned-settings/settings/orders)包含「销售订单状态」和「付款计划」。状态页支持新增、改名、设置对应阶段及排序值、删除。状态流转矩阵从左侧行状态指向上方列状态，默认允许，取消勾选即保存禁止组合。旧 `/settings/payment-plans` 地址跳转到付款计划页签。

## 数据和权限

- `20261118020000_sales_order_status_settings` 增加状态版本及流转关系表。既有状态版本为 1，名称、阶段、顺序及原站标识照旧。没有禁止配置时，已有流转路径保持可用。
- 状态、矩阵和付款计划可供成员读取。所有者和管理员管理状态和付款计划。状态写入有版本校验，流转保存校验该单元格当前值。状态增改删和流转写入都在同一事务记审计。
- 改状态项对应阶段时，同步仍关联该项的订单。删除状态时清空关联及其流转规则，保留已有订单和原阶段。此类订单可在「全部」看到，并可重新选择状态。按旧阶段和按状态项筛选均排除未关联订单。
- 修改订单状态时，服务端按实际状态项校验流转。禁用组合返回中文 400，一并撤销该次订单其它字段的更改。旧阶段参数先解析为该阶段的首选状态，再执行同样的校验。没有关联状态项的订单可以重新选状态。报价转订单在有草稿状态项时使用该项作为起点。
- 付款计划沿用模板版本与订单快照。编辑模板后的名称和分期设置只用于后续引用。[接口合同](../api.md#销售订单状态管理与流转2026-11-17)

## 改动位置

| 位置 | 内容 |
| --- | --- |
| `packages/db/prisma/schema.prisma`、`packages/db/prisma/migrations/20261118020000_sales_order_status_settings/`、`packages/db/src/access-relations.json` | 状态版本、禁止组合及关系元数据 |
| `apps/api/src/deals/sales-order-settings.*.ts`、`deals.module.ts`、`deals.service.ts` | 管理鉴权、版本与流转校验、审计、订单更新和删除后的筛选 |
| `apps/api/src/generated/server.ts` | 生成给前端使用的 tRPC 合同 |
| `apps/app/app/(app)/[slug]/settings/orders/`、`settings/payment-plans/` | 状态和流转页面、合并付款计划、旧链接跳转 |
| `apps/app/lib/main-navigation.ts`、`i18n-core.ts` | 交易管理下的入口与文案 |

## 3312 验收

计划记录中的原站流转为状态行列矩阵，本地使用现有设置页、表格及复选框组件实现。原站界面未开展新一轮实机取证。实机在 1408、1024、390 宽度检查状态设置，付款计划另查桌面和手机。矩阵最窄宽度由表格容器处理，页面无横向溢出。[桌面状态和矩阵](../../.scratch/enterprise-parity/WP6/status-settings-1408.png) · [中屏](../../.scratch/enterprise-parity/WP6/status-settings-1024.png) · [手机](../../.scratch/enterprise-parity/WP6/status-settings-390.png) · [付款计划](../../.scratch/enterprise-parity/WP6/payment-plans-1408.png)

- 生产预览使用真实邮箱和密码表单登录，检查旧链接、状态增改删、过期版本保持草稿、规则重新加载后生效、真实订单更新 HTTP 400 回滚及重新允许后保存、付款计划增改。唯一前端错误请求为预期的版本冲突 409，测试记录均从预览库清理。[实机结果](../../.scratch/enterprise-parity/WP6/ui-results.json)
- 组件夹具另查加载、失败重试、空态和成员只读。隔离数据库的 5 项集成测试覆盖状态审计和并发、禁止方向、旧阶段参数、删除语义、付款计划快照及报价转订单。[组件状态](../../.scratch/enterprise-parity/WP6/states-results.json) · [数据库用例](../../.scratch/enterprise-parity/WP6/db-sales-order-settings.log)
- 迁移分别在 55441 临时集群和 55442 预览库执行。临时集群构造了一行迁移前状态，应用原 SQL 后核对完整旧值、版本回填、外键和初始规则。该集群验后清理。3310 WP1 继续运行，业务克隆库未执行迁移。[清理回执](../../.scratch/enterprise-parity/WP6/integration-cleanup.json) · [预览迁移](../../.scratch/enterprise-parity/WP6/preview-migration.log) · [运行核对](../../.scratch/enterprise-parity/WP6/runtime-check.json)
- 生产构建、API 类型检查通过。App 独立类型检查仍报既有 `test/trpc-stream-proxy.spec.ts:40` 错误。App 导航与国际化定向单测 30 项，API 订单权限与人民币汇总 23 项均通过。[App 单测](../../.scratch/enterprise-parity/WP6/app-unit.log) · [API 单测](../../.scratch/enterprise-parity/WP6/api-unit.log)

从仓库根目录运行 `node .scratch/enterprise-parity/WP6/check-ui.cjs` 复跑 3312 浏览器验收。运行 `bun .scratch/enterprise-parity/WP6/fixture-server.ts` 后在另一终端运行 `node .scratch/enterprise-parity/WP6/check-states.cjs` 复跑组件状态。运行 `& ./.scratch/enterprise-parity/WP6/check-integration.ps1` 复跑隔离迁移及集成测试。需要启动新版 API 的环境应先应用迁移。
