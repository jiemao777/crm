## Windows 本机固定工作区

> 2026-12-02 22:01（洛杉矶时间），本机 Pangoo 3300／3301 的 AI 助手从 eve 0.29.4 升级到 1.6.1，前端构建为 `.next-pangoo-eve-upgrade-20261202`（`ByYrbBKCrdSONKkiq60cy`）。前端从 `.scratch/pangoo-eve-upgrade-20261202/pangoo` 的发布源码构建，只替换了助手相关的 6 个文件，没有带入 `F:\AIcrm` 中尚未发布的前端功能。Agent 改用新会话事件格式。0.29.4 时的旧对话只能查看，继续提问需要新开对话；原工作流目录已改名保存为 `.pi-runtime/agent-pangoo-3300/.eve-0.29.4-before-eve-upgrade`。22:10，本机 Ingcho 3201／3001 也升级到 eve 1.6.1，前端构建为 `.next-ingcho-eve-upgrade-20261202`（`U0ZZ_vqdbi-kTShX3DXG1`），从 `.scratch/ingcho-eve-upgrade-20261202/ingcho` 的发布源码构建，同样只替换助手相关文件。Ingcho Agent 的源码副本已刷新并重新构建，旧的源码、`.output`、`.eve`、`isolation.json` 和运行配置保存在 `.pi-runtime/agent-mail-translation-20261024/eve-0.29.4-before-eve-upgrade`，0.29.4 依赖仍保留在同目录的 `node_modules-eve-0.29.4`。Ingcho 回退运行 `pwsh -File .scratch/ingcho-eve-upgrade-20261202/cutover.ps1 -Step rollback`，只回退 Ingcho，不影响 Pangoo。隔离验证见 `F:\AIcrm-eve-upgrade` 下的两份验证报告。Pangoo 回退运行 `pwsh -File .scratch/pangoo-eve-upgrade-20261202/cutover.ps1 -Step rollback`，会恢复源码、依赖、前端构建和 Agent 工作流目录；Ingcho 已升级时须先回退 Ingcho。

> 2026-12-01 17:43（洛杉矶时间），办公室 Ubuntu 已切换到 `workspace-sync-20261201-r1`，与本机 Pangoo 的功能版本对齐。正式库 `crm_pangoo` 已完成 244 项迁移。数据库副本通过登录验收，正式入口通过 7 项 HTTPS 检查，应用、API、助手和网关服务均正常。发布前的正式库备份位于 `/opt/aicrm-pangoo/backups/before-workspace-sync-20261201-r1/`。[Ubuntu 正式发布记录](../.scratch/workspace-sync-20261201-r1/ubuntu-live.json)

> 2026-12-01，本机 Pangoo 和 Ingcho 已发布 AI 邮件解读历史、待处理邮件按邮箱筛选、收件箱自动刷新、工作台汇率高亮与报价金额校验。两边已补齐邮件解读历史表。Pangoo 的运营管理员可在「运营动态」和「效率新版」间切换。Double G 报价模板归 Ingcho。两套 Pangoo 共用功能版本，各自沿用运行配置、数据库和业务文件。[Pangoo 本机发布记录](../.scratch/workspace-sync-20261201-r1/pangoo-deploy-receipt.json) · [Ingcho 本机发布记录](../.scratch/workspace-sync-20261201-r1/ingcho-live.json)

> 2026-12-01 09:02（洛杉矶时间），Ingcho 3201 已启用收件箱自动更新，构建为 `.next-ingcho-inbox-auto-20261201`（`zZcvGVlJDHQnDwInFu6hI`）。打开收件箱时每 15 秒更新邮件列表和计数，切回浏览器标签页或前台收信成功后立即重新读取。[发布记录](../.scratch/ingcho-inbox-refresh-20261201/release.json)

> 2026-12-01 08:41（洛杉矶时间），Ingcho 3201 已启用 Double G 报价单模板，构建为 `.next-ingcho-quotation-templates-20261201-r2`（`YsrZoHrJr3Tz9OBc9pJMj`）。此版通过前端服务的已登录兼容路由调用模板目录和导出服务。3001、Agent 和数据库沿用原运行版本。当前 supervisor 启动时使用的 `.next-ingcho-inquiry-followups-20261201` 目录链接也指向 r2，原目录保存在相邻的 `.next-ingcho-inquiry-followups-20261201-before-quote-templates`。Chrome 实际下载验收为一页 A4、USD 280，含产品图。[切换记录](../.scratch/ingcho-quote-templates-20261201/release-r2.json)

> 2026-12-01 03:29（洛杉矶时间），本机 Pangoo 3300／3301 与 Ingcho 3201／3001 已发布官网询盘后续改进。Pangoo 构建为 `Vu_fWGbXnn5vpBtIfFcFy`，Ingcho 构建为 `qyQ5jn8t0FzQfTnmcJ0pR`。两个工作库分别备份并校验归档后，应用外部回复和超时提醒两项迁移，各有 243 项已完成迁移。新构建资源、登录入口和 API 健康检查返回 200，旧构建资源返回 404。隔离库通过 21 项询盘测试、37 项邮件同步回归和 API 类型检查，导航 16 项测试通过。浏览器验证了登录、铃铛打开询盘、已读、权限和搜索筛选。Pangoo 识别规则已配置，Ingcho 进入工作台可看到未设置提示。办公室 Ubuntu 继续使用先前版本，待单独授权后发布。[Pangoo 发布验收](../.scratch/website-inquiry-followups-20261201/pangoo-live-verification.json) · [Ingcho 发布验收](../.scratch/website-inquiry-followups-20261201/ingcho-live-verification.json) · [浏览器验收](../.scratch/website-inquiry-followups-20261201/browser-verification.json)

> 办公室 Ubuntu `192.168.0.222:3300` 已发布官网询盘管理，版本 `website-inquiry-20261201-r1`，构建 `icn_YqE-13jPwjti_vG__`。正式库 `crm_pangoo` 共完成 241 项迁移，导入 1,094 条历史询盘和 1,638 条审计记录。验收时待分配 556 条、待首响 101 条、已回复 437 条。现有发布保留在 `quote-20261130-r1`。本次按要求未创建 Ubuntu 备份；服务器尚未绑定 Peter 的邮箱。[发布回执](../.scratch/website-inquiry-sync-20261201/ubuntu-deploy-receipt.json)

> 本机 Ingcho 3201 已上线官网询盘工作台，构建为 `18Y01HJL32FC73IB-royk`，工作库已应用至 `20261201010000_website_inquiries`。工作台按 Ingcho 自己的权限开放。验收时四个状态均为 0 条，官网表单捕获规则尚未设置。[Ingcho 发布记录](../.scratch/website-inquiry-sync-20261201/ingcho-deploy-receipt.json)

> 本机 Pangoo 3300 的官网询盘管理已部署，构建为 `EYfOU6zrt5se3mdtW2Kaw`。工作库 `crm_pangoo_3300_current_20261125` 已应用 `20261201010000_website_inquiries`，共 241 项成功迁移。Peter 可从「邮件 → 询盘管理」进入。API 3301 开启正常自动收信，本机发信和发送队列沿用关闭设置。[本机发布记录](../.scratch/website-inquiry-20261201/pangoo-deploy-receipt.json)

> 2026-11-27，Windows 本机 Pangoo 3300 使用构建 `jSpFeTq4tfeVfHvVRKQmj`，Ingcho 3201 已用相同应用源码和自己的品牌、API 配置发布构建 `UOL2P0sHIM2pe0EZe8izK`。两库各完成 234 项迁移。Ingcho 成员的外网访问字段初始均为关闭。已核验工作区标识、构建清单、会话接口、API 健康及 Ingcho 发布前后的业务记录数。Ingcho 应用可通过 `.scratch/local-workspace-parity-20261127/cutover-ingcho.ps1 -Step rollback` 回退。[本地发布验收](../.scratch/local-workspace-parity-20261127/verified.json)

