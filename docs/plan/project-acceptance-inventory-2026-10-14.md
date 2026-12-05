# 全项目验收盘点（2026-10-14）

> 当前收尾已重新核对：[现状与证据索引](current-closeout-status-2026-10-15.md)。Ubuntu 报价 PDF 配置遗漏已补齐；本期已确认待修/交付 0 项、新增必需资料 0 项。历史模块/邮件计数及下方资料请求仅为历史，已暂缓与范围外不记为通过。Ubuntu 四项开启，Windows 四项关闭；不使用 Git、不访问原站。

> 历史验收快照；当前完成项与用户暂缓范围见 [最新交接](claude-handoff-2026-10-15.md)。个人邮箱由各使用者登录后自行绑定；第二邮箱/别名/阅读回执及原站对照补验已暂缓，旧计数不代表当前故障数。

2026-10-15 最新收尾：管理员添加/删除本地密码账号、公海普通成员全部读取、联系人建议修复与 Agent 执行中恢复均已落地。Windows 预览健康 232/0，Ubuntu 已更新为日常入口、完成独立备份恢复演练与迁移，健康 177/0；Zoho 仅自发自收验证通过，日常后台开关保持 false。3200 永久保留暂不处理，旧数据保留，不接阿里。下方是历史模块级盘点，已补验的具体场景及当前缺资料项目见 [收尾记录](codex-closeout-ubuntu-zoho-2026-10-15.md)，不能继续把旧“未发布/未查远端/缺邮箱授权”当作现状；分类和原站证据计数不重算。

2026-10-15 Claude：管理员管理子账号已上线（`.next-claude-admin-accounts-20261015`，BUILD_ID `Mu3eRw-c2TB5MNkFTKLXI`，228/0）：新建账号（不受登录白名单限制）、重置密码、名下私海客户全部移交、本人修改密码；集成 6 项与真实浏览器全流程通过。预览需先初始化权限管理。见[记录](claude-admin-accounts-2026-10-15.md)。

联系人独立流程已完成隔离验收：SQL 6 项/48 断言、页面 11 个场景、回收规则回归 279 断言通过。修复删除事务沿用已撤销权限、撤权后展示旧缓存两个缺口，并补权限轮询单独变化的隐藏验证。3 处生产源码修复尚未部署，无迁移；真实发信/同步/后台 Agent 仍关闭。C03 整体仍待验，分类 14/1/10/6 和客户邮件 1/19/9 不变。见[联系人验收记录](contacts-independent-isolated-verification-2026-10-14.md)。

联系人、SSO、日历与 Agent 的逐场景清单已补齐，分开已有通过回执、规格待回执和外部待验。联系人独立流程、SSO 成功/失败路径、Agent 历史失败追溯、日历同步边界按优先级列出；本轮只读核查并更新文档，未运行测试或访问原站/数据库、未部署。四个模块仍未验收，分类 14/1/10/6 和客户邮件 1/19/9 不变，真实发信继续关闭。见[逐场景清单](project-four-module-scenario-acceptance-2026-10-14.md)。

README/SECURITY权限口径已按本地代码修正：登录方式、用户准入/成员/资源权限分离、策略开关兼容路径、独立邮箱授权、固定工作区非多租户隔离、Google范围及cron双方法/会话边界。只改文档，未调整权限/配置/数据或部署，未访问原站；文档同步不代表完成安全审计。全项目O03本地文档任务已完成，分类14已实现/1未实现/10未验收/6范围外，客户邮件1/19/9不变。见[核对记录](project-auth-documentation-review-2026-10-14.md)。

初始全项目盘点仅只读核查源码和已有文档；后续联系人任务已完成隔离测试并修复3处源码，详见顶部验收记录。临时库与测试服务已清理，不修改预览业务数据、配置，不访问原站/供应商，不部署、不使用git。真实发信、自动同步和后台Agent继续关闭。

## 口径

