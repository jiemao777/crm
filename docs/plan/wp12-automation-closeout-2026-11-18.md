# WP12 自动化配置验收

所有者和管理员从「企业管理 → 流程规则管理 → 自动化配置」进入「客户创建自动化」卡片。表格显示邮箱地址、归属人和「邮件自动建客户」的开启状态，支持按邮箱地址或归属人姓名搜索，每页 20 条。邮箱本人在「个人设置 → 邮箱账户 → 管理邮箱」保存开关。邮件智能标签和获客来源流转暂缓。[3312 自动化配置](http://127.0.0.1:3312/owned-settings/settings/automation)

## 现有开关核对

- 原来的 `mailAccounts.update` 已接收 `autoCreate`，按邮箱 ID、当前用户和版本校验。个人邮箱管理表单先前只编辑名称，本次补上开关，沿用原写接口。
- 独立 IMAP/Zoho 邮箱的同步读取 `MailboxAccount.autoCreate`。旧版 Zoho 同步读取 `ZohoMailbox.autoCreate`，Gmail 读取关联的 `MailboxSync.autoCreate`。总览和个人表单依这些生效配置显示，支持在总览查看尚无新账户记录的旧 Zoho 邮箱。个人提交在一个事务中保存关联配置。自动建档的既有触发条件继续由邮件入库流程判断。[接口合同](../api.md#邮件自动建客户总览2026-11-18)

## 验收

| 检查 | 结果 |
| --- | --- |
| 3312 浏览器 | 8 项通过。包括登录拦截、管理员入口和只读请求、开关状态和列白名单、搜索分页、成员邮箱拒绝代改、个人开关保存和总览刷新。1408、1024 和 390 px 均无页面内容横向溢出。当前会话使用 Playwright。 |
| 隔离集成 | 21 项通过。覆盖普通成员 403、匿名 401、跨工作区隔离、归属校验、过期版本 409、旧 Zoho 及 Gmail 状态和保存回写，并回归 WP9 绑定字段和邮箱权限。 |
| 构建和单测 | App 定向单测 30 项、生产构建与 API 类型检查通过。App 独立类型检查仍报既有的 `test/trpc-stream-proxy.spec.ts:40` 的 `Timeout` 类型错误。 |

[浏览器报告](../../.scratch/enterprise-parity/WP12/ui.json) · [1408 px](../../.scratch/enterprise-parity/WP12/automation-1408.png) · [1024 px](../../.scratch/enterprise-parity/WP12/automation-1024.png) · [390 px](../../.scratch/enterprise-parity/WP12/automation-390.png) · [管理员集成](../../.scratch/enterprise-parity/WP12/db-mail-admin.log) · [邮箱集成](../../.scratch/enterprise-parity/WP12/db-mail-accounts.log)

本次沿用现有数据库结构。55441 临时测试集群和 55442 预览库的验收数据已清理。3310 与 3311 继续运行 WP1，根 `.env` 哈希一致。[运行核对](../../.scratch/enterprise-parity/WP12/runtime-check.json) · [临时库清理](../../.scratch/enterprise-parity/WP12/integration-cleanup.json)

从根目录可复跑以下检查。

```powershell
node .scratch/enterprise-parity/WP34510/preview.mjs status
node .scratch/enterprise-parity/WP12/check-ui.cjs
& ./.scratch/enterprise-parity/WP12/check-integration.ps1
```

回退 3312 前端时，经预览脚本停止 3312 和 3313，将 WP12 证据目录下的 `wp9-runner.mjs` 与 `wp9-build.json` 分别恢复为 `WP34510/runner.mjs` 与 `WP34510/preview/build.json`，再启动。预览 API 从工作区源码启动。
