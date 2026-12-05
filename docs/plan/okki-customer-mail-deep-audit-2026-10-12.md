# OKKI 客户与邮件：前端、接口及本地差距

> 最新状态：原剩余 10 项开发工作已补齐，并完成本地验证及列举页面对照。本文后续未实现描述属于实施前记录，由 [完成记录](okki-remaining-completion-2026-10-12.md) 和更新后的验收矩阵覆盖；不表示所有源站未知行为已验收。


本轮限定客户、联系人、公海、客户跟进、客户设置和邮件。统计看板、产品、交易订单、独立协同模块不纳入。客户跟进直接关联的日程仅核对现有流程，不扩展日程产品。

实施后当前矩阵有 **32 个未闭合大项：10 项存在开发或行为对齐缺口，20 项主要缺验收证据，2 项原站行为仍未知**。M5 已补齐并通过本地验证，M6 主要功能已补齐但未归档失败草稿仍有缺口。详见 [第一优先批实施记录](/F:/AIcrm/docs/plan/okki-priority-implementation-2026-10-12.md)。下方源站取证与审计时的本地状态按历史保留，不代表实施后的最新状态。一个大项含多个子功能，不能将数量换算为完成百分比。

本轮使用 BSK 查看用户已登录的 Chrome，取得真实界面和请求；保存页面实际加载的脚本 URL，下载相应公开 CDN 资产；用 REA 静态解析、追踪并检查请求记录，再对照本地源码。业务源码、部署及原站客户/邮件未做修改。

## 可执行的开发清单

| 项目 | 原站行为及依据 | 本地现状 | 要完成的功能 |
| --- | --- | --- | --- |
| M5 邮件高级搜索 | 收取的邮件可选我方已回复/未回复；绑定邮箱为多选；原站使用统一收发件人 OR/AND 输入。BSK 实际只读查询成功，模型脚本 7hj 支持这些字段 | 本地已读、星标、方向、发送状态、客户/联系人等均已有，邮箱仅单个，回复条件缺失 | 原邮件与我方回复的可查询持久关联；已回复/未回复过滤；指定多个邮箱的组合过滤；对齐统一收发件输入的 OR/AND 语义和启用条件 |
| M6 下属邮件 | 所有下属汇总；原站脚本按 user_id/department_id 分支；高级组合搜索、系统标签、发送失败、独立客户搜索 | 必须指定一个 subordinateId，仅 folder/q/cursor/limit；逐人只读、文件夹、附件授权已经有 | 所有下属及部门范围读取；复用完整搜索条件；系统邮件标签与失败过滤；独立客户多字段搜索；补齐最近往来入口所需规则。保持现有权限树边界 |
| M14 撞单提醒 | 既有官方多组织判重证据要求写信时按分组提示其他跟进人已跟进 | 未找到编写服务/UI 的执行路径 | 写信前按当前判重模式、公海分组及跟进关系产生提醒；提醒能说明已跟进者和客户；权限外信息不泄露 |
| M15 邮件对象身份分类 | 当前收件箱真实显示全部/客户/同事/通讯录/其他；gbe 内分类计数也与此相符 | INQUIRY/PROMOTION/NOTIFICATION/OTHER 是邮件内容分类 | 增加往来对象身份分类和过滤，定义优先级、多个收件人的归类、列表展示与未读计数。原内容分类可保留，但不能拿它代替身份分类 |
| M17 邮箱常规设置 | 本轮设置页有附件提醒、新窗口写信、正文拼写、AI 入口、群发箱任务/邮件视图及群发邮件展示位置 | 前缀合并已经实现；未发现其余偏好契约和相应执行链 | 增加上述偏好及运行行为；先明确“禁止附件提醒”的触发条件，不能误做成禁止发送附件。群发视图须与现有群发任务衔接 |
| M12 客户邮件动态 | 既有源站提示限定重建用户的公海动态；本轮脚本存在 buildTrail、isTrailBuilding、emailDynamicAdjustSwitch 及关联调整接口 | 动态设置开关已做，当前按查询权限实时过滤，无逐客户重建记录 | 逐客户动态重建请求、运行状态及重建人范围；客户邮件动态避免重复生成。相关商机邮件仅处理去重边界，不开发商机模块 |
| C2b 合并跟进人异常 | 既有源站/官方证据允许取消加入主客户组后仍合并并保留异常 | 主路径已做；取消入组会直接 ConflictException，异常审核依赖重建模式 | 普通使用期间创建、列出、处理跟进人分组异常；允许取消入组的合并路径；避免扩大资源共享授权 |
| C11 客户/联系人历史 | 需要与原站逐字段历史覆盖对齐 | 联系人普通编辑历史仅记录 nickname，姓名、邮箱、电话、职位等编辑未写入该操作历史 | 扩展联系人编辑事件及展示；列出客户字段的覆盖边界。旧历史回填只有找到可靠原事件源后才能实现，不能从当前值伪造 |
| C13 跟进和权限细分 | 既有批量跟进弹窗支持快捷文本、@、图片、附件；角色另有公共公海组选择和客户设置/判重设置权限 | 基础批量 NOTE、主联系人关联、全天日程、幂等已做；正文 Textarea；设置多共用 settings.manage | 批量跟进富文本、图片/附件、快捷文本、@提醒；时间型下次跟进；按原站节点细分设置权限及公共公海组建档授权。建档组选择本身已有 |
| C15 建档建议 | 本轮实际读取列表、列名、不采纳入口及 adviceList 响应；静态接口有 saveByAdvice、adviceNotAcceptType | 未找到专用页面、建议实体和服务 | 建议列表、筛选/排序/列偏好；建为客户流程；标记不采纳及原因/备注；从邮件到建议的来源链路。算法及接受写入细节仍需补证，智能判断按项目规则放在 apps/agent |
| C12 客户与邮件全页面对照 | 现有验收仍未逐页覆盖 | 多次局部调整，未形成完整页面结果清单 | 仅客户和邮件的列表、详情、设置、弹窗、空态/异常态逐页对照；确认差异后再修，不能从“未验收”推出每页都需重写 |