- **已实现**：有本地可定位实现，并在本文明确限定范围内引用已有验收记录。不是完整原站一致或所有路径已验。
- **未实现**：有明确当前功能缺口及源码/验收表依据；不因为找不到单独页面或测试回执就贴此标签。
- **未验收**：实现存在，但重要运行/外部/角色/交付结果未证。一个模块可以代码已实现仍主分类未验收。
- **范围外**：用户不纳入本轮开发/验证；另外写明代码存在或未实现，不能用范围外掩盖真实情况。

表中31条为本次按业务/工程职责划分的盘点单元，不是30个Nest模块或全OKKI功能总数，不能计算开发完成百分比。现有客户邮件29项/40编号口径独立，仍1已关闭/19本地已验收原站证据不可得/9待验收，两未知另列。

## 静态证据覆盖

枚举36个API路由文件、35页面入口、最初407个App/API .spec/.test规格文件；本轮新增1个SQL规格，当前408个；1021个非测试源码/架构文件SHA-256快照（含Prisma结构/迁移和工具，不等于生产TS文件数量）。核对AppModule实际导入、核心router/service及页面、模型和已有记录；不是逐行审完所有代码或完整运行验收。测试规格存在不表示运行成功；初始盘点新运行测试数0，后续联系人最终SQL验收6项48断言、相关回归1项279断言及组件页面11场景通过。

私有机器清单.scratch/project-acceptance-inventory-20261014.json包含全部路由别名/Query/Mutation数量、页面、规格及源摘要。过滤混合Windows路径后重新生成，早期统计不采用。架构真源为[外贸CRM](foreign-trade-crm.md)、CONTEXT.md及现有代码；[旧CRM计划](crm-plan.md)已明确Superseded，README/SECURITY已按代码修正，历史旧说明不能作为当前权限实现真源。

已读AGENTS、API/设计/环境/Agent规则、相关NestJS/Prisma/BetterAuth技能及no-ai-slop；本次不新增API代码或依赖，因此不联网查版本或修改配置。

## 模块分类

