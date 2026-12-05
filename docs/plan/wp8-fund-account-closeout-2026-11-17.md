# WP8 资金账户验收

预览的「企业管理 → 交易管理 → 资金账户」提供账户名称、开户名、开户行、银行账号、开户行地址、更多信息和状态。所有者与管理员可以新增、修改及启停，成员可读取。启用的账户可在新建订单、报价转 PI、现有订单的资金账户区选用。改号、改名和停用账户后，已保存订单仍使用自己的快照。开启一张旧订单时可以补选账户，已选账户可更换或清除。[3312 资金账户](http://127.0.0.1:3312/owned-settings/settings/fund-accounts)

已确认 CRM 列表及订单显示账号尾号，管理员可在维护窗口录入完整账号，编辑时留空保留原值。单据的 JSON 和网格预览也显示尾号。授权用户预览或归档 PI 文件时，模板中的六个绑定使用订单快照，账号以文本保留前导零。既有模板继续使用自己的字段映射。[接口合同](../api.md#资金账户与-pi-单据2026-11-17)

## 验收结果

| 检查 | 结果 |
| --- | --- |
| 3312 实际浏览器和 API | 10 项通过。核对登录、设置入口、新增和回显、三种屏宽、订单选用、停用与历史快照、PI 预览与归档下载、清除账户。页面无异常或 HTTP 错误。 [报告](../../.scratch/enterprise-parity/WP8/ui-results.json) |
| 实际 PI 单据 | 用合成账号存模板，再读取网格、下载 XLSX 文件预览、生成归档并下载。核对六个收款字段与文本账号，测试数据和归档文件已清理。 |
| 隔离数据库集成 | 13 项通过。3 项资金账户测试覆盖成员与管理员、并发、冲突、订单和报价转单快照、PI 输出及旧订单。WP6、WP7 各回归 5 项。 [资金账户](../../.scratch/enterprise-parity/WP8/db-fund-accounts.log) · [集群清理](../../.scratch/enterprise-parity/WP8/integration-cleanup.json) |
| 定向单测 | API 65 项、App 30 项通过。API 类型检查、3312 生产构建通过。App 单独运行全量类型检查仍报既有的 `test/trpc-stream-proxy.spec.ts:40`，涉及 `number` 与 `Timeout`。 |

[1408 px](../../.scratch/enterprise-parity/WP8/fund-accounts-1408.png) · [1024 px](../../.scratch/enterprise-parity/WP8/fund-accounts-1024.png) · [390 px](../../.scratch/enterprise-parity/WP8/fund-accounts-390.png)

## 隔离与复跑

迁移 `20261118040000_order_fund_accounts` 只在临时集群 55441 和预览库 55442 执行。临时集群先植入两张旧订单再执行迁移，核对日期、金额、汇率及缺省汇率。预览库执行前后核对所有销售订单行的数量和摘要，迁移时为零。3310 与 3311 继续运行 WP1，根 `.env` 哈希一致。3312 的归档文件放在独立预览目录，预览仍关闭邮件发送、队列及后台 Agent。[运行核对](../../.scratch/enterprise-parity/WP8/runtime-check.json)

从根目录复跑以下命令。脚本验证端口和库归属并清理生成的验收数据。

```powershell
node .scratch/enterprise-parity/WP34510/preview.mjs status
node .scratch/enterprise-parity/WP8/check-ui.cjs
& ./.scratch/enterprise-parity/WP8/check-integration.ps1
```

若需恢复 3312 的 WP7 前端，用预览脚本停止 3312 和 3313，再从 WP8 证据目录恢复 `wp7-runner.mjs` 至 `WP34510/runner.mjs`，恢复 `wp7-build.json` 至 `WP34510/preview/build.json`，随后用同一脚本启动。API 从工作区源码启动，需保留当前新增表。

## 后续交付

费用明细在后续批次确认并验收。3312 的当前构建和运行以最新交接为准。[费用明细验收](wp8-order-fees-closeout-2026-11-17.md)