上表 M14、C2b、C13 的部分源依据来自已保存的前期证据，本轮没有在原站执行写信、合并或跟进提交。表格中的开发方向是本地建议，具体交互与失败处理仍应保留原站已证实的边界。

## 邮件搜索：已取得的参数与限制

BSK 在普通邮件高级搜索中选择一个邮箱、“收取的”和“我方未回复”，输入无匹配的调查关键字。真实请求 `GET /api/mailRead/AdvanceSearch` 返回 200，响应 `data.list=[]`、`data.count` 为数值，页面显示暂无数据。实际请求含：

`keyword`、`user_mail_ids[]`、`mail_type=1`、`reply_status=2`、`tag_all_flag`、`folder_flag`、`type`、`page`、`page_size`、`search_type`、`tag_id`、`folder_id`、`todo_completed_flag`。

这个探针证明组合请求被受理及空结果返回，不证明对已有邮件的回复识别准确性。没有打开真实邮件详情，也没有标记已读。

原站启用条件与本地差异：

- 普通高级搜索初始“阅读情况”“回复情况”禁用；本次选择“收取的”后，未读/已读、我方已回复/未回复启用。选择邮箱本身没有启用它们。不要把禁用控件当作不存在。
- 下属高级搜索的回复控件禁用；7hj 模型对 Subordinate 隐藏 read_flag。下属已读/回复筛选不列为必补功能。
- 普通搜索模型是 `user_mail_ids:[]`，下属是 `user_mail_id`。本地 `mailboxAccountId` 单值不等价于任意邮箱集合。
- 原站 OR 输入映射 `receiver_or_sender`，AND 映射 `receiver` 和 `sender`；关系选择本身是 notSubmit。不能仅凭本地 addressMatch=ANY 判断两套输入语义已经一致。
- RECEIVED 模式在 7hj 模型中隐藏 send_status。当前运行页面仍显示发送情况标签，是否最终提交/隐藏须结合具体界面版本继续核验，不能用一份共享模型覆盖全部 UI 变体。
- 本地 ACCEPTED/REJECTED 表示提交供应商的结果；原站“发送成功/失败”与最终投递结果是否同一口径仍待查明。

以下是**静态代码候选差异，暂不作为已确认必做功能**：7hj 包含 `attach_exts:[]` 和 `archive_flag` 三态，但本轮普通及下属高级搜索没有出现这两个独立控件，也未观察相应查询参数。若后续确认特定入口实际开放，再加入 M5 的开发范围；本地归档文件夹不等价于独立归档组合条件。

已实现而无需重复开发的 M5 条件：关键词字段、日期、附件有无、标签任一/全部、文件夹、发件/收件地址、已读/未读、星标有/无、方向、发送状态、指定客户和联系人。它们仍需组合、权限及数据结果验收。

