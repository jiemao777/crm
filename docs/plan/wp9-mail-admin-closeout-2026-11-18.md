# WP9 邮箱管理验收

企业管理的「沟通管理 → 邮箱管理」提供企业邮箱绑定与企业邮件模板两个页签，只有工作区所有者和管理员能进入。企业模板可用 `?tab=templates` 直达。[3312 邮箱管理](http://127.0.0.1:3312/owned-settings/settings/mail-admin)

绑定页只有邮箱地址、绑定状态和归属人三列。可按邮箱地址或归属人姓名搜索，每页 20 条。绑定停用、归属账号停用、连接需重连或同步有错误时显示「异常」。API 只返回这三项字段和分页计数。页面为只读，成员通过自己的邮箱设置处理连接。[API 合同](../api.md#企业邮箱管理2026-11-18)

旧版在 3312 实测可从「邮件 → 邮箱更多操作 → 签名与模板库」新建个人模板，再切到团队。企业模板页复用原模板库的编辑器和接口，固定团队范围，继续要求共享确认。团队模板在写信时仍可使用，个人模板、签名及成员另存个人副本沿用原入口。管理员可在原模板库中用「企业邮件模板」打开新页。[旧入口记录](../../.scratch/enterprise-parity/WP9/baseline-results.json) · [旧入口截图](../../.scratch/enterprise-parity/WP9/existing-library-entry.png)

## 验收

| 检查 | 结果 |
| --- | --- |
| 3312 实机 | 14 项通过。验证匿名拦截、三列白名单、状态、邮箱和姓名搜索、分页、企业模板增改删、个人模板隔离及旧入口。绑定页只发起读取请求。当前会话没有 Browser 插件，使用 Playwright 运行。 |
| 隔离集成 | 9 项通过。直接请求实际 API 验证普通成员 403、匿名 401、管理员响应三列。另测绑定跨工作区隔离，团队模板权限、版本冲突、个人资料和图片发布确认。 [绑定](../../.scratch/enterprise-parity/WP9/db-mail-admin.log) · [模板库](../../.scratch/enterprise-parity/WP9/db-mail-library.log) |
| 构建和单测 | App 定向单测 30 项以及生产构建、API 类型检查通过。App 独立类型检查仍有既有的 `test/trpc-stream-proxy.spec.ts:40` 的 `Timeout` 类型错误。 |

[浏览器记录](../../.scratch/enterprise-parity/WP9/ui-results.json) · [绑定 1408 px](../../.scratch/enterprise-parity/WP9/bindings-1408.png) · [绑定 1024 px](../../.scratch/enterprise-parity/WP9/bindings-1024.png) · [绑定 390 px](../../.scratch/enterprise-parity/WP9/bindings-390.png) · [模板 390 px](../../.scratch/enterprise-parity/WP9/team-templates-390.png)

本次沿用现有数据库结构。集成测试的 55441 临时集群及 3312 使用的 55442 隔离库中的验收数据均已清理。3310 和 3311 继续运行 WP1，根 `.env` 哈希一致。[运行核对](../../.scratch/enterprise-parity/WP9/runtime-check.json) · [临时库清理](../../.scratch/enterprise-parity/WP9/integration-cleanup.json)

从根目录复跑。

```powershell
node .scratch/enterprise-parity/WP34510/preview.mjs status
node .scratch/enterprise-parity/WP9/check-ui.cjs
& ./.scratch/enterprise-parity/WP9/check-integration.ps1
```

回退预览前端时，经预览脚本停止 3312 和 3313，使用证据目录的 `wp11-runner.mjs` 与 `wp11-build.json` 分别恢复 `WP34510/runner.mjs` 和 `WP34510/preview/build.json`，再启动。
