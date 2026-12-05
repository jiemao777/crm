> 2026-10-21 本机最新：批次 22E 已上主预览 `.next-customer-r53-batch22-r2` / `OSZmTw9t_bjKvdKXxtYFJ`；QA `.next-customer-r53-batch22-qa-r3` / `GXHGlZC2i8CoI62zWdmZp`。[旧构建 B](customer-build-cleanup-handoff-r53-batch22b.md)已删确认清单 224 个，约 17.65 GiB；[动态分组 E](customer-timeline-groups-handoff-r53-batch22e.md)已按原站明确范围对齐：本月“最近”、本年其他月份按月、往年按年。此前 [数据排查 A](customer-data-audit-handoff-r53-batch22a.md)、[详情收口 C](customer-detail-handoff-r53-batch22c.md)、[最近动态列 D](customer-latest-activity-handoff-r53-batch22d.md)继续有效。四项开关 false，根配置与主库业务摘要未变，未提交 commit。

> 2026-10-21 批次 22 原计划：[开发计划](customer-parity-plan-r53-batch22.md)。六项决定已获用户答复；逐项结果与剩余门槛以上述 A/B/C/D 交接为准。

> 2026-10-21 本机最新：[批次 21 收尾与抽屉表头](customer-drawer-summary-handoff-r53-batch21c.md)。阶段/类型/标签往返通过；21A+21B+C 及详情各标签原站对齐已上主预览 `.next-customer-edit-r53-batch21-r3` / `D4E41dp_syh6X_U1xvKP-`；QA `.next-customer-edit-r53-batch21-qa-r6` / `foQY0KYiZ5q1VR4PYtEkC`。未提交 commit。

> 2026-10-21 汇总交接：[r53 客户模块交接](customer-parity-handoff-r53-2026-10-21.md)（批次 18/19/20/21A/21B 状态、构建号、未完成清单、QA 数据恢复情况）。

> 2026-10-21：批次 21A「统一跟进人/负责人」进行中，交接见 [跟进人统一交接](customer-followers-unify-handoff-r53-batch21.md)；本轮只把列表“跟进人”列切到多人名单编辑器，下拉项与写入往返待验证。

# 客户详情原站对齐：当前交接

> 2026-10-21 本机最新：[批次 20 表头对齐与行内编辑](customer-list-header-edit-handoff-r53-batch20.md)。表头列分隔/排序图标/操作列阴影按原站取样对齐；列表分组、跟进人可行内编辑，详情页表头星级/分组/跟进人可编辑。主预览 `.next-customer-list-r53-batch20-r1` / `-dTAj0i3sO2GafWDfVt9K`；QA `.next-customer-list-r53-batch20-qa-r1` / `XGMcCHzrVMViz3Njdjp5Q`。未提交 commit。

> 2026-10-20 本机最新：[批次 17 抽屉布局与标签导航](customer-drawer-layout-handoff-r53-batch17.md)。标签栏可拖动横向滚动条、点左右按钮，保留背景和筛选；11 标签读取及主要交互、桌面和 390px 已验收。主预览 `.next-customer-detail-r53-batch17-r2` / `NHuf7s4ULBXmdqeB4Gt9X`；QA `.next-customer-detail-r53-batch17-qa-r2` / `I4oPiEo0ohfhdcST9q-ZW`。统计权限误报已修复并重启 API；未提交 commit。原站取证与本地适配边界见交接。

> 2026-10-20 本机最新：[批次 16 抽屉恢复](customer-drawer-handoff-r53-batch16.md)。客户名称普通点击与行点击恢复右侧详情，列表背景及筛选保留。主预览 `.next-customer-drawer-r53-batch16-r2` / `6TFWIKW5lkrIfLVN7GYH6`；QA `.next-customer-drawer-r53-batch16-qa-r2` / `rHI-MdhFthEOSQvjAxZar`。本批验收及原站差异见交接；未提交 commit。下方旧版本均为历史。