本地证据：[google.contracts.ts](/F:/AIcrm/apps/api/src/google/google.contracts.ts:64)、[mail-search.ts](/F:/AIcrm/apps/api/src/mail/mail-search.ts:47)、[mail-list.ts](/F:/AIcrm/apps/api/src/mail/mail-list.ts:138)。草稿和发送快照含 inReplyTo，不等于原邮件存在可供列表查询的已回复关系。

## 建档建议：已知的界面和数据契约

入口由原站客户导航真实链接发现：`/customer/archive-advice`。页面列为置信度、联系人邮箱、联系人名称、建议关联公司、建议跟进人、最近邮件、最近联系时间；有“我的建档建议”“建为客户”，更多菜单有“标记不采纳”。没有点击建为客户或不采纳提交。

实际 `GET /api/customerRead/adviceList` 的参数：

`curPage`、`pageSize`、`sort_field`、`sort_type`、`emails`、`trust_level`、`user_id[]`、`not_accept_type[]`。

真实响应 `data.list` 条目字段：

`advice_id`、`email`、`client_id`、`user_id`、`name`、`company_name`、`company_id`、`last_mail_id`、`last_user_mail_id`、`trust_level`、`not_accept_type`、`not_accept_remark`、`enable_flag`、`order_time`、`create_time`、`update_time`、`user_name`、`last_mail_subject`；`data.totalItem` 为数值。只记录字段，不在报告中公开客户及联系人实际值。

脚本 bla 注册 `/customerRead/adviceList`、`/customerRead/adviceCount`、`/customerWrite/adviceNotAcceptType`、`/customerWrite/saveByAdvice`、`/mailRead/adviceInfo`。ma0 的导出映射对应 fetchAdviceList、fetchAdviceCount、markAdviceNotAccept、saveAdvice。

ma0 的拒绝类型枚举为 NONE=0、NOT_TARGET_CUSTOMER=1、NOT_BUSINESS_CONTACT=2、PARTY_B_PARTNERS=3、COLLEAGUES=4、OTHER=5。中文名称可从枚举推断，但本轮没有打开提交弹窗逐项确认。建议筛选/列/排序偏好键分别为 customer.advice.filter、customer.advice.list.field、customer.advice.sort。

仍未知：建议来源算法、置信度计算、接受请求的完整 payload、如何选择已有公司与联系人、拒绝后的恢复规则。共享脚本注册和导出不是完整业务调用链。不能把本地现有邮件建档或 Agent 智能识别当作已经具备这套人工处理队列。

## 本地客户实现的纠正与细化

| 项目 | 本地源码证据 | 本轮结论 |
| --- | --- | --- |
| 跨页全选 | [companies.service.ts](/F:/AIcrm/apps/api/src/companies/companies.service.ts:204)、[companies-table.tsx](/F:/AIcrm/apps/app/app/(app)/[slug]/companies/companies-table.tsx:778) | 已有符合过滤、权限和私海范围的 selectionIds 与前端选择组件，旧正文“未实现”错误 |
| 洲级筛选 | [companies.contracts.ts](/F:/AIcrm/apps/api/src/companies/companies.contracts.ts:42)、customer-continent-filter.ts | 已有，剩余是条件组合及页面验收 |
| 合并跟进人主路径 | [company-merge-followers.ts](/F:/AIcrm/apps/api/src/companies/company-merge-followers.ts:127) | 主路径已有，明确缺取消入组保留异常 |
| 异常审核 | [customer-pool-organizations.service.ts](/F:/AIcrm/apps/api/src/companies/customer-pool-organizations.service.ts:287) | 当前绑定 requestedDuplicateScope=POOL_GROUP 的重建阶段，不能处理普通合并期间的异常 |
| 联系人编辑历史 | [customer-history.ts](/F:/AIcrm/apps/api/src/companies/customer-history.ts:103)、[contacts.service.ts](/F:/AIcrm/apps/api/src/contacts/contacts.service.ts:683) | 编辑历史 schema 仅允许昵称变化，创建历史与普通字段编辑历史要区分 |
| 动态设置 | [customer-activity-mail.ts](/F:/AIcrm/packages/db/src/customer-activity-mail.ts:13) | 开关及负责人/跟进人过滤已有，逐客户重建没有等价实现 |
| 批量跟进 | [customer-bulk-follow-up.contracts.ts](/F:/AIcrm/apps/api/src/companies/customer-bulk-follow-up.contracts.ts:3)、[customer-bulk-follow-up.service.ts](/F:/AIcrm/apps/api/src/companies/customer-bulk-follow-up.service.ts:109) | 基础 NOTE、主联系人、全天日程及幂等已有；富文本及提醒等增强缺失 |
| 建档组选择 | [companies.service.ts](/F:/AIcrm/apps/api/src/companies/companies.service.ts:582) | 已有 owner 对应组选择；缺原站独立公共公海组授权语义，不是完全没有分组选项 |
| 前缀合并 | [mail-preferences.ts](/F:/AIcrm/packages/db/src/mail-preferences.ts:208)、[mail-compose.service.ts](/F:/AIcrm/apps/api/src/google/mail-compose.service.ts:462) | 设置、实际应用和既有测试都有，M17 旧记录误报 |

