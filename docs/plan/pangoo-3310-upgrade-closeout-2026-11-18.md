# Pangoo 3310 升级记录（2026-11-18）

Pangoo App 于 11 月 18 日 17:09（太平洋时间）切到 `.next-pangoo-enterprise-20261118`，BUILD_ID 为 `WsvzpjaJKrP2vC7_CIF2m`。升级前的 WP1 构建 `.next-pangoo-personal-settings-wp1`（`dmrXIYq0cspr6AtOC7Qfu`）仍保留。新 App manifest 返回 HTTP 200，3311 的 `/health` 在 30 秒内抽查 11 次均为 HTTP 200。[运行记录](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/runtime.json) · [健康检查](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/api-health.json)

## 备份与恢复验证

- 私有备份为 `.pi-runtime/backups/pangoo-pre-enterprise-20261119000847893.dump`，大小 16,660,762,588 字节。SHA-256 为 `d2f9c530696ac6212948950ef7d59e66b5a79663cad7b1f9590f2702451d3a12`，正式切换前再次校验通过。[备份与恢复回执](../../.scratch/pangoo-3310-upgrade-2026-11-18/backup/restore-proof.json)
- 同一份备份完整恢复到 F 盘的独立 PostgreSQL 17.11 实例。恢复库的业务计数、记录 ID 摘要与邮箱状态均和工作库快照一致。7 项迁移演练通过，临时库及其独立集群已清理。[快照](../../.scratch/pangoo-3310-upgrade-2026-11-18/backup/snapshot-counts.json) · [恢复后核对](../../.scratch/pangoo-3310-upgrade-2026-11-18/backup/restored-counts.json) · [迁移演练](../../.scratch/pangoo-3310-upgrade-2026-11-18/backup/migrate-deploy.txt)
- 恢复按 `pre-data`、`data`、`post-data` 分段。加载数据前在恢复库为商品校验函数 `public."validProductCategoryAttributes"(jsonb)` 临时设置 `search_path = pg_catalog, public`，使其在 PostgreSQL 恢复会话的空搜索路径下能找到依赖函数。恢复数据及约束后执行 `RESET search_path`，并校验函数定义摘要与归档载入时一致。[恢复方法回执](../../.scratch/pangoo-3310-upgrade-2026-11-18/backup/restore-method.json)

## 工作库迁移

切换前补回仓库缺失的 6 份已执行迁移文件。逐份核过原文件 SHA-256 与工作库的迁移历史。3311 停止后，用 `prisma migrate deploy` 在 `crm_pangoo_dealb_20261110` 应用以下 7 项。部署后 `prisma migrate status` 检查了 209 项迁移，确认数据库已是最新状态。[恢复的历史文件](../../.scratch/pangoo-3310-upgrade-2026-11-18/before/restored-history-files.json) · [正式迁移日志](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/migrate-deploy.txt) · [迁移状态](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/migrate-status.txt)

- `20261116020000_mail_push_subscriptions`
- `20261118010000_customer_source_hierarchy`
- `20261118020000_sales_order_status_settings`
- `20261118030000_order_exchange_rates`
- `20261118040000_order_fund_accounts`
- `20261118050000_order_fee_details`
- `20261118060000_customer_builtin_field_policy`

## 数据与收信

| 表 | 升级前 | 升级后核对 | 差额 |
| --- | ---: | ---: | ---: |
| 公司 | 7,843 | 7,843 | 0 |
| 联系人 | 8,584 | 8,584 | 0 |
| 销售订单 | 839 | 839 | 0 |
| 邮件 | 51,161 | 51,180 | +19 |
| 邮件同步副本 | 56,683 | 56,702 | +19 |
| 邮箱账户 | 1 | 1 | 0 |
| 发信尝试 | 0 | 0 | 0 |
| 发送队列任务 | 0 | 0 | 0 |

已有记录的 ID 摘要一致。抽查三笔订单的状态、币种、汇率和金额，数据库读数与升级前逐笔一致。[计数与记录摘要](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/data-comparison.json) · [升级前订单](../../.scratch/pangoo-3310-upgrade-2026-11-18/before/orders.json) · [升级后订单](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/orders.json)

