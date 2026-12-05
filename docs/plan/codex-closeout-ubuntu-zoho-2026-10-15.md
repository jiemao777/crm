# 本地子账号、公海权限与 Ubuntu 发布收尾

> 历史验收快照；当前完成项与用户暂缓范围见 [最新交接](claude-handoff-2026-10-15.md)。个人邮箱由各使用者登录后自行绑定；第二邮箱/别名/阅读回执及原站对照补验已暂缓，旧计数不代表当前故障数。

用户已确认：管理员添加、删除本地密码子账号；普通成员可读取全部公海；Ubuntu 为日常入口，Windows 为开发环境；3200 永久保留暂不处理；不接阿里。不使用 Git、不访问原站，日常服务发信、自动同步和后台 Agent 继续关闭。用户另授权独立环境外部联调，并确认 `eric@ingcho.com` 可用于自发自收。

## 已交付

- 新增管理员删除账号入口与 `access.deleteAccount`。先移交私海客户，删除凭据、会话及成员权限；保留历史用户和业务记录，释放原邮箱以便重新建号。本人不能删除自己，普通管理员不能删除管理员或所有者。独立库集成 9/0，包含旧登录失效、历史保留、同邮箱新建及权限拒绝。
- Windows 预览增加 `access-public-reader` 角色，只有公海读取全部权限，已赋给现有普通成员。保留原权限及 policy enabled=false；不增加编辑、领取权限。新建账号表单存在该角色时默认勾选。
- Agent 重启恢复兼容修复已重建并发布。完整模拟流程、238 项 Agent 回归和清理证据见 [恢复验收](codex-agent-recovery-verification-2026-10-15.md)。
- Windows 预览 `.next-codex-admin-delete-20261015`，BUILD_ID `6fAcGe6Tghz4y3-y1pDuY`，22 轮就绪，30 秒健康 232/0。根 `.env` 未改，无本地迁移。

证据：`.scratch/codex-account-delete-20261015-result.json`、`.scratch/codex-public-member-read-20261015-result.json`、`.scratch/codex-admin-delete-deploy-result.json`。API、App 类型检查与生产构建通过；修改文件 Biome 通过。

## Ubuntu 日常入口

