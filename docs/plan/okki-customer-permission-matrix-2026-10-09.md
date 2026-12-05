# 客户权限对照证据

## 2026-10-11 当前部门范围与文档上传真实SQL验收

以当前源码为准：AccessMember已具有managedTeamIds；department、department_tree及managed_department_tree已由AccessService.scope和共享recordActionAllowed接入实际查询，不再采用本文早期“仅有team、不遍历下级”的历史结论。主管部门独立配置，不从所在部门或角色名称推断。access-hierarchy.service的departmentPermissionsInherited:false位于邮件角色预设迁移预览，表示该迁移不继承部门权限，不能据该字段断言客户部门范围尚未实现。

新增 `apps/api/test/customer-department-documents.integration.spec.ts`，只允许127.0.0.1:55441随机拥有数据库。真实Prisma数据建立上级、本部门、下级、兄弟部门和多部门成员，普通执行成员不是owner/admin；实际AccessService.scope的SQL结果和recordActionAllowed单记录边界相符。本部门读不包含下级，部门树读包含下级但不包含上级/兄弟；update为本部门时，即使read为部门树，也不能上传下级客户。read/update均部门树后允许授权下级上传；下载动作保持独立未授予。

执行成员移至兄弟部门但主管部门配置本部门后，只读取主管部门及其下级客户，不自动包含本人或所在兄弟部门客户。清空主管部门关系后范围立即为空、上传拒绝。真实UploadService.authorize通过后撤销update，再调用实际commit被拒绝，文档和上传审计均0；停用成员后scope和上传拒绝，单记录读取为false。主管/部门授权不能进入公海读取或上传，私有入口同样拒绝公海客户。用例1项27断言通过，目标Biome通过，回执 `.scratch/customer-department-documents-integration-result.json` 确认拥有库删除核验通过。

本批没有修改现有角色、成员、工作库、生产代码或数据库结构，无需部署。证明本地现有部门查询及上传权限链的实际SQL行为；尚不证明OKKI跨角色行为完全一致、真实部门成员迁移、普通成员浏览器或完整文件上传HTTP。完整客户/邮件1:1目标仍未完成，不能用本次SQL替代源站角色验收。

2026-10-09，通过腾讯 BSK、已登录 Chrome 查看企业管理 → 角色权限 → 客户设置管理员 → 编辑。仅读取，未修改复选框、角色范围或成员，取消后确认返回角色列表，关闭 session xgsk。以下勾选状态仅属于当时这个角色，不代表所有角色或出厂默认。

| 区域 | 实际权限项 | 当时状态 |
|---|---|---|
| 客户 | 查看 | 勾选 |
| 客户 | 创建、编辑、转移、重新分配 | 未勾选 |
| 客户 | 移除跟进人、取消跟进、共享客户、移入公海、合并客户 | 未勾选 |
| 客户 | 建档可选择公共公海分组、批量写跟进 | 勾选 |
| 客户 | 下载文件、删除文件、客户查重页面查看 | 勾选 |
| 客户 | 客户导出 | 未勾选 |
| 公海客户 | 查看 | 勾选 |
| 公海客户 | 创建、编辑、删除、移入私海、分配客户 | 未勾选 |
| 公海客户 | 建档可选择公共公海分组、下载文件、删除文件 | 勾选 |
| 管理配置 | 客户设置 | 勾选 |

角色可见范围当时显示本人；展开提供本人、本部门、本部门及下级部门、全公司、主管部门及下级部门。没有选择其他范围，未验证其对客户、邮件或配置的执行边界，也不据名称自动给本项目成员授权。

本项目当前 `packages/db/src/access-policy.ts` 公司动作只有 read/create/update/delete/assign/export/share，范围只有 own/team/all/shared。需要独立确定移入公海、领取、取消跟进、移除跟进人、合并、文件下载/删除、查重和批量跟进的授权。转移与重新分配不能未经核对就合并为 assign；公海不是未分配客户的同义词。team 也不能直接代表两种部门层级范围。

