# 第五批发布及页面验收（2026-10-13 Codex）

接手 Claude 已开发但未发布的三项：M5 收发件人姓名匹配、M6 邮件日期分组、C6 按用户及视图保存列显隐和排序。两个所需迁移已部署，预览已发布。29 项计数保持 **1 已关闭、14 本地已验收但源站证据不可得、14 待验收**，另列 M2c/C1 两项源行为未知。

## 接手修复

共享 HTTP 测试夹具漏注册 CustomerBulkFollowUpService，已在 apps/api/test/support/customer-schedules-http.ts 注册；跟进退出 HTTP 112、日程 HTTP 66 断言通过。日程仅复跑现有回归，没有开发日程模块。

实际页面验收又发现两处问题，已修复并发布：

- companies.saveListPreference 原本被通用路由权限映射为客户编辑，导致只读成员无法保存自己的偏好。两个偏好接口改为要求 company.read，数据库范围限定本人的 CustomerListPreference 和 CustomerSegment，禁止该路径写客群。真实登录 HTTP 覆盖只读成员保存、未登录、版本冲突、他人隔离及撤权不写，共 75 断言通过。
- 保存排序时分开清 URL 的 sort/dir，再调用分页 setter，旧 dir=asc 被重新写回，覆盖数据库排序方向。改为一次 useQueryStates 更新同时清 sort/dir 并重置 page；列显隐清除对应 hide。保留 URL 明确输入优先规则，没有 useEffect。

## 三项本地结果

| 项目 | 已验证 | 本轮剩余边界 |
| --- | --- | --- |
| M5 姓名匹配 | 地址仍按整词；fromName 与 To/CC 的 recipientNames 支持不区分大小写及部分匹配，Bcc 不含；LIKE %/_ 转义。ICU 隔离库 22 断言。生产页面大写 YULIA 命中、anna 收件人命中、Hidden Partner 密送姓名不命中、% 字面不误命中，4 项通过 | 原站地址词中命中原因、其他条件、混合会话和日期时区仍待对照；非 ASCII 大小写依赖库区域设置，C 区域只折叠 ASCII |
| M6 日期分组 | 生产页面今天/昨天/本月/2026年09月四组各 1 个会话，4 项通过；浏览器 America/Los_Angeles。按本地会话数量显示，不将会话计数称作封数 | 原站单封 vs 本地会话仍有区别；合并/跨页会话边界和原站服务端日期时区未全面对照，自动标签算法仍不可见 |
| C6 视图偏好 | 我的客户列及排序刷新保留、团队独立且刷新保留、切回我的恢复、本人客群独立列、URL 覆盖不改存储、修改保存并清对应 URL，6 项通过；服务 SQL 15 断言，HTTP 75 断言 | 列顺序不可配置，公海列表未接视图偏好；原站 200 批量上限及完整权限/偏好语义仍缺证；我的关注未单独做生产页面操作 |

生产页面共 14 项检查通过，使用临时拥有成员与合成邮件，未发送、未点邮件正文、未打开客户详情。测试浏览器脚本的并发冲突及“创建日期/创建时间”断言错误已修正并重跑；原回执保留，不归为产品故障。两处实际产品失败有独立前后回执，不能混淆。

本次独立库最终回归五套共 290 断言，0 失败：跟进退出 112、日程 66、真实偏好权限 HTTP 75、姓名 22、视图偏好 15。Claude 交接中的其余 10 套回归仍为上批记录，未冒充本轮全量重跑。API/app 类型检查、涉及文件 Biome 和最终构建通过。

## 迁移和发布

部署前确认只有 20261014020000_mail_recipient_names 与 20261014030000_customer_list_preferences 待应用，完成备份后 migrate deploy、schema diff 均 0。159 张原表摘要一致，emailMessage 新派生列从原 recipients 回填，新增 customerListPreference 表初始为空。实际 159 原表数覆盖交接脚本说明中的旧 158 数字。

迁移回执：.scratch/claude-batch5-migration-deployment.json；备份路径及 SHA 在其中。部署前新代码依赖缺失列/表的问题已解除，可以按正常流程重启 API。

最终发布 .next-codex-batch5-url-20261013，BUILD_ID npGWe4WoPAq8BEnEmeHJa；1342 个源码文件构建前后摘要一致，拥有守护进程及服务已重启。中间构建已被最终构建替代。

最终健康 40 请求、0 失败；.scratch/codex-batch5-health-final.json。第一次健康检查发生在启动就绪前，40 请求暂不可用，回执 .scratch/codex-batch5-health-initial.json 保留，不能声称所有探测均成功。

## 清理与证据

临时拥有成员、客户、客群、邮箱、邮件、副本、标签和列偏好均已清理，原业务表前后摘要核对通过，只允许登录 rateLimit 变化（session/verification 按原脚本排除）。55441 服务和既有 3 条无主联系人保留。BSK 拥有会话停止；原站没有本轮操作。原站详情会自动写 AI 任务、排序和列设置会写偏好，后续不再按只读控件使用。

- 页面：.scratch/codex-batch5-20261013/mail-browser-final.json、customer-browser-final.json；逐次原生操作与 SQL 回执在同目录。
- 测试：.scratch/codex-b5-customer-following-exit-owned-http-result.json、codex-b5-customer-schedules-owned-http-result.json、codex-b5-preference-http-formatted-final-result.json、codex-b5-name-search-final-result.json、codex-b5-list-preferences-final-result.json；每个库 cleanupVerified=true，模型差异 0。
- 清理：.scratch/codex-batch5-mail-owned-cleanup.json、codex-batch5-preview-digest-cleanup-result.json。
- 最终源码和临时库复核：.scratch/codex-batch5-final-audit.json。

统计、产品、交易、AI 背调和计划日程不开发；真实发信、自动同步、后台 Agent 和系统通知权限保持关闭或原设置。没有提交，没有清理此前工作区改动。
