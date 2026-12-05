# Ubuntu 正式环境实际收发与自动任务复查（2026-10-15）

本轮通过现有正式 API、正式 SMTP、真实 IMAP 收件箱、默认自动同步定时器和后台 Agent 核验；没有另起 API/Agent，没有调用手动同步或手动领取队列。Ubuntu 四项开关保持开启，Windows 四项保持关闭，全程不使用 Git、不访问原站。Google、阿里及此前暂缓项范围不变。

## 真实邮件闭环

通过现有 Eric 账号创建两封标有 CRM daily verification 的纯文本自发自收测试邮件，收件地址均为 eric@ingcho.com，没有 CC/BCC、阅读回执或公网追踪，不向业务联系人发测试信。

| 项目 | 立即发送 | 定时队列发送 |
| --- | --- | --- |
| 正式 API | google.saveDraft → google.sendDraft | google.saveDraft → mailAutomation.scheduleSend |
| SMTP 结果 | ACCEPTED，拒绝地址为空 | ACCEPTED，队列 SENT |
| Message-ID | crm-076e0e36-96ef-449b-ab8b-30b88ae13512@crm.local | crm-73cf5776-2fee-488d-9a7c-3b2e653816a6@crm.local |
| 真实 IMAP INBOX | 通过，以 Message-ID 精确查找，只读、不修改已读状态 | 通过，同左 |
| 自动同步回 CRM | 通过，存在 zoho/inbox 副本；只有 crm-smtp 发件归档不算通过 | 通过，同左 |
| 提交次数 | 1，无重复发送 | 1，无重复发送 |

定时任务约定执行时间 2026-10-15T08:18:59.772Z，实际提交开始 2026-10-15T08:19:00.596Z，结束 2026-10-15T08:19:05.538Z。观察过程保留了“服务商已收件但 CRM 尚未自动同步”的中间状态，等待下一次默认 300 秒定时同步后才记通过。最后邮箱状态 IDLE，lastSyncedAt=2026-10-15T08:24:00.724Z，lastError/retryAfter 均为空。

正式 API 同时返回 sendingEnabled=true、automaticSync=true、intervalSeconds=300、queueEnabled=true、aiAvailable=true。追踪仍为 false。此次闭环使用现有邮箱的自发自收；没有冒充 Paul 独立账号连接或真实外部客户回复验收。

## 后台 Agent 与稳定性

- 已读取启用以来实际任务结果：mail-intake 72 条、72 个真实会话、outcome=ran；recheck 1 条、1 个真实会话、outcome=ran。未完成过期租约 0 条。自发自收邮件按现有出站分类未生成新的 mail-intake，未绕过分类规则制造测试任务。
- 稳定性观察 270 秒，402 请求、0 失败，API/App/Agent PID 全程一致，四开关均在实际进程中核实为 true；四服务 active，应用 NRestarts 均为 0，局域网 HTTPS 校验通过。
- 本轮未发现新的需修复故障，没有修改产品源码、根配置、业务规则或重启正式服务。此前已发布的 IMAP 错误事件处理持续有效。
- Windows 根 .env 哈希仍为 d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397；开发启动器与配置仍将发信、发送队列、自动同步和后台 Agent 保持关闭，本地健康检查也通过。

## 证据与清理

服务器 /opt/aicrm/backups/daily-live-check-20261015 保存 mail-result.json、send/inbox/observe/audit/stability 回执和验证脚本；本地副本 .scratch/daily-live-check-evidence/。每次外部提交前先写发送账本，失败不自动重发；两封测试邮件及其队列/提交记录保留供审计。正式 API 使用短期验收会话，完成后已删除，仅在进程内生成签名，不打印或保存 Cookie/密钥。没有改密码、用户角色、原有会话和生产开关。临时驱动移回备份目录后清理，未遗留测试服务。

结论：本轮覆盖的收发、队列、自动同步和后台任务可日常使用。邮件默认每 5 分钟同步，外部服务偶发网络问题仍可能触发重试；本轮不代表对外部服务长期可用性的保证。
