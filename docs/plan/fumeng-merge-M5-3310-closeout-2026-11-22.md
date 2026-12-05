# 孚盟 M5 上线 Pangoo 3310（2026-11-22）

3310 已上线请款审批、付款登记、收款核销和财务报表。正式库为 `127.0.0.1:55440/crm_pangoo_dealb_20261110`。3312 保留独立验收环境。 [3312 的 16 项接口验收](fumeng-merge-M5-closeout-2026-11-23.md) · [API 与核销口径](../api.md#请款付款收款核销与财务报表2026-11-22)

## 备份与切换

- 正式库备份为 `.pi-runtime/backups/pangoo-pre-M5-20261122152025815.dump`，14,423,746,318 字节，SHA-256 为 `568c7a1c9f1f076b6691e86c3c23d78b0347df127b9889fc810d0cddba2635b8`。E 盘独立实例完整恢复后，核心表计数、记录 ID 摘要和邮箱状态一致。M5 在恢复库演练通过，临时实例已删除。F 盘现有 5 份 Pangoo dump（含本次备份），验收时剩余约 5.16 GiB。 [恢复回执](../../.scratch/pangoo-m5-3310-20261123/backup/restore-proof.json) · [SHA-256 回执](../../.scratch/pangoo-m5-3310-20261123/before/backup-integrity.json)
- 洛杉矶时间 07:43:39 停止 API，07:43:51 API 就绪，07:43:55 App 就绪。迁移 `20261123010000_m5_payments_receipts` 成功，正式库累计 224 项。新构建 `.next-fumeng-merge-m5-20261123-r1`（`MigSFN5FRheVSKOMYypLB`）的 manifest 返回 200，31 次 API 健康检查全部返回 200。根 `.env` 的 SHA-256 与切换前一致。 [迁移结果](../../.scratch/pangoo-m5-3310-20261123/after/migrate-deploy.txt) · [健康检查](../../.scratch/pangoo-m5-3310-20261123/after/health.json) · [运行回执](../../.scratch/pangoo-m5-3310-20261123/after/final-runtime-check.json)

## 历史导入

| 项目 | 快照读取 | 正式写入 | 复跑写入 |
| --- | ---: | ---: | ---: |
| 请款单 | 3,852 | 3,820 | 0 |
| 请款关联订单 | 2,834 | 1,023 | 0 |
| 付款记录 | 1 | 1 | 0 |

1,241 张请款通过唯一邮箱匹配到本地成员。预演报告的快照摘要、计划摘要、计数及 1,831 条差异均与 3312 的审批报告一致。差异包括 30 张仅编号可核、1 张原生单号冲突（`PN26190`）、1 张已软删除，以及 1,799 条指向未导入历史合同的订单关联。 [计划比对](../../.scratch/pangoo-m5-3310-20261123/after/import-plan-verified.json) · [正式导入与差异](../../.scratch/pangoo-m5-3310-20261123/after/import-apply.json)

首次复跑在写入前被拦截，因为已存在的付款记录从待写入集合移除后，参与审批比对的付款数变为零。导入器现在从完整快照计算计划与差异，再计算本次待写入记录。保留原审批报告，并核对快照、全部计数、计划 SHA-256 及逐条差异。3312 和正式库均以原审批报告复跑，写入为零，已归档请款内容摘要一致。导入脚本通过 Biome lint 和 TypeScript 检查。 [首次复跑日志](../../.scratch/pangoo-m5-3310-20261123/after/import-replay-first-attempt.log) · [3312 复跑](../../.scratch/pangoo-m5-3310-20261123/after/import-replay-3312.json) · [正式复跑](../../.scratch/pangoo-m5-3310-20261123/after/import-replay.json)

## 角色与上线核对

- 已为 Cindy 和欢分配「请款审批」，成员版本分别为 5→6、3→4，策略版本 48→49，新增两条审计。保持「欢仅审批 Cindy 提交的单据」限制。只读运行实际候选查询，核对全部 9 名在职成员。Cindy 只见欢，欢及其他成员只见 Cindy。所有者的实际 `options` 查询只返回 Cindy。Cindy 可查 3,820 张归档请款。付款登记与收款核销角色持有人均为 0。 [角色回执](../../.scratch/pangoo-m5-3310-20261123/after/payment-approvers.json) · [审批候选与归档查询](../../.scratch/pangoo-m5-3310-20261123/after/approver-lists.json)
- 正式库 8 个核心表的计数及原记录 ID 摘要均通过对账。客户 8,102、联系人 8,584、销售订单 1,328、邮件消息 51,220。Agent 在 20121 监听。Zoho 调度器随 API 启动，07:51:01 完成自动收信并回到 `IDLE`，无错误。 [数据对账](../../.scratch/pangoo-m5-3310-20261123/after/data-comparison.json) · [自动收信日志与状态](../../.scratch/pangoo-m5-3310-20261123/after/mail-origin.json)

## 后续与回退

审批、付款、核销等写入验收在 3312 完成。正式环境验收使用只读检查。后续在 3312 的 M5 r2 补齐了页面视觉验收，修正经用户确认随 M6 一并上 3310。 [3312 视觉复验](fumeng-merge-M5-closeout-2026-11-23.md#3312-页面视觉复验2026-11-22洛杉矶时间)请款经办由管理员按需分配。议付单和费用单留待后续范围决策。

应用回退使用 `.scratch/pangoo-m5-3310-20261123/before/` 中两个 `.before` 文件恢复启动器，重启 3310／3311 并核对旧构建 `amfmwcnBSuc9n_gXJU2Ua`。M5 新表和历史归档可保留。整体数据库恢复会覆盖切换后的新数据，执行前须另行确认。

[M5 r2 与 M6 合并发布记录](fumeng-merge-M6-closeout-2026-11-22.md)