公司共享客群在创建表单中确实存在，但本次角色页没有确认单独的客群创建/修改/删除权限。共享定义读取与客户记录读取应分别验收，不能因为全公司可用就放开客户数据。

实施前还需要其他角色只读配置、实际跨角色测试账号及现有成员迁移映射。当前不改变真实角色或归属。数据库端口本轮仍连接超时，因此 SQL、迁移、撤权和业务页面验收均未完成。

## 客户导出管理员对照

2026-10-09，BSK session joch，同一已登录实例只读打开客户导出管理员编辑页。客户查看、客户导出勾选；客户创建、编辑、转移、重新分配、移除跟进人、取消跟进、共享、移入公海、合并未勾选。建档可选择公共公海分组、批量写跟进、下载文件、删除文件、查重页面查看勾选。公海客户查看勾选，其创建、编辑、删除、移入私海、分配客户未勾选。客户设置未勾选。邮件查看、邮件导出勾选，彻底删除未勾选。这些只是该角色当时配置，不证明实际数据范围、角色叠加规则或真实执行结果。本轮范围值无法从所读 DOM 确认，未猜测。未保存或修改任何字段；原生取消后确认角色列表并结束会话。

两个角色的对照支持客户设置与客户导出的独立授权。当前尚未有可靠证据支持把上述角色自动迁移给本项目成员，亦不能根据“管理员”名称赋予全公司数据范围。

## 本项目客户导出执行链缺失

2026-10-09 源码检查：access-policy.ts 定义 company/export，但 CompaniesRouter 当前没有导出 procedure，CompaniesTable 当前没有客户导出入口；全量 API/app/ui 导出关键词检查没有发现客户导出执行实现。权限枚举存在不等于能力存在。后续必须先核对 OKKI 导出范围、字段选择及文件格式，再实现独立 export 与 read 范围交集、当前筛选/选择记录、敏感关联字段过滤、导出结果与隔离数据测试。不能复用列表读取权限就放行导出，也不能把 CSV 导入错误报告当成客户导出。数据库 55440 连接本轮仍超时，Docker Desktop Service 为 Stopped，本轮未重启或修改数据库。

2026-10-09 BSK session bblr 导出入口盘点尚未取得配置证据。原生进入客户列表；新建旁菜单仅观察到导入客户、同步阿里客户通客户。仅页面勾选一条记录（无记录写入）后出现批量操作。营销介绍弹层经下一步/我知道了关闭，这会改变 onboarding 状态，未写营销邮件或创建营销计划。原生点击标记为“更多”的 ref 后实际返回写营销邮件/创建营销计划/加入已有营销计划菜单，不能据此断言更多菜单没有导出，也未点击任何导出操作。后续应重新核实动态 ref 与页面几何对应。Escape 后结束 agent session，未借用用户 tab，没有导出客户文件。导出范围、字段与格式仍未验证。

2026-10-09 BSK session cpcu 再核实出现实质定位问题：只读 DOM 找到唯一文本“更多”的 button，其 class 为 okki-btn-default/ml-2，观察 rect.x=873.21875、y=216。随后原生 CSS selector click 同一 selector 回报 x=701.21875、y=232，下一 snapshot 已转到邮件模块，未取得客户更多菜单。不能将此结果当作客户导出配置证据，且不能继续盲点 ref。session stop 完成，无客户数据导出或业务保存。本次导航变化与坐标差异证明需要先解决 BSK/页面坐标对应问题或获得稳定可观察入口。

2026-10-09 定位问题校准：BSK doctor 全部返回 ok，CLI/daemon/扩展协议兼容。session jzek 本地隔离条件编辑器 DOM 的添加条件组按钮 rect=(70,160,82,32)，原生 ref click 回报(111,176)，正好中心，实际新增嵌套组。session 正常结束，仅核实自身 fixture 进程后停止。因此上一条记录不能证明 BSK 全局坐标故障；OKKI 上 CSS class 选择器可能匹配多个按钮，动态布局/ref 也待进一步排查。后续先确认选择器匹配唯一及布局稳定，再使用原生点击，不能重用上一轮含糊定位。未更新 BSK 或重启 daemon。

