# 跟进模板迁移审计（20261019090000_activity_templates）

只读核对，2026-10-19。

## 结论

迁移 20261019090000_activity_templates 已正确登记并生效，checksum 与迁移文件一致，表为空；四张业务表未受影响。

## 核对项

| 项目 | 结果 |
| --- | --- |
| `_prisma_migrations` 记录 | `20261019090000_activity_templates`，`finished_at` 已写 |
| 记录 checksum | `e9d5b01b00578fc47e34a84391e8fe12a58a37dc69da58e140aab3c5e94d78f0` |
| 迁移文件 SHA-256 | `e9d5b01b00578fc47e34a84391e8fe12a58a37dc69da58e140aab3c5e94d78f0`（一致） |
| `activityTemplate` 列数 | 7（id、name、body、kind、createdById、createdAt、updatedAt） |
| `activityTemplate` 行数 | 0 |
| 迁移总数 | 170 → 171 |
| 业务表摘要 | 公司 27 / 联系人 25 / 邮件 1063 / 邮箱 1，切换回执前后一致 |

## 回滚方式（未执行）

```sql
DROP TABLE IF EXISTS "activityTemplate";
DELETE FROM "_prisma_migrations" WHERE migration_name = '20261019090000_activity_templates';
```

注意：删除前需先移除引用该表的服务代码或部署上一版构建（r27 及更早）。

## 范围说明

- 该迁移只新增一张表与一个索引，不改动既有表结构。
- 业务数据行未写入任何测试数据；落库的模板为 0 条。
