# 审批人限制上线 Pangoo 3310（2026-11-22）

用户要求：李岩（Cindy）审批其他人提交的采购单和销售订单，欢只审批 Cindy 提交的单据，任何人不能审批自己提交的单据。

## 实现

- 新表 `approverRestriction`（迁移 `20261122010000_approver_restrictions`，只新增空表）。有记录的审批人只能审批 `submitterIds` 中的人提交的单据，没有记录的审批人不受影响。
- 销售订单与采购单共用一套校验：审批人下拉过滤、提交时校验所选审批人和备用审批人、审批时校验提交人、销售订单待审队列过滤。限制前已指派给受限审批人的单据同样不能审批。
- 设置入口：企业管理 → 流程规则 → 审批人限制，仅所有者和管理员可见。保存使用版本校验并写入审计，不能把审批人本人设为提交人。
- 同批修复：权限校验允许 `sales_order/read/own`。M4 的「出运经办」角色使用这一范围，旧校验器判为非法，导致遍历全部角色的接口（含销售订单审批人下拉）返回 500。

## 验收

- 3312 隔离环境 10 项实际接口验收全部通过，临时账号和单据已清理。 [验收回执](../../.scratch/fumeng-merge/approver-restriction/acceptance.json)
- 单元测试 5 项审批人限制、1 项权限校验，以及相关既有测试通过；API 与 db 包类型检查通过。

## 3310 上线

- 备份 `.pi-runtime/backups/pangoo-pre-approver-20261122132933386.dump`（14,423,836,621 字节，SHA-256 `5091a6f448245d28f5b3e3dc23ce6158256b4bf04fd4940cae54fceae633e60f`）。在 E 盘独立实例完整恢复，核心表计数、记录 ID 摘要和邮箱状态一致，并在恢复库演练迁移通过，临时实例已删除。 [恢复回执](../../.scratch/pangoo-approver-3310-20261122/backup/restore-proof.json)
- 为腾出空间，经用户同意删除了 `pangoo-pre-M2-…`、`pangoo-pre-M3-…` 两份旧备份。
- 14:34:48 UTC 停 API，执行迁移，两个启动器切换到 `.next-approver-restriction-20261122-r2`（`amfmwcnBSuc9n_gXJU2Ua`），14:35:02 前端就绪。31 次健康检查全部 200，根 `.env` 摘要不变。切换后 Zoho 于 14:36:07 完成同步，状态 `IDLE` 无错误；Agent 20121 恢复监听。 [运行回执](../../.scratch/pangoo-approver-3310-20261122/after/runtime.json)
- 配置在单个事务内完成：先写入限制「欢 → [Cindy]」，再为欢分配「采购审批」「销售合同审核」。欢的成员版本 2→3，权限策略版本 47→48，审计 `audit_huan_restriction_20261122` 与 `audit_huan_approver_20261122`（操作人记为所有者 Peter）。 [写入前后](../../.scratch/pangoo-approver-3310-20261122/after/huan-after.json)
- 只读核对审批人下拉：Cindy 看到欢；欢看到 Cindy；其他成员只看到 Cindy。销售订单与采购单一致，全部角色权限均可解析。 [下拉核对](../../.scratch/pangoo-approver-3310-20261122/after/approver-lists.json)

## 回退

- 前端：用 `.scratch/pangoo-approver-3310-20261122/before/*.before` 恢复两个启动器，再重启 3310／3311。新表留着不影响旧版本。
- 配置：在设置页取消限制，或在「成员」移除欢的两个审批角色。只取消限制而保留角色会让欢能审批所有人。
