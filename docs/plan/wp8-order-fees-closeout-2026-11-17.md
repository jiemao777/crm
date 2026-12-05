# WP8 销售订单费用明细验收

企业管理的「交易管理 → 费用设置」提供费用项目新增、编辑和启停。所有者与管理员可维护，成员可读取。新建销售订单和订单详情都支持添加多行费用。已保存的行可调金额、删除或拆分，费用项目改名或停用后原行保留名称。[3312 费用设置](http://127.0.0.1:3312/owned-settings/settings/fees)

附加费用继续单列，订单总金额、回款和 PI 沿用现有计算路径。新填金额为非负、最多两位小数。迁移保留历史负数和零值，旧值为空时保持无明细。保留原历史负数的订单仍可新增正数费用。实测 USD 订单金额 100.00，费用 10.00 与 2.35，按存档汇率 700 换算后分别汇总订单金额 CNY 700.00 和附加费用 CNY 86.45。对照实现时确认旧列表在换算并汇总后舍入到分，验收用两张半分订单复核了该行为。[已确认设计](wp8-order-fee-design-2026-11-17.md) · [API 合同](../api.md#销售订单费用明细2026-11-17)

## 验收结果

| 检查 | 结果 |
| --- | --- |
| 3312 实机 | 14 项通过。覆盖登录、目录新增和停用、负数校验、下单与详情、历史费用、并发草稿保留、显式载入和费用拆分。浏览器记录到一条预期的 409，其他异常为零。 [报告](../../.scratch/enterprise-parity/WP8-fees/ui-results.json) |
| 资金账户和 PI 回归 | 3312 实机 10 项通过，含生成、归档和下载 XLSX。 [报告](../../.scratch/enterprise-parity/WP8-fees/accounts-regression-results.json) |
| 隔离集成 | 17 项通过，涵盖费用的版本、权限、公海和回收箱、合计一致性、无汇率、负数和快照，另含资金账户、汇率和订单状态回归。 [费用集成](../../.scratch/enterprise-parity/WP8-fees/db-order-fees.log) · [临时库清理](../../.scratch/enterprise-parity/WP8-fees/integration-cleanup.json) |
| 定向单测及构建 | API 65 项和 App 30 项单测通过。生产构建和 API 类型检查通过。App 独立类型检查仍仅报既有 `test/trpc-stream-proxy.spec.ts:40` 的 `Timeout` 类型错误。 |

[设置 1408 px](../../.scratch/enterprise-parity/WP8-fees/fee-settings-1408.png) · [设置 1024 px](../../.scratch/enterprise-parity/WP8-fees/fee-settings-1024.png) · [设置 390 px](../../.scratch/enterprise-parity/WP8-fees/fee-settings-390.png) · [订单编辑 1408 px](../../.scratch/enterprise-parity/WP8-fees/order-fee-editor-1408.png) · [订单编辑 390 px](../../.scratch/enterprise-parity/WP8-fees/order-fee-editor-390.png)

## 迁移和运行

迁移 `20261118050000_order_fee_details` 仅在 55441 临时集群和 55442 隔离预览库执行。临时集群以 6 张历史订单验证迁移，回填 5 条，复跑回填 0 条。六张订单迁移前后各原字段完全一致。55442 迁移当时没有订单，之后用独立夹具验收，费用、资金账户和 PI 夹具及生成文件均已清理。3310 和 3311 继续运行 WP1，进程、构建和根 `.env` 哈希已核对。[预览迁移](../../.scratch/enterprise-parity/WP8-fees/preview-migration.log) · [运行核对](../../.scratch/enterprise-parity/WP8-fees/runtime-check.json)

从仓库根目录复跑验收。

```powershell
node .scratch/enterprise-parity/WP34510/preview.mjs status
node .scratch/enterprise-parity/WP8-fees/check-ui.cjs
node .scratch/enterprise-parity/WP8-fees/check-accounts-regression.cjs
& ./.scratch/enterprise-parity/WP8-fees/check-integration.ps1
```

若需回到 3312 的 WP8 资金账户构建，用预览脚本停止 3312 和 3313，然后把证据目录下的 `wp8-accounts-runner.mjs`、`wp8-accounts-build.json` 分别恢复成 `WP34510/runner.mjs`、`WP34510/preview/build.json`，再由预览脚本启动。预览 API 由工作区源码启动，继续使用已经迁移的表。
