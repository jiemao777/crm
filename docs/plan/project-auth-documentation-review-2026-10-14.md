# README / SECURITY 权限说明核对（2026-10-14）

本轮只修改文档，没有运行认证、修改角色或开启任何集成。采用本地源码，不访问原站、供应商、数据库或部署。

| 修正 | 本地依据 |
| --- | --- |
| Google-only改为密码账户、可选Google与配置SSO；禁止公开密码注册 | packages/auth/src/auth.ts的emailAndPassword、socialProviders和sso插件 |
| ALLOWED_SIGN_IN是新用户准入，不是全部授权/全会话撤销 | auth.ts user.create.before；workspace.ts域名/地址/子域解析；session.create.before另核对停用账号及工作区 |
| 实际存在工作区及owner/admin/member角色 | packages/auth/src/organization.ts；packages/db/src/workspace.ts固定WORKSPACE_ID；crm/access.ts成员/停用校验 |
| 有细粒度策略、资源和部门范围；关闭/缺策略存在兼容行为 | AccessService.effective与requestContext、AuthMiddleware及access-database；不承诺关闭策略仍具有同样限制 |
| 管理角色不自动等于所有邮箱读写 | AccessService给管理角色mail own默认范围；mail-account-access.ts单独验证所有权、委托、下载/发送及已验证别名 |
| 固定工作区不证明多租户隔离 | WORKSPACE_ID固定与工作区成员记录；不添加未经验证的隔离保证 |
| Google范围与邮箱/研究能力分开 | auth.ts、scopes.ts、Agent capabilities、独立mail-account连接；未声称无可选key就零网络 |
| internal/sync/google有GET/POST，均共享Bearer secret守卫 | google/sync.controller.ts；不把匿名会话cron路由说成用户会话授权 |
| Cookie依URL/环境；会话缓存与部分新鲜校验边界 | packages/auth/src/cookies.ts；auth.ts session.cookieCache；AuthMiddleware selected routes |

修改README概览、技术栈、架构决策、Google说明、allow-list及dev:session段落；SECURITY保留漏洞报告、运维者数据访问与支持版本，重写过期权限/集成/会话说明。没有把技术描述改成“所有路径安全”，秘密轮换实际表现仍需目标环境验证。

全项目盘点O03更新为本次文档任务已实现，后续新代码变动应同步说明；不代表SSO/日历/Agent真实联调已验，也不减少客户邮件9项。本轮无需跑业务测试，执行文档旧措辞/链接、源码摘要与关闭开关核验。
