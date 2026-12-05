# 孚盟并入 Pangoo · M0 执行记录

## 孚盟云库快照

- 云库使用 PostgreSQL 17 会话连接。配置里的连接池忽略了 libpq 启动选项，直连预检也未建立连接。最终给 `psql` 和 `pg_dump` 的连接加了会话校验。连接建立后，先执行 `SET SESSION default_transaction_read_only = on`，验证事务默认值与当前事务均为 `on`，再进入导出或核对。设置的作用域是当前连接。
- `pg_dump --format=custom --no-owner --no-privileges` 完成。快照文件为 `.scratch/fumeng-merge/snapshot/fumeng-cloud-20261121.dump`，4,257,923 字节，SHA-256 为 `6317729de333f24a2f2b15d44df2114f23f7ff622561c536b7506252f743e52d`。开始时间和完成时间记录在 `cloud-capture.json`。
- 导出前、导出后、恢复后的 **55 张 public 表**逐表行数及已有 `updated_at` 的最大值一致。关键表为客户 8,905、合同 1,376、请款单 3,852、成员 53、附件 844。计数为物理行数，业务归属与软删除状态见 M1。
- 完整归档已留存。`fumeng_snapshot_20261121` 在本机 55442 隔离实例恢复 `public`、`auth`、`storage`、`drizzle` 及必需扩展。平台事件触发器和托管服务组件留在归档中。恢复成功后，将该库缺省事务设为只读。M1 业务查询在本机运行。

## 孚盟附件

- 快照中 844 条附件登记均能找到存储对象记录，其中 843 条可通过来源日志确认来自 FumaCRM8，有预期 SHA-256。843 条均已验证字节数和摘要，文件按内容寻址保存在本机快照目录。
- `SupplierAttachExport.zip` 有 66 个实际文件，48 个不同内容哈希满足快照附件校验。首次比对还从 9 月 29 日本机备份补齐 694 个不同内容哈希，101 条登记共享已校验内容。1 条附件缺孚盟来源证据，留在差异清单。无需向云 Storage 发起下载。
- 9 月 29 日记录的 17 个待归属、7 个原业务逻辑删除的附件，继续沿用来源记录的例外处理。只有快照有登记且能核实来源的文件进入可导入清单。

## Pangoo 3312 隔离副本

- 从 55440 的 `crm_pangoo_dealb_20261110` 只读导出完整备份，使用四路目录归档。备份位于 `.scratch/fumeng-merge/snapshot/pangoo-before-fumeng-20261121.dump/`，201 个文件，共 14,424,369,606 字节。逐文件 SHA-256 清单为 `pangoo-sha256.json`，清单本身的摘要为 `478653f9a2805c260a549317b4eeedfbedd0fd71d510b0888da0a0c18f1b5122`。
- 在独立容器 `aicrm-fumeng-m0-20261121` 的 55442 实例恢复到 `crm_pangoo_fumeng_20261121`。首轮串行备份超时后改用并行目录格式。恢复时，产品校验函数在 `pg_restore` 会话的空搜索路径下缺少依赖。分段恢复时仅在副本短暂设置该函数搜索路径，完成数据、索引和约束恢复后撤销设置。Prisma 迁移检查通过，版本已是当前仓库版本。
- 恢复副本含 7,843 个客户、8,584 个联系人、839 张订单、48,131 个邮件会话、51,215 封邮件和 58,305 条邮件附件。M1 试算读取此副本。
- 3312 的新构建 ID 为 `aNTzg5z_z0XRqQ2f-6s1R`。3312 登录页及 3313 的 `/health` 均返回 HTTP 200。发信、发送队列、自动收信、后台 Agent 和客户监控已关闭。3310 和 3311 的监听进程与执行前一致。
- 如需停止这套隔离环境，先核对 `runtime.json` 中的 3312、3313 PID 与监听端口，再停止这些进程及 `aicrm-fumeng-m0-20261121` 容器。保留归档与校验清单以便重建。

## 证据

- `.scratch/fumeng-merge/M0/cloud-before.json`、`cloud-after.json`、`source-counts.json` 和 `cloud-capture.json`
- `.scratch/fumeng-merge/M0/attachments-summary.json` 与 `attachments.json`
- `.scratch/fumeng-merge/M0/pangoo-capture.json`、`pangoo-sha256.json`、`pangoo-restore.json`、`preview-proof.json` 和 `prisma-status.log`
- [原计划](fumeng-supplier-merge-plan-2026-11-21.md) · [M1 映射和待确认决定](fumeng-merge-mapping-2026-11-21.md)