2026-10-09 session eknr：从实际 DOM 链接确认客户列表 https://crm.xiaoman.cn/crm/customer/list。选中一条客户后，读取唯一“更多”button 的完整 nth-child DOM 路径，并确认匹配数1，再原生 selector click。此轮保持客户列表，没有跳到邮件编辑页。批量栏显示跨页全选、写邮件、一键营销、设置标签、编辑字段、发送 WhatsApp、写跟进、新建日程、移动至分组、合并、共享、移入公海、关注/取消关注、重新分配、移除跟进人等。当前账号此状态未观察到“导出”按钮或叶文本，不能据此判定所有角色没有导出。导出配置仍需具备相应权限的测试账号来核验；不修改现有角色来绕过。Escape 后 session stop 成功。上一轮通用 class 选择器存在歧义，本轮唯一 DOM 路径点击解决错误跳转，但不能证明动态 ref 所有场景一致。

## 部门范围的数据模型缺口

2026-10-09 源码进一步核实：AccessTeam 已有 parentId/children 部门树，AccessMember 当前只有 roleIds/teamIds/version，没有主管部门关系；AccessService.scope 的 team 仅查询 teamIds.hasSome，未遍历 AccessTeam 子树。access-hierarchy.service.ts 明确返回 departmentPermissionsInherited:false。由此不能把 team 标为本部门及下级部门，亦无法从当前数据区分“所在部门”与“主管部门”。后续实现需要可独立配置的主管关系、明确的部门范围授权、树完整性校验和客户读取/写入/导出范围交集；新增关系不得自动从管理员角色名或 teamIds 猜测。保持现有范围不变直到该执行链完成，并用同部门、子部门、兄弟部门、多部门、非所属主管和离职账号隔离场景验收。

## 公海独立授权目录首批

新增 customer_pool 资源（read/create/update/delete/assign/claim），客户 company 增加 release，角色界面标记“公海客户”“移入私海”“移入公海”。来源为已观察OKKI独立权限项，尚未证明范围与执行行为全部一致。默认业务角色生成逻辑明确排除release，既有默认角色不加入customer_pool；旧持久化角色未迁移、未增加授权。系统owner/admin沿用既有全资源all授予机制，因此目录扩展后具备新项，属于当前系统管理员模型，不代表OKKI角色1:1。

两项授权测试16断言通过：company update/assign和settings manage不产生release/claim；交叉错误资源操作拒绝；全部默认业务角色无新公海项。API/app类型检查通过。尚未将这些权限接入公海状态转换/独立列表/联系人商机保护；公海部门范围当前被原validGrant规则拒绝，仅现有通用范围目录，后续需实际范围模型与跨角色验证。无角色数据库或权限版本更新，业务实例未更新。

## 移入公海实时授权基础

新增requireCustomerReleaseAccess：当前企业成员/停用验证、fresh effective grants、company/read与company/release范围交集、显式PRIVATE状态，返回稳定ID/ownerId/poolVersion供后续事务使用。旧权限策略未启用时普通成员不自动放行新移入动作，owner/admin沿用系统管理权限。不能以已有update/assign或settings/manage替代release。

两项替身测试9断言通过：独立own移入与all读取交集；有编辑分配但撤销release、停用或旧策略普通成员均在记录查询前拒绝；范围外记录拒绝。API类型检查通过。helper尚未挂到状态转换事务或路由，实际授权生效仍需后续接入及SQL跨角色验证；领取/public范围和部门映射尚未完成。本轮无客户状态或授权数据库写入。

