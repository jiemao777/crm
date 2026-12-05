# WP7 汇率设置验收

[企业管理 → 交易管理 → 汇率设置](http://127.0.0.1:3312/owned-settings/settings/exchange-rates)提供「汇率列表」和「单据汇率取值规则」。主币种为人民币（CNY）。汇率列表按生效日期展示外币汇率、更新人和更新时间，支持添加币种、编辑同一生效日的汇率及分页查看操作记录。操作记录保留币种、生效日、管理员、时间和变更前后值。

规则适用于销售订单，默认启用。新订单选择订单日期后，界面预填当日或此前最近生效的汇率，可以手填覆盖。保存时如果仍采用自动方式，服务端按当时的设置在事务中取值并记录快照。无适用条目或规则停用时，外币可手填或留空。报价转成销售订单时，以转单日作为新订单日期并保存汇率。

维护全局汇率、调整取值规则及修改已有订单日期时，订单保留自己的汇率快照。同币种的历史人民币快照也保留。人民币新订单保存的汇率固定为 100。管理员和所有者负责维护，成员可通过既有的订单权限使用预填值。取值来自手工维护的汇率表。[API 合同](../api.md#销售订单日期汇率2026-11-17)

## 改动位置

| 位置 | 内容 |
| --- | --- |
| `packages/db/prisma/migrations/20261118030000_order_exchange_rates/`、`schema.prisma`、`packages/db/src/access-relations.json` | 生效日汇率和取值规则 |
| `apps/api/src/deals/exchange-rates.*.ts`、`order-exchange-rate.ts`、`deals.service.ts` | 读取、权限和版本控制、审计、按日取值及订单快照 |
| `apps/api/src/generated/server.ts` | 更新前端读取、保存和查询汇率的合同 |
| `apps/app/app/(app)/[slug]/settings/exchange-rates/`、`apps/app/lib/main-navigation.ts` | 汇率管理入口、两个页签和操作记录 |
| `apps/app/components/crm/record-sheet/orders-panel.tsx` | 新建订单按日期预填，支持人工修改和恢复自动取值 |

## 3312 验收

- 真实 Chrome 13 项通过。实测汇率增改、操作记录和规则开关，使用询盘的正常订单表单校验改币种、选择历史订单日、自动取值、手填覆盖及保存快照。改全局汇率和原订单日期后，已存汇率仍为 700.1234。测试订单、汇率、规则及审计已清理。[浏览器报告](../../.scratch/enterprise-parity/WP7/ui-results.json)
- 实机检查 1408、1024、390 宽度。桌面呈现完整表格，窄屏只在表格内部横向滚动。组件夹具通过 4 项，覆盖只读、加载、读取失败、重试与空态。界面使用当前应用的设置页组件，原站没有开展新一轮实机取证。[桌面汇率](../../.scratch/enterprise-parity/WP7/exchange-rates-1408.png) · [手机汇率](../../.scratch/enterprise-parity/WP7/exchange-rates-390.png) · [订单日期取值规则](../../.scratch/enterprise-parity/WP7/order-date-rule-1408.png) · [实际下单预填](../../.scratch/enterprise-parity/WP7/order-prefill-1408.png) · [操作记录](../../.scratch/enterprise-parity/WP7/audit-1408.png) · [组件状态](../../.scratch/enterprise-parity/WP7/states-results.json)
- 隔离库验证 5 项 WP7 集成测试、5 项 WP6 订单状态回归。覆盖有效日期边界、未来汇率排除、管理员权限、并发版本冲突、规则切换、旧订单、自定义汇率和报价转换幂等。定向单测 53 项通过，生产构建及 API 类型检查通过。App 独立类型检查仍有既有的 `test/trpc-stream-proxy.spec.ts:40` 类型错误。[汇率集成结果](../../.scratch/enterprise-parity/WP7/db-order-exchange-rates.log) · [订单状态回归](../../.scratch/enterprise-parity/WP7/db-sales-order-settings.log)
- 只在 55441 临时集群和 55442 预览库应用迁移。临时集群样本确认原订单汇率、空汇率及历史日期保存，测试集群已清理。3310 和 3311 继续运行 WP1。[预览迁移](../../.scratch/enterprise-parity/WP7/preview-migration.log) · [运行核对](../../.scratch/enterprise-parity/WP7/runtime-check.json) · [隔离清理](../../.scratch/enterprise-parity/WP7/integration-cleanup.json)

从仓库根目录运行 `node .scratch/enterprise-parity/WP7/check-ui.cjs` 复跑实机验收。脚本以空的预览规则为起点并验证清理。运行 `bun .scratch/enterprise-parity/WP7/fixture-server.ts` 后在另一终端运行 `node .scratch/enterprise-parity/WP7/check-states.cjs` 复跑组件边界。运行 `& ./.scratch/enterprise-parity/WP7/check-integration.ps1` 复跑隔离数据库迁移及集成。
