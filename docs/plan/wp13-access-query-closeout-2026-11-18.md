# WP13 数据权限查询验收

所有者和管理员可以从「企业管理 → 基础管理 → 数据权限查询」选择成员、业务对象和具体记录，查询读、写、删、导出四项权限和原因。业务对象为客户、联系人、销售订单、邮件会话。查询结果读取所选成员的当前权限。[3312 数据权限查询](http://127.0.0.1:3312/owned-settings/settings/access-query)

## 操作口径

| 对象 | 对照的真实入口 |
| --- | --- |
| 客户 | 私海详情及公海详情、编辑资料、移入客户回收站、导出客户名称。公海未提供回收和客户导出入口。 |
| 联系人 | 详情、编辑、删除、随客户导出主要联系人姓名。 |
| 销售订单 | 订单详情、编辑、删除、订单单据预览所检查的记录和客户文档操作权限。 |
| 邮件会话 | 会话详情、个人星标、移入个人邮件回收站、单封邮件 EML 导出。会话内有一封可导出时显示允许。 |

权限检查复用业务接口的工作区角色、请求范围、记录范围和操作授权。结果针对记录及表中对应操作。实际提交时仍由原接口检查所选字段、记录版本、模板和输入。邮件候选的主题沿用查询人已有的邮件读取权限，会话 ID 可用于选取无权读取主题的会话。查询返回决定和原因代码。[API 合同](../api.md#数据权限查询2026-11-18)

## 验收

| 检查 | 结果 |
| --- | --- |
| 3312 浏览器 | 10 项。覆盖匿名拦截、菜单和三个选择器、四类查询结果与实际读取接口一致、私有邮件主题保护，以及 1408、1024、390 px 布局。使用 Playwright。 |
| 隔离集成 | 11 项。WP13 五组 HTTP 用例覆盖普通成员 403、匿名 401、工作区范围、负责人、跟进人、管理部门、角色授权、公海、记录共享、邮箱授权及写删导出对照，另有部门和 WP12 邮箱回归。 |
| 编译和定向单测 | 生产构建、API 类型检查及 API 43 项和 App 30 项定向单测通过。App 独立类型检查仍报既有的 `test/trpc-stream-proxy.spec.ts:40`。 |

[浏览器报告](../../.scratch/enterprise-parity/WP13/ui-results.json) · [桌面截图](../../.scratch/enterprise-parity/WP13/permissions-1408.png) · [手机截图](../../.scratch/enterprise-parity/WP13/permissions-390.png) · [HTTP 集成日志](../../.scratch/enterprise-parity/WP13/db-access-query.log) · [临时库清理](../../.scratch/enterprise-parity/WP13/integration-cleanup.json)

本次沿用现有表。集成测试只用 55441 临时集群，浏览器夹具只用 55442 隔离预览库，验收数据已清理。3310 与 3311 继续运行 WP1。[运行核对](../../.scratch/enterprise-parity/WP13/runtime-check.json)

从根目录复跑。

```powershell
node .scratch/enterprise-parity/WP34510/preview.mjs status
node .scratch/enterprise-parity/WP13/check-ui.cjs
& ./.scratch/enterprise-parity/WP13/check-integration.ps1
```

回退 3312 前端时，经预览脚本停止 3312 和 3313，将 WP13 证据目录的 `wp12-runner.mjs` 与 `wp12-build.json` 分别恢复为 `WP34510/runner.mjs` 与 `WP34510/preview/build.json`，再启动。预览 API 从工作区源码启动。
