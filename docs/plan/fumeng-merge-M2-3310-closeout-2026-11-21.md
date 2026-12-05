# 孚盟 M2 · Pangoo 3310 升级记录

2026-11-21 用户授权部署。App 3310 从 `.next-orders-customer-20261121-r3`（`PtmANc_1xZu8QZ45wGdqp`）切换至 `.next-fumeng-merge-m2-20261121-r3`（`aiHXTscEHH8QxomkxXihF`），复用 3312 验收过的构建。Pangoo 后端继续使用 3311，3312 和 3313 沿用原进程和构建。 [升级前进程](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/before/runtime-first-attempt.json) · [上线进程](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/runtime.json) · [3312 冒烟](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/before/staging-smoke.json)

## 备份与恢复

- 正式库为 `127.0.0.1:55440/crm_pangoo_dealb_20261110`。使用 PostgreSQL 17 的只读事务和导出快照生成自定义格式备份 `.pi-runtime/backups/pangoo-pre-M2-20261122022528642.dump`，共 14,423,435,295 字节。SHA-256 为 `14cef0887554961424aeb43882b9d2698152f75214afa61c372e4275a978f18d`，切换前再次核对一致。 [恢复与校验回执](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/backup/restore-proof.json)
- 在 F 盘临时 PostgreSQL 中完成架构、数据和约束恢复。数据恢复阶段临时为产品分类校验函数指定 `pg_catalog, public` 搜索路径，随后还原函数定义并比对摘要。恢复库业务计数、记录 ID 摘要和邮箱状态与归档快照一致。M2 迁移演练通过，临时库和临时数据目录已清理。 [恢复方法](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/backup/restore-method.json) · [恢复计数](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/backup/restored-counts.json)

## 部署与正式导入

正式库唯一新增迁移为 `20261121020000_fumeng_suppliers`。迁移新增六张供应商业务表及约束、索引和角色模板。正式迁移后 `prisma migrate status` 确认 216 项迁移已应用，待执行数为零。 [首次迁移](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/migrate-deploy-first-attempt.txt) · [迁移状态](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/migrate-status.txt)

第一次预演未生成报告。API 已恢复服务，3310 当时仍使用旧构建。导入进程改为同步读取标准输入并沿用验收时的进程环境后，正式库的预演数量和逐项差异与 3312 一致，随后完成写入和切换。 [预演报告](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/import-dry-run.json)

| 孚盟历史数据 | 正式导入 | 差异 |
| --- | ---: | --- |
| 供应商 | 329 | 6 条排除，包括来源不明、全称待核和软删除 |
| 供应商联系人 | 180 | 4 条缺少父级来源证据或孚盟 FID |
| 附件 | 57 | 全部核对文件字节数和 SHA-256 |
| 银行账户 | 0 | 1 条保留待复核 |
| 供应商产品关联 | 0 | 8 条保留待复核 |
| 报价 | 0 | 9 条保留待复核 |

历史导入使用 M0 本地还原的只读孚盟快照和已校验附件。同一批数据复跑，新增和更新均为零，六张表内容摘要一致。 [逐项差异与写入](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/import-apply.json) · [复跑对账](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/import-idempotency.json) · [附件校验](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/attachments-proof.json)

## 上线验收

App 构建清单返回 HTTP 200。API 在 30 秒内的 31 次探测全部返回 HTTP 200。自动收信按正式环境现行的 60 秒设置运行，Zoho 邮箱成功完成一轮后台同步并回到 IDLE，无错误。发信和发送队列沿用已启用配置，Agent 后台任务与客户监控维持关闭，Pangoo Agent 20121 恢复监听。根 `.env` 哈希一致。 [健康探测](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/health.json) · [自动收信证据](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/mail-origin.json)

| 原有业务数据 | 切换前 | 切换后 |
| --- | ---: | ---: |
| 公司 | 7,843 | 7,843 |
| 联系人 | 8,584 | 8,584 |
| 销售订单 | 839 | 839 |
| 邮件 | 51,218 | 51,218 |
| 邮件同步副本 | 56,740 | 56,740 |
| 邮箱 | 1 | 1 |

原记录的 ID 摘要一致。发信尝试数和发送任务数均为零。订单数据库样本的金额、状态、币种和汇率与升级前一致。 [业务对账](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/data-comparison.json) · [订单数据库抽查](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/orders.json)

3310 登录后的浏览器验收共 34 项，逐页保留 1408 像素宽截图。三笔订单详情升级前后显示的状态、金额和汇率一致。当前账号可访问的 24 个管理页面及客户、邮件、订单、工作台和供应商列表正常打开。回收箱按现有权限显示 404，授权后的页面已用同一构建在 3312 验证。工作台应收、订单人民币合计、已回款、待回款及九位成员的业绩读数前后逐项相同。 [页面记录](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/pages.json) · [订单样本](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/order-1.png) · [经营数据对账](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/commercial.json)

供应商列表返回 329 条孚盟历史，抽查详情显示「孚盟历史 · 只读」和附件下载入口。浏览器控制工具读取下载响应时显示 204，随后用同一已登录会话通过临时本机 HTTP 验收程序请求 3310，确认服务返回 200、附件响应头、494,870 字节及正确 SHA-256。未登录请求返回 401。临时验收监听已关闭。 [历史详情截图](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/supplier-historical.png) · [授权下载响应](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/after/browser-download.json)

API、App、数据库包类型检查通过。App 单测 562 项通过，M2 定向合约与权限编辑测试 8 项通过。API 全量单测 571 项通过、1 项失败。失败来自升级前的邮件草稿校验接受 101 个初始收件人，测试预期上限为 100。本批保持原有发信配置和邮件代码。 [API 单测](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/before/api-unit.log) · [App 单测](../../.scratch/pangoo-m2-3310-upgrade-2026-11-21/before/app-unit.log)

## 回退

前端回退使用证据目录 `before` 中的 `dealb.mjs.before` 和 `customer-polish.mjs.before` 恢复两个启动器，再重启 3310。升级前实测构建是 `.next-orders-customer-20261121-r3`，以 `dealb.mjs` 为当前启动入口。新增数据库结构可保留。完整恢复须单独确认，并先核对快照后的新增和修改。完整恢复将覆盖这些变更，应按已演练的分阶段恢复方法执行。