> 2026-10-20 最新状态：r53 四个批次与整体收口回归全部完成，未提交 commit。回归结论见 [整体收口回归](customer-parity-regression-r53.md)；各批交付见 [批次 7](customer-assistant-detail-handoff-r53-batch7.md)、[高级筛选](customer-list-filters-advanced-handoff-r53.md)、[跟进与关联业务](customer-followup-relations-handoff-r53-batch9.md)、[文档与邮件](customer-documents-mail-handoff-r53-batch10.md)。以下暂停及旧构建记录仅为历史。

> 2026-10-20 暂停交接：[r53 暂停交接](customer-parity-handoff-r53-paused-20261020.md)。批次 2 已实现并在生产构建验证，未切换主预览/QA，未提交。
>
> P3 收件人禁用/疑似无效：[P3 方案](mail-recipient-suppression-p3.md)。先完成最新跨模块回归，再做 P3.1/P3.2；P3.3/P3.4 等退信数据源。

## 后续计划：r53 批次 2 已完成普通筛选与表格设置

**本批入口：[r53 批次 2 交接](customer-list-filters-handoff-r53-batch2.md)**。普通筛选可支持字段、客户星级、表格设置和列设置已完成并在生产构建上验证；高级筛选和缺契约字段暂缓，随后按 [r53 执行交接资料](customer-parity-execution-handoff-r53.md) 进入批次 3。

下一阶段以 [r53 对齐计划](customer-parity-followup-r53.md) 为准：批次 1 剩余项、高级筛选、关联业务数据和真实 AI 按计划暂缓。真实 AI 验收等待当前模型额度恢复。

## 最新运行：r53 批次 3 首轮

主预览：`.next-customer-analytics-r53-batch3-r1` / `hV_kGEtM2wxC2u2ZqmFU_`。QA：`.next-customer-analytics-r53-batch3-qa-r2` / `juL5OOg5DS7GMZg_MMA4T`。两边包含已验收的批次 2；批次 3 分类顺序与文字已对齐，完整范围仍见本轮交接。未提交 commit。

## 历史运行：r53 批次 2（普通筛选与表格设置）

生产构建 `.next-customer-followup-r53-batch2-r1` / `F3nZrfwux-qjNIW9a8_UW`，在 3203 端口实际打开列表、表格设置、列设置和星级筛选通过。普通筛选恢复标签在上布局；新增客户星级 facet（`rating=1..5|unassigned`）；设置面板补齐标签管理、客户设置、客户字段管理三个真实链接；行高/列宽、斑马纹、竖向分割线写入 URL 并在刷新后保持；列设置弹窗 688×425，标题随视图变化，打开时关闭设置浮层。API 星级测试 5 项通过，`@crm/ui`/`app`/`api` 类型检查和生产构建 TypeScript 通过。范围、字段映射、证据与剩余缺口见 [批次 2 交接](customer-list-filters-handoff-r53-batch2.md)。

主预览 3200 与独立 QA 3320 仍运行批次 1 构建，批次 2 未切换；3203 是本次构建后验证端口，不是新的长期预览。

## 历史运行：r53 批次 1（详情与批量写跟进）

主预览 `.next-customer-followup-r53-batch1-r4` / `bUVH6qqMKrW6mqdJksqeu`。独立 QA 批量最终构建 `.next-customer-followup-r53-batch1-qa-r5` / `32ubYY5P8joUjHGSBSayv`；详情写入在 QA 前一构建 `nH2lyuX1HfxzOPQwbRqwg` 完成并在 `3joR-7_UU-7SVYv09GE6P` 读回，批量写入在 r5 完成。详情写跟进补折叠/展开、灰壳白编辑器、类型下拉、模板入口、@、附件/图片、联系人、取消/提交；批量写跟进补 360px 紧凑壳、快捷文本、@/附件/图片、主联系人、日程、取消/失败留稿。QA 验证了详情富文本、联系人和附件保存与刷新，类型切换留稿，取消无写入和失败留稿；批量验证了快捷文本保存/插入、提及、附件与内嵌图片、日程、主联系人路径、取消、失败留稿和刷新读回。主预览多选 20 个客户打开了批量弹窗，但未提交多客户写入。应用 15 项测试、API 3 项测试、类型检查与主预览/QA 构建通过。关联业务数据、详情快捷文本/日程、批量按客户选联系人和 AI 入口未做。范围与边界见 [批次 1 交接](customer-detail-handoff-r53-batch1.md)。