公海事件目前解析当前用户姓名，部分编辑事件保存 actorName 快照。原站改名、停用后的姓名显示口径未验证，不立即判为开发错误。历史迁移未发现可靠旧事件回填，现有数据可否回填需要先确定来源。

## 待验收与仍未知的范围

19 个主要待验收的大项继续保留：M2b、M3、M3b、M4、M7、M8、M9、M10、M11、M13、C2、C3、C5、C6、C7、C8、C9、C10、C14。

| 范围 | 验收需要回答的问题 |
| --- | --- |
| M2b/M10 | 新邮件轮询、隐藏页、系统桌面通知、撤权和重复提示是否符合实际行为 |
| M3/M3b | 已发送收件人展示、没有未读标记和计数；同一用户多邮箱的已读语义。前半已做，后半源站行为仍有未知，归在同一大项中 |
| M4 | 原生文件夹/标签删除事件、搜索范围、同步后的持久状态；不能仅凭 Gmail 标签 SQL 验证全部提供商 |
| M7–M9 | OAuth、第二邮箱/别名、真实到点发送、追踪外链、供应商自动回复/回执。用户此前暂缓新的真实外部测试，保持待验收 |
| M11 | 公海提醒配置、排队、重试、接收者和真实投递；不纳入日报/月报等通知 |
| M13 | 模板、快捷文本、粘贴、报价相关邮件入口的逐项实际结果，不开发订单/产品模块 |
| C2/C3 | 合并字段及关联迁移、转移/重新分配的跨角色、事务和源站结果 |
| C5/C6 | 编辑时分组记忆及并发选择；跨页全选在条件切换、权限变化及批量上限下的结果 |
| C7/C14 | 私海/公海客户详情逐区块对照、空态、权限和邮件相关入口 |
| C8/C9/C10 | 公海真实周期口径、部门/下级范围、配置默认值/在用删除/排序 |

2 个仍属于源行为未知的大项：C1 多联系人查重边界；M2c 同事来信是否参与外出自动回复。本轮查重页确认了全公司查找的界面说明与多字段搜索入口，没有造源站客户或联系人，所以不能完成 C1 结果验证。自动回复设置页及接口只有四天间隔等配置证据，没有执行供应商自动回复来判断同事例外。

排除：M11b 云空间/日报/周报/月报/报告通知、M16 发件对象限制，按用户既定决定不做。C4 阿里店铺自动建档接入暂缓。数据统计、产品、交易订单不纳入本清单，也不计为剩余开发量。

## 前端与接口证据

BSK 会话 mlck，浏览器 Chrome 154，录制 d787e47fc4d32。实际查看了下属邮件及高级搜索、客户列表/公海入口、建档建议、邮箱常规设置、普通收件箱及高级搜索、客户查重、客户设置中的移入公海规则。没有遍历统计、产品和交易页面。

共保存 294 个实际加载 URL 对应的公开脚本文件，15,780,342 字节。asset-manifest.json 逐项保存来源 URL、页面、SHA-256 和获取时间；本地文件摘要均一致。245 项可与 BSK 留存响应文本比较，其中 236 项摘要一致，9 项 BSK 文本已标 redacted，含 bla；后者不能宣称整文件字节匹配。剩余 49 项没有完整留存响应文本，来源关系仅有已加载 URL 与独立公开 CDN 获取。

REA 重点解析的是所选 8 个功能脚本，不是全部 294 个：