当前源码复核更正早期缺失结论：companies.exportSelected及客户列表downloadSelected已实现，严格所选ID1..200，读取与export范围交集，全选任一不可导出则拒绝，五个固定字段CSV；尚不等同OKKI字段/格式。腾讯BSK lshp使用当前登录账号，原生客户列表勾选一行并展开更多，观察到合并、转移、共享、公海、重新分配和移除跟进人等操作，未观察到导出配置；没有点击执行、下载或写入客户。会话停止failed=[]。本轮导出增加同一Serializable事务中的customer.export审计，记录workspace目标、操作者、数量和CSV格式，不记录客户名称/联系方式。授权拒绝和缺失选择不创建审计。模拟服务单元4项/24断言通过；实际SQL/HTTP审计及OKKI导出格式仍未验收。

导出审计隔离SQL专项：customer-export.integration.spec.ts强制127.0.0.1:55441专用库，实际角色读取all/导出own，仅本人客户可导出；混合包含不可导出客户整批拒绝，撤销export拒绝，审计条数均不增加。允许导出产生一条count/format/workspace审计，公式字符串转义。注入审计存储失败后服务拒绝返回CSV。1项/14断言通过，API类型与Biome通过；外层事务适配服务并最终主动回滚，验证用户/客户/审计清理0，未宣称独立Serializable提交或真实认证HTTP。没有业务库变更，OKKI完整格式与跨角色UI仍待验证。
## 真实普通成员日程撤权及草稿修复（2026-10-11）

腾讯 BSK wsqf 在 127.0.0.1 独立地址会话原生登录新建临时普通成员，不退出用户原 localhost 登录。独立工作库原来没有 accessPolicy 行，本次临时创建 enabled=true/version=0 策略，只创建拥有测试角色、成员与客户；现有成员角色未改。清理时只在策略版本仍为本轮拥有的 0 时删除，避免覆盖并发配置变更，最终核实恢复为未启用状态。

普通成员真实页面创建本人客户日程，打开编辑器输入未保存标题，撤销 company.update 和 followup 增删改权限后原生点击保存，后端 403 拒绝。修复前客户详情查询 key 包含完整权限对象，纯编辑撤权也更换读取查询，卸载日程编辑器并丢失草稿；公共 DOM 回归 member-draft-red.json 证明客户仍可读而草稿已丢失。

新增 customerRecordReadPermission 仅从读取缓存标识中排除 company.update 与 followup 的 create/update/delete，保留其他权限、身份、部门、策略和成员版本；不修改实时权限对象和授权判断。CompanySheet 采用该标识后，同一真实撤权流程保留草稿、禁用保存且客户仍可读，证据 member-draft-green.json。随后撤销读取权，无刷新等待权限轮询，客户名称、日程标题和草稿均隐藏，详情弹窗为 0，证据 member-read-withdrawal-live-result.json。SQL 验证日程仍 version=1/原标题、更新审计 0，拒绝的草稿未入库，见 member-schedule-sql-result.json。

读取缓存边界测试 2 项 11 断言、App 类型和相关格式检查通过。完整构建 .next-member-draft-preservation-20261011，BUILD_ID zbwDvI0AiCeQzb6gHUVvx，1258 个生产源文件构建前后无变化，监督 PID 95088 发布。精确清理拥有成员、角色、日程、客户、审计、凭据与会话，删除私有临时凭据文件，恢复策略设置；拥有 BSK 会话停止成功，隔离运行健康且六类业务记录 0。证据 member-browser-cleanup.json。此项证明本项目真实普通成员撤权边界，不证明 OKKI 角色映射和全部源站权限已一致，完整目标仍未完成。


### 普通用户角色只读补证（2026-10-11）

在已登录 OKKI 的角色权限页面读取普通用户角色，可见范围为本人。客户查看、创建、编辑、转移、取消跟进、共享、合并、批量写跟进、下载文件、删除文件和查重页面均勾选；重新分配、移除跟进人、移入公海及客户导出未勾选。公海客户查看、创建、编辑、移入私海、下载及删除文件勾选，删除客户及分配客户未勾选。公共公海分组选择在客户及公海客户中均勾选。

