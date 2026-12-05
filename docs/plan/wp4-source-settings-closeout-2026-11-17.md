# WP4 来源设置验收

企业管理 → 销售管理 → 来源设置打开 `/settings/sources`。管理员可新增一级和子级，展开或收起、修改、显隐和删除来源。在「排序设置」内拖动同级记录或用上下箭头调整，立即保存。隐藏一级会使其子级一起退出新记录的候选，恢复一级后按子级原来的状态显示。旧 `/companies/settings?tab=sources` 仍是一级列表。

| 位置 | 变更 |
| --- | --- |
| `apps/app/app/(app)/[slug]/settings/sources/`、`companies/settings/customer-source-settings.tsx` | 新页面和来源树共用已有表单，子级只显示一级允许的适用范围。 |
| `packages/db/prisma/schema.prisma`、`migrations/20261118010000_customer_source_hierarchy/migration.sql`、`packages/db/src/access-relations.json` | 为来源加可空父级、自引用外键、同级位置索引和关系清单。已有来源自动成为一级。历史导入明细仍使用 `CustomerSourceDetail`。 |
| `apps/api/src/companies/customer-sources.{service,contracts}.ts`、`customer-settings.router.ts`、`apps/api/src/generated/server.ts` | 新增树读取和同级排序。一次事务校验整个同级集合及版本，子级的适用范围受一级限制。 |
| `customer-source-value.ts`、`customer-import.service.ts`、`customer-{follow,mail-reply}-task-settings.service.ts` | 记录写入、导入和任务来源候选均遵守父级的显示状态和适用范围。 |
| `apps/api/test/customer-source-tree.integration.spec.ts`、`docs/api.md` | 记录接口合同，覆盖两级、权限、历史兼容、过期和并发写入。 |

在临时 PostgreSQL 先建一条没有父级列的历史来源，再执行迁移原文。核实名称、目标、隐藏状态、位置和版本照旧，父级为空，外键及索引存在。3 项来源树测试、23 个断言通过，包括并发排序只有一个事务成功。来源消费侧定向回归 15 项通过。独立站点实测两级增改删、折叠、显隐和刷新，另用真实组件完成 13 项交互检查，覆盖拖动、箭头排序、只读、无权和读取失败恢复。复跑 `node .scratch/enterprise-parity/WP4/fixture-check.cjs`。

原站存档为 1408×590，本地使用同样的来源、显隐、操作三列，在企业侧栏旁保留设置说明和操作区。获客来源流转配置与顶部提示条按计划归 WP12。三个本地视口均通过，Pangoo 业务库保持 WP1 结构。迁移只应用于独立预览与临时测试库。

在 `apps/api` 运行 `bun test test/customer-source-value.spec.ts` 可复跑来源值校验。在根目录运行 `& ./.scratch/enterprise-parity/WP34510/check-integration.ps1` 可复跑旧行迁移验证和数据库并发用例。

[原站截图](../../.scratch/enterprise-parity/WP4/origin-settings.png) · [宽屏](../../.scratch/enterprise-parity/WP4/local-1408.png) · [中屏](../../.scratch/enterprise-parity/WP4/local-1024.png) · [手机](../../.scratch/enterprise-parity/WP4/local-390.png) · [组件检查](../../.scratch/enterprise-parity/WP4/fixture-check.json) · [数据库测试](../../.scratch/enterprise-parity/WP34510/db-customer-source-tree.log) · [消费侧回归](../../.scratch/enterprise-parity/WP4/consumer-unit.log)