## 历史运行：r52（AI 助手侧栏）

主预览 `.next-customer-sidebar-r52-done-reviewed` / `uKVRHYwHCWlzTLMjKqPes`。400px全高侧栏、八任务入口、历史搜索、展开模式、多行草稿与附件已补齐并实际打开验证。452测试通过，类型及构建通过。模型保持不变，本地真实生成未调用；完整业务能力映射及额度恢复后的生成/取消补验见 [r52交接](customer-detail-handoff-r52.md)，不能把侧栏入口等同于原站所有业务集成。

主预览四项开关false，根`.env`和主库业务摘要不变；独立Agent沿用r51。原站智能配置取证时曾自动启动，已停止，具体事实见r52，不表述为原站零生成请求。

## 历史运行：r51（AI 字段覆盖与邮件生成）

主预览 `.next-customer-sidebar-r51-reviewed` / `bo05HLK6gxbSXWqDlz7sX`。已补字段双栏对照、勾选、人工编辑及事务覆盖；邮件点击生成、失败重试、审阅编辑和接入现有写信窗口。已实际打开主预览与隔离非空页面验证，449 前端测试、6 监控/动作测试通过。模型未改，真实生成按用户决定待额度恢复；模拟成功不算真实模型验收。详见 [r51 交接](customer-detail-handoff-r51.md)，包括原站 AI 助手侧栏与本地审阅窗的适配边界。

独立监控 Agent 为 `.pi-runtime/customer-monitor-r51-reviewed`，2012；原四项开关 false，主库四表摘要和根 `.env` 不变。模拟服务已停止，QA bridge 已恢复离线。

## 历史运行：r50（侧栏计数、公海预警与 AI 监控）

当前 `.next-customer-sidebar-r50-done` / `VTDimkr3FO3U_um7ZnX8S`。保存客群计数与未来七天公海预警已接通；AI 分类、可追溯依据、忽略、失效、持久队列与独立定时开关已实现。app 449 项与新增监控 4 项测试通过，主预览和隔离页面已检查。**当前模型额度耗尽，用户选择保留模型，真实 AI 成功及十二小时定时刷新待额度恢复后验收；字段覆盖、一键生成邮件仍未复刻。** 详见 [r50 交接](customer-detail-handoff-r50.md)。

独立监控 Agent 2012 已启动，仅监控专用开关启用；原四项后台／收发开关仍关闭，根 `.env` 不变。与旧 API/App-only 回执的区别见 r50，勿误判成 Agent 未运行。

以下为历史版本与历史验收范围。

## 历史运行：r49（客户列表左侧栏）

当前 `.next-customer-sidebar-r49` / `Mrnh1Rzu9aciC3zVxuLC-`，已修正侧栏筛选字段堆叠、常用条目数量及“全部客户”重置行为。449 测试、类型检查、生产构建与真实桌面/手机验证通过。见 [r49 交接](customer-detail-handoff-r49.md)。以下 r47 为此前十二项验收基线。

后续未对齐项与执行顺序见 [r48 分类计划](customer-parity-followup-r48.md)：分 UI、交互与功能，区分已确认差异、待核对证据及本地适配；本轮只写计划，运行版本仍为下方 r47。

## 最新：r47（已接管、重建并完成十二项页面检查）

当前主预览：`.next-customer-takeover-r47-final` / `jDdWBkb9ePCTxioT-1sBV`，http://localhost:3200/ingcho/companies 。supervisor 20228，API 41716，App 66464。