| 编号 | 模块 | 主分类 | 实现/验收范围 | 本地可定位依据 | 剩余/限制 |
| --- | --- | --- | --- | --- | --- |
| A01 | 登录、工作区、成员入口 | 已实现 | 本地登录/跳转有限范围已有验收，非所有登录方式 | apps/app/proxy.ts；apps/api/src/workspace/；apps/app/test/onboarding-gate.spec.ts | SSO与真实Google登录另列，不能借登录门验收全关 |
| A02 | 企业SSO | 未验收 | 配置/注册/删除及登录选项实现存在 | apps/api/src/sso/sso.router.ts、sso.service.ts；settings/sso/page.tsx；apps/api/test/sso.spec.ts | SSO配置/权限单元已有通过日志；成功注册/删除、真实OIDC回调待验；SAML注册范围待明确 |
| A03 | 角色、权限、组织层级、邮箱委托 | 已实现 | 本地角色/撤权/旧上下文等已有隔离证据 | apps/api/src/access/、access-hierarchy/；mailbox-revocation.integration.spec.ts；客户邮件验收表 | 原站跨角色完整对齐未证；README/SECURITY说明已同步，非完整安全审计 |
| C01 | 私海客户列表、详情、资料管理 | 已实现 | 本地范围已有SQL/页面记录，不等于每个原站细节已关闭 | apps/api/src/companies/companies.router.ts；companies/page.tsx；验收表C2/C3等 | C1多联系人查重源行为未知；源码存在不替代原站证据 |
| C02 | 公海列表、跨页选择、详情权限 | 未验收 | 本地实现与补验完成 | customer-pool.router.ts；companies/public/；C6跨页与C14补验文档 | C6缺201隔离客户/A-B/执行恢复授权；C14缺非管理员、指定客户/详情自动写授权 |
| C03 | 联系人独立列表/详情与资料 | 未验收 | 实现存在；独立搜索分页、保存刷新、撤权与删除关联本轮已验 | apps/api/src/contacts/；contacts/page.tsx及[contactId]/page.tsx；contact-details-input.spec.ts | 独立列表/详情核心流程已隔离验收；enrich/decideFact与Agent边界、完整登录/Next链仍待补验，修复未部署 |
| C04 | 客户归属、跟进人、共享、容量与回收 | 已实现 | 限定本地规则已有验收 | customer-ownership.router.ts；customer-resource-sharing.router.ts；customer-recycle.router.ts；C5/C8/C10记录 | 原站角色写入与历史规则不能由本地回归推导 |
| C05 | 客户导入、导出、文档、列表偏好 | 已实现 | 已有本地隔离/页面证据 | customer-import.router.ts；customer-export-jobs.router.ts；companies/服务；C3/C6/C13记录 | 非所有操作共用200上限；文件存储可选能力，跨客群偏好按决定不做 |
| C06 | 操作历史、真实字段审计 | 已实现 | 新增真实历史/审计有实现与记录 | apps/api/src/companies/customer-company-history*；customer-contact-history*；验收表C11 | 旧历史回填无可靠来源，保留未知，不伪造 |
| C07 | 跟进、待办、本地客户日程 | 已实现 | 限定本地SQL/页面与权限回归有证据 | companies/tasks/page.tsx；customer-schedules.service.ts；customer-following与schedules记录 | Google真实日历和真实邮件提醒分别未验；日程代码不等于已联调 |
| C08 | 建档建议、接受/筛选与本地负载 | 已实现 | 本地接受、权限、查询与负载已验 | customer-filing-advice.router.ts；companies/archive-advice/page.tsx；C15记录 | 原站建议算法/评分不可见，不能宣称一致 |
| C09 | 本地邮件Tips、真实保存企业资料卡 | 已实现 | 私海/公海、分页、撤权、简繁英已有记录 | okki-m6-c7-status-review-2026-10-14.md；customer-mail-trail.router.ts | 外部Tips另列范围外；真实追踪环境关闭，不误报空卡片为故障 |
| M01 | 邮件副本、会话、列表、写信草稿/附件 | 已实现 | 本地限定行为已有SQL与组件/页面验收 | google.router.ts；mail/；mail/compose/page.tsx；既有M1/M2a/M13记录 | 真实发送/第二邮箱/供应商同步不能由草稿模拟关闭 |
| M02 | 邮箱连接、多邮箱、别名、删除恢复 | 未验收 | 本地实现与最新隔离补验通过 | mail-accounts.router.ts；zoho/；M3b/M4/M7记录 | 专用测试邮箱/连接同步操作授权缺失；模糊旧Zoho身份保留不迁移 |
| M03 | 邮件高级搜索及日期边界 | 未验收 | 本地及部分原站证据完成 | mail-search.ts；mail-search-midnight.spec.ts；M5授权Date取证 | 导出+0800已证；原始头保真/实际筛选时区/精确午夜未证，不重复导出 |
| M04 | 下属邮件范围、分组与个人时区 | 已实现 | 本地范围与页面链完成，原站口径差异保留 | mail-subordinates.router.ts；mail/subordinates/page.tsx；M6归档 | 原站单封/本地会话差异保留；自动标签算法未知 |
| M05 | 定时、群发、自动回复、回执与追踪 | 未验收 | 队列/租约/去重/撤权/资格/解析本地覆盖存在 | mail-automation/；mail-settings/auto-reply；mail-read-receipt与tracking规格 | M8/M9实际投递、间隔/像素外链及供应商结果暂缓 |
| M06 | 桌面通知、邮件偏好、模板、快捷文本 | 已实现 | 本地通知用户确认、复制及模板页面已验 | mail-settings/；mail-library/；M2b/M10/M13记录 | 原站隐藏页策略、保存导航/PDF契约等证据不足，19项不能算原站已关闭 |
| M07 | 公海邮件提醒实际交付 | 未验收 | 基线及禁发/UNKNOWN边界本地已验 | customer-pool-notification-delivery-closeout.integration.spec.ts；M11记录 | 实际交付与原站回执缺证据；发信关闭，不自动重发不确定状态 |
| G01 | Google日历/会议联系人链 | 未验收 | calendar客户端、同步、匹配与会议任务权限规格存在 | google/calendar.client.ts、calendar-sync.service.ts；calendar-meeting-task-access.integration.spec.ts | 真实日历授权、事件同步/状态、用户可见端到端回执尚未整体确认 |
| G02 | Agent对话、研究、建档、预算与调度 | 未验收 | apps/agent独立应用与工具/技能/调度存在 | apps/agent/agent/tools/、schedules/、lib/capabilities.ts；conversations/；docs/agent.md | 后台关闭是用户约束，不是未实现；持续运行/真实研究提供方和业务闭环未在当前环境验收 |
| X01 | 产品目录、规格、类别、变体及配置 | 范围外 | 实现存在，完整验收未确认 | apps/api/src/products/；products/page.tsx/settings；product-catalog和configuration规格 | 用户本轮不开发；不把已有实现删掉或重建，若纳入另做逐功能盘点 |
| X02 | 询盘、报价、样品、订单、付款与单证 | 范围外 | deals实体/业务路由/服务与页面实现存在 | deals.router.ts：quotation/sample/order/payment；sales-order-document*；docs/plan/foreign-trade-crm.md | 完整生命周期/金额/单证导出验收未确认；邮件报价预填已验不证明交易全链 |
| X03 | 仪表盘、统计及客户跟进分析 | 范围外 | dashboard真实查询及summary接口、页面和规格存在 | dashboard.service.ts/router.ts；[slug]/page.tsx；dashboard-workbench.spec.ts；companies/[companyId]/analytics/followups | 完整指标口径/权限/展示验收未确认；本轮不开发或运行统计 |
| X04 | 外部企业联系人/关键词/工商身份匹配 | 范围外 | 对应原站外部数据能力未实现；用户不开发 | okki-c7-contact-keyword-tips-evidence-2026-10-13.md；企业卡契约 | 需要可信数据来源和匹配决定；现有本地真实资料卡不能替代 |
| X05 | 云空间/日报周报月报/报告通知等 | 范围外 | 按用户决定不实现；不据名称猜有实现 | 验收表M11b/M16及用户范围决定 | 不列入当前必做工程积压 |
| X06 | 范围外模块完整繁体覆盖 | 范围外 | 现有翻译能力及部分界面完成，非全站证明 | okki-m13-remaining-verification-2026-10-14-i18n.md；交接观察约60处language===zh | 数量是历史观察未本轮复点；不能仅搜分支判断都是缺陷 |
| U01 | 真实阿里询盘接入/自动建档 | 未实现 | 外部接入未完成，用户暂缓；已有邮件摄取/线索解析不等于官方接入 | 验收表C4；mail-lead-intake.service.ts | 外部账号、接口及权限/来源契约均未验；当前不接真实阿里 |
| O01 | Windows隔离预览、监督和测试工具 | 已实现 | 有构建、重启、健康及清理回执，有限本地范围 | tools/local-runtime/；docs/environment.md；M4发布232/0 | 本轮未健康探测；开机自恢复/卡死检测不能从监督子进程重启推导 |
| O02 | Ubuntu交付、正式环境恢复与验收 | 未验收 | 10月5日部署/迁移/备份有旧记录 | ubuntu-lan-deployment-2026-10-05.md | 未查远端；最新代码是否已同步、证书/登录/业务、Agent历史恢复及备份恢复演练未确认 |
| O03 | 当前安全/架构说明及全项目验收索引 | 已实现 | 本次README/SECURITY已按当前认证/策略/邮箱边界同步，索引已建立 | project-auth-documentation-review-2026-10-14.md；README.md；SECURITY.md及本地源码 | 文档同步已完成，非完整安全审计或所有模块端到端验收；新变动需更新说明 |