> 上海时间 2026-11-27 10:33，Ubuntu 的 [Pangoo 工作区](https://192.168.0.111:3300/pangoo) 已发布本地 3300 对应的 Linux 构建 `8CUw1k-6N-A638zz6ZSrU`。正式库 `crm_pangoo` 已完成 233 项迁移。此次一次性合并新增 13,835 条记录、更新 847 条，保留原有记录，并校验 2,834 条请款合同关联和 2,792 个文件。Ubuntu API 使用 `/opt/aicrm-pangoo/data/product-images` 读取产品图片。Ubuntu 原库备份位于 `/opt/aicrm-pangoo/backups/before-workbench-20261127-r1/prestage.dump`。同目录的 `run.sh rollback` 回退应用版本，已入库的业务记录和附件仍保留。[数据验收](../.scratch/pangoo-ubuntu-workbench-20261127/business-verified.json) · [局域网访问验收](../.scratch/pangoo-ubuntu-workbench-20261127/lan-verified.json) · [EasyTier 方案](plan/pangoo-ubuntu-easytier.md)

| 工作区 | 日常入口 | API 端口 | 当前工作库 |
| --- | --- | --- | --- |
| Pangoo | [打开 Pangoo](http://localhost:3300/pangoo) | 3301 | `crm_pangoo_3300_current_20261125` |
| Ingcho | [打开 Ingcho](http://localhost:3201/ingcho) | 3001 | `crm_ingcho_preview_view_86b1264bc6b281e0` |

在 Windows 仓库根目录运行 `bun run test:crm-assistant --target pangoo-local` 或 `bun run test:crm-assistant --target pangoo-ubuntu` 可执行完整的 Pangoo 页面回归。Ubuntu 的发布和回归目标是 `https://192.168.0.222:3300/pangoo`。回归前先建立到 `192.168.0.222` 上 PostgreSQL 的 SSH 隧道，在当前进程的 `DATABASE_URL` 中指定 `127.0.0.1` 上的隧道端口和数据库 `crm_pangoo`，并信任办公室 HTTPS 证书。首次运行在测试专用 Chrome 窗口正常登录，后续复用登录状态；已有专用配置目录可用 `--profile <目录>` 指定。

在服务端关闭发信时，回归仅在测试页面模拟发信能力。客户详情辅助回复、邮件侧栏辅助回复和邮件创作都会打开「发送前确认」，核对收发件人和主题，点「取消」并检查是否返回编辑器。完整回归默认包含这三项。在上述命令后加 `--send-reviews-only` 可单独复跑同一组三项页面检查。测试按本轮标识清理临时客户、邮件和草稿，再比对业务快照。

本机任务以工作区名称指定目标时，Pangoo 默认使用 3300，Ingcho 默认使用 3201。两个工作区都可以在「外观与配色」中切换「效率新版」和「经典原版」，继续使用各自的登录会话、API 和数据。Pangoo 的 3310 实例单独连接 `crm_pangoo_dealb_20261110`，历史发布记录中的 3310 指该实例。[Pangoo 3300 接入记录](../.scratch/pangoo-3300-api-cutover-20261125/receipt.json) · [Ingcho 3201 发布回执](../.scratch/ingcho-3201-feature-parity-20261126/ingcho-deploy-receipt.json)

> 2026-11-27 00:48（上海时间），本机 Pangoo 3300 和 Ingcho 3201 已发布工作台后续改进。两边继续使用各自的工作库，各有 233 项已完成迁移。发布后核验了新旧构建清单、登录页、会话接口和 API 健康状态。回退可运行 `.scratch/workbench-followups-20261126/cutover-pangoo.ps1 -Step rollback` 或同目录的 `cutover-ingcho.ps1 -Step rollback`。[Pangoo 回执](../.scratch/workbench-followups-20261126/pangoo-deploy-receipt.json) · [Ingcho 回执](../.scratch/workbench-followups-20261126/ingcho-deploy-receipt.json)

> 2026-11-26 07:53（洛杉矶时间），Pangoo 3300／3301 切到 `.next-pangoo-workbench-fixes-20261126`（`OSGbv07TMOy-BJul3q23B`），Ingcho 3201／3001 切到 `.next-ingcho-workbench-fixes-20261126`（`1eLgK4qZriXxXm-La3Raa`），两边 API 从当前源码重启。工作台「本月已回款」、过期期次和团队报告「本月」改按上海业务日历；切到「全部」时指标卡标明「我的／团队」；`dashboard.summary` 不再计算已隐藏的商机统计；任务行不再链接商机；去掉重复数字与轮询加密。无迁移（两边 233 项），根 `.env` 未变，3310／3311 未动。回退分别运行 `.scratch/workbench-fixes-20261126/cutover-pangoo.ps1 -Step rollback` 与同目录 `cutover-ingcho.ps1 -Step rollback`（仅回退前端）。 [Pangoo 回执](../.scratch/workbench-fixes-20261126/pangoo-deploy-receipt.json) · [Ingcho 回执](../.scratch/workbench-fixes-20261126/ingcho-deploy-receipt.json)

> 2026-11-25（洛杉矶时间）按用户决定，Ingcho 以后只在本机运行（3201／3001）。Ubuntu 上的 Ingcho（`https://192.168.0.111:3200/ingcho`，`/opt/aicrm`）已停止并取消开机自启（`aicrm-proxy`、`aicrm-app`、`aicrm-api`、`aicrm-agent`），不再收信、发信或运行 Agent。数据库容器 `aicrm-postgres`、代码、附件和备份均保留，未删除。Ubuntu Pangoo 3300 不受影响，停用后核验仍为 200。恢复运行 `sudo systemctl enable --now aicrm-agent aicrm-api aicrm-app aicrm-proxy`。

> 2026-11-25 05:15（洛杉矶时间），Ubuntu Pangoo（`https://192.168.0.111:3300/pangoo`）从 M28 `/opt/aicrm-pangoo/releases/m28-20261124-r1`（`Ip0d01KjKbPaHwtatJMwE`）切到 `/opt/aicrm-pangoo/releases/hide-deals-20261125-r1`（`KNnCPS-2w12vm-3PJGLZd`），内容与本机 3310 的工作台按订单统计及隐藏商机两次发布一致（相对 M28 只差 22 个文件）。无迁移（服务器库仍 230 项），根配置原样复制，四项开关仍关闭。服务器上 Linux 构建和临时库试启动通过后才切换；切换后从本机 HTTPS 核验新构建 200、旧构建 404、登录页与会话 200，Ubuntu Ingcho 3200 未变。回退在服务器运行 `bash /opt/aicrm-pangoo/backups/before-hide-deals-20261125-r1/run.sh rollback`，切回 M28。 [本机核验](../.scratch/pangoo-ubuntu-hide-deals-20261125/lan-verification.json)

> 2026-11-25 04:56（洛杉矶时间），本机 Ingcho 3201 和 Pangoo 3310 已切换到 `.next-mail-customer-source-20261125`（`rpvCszY1aIF2n7yPXQtfk`）。邮件里的「AI 新建客户」按时间顺序优先使用当前客户来信，并从回复中提取与客户邮箱匹配的原始询盘。Ingcho 实测原始询盘的姓名、手机号和正文进入识别文本，Pangoo 邮件页载入正常。两边登录、会话接口和 API 健康检查通过，数据库均为 230 项已完成迁移。回退到上一构建可分别运行发布目录中的 `cutover-ingcho.ps1 -Step rollback` 和 `cutover.ps1 -Step rollback`。 [Ingcho 发布回执](../.scratch/mail-customer-source-release-20261125/ingcho-deploy-receipt.json) · [Pangoo 发布回执](../.scratch/mail-customer-source-release-20261125/deploy-receipt.json)

> 2026-11-25 02:34（洛杉矶时间），Pangoo 3310／3311 与 Ingcho 3201／3001 切到 `.next-hide-deals-20261125`（`wSx_8HhOyf5SAYOtB3VFm`），只改前端。继续按原站隐藏商机：客户详情页签改为「交易」并去掉进行中询盘金额／数量／预计成交和商机列表，客户订单表去掉关联商机列、订单链接统一到订单详情；联系人详情去掉商机页签；客户列表去掉进行中询盘列；订单列表点击统一进入订单详情，订单名称不再标「询盘名称」，订单详情抬头不显示询盘号；顶栏搜索与新建菜单去掉商机；写跟进去掉关联商机；邮件侧栏去掉创建／关联询盘。无迁移（230 项），两边切换后 Zoho 已同步且无错误，3312／3313 与根 `.env` 未变。回退分别运行 `.scratch/hide-deals-release-20261125/cutover.ps1 -Step rollback` 与同目录 `cutover-ingcho.ps1 -Step rollback`，恢复 `.next-workbench-orders-20261125`。 [Pangoo 回执](../.scratch/hide-deals-release-20261125/deploy-receipt.json) · [Ingcho 回执](../.scratch/hide-deals-release-20261125/ingcho-deploy-receipt.json)

> 2026-11-25 02:16（洛杉矶时间），Pangoo 3310／3311 切到 `.next-workbench-orders-20261125`（`u5v0ykqeYJC2RKmLzYeWn`），3311 与 Agent 从当前源码重启。按原站隐藏「交易 → 商机」入口；工作台重点客户改按进行中销售订单（未完成、未作废、不含孚盟历史）统计；去掉按商机统计的业绩概览、趋势、按阶段、进行中询盘卡片及最近动态询盘列；团队报告「新询盘」换成「新建客户」「新建跟进」。商机数据与 `/deals` 路由保留。无迁移（230 项），Ingcho、3312／3313 与根 `.env` 未变，切换后 Zoho 已同步且无错误。回退运行 `pwsh -File .scratch/workbench-orders-release-20261125/cutover.ps1 -Step rollback`，恢复 `.next-m28-remediation-20261124`。 [切换回执](../.scratch/workbench-orders-release-20261125/deploy-receipt.json)。02:19 Ingcho 3201／3001 切到同一构建，supervisor 重启 API 与 Agent，迁移仍 230 项，Pangoo 与预览未变，Zoho 切换后已同步且无错误；回退运行同目录 `cutover-ingcho.ps1 -Step rollback`。 [Ingcho 回执](../.scratch/workbench-orders-release-20261125/ingcho-deploy-receipt.json)

> 2026-11-24 17:03（洛杉矶时间），Pangoo 3310／3311 和 Ingcho 3201／3001 已发布 M28 修复构建 `.next-m28-remediation-20261124`（`OFu5JOOGBHjdGG9XCtyVd`）。新建请款和销售订单默认上海日期。两边新构建、登录、认证、API 健康、表单资源和 Zoho 定时同步均通过发布后核验。正式库各 230 项已完成迁移，本次无数据库迁移或验证写入。前端回退运行 `pwsh -File .scratch/m28-remediation-release-20261124/cutover.ps1 -Step rollback`，恢复 `.next-payment-request-lookups-20261124` 并保留兼容的 API 修复。[切换回执](../.scratch/m28-remediation-release-20261124/deploy-receipt.json) · [正式核验](../.scratch/m28-remediation-release-20261124/live-verification.json) · [隔离复验](../.scratch/fumeng-merge/M28-all-fixes-20261124/report.md)

> 2026-11-24 04:15（洛杉矶时间），Pangoo 3310／3311 与 Ingcho 3201／3001 已发布请款单构建 `.next-payment-request-lookups-20261124`（`-0LtoGyfqgn3iwje8NTTG`）。两边 API 均从当前源码重启。新建请款支持收款单位模糊搜索、统一的合同多选入口，并在审批资格允许时默认选中刘欢。两边前端构建、登录、认证和数据库健康检查通过，Zoho 已完成切换后的同步。两个工作库仍各有 230 项迁移。回退前端运行 `pwsh -File .scratch/payment-request-lookups-release-20261124/cutover.ps1 -Step rollback`，恢复上一构建并保留兼容的 API。 [切换回执](../.scratch/payment-request-lookups-release-20261124/deploy-receipt.json) · [上线核验](../.scratch/payment-request-lookups-release-20261124/live-verification.json)

> 2026-11-24 02:24（洛杉矶时间），Pangoo 3310 和 Ingcho 3201／3001 切到请款单新版式构建 `.next-payment-request-layout-20261124-r2`（`5PyiwEDIEzUZVCFO-GyZs`）。新建／编辑请款单分为付款信息、关联单据、申请与审核、备注与附件四张卡片，右侧固定请款摘要和保存、打印按钮。销售订单输入关键词后才显示结果，已关联订单单独列出，日期框内置日历按钮。只改前端，无迁移、无数据写入。新构建 200、旧构建 404、健康检查 200，3311 API、3312／3313 预览和根 `.env` 未变。回退运行 `pwsh -File .scratch/payment-request-layout-20261124/cutover.ps1 -Step rollback`，恢复至 `.next-payment-request-labels-20261124`。 [切换回执](../.scratch/payment-request-layout-20261124/deploy-receipt.json)

> 2026-11-24 02:02（洛杉矶时间），Pangoo 3310／3311 和 Ingcho 3201／3001 均已启用请款单样式构建 `.next-payment-request-labels-20261124`（`mYny-Qtyq3-RmfUlWIrCd`）。字段标签为 14px 中等字重，分组标题深色加粗，未填提示和辅助说明用灰色。新建页分别在 1350px 和 390px 宽度下验收通过。两个正式端口的登录、认证、API 健康及静态样式校验通过，旧构建清单返回 404。两边工作库仍各有 230 项迁移，本次未执行迁移或业务数据写入，3312／3313 与根 `.env` 保持原配置。 回退命令为 `pwsh -File .scratch/payment-request-labels-release-20261124/cutover.ps1 -Step rollback`，恢复至 `.next-system-feedback-20261124`。 [切换回执](../.scratch/payment-request-labels-release-20261124/deploy-receipt.json) · [上线核验](../.scratch/payment-request-labels-release-20261124/live-verification.json) · [构建验收](../.scratch/payment-request-labels-release-20261124/production-build-qa.log)

> 2026-11-24 01:23（洛杉矶时间）Ingcho 3201／3001 与 Pangoo 3310／3311 同步切到 `.next-system-feedback-20261124`（`EmClh403uFtRcK1Nq-c04`），两个工作库（`crm_ingcho_preview_view_86b1264bc6b281e0`、`crm_pangoo_dealb_20261110`）均已应用第 230 项迁移 `20261124010000_system_feedback`（新增 `systemFeedback` 与 `systemFeedbackAttachment` 表，未改动现有表），并包含请款单「本人权限可查看本人名下孚盟历史」修复。顶栏新增「反馈」入口（支持 Ctrl+V 粘贴或上传截图、查看个人反馈进度；仅工作区 `owner` Peter 可查看与管理全部反馈），并与顶栏「消息」铃铛联动未读提醒。两边新构建 200、旧构建 404、健康检查 200。回退前端：将 `.scratch/ingcho-local-runtime.json` 及 Pangoo 启动器的构建目录改回 `.next-mail-quote-format-20261124-r4` 后重启即可，第 230 项迁移向后兼容可保留。

> 2026-11-23 22:55（洛杉矶时间）Ingcho 3201／3001 切到 `.next-mail-quote-format-20261124-r4`（`02XOLmasrqKI_J4Hnvy27`），API 从当前源码重启。邮件版式按 OKKI 原站：回复引文不缩进，以「------------------ Original ------------------」分隔线加整行灰底头开头，内层引用保留 6px 细线缩进；编辑器与发出邮件段距为 0，空行即空段落，纯文本粘贴逐行成段并保留单个空行。回退：`.scratch/ingcho-local-runtime.json` 的 `appBuildDir` 改回 `-r3`（备份 `.scratch/ingcho-local-runtime.before-mail-original-layout.json`）后重启 supervisor。2026-11-23 23:05（洛杉矶时间）Pangoo 3310／3311 经 `.scratch/fumeng-merge/M27-mail-original-layout/cutover.ps1` 切到同一 r4，3311 与 Agent 从当前源码重启，无数据写入；r4 200、r3 404，健康检查通过，Zoho 07:04:30 UTC 完成同步且无错误，3312／3313 预览与根 `.env` 未变。Pangoo 回退先运行该脚本 `-Step rollback-check` 再 `-Step rollback`。 [切换回执](../.scratch/fumeng-merge/M27-mail-original-layout/after/cutover-runtime.json)

> 2026-11-23 22:06（洛杉矶时间）Pangoo 3310／3311 切到与 Ingcho 相同的 `.next-mail-quote-format-20261124-r3`（`HCVKdy0V3OMmf7j1gj5HT`），3311 与 Agent 从当前源码重启，含邮件粘贴与回复引文格式修复。无迁移、无数据写入，正式库仍为 229 项。切换后旧构建 404、新构建 200，健康检查通过，Zoho 06:05:46 UTC 完成同步并回到 `IDLE`，3312／3313 预览与根 `.env` 未变。回退前端先运行 `.scratch/fumeng-merge/M26-mail-quote-format/cutover.ps1 -Step rollback-check`，再运行 `-Step rollback`。 [切换回执](../.scratch/fumeng-merge/M26-mail-quote-format/after/cutover-runtime.json)

> 2026-11-23 20:38（洛杉矶时间）Ingcho 3201／3001 切到 `.next-mail-quote-format-20261124-r3`（`HCVKdy0V3OMmf7j1gj5HT`），工作库 `crm_ingcho_preview_view_86b1264bc6b281e0` 从 215 项迁移到 229 项，原业务数据摘要一致，3001 从当前源码重启。该构建含 M23 及邮件格式修复：纯文本粘贴按空行分段并转换列表，回复引文改为灰底「发件人／发送时间／收件人／主题」头（按个人邮箱时区），引文保留颜色并去除空行和排版表格边框。切换前 D 盘备份 `ingcho-pre-M23-20261124014158754.dump` 已在 E 盘恢复并演练迁移。回退前端运行 `.scratch/ingcho-m23-local-20261123/cutover.ps1 -Step rollback`，迁移保留。 [切换回执](../.scratch/ingcho-m23-local-20261123/apply-receipt.json)

> 2026-11-23 15:32（洛杉矶时间）Pangoo 3310／3311 切到 `.next-m23-release-fixes-20261123`（`tJCHUWMycKxybCETrCdEu`），正式库 229 项迁移（新增 `20261123120000_customer_merge_shipment_links`），3311 从当前源码重启。切换前 F 盘全量备份已在 E 盘独立恢复验证，切换后正式对账一致，31/31 健康，Zoho 为 `IDLE`。回退前端先运行 `.scratch/fumeng-merge/M24-m23-cutover/cutover.ps1 -Step rollback-check`，再运行 `-Step rollback`；API 不随之回退，第 229 项迁移可保留。 [切换回执](../.scratch/fumeng-merge/M24-m23-cutover/after/cutover-runtime.json) · [恢复回执](../.scratch/fumeng-merge/M24-m23-cutover/backup/restore-proof.json)

> 2026-11-23（洛杉矶时间）Pangoo 3310 补录供应商系统原生 SU0134 主档与银行账户各 1 条，沿用在 3312 已验收的已归档与非默认口径。采购和请款候选排除该供应商，PN26190 与 FM-PN26190 的内容及状态摘要一致，正式复跑写入 0。写入前 F 盘全量备份在 E 盘独立恢复验证通过，正式库共 228 项迁移。 [正式写入](../.scratch/fumeng-merge/M20-su0134/SU0134-3310-apply.json) · [复跑回执](../.scratch/fumeng-merge/M20-su0134/SU0134-3310-replay.json) · [恢复回执](../.scratch/fumeng-merge/M20-su0134-backup/backup/restore-proof.json)

> 2026-11-23（洛杉矶时间）Pangoo 3310 完成 M4 补录（M19）。3312 接口验收后，正式库补录 16 家历史物流公司、4 位联系人和 203 份销售合同附件，其中 3 份归档至 SC2609004。正式复跑各项写入为 0，已核对存储附件 SHA-256。正式库仍为 228 项已应用迁移。D 盘写入前全量备份在 E 盘独立恢复，记录数、记录 ID、订单和迁移摘要均通过核对。 [写入回执](../.scratch/fumeng-merge/M19-m4-supplement/3310-supplement-apply.json) · [复跑回执](../.scratch/fumeng-merge/M19-m4-supplement/3310-supplement-replay.json) · [恢复回执](../.scratch/fumeng-merge/M19-m4-supplement/backup/restore-proof.json)

> 2026-11-23（洛杉矶时间）Pangoo 3310／3311 切到 `.next-payment-request-form-20261123-r2`（`gT05-3uFiKcqURUgwPQ-c`），正式库 228 项迁移（新增 `20261123110000_payment_request_form_fields`）。新建请款单按原站版式重排，新增收款单位搜索、手写关联合同号、采购人、申请人／审核人、请款单附件和《请款书》打印。附件沿用 `CUSTOMER_DOCUMENT_STORAGE_DIR`，未配置时附件不可用、其他功能照常。切换前 D 盘备份已在 E 盘恢复验证，31/31 健康，Zoho 回到 `IDLE`。如需回退 r4 前端，先运行 `.scratch/fumeng-merge/M11-payment-request-form/cutover.ps1 -Step rollback-check` 获取当前进程和构建回执，再运行同一脚本的 `-Step rollback`。该命令保留 3311 API 和数据库，可保留新增列及表。 [执行记录](../HANDOFF.md)

> 3312 已追加客户合并迁移 `20261123120000_customer_merge_shipment_links`，迁移计数为 229。3310 仍为 228。正式切换在备份及独立恢复验收后先迁移再启用新 API。切换前备份验收以 228 项为基线，切换后的备份回执须记录 229 项。

> 2026-11-22（洛杉矶时间）Pangoo 3310／3311 切到 `.next-order-merchandiser-20261123-r2`（`-iuZJknutDCJ_b789_o9y`），正式库 227 项迁移。销售订单新增跟单员和对应孚盟合同；按 OKKI 原始数据回填 835 张订单的订单日期、业绩归属人、跟单员，并关联 359 张同号同金额的孚盟合同，只填空字段。切换前 D 盘备份已在 E 盘完整恢复验证，31 次健康检查通过，Zoho 自动收信回到 `IDLE`。 [执行与回退](../HANDOFF.md)

> 2026-11-22（洛杉矶时间）Pangoo 3310 补导孚盟历史：按用户确认的客户核对结果新增 845 张历史合同和 15 个历史客户，补导 31 张历史请款和 1,782 条请款订单关联，现有历史合同 1,334 张、请款 3,851 张。只运行导入脚本，未换构建、未停服务，现行业务数据摘要不变。写入前备份 `pangoo-pre-M5r3-20261123015151089.dump` 已在 E 盘完整恢复验证。 [复核与执行记录](../.scratch/fumeng-merge/M5/review/)

> 2026-11-22（洛杉矶时间）Pangoo 3310／3311 已上线 M5 r2＋M6，并完成 M7 总验收。构建 `.next-fumeng-merge-m6-20261123-r1`（`kWlnvyWTDUTvLepi2gVJt`），正式库累计 226 项迁移。采购仍全部审批，七类编号沿用上线前前缀与原月度计数器。31 次 API 健康检查全通过，Agent 20121 恢复监听，Zoho 自动收信后回到 `IDLE`，根 `.env` 摘要一致。新增 D 盘备份已在 E 盘完整恢复并演练迁移。 [M7 总验收](plan/fumeng-merge-M7-closeout-2026-11-22.md) · [M6 上线与回退](plan/fumeng-merge-M6-closeout-2026-11-22.md)

> 2026-11-22（洛杉矶时间）Pangoo 3310／3311 已上线孚盟 M5，构建 `.next-fumeng-merge-m5-20261123-r1`（`MigSFN5FRheVSKOMYypLB`），正式库累计 224 项迁移。导入 3,820 张历史请款单、1,023 条订单关联和 1 条付款，复跑零写入。Cindy 和欢具备「请款审批」，付款登记和收款核销角色暂未分配。Agent 20121 恢复监听，Zoho 自动收信后回到 `IDLE`，根 `.env` 摘要与切换前一致。 [上线、备份、验收与回退](plan/fumeng-merge-M5-3310-closeout-2026-11-22.md)

> 2026-11-22 Pangoo 3310／3311 切换到 `.next-approver-restriction-20261122-r2`（`amfmwcnBSuc9n_gXJU2Ua`），应用迁移 `20261122010000_approver_restrictions`，共 223 项。配置欢只能审批 Cindy，并修复出运经办角色导致审批人下拉 500。备份恢复验证通过，邮件收发配置不变，切换后自动收信正常。 [上线与回退](plan/approver-restriction-3310-closeout-2026-11-22.md)

> 2026-11-22 Pangoo 3310／3311 已上线孚盟 M4，复用 3312／3313 验收的构建 `.next-fumeng-merge-m4-20261121-r1`（`wPpfxA7UQlRPbQ3T3cVLL`）。正式库备份恢复和上线验收通过，已导入 198 家物流公司、94 位联系人和 76 份已核实附件。出运限于明确获批且有剩余数量的现行销售订单。Zoho 自动收信正常，正式审批人待用户指定。 [M4 上线、备份、验收及回退](plan/fumeng-merge-M4-3310-closeout-2026-11-22.md)

> 2026-11-21 Pangoo 上线孚盟 M3 时导入 489 张只读历史合同。新采购单全部审批，暂不设金额门槛。 [M3 上线记录](plan/fumeng-merge-M3-3310-closeout-2026-11-21.md)

> 2026-11-21 Pangoo 3310／3311 上线孚盟 M2 时导入 329 个历史供应商、180 位供应商联系人和 57 份附件。 [M2 上线记录](plan/fumeng-merge-M2-3310-closeout-2026-11-21.md)

> 2026-11-21 Ingcho 3201／3001 与 Pangoo 3310／3311 都已切到工作台科技感构建 `.next-workbench-tech-20261121`（`j0jJdCc2rHa4wRNQMbboV`），两边 API 从当前源码重启，新增只读 `dashboard.insights`。无迁移，根 `.env` 未改，邮件收发配置保持不变，两边切换后自动收信均已完成且无错误，Agent 20120／20121 已随服务恢复。回退：Pangoo 两个启动器的 `APP_BUILD_DIR`、Ingcho `.scratch/ingcho-local-runtime.json` 的 `appBuildDir` 改回 `.next-workspace-ai-switch-20261120`，再分别执行 `.scratch/workbench-tech-20261120/deploy-3310/cutover.ps1` 与 `deploy-ingcho/cutover.ps1`（原文件备份在对应目录）。

> 2026-11-20 本机 Ingcho 3201／3001 与 Pangoo 3310／3311 使用共同构建 `.next-workspace-ai-switch-20261120`（`nlMiSAygw8QzukgS6ZUYl`）。两个工作库各应用 214 项迁移，邮箱和 AI 供应商配置各自独立。两边每 60 秒自动收信及拉取 Zoho 草稿，发信与发送队列开启，后台 Agent 与客户监控关闭。已有 CRM 草稿在用户点击「存草稿」时写回 Zoho。Ingcho 和 Pangoo 的 Agent 分别监听本机 20120 和 20121，均随各自 CRM 服务启动。 AI 总开关由各自工作区所有者或管理员在「设置 → 常规」管理。新开关默认开启，关闭后暂停新 AI 调用，重新开启时仍遵循后台任务开关。

> 2026-11-18 当前 Pangoo 本机。App 3310 已切到 `.next-pangoo-enterprise-20261118`（`WsvzpjaJKrP2vC7_CIF2m`），API 3311 与工作库 `crm_pangoo_dealb_20261110` 已完成 7 项迁移。备份完整恢复验证通过。自动收信每 60 秒运行，已观察到升级后同步完成。发信、发送队列和后台 Agent 关闭，根 `.env` 哈希一致。[升级证据及回退](plan/pangoo-3310-upgrade-closeout-2026-11-18.md)

> 2026-11-12：用户授权本机 Pangoo 3310 开启收信。当前 App 3310 / API 3311、数据库 `crm_pangoo_dealb_20261110` 的启动配置已启用邮件自动同步（60 秒），并放行邮件页刷新及邮件补拉接口；发信、发送队列和后台 Agent 仍关闭。已验证后续定时同步完成、手动刷新 HTTP 200 / complete=true、邮箱 IDLE 且无错误。根 `.env` 未改，其他实例不受影响。此项替代该实例此前“四项关闭”的收信限制，启动入口、证据和回退见 [Pangoo 本机收信启用](plan/pangoo-local-mail-sync-2026-11-12.md)。

> 2026-10-23 写信联系人侧栏：本地 3200 已更新为 `.next-mail-contacts-20261023-r3`（`M9CwNrZpiSkcmgQWMZ_BP`）。加入 401px 可收起联系人侧栏、按当前收件人栏确认添加、联系人资料，以及搜索多选抽屉；支持取消回滚、重复地址去重、保留手输地址及草稿重开。API 新增可选候选来源及私海联系人排除，旧调用默认行为保留。仍为原 ingcho 工作副本、API/App-only、四项关闭，根 `.env` 未改。前端回退构建 `.next-mail-compose-refine-20261022-r3`，新增只读 API 参数兼容旧前端。

> 2026-10-22 写信与回复复核：此前本地 3200 使用 `.next-mail-compose-refine-20261022-r3`（`u_sfrmy6UJKIOrVtKbetS`）。补齐底部工具与签名选项分行、空抄送密送行收起、编辑区放大还原，以及紧凑快速回复、引用展开和保留同一草稿切换完整编辑。长引用在编辑器内部滚动。回退构建 `.next-mail-reading-20261022-r2`。

> 2026-10-22 邮件阅读布局复核：此前本地 3200 使用 `.next-mail-reading-20261022-r2`（`eUoVIj6gRgKCrMsb2Z-CY`）。保留默认右侧分栏，补齐目录收起、拖动调宽、固定阅读操作栏与回复入口、相邻邮件切换及独立新标签打开；修复窄屏回复时顶部操作栏被带走。回退构建 `.next-mail-drawer-20261022-r3`。

> 2026-10-22 当前本机：邮件列表、详情、写信与回复已切换至 `.next-mail-compose-20261022-r5` / `ape2y2xhyT-55ld3WNzWV`，本地 ingcho 与原站实际对照完成。主预览 `http://127.0.0.1:3200/ingcho/mail`，数据库 `crm_ingcho_preview_view_86b1264bc6b281e0`，API/App-only、四旗 false、根 `.env` 与既有草稿/邮件状态/会话摘要不变。验收及回退见[邮件对齐记录](plan/mail-list-parity-closeout-2026-10-22.md)。下方各“最新”均为历史阶段。

> 历史本机：客户详情第一批已构建并切换至 `.next-customer-tabs-r20` / `mbVdSPhvXy9ajdFDJkVu2`，仅简体中文验收。已修复客户行打开600px无灰遮罩抽屉，并实测标题、资料内名称编辑器与关闭返回列表；此前详情、合并空态和邮件图标有独立检查，**尚未全部原站对齐**。运行边界与剩余清单见 [客户详情当前交接](plan/customer-detail-parity-current.md)。API/App-only、四旗false、业务四表摘要与根.env不变。下方各“最新”均为历史阶段。

> 历史本机：用户授权的 [V5 视觉修正已完成](plan/ui-v5-local-closeout-2026-10-17.md)，当前 `.next-ui-v5-20261017-r3`／`XZxgOxK92VMLdXIHJJK7-`。API/App-only，四旗关闭，Agent 无监听；根 `.env` 和四表摘要不变。下方 r4 等均为历史，旧发布包不含 V5。

> 最新决定：用户暂时只在本地，Ubuntu 发布主动暂缓；Pangoo 尚无导出文件。运行与操作边界以 [本地阶段交接](plan/handoff-local-2026-10-17.md) 为准；下方发布准备不表示可以开始远端操作。

> 2026-10-17 UI-B [本地发布准备已完成](plan/ui-b-release-preparation-2026-10-17.md)：源包已逐文件验过，备份/回滚为待授权执行方案；本批未连接或修改 Ubuntu。目标环境、Linux 候选、新服务器备份与正式切换仍待明确发布授权。不能把 Windows 的四项关闭配置复制到 Ubuntu。

> 2026-10-17 本机最终验收通过：[Agent 离线修复与 UI-B 收尾](plan/ui-b-agent-offline-2026-10-17.md)。3200／主 profile／manifest 均为 `.next-quality-local-20261017-r4`（`lFFfczAgT06q8yOEeJ1fo`）；supervisor 43256、API 79244、App 15080，API/App-only，原工作副本不变。API guard 直接读回四项 false，Agent 2012 无监听；App 继承启动器配置，未另作进程内读回。330 单元、类型检查、70 实际检查及 13 离线交互通过，完整控制台应用错误 0，60 健康检查 0 失败，四张业务表摘要保持。第 3 步完成；Ubuntu 未发布、根 `.env` 未改、无开关启用。下方 R1／R2、r8／r9 与“缺回执”均是历史。

> 2026-10-17 质量批次 R1（切换前历史）：[独立构建与验收记录](plan/ui-b-quality-2026-10-17.md)。QA 构建 `.next-quality-qa-20261017-r1` 已验后停止，拥有库及浏览器会话已清理；本机候选 `.next-quality-local-20261017-r1`（`RUcxblDAnWVEGWGOKfQME`）仅构建，未选择或启动。原 3200 仍运行 r8，profile 仍选 r9，运行回执仍待恢复；根 `.env`、既有预览及 Ubuntu 未切换。

> 2026-10-17 实际运行核准与执行顺序见 [当前状态表](plan/execution-state-2026-10-17.md)。Windows 配置选 r9，但登录页实际返回 UI-B2 r8；数据库工作副本与 API 健康正常，Agent 按 `--api-app-only` 未运行。临时 supervisor/manifest/pids 回执缺失，Windows 四开关本批仅复核配置与启动器，未直接读回实际进程环境。Ubuntu 两套 release、BUILD_ID、配置哈希及实际进程开关已只读核验未变。本轮未重启、发布或改根配置；以下旧“当前”段落按发生阶段阅读。

> 已验收版本现已发布 Ubuntu 两套，运行与回滚见 [最新发布交接](plan/ubuntu-dual-verified-release-2026-10-15.md)。ingcho 四项 true，pangoo / Windows 四项 false，ingcho 仅补齐后台客户导出目录，其余配置与四项开关保持，原站数据未导入。下方各历史发布记录按当时阶段读取。

> 当前版本独立本机恢复演练已通过，演练服务/库已清理；没有变更现有预览。恢复包、依赖复用边界及复跑约束见 [恢复交接](plan/acceptance-and-restore-closeout-2026-10-15.md)。

> 本机最新验收版本为 `.next-fields-transfer-r2-20261015`，BUILD_ID `xCHN2NNDDFd6ge4l0bu0J`，四项开关关闭。以下“Current preview”和 Ubuntu 四项关闭等描述均属各历史阶段；Ubuntu ingcho 已按此前授权启用，pangoo 导入阶段关闭，本轮不远程复核或发布。见 [最新交接](plan/custom-field-transfer-closeout-2026-10-15.md)。

# Environment

> 2026-10-24 用户授权本地 ingcho 收发信：当前工作库 `crm_ingcho_preview_view_86b1264bc6b281e0` 已开启发信、发送队列、手动收信及 60 秒自动同步；后台 Agent 任务仍关闭。启动器及 API 仅对该库的 `liveMailAuthorized=true` 配置放行；根 `.env` 不变。SMTP 登录验证通过，未发送测试邮件。Pangoo 保持四项关闭。此前本地“四项关闭”描述为历史。配置备份和验证位于 `.scratch/ingcho-live-mail-20261024/`。

> 2026-10-24 本地双公司：ingcho 保留 http://localhost:3200/ingcho，Pangoo 独立运行于 http://localhost:3300/pangoo，沿用已有本机 Pangoo 库。数据库、登录会话、应用进程和文件目录分别隔离，共用本机 PostgreSQL 服务。四项关闭，根 `.env` 未改。启动停止及验证见 [本地双环境](plan/local-dual-company-2026-10-24.md)。

> 本机预览数据库（2026-10-15 用户确认）：`http://localhost:3200` 改为连接 ingcho 本机数据的工作副本 `crm_ingcho_preview_view_86b1264bc6b281e0`（工作区地址 `/ingcho`，27 个客户、25 个联系人、873 个邮件会话），用于查看 UI-B2 界面。副本由保留库 `crm_ingcho_preview_20261005_db2925` 复制，仅在副本上把迁移从 142 补到 170；原库和隔离库 `crm_ingcho_preview_isolated_…`（`/okki-test`）未改。只改了 `.scratch/ingcho-local-runtime.json` 与预览 `manifest.json` 的 `database`；根 `.env` 未改。预览以 `--api-app-only` 启动：Agent（AI 助手）未运行，相关请求返回 502；发信、发送队列、自动同步、后台 Agent 保持关闭。数据是本机 10 月中旬副本，不是 Ubuntu ingcho 的最新数据。回退：`node .scratch/ingcho-view-20261015/repoint.mjs restore` 后用 `.scratch/codex-tips-restart.ps1` 重启（恢复 Agent）。记录：`.scratch/ingcho-view-20261015/`。

> 2026-10-15 新范围：保留 ingcho，并已在 Ubuntu 建立独立 Pangoo 环境，两边由现有管理员分别管理。原站数据只导入 pangoo；当前尚未收到导出文件，未执行原站数据导入。ingcho 四项开启；pangoo 在导入阶段四项关闭；Windows 开发环境四项继续关闭。不使用 Git、不访问原站。 当前入口、隔离/验收及待导入范围见 [Pangoo 交接](plan/pangoo-isolated-environment-2026-10-15.md)。先前“Ubuntu 四项开启”指 ingcho，不含新建 Pangoo；先前收尾 0 项不含本次新增待提供文件的数据迁移。

> 当前收尾已重新核对：[现状与证据索引](plan/current-closeout-status-2026-10-15.md)。Ubuntu 报价 PDF 配置遗漏已补齐；本期已确认待修/交付 0 项、新增必需资料 0 项。历史模块/邮件计数及下方资料请求仅为历史，已暂缓与范围外不记为通过。Ubuntu 四项开启，Windows 四项关闭；不使用 Git、不访问原站。

> 2026-10-15 正式环境复查通过：立即发送和定时队列邮件各一封，SMTP 接受、真实 INBOX 收件、默认定时自动同步回 CRM 均已核实，每封只提交一次；后台 73 条实际任务 outcome=ran，过期租约 0；连续 270 秒健康 402/0，进程未重启。本机四项继续关闭，无根配置或产品代码变更。 详见[真实收发复查记录](plan/ubuntu-daily-live-check-2026-10-15.md)；下方首次启用时“未实投测试邮件”等记录保留为历史。

> 最新日常状态：2026-10-15 用户明确授权 Ubuntu 正式日常运行：发信、发送队列、邮件自动同步、后台 Agent 四项已开启。此前关于 Ubuntu 四项关闭的限制已被本次授权替代；Windows 开发环境仍全部关闭。不使用 Git、不访问原站；Google、阿里、公网追踪及此前暂缓的外部补验继续暂缓。 Ubuntu 四服务 active/enabled，API/App/Agent 实际进程四个环境开关均为 true；修复后 65 秒健康 369 次、0 失败，三个应用 NRestarts=0，局域网 HTTPS 登录、会话和 SSO 选项检查均 200 且证书校验通过。Windows 根配置哈希不变，健康 232/0，四项有效开关仍为 false。 具体启动修复、备份及回退见 [正式启用记录](plan/ubuntu-daily-activation-2026-10-15.md)。自动收信的下一轮定时重试已完成，Zoho 返回 IDLE，最后同步 2026-10-15T08:09:04.108 UTC，错误与重试标记清空；API 修复后持续 NRestarts=0。以下旧关闭状态均为历史记录。

Current availability: the additional authorized whole-machine reboot passed without manual application restarts. All four services recovered automatically; API/App/Agent each passed its SQL ExecStartPre once, with NRestarts=0. Final stable health is 171 requests / 0 failures over 30 seconds, strict LAN HTTPS passes, and business row counts/root configuration match the pre-reboot snapshot. Four daily switches remain false in the running processes. High IO wait was observed on the rotational system disk during cold startup: all three health endpoints were first observed ready at about 7 minutes 20 seconds of uptime. Receipt: `.scratch/six-reboot-retest-evidence/final-result.json`; remote evidence and private backup: `/opt/aicrm/backups/six-acceptance-reboot-retest-20261015`. The initial failed boot and manual recovery records remain separate historical evidence.

Ubuntu daily release (2026-10-15): `.next-codex-public-read-fix-20261015`, BUILD_ID `PbP0tgaFafHP9XCnrCSym`. Includes the password-login redirect fix and explicit public-pool read grants while the fine-grained policy remains disabled. The Ubuntu root environment adds `NODE_OPTIONS="--network-family-autoselection-attempt-timeout=2000"`: the Node 24 default family-selection window intermittently timed out against the configured model provider, while the corrected isolated conversation/restart and three connectivity probes passed. This is a Node runtime setting, not an API feature flag. Existing options must be preserved when setting it; do not put it in a package `.env`. The four daily switches (sending, send queue, automatic sync and background Agent) remain false. Windows root `.env` and its running development preview are unchanged. Current acceptance and reboot evidence: [six-category acceptance](plan/codex-six-category-acceptance-2026-10-15.md). Earlier release entries below are historical.

Daily environment is Ubuntu at `https://192.168.0.111:3200/ingcho` (user confirmed); Windows is for development. Ubuntu current release `/opt/aicrm/releases/closeout-20261015`, BUILD_ID `s_0E37vZ4JFMjRmmwNfyg`, 30-second health 177/0, all four services active. Its existing database was migrated from 50 to 168 applied migrations after a separate backup restore rehearsal; Windows data was not imported. Sending, send queue, automatic sync and background Agent are explicitly false in the Ubuntu root `.env`. One authorized Zoho self-mail was sent from a separate child process against an isolated verification database, then verified through read-only IMAP; daily flags stayed false. See [deployment and boundaries](plan/codex-closeout-ubuntu-zoho-2026-10-15.md). Port 3200 permanent reservation is deferred; orphan data is retained. Do not synchronize or merge the two databases automatically.

Current preview (2026-10-15, local account deletion and Agent recovery): `.next-codex-admin-delete-20261015`, BUILD_ID `6fAcGe6Tghz4y3-y1pDuY`; readiness 22 rounds, stable health 232 requests / 0 failures over 30 seconds. The rebuilt Agent includes the eve 0.29.4 local ownership recovery patch. Administrator account deletion retains business history and requires prior private-customer transfer; account integration tests 9/0. Ordinary members have the additional public-pool all-read role, with the policy still disabled and other grants preserved. No local migration or root `.env` change. Sending, automatic sync and background Agent remain false. Evidence: `.scratch/codex-admin-delete-deploy-result.json`, `.scratch/codex-public-member-read-20261015-result.json`. Older current-preview entries below are historical.

Current preview (contact suggestion decisions): `.next-codex-fact-decision-20261015`, BUILD_ID `lBGedIjpOLEzK8e4KqM3r`, stable health 232 requests / 0 failures over 30 seconds. The restarted API includes serialized suggestion decisions, conditional status updates, private-mail checks and current edit permission checks. All 1367 build source hashes were verified after restart; the served page matches the build. No migration or root `.env` change; sending, automatic sync and background Agent remain disabled. `.next-claude-p1-checks-20261015` remains as a previous frontend build; switching frontend directories alone does not roll back the API, which runs workspace source. Evidence: `.scratch/codex-fact-decision-deploy-result.json`. Earlier entries below are historical.

Current preview (2026-10-15, P1 checks): `.next-claude-p1-checks-20261015`, BUILD_ID `8J_6VtCf_IemYO91ZhsaR`, stable health 228 requests / 0 failures. Adds all-day timeline grouping, localized customer summary labels and admin-only settings links. `.next-claude-admin-accounts-20261015` remains for rollback. No migration or root environment change; sending, automatic sync and background Agent remain disabled. After a Windows restart, start Docker Desktop (preview database 55440), the test Postgres with `pg_ctl -o "-p 55441 -c listen_addresses=127.0.0.1"`, then the supervisor; if port 3200 fails with EACCES it is inside a Hyper-V excluded range and `net stop winnat` / `net start winnat` as administrator releases it.

Current preview (2026-10-15, later): `.next-claude-admin-accounts-20261015`, BUILD_ID `Mu3eRw-c2TB5MNkFTKLXI`, stable health 228 requests / 0 failures. Adds admin-created password accounts, admin password reset, owned-customer transfer on the members page and self-service password change. `.next-claude-verification-fixes-20261015` remains for rollback. No migration or root environment change; sending, automatic sync and background Agent remain disabled.

Current preview (2026-10-15): `.next-claude-verification-fixes-20261015`, BUILD_ID `9f7lQ7vkQFYBhfqzXYW0w`, Agent rebuilt from refreshed isolated source, stable health 228 requests / 0 failures. Includes the contact permission/cache fixes, localized draft conflict messages, the hidden-contacts Tips reason, calendar page-cursor persistence, all-day meeting dates and the Agent fact-write retry. `.next-claude-contacts-fix-20261014` (BUILD_ID `P_BwUre5YKGSCFuZzQ_gH`, 228/0) and `.next-codex-m4-identity-20261014` remain for rollback. No migration or root environment change; sending, automatic sync and background Agent remain disabled.

M4修复已发布（2026-10-14）：预览 .next-codex-m4-identity-20261014，BUILD_ID bofIApRPBk_ARlbLNTVFj；构建1361源文件摘要无变化，重启前核对自有守护进程命令与创建时间。启动第14轮就绪，之后30秒健康检查232请求0失败；页面实际BUILD_ID与发布一致，运行清单发信/自动同步/后台Agent关闭。原.next-claude-signin-gate-20261014保留回退，无迁移或真实邮箱联调。M4及计数1/17/11保持，已替代下方“未发布”状态。

Current preview: `.next-claude-signin-gate-20261014`, BUILD_ID `R9tdHf6kyhRk5I8MfTWs5`, stable health 272 requests / 0 failures. A signed-in member whom the access policy keeps out of settings is now moved into the workspace instead of staying on sign-in or the landing page; the Agent transcript names `propose_customer_filing`. No migration or root environment change; Agent remains on 2012; sending, automatic sync and background Agent remain disabled.

Previous preview: `.next-claude-i18n-gaps-20261014`, BUILD_ID `J8DSqlhEGibIEmTRq6qdm`, stable health 268 requests / 0 failures. Localizes the mail editor toolbar, dialog and sheet close buttons, settings navigation, main-product picker, public-pool detail title and the customer mail-activity rebuild section. No migration or root environment change; Agent remains on 2012; sending, automatic sync and background Agent remain disabled.

Previous preview: `.next-claude-quicktext-fix-20261014`, BUILD_ID `XHBI_oFDYoKQU4to9WUkZ`, stable health 276 requests / 0 failures. Fixes quick-text insertion in the compose window (`MailEditor.insert` no longer returns silently while compose holds its work lock). No migration or root environment change; Agent remains on 2012; sending, automatic sync and background Agent remain disabled. The previous build below is retained for rollback.

Previous preview: `.next-codex-c6-public-crosspage-r5-20261013`, BUILD_ID `cr29K3nCIkyVXdo4TVf7m`, stable health 156 requests / 0 failures. Public-pool cross-page selection is deployed. No migration or root environment change; Agent2012 and sending/sync/background-Agent disabled. Earlier versions below are historical.

Current preview: `.next-claude-followed-order-20261013`, BUILD_ID `zU_lyrZ3xbXmeIsv05E3_`, health 72 requests / 0 failures. Changes the followed-customers default order only; no migration or environment change. Agent remains on 2012; sending, automatic sync and background Agent remain disabled. Previous build entries below are historical.

Current preview: `.next-codex-c7-local-company-card-20261013`, BUILD_ID `TAFAfbiArep_cBUarghbH`, health 148 requests / 0 failures. Saved company profile cards need no migration or environment change. Agent remains on 2012; sending, automatic sync and background Agent remain disabled. Previous build entries below are historical.

Current preview build: `.next-codex-goal-traditional-ui-r3-20261013`, BUILD_ID `lEVlTWdB_1Sq9YMsKq-6e`, stable health 48/0. The dedicated local Agent now uses port 2012 because port 2010 failed direct binding with EADDRINUSE. Its existing runtime directory and workflow history are retained; root `.env` is unchanged. Both private runtime profiles, the supervisor's API bridge override and the local API manifest guard use the same existing agentPort field. Use the profile-aware runtime-health-probe; old 2010 diagnostic probes are historical. See [port recovery](plan/okki-goal-agent-port-recovery-2026-10-13.md). Sending, automatic synchronization and background Agent work remain disabled.

Current preview: `.next-codex-goal-traditional-ui-r2-20261013`, BUILD_ID `OcOIF22TjrL8IHlEeBb16`, stable health 48 requests / 0 failures. Native verification of the first release exposed Chrome automatic translation rewriting Traditional labels; the application opt-out and customer detail header fix are now published, awaiting native re-verification. Startup readiness took 23 rounds with its raw observations retained separately. No migration or environment-variable change is required. Sending, synchronization and background Agent remain disabled.

Previous quotation PDF build: `.next-codex-goal-quotation-pdf-20261013` (BUILD_ID `PphJJpWS55gtntLzMGjDg`). Quotation email PDF uses the already configured optional `ORDER_DOCUMENT_PDF_CONVERTER_PATH`; no root configuration or migration was changed. Real sending, automatic synchronization and background Agent work remain disabled.

The local preview at `http://localhost:3200` now uses the independent `OKKI Test`
workspace (`okki-test`) and database
`crm_ingcho_preview_isolated_c174cd8e6ee745838ace16f90eee609b`. The root database
configuration and supervised API, app and Agent all target this database.
Only the existing local owner's login identity and credential account were
copied; customers, contacts, mailboxes, emails and tasks were not copied.
Migration history was baselined against the copied empty schema. Real mail
sending, automatic mail synchronization and background Agent tasks are disabled.
The prior working database `crm_ingcho_preview_20261005_db2925` is retained.
Private runtime profiles and provisioning evidence live in `.scratch`.
The isolated Agent is built and started from `.pi-runtime/agent-okki-test`,
with its own filesystem workflow history under `.eve/.workflow-data` there.
The installed eve application compiler fixes this path relative to its working
directory, overriding the lower-level `WORKFLOW_LOCAL_DATA_DIR` setting.
Database isolation alone does not isolate eve's local workflow world.
The original Agent directory and workflow history are retained. Source files
are copied into the isolated Agent directory before building; deployments must
refresh that copy when the Agent source changes.
The local supervisor checks that the original and isolated Agent source trees
have identical SHA-256 digests before starting. Refresh the owned source copy
with `node .scratch/prepare-isolated-agent.mjs --refresh`; workflow history is
retained during this refresh.

The local Windows preview stores background customer exports in
`F:/AIcrm/.pi-runtime/customer-exports`, configured through
`CUSTOMER_EXPORT_STORAGE_DIR` in the root `.env`. This private directory is
ignored by Git and is outside the web application's public directories.
Other installations choose their own private absolute path. Without this
optional setting, background export and result download controls are unavailable;
direct CSV export remains available. `CUSTOMER_EXPORT_QUEUE_ENABLED=false`
pauses processing while retaining existing tasks and completed files.

The isolated enterprise-settings preview uses App port 3312, API port 3313
and PostgreSQL port 55442. Its launcher explicitly sets
`CUSTOMER_EXPORT_QUEUE_ENABLED=true` and uses `customer-exports` under the
preview state directory. In `NODE_ENV=test`, an explicit `true` is required
to start the background worker. The storage directory must also be configured.

The independent local workspace stores customer documents in
`F:/AIcrm/.pi-runtime/customer-documents-okki-test`, configured through the
existing optional `CUSTOMER_DOCUMENT_STORAGE_DIR` in the root `.env`.
This directory is outside public web assets and separate from original business
storage. Without this variable, customer document upload and file storage
capabilities remain unavailable. Local browser inspection on 2026-10-11 found
the variable missing; it has now been configured for the isolated workspace.

## One `.env`, at the root of the repo

Copy [`.env.example`](../.env.example) to `.env` and fill in the five required
values. That file is the documentation — every variable the repo reads is in it,
with a note on what it does, and nothing that is not read is in it.

```sh
cp .env.example .env
```

It is loaded by [`packages/env`](../packages/env), which walks up from the
process's working directory to the workspace root and reads `.env`, then
`.env.local` on top. Every process gets there:

| Process | How it picks the file up |
| --- | --- |
| The NestJS API | `@crm/db` and `@crm/auth` both `import "@crm/env/load"` before reading anything |
| The Next.js app | `next.config.ts` calls `loadRootEnv()`, then republishes `API_URL` as `NEXT_PUBLIC_API_URL` |
| The agent | `agent/agent.ts` and `@crm/db` |
| The Prisma CLI | `packages/db/prisma.config.ts` |

**Real environment variables always win.** The loader never overwrites a value
already present in `process.env`, so a platform's own configuration — Vercel,
Docker, systemd, CI — takes precedence and the file is purely a local
convenience. With no `.env` at all the loader is a no-op and each consumer
reports by name what it is missing.

There used to be four files (`apps/api/.env`, `apps/app/.env`,
`packages/db/.env`, `apps/agent/.env`), three of which had to hold identical
copies of `DATABASE_URL` and `BETTER_AUTH_SECRET`. Files that must agree are
files that can disagree, and the failure was not an error: the API would mint a
session cookie the app could not verify, so the browser bounced between
`/sign-in` and `/` forever. If you still have those files from an older
checkout, delete them.

### Finding the root

The marker is a `package.json` that declares `workspaces` — the one thing only
the root has. Neither obvious alternative works: every package has a
`package.json`, and `apps/api` and `apps/agent` have their own `turbo.json`. A
walk that stops at the first `turbo.json` resolves the API's root to
`apps/api`, reads a file that is not there, and the symptom surfaces three
frames away as a missing variable. `packages/env/test/root.spec.ts` pins this.

## What is required

Three values, and the API refuses to start without them.

| Variable | Why it has no default |
| --- | --- |
| `DATABASE_URL` | `docker compose up -d` starts a Postgres that matches `.env.example` exactly |
| `BETTER_AUTH_SECRET` | Signs session cookies. `openssl rand -base64 32` |
| `ALLOWED_SIGN_IN` | The entire authorisation model — see below |

Everything else has a working localhost default or is genuinely optional. That
is the difference between a clone that runs and a clone that makes you read a
table of variables first.

### Google is the fourth value, and it is a pair

`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are what a clone starts with, and
almost every install wants them: they are both the sign-in button and the Gmail
and Calendar sync. They are nonetheless **optional**, because an install that
signs in through [its own identity provider](./api.md#sso-is-a-row-not-a-deployment)
should not have to create a Google Cloud project to do it.

- **They are set together or not at all.** `packages/auth/src/env.ts` throws on
  one without the other, because half a client is a sign-in button that fails at
  Google with an error the reader cannot act on.
- **Neither Google nor a provider is a state the sign-in page reports**, naming
  the two variables — see [the SSO rules](./api.md#sso-is-a-row-not-a-deployment).
  It is the one configuration mistake whose audience is the person who can fix
  it, so it must not present as a blank page.
- **Without them, Gmail sync is a capability the install does not have**, and
  Settings → Connections says so rather than offering a button that cannot work.

### `ALLOWED_SIGN_IN`

Who may sign in, comma-separated, each entry either a whole email domain or a
single address:

```sh
ALLOWED_SIGN_IN="acme.com"                       # everyone at a workspace
ALLOWED_SIGN_IN="acme.com,contractor@gmail.com"  # …plus one outsider
ALLOWED_SIGN_IN="you@gmail.com"                  # a one-person install
```

Bare addresses exist for the third case: a solo self-hoster on a consumer
mailbox has no domain to name, and `gmail.com` would be an open door.

One list, read by two things that must never disagree — the sign-in guard and
the sync's decision about which side of a conversation is external. If they
drifted, a colleague's address would either be refused at the door or filed as
a sales lead.

**An empty list fails closed**: nobody signs in until it is set. The other
choice would be a CRM full of real customer data that any Google account can
read, and it would look like it was working. It is parsed on demand rather than
at import, so the Better Auth CLI — which loads `auth.ts` in a process with no
`.env` — and the tests can both set it themselves.

Live in `packages/auth/src/workspace.ts`.

**An account an admin creates is not checked against this list.** Settings →
Access → Members → Create account is an owner or admin deciding, by name, that
this person has an account; the list decides only who may create their own
account by signing in with Google or an identity provider for the first time.
Requiring the list as well would mean editing `.env` and restarting for every
new colleague, which is exactly what an admin cannot do. The sync still treats
the new colleague as internal, because every `User` address and its work
domain are part of the "us" set.

## The landing page is a flag, and it is off

`IS_MARKETING="true"` serves the landing page in `app/(landing)` at `/`.
Anything else — unset, empty, `false`, `1` — and a signed-out visitor to the
root is redirected to `/sign-in`.

It defaults to off because the page markets *this* product. A clone serving it
is telling a stranger about a CRM that stranger is already running, under
somebody else's name; and on an internal install there is no stranger to tell,
only a rep who signed out and wants the sign-in box.

- **Only the literal `true` turns it on**, which is the same shape as
  `PRISMA_LOG_QUERIES`. A flag with several truthy spellings is a flag that is
  set and not working.
- **It decides one thing: what a stranger at `/` is shown.** Anyone signed in is
  sent to their workspace by the proxy either way, and no other route changes —
  the landing page's own components are still built and still reachable from a
  deploy that sets the flag.
- **The read is live.** `isMarketing()` in `apps/app/lib/env.ts` reads
  `process.env` per request rather than at import: `proxy.ts` runs in Next's
  Node runtime, so the value comes from the environment the server is running
  in, not from the one it was built in. Declared in `apps/app/turbo.json` under
  `passThroughEnv` for both `dev` and `build`, because Turbo runs in strict env
  mode.

See [the proxy rules](./api.md#there-is-exactly-one-organization-and-it-is-not-a-tenancy-boundary)
for where it sits among the other gates.

## Where things are

`API_URL` and `APP_URL` default to `http://localhost:3001` and
`http://localhost:3000`. Set them for any real deployment.

- **`API_URL`** is the origin that mints session cookies and serves
  `/api/auth/*`. `next.config.ts` republishes it as `NEXT_PUBLIC_API_URL`, which
  is what the browser's auth client and tRPC proxy use — so one variable
  configures both sides. `BETTER_AUTH_URL` is still read as a fallback because
  Better Auth's own tooling looks for it, but `API_URL` is the name to use.
- **`APP_URL`** is where the browser is, and it is also the trusted-origin
  allow-list: the set of origins allowed to call the API with credentials, and
  the list Better Auth validates post-sign-in `callbackURL`s against.
  Comma-separate if the app is genuinely served from more than one origin; the
  first is canonical. This replaced a separate `AUTH_TRUSTED_ORIGINS`, which
  could only ever disagree with it.
- **`AUTH_COOKIE_DOMAIN`** only when the API and the app are on different
  subdomains of one parent — then `.example.com`, so one cookie covers both. On
  localhost the shared cookie already works, because cookies ignore ports.

### The session cookie is named after this app, not after the library

`AUTH_COOKIE_PREFIX` in [`@crm/auth/cookies`](../packages/auth/src/cookies.ts)
is the literal string `crm`, so the session cookie is
`__Secure-crm.session_token` rather than Better Auth's default
`__Secure-better-auth.session_token`.

The default is a hazard for any install whose app shares a parent domain with
something else — `crm.example.com` beside an existing `app.example.com`. A
cookie set with `Domain=.example.com` by the neighbour is sent to *us* too,
under a name identical to ours, and `parseCookies` keeps one value per name. The
failure is silent and reads as a deployment problem rather than a naming one:
sign-in completes, the `session` row is written with a week's expiry, the
browser holds a cookie, and then every reader — the API that minted it and the
app alike — resolves it to `null` and bounces to `/sign-in`. Nothing logs an
error, because nothing has errored.

Local HTTP loopback origins use `crm.session_token` in both the API and the
production-built app. HTTPS origins use `__Secure-crm.session_token`; production
origins outside loopback keep secure cookies. Cookie names must agree even when
the local API runs in test mode and Next.js runs in production mode, because
the app also verifies sessions on the server.

Two things follow. It is set on the **server config and the proxy's read**
together: `advanced.cookiePrefix` in `auth.ts` names the cookie and
`getSessionCookie(request, { cookiePrefix: AUTH_COOKIE_PREFIX })` in
`apps/app/proxy.ts` looks for it, and a prefix changed in one place only is a
gate that redirects every signed-in request. And **changing it signs everybody
out** — the old cookies stop matching. That is a one-time cost paid on deploy,
not a loop: a stale `better-auth`-prefixed cookie no longer matches, so the
proxy sends the reader to `/sign-in`, which is where they need to be.
- **`AGENT_URL`** is the research agent, which is its own deployment. The app
  reads it to proxy the bridge and the API reads it to poke the dispatcher, both
  server-side only: the browser never learns the agent has an origin of its own.
  It must be a whole URL including the scheme, and the API validates that at
  boot — `new URL("/internal/crm/dispatch", base)` throws on `127.0.0.1:2000`,
  and it would throw at the moment a task is queued rather than at startup. See
  [the agent bridge](./agent.md#the-bridge).

## Typed, validated env

`apps/api/src/config/env.validation.ts` is a `class-validator` schema run by
`ConfigModule.forRoot({ validate })`, so the API fails at boot with a named
error rather than at three in the morning with `undefined`. It lists every
variable the API reads and nothing else — a variable that exists but is never
read is a question a self-hoster has to answer for no reason.

Two sharp edges:

- **Validation runs while `AppModule` is being evaluated.** A test that needs to
  set a variable has to do it before importing that module — see the dynamic
  `import()` in `apps/api/test/auth.e2e.spec.ts`.
- **The schema is the API's, not the repo's.** `@crm/auth` and the agent read
  their own values directly, because they run in processes Nest does not own.

## Optional: what the agent can do

Every outside source the agent can reach is optional, and it is designed to run
with none of them. A missing key removes a place to look; it is never an error.

The company research provider is the exception and is **not in this table**,
because it is a saved setting rather than a variable — see
[the next section](#the-research-provider-is-saved-not-deployed).

| Variable | What it adds |
| --- | --- |
| `PERPLEXITY_API_KEY` | Open-web research with citations, and the search that finds a LinkedIn slug |
| `RAPIDAPI_KEY` | LinkedIn profiles via LinkDAPI — name, title, employer, tenure |
| `GITHUB_TOKEN` | Raises the GitHub rate limit from 60/hour when matching profiles |
| `BLOB_READ_WRITE_TOKEN` | Mirrors every logo and profile picture into Vercel Blob rather than linking them. Read by the API and the seed too — see below |
| `AI_GATEWAY_API_KEY` | Legacy Vercel AI Gateway fallback. Not needed on Vercel, where OIDC handles it |
| `ZAI_API_KEY`, `ZAI_API_BASE_URL`, `ZAI_MODEL` | Legacy OpenAI-compatible fallback while an install migrates to a saved provider |
| `AGENT_BRIDGE_SECRET` | Lets a rep talk to the agent from the contact sheet — [the bridge](./agent.md#the-bridge) |
| `AGENT_BACKGROUND_TASKS_ENABLED` | Set to the literal `false` to pause queued Agent dispatch during migration. Defaults to enabled; manual lead extraction and chat remain available. Existing tasks are retained rather than leased, retired or replayed. |

`apps/agent/agent/lib/capabilities.ts` is the single place that knows which are
set. It prints the list at startup, states it in the session instructions so the
agent plans around what it actually has, and gives the tools a shared
"not configured, and retrying will not help" result — checked *before* the
research budget is charged, so an install without a key does not pay for the
discovery on every contact.

### The model provider is saved, not deployed

Settings → General stores named model-provider configurations for OpenAI,
Anthropic, Google Gemini, xAI, DeepSeek, OpenRouter, Vercel AI Gateway, ZAI,
OpenCode, Qwen, Moonshot, MiniMax, and custom compatible endpoints. A saved row
owns the provider kind, wire protocol, base URL, native model id and context
window. `AppSetting.agentProviderId` selects one.

The API key is encrypted with `CREDENTIALS_ENCRYPTION_KEY`, a base64-encoded
32-byte key shared by the API and Agent. The browser receives only the final
four characters. The API persists configuration but never calls a model; the
Agent owns connection testing and runtime adapter selection. A missing or
unreadable key falls back to the compiled legacy model rather than preventing
the rest of the CRM from starting.

`MAIL_CREDENTIALS_ENCRYPTION_KEY` is accepted as an upgrade bridge for installs
that already encrypted Zoho passwords. New installs set only the general name.
The key must remain stable: replacing it makes saved model and research
provider keys, plus Zoho passwords, unreadable.

### The research provider is saved, not deployed

**`TAVILY_API_KEY` and `CONTEXT_DEV_API_KEY` are not environment variables in
this repo.** Research configuration lives in `AppSetting`, is chosen at
`/onboarding/research`, and is changed from **Settings → General**. An admin who
cannot redeploy can still change the source or rotate its key.

The two adapters currently available are:

- **Tavily.** Its official keyless mode needs no account, card or secret and has
  a free rate limit. A Tavily API key raises that limit. Search results provide
  deterministic brand basics and the active model turns website evidence into
  typed research briefs.
- **Context.dev.** Existing installs can retain its richer structured brand,
  industry, location and social data. It always requires an API key.

`researchProviderKind`, `encryptedResearchApiKey` and `researchApiKeyHint` are
the persisted interface. `contextDevApiKey` remains only as a plaintext upgrade
bridge for databases that already contain one; choosing or resaving a provider
clears it. New keys are encrypted with `CREDENTIALS_ENCRYPTION_KEY`, and the
browser receives only the last four characters.

- **`readStoredResearchProvider` in
  [`@crm/db/research-provider`](../packages/db/src/research-provider.ts) is the
  only persisted read.** The API uses it for masked settings and the Agent uses
  it to resolve the live adapter. There is no cache, so a saved change applies
  to the next vendor call.
- **A missing provider removes the capability.** A `brand` task leaves the
  company `PENDING`, and the sign-in sweep can recover it later. Saving a
  provider immediately starts the same company sweep rather than waiting for a
  new sign-in.
- **The API never calls either vendor.**
  `settings.setResearchProvider` sends a transient candidate to
  `POST /internal/crm/verify-research-provider` over the authenticated Agent
  bridge. Tavily verifies keyed access through its free `/usage` endpoint;
  Context retains its non-billing probe. A `401` is rejected. An unavailable
  Agent or vendor is `unknown`, which saves the configuration so onboarding is
  not coupled to another process being online.
- **Tavily keyless stores no credential.** It works even when
  `CREDENTIALS_ENCRYPTION_KEY` is absent. A keyed Tavily or Context
  configuration, model-provider key, and Zoho password all require the shared
  encryption key.

`BLOB_READ_WRITE_TOKEN` is the one entry in that table the agent does not own
alone, which is why it is also declared in `apps/api/src/config/env.validation.ts`
and in `apps/api/turbo.json`. The API writes two pictures of its own — the
favicon a domain serves, and the Google avatar of anyone who signs in — and
`packages/db/prisma/seed.ts` writes fifteen. The Next.js app is deliberately
*not* on that list: it only has to recognise one of our URLs to route it through
the image optimizer, and recognising one needs no token. See
[the agent's picture rules](./agent.md#pictures-are-copied-never-linked).

## Gmail and Calendar sync

Always on. Same OAuth client, same callback — the two read-only scopes are added
to the existing Google provider rather than to a second one, so there is no
extra redirect URI to register.

The scopes are requested **at sign-in** and are a condition of using the CRM
*for the person who signed in with Google*: `requireGoogleAccess()` gates the
app shell on what Google actually granted, because granular consent lets a user
untick a scope and still complete sign-in. Anyone missing either scope is sent
to `/grant-access` to re-consent.

**Someone who signed in through an identity provider is not gated**, and the
distinction is the whole of `needsGoogleGrant` in
[`@crm/auth`](../packages/auth/src/scopes.ts): the wall applies to an account
whose only sign-in row is `google`. Two reasons it cannot be "does this person
have the scopes".

- **An SSO rep has no Google account to grant them on.** Sending them to
  `/grant-access` is sending them to a page whose only other button is *sign
  out* — a locked door with a sign on it, on an install that may have no Google
  client at all.
- **Linking Gmail must not become a trap.** An SSO rep who connects Google and
  later revokes it would, under a scopes-only rule, be locked out of the CRM by
  having tried the optional feature. `revoke()` clears the tokens and keeps the
  `account` row, so that row is exactly what a scopes-only rule would trip over.

They connect it from **Settings → Connections** instead, which posts the same
`linkSocial` call `/grant-access` does — one write path, two doors. The card
tells the three states apart, because they need three different sentences: no
Google client on the install, a client but no linked account, and a linked
account that has stopped working.

**Sync is forward-only.** Nothing from before a mailbox was first seen is
imported: Gmail records the current `historyId` on its first pass and imports
nothing, and Calendar reads from `now` onwards.

### Zoho Mail IMAP

Zoho is an optional mailbox connection in **Settings → Connections**. IMAP sync
reads the mailbox, while outgoing CRM messages use Zoho SMTP. Read/star/trash
state is stored locally in the CRM.
It reads `INBOX` and the provider’s `Sent` folder over TLS on port 993; it never
moves, marks, or deletes a message in Zoho. Each folder has its own
`UIDVALIDITY` and UID cursor, so scheduled runs fetch only messages after the
connection point. The sync uses standard `Message-ID`, `In-Reply-To`, and
`References` headers to group threads, stores plain text only, and never opens
an IMAP IDLE connection.

IMAP source reads are capped at 50 MiB. The advertised message size is checked
before parsing: incomplete sources are skipped and logged, never saved with
partial attachments. This does not repair messages truncated by earlier imports;
those require a targeted refetch from the original mailbox.

Create an app password in Zoho when MFA is enabled. Choose the mailbox region
shown in the connection form (`imap.zoho.com`, `.eu`, `.in`, `.com.au`, `.jp`,
`.com.cn`, or `.sa`). The password is AES-256-GCM encrypted before it reaches
Postgres, is never returned by the API, and can be replaced from the connection
card. Mail attaches to a known customer or contact; it attaches to an inquiry
only when its subject or body explicitly contains that customer’s `INQ-…`
number.

| Variable | Required | Notes |
| --- | --- | --- |
| `CRON_SECRET` | in deployed environments | Bearer guard on `POST /internal/sync/google`. Vercel sends it automatically as `Authorization: Bearer $CRON_SECRET`. Minimum 16 characters; the route **fails closed** if unset. Development calls the same sync service inside the API process and needs no secret. |
| `CREDENTIALS_ENCRYPTION_KEY` | for saved secrets | A base64-encoded 32-byte key used to encrypt model-provider API keys and Zoho IMAP app passwords at rest. |
| `MAIL_CREDENTIALS_ENCRYPTION_KEY` | upgrades only | Legacy name accepted while an existing install moves to `CREDENTIALS_ENCRYPTION_KEY`. |

The absences are deliberate:

- **No `GOOGLE_SYNC_ENABLED`.** A feature flag earns its keep when it gates
  something that can genuinely be absent — `PERPLEXITY_API_KEY` does, because
  without a key there is no call to make. Sync has everything it needs the
  moment the app boots. A switch that can turn off a mandatory feature,
  defaulting to off, is a switch that is only ever wrong.
- **No `GOOGLE_WORKSPACE_DOMAIN`.** `ALLOWED_SIGN_IN` already says who is
  internal, and it is seeded into the sync's "us" set alongside the `User`
  table. Two sources for one fact is how a colleague becomes a lead.
- **No `GMAIL_BACKFILL_DAYS`.** There is no backfill.

Two things to do in Google Cloud before this works:

- **Enable the Gmail API and the Google Calendar API** on the project.
- **Set the consent screen to User type: Internal** if you are on Google
  Workspace. `gmail.readonly` is a *restricted* scope; an External app using it
  needs OAuth verification plus an annual CASA security assessment, while an
  Internal app needs no further review. Going External later means the full
  review, so this is a decision, not a checkbox.

The deployed cron is declared in the generated API function configuration at
`*/5 * * * *`. Minute-level schedules need a Pro plan; on Hobby it silently
becomes daily. In development, the API runs one sync after bootstrap and then
every five minutes. That local lifecycle adapter is disabled in test and
production, so it cannot compete with the deployed scheduler.

### Web Push for mail notifications

Desktop mail notifications work in two layers, and the second one is optional:

- **While a tab is open** the page polls `mailSettings.desktopNotifications`
  every 30 seconds and draws the notification itself, including the unread
  badge. No configuration needed.
- **After the browser closes** the API pushes through `web-push` to a stored
  subscription. That needs a VAPID key pair, and without it the server simply
  sends nothing — the first layer keeps working and no code throws.

| Variable | Required | Notes |
| --- | --- | --- |
| `WEB_PUSH_PUBLIC_KEY` | for closed-browser push | URL-safe base64 public key; also handed to the browser as the subscription key at `/sw.js` registration time. |
| `WEB_PUSH_PRIVATE_KEY` | for closed-browser push | Keep secret. Both keys are generated together and neither is derived at runtime. |
| `WEB_PUSH_SUBJECT` | no | `mailto:` or URL contact for the push service; defaults to `mailto:no-reply@localhost`. |

Generate the pair once with `bunx web-push generate-vapid-keys` and put both
values in the root `.env`; changing them invalidates every existing
subscription, which the browser replaces on its next visit. Delivery only
happens for users who turned on **桌面提醒：新邮件** and granted the browser
permission, and the server checks that preference at send time, so turning it
off stops push immediately.

## Database

Prisma is driven through turbo from the repo root: `db:generate`, `db:migrate`,
`db:push`, `db:reset`, `db:seed`, `db:studio`, `db:deploy`. Config lives in
`packages/db/prisma.config.ts`, which loads the root `.env` itself, so the CLI
works without any app running.

## What is not an env var

- **Cache TTL default** — `DEFAULT_TTL_MS` (60s) is a constant in
  `apps/api/src/cache/cache.module.ts`. `CACHE_TTL_MS` only overrides it.
- **Redis** — optional. Without `REDIS_URL` the cache falls back to a
  per-instance in-memory store, which is fine for local work and wrong for any
  multi-instance deploy (see `docs/api.md`).
- **Sign-in method** — Google is the built-in one and it is in code. An
  install that wants its own identity provider adds one on the SSO settings
  page, and that is a row rather than a variable — see
  [SSO](./api.md#sso-is-a-row-not-a-deployment).

## `vercel env pull` writes to `.env.local`, which wins

The two conventions collide, and the collision is quiet:

- `.env.local` is the *local override* file, so the loader reads it **after**
  `.env` and it wins.
- `vercel env pull` writes **production** credentials into that same file by
  default — database, auth secret, OAuth client, Blob, Redis, the lot.

Pull once and every process in the repo silently points at production. The
symptom is not an error; it is `bun run dev` working perfectly against the live
database, and `prisma migrate dev` in `packages/db` applying migrations to it.
That happened here on 2026-08-01: eleven migrations landed on Neon from a
laptop, and only the backfill in `20260801140000_contact_intelligence` kept it
from dropping three columns of real data.

Two defences, and you want both:

1. **Pull somewhere inert.** `vercel env pull .env.vercel` — the loader does not
   read it, so it is reference material rather than configuration.
2. **The destructive `db:*` scripts refuse a non-local host.**
   `packages/db/scripts/require-local-db.ts` guards `db:migrate`, `db:push`,
   `db:reset` and `db:seed`, prints which file the URL came from, and takes
   `ALLOW_REMOTE_DB=1` when you mean it. `db:deploy` is deliberately unguarded —
   pointing that at a remote database is what it is for.

The guard resolves the URL by reading the root files directly, in the loader's
order, rather than trusting `process.env`. That is not fussiness: Bun
auto-loads the `.env` in the *working directory* before running a script, while
Prisma's CLI is a Node process that only sees `@crm/env/load`. The first version
of the guard read `process.env`, saw the `packages/db/.env` copy, and waved the
Neon case through. A guard that is wrong in that direction is worse than none.

## Secrets hygiene

Mail capabilities can be controlled independently with optional root variables:
`MAIL_SENDING_ENABLED=false` disables real submission while retaining drafts;
`MAIL_AUTO_SYNC_ENABLED=true` schedules mail-only sync in any environment,
without calendar sync. Setting it to `false` disables the scheduler; omitting
it preserves the existing development scheduler. `MAIL_SYNC_INTERVAL_SECONDS`
defaults to 300 and accepts 30 through 3600 seconds. The running API reports
these capabilities to the mailbox UI. AI draft assistance uses the existing
Agent bridge and model configuration and remains unavailable without them.

The root `.gitignore` ignores `.env` and `.env.*` with a single negation for
`.env.example`, so a backup like `.env.bak` or `.env.old` is ignored too rather
than committed by a stray `git add -A`. `.env.example` is the only env file in
the repository, and it ships no value that is a secret — the placeholders are
empty strings, and `packages/env/test/root.spec.ts` asserts that they stay that
way.

Generate your own secret. Never reuse one from an example file, a tutorial, or
another environment: `openssl rand -base64 32`.

Customer public-pool reminders can use a dedicated optional system SMTP sender:
`CUSTOMER_NOTIFICATION_SMTP_HOST`, `CUSTOMER_NOTIFICATION_SMTP_PORT` (587 by
 default), `CUSTOMER_NOTIFICATION_FROM`, and the paired
`CUSTOMER_NOTIFICATION_SMTP_USER` / `CUSTOMER_NOTIFICATION_SMTP_PASSWORD`.
Missing or incomplete settings keep email delivery unavailable. Port 465 uses
implicit TLS; other ports require STARTTLS. `MAIL_SENDING_ENABLED=false` also
disables this sender. Configure only the root `.env`; never put credentials in
client configuration. The adapter does not substitute a member's mailbox.

## Separate frontend build output

`APP_BUILD_DIR` optionally selects a separate Next.js output directory for staging a release while another build serves users. Omit it for `.next`; allowed values are `.next` or a `.next-` name containing lowercase letters, numbers and hyphens. Set the same value for both build and start. Configure it through the root environment or process environment, never a package-local `.env`. Separate build directories are ignored by Git. This only separates build files; runtime API and database settings still need their own verification.

## Customer and mail test entry

Run `bun scripts/test-runner.ts unit customer-mail` from `apps/api` for the scoped unit suite. The historical recycle HTTP spec is classified as integration on Windows too. Integration and all modes require a runner-owned isolated database, matching `OWNED_TEST_DATABASE`, and disabled parent sending, synchronization and Agent work; the root preview URL is refused before starting tests. The marker is supplied by the test harness, not a preview `.env` setting. See [standard runner verification](plan/okki-goal-standard-test-runner-verification-2026-10-13.md) for owned local integration examples. No application environment variable was added.

## 开发预览更新（2026-10-15，个人邮箱范围确认后）

Windows 开发预览已更新为 `.next-codex-closeout-20261015`，BUILD_ID `F_yAbFGZGUVInJ4KWpfmr`，构建后 1367 个源文件哈希复核通过，30 秒健康 228 请求、0 失败，根 `.env` 未变；发信、队列、自动同步、后台 Agent 保持关闭。发布证据：`.scratch/codex-closeout-deploy-result.json`。Ubuntu 既有发布和已通过的整机重启验收不变。

2026-10-15 最新决定：管理员创建/删除 CRM 本地子账号；每位使用者在自己的账号下，通过“设置 → 邮箱账号 → 添加邮箱”自行绑定 Zoho/IMAP，仍需具备邮件更新权限。邮箱归属由登录会话确定，凭据加密保存，不要求管理员集中收集应用密码。第二真实邮箱、别名、阅读回执及原站日期/批量上限/角色对照补验均按用户决定暂缓；公网追踪、Google、阿里继续不接入。本轮不再索要这些资料，也不把暂缓项算作已通过。