- app **449 通过 / 0 失败**；app/api/ui 类型检查与主预览、隔离 QA 生产构建通过。
- 实际原站对照修正了数据分析标签顺序；实际横滚修复选择列被样式覆盖、关注列未固定造成的名称跳动；补标签搜索无结果提示。
- 本地联系人动态报错来自漏应用的既有 migration。备份后补齐，关联邮件已正常显示；主库迁移 172，业务数量与最终切换前后摘要一致。
- 原站与本地十二项检查、截图、运行回执、具体能力边界见 [r47 完整交接](customer-detail-handoff-r47.md)。**页面验收不等于原站全功能复刻或真实业务提交验收**。
- r44 所列详情导出、行删除、复制链接三项仅为猜测；当前原站账号未显示这些入口，不据此补造功能。

以下为历史记录，构建号与“仍未验证/阻塞”状态均不代表当前状态。r46 对分析标签的判断及只查 sticky 类的固定列结论已在 r47 更正。

## 最新：r46（真实页面验收已开始）

当前运行 `.next-customer-tabs-r46` / `bWlBdoTUdaBT2hLxMQLHI`（已安全替换上一版 `.next-customer-owner-20261019-r1`；业务数据 27/25/1063/1、迁移 171 前后一致，四旗 false）。

- **测试**：4 个历史失败已逐项判定并处理（1 个实现修正：数据分析标签位置；3 处过期断言更新），**449 测试全通过**，三端类型检查与构建通过。
- **真实页面已验证**：客户详情页（标题/公司名/标签入口/负责人等）、详情内集中编辑弹窗（五段齐全）、真实数据下的标签弹窗（搜索 + 已选计数 + 「尚无可用标签」空态）、列表列头排序（descending→ascending）、表格横向滚动与名称列 sticky（left:48px）、每页条数 20 条/页。
- **仍未验证**：筛选应用与清除、表格设置菜单、固定列完整滚动、第 1 项其余弹窗（分组/成员/公海原因）、第 3/4/6/7/8/9/10 项真实页面、窄屏回归；原站对照因 `bsk tab borrow` 超时未取得。

以下 r45、r44、r42…r20 及更早段落是历史记录；其中「12 项完成」仅指代码与隔离测试，不代表原站对照或真实页面验收完成。

## r45 阻塞记录（历史）

预览曾被另一会话占用（`.next-customer-owner-20261019-r1`）；用户确认该版本可被替换，r46 已接手。

## r26 联系人更多菜单（历史）

概览联系人卡片新增 ⋮ 菜单：设为主要联系人 / 打开联系人。详见 [r26 交接](customer-detail-handoff-r26.md)。


以下 r25、r23、r22、r21、r20 及更早段落是历史记录，不代表当前运行版本。

## r25 抽屉拖动调宽（历史）

桌面客户抽屉左缘可拖动调宽；实测拖宽后背景工作区宽度不变、刷新恢复、窄视口无横向溢出。详见 [r25 交接](customer-detail-handoff-r25.md)。

## r23 双路径与动态搜索排序（历史）

名称列改为链接打开完整详情页、行点击仍开抽屉；客户动态新增搜索与最新/最早排序，明确标注只搜索已加载内容；客户分类进入历史显示；无 assign 权限时改负责人被服务端拒绝。详见 [r23 交接](customer-detail-handoff-r23.md)。

## r22 集中编辑补验（历史）

r22 接 r21：补齐隔离库集成测试（组合保存、必填回滚、未知字段拒绝、重复警告确认、撤权拒绝），并把 `customerType` 补进客户历史与两处历史标签。诊断中发现 r21 的真实回归：改客户分类会因历史允许字段里缺 `customerType` 抛 ZodError 拒绝保存，已在 r22 修复。详见 [r22 交接](customer-detail-handoff-r22.md)。

## r21 完整集中编辑（历史）