旧 3311 的实际自动收信开关为关闭，最后同步时间是 11 月 17 日 02:51:09。切换时在两份启动器恢复 60 秒自动收信，并同步修改主 API 入口的启动检查。新 3311 记录了定时调度启动，17:09:38 完成第一轮后回到 IDLE，无错误及重试。复核时同步时间再次推进至 17:10:33。首轮核对在打开业务页面前完成，日志中无前台同步或手动刷新请求。[切换前收信配置](../../.scratch/pangoo-3310-upgrade-2026-11-18/before/mail-runtime.json) · [切换后收信配置](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/mail-runtime.json) · [收信观察](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/mail-watch.json) · [调度核对](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/mail-origin.json)

两份启动器保持发信、发送队列和后台 Agent 为关闭。API 启动时仍检查这三项配置。根 `.env` 的 SHA-256 与切换前一致，为 `858340bbeeb9fe066817c0ab0f22cc84415032fb1481eb9210be9eeac3b60d98`。[开关及启动器核对](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/runtime-switches.json) · [切换前运行记录](../../.scratch/pangoo-3310-upgrade-2026-11-18/before/runtime.json) · [切换后运行记录](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/runtime.json)

## 构建与隔离验证

同一份生产构建先在 3312 验证了 24 个设置路由，包含回收箱授予权限后的页面。为复用同一份构建，App 服务端优先读取既有的运行时 `API_URL`，让预览连接 3313，Pangoo 连接 3311。预览的 55442 数据库恢复监听后完成冒烟测试，隔离测试数据和临时回收箱授权已清理。3312 已恢复到用户验收的 `gRL8GPCKx-8LS04omSQFo`，3313 保留原进程。[服务端 API 地址](../../apps/app/lib/env.ts) · [预览结果](../../.scratch/pangoo-3310-upgrade-2026-11-18/smoke/after/results.json) · [预览恢复记录](../../.scratch/pangoo-3310-upgrade-2026-11-18/smoke/restored-build.json)

App 和 UI 单元测试通过 513 项，API 单元测试通过 559 项，两侧 TypeScript 检查均通过。[App 和 UI 测试](../../.scratch/pangoo-3310-upgrade-2026-11-18/before/app-unit.log) · [API 测试](../../.scratch/pangoo-3310-upgrade-2026-11-18/before/api-unit.log)

## 3310 浏览器验收

用已登录的 Pangoo 会话以 1408 像素宽度逐一截取 24 个企业管理路由。当前账号可访问的 23 个路由正常渲染，付款计划旧入口自动转到销售订单设置中的付款计划页签。回收箱按当前账号权限显示 404，授权后的页面已在 3312 用同一构建验证。客户列表、邮件列表、订单列表和工作台均正常打开。[全部检查](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/browser.json) · [权限核对](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/browser-permissions.json) · [客户设置](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/customer-settings.png) · [自定义字段](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/fields.png)

升级后三笔样本订单的详情均显示状态、币种、汇率和金额。升级前其中一笔的详情停在加载状态，记录了列表中的状态和金额，并通过同一登录会话的只读订单接口核对汇率。其余两笔已完成详情页的前后截图比对。[样本 1 升级前](../../.scratch/pangoo-3310-upgrade-2026-11-18/before/order-1.png) · [样本 1 升级后](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/order-1.png) · [样本 2 升级前](../../.scratch/pangoo-3310-upgrade-2026-11-18/before/order-2.png) · [样本 2 升级后](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/order-2.png) · [样本 3 升级前](../../.scratch/pangoo-3310-upgrade-2026-11-18/before/order-3.png) · [样本 3 升级后](../../.scratch/pangoo-3310-upgrade-2026-11-18/after/order-3.png)

## 回退

- 仅回退前端时，将两个启动器中的 `APP_BUILD_DIR` 指回 `.next-pangoo-personal-settings-wp1`，然后只重启 3310。当前数据库迁移和 3311 的自动收信配置保留。原文件快照记录在验收目录的 `before` 下。
- 整库回退需要用户另行确认。先统计自备份以来收到的邮件及新增或修改的业务记录并报告损失范围。若获授权，按上面的分段恢复流程和商品校验函数处理方法，用已验证的备份进行恢复。