仅证明当前公司此角色配置，不代表出厂默认值，也不证明跨角色实际执行结果。未保存角色或修改成员；通过取消退出编辑。证据：.scratch/okki-ordinary-role-customer-readonly.json。用户无需另找多联系人客户，沿用已有只读样本。

### 部门管理员及执行链差异补证（2026-10-11）

已登录源站角色权限页面的部门管理员可见范围是主管部门及下级部门。客户重新分配、移除跟进人、移入公海均勾选；其他客户权限与上一节普通用户相同，客户导出仍未勾选。公海客户全部九项勾选。证据 .scratch/okki-department-role-customer-readonly.json；取消退出，拥有 BSK 会话 baea 停止 failed=[]，无角色成员变更。此为配置证据，跨角色执行尚未证明。

当前源码已有 managed_department_tree 和独立 managedTeamIds；本地合并仍使用 company.update（保留客户）与 company.delete（被合并客户）交集，没有独立 merge 操作。源站客户角色配置中有合并客户，却没有客户删除项，不能将当前合并授权称为一致。CustomerFollowsService.set/setMany 仅核对读取，没有独立取消跟进授权；关注和业务跟进人是否源站同一语义仍需界面核对。RESOURCE_ACTIONS.company 的 assign 也尚未区分源站转移、重新分配和移除跟进人。后续应先核对源站操作语义，再分别贯通目录、服务事务授权、客户端能力和隔离成员验收；不能仅添加权限标签，不能给现有角色自动扩权。

### 独立合并权限实施（2026-10-11）

company 增加 merge 权限，权限设置显示合并客户，默认业务角色不加入该授权；现有持久化角色、成员和权限版本未迁移。系统 owner/admin 延续系统管理授权。兼容模式普通成员也必须有明确 merge 授权，不将旧编辑/删除权推断为合并权。合并服务在入口及事务内重新核对两条客户读取权限及 merge 范围，保留回收箱拒绝；不再要求删除或编辑授权。请求上下文 companies.merge 映射独立 merge，写入范围随该权限生成。记录级能力接口新增 merge，非客户资源不具备该能力。

重复客户合并页面查询每条客户能力，所有待合并成员均有权限才启用按钮；权限轮询和服务端实时拒绝处理后续撤权。独立数据库 customer-duplicate.integration.spec.ts 1 项 213 断言通过，覆盖编辑权不推导合并、无客户编辑/删除权的显式合并成功、联系人迁移、旧上下文撤权拒绝、范围缩小拒绝及记录级能力变化。随机库 crm_main_products_test_929e2bcc79ba43b28b7e9874aba582d1 已删除验证。权限目录与文档权限测试 3 项 62 断言通过；API 类型检查和完整前端构建通过。

构建 .next-customer-merge-permission-final-20261011 / BUILD_ID dEhKZStEiLGe7A8HpeuvB，1258 生产文件构建前后未变。当前尚未完成这项页面真实成员合并验收，不证明全部角色或 OKKI 全部合并数据处理一致。独立转移/重新分配/移除跟进人权限仍待实施。

### 转移与重新分配独立授权实施（2026-10-11）

已有 TRANSFER/REASSIGN 模式原来共用 company.assign；现在新增 company.reassign，assign 在客户权限界面明确显示转移。默认业务角色不加入 reassign，既有持久化角色和成员未迁移。prepare 与 targets 输入增加模式（缺省 TRANSFER），目标列表、客户快照读取、提交事务、负责人范围校验及旧请求重试均按相应权限执行；底层 resolveOwnerId 增加可选授权动作，其他调用沿用 assign。customerOwnership 路由公共中间件要求读取，实际写权限由服务按模式重新核对，不以读取放行写入。原有容量、快照冲突、显式资源共享与幂等记录保留。