r21 把集中编辑从 11 个基础字段扩到负责人、客户分类/客户类型/客户阶段/客户来源、国家/地区与城市、自定义字段，全部进入同一次 `companies.update`（服务端同一事务）；断点重挂载（Sheet ↔ Drawer）时保留草稿并自动恢复对话框，记录数据变化则丢弃过期草稿。负责人段只在记录 `assign` 权限下出现。app 新增 19 项、API 新增 5 项测试，app 全量 419 测试、类型检查、独立构建与安全切换通过；业务摘要/根 `.env` 未变，四旗 false，Agent 未启。浏览器只读核实对话框四段、跨断点草稿保持、取消不写库。详见 [r21 交接](customer-detail-handoff-r21.md)。

## 最新其余标签页（未整体完成）

当前运行 `.next-customer-tabs-r20` / `mbVdSPhvXy9ajdFDJkVu2`。r20修复客户抽屉打开时挤压背景：移除600px让位规则，补源站左侧阴影，保持fixed/600px/无灰遮罩和既有z-index。1536视口实测工作区开关前后均1432px、表格容器均1400px；编辑弹窗可正常覆盖，390手机无横溢出。12测试43断言、类型与构建切换通过，业务摘要/.env/四旗不变。证据`.scratch/customer-tabs-r20/`，桌面最终截图为desktop-settled.png。以下为保留的r19能力。已增加任意可见私海候选搜索/分页/跨页选择，固定保留当前客户，复用逐字段预览及版本快照确认；不再限定重复组。55测试202断言/类型/构建/隔离冲突与保存/真实桌面手机只读验收通过，未合并真实客户。r18的11基础字段集中编辑、r17 Tips合并流及权限修复、r16资料文档历史布局保留。完整集中表单（负责人/分类/地区/自定义字段）、外部匹配/关键词推荐、动态专有能力仍未齐；AI继续暂缓，不宣称整体完成。详见[其余标签页阶段交接](customer-tabs-reproduction-2026-10-18.md)。下方r10为动态阶段记录。

## 最新动态复现

当前运行 `.next-customer-activity-r10` / `F-ZULGLK5MGHUKVgKIRyR`。用户明确要求原站效果，r9自主折叠方案已废弃：r10将真实邮件按sentAt跨会话排序后逐封显示在年份时间轴上，默认显示图片预览和文件卡，保留展开全部附件；bsk桌面/手机已验。已做写跟进优先、计划日程、年份折叠、邮件卡片/会话历史/图片附件；bsk验证真实邮件与移动端。详见[动态复现及边界](customer-activity-reproduction-2026-10-18.md)。模板、搜索排序、原站专有AI及打开统计仍未复现，不能视为全功能完成。

## 最新：用户批准自设计视觉稿

用户改为要求自主设计，已批准 `generated-images/image-2026-10-18T09-38-10-841Z.png` 并授权代码复现。当前已运行r6，客户列表与抽屉外观不再要求逐像素复制OKKI；业务功能与权限合同保持。交付证据、差异与验收见 [确认稿复现](customer-approved-visual-2026-10-18.md)。以下r3及原站对齐记录为历史，不是最新运行构建。

## 最新修正：客户行打开抽屉

现运行 `.next-customer-detail-r3` / `WbAS_Oo7xpctnTaLNVR6l`，已替代下方r1。客户列表行点击改回record URL状态打开抽屉，桌面宽600px、无灰遮罩，保留完整详情入口；不再把客户行点击全部跳转整页。联系人/询盘抽屉保持原尺寸。移除客户抽屉双栏摘要，将日程放入动态页，邮件重建移入更多操作。表头折行高度已修复；r2的裁切失败截图保留。

实际1920×975验收：抽屉x1320/宽600/高975、标题y14未裁切、背景列表20行仍保留、遮罩0；编辑转资料，在抽屉内点击名称可进入文本编辑器，未改值或提交；关闭后URL回到列表，退出动画中的DOM不作已销毁证明。15测试/53断言及类型检查、构建通过，切换前后业务摘要不变、四开关false。

证据目录：`.scratch/customer-detail-preview-r3/`，源站入口纠正：`.scratch/customer-detail-drawer-check/FINDINGS.md`。仍有差异：原站名称链接独立页与行抽屉双路径、本地名称单元格当前随行打开抽屉；原站集中编辑弹窗尚未实现；动态年份/邮件卡片、抽屉顶部紧凑资料与拖动宽度尚未完整对齐。不能称全部修复。