路径相对仓库根目录；详细清单中的文件和规格可直接定位。目录/符号路径用*表示对应一组实现文件，不冒充独立文件名。

## 当前优先级与剩余工作

| 优先级 | 工作 | 本轮结论 | 后续条件 |
| --- | --- | --- | --- |
| 已完成 | 同步README/SECURITY及当前架构/权限说明 | 按登录准入、工作区角色、策略兼容、独立邮箱权限和会话边界修正 | 见project-auth-documentation-review-2026-10-14.md，不重复列开发待办；安全与真实联调仍另验 |
| P1，可本地 | 四模块后续隔离验收 | 逐场景清单及联系人独立核心流程已验；下一步SSO成功/失败、Agent旧失败追溯及日历同步边界 | 后续先核对已有回执；新本地场景才隔离验证。SSO/Google/研究提供方真实结果需账号/授权 |
| P1，需要材料 | C14角色、公海客户；C6隔离集合；M3b/M4/M7专用邮箱 | 已明确缺材料与具体授权；不重复开发已验功能 | 按授权清单准备，不改原站角色/客户造样本；M4真实连接继续暂缓 |
| P2，可本地复核 | 隐藏联系人Tips通用错误、冲突英文提示 | 最新Claude交接的待复核观察，不是本轮确认缺陷；已有部分翻译及权限拒绝验收 | 用明确触发路径对照源码/已有截图；若确有体验缺口再单独修复隔离验收，不再次验收无关功能 |
| P2，需要交付范围 | Ubuntu最新版本与正式环境验收、备份/恢复、Agent旧历史 | 旧部署记录并非当前健康或版本证明 | 后续明确是否核查远端、允许的只读/部署/演练范围；本轮不登录远端或部署 |
| P2，按约束暂缓 | M8/M9/M11及真实别名投递、后台研究持续运行 | 当前关闭发送/后台；代码存在不证明真实交付 | 专用账号、收件方/数据源、具体联调/发送/研究授权；不会自行打开 |
| P3，等新证据 | M5原始头保真/具名区/精确午夜、M2c/C1源行为 | 已有证据不足，用户决定不重复导出；不是已发现代码缺陷 | 只有新有效材料才重开，不重复相同缓存/样本取证 |
| 保留，不清理 | 3条无主联系人、约28条旧孤立AgentTask | 缺拥有/来源证明；历史数量，本轮未查业务库 | 不用“无归属”认定可以删除；需可定位归属与清理范围 |
| 范围外 | 产品、统计、交易、外部企业Tips、真实阿里接入等 | 本轮不开发，存在实现与未实现部分分栏保留 | 用户重新确定范围后才能作为工程积压；不从当前9项偷换成全项目完成 |