客户端两个入口分别判断权限，目标查询及准备请求包含模式；未决重新分配恢复沿用保存的模式，不要求额外转移权。独立随机数据库 SQL 测试 1 项 17 断言验证转移/重新分配互不推出、快照与目标列表分别拒绝、只有 reassign 的真实提交成功、重试一条审计及结果、撤权后拒绝重试。另执行容量限制与幂等专项 1 项 8 断言，以及部门目标范围和输入契约 2 项 21 断言。随机库 c64fdf48967545df8693b3d4ca3ce8bb 与 bac8b6b98d5e4b5fa6dff0f8206bebcd 均有删除验证。API 类型及完整前端构建通过，1258 生产文件构建前后未变。发布构建 .next-customer-reassign-permission-20261011 / atDmxNy3Lwbvr8Ie9J1vY。

本轮未进行真实成员页面重新分配验收；移除跟进人独立权限和源站全部归属变更副作用仍待补证实施，完整目标未完成。

补充权限目录回归：合并及转移/重新分配独立目录 2 项 23 断言通过，确认 assign 不推导 reassign，非客户资源无该授权且默认业务角色不扩权。

### 跟进与关注语义纠正（2026-10-11）

已登录 OKKI 客户列表，在一条客户仅本地勾选后，同时观察到转移给、取消跟进、取消关注、重新分配、移除跟进人五个独立按钮。未执行任何业务操作；移除跟进人按钮公共 DOM 未提供表明只打开菜单或弹窗的属性，未点击以免直接改变现有客户关系。Escape 后拥有 keeu 会话停止 failed=[]。证据 .scratch/okki-customer-follow-action-distinction-readonly.json，不含客户名称或成员身份。

源码进一步核对：CustomerFollow 关系及 CustomerFollowsService.set/setMany 由客户列表关注栏和关注/取消关注操作使用，不是源站取消跟进或移除跟进人的实现。早先仅从服务名推测需要取消跟进权限的结论不成立，不能给取消关注新增取消跟进授权而宣称完成。Company 当前仅有可空 ownerId 单一负责人，尚无经源站证实的多跟进人模型。取消跟进、移除跟进人需独立业务关系及源站行为补证；当前应继续保留缺失状态。

### 普通成员合并入口实时撤权页面验收（2026-10-11）

BSK bxtf 在 127.0.0.1 独立 Cookie 地址原生登录本轮临时普通成员，避免退出用户 localhost 会话。仅给本人客户读取和合并权限，没有客户编辑或删除权。两个拥有的临时客户域名组成重复组，原生打开重复客户对话框，合并按钮可用。撤销本轮临时角色的合并权但保留读取，等待 17 秒权限轮询后，不刷新页面，合并按钮禁用，两个客户仍可见，对话框仍打开。公共 DOM 证明 .scratch/merge-member-live-withdrawal-result.json。此轮未执行真实合并，不等同合并成功流程验收；之前 SQL 已证明提交和数据迁移。

拥有会话停止成功，删除本轮用户、两个客户、角色、凭据及会话，策略设置恢复。初始清理后全面健康检查发现浏览域名客户产生的四条 Agent 待执行任务；用同一随机客户前缀、具体任务 ID 和未启动状态核对 lineage 后删除，没有处理其他任务。证据 .scratch/merge-member-owned-task-cleanup.json，更新夹具下次先清理关联待执行任务，并同时检查两条客户。最终 API/Agent 正常、六类业务记录全为 0、独立工作流历史为空，外部发信仍关闭。

### 普通成员真实合并成功及持久化验收（2026-10-11）