## 用户范围

用户要求指定OKKI客户详情的界面和功能全部对齐。仅验收简体中文，英文和繁体不投入本轮工作。原站只读；不在真实客户上试合并、删除、发送或付费AI。保留现有权限与数据保护，不自动恢复暂停的后台能力。

## 本地已运行版本

- 地址：http://localhost:3200/ingcho
- 构建目录：`.next-customer-detail-r1`
- BUILD_ID：`Vf1KT2WBsQR0oRoPlBWUT`
- 原版本`.next-design-20261018-r3`保留。
- API/App-only，四项发信/同步/Agent开关false；Agent2012无监听。
- 根.env未改；next-env.d.ts构建后恢复。
- 切换前后公司27、联系人25、邮件1063、邮箱1的完整行摘要一致；迁移170未变。

证据：[构建](../../.scratch/customer-detail-preview-r1/build.json)、[切换](../../.scratch/customer-detail-preview-r1/switch-result.json)、[验收范围](../../.scratch/customer-detail-preview-r1/acceptance-scope.json)。

## 实际浏览器核实

在1920×975、简体、已有SnapSpice客户上，已核实列表打开完整详情、480px左栏、标签顺序、AI摘要位置、联系人管理入口存在、文档无横向溢出。邮件时间线图标计算样式为青色rgb(8,155,184)，浅青圆底rgb(216,242,247)。点击编辑会激活资料页；合并弹窗显示当前客户范围及真实无重复状态。未填写或提交数据。

截图：[本地当前详情](../../.scratch/customer-detail-preview-r1/detail-live.png)。不是原站同一客户的数据，不用空字段冒充原站字段缺失，不复制原站业务记录。

## 未完成清单：不得称为全部对齐

| 项目 | 当前状态 | 下一步 |
| --- | --- | --- |
| 编辑 | r21已集中保存基础字段、负责人、分类、来源、地区、自定义字段（同一 `companies.update`）；跨断点草稿保持已实现 | 隔离库补组合保存、失败留草稿、重复确认、撤权与必填拦截 |
| 合并 | r19已支持任意可见候选、跨页选择、逐字段预览及版本确认，固定保留当前客户 | 任意切换保留客户不在已实现范围；未做真实业务库合并 |
| 时间线 | r10已逐封邮件倒序、年份分组、真实附件 | 模板、搜索排序及专有追踪能力仍待；年度计数只表示已加载 |
| 跟进输入 | 详情与批量均已验收（r53 批次 1）：详情折叠/展开、富文本、类型留稿、联系人、附件/图片、取消/失败留稿；批量 360px 壳、快捷文本、@/附件/图片、主联系人、日程、取消/失败留稿 | 关联业务数据、详情快捷文本/日程、批量按客户选联系人、多客户部分失败；见 [批次 1 交接](customer-detail-handoff-r53-batch1.md) |
| 邮件动态重建 | 已移至更多操作，能力保留 | 不再作为未实现布局项重复改造 |
| 联系人 | 名称、邮箱、主标记、写信和管理入口 | 原站更多菜单/新增/排序取证与交互验收 |
| 日程 | 本地完整日程组件 | 对齐紧凑概览、展开和编辑交互 |
| 文档 | 新增文件类型彩色图标 | 有数据的列表、预览/下载/筛选逐项验收 |
| AI与外部功能 | 本地Agent摘要，不是OKKI专有AI | 单独说明数据/服务边界，不贴同名按钮冒充同功能 |
| 视觉 | 第一批已运行，明显差异仍在 | 同视口分区测量、截图复查和窄屏检查 |

原站首轮证据有快速切页残留问题，需继续稳定加载取证；不能将点击过标签当作该功能验证完成。13项图标/布局/合并辅助逻辑测试、类型检查通过不等于事务或端到端全覆盖。

