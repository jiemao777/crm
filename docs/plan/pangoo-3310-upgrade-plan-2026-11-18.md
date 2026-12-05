# 3310 Pangoo 升级计划（2026-11-18）

本计划交给执行 agent。目标是把本机 Pangoo（App 3310 / API 3311 / 库 `crm_pangoo_dealb_20261110`）从 WP1 构建升级到「WP2–WP15 功能 + 企业管理视觉对齐」的版本。

**前置条件**：[企业管理视觉对齐计划](enterprise-admin-visual-parity-plan-2026-11-18.md) 已完成，并且用户已在 3312 认可。前置条件没满足就不要开始。**真正执行迁移和切换之前，还要在对话里得到用户明确的「开始升级」**，因为这一步会改动真实工作库。

## 0. 现状（2026-11-18 核实）

- 3310：Next 生产服务，PID 55236，构建目录 `.next-pangoo-personal-settings-wp1`（WP1）。实际浏览器确认：侧栏没有 WP2 之后的菜单，`/pangoo/settings/mail-admin` 返回 404。
- 3311：API，**从工作区源码启动**。启动脚本是 `.scratch/ui-polish-20261111/dealb/dealb.mjs`（`api` / `build` / app 子命令），API 入口是同目录的 `dealb-api.ts`。另一份启动器 `.scratch/customer-polish-20261112/dealb/customer-polish.mjs` 也引用了相同的构建目录，两份要同步修改。
- 数据库：本机 55440 端口的 `crm_pangoo_dealb_20261110`。其中有真实业务数据，并且**正在自动收信**（60 秒一轮）。发信、发送队列、后台 Agent 关闭。
- WP2–WP15 新增的迁移只在隔离库里执行过。仓库里比 WP1 新的迁移至少有：
  - `20261118010000_customer_source_hierarchy`
  - `20261118020000_sales_order_status_settings`
  - `20261118030000_order_exchange_rates`
  - `20261118040000_order_fund_accounts`
  - `20261118050000_order_fee_details`
  - `20261118060000_customer_builtin_field_policy`
  - 以及视觉计划期间如有新增的迁移（视觉计划不允许新增迁移，以实际核对为准）

  **以 `prisma migrate status` 的结果为准**，不要只照抄上面的列表。
- **风险提示**：3311 从当前源码运行。现在的源码已经依赖上述新表和新列，所以在迁移完成之前**不要重启 3311**；万一它意外重启，大概率会在查询新列时报错。如果升级前 3311 已经挂掉，先停下来报告用户，不要自行迁移。

## 1. 约束

- 不提交 git；不改根目录 `.env`（只核对它的哈希）；不碰 3200 / 3300 / 3312、ingcho 和 Ubuntu。
- 不改变四项开关的现状：自动收信保持开启，发信、发送队列、后台 Agent 保持关闭。
- 不在 Pangoo 库里造测试数据。浏览器验收只做读取和导航，不点保存、新建或删除；需要写入的验证用隔离库或已有的集成测试完成。
- 杀进程之前，先核对 PID、命令行和创建时间，只停这套实例的进程。
- 证据存到 `.scratch/pangoo-3310-upgrade-<日期>/`。凭据、Cookie 和连接串里的密码都不得写入日志或证据文件。

## 2. 步骤

### U1 预检（只读）

1. 记录 3310 和 3311 的 PID、命令行、创建时间，当前 BUILD_ID，以及根 `.env` 的 SHA-256。存为 `before/runtime.json`。
2. 对 Pangoo 库运行 `prisma migrate status`（用 `packages/db` 的 CLI，`DATABASE_URL` 只在当前进程环境里覆盖），列出待执行的迁移。存为 `before/migrate-status.txt`。
3. 逐个阅读待执行迁移的 SQL，确认都是新增表、列和索引，或者是带默认值的回填，没有 DROP 或可能丢数据的语句。发现可能丢数据的语句就停下，报告用户。
4. 记录业务计数基线：公司、联系人、订单、邮件、邮件同步副本、邮箱账户（以及它的 `lastSyncedAt` 和状态）。存为 `before/counts.json`。
5. 确认邮箱当前不在同步中（状态 IDLE），记录下一轮同步的大致时间。

