# WP3 自定义字段验收

企业管理 → 销售管理 → 自定义字段打开 `/settings/fields`。列表按原站顺序展示字段、类型、可见于、归属、操作。公司自定义字段显示「客户管理」「公司信息」。管理员可以新增、编辑、确认删除和翻页，编辑沿用已有类型、必填、可见、可编辑和顺序配置。更新与删除都提交当前版本。

页面在 `apps/app/app/(app)/[slug]/settings/fields/page.tsx`，复用同级 `../enterprise-settings-page.tsx` 及 `../../companies/settings/customer-field-settings.tsx`。共享入口和旧链接高亮在 `apps/app/lib/main-navigation.ts`，对应回归在 `apps/app/test/main-navigation.spec.ts`。旧 `/companies/settings?tab=fields` 仍打开原有编辑区。接口、数据库和公司字段适用范围沿用原有实现。

| 验收 | 结果 |
| --- | --- |
| 隔离预览实机 | 通过侧栏进入，新增数字字段、改名、刷新回读并确认删除。匿名直达进入登录页，旧链接选中原页签。 |
| 组件边界 | 10 项通过，含 50 条翻页、删除末页唯一一条、必填校验、过期版本保留草稿、空表、权限、错误重试。运行 `node .scratch/enterprise-parity/WP3/check-fields-interactions.cjs`。 |
| 数据库 | `customer-fields.integration.spec.ts` 和 `customer-field-transfer.integration.spec.ts` 各 1 项通过，共 41 个断言，覆盖权限、版本、定义和已有值的使用。 |
| 版式 | 原站存档为 1408×590。本地 1408×800、1024×800、390×800 均通过。标题、说明和新增按钮使用本地企业管理页壳，五列表格使用共享组件。本地只提供公司字段。 |

在 `packages/db` 运行 `bun test test/customer-field-access.test.ts` 得到 13 项通过。在根目录运行 `& ./.scratch/enterprise-parity/WP34510/check-integration.ps1` 可复跑数据库套件。

[原站截图](../../.scratch/enterprise-parity/WP3/source-fields.png) · [宽屏](../../.scratch/enterprise-parity/WP3/local-1408.png) · [中屏](../../.scratch/enterprise-parity/WP3/local-1024.png) · [手机](../../.scratch/enterprise-parity/WP3/local-390.png) · [组件检查](../../.scratch/enterprise-parity/WP3/interactions.json) · [联合浏览器验收](../../.scratch/enterprise-parity/WP34510/ui-results.json)