## 客户邮件9项继续保持

M3b/M4/M5/M7/M8/M9/M11/C6/C14。详见[当前交接](codex-handoff-current-2026-10-14.md)、[验收表](okki-acceptance-matrix-2026-10-12.md)与[授权清单](okki-authorization-checklist-2026-10-14.md)。19项本地已验源证不足不重新列为未开发，M6/C7归档保留。原站与本地未完全闭合30项仅针对该既有编号范围，不是本表31个盘点单元，二者口径不同。

## 本轮交付与限制

交付模块分类、逐场景清单、联系人隔离验收和交接入口。初始盘点未获取业务数据；后续联系人拥有的8次测试数据库均删除核实，组件浏览器上下文与临时服务已关闭，未触碰3条无主联系人。当前预览版本沿用.next-codex-m4-identity-20261014，232/0为既有发布回执，不是新健康检查。验收空白不改为通过，不把未实现范围强行开发，不改根.env或浏览器权限。

2026-10-15 Claude：联系人修复已发布，随后连同本轮修复再发布为 `.next-claude-verification-fixes-20261015`（BUILD_ID `9f7lQ7vkQFYBhfqzXYW0w`，228/0，Agent 已重建）。P1：Agent 旧 5 失败为缺迁移环境问题，当前全套 235/0（修复 recordFact 并发取消返回原始 40001）；SSO 注册/读回/删除/失败映射 7 项通过，发现真实公网 IdP 须加入 APP_URL 才能注册（待用户决定）；日历修复超过 5 页永不完成、状态反转与游标无 CAS，及全天会议美洲时区显示前一天。P2：草稿冲突英文与隐藏联系人 Tips 通用错误已修。分类 14/1/10/6、客户邮件 1/19/9 不变。见[验收记录](claude-deploy-p1-p2-verification-2026-10-15.md)。
