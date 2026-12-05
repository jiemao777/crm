# Ubuntu 正式日常启用（2026-10-15）

> 当前收尾已重新核对：[现状与证据索引](current-closeout-status-2026-10-15.md)。Ubuntu 报价 PDF 配置遗漏已补齐；本期已确认待修/交付 0 项、新增必需资料 0 项。历史模块/邮件计数及下方资料请求仅为历史，已暂缓与范围外不记为通过。Ubuntu 四项开启，Windows 四项关闭；不使用 Git、不访问原站。

> 2026-10-15 正式环境复查通过：立即发送和定时队列邮件各一封，SMTP 接受、真实 INBOX 收件、默认定时自动同步回 CRM 均已核实，每封只提交一次；后台 73 条实际任务 outcome=ran，过期租约 0；连续 270 秒健康 402/0，进程未重启。本机四项继续关闭，无根配置或产品代码变更。 详见[真实收发复查记录](ubuntu-daily-live-check-2026-10-15.md)；下方首次启用时“未实投测试邮件”等记录保留为历史。

2026-10-15 用户明确授权 Ubuntu 正式日常运行：发信、发送队列、邮件自动同步、后台 Agent 四项已开启。此前关于 Ubuntu 四项关闭的限制已被本次授权替代；Windows 开发环境仍全部关闭。不使用 Git、不访问原站；Google、阿里、公网追踪及此前暂缓的外部补验继续暂缓。

## 配置与运行

- 日常入口 https://192.168.0.111:3200/ingcho；发布目录 /opt/aicrm/releases/closeout-20261015，前端 BUILD_ID PbP0tgaFafHP9XCnrCSym 不变。
- 只将 Ubuntu 根 .env 的 MAIL_SENDING_ENABLED、MAIL_SEND_QUEUE_ENABLED、MAIL_AUTO_SYNC_ENABLED、AGENT_BACKGROUND_TASKS_ENABLED 从 false 改为 true。其余配置逐键比较不变，数据库及模型配置不变，无迁移。
- API/App/Agent 的 systemd 单元从根 EnvironmentFile 读取配置，三个应用服务已重启；SQL 就绪前置保留，未整机重启。
- 发送队列每 5 秒检查；邮件自动同步在启动时运行、之后默认每 300 秒检查；Agent dispatch 每分钟领取任务。只启用邮件同步，不接 Google 日历。
- 绑定邮箱由各使用者自行完成，仍受权限校验。启用系统开关不会自动替用户开启邮箱自动回复或新增邮件规则。

## 启用时发现并处理的问题

1. deploy/ubuntu/start-api.ts 原为早期只收信入口，强制后台 Agent=false、替换 SMTP.send 为拒绝、抑制收信后的 Agent 触发，并拦截发信/同步及内部入口。本次改为标准 createApp 启动，保留 production、127.0.0.1:55450/crm_ingcho 和 API 仅监听回环地址的部署检查。标准认证、授权和业务开关仍生效；未认证的同步调用实测 401。systemd 描述同步改为 daily API。
2. 自动收信触发 IMAP Socket timeout 后，ImapFlow 的连接后 error 事件无人监听，导致 API 退出。ZohoMailService 统一创建客户端时添加 error 监听，只记 operation/result，不输出原始异常或凭据；库本身关闭连接并拒绝当前操作，既有同步失败/重试路径继续处理。
3. 已保存首次启用时启动保护失败及一次 IMAP 退出的历史；不能把之前的短时健康当最终稳定证据。修复部署时先停止唯一 API，核实 MainPID=0，再将其遗留的一条 RUNNING Zoho 同步释放为 IDLE；未改邮件游标、邮件数据或凭据。恢复记录见 interrupted-sync-recovery.json。

## 验证与当前业务状态

Ubuntu 四服务 active/enabled，API/App/Agent 实际进程四个环境开关均为 true；修复后 65 秒健康 369 次、0 失败，三个应用 NRestarts=0，局域网 HTTPS 登录、会话和 SSO 选项检查均 200 且证书校验通过。Windows 根配置哈希不变，健康 232/0，四项有效开关仍为 false。

- IMAP 错误测试先红（5 通过/1 失败），添加监听后与 SMTP 回归合计 14 通过、54 断言；覆盖连接后的 timeout/reset 不再抛出未处理事件，日志不泄漏异常中携带的测试密码。
- 邮箱既有集成测试 12 通过、114 断言，独立库架构无差异，清理验证通过；API tsc --noEmit 通过，三个改动 TypeScript 文件 Biome 检查通过；Ubuntu 启动入口 Bun 编译通过。
- 启用前没有发送队列任务、活动批量任务或启用的邮件/自动回复/客户提醒规则，没有清空或伪造业务队列；未额外发送验收邮件。发送开关及 SMTP 临时拦截已核实移除，本次不把新邮件投递实测记作已完成。
- Agent 启用前有 23 条未完成任务，其中 2 条到期；已自然领取，最近观察到 recheck 1 条和 mail-intake 61 条结束。新增收信会继续生成任务，结束不等于每条研究均成功，不改写任务结果。
- 自动收信已真实写入邮件：消息数从 1026 增至 1101，用户 2、联系人 25。首轮网络超时后，下一轮定时同步已完成，状态 IDLE，lastSyncedAt=2026-10-15T08:09:04.108 UTC，lastError/retryAfter 清空；没有手动触发同步。每文件夹每轮仍有 80 封上限，本次不声称全部历史积压已补完。

## 备份、证据与回退

服务器私有目录 /opt/aicrm/backups/daily-activation-20261015 保存原根配置（0600）、193 MiB 数据库 dump（0600）、原启动入口、IMAP 服务源码备份及原 systemd API 单元；不复制秘密到开发机。公开 JSON 回执本地副本为 .scratch/daily-activation-evidence/：before、activation、backup、health-before-imap-fix、health、operations、final-result、interrupted-sync-recovery；Windows 回执 .scratch/daily-activation-windows-result.json，LAN 检查 .scratch/six-final-lan-result.json，测试日志 .scratch/daily-imap-error-red.log、daily-imap-error-green.log、daily-imap-regression-20261015.log、daily-activation-types.log。

如需暂停正式自动化，仅在 Ubuntu 根 .env 把这四个开关设为 false 后重启 aicrm-api、aicrm-app、aicrm-agent；正常启动入口支持该状态，不必恢复旧只收信入口。发信已经提交给服务商的邮件不会因关闭开关撤回。不要自动覆盖后续根配置，不要将 Ubuntu 配置、数据或开关复制到 Windows。