地址：[https://192.168.0.111:3200](https://192.168.0.111:3200)，工作区仍为 `ingcho`。SSH 配置为现有 `cs@192.168.0.111`，不需要重发密码或密钥。前端 BUILD_ID `s_0E37vZ4JFMjRmmwNfyg`。

新版目录 `/opt/aicrm/releases/closeout-20261015`，`/opt/aicrm/current` 为其符号链接。旧完整目录位于 `/opt/aicrm/backups/before-closeout-20261015/previous-current`，原根环境另存为同备份目录的 `root.env`。密码、密钥和数据库连接串不写入交接。

先做 PostgreSQL 自定义格式备份，再恢复到独立库 `crm_ingcho_verify_20261015`，演练全部迁移并验证 schema diff=0；随后在 Linux 完成 App、Agent、API 三项构建。生产切换前停四个自有服务，再做最终备份、保存本机 Agent `.eve`、迁移原 Ubuntu 数据库。没有把 Windows 预览数据库覆盖到 Ubuntu。

迁移由 50 项增至 168 项。切换前后和服务启动后，联系人 25、用户 2、邮件 1026、邮件会话 839、AgentTask 357，均未变化。只读公海角色也已在 Ubuntu 配置，其他授权及策略开关保留；该工作区现有普通成员为 0，新建本地子账号时默认勾选此角色，未把 Windows 的张三账号复制到 Ubuntu。

四个 systemd 服务均 active。API `/health`、Agent `/eve/v1/health`、前端 `/sign-in` 持续 30 秒检查 177 请求、0 失败。从 Windows 使用现有私有 CA 严格校验证书和主机身份，登录页、匿名会话接口、公开登录选项均 200，页面 BUILD_ID 一致。此项不是用户密码登录及所有业务操作的端到端验收。

`MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED` 在 Ubuntu 根配置均显式为 false；原收件专用启动包装器继续使用。发送、草稿发送、重试发送和手动同步的拦截测试全部 403。Linux 本地队列恢复测试 3/0、15 断言，编译后的 Agent 已包含兼容补丁。

首轮发布探针误用了两个不存在的健康路径，出现 404；已改用上述真实路径并重新完成持续检查。初次失败探针保留在 `deployment-result.json`，最终以 `verification-result.json` 为准。构建产生的 `.eve` 目录与历史状态复制发生一次路径冲突，修正后继续发布；停机备份未覆盖。

证据位于 Ubuntu `/opt/aicrm/backups/before-closeout-20261015/`：`staging-result.json`、`verification-result.json`、`linux-recovery-tests.log`、`public-member-read-result.json`。Windows 对应回执为 `.scratch/ubuntu-closeout-{staging,verification,lan,public-member-read}-result.json`。

最终停机备份 `crm_ingcho-final.dump` 的 SHA256 为 `b9b0a3c106f4ca93b06acb01d839ddc6095897152f0405fc975dedb5da4d4144`。恢复演练使用先前备份 `crm_ingcho.dump`，SHA256 为 `3607181e208d2291cbb4e17640540af487a89c8fff3212155befc91634f44fdc`，pg_restore 返回 0。独立验证库已删除并核实不存在。回退旧 API 不能只切换前端目录，需同时安排数据库备份恢复与旧运行时恢复，避免旧代码直接使用新结构。

## Zoho 受控自发自收

只在独立验证库中读取既有加密凭据，解密仅在 Ubuntu 子进程内存中进行。脚本精确校验目标数据库、供应商和唯一收件地址。先验证 IMAP 登录，再调用本项目 `ZohoSmtpService.send` 发送一封测试邮件；仅该独立子进程临时允许发送，完成后关闭并退出，没有改变日常服务开关。

SMTP 接受 1 个收件人，收件箱以同一 Message-ID 找到邮件：`<crm-closeout-c2cdc0ce-f64c-4e8c-88a9-0812f9f3af9f@ingcho.com>`，只读 UID 828。IMAP 只读打开、读取 envelope，没有设置已读或移动业务邮件。测试邮件保留作为证据，不自动清理用户邮箱。脚本发送前落盘 attempt 标记，重跑不会自动重发不确定提交。

这证明 Zoho 凭据、SMTP 与 IMAP 自收链可用，不替代群发间隔、自动回复、真实 MDN 回执、外网追踪、第二邮箱、别名及 OAuth 的验收。没有向业务联系人发信。回执 `.scratch/ubuntu-closeout-zoho-self-mail-result.json`，Ubuntu 同备份目录 `zoho-self-mail-result.json`。

## 保留与待补资料

旧无主联系人及孤立任务保留，3200 永久保留不处理，阿里接入排除。Windows 继续开发预览，日常业务在 Ubuntu 操作；两个数据库不自动同步或合并。

用户后续明确不接 Google，Google 日历/OAuth 不再列作本次验收阻塞；本地密码子账号不依赖外部身份提供方。SSO 保留已有本地测试，不把真实外部 IdP 登录列为本地子账号交付条件。

用户后续明确模型使用现有配置，后续受控真实模型验收复用既有配置，不再要求另提供模型账号；当前回执仍只证明模拟模型恢复，真实调用、研究来源及事实写入闭环尚未执行验收。第二邮箱/别名、外网追踪及原站对照仍保留具体证据边界，不能由本次自发自收或健康检查宣布全模块通过。原盘点分类和客户邮件 1/19/9 不重算；本次更新的是其中的具体场景与部署状态。

当前剩余按六类跟踪，不代表六个已发现缺陷：Ubuntu 登录后的业务全流程及整机重启恢复；现有真实模型/研究/事实写入闭环；真实 Zoho 同步、移动删除恢复及第二邮箱/别名；定时群发、自动回复和公海提醒真实投递；真实阅读回执及外链追踪；M5/C6/C14 等原站差异证据。最后一类只接受已有材料，不访问原站。日常发送/自动同步/后台 Agent 继续关闭，外部邮件操作仍限已批准的自发自收地址，不能据此扩大到业务联系人。
