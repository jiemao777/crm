# M10 待处理与发送失败通知补验（2026-10-14）

## 最新终态：第三轮只测发送失败，已确认

用户明确授权“只重测发送失败，我现在准备好了”。创建新的自有普通成员，仅开启desktopSendFailureNotifications，关闭新邮件及待处理通知。Chrome localhost:3200已允许通知；实际应用建立sendFailure空基线，其余两类feed为null。基线后仅插入本人REJECTED样本，没有创建邮件、待处理记录或调用SMTP。

正常轮询请求dece2fd0549fe:n149返回HTTP200，sendFailure仅1条事件，新邮件及待处理均为null。用户明确回复“看到了发送失败通知”，本分支系统显示验收通过。回执为`.scratch/codex-notification-m10-r3-baseline.json`、`delivery.json`、`verification.json`（均为codex-notification-m10-r3-前缀）。第三轮的page.png仅记录本地应用页面，系统弹窗显示依据当次用户确认。

自有fhfg会话已退出并停止，failed/return_failures为空。临时成员、角色、偏好、REJECTED记录、账户、登录会话及凭据已清理；158表摘要仅rateLimit变化，原有任务及三条无主联系人未变。真实发信、自动同步、后台Agent继续关闭，无生产代码、迁移、构建或重启。

结合此前新邮件分支和第二轮待处理分支各自的实际应用回执及用户确认，三类本地系统通知均通过；不是同一会话一次性全面测试，也不声称真实供应商拒绝已验。M10转为“本地已验收，原站证据不可得”；原站隐藏页策略仍未知，不能整项标为源站一致。29项现1已关闭、16本地已验收但原站证据不可得、12待验收，两个源行为未知另列。

下方两轮未确认状态均为历史，发送失败缺口已由本轮确认解除。

## 第二轮：按用户要求分开触发

用户准备观察后，先建立双空基线，仅插入NEEDS_REPLY样本，未创建失败记录。实际应用正常轮询n149返回pendingMail=1、sendFailure=0；用户明确回复“看到了待处理邮件通知”。待处理分支本地系统显示验收通过。

收到上述确认后才插入REJECTED样本。轮询n164返回pendingMail=0、sendFailure=1；用户回复“又没注意到”。发送失败系统显示仍未确认，不记失败或通过，也不自动再次触发。下一次只需重测发送失败。

自有Chrome/BSK会话ptch已退出账号并关闭；临时成员、角色、偏好、邮件、副本、待处理及失败记录和凭据已清理，158表摘要最终仅rateLimit变化。真实发信继续关闭，无发布变化。M10保持待验收，计数1/15/13不变。

第二轮回执：`.scratch/codex-notification-m10-r2-baseline.json`、`pending-delivery.json`、`poll164.json`、`verification.json`、`cleanup.json`和`digest-before/after.json`（文件均使用codex-notification-m10-r2-前缀）。应用请求d0b50162ec951:n113/n149/n164的响应分别记录基线、待处理单独事件及确认后失败单独事件。page.png是应用页面，不是系统通知截图。

下文为第一轮历史结果，不覆盖上述待处理已确认的最新状态。

用户后续回复“我没注意到”。两类系统显示因此仍未证实，不等于明确没弹出或功能失败；不按超时默认通过。原样本和会话已清理。本次不自动重发；下一次在用户准备观察时分开触发两类，逐条确认。

本轮按用户要求，用实际预览应用及本地测试数据补两类通知。没有真实发信、邮箱供应商调用、原站访问或浏览器权限变更。系统弹窗仍待用户确认，不能仅凭接口响应记为已验收。

## 已验证

自有普通成员仅有mail.read own。该成员desktopPendingMailNotifications、desktopSendFailureNotifications开启，新邮件桌面通知关闭；其他成员、角色及全局策略不变。Chrome localhost:3200已允许通知。

实际登录接口HTTP200，登录页未自动完成跳转；通过正常浏览器导航进入/okki-test/mail后取得应用观察器基线。本轮没有修改登录代码，不声称自动跳转通过。

应用首次mailSettings.desktopNotifications响应HTTP200：pendingMail和sendFailure均为空，newMail为null。随后插入一条可读INBOUND本地副本及NEEDS_REPLY工作记录，另插入一条本人REJECTED发送记录，snapshot明确为本地样本，未调用投递入口或SMTP。

约30秒后的正常轮询HTTP200，pendingMail仅返回拥有的threadID及时间，sendFailure仅返回拥有的rejectedID及时间；不存在额外新邮件通知。下一轮HTTP200，两类items均空，游标推进正常。实际邮件页显示收件箱1、待回复1及测试主题。

已经向用户询问是否看到“AIcrm · 待处理邮件 (1)”和“AIcrm · 发送失败 (1)”两条系统通知；截至记录时尚未收到回复。应用接口链路已验证，系统显示保持待确认。不能从上轮新邮件弹窗通过推断本轮两类均通过，也不把本地REJECTED样本称为真实供应商拒绝。

## 回执

- `.scratch/codex-notification-m10-baseline.json`：d44315c0a9851:n112，双空基线。
- `.scratch/codex-notification-m10-arrival.json`：本地插入时间及拥有消息ID。
- `.scratch/codex-notification-m10-delivery.json`：n149，两类各1条事件。
- `.scratch/codex-notification-m10-after-delivery.json`：n157，后续双空响应。
- `.scratch/codex-notification-m10-final-requests.json`：实际应用正常轮询。
- `.scratch/codex-notification-m10-page.json`及page.png：邮件页状态，不是系统通知截图。
- `.scratch/codex-notification-m10-verification.json`：接口分支和清理通过，userConfirmedSystemNotifications=null、overallAccepted=false。

## 清理与下一步

临时成员已退出，自有BSK jjgn会话已关闭，failed/return_failures为空；拥有成员、角色、个人偏好、消息、会话、副本、mailWork、emailSendAttempt和凭据已清理。158表摘要最终仅rateLimit变化，原有任务及三条无主联系人保持不变。未创建临时库，55441服务保留。

没有生产代码、迁移、环境变量、构建或重启。预览仍为signin-gate版本；真实发信、自动同步、后台Agent继续关闭。M10仍待验收；29项保持1已关闭、15本地已验收但原站证据不可得、13待验收。

下一步等待用户对两条系统通知分别确认；若只看到其中一条，只推进对应分支。两类都确认后可完成M10本地验收，原站隐藏页策略仍不可得，不整项关闭为源站一致。
