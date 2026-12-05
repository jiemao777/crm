# 孚盟 M3 · Pangoo 3310 上线验收

2026-11-21 20:46（洛杉矶时间）完成切换。App 3310 从 M2 的 `.next-fumeng-merge-m2-20261121-r3`（`aiHXTscEHH8QxomkxXihF`）切换到 3312 已验收的 M3 构建 `.next-fumeng-merge-m3-20261121-r1`（`TD1frPSHiFYxrTHwIbbv7`）。健康、数据对账、自动收信和生产只读页面均通过。生产销售审核与采购审批的人岗配置待完成。 [运行状态](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/runtime.json) · [3312 同构建冒烟](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/before/staging-smoke.json)

## U1–U3 预检、构建与恢复

- 正式库为 `127.0.0.1:55440/crm_pangoo_dealb_20261110`，切换前已应用 216 项迁移。本次三项迁移经过逐项审查和独立恢复演练。 [迁移预检](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/before/migrate-status.txt) · [恢复库迁移演练](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/backup/migrate-deploy.txt)
- 3312 的 M3 功能验收共 12 项，临时账号和业务数据均已清理。以同一构建另查 31 个页面。App 单测 563 项通过。API 单测 578 项通过，既有邮件草稿收件人数边界测试仍有 1 项失败。API、App 和数据库包类型检查通过。 [3312 功能验收](fumeng-merge-M3-closeout-2026-11-21.md) · [类型检查](../../.scratch/fumeng-merge/M3/final-types.log)
- 以只读事务导出 `.pi-runtime/backups/pangoo-pre-M3-20261122042633329.dump`，共 14,423,564,036 字节，SHA-256 为 `0b4a1b5d73ae1391d73c69870505206f2c311654eea3e0f9c94eb312f38ca64f`。切换前重新计算摘要，结果一致。 [恢复回执](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/backup/restore-proof.json) · [切换前复核](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/before/backup-integrity.json)
- 在 E 盘独立 PostgreSQL 实例完整恢复。恢复数据阶段临时设置产品分类校验函数的搜索路径，结束后还原函数定义并比对摘要。业务计数、ID 摘要和邮箱状态均与原快照一致。演练完成后删除临时库并清理实例目录。 [恢复方法](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/backup/restore-method.json) · [恢复对账](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/backup/restored-counts.json)

## U4 迁移与历史导入

正式库应用 `20261121029000_fumeng_customer_archives`、`20261121030000_fumeng_sales` 和 `20261121031000_fumeng_purchase_orders`。迁移完成后共 219 项，待执行数为零。 [部署日志](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/migrate-deploy.txt) · [迁移状态](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/migrate-status.txt)

历史数据取自 M0 在本机恢复的只读快照。正式预演逐项匹配 3312 已核实的合同标识、客户归属、补空字段和差异清单。合同完整内容在同次写入事务内核对，已导入内容与 3312 的摘要一致。复跑保留原有 489 张合同，新增和更新均为零。 [预演](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/import-dry-run.json) · [正式导入](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/import-apply.json) · [复跑对账](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/import-idempotency.json)

| 记录 | 正式结果 |
| --- | --- |
| 孚盟历史合同 | 导入 489 张。保留原单号，分开显示，只读归档 |
| 归档客户 | 新增 259 个。两家现有客户关联了 4 张历史合同，只补 5 个经核实的空字段，保留 2 个有冲突的现有值 |
| 待复核合同 | 887 张及其待核明细、跟单节点和审批事件保留在差异清单 |
| 待复核采购单 | 2 张及对应的 2 条明细保留在差异清单 |

489 张归档合同均保留源汇总金额，源快照中缺少已保存的明细。171 张缺本地负责人映射，456 张缺可核实的原人民币汇率。归档保护会拦截把两家已关联历史合同的现有客户作为合并来源或永久删除的操作。 [历史对账](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/historical-data.json) · [逐项差异](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/review-differences.json)

## U5 正式环境验收

| 现行业务数据 | 切换前 | 切换后 |
| --- | ---: | ---: |
| 客户 | 7,843 | 7,843 |
| 联系人 | 8,584 | 8,584 |
| 销售订单 | 839 | 839 |
| 邮件 | 51,219 | 51,219 |
| 邮件同步副本 | 56,741 | 56,741 |
| 邮箱 | 1 | 1 |

- 上表的原记录 ID 摘要一致。现行订单及明细金额、M2 供应商各表全量内容、联系人内容和五项获准补空以外的客户字段均核对一致。订单人民币汇总、已回款、待回款、工作台应收及九位成员的业绩保持一致。历史筛选返回 489 张，历史合同对经营汇总贡献为零。 [记录对账](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/data-comparison.json) · [内容对账](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/business-content.json) · [经营对账](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/commercial.json)
- API 30 秒内 31 次探测均返回 HTTP 200。Zoho 按原有 60 秒设置完成自动同步并无错误地回到 IDLE。`lastSyncedAt` 从 20:45:53 更新到 20:46:26（洛杉矶时间）。发信与发送队列维持启用，Agent 后台任务与客户监控维持关闭，20121 恢复监听。根 `.env` 摘要一致，3312 和 3313 的进程保留。 [健康探测](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/health.json) · [自动收信](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/mail-origin.json) · [进程和端口](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/topology.json)
- 3310 登录后完成 33 项通用页面检查及 8 项 M3 只读检查。三笔原有订单的状态、币种、汇率和金额前后一致。当前账号访问回收箱按现有权限返回拒绝，相同构建的授权场景已在 3312 通过。 [页面记录](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/pages.json) · [M3 功能验收](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/feature-browser.json) · [历史合同截图](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/m3-sales-history-detail.png)
- 新采购单一律须经独立人员审批，暂不设金额门槛。3312 用 0.01 元和 500 万元验证两端均须审批。3310 验证了草稿入口和审批人选项，采购与销售的审批角色模板已创建，九位活跃成员中当前具备相应审批授权的均为零。采购草稿须在指派独立审批人后才能提交。 [采购草稿入口](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/m3-purchase-create.png) · [正式库审批授权](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/after/approval-assignments.json)

## 回退

前端回退可用 `before/dealb.mjs.before` 和 `before/customer-polish.mjs.before` 恢复两个启动器并重启 3310。已导入历史合同的库继续配套使用 M3 API 3311，以保留现行业务的历史过滤。完整恢复会覆盖切换后的新数据，执行前须另行确认并核对影响范围。 [主启动器备份](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/before/dealb.mjs.before) · [备用启动器备份](../../.scratch/pangoo-m3-3310-upgrade-2026-11-21/before/customer-polish.mjs.before)