| 证据 | 已完成内容 | 限制 |
| --- | --- | --- |
| `ev_b82447138d954d9092ac7799f18188374b231ba9ed9df2d1980b3dbf2549ebbc` | 邮件 5 文件、118,388 字节、5 次成功解析、27 个模块、315 项发现 | 语义图状态 unknown，有 8,218 项无法确定的语义观察，不证明全部调用执行 |
| `ev_eb0e669013aa815722b45275a352454b117ac922ff7731409ebdc8793e6bb341` | subordinateAdvanceSearch 的静态入口及模块引入关系追踪 | 有效种子 1 个，6 节点/6 边，静态连通不等于运行时可达 |
| `ev_20f19b03830cab677d3f54556a1d72c4a524d2c2222009b37a8a944da7d420b1` | 客户 3 文件、99,798 字节、3 次成功解析、30 个模块、168 项发现 | 语义图状态 unknown，有 5,178 项无法确定的语义观察 |
| `ev_d587295ba800535e78e939c63ab1a0a5d951bc844ff09380e8d4f3a77bdcbb39` | 6 条实际请求的元数据投影检查，含 adviceList、AdvanceSearch、subordinateMailList、permissionTree、systemMailTaglist、holidayMailRuleInfo | HAR 是本地生成的脱敏投影；未包含原头和正文；身份参数遮盖；不能当浏览器原生 HAR |

客户 buildTrail 的 application feature trace 没有匹配种子；两个 semantic literal 查询返回 partial 且无种子。这个结果不证明功能不存在。5dn 的原文接口数组及真实其他请求仍可作为静态/运行证据，不能宣称 REA 完成了动态重建和建档建议的完整调用追踪。

脚本源范围补充（零基 UTF-16 偏移；报告中的中文来源只写规则，不公开业务值）：

- 7hj：10328 搜索类型；10570 多邮箱字段；10997 收发关系；11681 附件扩展名；11757 归档；11878 回复字段；12005 下属隐藏已读。
- gbe：1950 附近部门树；4343 附近下属选择分支；5001 最近往来默认 7 天；24368 普通高级搜索；24556 下属列表；24944 下属最近客户往来；25148 下属高级搜索声明。
- bla：2988 adviceList；3061 adviceNotAcceptType；3107 saveByAdvice。该文件 BSK 文本曾被遮盖，公开 CDN 原文件的静态解析有效，但不能声明其整文件与运行捕获摘要相同。
- 5dn：5261 buildTrail；5301 isTrailBuilding；5345 emailDynamicAdjustSwitch；5398 unbindOpportunityEmailTrail；5626 trailList。
- ma0：46212 fetchAdviceList 导出；47873 markAdviceNotAccept；48088 saveAdvice；179061 拒绝原因枚举；239704 起建议偏好键。ma0 使用正常静态阅读，未纳入本次 8 文件 REA 图。

本次未获取 source map。REA 的可读源码恢复工具需要此环境未提供的 Linux Wakaru，因此没有执行反混淆恢复，也没有安装额外引擎；目前使用原始压缩源码、AST 和原文偏移。

网络捕获存在容量及写入积压限制，最终 private export 记录 dropped_requests=2282，并有 body omitted/truncated 状态。早期阶段导出及具体成功探针分别保存；不能将网络清单称为全部接口或用未捕获来证明接口不存在。

可复查本地证据目录：[okki-source-audit-20261012](/F:/AIcrm/.scratch/okki-source-audit-20261012)。主要文件为 asset-manifest.json、acquisition-verification.json、static-feature-hits.json、interface-summary.json、各阶段 controls.txt、REA summary/trace/evidence JSON。network-private.json 可能含业务数据，仅供本机复查，不公开提交。

## 开发顺序及收尾

1. 先修已定位的回归：Agent 自动化 ASSIGN_USER 容量豁免；公海测试模块新增依赖和 HTTP 读取授权。它们不增加功能编号。
2. 优先 M5 回复关系/筛选、M6 全下属和部门范围/搜索、C15 建档建议、M14 撞单提醒。每项应先锁定数据及权限契约，再补 UI。
3. 再做 M15 身份分类、C2b 合并异常、M12 动态重建、C13 富文本及权限、C11 历史字段、M17 常规偏好。
4. 用 C12 页面清单统筹客户与邮件验收，补 19 项缺失证据。保留用户对外部真实测试和范围外功能的决定。

自有 BSK 录制和 mlck 会话已停止，session list 返回空。本轮没有借用/关闭用户原有标签、打开真实邮件详情、发送邮件、提交建档建议、不采纳、合并、转移或保存配置。普通搜索只使用无匹配关键字。原站应用自身的遥测和后台请求不能视为我执行了对应业务写操作。

本轮不改业务代码，没有运行或重新声明通过历史单元/集成测试。已有验收记录仍作为历史证据，新增结论以本轮保存的 UI、脚本、请求及本地源码为边界。
