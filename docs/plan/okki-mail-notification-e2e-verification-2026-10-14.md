# 应用新邮件至系统通知链路验收（2026-10-14）

在用户已允许localhost:3200通知并授权继续后，使用Chrome154实例fe72f546、自有BSK会话bupt及当前signin-gate预览，验证实际应用观察器发出新邮件系统通知。本次没有手动调用Notification、替换通知接口、访问原站或发送邮件。

## 结果

1. 创建自有普通成员，只授予mail.read own，开启该成员desktopNewMailNotifications。原有成员、角色、公海设置及accessPolicy不变；没有配置邮箱供应商。
2. 临时成员通过实际登录页进入okki-test。Chrome权限granted、页面visible。应用自动请求mailSettings.desktopNotifications，HTTP200，建立空newMail基线。
3. 基线后向独立预览库插入一封本地INBOUND未读消息及该成员gmail来源收件副本。它只是本地测试数据，不代表真实Gmail同步或投递。
4. 约30秒正常轮询后，应用请求携带基线游标，HTTP200，newMail.items仅返回该测试消息ID。用户明确确认看到“新邮件(1)”系统通知，而非之前的“本地测试通知”。
5. 邮箱实际页面显示收件箱1及该测试主题；仍提示未连接邮箱。未打开正文、不标记已读、不创建草稿。

M2b新邮件分支的本地端到端验收通过。此前副本方向、去重、偏好、撤权及迟到请求的观察器6测试/22断言独立保留，本次不声称重跑。原站提醒机制仅部分取证，故M2b归为“本地已验收，原站证据不可得”，不整项关闭。

M10的新邮件分支也取得实际系统弹窗证据，但本次没有触发待处理/发送失败两类通知，源站隐藏页策略仍未知，M10保持待验收。其他两类可以继续用本地样本补验，不需要真实发信或再次允许浏览器权限。

## 证据

- `.scratch/codex-notification-e2e-baseline.json`：请求d84c8e19e09b7:n141及空基线响应。
- `.scratch/codex-notification-e2e-arrival.json`：本地插入时间和拥有消息ID。
- `.scratch/codex-notification-e2e-delivery.json`：请求n181、HTTP200及唯一消息ID响应。
- `.scratch/codex-notification-e2e-requests.json`、`final-requests.json`：应用正常轮询记录。BSK捕获含登录/无权限页面的其他错误，不作为全站零错误健康检查。
- `.scratch/codex-notification-e2e-mail.png`：实际邮箱及测试邮件，非系统弹窗截图；系统显示依据用户当次明确确认。
- `.scratch/codex-notification-e2e-verification.json`：空基线、唯一ID、用户确认和清理校验。

## 清理与状态

临时成员已退出登录，自有bupt会话已停止且failed/return_failures为空。按拥有ID删除消息、会话、副本、个人偏好、角色、成员、账户和登录会话；凭据文件已删除，最终用户/邮件会话/消息/副本/角色计数均为0。

初次清理保护查询误用agentTask.threadId，事务回滚；核对schema后改为emailThreadId，确认没有本次会话关联任务才完成清理。158表摘要最终仅rateLimit变化，原有AgentTask及无主联系人保持不变。没有删除不明归属任务。

没有业务代码、迁移、构建或预览重启；预览仍为.next-claude-signin-gate-20261014，真实发信、自动同步和后台Agent继续关闭。55441服务保留，本次未创建临时数据库。

29项现在为：1已关闭、15本地已验收但原站证据不可得、13待验收；M2c/C1两项未知另列。此次只有M2b状态推进，不扩大至其他通知类别或原站行为。
