# 孚盟 M4 · Pangoo 3310 上线验收

2026-11-22 00:06（洛杉矶时间），Pangoo 3310 完成 M4 切换。旧构建是 `TD1frPSHiFYxrTHwIbbv7`，新构建是 3312 已验收的 `.next-fumeng-merge-m4-20261121-r1`（`wPpfxA7UQlRPbQ3T3cVLL`）。正式审批人由用户指定，原有成员授权已核对一致。 [上线进程](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/runtime.json) · [3312 冒烟](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/before/staging-smoke.json)

## U1–U3 预检、备份与恢复

- 正式库为 `127.0.0.1:55440/crm_pangoo_dealb_20261110`。三项待执行迁移经过审查。同一构建在 3312 通过 9 项 M4 验收和 33 项页面冒烟。App 单测 564 项通过，API 单测 584 项通过。已有邮件草稿收件人数边界仍有 1 项失败。 [迁移预检](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/before/migrate-status.txt) · [3312 验收](fumeng-merge-M4-closeout-2026-11-21.md)
- 从只读事务快照导出 `.pi-runtime/backups/pangoo-pre-M4-20261122074446739.dump`，共 14,423,719,192 字节，SHA-256 为 `f9c4dbe8ee99c643aa8af5d41ee905bd1a68732e75a3356b7271727de8facaea`，切换前独立复核一致。 [恢复回执](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/backup/restore-proof.json) · [摘要复核](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/before/backup-integrity.json)
- 在 E 盘独立实例完整恢复，核对业务计数、记录 ID 摘要和邮箱状态。三项增量迁移在恢复库演练通过，临时库和实例目录已清理。原有 57 份私有文件另行备份，并逐份核对文件内容与数据库摘要。 [三项恢复演练](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/backup/migrate-deploy.txt) · [私有文件备份](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/backup/customer-document-proof.json)
- 切换前 Zoho 已处于需要重连状态。原应用密码通过只读登录验证。完成恢复验证后，对该账号的同步状态做了一次限定重试，由原有 60 秒调度器沿用既有游标完成增量收信，在 00:05:29 回到 `IDLE`。邮箱凭据和配置保持一致。 [重试记录](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/before/mail-retry-armed.json) · [恢复观察](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/before/mail-recovery-watch.json)

## U4 迁移与历史导入

正式库应用 `20261121032000_fumeng_shipments`、`20261121033000_fumeng_shipping_documents` 和 `20261121034000_fumeng_trade_attachments`。迁移从 219 项增至 222 项，待执行项为零。正式预演逐项匹配 3312 的受批准清单，事务内核对主数据、父级关系和附件内容摘要。来源是 M0 的本机只读快照。 [部署日志](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/migrate-deploy.txt) · [迁移状态](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/migrate-status.txt) · [正式预演](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/import-dry-run.json)

| 历史数据 | 正式导入 | 差异 |
| --- | ---: | --- |
| 物流公司 | 198 家 | 16 家只有原编号证据 |
| 物流联系人 | 94 位 | 4 位的父物流公司待复核 |
| 合同附件 | 60 份 | 204 份待核，相关父合同未进入归档 |
| 物流附件 | 16 份 | 全部通过父级和文件核验 |
| 出运 | 0 | 1 张出运、1 项合同关联和 1 条明细继续留在差异清单 |

总计 76 份已导入附件逐份核对 SHA-256 和字节数，原有 57 份文件维持一致。正式复跑零新增、零更新，结果保留 227 条逐项差异。 [写入记录](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/import-apply.json) · [差异清单](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/review-differences.json) · [复跑对账](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/import-idempotency.json) · [附件完整性](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/attachments-proof.json)

## U5 生产验收

- 业务 ID、记录摘要和经营读数均核对一致。7,843 个现行客户、259 个归档客户、8,584 位联系人、839 张现行销售订单和 489 张归档合同均保留。三笔既有订单的状态、币种、金额和汇率与切换前一致，PI 数据和成员授权摘要一致。 [原有业务对账](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/business-content.json) · [经营读数](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/commercial.json) · [记录数量和 ID](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/data-comparison.json)
- 3311 的 31 次健康检查均返回 200。切换后原调度器再次完成收信，Zoho 在 00:06:02 回到 `IDLE`，邮件 51,219 封和同步副本 56,741 条对账一致。发信、发送队列和 60 秒自动收信沿用原配置，Pangoo Agent 20121 恢复监听，根 `.env` 摘要一致。3312 和 3313 进程保留。 [健康探测](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/health.json) · [自动同步](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/mail-origin.json) · [端口检查](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/topology.json)
- 生产浏览器通过 33 项通用和 11 项 M4 只读检查，覆盖企业管理和常用页面、出运和物流入口、CI／PL／合同模板、附件与归档。出运只接受明确获批、有剩余数量的现行销售订单。实际审批、抢占数量和单证生成在同构建的 3312 完成写入验收。 [通用页面](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/pages.json) · [M4 页面与接口验收](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/feature-browser.json) · [历史物流附件截图](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/after/m4-logistics-archive-attachments.png)

## 回退

前端可用 `before/dealb.mjs.before` 和 `before/customer-polish.mjs.before` 恢复两个启动器，再重启 3310。数据库和历史文件全量恢复须另行确认，并先核对切换后新增或修改的业务数据。 [主启动器备份](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/before/dealb.mjs.before) · [备用启动器备份](../../.scratch/pangoo-m4-3310-upgrade-2026-11-21/before/customer-polish.mjs.before)
