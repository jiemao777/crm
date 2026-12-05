# 本地两公司独立环境

2026-10-24 已启动并验证两套本地环境。

后续同日用户授权本地 ingcho 收发信，ingcho 发信、发送队列、手动收信和 60 秒自动同步已开启，后台 Agent 任务保持关闭。Pangoo 四项继续关闭。以下初建时的关闭和发信拦截验证仅代表初建阶段。

收发启用后首轮自动同步成功，Zoho 状态恢复 IDLE、lastError 为空、lastSyncedAt 已更新。SMTP 认证验证通过，未发送测试邮件；实际投递未验证。运行开关及邮箱状态证据位于 `.scratch/ingcho-live-mail-20261024/`。

| 项目 | ingcho | Pangoo |
| --- | --- | --- |
| 页面 | http://localhost:3200/ingcho | http://localhost:3300/pangoo |
| API | localhost:3001 | localhost:3301 |
| 数据库 | crm_ingcho_preview_view_86b1264bc6b281e0 | crm_ingcho_preview_pangoo_20261021 |
| 管理员 | 既有 ingcho 账号 | peter@pangoogroup.com，沿用此前本地密码 |

两套应用和 API 进程独立，数据库分别存储数据，共用现有本机 PostgreSQL 服务 127.0.0.1:55440。Pangoo 沿用已有迁移数据，7,838 家客户、8,579 位联系人；未从服务器同步新数据。ingcho 运行配置和根 `.env` 保持不变。

Pangoo 使用独立登录签名密钥、`crm-pangoo-local` Cookie 前缀，以及 `.scratch/pangoo-local-runtime/` 下的独立附件、导入、导出目录。私有运行设置位于该目录的 `settings.json`，包含登录密钥，勿分享该文件。既有 Pangoo 密码未修改。两边本地发信、发送队列、自动同步、后台 Agent 四项保持关闭；Pangoo 未启动 Agent。

## 启动与停止

在项目根目录 PowerShell 执行：

```powershell
& tools/local-runtime/start-pangoo.ps1
& tools/local-runtime/stop-pangoo.ps1
```

启动会识别现有 Pangoo supervisor，拒绝重复启动占用端口。停止只处理已核对命令行和创建时间的 Pangoo 进程树。启动仍需本机 PostgreSQL 服务可用；未新增开机自启。

ingcho 保持原启动方式：

```powershell
node .scratch/start-ingcho-local.mjs --api-app-only
```

Pangoo 前端构建目录为 `.next-pangoo-local-20261024`，BUILD_ID `fEjbi_R1g-09TTlAu4Tv7`。更新源代码后重新构建：

```powershell
& tools/local-runtime/stop-pangoo.ps1
node tools/local-runtime/pangoo-local.mjs build
& tools/local-runtime/start-pangoo.ps1
```

## 验证与恢复

已验证两边临时所有者会话、登录后客户页 200、携带两边 Cookie 时分别识别会话、交叉 Cookie 拒绝、Pangoo 发信接口 403。临时验证会话已清理。前端生产构建及类型检查通过，根 `.env` SHA-256 与构建前一致。

Pangoo 补齐三项 2026-10-23 邮件迁移，应用前完整备份位于 `.scratch/pangoo-local-runtime/before-schema-update.dump`，更新后客户与联系人计数保持一致。迁移日志 `migrate.log`，数据库记录 `database.json`，会话隔离证据 `verification.json`，实际 API 四旗记录 `safety.json` 均在该目录。

停用新入口使用停止命令即可，保留数据库、备份和文件。未连接或修改 Ubuntu。
