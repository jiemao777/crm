# Pangoo 本机收信启用

2026-11-12，用户明确要求解除 3310 Pangoo 的邮箱同步限制并开启自动收信。

## 后续：补齐绑定前的近期邮件

用户仍看不到新邮件时，核对发现自动收信本身正常，但绑定流程把每个文件夹的游标初始化为服务商当时的最新 UID，只接收绑定之后的新邮件。CRM 原有 50,844 封邮件全部来自历史导入，最新日期停在 10 月 26 日；之前的同步成功只说明增量检查完成，并未补拉绑定前的缺口。

通过只读 IMAP 核对了 10 月 26 日起的近期邮件与 UIDVALIDITY。确认账号空闲并锁定账号行后，以旧游标和 UIDVALIDITY 为条件，仅将有近期邮件的 5 个文件夹游标回退至对应近期首封邮件之前，再调用正常的 `mailAccounts.syncNow`（`backfill=false`）。收件箱超过每批 80 封限制，由后续自动轮次继续补齐；没有重置整个历史区间。

已完成：收件箱增加 104 个同步副本，已发送 43 个，其他文件夹 124 个；邮件总数由 50,844 增至 51,115，副本总数由 56,366 增至 56,637。所有目标文件夹游标均追上服务商核对值，账号 IDLE、无错误，后续自动同步成功。发送尝试仍为 0，原邮箱邮件未移动或删除。

实际浏览器收件箱已显示近期邮件，最新显示为 11 月 13 日 8:27（页面时区），左下角显示“自动同步中”。临时验证标签页和复制的会话 Cookie 已清理。证据存于 `C:/Users/Chen/AppData/Local/Temp/pangoo-mail-catchup-20261112/`：`before.json`、`started.json`、`after.json`、`ui-verification.json`、`mail-visible.png`。首轮 HTTP 客户端等待超时，但后台任务持续完成，最终状态由数据库、账号接口与实际页面共同验证；不要因该超时再次回退游标。

## 后续：邮箱状态提示修复

同日收信启用后，左下角仍显示“邮箱需要检查”。实际新版邮箱处于 IDLE、无错误；原因是 `MailStatus` 只读取旧版 `google.zohoStatus`，并把 `canSend=false` 当作异常。状态详情也只列旧版 Gmail / Zoho，因此误报未连接。

提示和详情现均读取 `mailAccounts.list`，使用同一 `mailSyncHealth` 判断启用且本人拥有或可读的邮箱。收信健康与发信能力分离，保留断连、同步失败、服务商错误及空闲账号同步过期提醒；暂停账号和仅代发共享账号不参与收信判断。详情按真实邮箱地址显示状态、上次同步和重试时间。

3310 前端已切换至 `.next-pangoo-mail-status-20261112`，BUILD_ID `NcHJBGlrlqBj_MK_XH5E8`；旧 `.next-dealb-20261110` 保留。只重启前端，3311 API 和 60 秒自动收信持续运行。14 项相关测试、Biome 和完整生产构建（含 TypeScript）通过。实际浏览器显示“自动同步中”（healthy），详情显示 `info@pangoogroup.com · 本批已完成`，刷新按钮可用，浏览器无相关错误；临时验证标签页和复制的会话 Cookie 已清理。根 `.env` 未改，发信仍关闭。

本次提示修复的启动器备份、发布记录与截图位于 `C:/Users/Chen/AppData/Local/Temp/pangoo-mail-status-20261112/`。若仅回退界面，恢复该目录的 `dealb.mjs.before` 后重启 3310 前端即可；这份备份仍保留已启用的自动收信。

## 当前配置

- App：`http://localhost:3310/pangoo`；API：`http://localhost:3311`。
- 数据库：本机 55440 的 `crm_pangoo_dealb_20261110`。
- 启动脚本：`.scratch/ui-polish-20261111/dealb/dealb.mjs`；API 入口：同目录 `dealb-api.ts`。
- 启动脚本设置 `MAIL_AUTO_SYNC_ENABLED=true`、`MAIL_SYNC_INTERVAL_SECONDS=60`；API 启动检查同步更新。
- 已移除 `google.refreshMail`、`google.syncZohoNow`、`google.backfillZoho`、`google.backfillGmailSent`、`google.continueGmailSentBackfill` 的本地入口拦截。
- `MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED` 仍为 false；SMTP 和发信接口的既有拦截保留。包含日历的通用同步入口、旧版绑定入口和 cron 入口沿用原有限制。

配置属于此实例的进程环境覆盖，使用现有环境变量，无新增 `.env`。根 `.env` 哈希不变，3300、ingcho 和 Ubuntu 未调整。只重启了核对命令行和创建时间后的 3311 API，3310 前端未重建、未重启。

## 验证

- Node 校验启动器语法、Bun 转译 API 入口通过。
- 启动日志显示 `Local mailbox sync scheduled`，间隔 `60000` 毫秒。
- 实际 `google.mailRuntime` 返回 `automaticSync=true`、`intervalSeconds=60`、`sendingEnabled=false`。
- 未触发手动刷新时，观察到后续自动同步更新 `lastSyncedAt`，邮箱返回 IDLE，`lastError` 与 `retryAfter` 均为空。
- 使用邮箱所有者现有会话调用 `/api/trpc/google.refreshMail` 返回 HTTP 200、`providers=["zoho"]`、`complete=true`。
- 发信入口仍返回 HTTP 403，发送尝试数保持 0；App 和 API 健康检查均为 200。
- 邮件数 50,844、同步副本数 56,366，验证前后相同。本轮确认与服务商同步成功，未观察到新增邮件，未发送测试邮件或执行历史补拉。

证据目录：`.scratch/pangoo-mail-sync-enable-20261112/`。`before.json`、`automatic-first.json`、`automatic-second.json`、`result.json` 记录脱敏运行状态；旧 API 进程身份和新启动器 PID 分别存于 `old-process.json`、`new-process.json`。不复制或输出登录 Cookie、邮箱凭据及登录密钥。

## 启动与回退

继续使用 `node .scratch/ui-polish-20261111/dealb/dealb.mjs api` 启动 API，不要重复启动已占用 3311 的进程。邮件自动同步随 API 启动运行。

如需恢复本次启用前的关闭状态，将证据目录中的 `dealb.mjs.before`、`dealb-api.ts.before` 分别还原至原启动脚本，然后核对进程身份并仅重启这套 API。回退不删除邮箱绑定、已收邮件或同步游标。
