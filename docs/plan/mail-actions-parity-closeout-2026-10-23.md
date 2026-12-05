# 邮件固定、成员分发和待处理快捷时间验收

日期：2026-10-23。原站：已登录的 crm.xiaoman.cn；本地：127.0.0.1:3200/ingcho/mail。修改仅在本地预览，当前构建为 `.next-mail-actions-20261023-r4`，BUILD_ID `5lwclXAg9HQQaLBxloXSQ`。

## 原站实际观察

- 固定：详情图钉由灰色斜图标变为蓝色实心，列表同步显示蓝色图钉；返回、刷新后未观察到重排。已取消本次原站固定。
- 分发：昵称/邮箱搜索、我的企业与部门树、多选复选框、父级混合状态、跨搜索保留选择；未绑定邮箱账号被过滤。原站只选择后取消，没有向真实成员确认分发。
- 待处理：今天稍晚 16:00、明天 08:00、本周五 08:00、本周六 08:00、下周一 08:00、自定义日期/时间。当前已过期的今天和本周五选项不可选。实际保存过“明天”，详情显示橙色时间；随后在原站待处理列表标记为已完成，尚未到期列表已为空。该操作留下原站已完成历史，不能表述为原站完全未变更。

## 本地逐项验收

| 项目 | 实际执行与结果 |
| --- | --- |
| 固定 | 用合成测试邮件点击固定，详情和列表各出现蓝色图钉；刷新保留；列表取消后刷新消失。SQL 确认 pinned 从 true 恢复 false，已读/星标语义独立。 |
| 分发选人 | 部门展开、成员多选、搜索 B 时保留 A、清空搜索、部门全选、取消后重开清空选择，均已实际点击。未绑定邮箱的第三位临时成员不出现。 |
| 分发保存 | 两位临时成员各生成一条分发记录及收件副本；重开显示已分发且不可重复选择。取消窗口时没有产生记录。 |
| 接收方 | 使用独立 localhost 登录会话，收件箱显示 1 封未读邮件；打开后可见正文及附件，附件下载文本核对成功；同线程历史邮件不可见，固定标记不继承。第二位成员副本保持未读，SQL 已核对。 |
| 快捷时间 | 明天、本周末、下周均实际保存；已过期的今天稍晚、本周稍晚禁用，与原站一致。 |
| 自定义时间 | 过去日期被拒绝；2026-10-25 19:15（Asia/Shanghai）保存为 2026-10-25T11:15:00Z；刷新后日期、时间及详情标记一致；取消后标记消失，snoozedUntil=null，followUpAt 保持 null。 |
| 窄屏 | 390px 视口无页面横向溢出；分发窗口宽 358px、左右各 16px；时间菜单宽 312px，日期/时间及确认按钮可见。临时视口设置已清除。 |

真实点击发现并修复了受限数据库 upsert 拒绝固定、成员邮箱被个人范围过滤、自定义日期输入回退三个问题。回归测试改为走与真实请求相同的 scopedDatabase 和 AccessContext，避免仅用裸服务测试得出通过结论。

## 验证和清理

- 请求权限路径集成测试 4 通过、33 断言；快捷时间与夏令时测试 2 通过、5 断言；API TypeScript 检查与最终 Next.js production build 通过。
- 本轮集成测试使用 55441 随机独立数据库，每次均删除且验证不存在。全仓关系元数据测试仍因既有其他模型条目缺失而失败；本轮新增 MailDistribution 及 EmailMessage.distributions 已补入。预览与完整 schema 的既有 editable 列差异未在本轮迁移。
- 临时邮件、附件、3 个临时成员、角色、部门及相关分发数据已清理并核验，下载的测试附件已移除。用户原有 Derek 邮件页面已恢复。
- 根 .env 哈希未变；发信、发送队列、自动同步、后台 Agent 开关仍全部关闭。没有新增外部连接或实际 SMTP 发信。

## 明确边界

成员分发实现为本地收件箱可读副本，弹窗明确标注。没有通过向真实原站成员发送来推断其运输机制，也不声称已完成外部邮箱投递验收。待处理沿用现有线程级 MailWork 权限、版本和队列，没有把整个待处理模块替换为原站的三页签模型。不是整个邮件模块全面一致的结论。

证据目录：`C:/Users/Chen/.codex/visualizations/2026/10/22/01a16477-6e7d-79a0-8019-d46043742f4f`。

关键文件：`mail-actions-original-pending.png`、`mail-actions-original-distribution.png`、`mail-actions-local-pinned.png`、`mail-actions-local-distributed.png`、`mail-actions-local-recipient.png`、`mail-actions-local-custom-verified.png`、`mail-actions-local-mobile.png`、`mail-actions-final.png`、`mail-actions-cleanup.json`、`actions-build-r4/main-build.json`。测试日志和结果：`.scratch/mail-actions-final.log`、`.scratch/mail-actions-final-result.json`。