拥有 BSK ciqn 在 127.0.0.1 原生登录临时普通成员，仅有 company.read/merge 本人范围，没有 company.update/delete；原生打开重复客户对话框并点击 Merge others into this one，随后显示 No duplicates found。重新导航客户列表后保留客户仍可见，被合并客户不再出现，证据 .scratch/merge-member-live-success-browser-result.json。SQL 直接核对只有保留客户存在且 ownerId 仍为该普通成员，被合并客户删除，临时角色仍只有读取和合并，无编辑/删除授权，证据 .scratch/merge-member-live-success-sql-result.json。此夹具无联系人/订单等关联数据，所以不据此宣称全部关联数据迁移；此前隔离 SQL 对联系人迁移有证明。

验收前旧临时成员已删除但浏览器会话缓存仍让登录页跳到首页，本轮通过本地 Account menu 原生 Sign out 清理该测试地址会话，再正常登录，没有读取 Cookie 或修改用户 localhost 会话。验收结束也先原生退出，再停止拥有会话，清理临时用户、角色、两条客户及关联待执行任务，权限开关恢复原状。最终健康检查六类业务数据均为 0，API/Agent 正常，独立工作流为空，外部发信关闭。完整 OKKI 客户/邮件目标仍未完成，重新分配真实页面及跟进关系等保留项继续。

### 普通成员真实重新分配成功验收（2026-10-11）

BSK yyxb 在 127.0.0.1 独立 Cookie 地址原生登录临时普通成员，只有客户读取和 reassign/all，没有 assign/update/delete。原生选中测试客户后 Transfer to 禁用、Reassign 可用；打开 Reassign，原生搜索并选择 Owned reassignment target，点击 Confirm。重新导航后表格归属显示目标成员，对话框关闭，见 .scratch/reassign-member-live-success-browser-result.json。SQL 验证 ownerId 实际改为本轮新建目标成员，只有一条 REASSIGN 审计和一份幂等结果记录；操作者授权仍无转移/编辑/删除，见 .scratch/reassign-member-live-success-sql-result.json。没有勾选共享资源，本证据不代表共享邮件/订单/日程全部路径验收。

结束时原生退出测试地址会话、停止拥有会话 failed=[]；删除本轮两个临时成员、客户、角色、凭据、审计与无外键的 customerOwnerTransferReceipt，清理关联未启动任务并恢复原策略。最终六类业务记录全 0，API/Agent 正常，工作流历史为空。仅证明本地重新分配独立授权和真实提交流程；取消跟进/移除跟进人业务模型及源站全部执行仍未完成。

### 页面登录会话撤销即时生效修复（2026-10-11）

验收发现页面 getSession 使用 Better Auth Cookie 缓存，而 API 认证上下文已经设置 disableCookieCache。旧会话在数据库删除后，登录页仍把缓存身份视为登录并跳回首页。apps/app/lib/session.ts 页面会话统一添加 query.disableCookieCache=true，保留同一请求内 React cache 去重；不全局关闭 Cookie 缓存，不变更现有成员、登录账号或数据库结构。官方依据 https://better-auth.com/docs/concepts/session-management 的 Session Caching / disableCookieCache，当前安装 API 类型同时确认支持。

实际随机隔离数据库 SDK 集成 1 项 6 断言，真实签入后删除会话，缓存读取仍返回身份，数据库读取立即 null；随机库 crm_main_products_test_65ca8bff844b44e588dae67204475597 删除已验证。拥有 BSK tqch 原生登录临时成员后，仅撤销其一份会话；旧已部署页面打开 sign-in 重定向首页，记录 session-revocation-signin-red.json。发布新构建后，同一个浏览器地址与 Cookie 状态，无原生退出或清 Cookie，重新打开 sign-in 保持登录页且邮箱、密码输入框可见，记录 session-revocation-signin-green.json。

完整构建 .next-session-revocation-20261011 / 8Rj-w6e_fcbRm_GOzbd_1 通过，1258 生产源文件未在构建期间变化，监督 PID70696 发布。拥有会话停止成功，临时成员、客户、角色、凭据清理，策略恢复；最终健康检查六类业务记录全 0，API/Agent 正常，外发关闭。此项验证会话撤销后的页面登录恢复，不代表停用成员全部页面和全目标完成。
