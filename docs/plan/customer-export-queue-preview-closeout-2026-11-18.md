# 3312 后台客户导出验收

2026-11-18 在企业管理隔离预览开启后台客户导出。App 使用 3312，API 使用 3313，数据库使用 55442。导出文件存放在 `.scratch/enterprise-parity/WP34510/preview/customer-exports`，通过现有的登录态下载接口读取。[客户导出预览](http://127.0.0.1:3312/owned-settings/companies/export) · [环境说明](../environment.md)

隔离 API 使用 `NODE_ENV=test`。队列在测试模式下需要显式设置 `CUSTOMER_EXPORT_QUEUE_ENABLED=true` 和存储目录，才启动真实 worker。启动器只对 `owned-settings` 的预览路径、`3312/3313` 和本机 PostgreSQL `55442` 设置开关和私有目录。根 `.env` 的校验和与上轮一致，3310 继续运行 WP1。[启动器](../../.scratch/enterprise-parity/WP34510/runner.mjs) · [队列服务](../../apps/api/src/companies/customer-export-queue.service.ts) · [运行核对](../../.scratch/enterprise-parity/export-queue/runtime-check.json)

## 浏览器验收

| 操作 | 实测结果 |
| --- | --- |
| 创建任务 | 用关键字从 3 个合成客户中筛出 2 个。通过「选取自定义字段」选客户名称和电话，提交后任务进入排队。 |
| 后台生成 | worker 自动领取一次并完成。数据库记录的文件大小和 SHA-256 与目录中的 138 字节 CSV 一致。 |
| 下载 | 点击「下载 CSV」得到 `customers.csv`。文件只有选中的两列和两条匹配记录，下载字节与存储文件一致。匿名请求返回 401。 |
| 取消 | 通过任务列表取消第二个排队任务。等待超过下一轮 30 秒扫描间隔后，任务仍为已取消，领取次数为 0，存储键为空，下载返回 404。 |

浏览器无页面错误，11 项 API 定向单测、API 类型检查及两份 TypeScript 文件的 Biome 检查通过。验收文件、任务、明细、审计、合成客户和验收登录会话已清理。随后再次确认隔离库任务列表及存储目录为空。后台队列继续开启。[验收回执](../../.scratch/enterprise-parity/export-queue/results.json) · [任务列表截图](../../.scratch/enterprise-parity/export-queue/history.png)

从仓库根目录复跑以下命令。脚本使用独立浏览器会话创建和清理合成客户及任务。

```powershell
node .scratch/enterprise-parity/export-queue/check.cjs preflight
node .scratch/enterprise-parity/export-queue/check.cjs run
```

需要暂停时，在隔离预览启动器将 `enableCustomerExports` 固定为 `false` 后，以 `preview.mjs stop` 和 `preview.mjs start` 重启 3312 与 3313。该配置同时关闭该预览的下载入口。若要保留已完成文件下载，只将 `CUSTOMER_EXPORT_QUEUE_ENABLED` 的进程级覆盖设为 `false` 并保留存储目录。