### U2 构建（不影响运行中的服务）

1. 用当前源码构建一个新目录：`APP_BUILD_DIR=.next-pangoo-enterprise-<日期>`，通过启动脚本的 `build` 子命令执行。记录新的 BUILD_ID。
2. 先在 3312 隔离预览上用同一份构建做一次冒烟测试：企业管理侧栏各项都能打开，没有 404 或报错。
3. 跑测试：api、app 单元测试，`tsc`。与 WP2–WP15 相关的集成测试只在 runner 自建的隔离库里跑。

### U3 备份（必须做，并且必须验证）

1. `pg_dump -Fc` 导出 Pangoo 库，存到 `.pi-runtime/backups/pangoo-pre-enterprise-<时间戳>.dump`。这个目录是私有目录，不进 git。
2. **验证备份可用**：把备份恢复到一个临时库（例如 `crm_pangoo_restore_check_<时间戳>`），比对 U1 的业务计数一致，然后删除这个临时库，并确认它已经不存在。
3. 记录 dump 文件的大小和 SHA-256。

### U4 切换（需要用户已经回复「开始升级」）

整个窗口尽量短，按以下顺序执行：

1. 停掉 3311 API（这会暂停自动收信，属于预期内）。核对身份后再停。
2. 对 Pangoo 库执行 `prisma migrate deploy`。不要用 `migrate dev` 或 `db push`：`db:migrate` 带本地库守卫，而这里是本机库，但必须用 deploy 语义。保存输出。
3. 再跑一次 `prisma migrate status`，确认没有待执行的迁移。
4. 把两份启动器里的构建目录改成新目录（先在证据目录里备份 `dealb.mjs.before` 和 `customer-polish.mjs.before`）。
5. 用启动脚本启动 3311 API，确认启动日志里有 `Local mailbox sync scheduled`，`google.mailRuntime` 返回的结果是：`automaticSync=true`、`sendingEnabled=false`。
6. 重启 3310 App，让它使用新的构建目录。
7. 健康检查：App manifest 返回 200，且 BUILD_ID 与新构建一致；API `/health` 连续 30 秒没有失败。

### U5 验收

1. 业务计数与 U1 一致。邮件数只允许因为正常收信而增加，需要在记录中说明。
2. 等至少一轮自动收信完成：邮箱回到 IDLE、没有错误、`lastSyncedAt` 已更新。
3. 浏览器（用户已登录的会话，访问 `http://localhost:3310/pangoo`）逐页只读打开企业管理侧栏的每一项，截 1408 宽度的图，确认没有 404、没有报错、真实数据正常显示。另外检查客户列表、邮件列表、订单列表、工作台这几个主页面能正常打开。
4. 订单相关检查：已有订单的状态、汇率和金额显示与升级前一致（抽查 3 个订单，升级前后各截一次图）。
5. 写收尾记录 `docs/plan/pangoo-3310-upgrade-closeout-<日期>.md`，内容包括：新旧 BUILD_ID、执行了哪些迁移、备份路径和校验值、计数对比、截图、回退方法。同时在 `docs/environment.md` 顶部加一行当前状态。

## 3. 回退

- **只回退前端**：把两份启动器恢复成 `.before` 版本，重启 3310 即可。这在已经迁移的库上也安全，因为新迁移都是增量的。
- **完全回退**：停掉 3311 和 3310，用 U3 的 dump 执行 `pg_restore --clean` 恢复到 Pangoo 库，再恢复启动器、重启。**注意：完全回退会丢掉切换之后收到的邮件和用户做的修改。** 执行前必须让用户确认，并告诉用户从切换到回退之间有多少新数据会丢失。
- 如果 U4 第 2 步迁移失败，Prisma 会把失败的迁移标记出来。不要用 `migrate resolve` 绕过；先报告用户，再决定是修复后重试，还是从备份恢复。

## 4. 完成标准

- 3310 上能看到企业管理的全部页面，并且是视觉对齐后的样式。
- `migrate status` 显示没有待执行迁移；备份文件存在，并且做过恢复验证。
- 自动收信正常，发信、发送队列、后台 Agent 仍然关闭；根 `.env` 哈希不变。
- 业务计数一致，收尾记录完整。
