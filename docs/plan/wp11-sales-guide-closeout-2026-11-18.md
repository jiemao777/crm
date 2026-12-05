# 谈单指南页签与滚动验收

交接中点名的是「谈单指南」，企业管理计划将它编号为 WP11。入口为企业管理的「沟通管理 → 谈单指南」。[3312 谈单指南](http://127.0.0.1:3312/owned-settings/settings/sales-guide)

旧版在 3312 实测有六列销售阶段、一个跳往资料列表的按钮，企业管理页的 `page-shell-scroll` 数量为零。新版使用共享页面容器，竖向滚动由页面内容区承担，阶段列横向滚动留在看板内。[改动前测量](../../.scratch/enterprise-parity/WP11-sales-guide/before.json) · [改动前截图](../../.scratch/enterprise-parity/WP11-sales-guide/before-1408.png)

页面默认打开「销售流程管理」。话术、文档、建议复用原邮件资料列表，各自传对应类型。可用 `?tab=script`、`?tab=document`、`?tab=advice` 直达，浏览器前进与后退会恢复页签。企业管理流程页使用页签切换，邮件模块仍通过已有路径进入单独的流程与资料页面。管理员权限继续取 `canManage`，公司资料沿用原有编辑权限和个人、团队可见范围。

## 3312 验收

| 检查 | 结果 |
| --- | --- |
| 滚动 | 1408、1024 和 390 像素下，八列测试流程的 32 个环节可以滚到末尾，文档根节点没有横向溢出。390 像素下，18 条建议也能滚到最后一条。 |
| 页签和资料 | 检查登录保护、现有侧栏入口、默认与无效页签、直达、刷新、前进后退、三类资料过滤、搜索、文档预览及真实下载。 |
| 流程和权限 | 用管理员实际修改自定义环节，确认关联的话术仍能读到新名称。用浏览器响应夹具复验普通成员的流程及公司资料只读界面。旧邮件流程和资料入口通过。 |
| 检查结果 | 3312 浏览器 12 项及 App 定向单测 30 项通过，生产构建通过。App 独立类型检查仍报既有的 `test/trpc-stream-proxy.spec.ts:40`，涉及 `number` 与 `Timeout`。 |

[完整浏览器记录](../../.scratch/enterprise-parity/WP11-sales-guide/ui-results.json) · [默认流程](../../.scratch/enterprise-parity/WP11-sales-guide/default-flow-1408.png) · [1024 流程](../../.scratch/enterprise-parity/WP11-sales-guide/flow-1024.png) · [390 流程](../../.scratch/enterprise-parity/WP11-sales-guide/flow-390.png) · [390 建议](../../.scratch/enterprise-parity/WP11-sales-guide/advice-390.png)

本次沿用现有数据库结构。新增的验收资料只写入 55442 隔离库，验后已删除，流程配置已恢复。3310 和 3311 继续运行 WP1。两套构建和 API 健康均可访问，根 `.env` 哈希一致。[运行核对](../../.scratch/enterprise-parity/WP11-sales-guide/runtime-check.json)

从仓库根目录复跑。

```powershell
node .scratch/enterprise-parity/WP34510/preview.mjs status
node .scratch/enterprise-parity/WP11-sales-guide/check-ui.cjs
```

需回退 3312 时，先由预览脚本停止 3312 和 3313，再将证据目录下的 `wp8-runner.mjs` 与 `wp8-build.json` 分别恢复到 `WP34510/runner.mjs` 和 `WP34510/preview/build.json`，随后启动。
