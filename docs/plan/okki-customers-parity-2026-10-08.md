# 客户模块 OKKI 对照与实施验收

## 当前证据复核（2026-10-11 12:50 UTC）

重新执行独立运行检查：API 健康、Agent 就绪、登录页 200，OKKI Test 六类业务记录均为 0，外部发送关闭，独立工作流历史为空。当前运行配置前端目录为 .next-document-storage-notice-20261011；下方早期运行版本和故障描述保留为历史，不用于当前判断。

| 范围 | 当前直接证据 | 仍需完成 |
| --- | --- | --- |
| 文档单文件流程 | live-document-upload-result.json 与 live-document-upload-cleanup.json：真实登录浏览器上传 43 字节自有文件、重载保留、原生下载字节一致、删除及磁盘清理验证 | 原生文件夹选择、普通成员浏览器及全部源站交互 |
| 存储能力说明 | document-storage-missing-browser-result.json：生产组件在无存储配置时显示原因且禁用上传；另一英文证据同样通过 | 完整源站布局对照 |
| Excel 外部链接模板 | order-linked-http.log：真实 Cookie、Nest、SQL 上传、编辑、幂等恢复、原版本及新版本下载、预览网格与元数据权限，共 495 断言通过；拥有临时数据库删除已核实 | 真实页面、Office/WPS 打开与计算、外部公式结构修改、含链接 PDF |
| 复杂表格编辑 | 当前 shiftSalesOrderDocumentTables 源码明确拒绝部分标题行删除 | 需要验证目标行为并实施；拒绝不能当作完成 |
| 原生文件夹桌面控制 | 本轮 node_repl 初始化仍报 failed to write kernel assets / os error 3，未取得 Windows 窗口或执行输入；腾讯 BSK upload 帮助只有逐文件上传，没有目录参数 | 桌面工具恢复后执行原生目录选择；此限制不阻止其他接口和功能工作 |

以上逐项复核纠正旧表中已补齐的上传、下载、接口及运行缺口，不代表全量客户和邮件配置、界面、角色语义完成。跨角色对照、角色映射、提供商及真实发送、通知和来源口径仍保留原完整目标。

## 最新审计校正（2026-10-11）

下方2026-10-10审计及逐批记录保留历史上下文，不能作为当前服务故障或未部署的依据。2026-10-11T12:10:52.812Z重新执行 `.scratch/check-isolated-runtime.mjs`：独立工作区OKKI Test／okki-test、独立数据库55440均正常，API健康、Agent就绪、登录页200；公司、联系人、邮件、任务、动态和询盘六类记录均为0，外部邮件关闭，独立工作流历史为空。当前前端版本为 `.next-upload-request-recovery-20261011`，BUILD_ID AtjwMg9LbTYTCw4Bp6BGc。原业务数据库不用于验收。

邮件回复任务及过滤自动回复迁移已应用于独立工作库；过滤迁移回执 `.scratch/mail-reply-filter-migration-deployment.json` 显示备份校验、结构校验成功且146张原表数据保留。具体规则保存、后台任务生成、提醒、原邮件入口、来源删除后取消和过滤开关的本地浏览器证据见 `okki-customer-follow-tasks-2026-10-09.md`；这些证据不能替代整个客户模块的逐项验收。

用户找不到OKKI已有多联系人测试客户，不撤销此前已取得的源站证据。查重计划及 `.scratch/okki-visible-contact-pairs-readonly.json` 证明六联系人样本中六次邮箱查询均返回一行且邮箱准确对应；四项姓名与联系人卡片一致，另两项显示占位符，见 `.scratch/okki-contact-name-format-readonly.json`。多个联系人同时匹配的完整优先顺序、无主联系人选取及跨角色规则仍未证明，不将这些保留项扩大为所有多联系人行为未验证。

当前本地部门、下级部门及主管部门树范围已有真实SQL证据，包含读取/编辑交集、独立下载和撤权后上传拒绝；待补的是OKKI实际跨角色对照、成员迁移映射和普通成员浏览器，见权限矩阵最新章节。上传服务端请求号、回执恢复、停止与重传保护已发布，真实SQL竞争34断言、TCP响应丢失HTTP40断言、生产组件隔离浏览器停止/重载证据见文档上传计划。内存组件浏览器不替代真实登录数据库页面上传验收，提交阶段服务崩溃仍待补证。

全量客户与邮件目标继续进行中。下一步按实际剩余能力推进：真实登录页面文档上传/下载及目录流程、源站跨角色与执行口径、TM回复来源、复杂Office编辑兼容与实际打开计算。导出副本行列操作已经实现并记录，不再沿用早期“尚未接入”结论；部分Excel表格标题行删除仍明确拒绝，不能据拒绝测试宣称已补齐。各项默认值、接口、运行和权限证据分别验收，不能用此审计校正宣布整体1:1完成。

## 持续目标

用户于 2026-10-08 明确要求客户模块的功能、配置、界面和权限按 OKKI 1:1 实施，并授权自主推进。当前线程目标「完成剩余部分」继续保持 active，本次优先工作为客户模块；此前邮件未完成项仍保留在邮件清单，不因切换工作重心标记完成。

完成条件为实际可用的功能和配置、对应的访问边界及界面行为通过验收。观察到菜单或实现模型不等于完成。对无法从当前 OKKI 账号验证的套餐、跨角色及执行行为记录未验证；不得推断已一致。没有用户成员映射时不自动扩大真实成员授权。实现和测试优先使用隔离数据，真实客户的删除、归属迁移、公海回收和外部消息不作为自动验收操作。

## 当前完成审计（2026-10-10，逐项证据见后续记录）

| 范围 | 当前证据 | 尚缺验收或实现 |
| --- | --- | --- |
| 文档读取与目录 | 私有/公海独立接口；目录 SQL；懒加载目录树；隔离浏览器展开、子目录选择、101目录分页、上传锁定及撤权错误/恢复重试 | 完整OKKI树布局和交互、真实权限浏览器及业务部署 |
| 下载 | 65MiB HTTP 完整性/取消及进程终止清理；真实 SQL 私海/公海独立授权；真实密码登录 HTTP 下载原始内容、撤权拒绝及删除后404 | 真实登录浏览器下载、OKKI角色对应及生产运行 |
| 删除 | 真实密码登录 SQL/HTTP 删除及401/403/409；磁盘清理和DELETED状态；两个独立数据库连接服务并发清理及磁盘已移除后的恢复 | 跨进程完整恢复调度及实际部署；401/403响应分支浏览器 |
| 上传文件/文件夹 | 已有对外上传执行链、编辑权限校验、提交时重新授权、流式存储、文件夹 manifest、回执恢复及隔离浏览器/存储证据 | 业务环境真实登录上传、完整文件夹和并发恢复验收、OKKI全部布局行为 |
| 客户资源流转 | 移入公海及自动规则真实 SQL；实际领取 SQL/真实登录 HTTP；归属版本更新、幂等、DAY上限和撤权重试拒绝；后续隔离SQL补证DAY/WEEK/MONTH/YEAR及夏令时边界、历史商机当前领取时间限制 | 业务环境实际领取浏览器、完整OKKI规则对照、真实角色与部署 |
| 列表与选择 | 保存客群、洲别筛选及当前权限 SQL；跨页选择；后台筛选导出实现含跟进人多选/未分配、星级、采购意向、采购额及日期条件 | 业务客户列表/导出端到端、完整OKKI部门/层级分组语义、大量结果交互及性能；接口上限不等于UI完整验收 |
| 客户日程 | 原生日程创建/编辑/取消/完成、周期分页、提醒、附件关联及默认编辑模式；单次取消有 SQL、真实登录 HTTP、跨创建人授权及隔离浏览器证据；普通完成有 SQL、真实登录 HTTP、计划列表移除及隔离浏览器证据；编辑偏好及撤权保存修复 | 单次编辑、周期完成与例外继承的完整OKKI语义、完整时间语义对照、真实通知显示/点击、拖拽附件端到端及完整编辑器、角色映射与业务部署 |
| 客户分析 | 销售/产品快照趋势和沟通 API/界面，权限 SQL 与隔离图表证据 | 产品目录/规格/型号/类目/分组，贸易与EDM来源，领取历史限制、配置保存及完整OKKI口径 |
| 全量客户界面/配置 | 各批源码和隔离证据见后续记录 | 全部详情分区、配置项及角色映射；真实部署页面核对 |
| 数据库/部署 | 客户相关隔离迁移及约束已有验收；后续邮件迁移执行证据见邮件清单。2026-10-10 01:42 UTC复测：业务55440拒绝连接，API健康503，Docker探测超时 | Docker恢复确认仍待回复；业务库当前备份/迁移、暂存前端更新、真实登录与实际角色测试 |

当前未达到客户功能、配置、界面、权限1:1，也没有把邮件剩余范围移出目标。类型/单元/隔离fixture证据只用于对应行为，不能代替业务运行数据库或真实跨角色证明。后续根据当前源码与最新对照记录选择缺口，不把历史日志中的“尚未实现”当作现状；业务恢复、部署和真实验收保持独立未完成项。
## 本轮只读证据

使用用户指定腾讯 BSK 连接已有登录的 Chrome，进入 OKKI 工作台并通过实际客户菜单导航。未操作创建、修改、删除、分配、导入、领取或保存。

| 页面 | 已观察入口或配置 | 证据边界 |
| --- | --- | --- |
| 客户菜单 | 客户列表、公海客户、建档建议、客户查重、客户设置 | 入口可见；没有执行相应数据变更 |
| 客户列表 | 我的客户、团队客户；客群与 AI 客群；我的关注；分组、近七天联系客户、客户阶段、国家地区；公司名称、主要联系人、邮箱、最近动态、客户分组、跟进人列 | 当前账号可见；尚未逐项验证筛选结果及跨角色访问 |
| 客户设置 | 移入公海规则、分组设置、标签管理、客户来源、匹配度设置、客户导入 | 当前账号可见；持久化及执行语义待核对 |
| 公海规则设置 | 移入公海白名单、排除禁用账号、领取限制、领取上限、领取后历史商机是否可见、公海显示设置、原因必填配置 | 只读打开配置界面，没有保存。未推断具体规则的运行结果 |
| 标签管理 | 公司标签、我的标签、下属标签；搜索与添加公司标签 | 只读导航，未新建标签；三种作用域不能合并成单一公共标签列表 |
| 客户来源 | 页面说明配置同时应用于线索来源、客户来源和商机来源；来源名称列表 | 与系统建档方式 RecordSource 分开处理；没有保存或变更现有来源 |
| 分组设置 | 分组名称列表 | 已进入实际内容页；新增、编辑和删除权限及持久化规则尚未验证 |

不复制客户名称、联系人邮箱、邮件正文或登录凭据到实施文档。

## 当前源码事实

客户列表和详情入口位于 apps/app/app/(app)/[slug]/companies，侧栏壳为 apps/app/components/crm/customer-workspace.tsx，共享视觉组件位于 packages/ui。当前列表 API 提供负责人、行业、客户类型、背调和来源筛选；建档字段已有等级、来源、产品兴趣等。CompaniesRouter 有建档、修改、删除、查重合并、背调、研究和主联系人操作。既有权限守卫必须逐项验证，不能沿用 10 月 4 日公开资料盘点中的旧权限结论。

客户公海规则、可配置分组与标签、领取／回收、保存客群、批量维护及导入需要独立源码盘点。目前不据菜单名称或宽泛文本搜索宣称这些能力已经存在或不存在。

2026-10-08 第二次源码检查发现当前 CompanyListInput 的 source 参数尚未登记到客户页面 URL facetIds；列表持有 previous placeholderData，需验证切换读取范围时是否短暂展示旧范围数据。该发现只列为待验证，不据此宣布已经泄露或完成修复。标签配置三种作用域及公海历史商机可见性需要分别建模和验收。

## 实施与验收顺序

1. 完成只读对照：客户列表操作菜单、客群条件、字段列配置、详情分区与联系人；公海列表与规则；建档建议与查重；分组、标签、来源、匹配度、导入配置；企业角色中的客户读取、编辑、导出、共享、分配、删除和公海权限。
2. 建立逐项差异矩阵：每项明确实际触发、默认值、数据来源、界面、接口、授权及验收结果。既有客户全景、查重和权限先复用并补验证，不盲目重做。
3. 先实施客户日常工作台：我的／团队范围、列表与组合搜索、客群和关注、列配置、详情及批量操作。每个入口必须接入真实 API。
4. 实施管理配置：分组、标签、来源、匹配度、字段及导入映射；验证持久化、版本冲突、错误行和下载权限。
5. 实施客户资源流转：公海定义、领取、分配、回收规则、白名单、领取限制、上限、原因、商机历史可见性及审计。默认不启用真实自动回收；在隔离数据中验证并提供真实配置操作。
6. 权限迁移与验收：沿用现有部门和资源授权模型，核对所有列表、详情、搜索、统计、导出和批量接口。未获得真实成员映射时保留授权，只完成预设及可审查迁移结果。
7. 用腾讯 BSK 对照桌面和移动界面，执行隔离接口、权限与行为测试，最后逐项审计。AI 建档及客群只能接入现有 Agent 能力，不编造 OKKI 未公开的模型输出。

## 当前状态

只读盘点已开始。首批代码已增加我的／团队范围切换，服务端将个人 owner 条件同时用于列表与 facet 统计，团队范围沿用数据库现有访问限制；移除列表旧查询 placeholderData，避免范围切换等待时继续展示上一范围的行。系统建档方式 source 已登记到 URL 状态，尚未增加其筛选控件。

客户来源 leadSource 已增加独立 URL 条件、列表过滤和真实来源 facet 统计，前端共用客户侧栏及表格筛选组件；不把 MANUAL／IMPORT／EMAIL／CALENDAR 当作 OKKI 业务来源。当前仅补齐现有字段的查询能力，来源管理配置和跨模块来源字典尚未实现。

2026-10-08 数据库验收使用 crm_access_control_20261006 隔离库，实际 CompaniesService、requestContext 与 accessDatabase，验证普通成员只能看到自己的行、总数、负责人和来源统计，个人范围与其他负责人条件交集为零，管理员团队范围可见两位负责人、个人范围无本人客户时为空；隐藏来源不能通过过滤或统计透露隐藏客户。access-control 套件 24 项通过、82 次断言，日志为 C:/Users/Chen/AppData/Local/Temp/okki-mail-access-control-regression.log。前后端类型检查通过，清理证明 verifiedClean=true，测试策略恢复 enabled=false。没有改变真实成员授权。

本批客户界面尚未同步至业务预览，腾讯 BSK 本地浏览器行为验收仍待完成。分组、标签、公海、保存客群、来源配置、匹配度与导入等整体客户 1:1 完成状态未证明，目标保持 active，不标为 complete。

2026-10-08 后续批次增加主要联系人及其邮箱列表列，客户来源列进入现有列配置，使用真实 primaryContact 关联及已有 leadSource 字段。主要联系人选择经过 accessDatabase 嵌套关系约束，禁止客户读取权绕过联系人读取权。隔离测试将另一成员的联系人设为可见客户的主要联系人，普通成员列表返回 primaryContact=null，管理员获得其获准读取的邮箱；同一套件现为 24 项通过、84 次断言，前后端类型检查通过。真实客户及联系人没有修改。

腾讯 BSK 当前只读观察显示分组设置提供分组名称列表，匹配度设置提供「调整匹配值」入口。当前账号未直接观察到新增／编辑分组按钮；不能据此推断 OKKI 所有角色都缺少这些能力，也不能推断本项目应统一放开管理权限。后续需继续查看配置弹层和企业角色，记录具体字段及默认值。

2026-10-08 分组配置后端批次已增加 CustomerGroup 层级配置和 CustomerGroupMembership 客户关联模型，迁移 20261008150000_customer_groups 仅应用于隔离库。新增 customerSettings.groups、groupOptions、saveGroup、deleteGroup 四个实际接口：配置管理沿用 settings.manage/all，权限关闭时保留管理员管理边界，分组选项沿用 company.read；每次服务调用重新检查成员状态及有效权限。保存使用串行化事务，验证同层重名、循环层级、上级存在和版本冲突；有子分组或客户关联时禁止删除，不自动移动客户。客户关联模型加入读写权限范围及嵌套关系元数据。

分组隔离测试验证普通成员拒绝新增／删除／配置读取而允许读取业务选项、大小写同层重名拒绝、循环拒绝、有子分组禁止删除、同版本并发更新只有一个成功、旧版本拒绝；套件 25 项通过、94 次断言。新增模型已纳入清理证明，测试数据全部为零。前后端类型检查通过。管理界面、客户关联操作、筛选及实际浏览器验收尚未接入，不能将分组能力标为完整或标记目标完成。业务预览数据库还未应用此迁移，禁止直接同步新生成客户端并重启旧库 API。

后续已增加 assignGroups 真实接口，重新建立 companies.update 权限上下文并检查具体客户写入范围，采用 expectedGroupIds 乐观比较和串行化事务，防止覆盖并发分组变更；不存在的分组拒绝提交。客户列表新增真实关联分组列、URL group 条件、未分组条件、侧栏及表格筛选，关联统计与个人／团队范围共同约束，不计算隐藏客户。隔离测试同时将可见与隐藏客户放入同一分组，成员看到一条及统计 1，管理员统计 2，分组列来自真实关联，未分组过滤为零；越权客户、只读角色、旧关联集合及删除仍被引用分组均拒绝。套件现为 25 项通过、104 次断言。管理页面和客户分组编辑控件仍待实现，浏览器验收未完成。

后续界面批次已新增 /companies/settings 分组管理页面，接入实际 groups／saveGroup／deleteGroup，提供名称、上级、排序及删除确认、失败提示，编辑版本随提交；上级列表排除自身及后代。界面根据现有 settings.read 和 settings.manage/all 权限展示，策略关闭时管理按钮仅对管理员及所有者启用。客户侧栏接入设置导航。客户详情通过实际 byId.groups 关联显示分组并提供选择控件，保存提交 expectedGroupIds，冲突显示错误及重新加载操作，成功刷新客户详情和列表。全部使用共享 UI 组件，无新增 useEffect 或代码注释，前后端类型检查通过。上述页面仍未同步至业务预览，实际浏览器验收未完成；标签、公海、其余配置及整体权限对照仍待推进，不标记完整复刻。

腾讯 BSK 隔离界面验收首轮使用实际 CustomerGroupSettings、CustomerGroupEditor 和独立内存 tRPC fixture；与真实数据库集成测试分开记录。浏览器新增「验收分组」后列表出现该行，勾选并保存客户分组后按钮显示新分组；probe 记录一次 save 和一次 assign。切换只读测试角色后新增／编辑／删除不再显示、客户分组入口 disabled，写入记录不增加；切换销售测试角色显示配置读取权限错误但业务分组入口保留。证据为 C:/Users/Chen/AppData/Local/Temp/okki-customer-groups-ui-proof-20261008.json。仅验证交互及查询刷新，不证明数据库持久化、完整路由外观或 OKKI 跨角色一致性。

验收发现有编辑权时分组按钮 title 仍显示权限不足，已修正为仅无权限时显示；删除确认增加内联 API 错误，重新打开时清除旧错误。修改后类型检查通过，需下一轮浏览器确认最新构建、删除失败、编辑冲突及移动视口。首轮 BSK 会话及独立 fixture 已关闭，内存测试数据随进程释放，业务库未改动。

后续腾讯 BSK 验收加载当前共享 UI 源码编译样式，实际使用 emulate iphone-14 确认 innerWidth=390、innerHeight=844，文档 scrollWidth=390；编辑冲突弹层边界 16..374，无横向溢出。并发 fixture 增加服务端版本后，旧版本提交显示错误并保留输入。该验收发现配置缓存及 editing 快照未刷新导致重复冲突，已增加错误后刷新查询以及显式「重新加载当前分组」操作；按钮 type=button 防止意外提交，只有用户选择重新加载才更新表单快照。

标签批次只读打开 OKKI 添加公司标签弹层，观察到标签名称、标签颜色和确认／取消，未提交任何变更；仍需取得颜色选择及个人／下属权限的进一步证据。本项目没有明确主管映射，不能把同部门成员冒充下属。

已新增 CustomerTag（COMPANY／PRIVATE）、CustomerTagAssignment、公司／个人所有者数据库约束、颜色及版本输入契约，并在 accessDatabase 关系元数据和 AccessService 读写范围中约束个人标签，仅当前所有者可读取；客户标签关联同时受客户和标签可见性约束。迁移 20261008160000_customer_tags 已应用到隔离库，业务库未应用。两项标签契约／所有者单元测试通过、11 次断言，API 类型检查通过。标签管理服务、界面、关联编辑、搜索以及下属关系仍待完成。

新增标签数据库测试运行时 Bun 进程异常退出，后续核对 127.0.0.1:55440 连接拒绝，Docker 后端未就绪。已启动现有 Docker Desktop，Windows 服务启动被系统权限拒绝；旧 Docker 日志并非当前故障证明。标签数据库测试和本批清理证明目前均未获得，不宣称通过。下一轮继续核对现有引擎状态及隔离库，恢复后先检查残留再重跑；期间仍可推进独立服务和界面，不因此标记整体阻塞或完成。

标签服务批次新增 tags、tagOptions、saveCompanyTag、savePrivateTag、deleteCompanyTag、deletePrivateTag 六个真实接口。列表带查询、分页和总数；配置保存校验同范围大小写重名及串行化版本冲突，不允许跨所有者或跨 COMPANY／PRIVATE 范围变更既有标签。公司配置管理要求 settings.manage/all，策略关闭时仅管理员／所有者；个人定义编辑沿用 company.update，删除个人定义也检查 update 而非客户 delete。所有者由服务端 actor 确定。删除使用隔离事务中的存在性查询检查全部客户关联，避免可见客户范围较窄时误判标签未使用；当前实现为有关联时拒绝删除，尚需对照 OKKI 的实际删除规则，不能宣称该行为 1:1。

前后端类型检查与新增文件 Biome 检查通过，生成路由为 23 个 router、225 个 procedure。已补写标签管理的真实数据库测试，覆盖公司配置拒绝普通成员、只读角色不能创建个人标签、同名跨所有者独立、外来个人标签读写拒绝、并发版本及隐藏客户上的关联保护；这些场景受数据库未恢复影响尚未执行通过。标签管理 UI、客户关联编辑、筛选与下属标签仍待实现。目标保持 active。

标签界面批次已接入 /companies/settings 标签管理页及公司／我的标签切换，真实查询搜索、50 行分页及总数，新增／编辑名称和颜色，删除确认及关联错误。公司标签按钮按 settings.manage/all（策略关闭仅管理员／所有者），个人标签按钮按 company.update；使用 actual saveCompanyTag／savePrivateTag 等接口。保存错误刷新查询，用户显式重新加载更新版本；没有把同部门成员作为下属。客户设置入口对公司读取用户开放，设置页按权限选择分组或标签页，不要求销售持有全局 settings.read 才能维护自己的标签。

标签预览的颜色样式集中于 packages/ui/src/components/customer-tag.tsx，非法颜色回退固定合法值，名称通过 React 文本显示；所有调用点使用共享组件，不直接定制样式。新前端代码 Biome 与 App 类型检查通过，标签契约两项测试仍通过。上述界面尚未完成实际浏览器验收，数据库仍未就绪；客户关联编辑、筛选、下属关系以及 OKKI 颜色和真实角色行为仍待补证。

客户标签关联批次已新增 assignTags，重新读取 companies.update 权限并检查具体客户可写范围，比较 expectedTagIds，只能提交公司标签或当前用户个人标签，删除关联明确限定同一可见标签范围，保留其他人的个人标签关联。串行化事务处理并发及标签消失，创建者取当前 actor。客户列表和详情新增实际标签关联、共享颜色标签组件、标签 URL 条件、侧栏筛选及权限范围内的标签／无标签统计，客户详情提供选择、保存、错误及重新加载控件。

个人标签查询条件也显式应用于 CompanyService 列表、详情、条件与统计，独立于 accessPolicy.enabled；详情路由传入实际登录用户，没有 actor 的内部查询仅展示公司标签。「无标签」指当前用户可见标签为空，不泄露其他个人标签存在性。前后端类型检查通过，标签单元测试两项通过、12 次断言。已补写精细权限关闭时的真实数据库测试以及关联更新保留他人个人标签测试，但数据库端口仍拒绝连接，BSK browsers 为空，因此这些数据库和浏览器验收尚未证明通过。业务预览仍未同步新代码及迁移，整体目标保持 active。

修复后重新构建并重复 BSK 操作，旧版本提交被拒绝，重新加载清除错误并载入最新版本，重新编辑成功保存为 version=3，写入记录仅一个 save。关联客户后尝试删除，确认框显示「请先移除子分组和客户关联」，probe 无 delete 写入；删除错误弹层在 390 像素视口边界约 13.4..376.6、scrollHeight=height=217，内容未溢出。证据为 C:/Users/Chen/AppData/Local/Temp/okki-customer-groups-recovery-ui-proof-20261008.json。类型与新文件 Biome 检查通过，本轮两个 BSK 会话和 fixture 进程均已关闭，内存数据释放。该验收仍是独立组件交互，完整客户路由、真实预览持久化、OKKI 分组管理角色及 1:1 全部差异仍未完成。

标签独立浏览器 fixture 已扩展为实际 CustomerTagSettings 和 CustomerTagEditor，提供公司／个人定义、搜索分页、版本冲突、关联乐观比较、关联删除保护及 admin／sales／viewer 操作权限模拟；新增 tag-conflict 端点用于显式并发注入。Bun 浏览器打包及 App 类型检查通过，fixture 不连接数据库、不执行真实发送，进程已关闭。BSK doctor 确认扩展当前零浏览器连接，Docker 后端 state 请求五分钟无响应，Windows 服务启动无权限；故尚未获得标签实际浏览器交互、数据库持久化或跨角色 1:1 证明。目标保持 active，后续先恢复环境并完成真实验收。

预览准备批次：同步脚本已纳入客户路由、分组／标签编辑器、客户详情、工作台和权限 hook，并增加 --check 只读校验；300 个来源文件检查成功、复制数 0，未改动正在运行的预览。迁移校验集中登记 8 项已有邮件／部门／客户迁移，逐项检查显式事务及非破坏性 SQL；本轮全部检查通过，预览迁移脚本已登记 1400／1500／1600，仍保留无活动连接及真实模板备份要求。业务库本轮未迁移，真实界面与数据库验收仍待环境恢复。

客户来源配置首批结构：新增 CustomerSource 配置定义及 CustomerSourceTarget（LEAD／CUSTOMER／DEAL），名称及 normalizedName 唯一键、适用范围、启停、排序、版本和服务端创建者；新增列表／业务选项／保存／删除输入契约，保存要求非空且不重复的适用范围。迁移 20261008170000_customer_sources 仅创建枚举、配置表及约束，不迁移或重写现有 Company.leadSource，不自动填充默认来源，不改变真实成员权限。Prisma schema 校验和 API 类型检查通过，9 项已登记迁移 SQL 校验通过；本轮未生成新客户端、未应用数据库。后续需要来源管理服务、实际表单关联、停用与历史值规则、商机来源字段、数据库权限和 BSK 行为验收；启用默认及字段上限仍为本地实现选择，需要 OKKI 实际证据进一步核对。

来源管理服务批次已接入 sources／sourceOptions／saveSource／deleteSource，生成 23 router／230 procedure。列表提供搜索分页，业务选项仅返回启用且适用目标的来源，LEAD／CUSTOMER 重新检查 company.read，DEAL 重新检查 deal.read；查询初始 middleware 保留成员检查，目标权限由实际服务建立。公司配置保存／删除要求 settings.manage/all，策略关闭仅管理员／所有者，CustomerSource 写入范围加入精细权限保护。使用串行化事务、服务端创建者、normalizedName 唯一约束和版本比较；来源已被任意客户使用时暂禁止重命名和删除，允许停用，存在性检查不受当前客户范围漏检影响。这是迁移前本地历史兼容规则，尚需对照 OKKI 实际语义，不宣布 1:1。生成客户端、API／App 类型检查通过；生成输出原文件被运行映射占用，已保留旧文件快照后替换、哈希一致，临时生成目录已清理。新来源迁移没有应用到数据库，实际数据库权限、并发、管理界面及表单关联未验收。

来源管理界面批次：客户设置新增来源页签，仅 settings.read 用户可见／查询；添加、编辑、删除按 settings.manage/all（策略关闭管理员／所有者）控制。接入 sources 搜索、50 项分页及总数，真实 saveSource／deleteSource，名称、适用线索／客户／商机、启停和排序；适用范围初始为空，用户显式选择，保存前必须至少选择一项。删除使用确认窗口及内联失败提示，失败刷新配置；保存冲突保留输入并提示关闭后重新打开最新记录，不静默覆盖输入。所有界面使用共享 UI，无新增调用点样式、useEffect 或代码注释。App 类型检查和新文件 Biome 通过；预览只读清单现 302 文件、复制数 0。BSK 仍无浏览器连接，未执行来源实际浏览器验收；数据库迁移、真实权限与并发测试、业务创建／编辑表单来源关联及商机数据接入仍未完成。

来源业务接入批次：创建客户和客户详情使用共享 CustomerSourcePicker，按 LEAD／其他客户类型请求真实启用选项；存在目标配置时改为来源选择，缺失的历史值仅详情可保留，新建的解析候选不在选项内显示重新选择提示。不存在目标配置时兼容既有文本，详情文本在失焦时提交而非逐字写入。选项读取失败提供错误及重试，不以错误当空配置。后端创建事务和更新路径调用 resolveCustomerSourceValue，规范化为配置名称、拒绝停用／错误适用范围／有配置时未知值，允许不变历史值和清除；尚未配置的目标保留原文本模式。API／App 类型检查和新文件 Biome 通过，前端文件已登记只读预览同步清单。此批未真实浏览器操作，数据库未恢复；未解决字典变更与业务写入之间的完整并发时序，商机来源及导入／邮件直接入库路径尚未统一，OKKI 历史值规则仍待证明。

来源边界验证批次：新增 6 项实际 resolveCustomerSourceValue 单元测试、9 次断言，全部通过；测试使用明确结构的查找依赖替身，不连接真实数据库，覆盖停用配置（即使无其他配置）、错误目标、未知来源、有／无配置边界、规范化名称、清除及不变历史值。API 类型检查通过。来源选择器原先以名称作为 Select 值，会与未指定来源保留值冲突，现以配置 ID 表示可选项、独立标识历史值，避免特殊名称误清除。App 类型及新文件 Biome 检查通过。数据库事务、权限、真实来源界面及与 OKKI 一致性仍未由这些单元测试证明，目标保持 active。

商机来源批次：新增 Deal.leadSource 可空字段及 20261008180000_deal_business_source 非破坏性迁移，仅准备源码，数据库未应用。商机创建／更新及详情读取接入来源值，QuickAddDeal 和详情使用共享来源选择器，配置使用检查同时涵盖客户及商机，避免删除被商机引用的来源。Prisma 生成／校验通过，API／App 类型检查通过，来源 6 项单元测试重复通过；10 项迁移 SQL、305 文件只读预览清单通过。字段初始为空，不推断或回填现有商机来源。重要修正：本项目 AccessResource 没有 deal，deals.list 不会建立独立资源读取门槛，前述日志中『DEAL 重新检查 deal.read』描述不成立；实际 sourceOptions 已统一明确 requestContext companies.list（company.read），商机来源编辑入口使用 company.update，服务端沿用 assertDealAccess 归属检查。该权限模型与 OKKI 是否一致仍未证明，后续需实际角色对照，不能宣称独立商机精细授权或完全复刻。导入／邮件直接建档、所有商机创建入口、配置与业务写入并发、真实浏览器与数据库仍待补齐。

商机入口补齐：主 CreateDealSheet 增加真实 DEAL 来源选择、创建参数和成功后清空状态；QuickAddDeal 增加来源 label 与输入 id 关联。现有前端普通商机创建两处入口均传递来源，仍不代表邮件／Agent／导入直接创建路径已统一。增加 DEAL 适用范围边界测试，来源单元套件现 7 项通过、11 次断言，App 类型及变更文件 Biome 通过。预览同步脚本纳入完整 deals 路由，仍只运行 --check，没有同步运行中业务预览或应用迁移。后续继续核对直接建档、真实权限及数据库浏览器；整体目标 active。

邮件建档来源批次：ManualLeadInput 增加 leadSource，可手工选择配置来源或明确清除；ManualLeadDialog 使用共享 LEAD 选择器。未传新字段的旧调用仍候选 Email，不绕过配置校验。实际创建新客户事务在任何写入前解析来源，匹配已有客户保持已有来源不写入。来源选择错误使用专门 CustomerSourceSelectionRequired（BadRequest 子类），自动提取只将此类失败映射 needs-review 进入现有人工确认，其他权限及业务错误继续抛出，不吞掉。API／App 类型检查及来源 7 项单元测试通过；真实邮件建档事务及界面仍未验收，本轮没有发送或修改真实邮箱数据。导入／Agent 直接入库和公海等剩余客户差异仍待完成，整体目标 active。

邮件来源服务验证：原 MailLeadIntakeService 单元测试首跑发现旧依赖替身缺少 customerSource 查询，导致 2 项失败，已补全三处原夹具的空配置能力。新增自动未知来源返回 needs-review／公司创建计数 0，以及手工未知来源抛出配置错误／公司创建计数 0；5 项服务测试、17 次断言全部通过，API 类型和 Biome 通过。此处事务为依赖替身，证明服务分支及写入前拒绝逻辑，不证明真实数据库回滚、完整页面或真实权限，因此数据库与 BSK 验收继续保留。

客户导入准备：源码搜索未找到普通客户 importCompanies／companyImport／RecordSource.IMPORT 的实际写入实现，现增加 CSV 输入与字段映射契约（名称必须映射、字段／列不能重复），以及有限量的 CSV 解析能力，支持 BOM、CRLF、引用逗号、双引号及多行字段，保持公式字符串不执行。输入限制 2 MB、50 列、1000 数据记录，拒绝无表头／空表头／重名表头及无效引号。API 类型和 Biome 通过，新增解析边界单元测试 3 项通过、9 次断言。本批没有导入端点、数据库写入、界面、权限和错误文件，也没有 XLSX／OKKI 导入完整证据，因此客户导入仍是未完成项。

客户导入预览核心批次：previewCustomerImport 解析映射并逐行调用现有 companyCreateInput 校验，规范化域名、邮箱，检查列数、非法域名、文件内重复域名、客户类型及联系人必须包含 firstName；不推断联系人姓名，不静默丢弃错误。修正 CSV 记录号，跳过空记录仍保留原始逻辑记录号（不是物理行号，多行引用字段视为一条记录）。增加 industry 可选建档字段并写入公司，避免映射后被 Zod／业务写入静默忽略。解析和预览共 6 项测试、16 次断言通过，API 类型与 Biome 通过。本批纯预览核心，不查数据库、不写入；来源字典、现有客户查重、导入端点、界面、任务恢复和错误导出仍待实施，XLSX 及 OKKI 完整导入规则未验收。目标 active。

导入预览 API 批次：新增 CustomerImportRouter.preview Mutation 与 CustomerImportService，middleware customerImport 映射 company，preview 明确 create 行为；服务再次检查有效成员及 companies.create，若有效行包含联系人还检查 contact.create。来源配置一次读取到预览快照，逐行调用同一来源值解析规则，错误行保留记录号及说明，不写入任何客户或上传原文日志。生成 24 router／231 procedure，API／App 类型检查通过，解析／预览 6 项测试重复通过；临时生成目录清理，旧生成文件保留快照。服务的真实精细授权和数据库读取、前端、提交／幂等任务／错误下载还未验收或实施，不能把只读预览端点当作完整导入。目标 active。

客户导入界面批次：新增 inspect 真实 API（成员及 company.create 检查），返回表头和数量；生成 24 router／232 procedure。客户设置导入页通过浏览器 File.text 读取 CSV，先调用 inspect，再提供 11 个字段的列映射，名称必选；真实 preview 显示总数／有效／错误及逐行逻辑记录号。文件选择及字段变更清除旧预览，异步文件读取使用 generation 防止旧响应覆盖，忙碌时禁止重选／重复预览，错误内联展示。仅有 company.create 的用户可进入导入页，不要求全局 settings.read；来源／标签页保留各自读取边界，未新增角色或修改授权。UI 使用共享组件，未新增调用点样式或 useEffect。API／App 类型及变更文件 Biome 通过；BSK 和真实数据库验收仍待完成，提交按钮尚未接入，不提供伪写入或宣称导入完成。后续实现持久任务／幂等提交、错误下载和真实行为验证。

导入持久任务结构批次：新增 CustomerImportJob、CustomerImportRow、状态枚举，actor/requestId 唯一及 inputHash，任务租约令牌／期限、表头、逐行数据快照／原值／错误、Agent 事件投递状态；Company.importRowId 唯一关联为后续原子写入和重试提供来源约束。新增提交请求 UUID、任务 id 和历史分页契约。迁移 20261008190000_customer_import_jobs 仅创建模型及可空公司关联，没有回填／修改现有客户；未应用任何数据库。AccessService 配置导入任务／行归创建者读取及写入，关系元数据覆盖任务行、公司来源关联与导入行公司关联；后续服务在策略关闭时也必须显式按 actor 过滤，当前不是已验证授权。Prisma 生成／校验、API 类型检查和 11 项登记迁移 SQL 检查通过。任务执行器、幂等实际提交、租约失效恢复、事件重试、错误下载及真实数据库测试未实现或证明，不能根据唯一索引宣称整条流程已具备幂等。目标 active。

导入任务服务批次：start／job／history 真实接口加入，显式检查成员及 company.create，任务与历史查询均加 createdById=user，精细权限关闭时也不省略 actor 条件。start 对文件和按列排序映射生成 SHA-256，已有 actor/requestId 必须摘要一致，复用既有任务；新任务事务保存完整校验快照及行错误，有效行 PENDING、错误行 FAILED，不实际创建客户。并发唯一冲突重新读取原请求且再次比较摘要，不把不同文件混到同任务。生成 24 router／235 procedure，API 类型与 Biome 通过，摘要稳定性测试 1 项、3 次断言通过；这不是数据库幂等／租约恢复证明，事务并发、撤权及旧任务访问仍需真实数据库验证。执行器、界面提交／历史及错误文件仍待完成。

导入逐行写入服务：新增 CustomerImportWriterService，每次重新检查有效成员与 companies.create，联系人创建另取 contacts.create 上下文；事务先确认 actor、任务 RUNNING、租约 token 及未过期，再读取自身任务行。PENDING 行使用已保存数据契约及当前来源配置，创建自有客户／联系人（RecordSource.IMPORT），公司导入行唯一关联及 IMPORTED 行状态在同一串行化事务提交，非 PENDING 行不再新建。重复域名或联系人邮箱由数据库唯一约束拒绝整行，不覆盖原客户或联系人；错误记录处理仍待调度器接入。导入行新增已创建公司 ID 与联系人创建标记供事件恢复；1900 迁移尚未应用，可核对这些字段。Prisma 生成、API 类型和 Biome 通过；实际数据库事务／重试／并发未验收，服务尚未被公开执行接口调用，不能宣称已完成实际导入。环境检查数据库端口拒绝，原 BSK 守护进程已消失，按 CLI 提示在持久 foreground session 启动新 daemon（pid 84792），但扩展仍零连接。

导入执行接口批次：新增 CustomerImportRunnerService.run，owner 显式范围，60 秒 token 租约条件领取，一批最多 25 PENDING 行；逐行调用 writer 的重新授权／串行化原子写入，已导入行不再建档。已知来源／数据校验错误、唯一冲突标记 FAILED，数据库／权限／租约等错误继续抛出并释放本 token 租约，保留 PENDING 供重试，不吞掉。事件投递复用 AgentTriggerService，不在 API 加智能逻辑；对公司及新联系人分别刷新权限及检查租约，事件全部投递后才置已投递标志，失败可重试。此处是至少一次事件投递，存在事件入队成功但标记前中断而重投的窗口，不宣称事件 exactly-once；记录创建事务的真正幂等仍需 DB 证明。生成 24 router／236 procedure，API 类型／Biome 通过，进度状态测试 1 项、4 断言通过；真实租约并发、权限撤销、复位及数据库恢复未验收，执行界面、取消及错误下载尚待完成。

导入取消／错误报告批次：新增 cancel 与 errors API，创建者显式过滤并重新检查 company.create，未建立虚构的独立导出角色。cancel 仅改变 READY／RUNNING 为 CANCELED 并撤销租约，已取消请求幂等，不撤销已提交客户；最终任务不标为取消。writer／runner 后续持有检查应阻止取消后新批次，但真实并发时序仍待 DB 证明。errors 只读取本人任务 FAILED 行及上传原值，CSV 带 BOM、双引号转义、多行支持，保留超出原表头的额外字段，生成不重复报告列名，公式样式值以文本导出；不读取其他客户的实际资料。API 类型、Biome、2 项报告测试／3 断言通过，生成 24 router／238 procedure。界面提交、历史恢复、取消／报告下载交互尚未接入，权限与真实浏览器／数据库未验收，整体 active。

导入页面接入批次：新增 CustomerImportTasks，客户导入页连接 start、history、job、run、cancel、errors 实际接口；确认有效记录数后创建任务，可从历史继续分批执行、取消后续记录及下载错误报告。提交携带 expectedValidRecordNumbers，服务器重新预览并比较有效集合，变化则要求重新预览；重试摘要同时包含排序后的已确认记录集合。请求 UUID 在输入变更前保持稳定。执行入口 ref 防重复启动，离开任务组件后停止追加批次，已提交记录不撤销；最多 80 批后有剩余显示继续提示。任务与记录状态提供中文显示，异常保留重试入口。API／App 类型检查、变更文件 Biome 通过；导入纯逻辑测试共 11 项／28 断言通过（非真实数据库测试），预览只读清单 314 文件，copied=0。未应用业务迁移，未真实导入、未浏览器操作或证明与 OKKI 1:1；任务取消并发、租约恢复、跨角色访问和配置变更时序仍需数据库验收。后台事件投递仍为至少一次；UI 的执行循环依赖当前页面，离开后需再次继续任务，不宣称离线自动完成。目标保持 active，客户公海、细分、批量操作、匹配配置、部门角色迁移及邮件保留项仍未完成。

导入事件可靠性／权限验收准备：发现 AgentTriggerService.enqueue 原行为吞掉入队异常，runner 可能错误置 agentEventsDispatched。新增显式 requireEnqueue 选项，导入公司及联系人事件要求成功入队；异常抛出后保留待投递状态及已提交客户，其他既有调用仍保留原行为。队列异常单元测试以明确假数据库依赖隔离，四项／七次断言通过，涵盖首项失败、公司部分任务已存在但后项失败、联系人失败和旧调用兼容。最初对 Prisma 代理 spy 未实际替换方法，测试得到 P1001；已改为纯依赖替身并重跑通过，未把该失败记作数据库验收。access-control.integration 增加实际服务测试，覆盖有效记录集合变化拒绝、同请求重试、不同内容拒绝、owner 也不能越过任务归属、策略关闭后归属过滤、过期租约、原行重试不重复创建、取消幂等和撤销创建权；全局清理纳入导入客户及任务，独立只读清理证明脚本纳入来源、任务和行。API 类型通过；新集成测试因数据库端口拒绝未执行，不能宣称通过。既有集成文件 Biome 有原有非空断言等警告，未以此称全文件无诊断。只读预览清单 314 文件、copied=0；新 BSK daemon pid 31224/session 35389 已恢复但零浏览器连接，数据库/Docker 服务仍不可用。目标 active，真实并发撤权和取消、来源配置、业务迁移及 1:1 渲染与跨角色差异均待补证。

个人客户关注批次：新增 CustomerFollow(companyId,userId) 联合主键、用户及公司级联关系与 20261008200000_customer_follows 非破坏迁移（未应用）。CustomerFollowsService 显式重新检查成员和 company.read，串行化事务确认当前可读客户后只写 actor 自己的关注，createMany skipDuplicates 同状态幂等，取消不删除其他成员的关注；不建立新读取授权，不修改客户归属。companies.setFollow 明确读取动作授权，关注读取／删除范围加入 actor 与可读公司，关系元数据覆盖嵌套关注。公司列表返回当前 actor followed 布尔值（不返回他人关注），scope=followed 同时用于分页、总数及各 facet 统计，仍叠加现有读取范围。前端接入真实按钮及我的关注 Tab、URL scope、失败重试提示，使用共享 Button，无新增 useEffect 或 callsite 样式。已生成 24 router／239 procedure，Prisma generate／validate、API／App 类型通过，scope 三项测试／八次断言通过。实际服务跨用户、重复关注、撤权不可扩大列表、只读成员自己客户可关注、禁用用户拒绝等测试已写入隔离权限套件，DB 不可连接未运行；新清理证明纳入 customerFollow。十二项登记迁移与 316 文件同步清单只读检查通过，copied=0。未同步业务预览或浏览器验收，OKKI 关注权限细节、布局和取消行为仍未实证；此次选择读取门槛是本地实现边界，不能据此声称角色权限已与 OKKI 相同。客户详情入口、保存客群、批量操作、公海及匹配度配置与整个邮件保留范围仍待继续；整体目标 active。

2026-10-09 客户详情关注批次：byId 从显式 actor 关注关系生成 followed 布尔值，不在响应暴露 customerFollows 或他人关系；公司详情头部接入共享 CustomerFollowButton，与列表复用实际 setFollow 并刷新整个 companies 查询范围。详情按钮按 record id 重建，避免沿用上一客户错误状态。隔离权限套件增加实际详情 followed 及无关系数组输出断言，依旧未运行数据库套件。API／App 类型检查通过，变更文件格式通过，预览清单 316 文件、copied=0，没有业务迁移及浏览器验收。

2026-10-09 环境证据：当前 com.docker.service=Stopped，backend 两进程仍从 2026-09-29 存活。读取 Docker host 日志发现 2026-10-05T05:48:15Z engine linux/wsl shutdown requested，cancel cause 为写入 vm/init.log 时报 Insufficient system resources exist to complete the requested service；此后未观察到引擎恢复日志。Windows 当前仍有约 8.7GB 空闲物理内存，不能由历史资源错误断言当前资源不足。旧 Docker CLI exec handles 38710／95407 重新轮询仍 running、无新输出，未将超时作为终止或重复启动的依据。数据库运行和实际 1:1 验收未恢复，源码工作仍可推进，整体保持 active。

2026-10-09 国家地区筛选批次：源码搜索未发现客群保存机制，OKKI 现有证据不足以确认完整条件表达式，未以当前简单筛选代称保存客群或 AI 客群已完成。已为明确可见的国家／地区筛选接入 companyListInput.country、真实 Company.country 查询条件、权限约束 groupBy 国家 facet 和列表 URL 参数；侧栏及表格共用 facet。使用数据库现有国家文本作为值，未凭空转换名称或推断 OKKI 国家代码规范。API／App 类型检查通过，无数据库迁移；预览清单只读 316 文件、copied=0。隔离权限测试新增当前用户国家筛选、隐藏客户不能被手填国家命中、隐藏国家不进入统计以及 owner 范围测试，修改前国家值保留并 finally 还原；数据库不可用，未执行该套件，不能宣称权限运行验收通过。保存客群、复杂组合规则、AI 客群、近七天联系筛选、阶段筛选、公海、批量维护和跨角色真实对照仍待完成。目标 active。

2026-10-09 近七天联系筛选批次：新增 contactWindow=last7days 实际接口与 URL facet，列表记录、总数和侧栏统计应用 companyRecentContactWhere；沿用现有最近联系计算口径（无邮件线程的 CALL／EMAIL／MEETING，occurredAt 为准，仅为空时用 createdAt；邮件使用可读 message.sentAt），排除未来时间及 NOTE。单次 list 共享同一 now 至筛选、facet 和 companyContactDates，窗口按此前七个 24 小时计算；OKKI 自然日／时区边界尚未验证，不能称时间语义 1:1。关系筛选显式叠加 Activity、EmailThread、EmailMessage 的当前读取 scope 与邮箱读取规则，防止 nested where 未自动套用权限而泄露隐藏邮件存在性。检查同时修正服务端预取 scope=followed 原先被改成 all，以及 contactWindow 字符串到契约枚举的转换。API／App 类型检查通过，格式与预览只读清单通过、copied=0；首次格式命令工作目录不匹配未处理文件，已以根目录正确路径重跑。隔离权限套件准备旧事件、未来事件、NOTE、未填写实际时间的近期通话、隐藏邮件、可读邮件及只有客户读权而无邮件／跟进读权的真实服务测试，包含最近联系字段与计数一致性；数据库未恢复，未执行该套件，不能宣称测试通过。未应用迁移或操作真实客户／邮件，未运行 BSK 行为验收。目标 active，阶段、保存客群、AI 客群、公海、批量操作、部门权限对照与邮件保留项仍需继续。

2026-10-09 关注异常边界批次：CustomerFollowsService 在关注事务内再次 requireWorkspaceRole，覆盖初次授权之后、事务开始前账号被停用的场景。新增明确依赖替身的实际服务单元测试，验证事务内停用拒绝且无关注变化、客户查询不存在／不可读时无变化、同一 actor 关注及取消只改自己记录；3 项／7 断言通过，API 类型和新文件 Biome 通过。替身以 Set 表示关注关系，此结果仅证明服务调用及异常分支，不证明 PostgreSQL 唯一键、并发、隔离级别或权限撤销的提交时序。真实数据库与 BSK 对照验收仍待完成；未新增成员权限或修改真实客户。整体目标继续 active。

2026-10-09 运行验收环境复查：WSL Service=Running、Docker Desktop Service=Stopped。实际 dockerDesktopLinuxEngine named pipe 在 1500ms 内连接成功，发送只读 HTTP GET /_ping 后 1500ms 无响应并关闭本次探测句柄；这证明代理管道可连接但未验证引擎健康，不将观察超时认作进程终止。现有 backend 18184／21884 及六个 docker CLI 进程仍存在，未停止、重建卷或重复恢复进程。数据库验收仍无法推进。检查邮件保留项发现 parseReadReceiptReport／correlateReadReceipt 仅存在解析模块及测试，当前 MailIngestionService.NormalizedMailMessage 没有 MDN 报告字段，已有附件写入路径尚未调用解析或关联保存。后续需以原发送快照与实际接收邮箱做关联并记录报告，不将未验证报告当成真实打开或代发授权；目前尚未实现接收回执闭环，整体目标 active。

2026-10-09 已读回执接收首批：新增 MailReadReceipt 与 20261009010000_mail_read_receipts 非破坏性迁移，按通知 messageId／attemptId 唯一，保留 displayed／deleted／dispatched／processed、modifiers、报告时间与接收时间；未更新邮件 isRead 或像素 tracking，报告不是已认证打开证明。MailReadReceiptService 接入 MailIngestionService.forMailbox 新写入及 existing 路径；仅 Gmail／Zoho 实际接收邮箱、INBOUND、一个合法 MDN 附件，拒绝 import 数据。检查有效成员、当前启用自有邮箱、实际同步副本、已 ACCEPTED 发件尝试、请求回执的冻结快照、发送邮箱及所有者、实际 From／当前已验证别名、接受收件人与报告 correspondent；失败不保存，写入错误不吞掉，已存通知需后续重试能力证明。回执 scope 当前限接收 owner 及可读通知，写入限自有邮箱；关系元数据已补齐，尚未实现授权代发成员／共享读取的回执视图，不扩大授权。

Gmail 规范化补充内嵌 message/disposition-notification 附件提取，按 65KB、20 层及最多 1000 部分界限，不从正文猜测机器报告；attachmentId 需额外下载的报告尚未处理。Zoho 使用既有 mailparser 附件写入路径，真实 MIME 收件仍待验证。Prisma generate／validate、API／App 类型与变更文件格式通过，解析／关联套件 7 项／34 断言通过；这些测试未覆盖真实存储服务、唯一索引、并发或真实邮箱回执，不能据此标已读闭环完成。十三项迁移 SQL 只读检查及 317 文件同步检查通过、copied=0；清理证明新增 mailReadReceipt。未应用数据库迁移、未同步运行中预览、未发送邮件。回执视图、Gmail 下载报告、发送 UNKNOWN 后关联恢复、别名删除后的历史报告、自动服务器 From 与 Final-Recipient 差异、接收方 ask／never 及全部真实验收保留待补；客户公海／客群／批量与角色差异也仍待补齐。整体目标 active。

2026-10-09 回执保存服务验证：新增 mail-read-receipt-service.spec，通过实际 MailReadReceiptService.receive 调用解析及关联路径。明确替身数据库下 4 项／15 断言通过，覆盖四种 disposition 与 error modifier 原样存储、未请求回执／冻结账号不符／收件人未接受／缺少存储副本拒绝、导入／出站／多报告歧义拒绝、停用成员拒绝及保存异常传播；API 类型及新文件 Biome 通过。替身没有真实 where 执行和唯一索引，不据此证明当前邮箱查询权限、重复通知幂等或 PostgreSQL 并发，重复通知的真实验收仍保留。已盘点 MailDelivery.list／history／detail 和 send-recovery 展示入口，后续接收状态应在原邮件来源仍可读且通知副本可读时显示，当前尚未接入这些入口。目标继续 active，回执共享／代发视图、Gmail 外部附件获取、真实数据库／浏览器及整个客户剩余范围均未完成。
2026-10-09 回执历史展示批次：MailDelivery.list／history 仅在冻结快照请求回执且来源仍可读时查询报告，显式限制 attemptId、当前接收 owner 和自有可读通知副本，并加入新鲜 AccessService MailReadReceipt scope。无权来源返回空报告列表，未扩展共享或授权代发回执权限。发送恢复／历史列表显示本地化“收件方报告”与原 disposition、modifiers、报告时间，错误标记不丢失，未将报告写为原邮件已读或像素打开事件。API／App 类型检查通过；解析与接收服务的替身套件共 11 项／49 断言通过，不证明真实 SQL 过滤、并发或页面行为。十三项迁移只读检查通过，数据库端口本次连接等待 1500ms 超时。

本批运行了 staging 同步命令，317 个源码文件已复制到 .scratch/mail-e2e 并逐文件校验，不是仅检查；没有启动新预览、应用迁移或声称页面验证通过。之后的权限 scope 补充仅更新主源码，最新清单为 checkOnly=true、copied=0，运行中预览仍不作为最新源码证明。BSK 旧 handle 35389 已返回 exit_code=0、原 pid 不存在，恢复前台 daemon handle 84520／pid 7476，status 显示 browsers=[]、sessions=[]。客户公海、客群、批量操作和真实跨角色／1:1 对照仍未完成，整体目标保持 active。

2026-10-09 客户保存客群首批：新增个人 CustomerSegment（actor、规范化名称唯一、JSON 筛选、version）及 20261009020000_customer_segments 非破坏性事务迁移，十四项 pending SQL 只读检查通过。保存条件限定既有公司列表筛选契约，排除分页／排序、任意 OR 片段和外部 userId，服务入口再次解析；仍未实现 OKKI 完整条件编辑器或 AI 客群。companies.segments／saveSegment／deleteSegment 使用公司读权限和显式当前 actor，事务再次检查成员与当前读权，版本比较及条件更新／删除防止覆盖；关闭访问策略也不允许访问他人客群。没有授予管理员查看他人个人客群的额外权限。

列表接入我的客群 Dialog，保存当前 URL 筛选、改名、替换当前条件及删除定义；应用筛选使用一次 nuqs setState 并重置分页，仍由原列表接口按当前读取范围求结果，没有保存客户 ID 快照或越过公司读取范围。只复用共享 UI、无新增样式覆盖或 useEffect。Prisma generate／validate、API／App 类型及新增文件格式检查通过，契约单元 3 项／18 断言通过，只证明输入边界，未证明数据库权限或真实浏览器。access-control 隔离套件新增实际服务 owner 越权、策略关闭、同名、旧版本、停用成员场景及 finally 清理，未执行；只读清理证明增加 customerSegment。路由生成 24 routers／242 procedures，旧生成文件保存在 .scratch/api-generated-before-customer-segments.ts。预览清单 checkOnly=true、319 文件、copied=0，新迁移未应用，界面与真实筛选验收尚未完成。

本轮环境：Start-Service com.docker.service 返回 Cannot open service，未提升权限、未强停 Docker／WSL 或重建卷。BSK doctor 确认 daemon pid 7476 身份和协议正常，扩展连接数零，未恢复实际 OKKI 对照。该状态不代表完整公海、匹配度、部门层级等行为已验证；完整目标继续 active。

邮件保留项推进：按 Google 官方 users.messages.attachments.get 文档增加 GmailClient.getAttachment 和 gmailReadReceiptAttachments，使用实际消息／附件 ID、编码路径、20 层／1000 part／最多两份报告限制及 65KB 内容限制，只下载机器 MDN 部分，不把正文推断为回执。Gmail 同步在实际写入之前获取外部回执，下载不可用或响应不完整抛出错误，当前游标不推进；调用替身套件 3 项／10 断言与 API 类型通过。无真实 Google OAuth／网络验收，不能证明供应商响应、限流恢复或游标重试行为；已存通知后 receipt 保存失败再同步可能被 Gmail seen 过滤跳过，以及 UNKNOWN 发件恢复关联仍需后续处理。官方依据 https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages.attachments/get 。没有额外发送邮件或应用业务数据库迁移。

2026-10-09 Gmail 接收后失败恢复批次：发现实际 GmailSyncService.ingest 先以 EmailMessageSync 是否存在过滤 batch；MailIngestionService 先写邮件／同步副本再保存回执，保存异常会阻止游标推进，但下一次同游标处理原本会因副本已存在直接跳过，回执永久漏存。已取消将存储副本作为处理完成的过滤，当前未提交页的最多 120 个 ID 全部再次 fetch 并进入既有 mergeExisting 接收路径；回执 createMany skipDuplicates 与 mailInboundEvent 固定 inbound:messageId 去重维持既有幂等边界，没有再次发送邮件。正常未重复页成本无变化，重试／重叠 history 页会增加 Gmail getMessage 和既有副本合并开销，真实限流／大页性能尚未验收。

gmail-sync 替身套件调整已有副本期待，新增模拟已写副本后抛出回执保存错误场景：首次失败不 settle，第二次仍调用 ingest 并完成 settle。9 项／28 断言通过，API 类型和变更文件格式通过；该替身以 Set 模拟副本，未证明真实 PostgreSQL 并发、Gmail API 或自动化副作用的幂等。BSK 本轮 status pid 7476 仍在线、browsers=[]、sessions=[]，不是实际浏览器验证。UNKNOWN 发件之后回执关联恢复、Zoho 重试行为、真实数据库／客户完整 1:1 对照仍未完成，整体目标 active。

2026-10-09 阻塞审计：上一轮是源码进展（Gmail 后存储失败重试修复及 9／28 替身检查），不是完成。连续多个目标轮次已重复实际确认相同外部阻塞：业务／隔离数据库 127.0.0.1:55440 不可连接，Docker 服务停止且自动 Start-Service 无服务访问权限；腾讯 BSK daemon 在线但零浏览器／零 session。本轮重新确认 TCP 1500ms 超时、BSK pid 7476 存活 status 无浏览器、Docker backend 两进程存在且服务 Stopped，不将超时作为进程已终止，不重建数据库或强停 WSL。

完成审计仍不通过：公海领取／回收／限额／历史商机权限、复杂条件／AI 客群、匹配度、批量维护、部门角色的实际授权映射及所有未验证运行行为缺少 OKKI 证据；已有源码与单元结果不能替代真实迁移、SQL 并发／撤权检查、业务页面与跨角色验收。当前可依据已确认契约独立推进的源码批次已保存，继续猜测未知规则不使 1:1 目标更真实。请求用户恢复已登录 Chrome 的 BSK 扩展连接并以管理员启动 Docker Desktop。整体目标应转 blocked 等待这些外部条件恢复，完整范围保留；没有完成、暂停或缩减目标。后续恢复时重新审计环境、执行备份保护的 pending 迁移及隔离验收，再继续对照和实施。

2026-10-09 恢复后阻塞审计第 1 轮：目标已由 continuation 恢复 active，按新审计周期处理，不沿用之前 blocked 计数。当前数据库 TCP 55440 仍 1500ms 超时，Docker 服务仍 Stopped。BSK 旧 exec handle 84520 已不存在，原 pid 7476 也不存在，按已知配置恢复 foreground daemon、idle 1h；新 handle 95021／pid 110692 的 status 确认正常，但 browsers=[]、sessions=[]。这只恢复连接入口，没有 OKKI 浏览器或实际数据验收，未应用迁移、扩大权限或声称完成。用户恢复 Docker 管理服务和 Chrome BSK 扩展的请求仍待回复，完整目标 active，尚未达到本次恢复后的三轮 blocked 审计阈值。

2026-10-09 恢复后阻塞审计第 2 轮：本轮实际 status 确认 BSK pid 110692 仍在线（uptime 37s），浏览器与 session 仍为空；没有重启活进程。数据库 55440 TCP 仍 1500ms 超时、Docker 服务仍 Stopped。同一外部条件连续两轮未恢复，尚未达到恢复后第 3 轮阈值。没有迁移或真实验收结果；未知 OKKI 规则不以推测补齐。完整目标 active，等待已提出的连接与服务恢复请求。

2026-10-09 恢复后第 3 轮发现外部状态变化：BSK status 出现 Chrome instance fe72f546（154.0.0.0，extension/protocol 0.3.2／1.3），因此不标 blocked，恢复实际只读盘点。创建 no-focus session djuq／agent window 218596010，导航 crm.xiaoman.cn/dashboard 后已登录工作台可读；未借用用户标签。数据库仍 55440 连接超时，Docker 服务 Stopped。

通过实际客户设置→移入公海规则设置，看到企业管理客户设置／公海管理完整页面。当前账号当前值：自动移入提前通知 checkbox checked，天数7；排除禁用账号 checked；领取限制“不限制” checked，限制天数输入 disabled=1；领取后不能查看历史商机 checked；公海联系人显示“是” checked，界面说明隐藏后公海客户不允许编辑；移入原因“非必填” checked。自动移入规则、白名单、成员领取上限、移入原因当前表格为空，无指定领取上限成员默认不限。仅记录当前账号配置，未推断出厂默认或执行结果，未切换这些开关。

实际添加移入公海规则（只打开表单、未填写或确定）：规则名称、生效客群、新建私海客群／刷新数据、客户状态 N 天内未联系、开始时间；确定初始 disabled。客户状态下拉实际只见未联系；快照中的 order_time 内部标签不作为业务语义。Esc 关闭表单后因旧 ref 尝试一次不可见点击，BSK 返回 permission_denied reason element_not_visible／effect_state none；随后重新 snapshot、正确打开表单，不绕过点击边界。

点击新建私海客群打开该 session 新 agent tab 218596015，实际创建界面确认：客群名称显示0/32；使用范围公司共享（初始checked）／个人使用；条件规则满足全部条件（初始checked）／任一条件／自定义；条件行支持选择或搜索字段、添加条件；添加二级客群（初始unchecked），说明在以上规则上附加更多条件组；计算客户数、取消／确定。首次引导“设置客群使用范围”说明公司全公司可用、个人仅自己可用。未确认创建、计算客户数、改变范围或读取实际客户记录。当前已实现个人平面筛选保存仍明显不等价该完整界面，名称长度100及共享／表达式／二级客群未对齐，不能标已完成。接下来据新证据继续读取可用字段、表达式与角色边界，数据库迁移／跨角色执行验收仍待环境恢复。整体 active，先前阻塞审计因浏览器恢复而打断。

2026-10-09 客群条件只读对照：BSK session djuq／tab 218596015 完成首次使用引导（使用范围→自动筛选→二级分群→我知道了），只在未提交的新建表单中展开字段和选择规则，没有确认创建或计算客户数。字段选择分公司信息、联系人信息、日期时间；公司字段实际可见公司名称、简称、编号、标签、国家地区、时区、阶段、来源、分组、星级、类型、采购意向／年采购额、网址／传真／座机／地址／备注、阿里身份、联系人数、跟进人／原跟进人、客户通跟进人／原跟进人、创建人／最近修改人、跟进人数、入公海次数、疑似重复、来源详情、创建方式、产品分组、关注人、总商机数／输单数、卡点类型及 WhatsApp／Mobile phone／Skype／Facebook／LinkedIn 和当前自定义字段。来源只证明当前账号可选字段，不推断他人配置相同。

选择公司名称后运算下拉当前可见“为空／不为空”，未证明该字段完整运算集合，不能自行将 contains/equal 当作已验证。选项及自定义 wrapper button 两次点击返回 element_not_visible、effect_state none；重新快照后点击可见实际 radio 成功，不用 DOM 强制点击或忽略可见性边界。“自定义”实际是 criteria visual 可视化嵌套 children 条件组，不是已证明的自由表达式文本：且／或切换、条件行、添加条件、添加条件组。点击添加条件组后出现第二组字段行。勾选未提交的添加二级客群后显示自动生成（默认checked）／手动添加；自动生成说明按单选／多选字段选项生成二级客群，必填二级分群字段。手动模式、字段运营权限及计算真实结果仍待对照。

据实际名称0/32计数，将当前个人客群 API name.max 与 UI maxLength 从100改为32，不修改数据库或真实客群；现有契约回归3项／18断言、变更文件 Biome 通过，不据此证明32字符与 Unicode计数边界或完整客群。共享作用域、可视化规则、二级分群、跨模型计数／当前读取范围以及真实执行仍待实现和验收，整体保持 active。

2026-10-09 二级客群只读补证：当前 djuq／218596015 新建未提交表单，自动分群字段下拉显示标签、国家地区、时区、客户阶段、来源、分组、星级、类型、采购意向、年采购额、阿里身份、跟进人、来源详情、创建方式、产品分组、关注人、卡点类型。国家地区在对应展开位置出现“不可自动生成二级客群，可通过手动添加二级客群”提示，因此不能将所有菜单字段一律解释为可自动枚举，也不能由名称推断禁用条件。未选择任何真实值、未计算客户数。

关闭自动字段下拉后点击实际手动添加 radio，待新快照确认出现独立二级客群名称0/32、子客群自己的全部（初始选中）／任一／自定义条件、独立 second filters 行／添加条件与二级客群添加按钮。说明二级定义应有独立名称和规则，并以父客群规则为前提，不是仅在平面列表额外添加标签。首次在下拉仍展开时点击radio没有更改状态，以实际后续快照为准；再次关闭下拉、点击可见radio后新界面确认，未以 click成功响应认定状态更改。

当前个人 CustomerSegment 只有平面filters，并没有层级criteria、共享范围、自动分群字段或子客群定义；没有新增菜单后将其称为此能力完成。以上新证据用于下一批结构和查询实现，真实权限、父子组合结果、空值计数与重复多选归属仍需隔离运行证明。目标保持 active；数据库与业务预览迁移仍未恢复，BSK只读证据不替代实际数据库验收。

2026-10-09 客群条件树基础批次：新增 customer-criteria.ts，以已观察可视化结构表示 condition 和 and/or group，保留嵌套语义；当前仅接受已观察 is_null/not_null 操作符，字段值由后续受控 resolver 映射，不执行任意查询对象或表达式。输入在递归解析前迭代限制128节点、8层、单组32项并拒绝循环／空组／未知属性；这些是本项目资源边界，非已证明的 OKKI 边界。纯编译器返回组合结构，unsupported resolver 异常直接传播，不静默忽略条件扩大结果。

该模块尚未接入 CustomerSegment 存储、Company 列表或 UI，不能宣称嵌套客群已可用，且没有字段类型映射、联系人／邮件条件授权或完整操作符。新增纯逻辑3项／8断言通过，覆盖混合组结构、非法／循环／深层输入在resolver调用前拒绝、未知字段异常传播；API 类型及文件格式通过，无数据库访问／迁移或真实客群创建。后续必须把原读取 scope 与树结果用 AND 组合，不能允许 OR 覆盖授权；父子客群也需保留一级条件并验收真实查询及计数。整体目标 active，完整1:1及数据库/浏览器行为尚未完成。

2026-10-09 客群条件查询接入：companyListInput 新增可选 criteria 条件树，CompaniesService.buildWhere 以 AND 结合原字段筛选，列表外层继续 AND 原 scope／联系窗口；facetCounts 同时应用该条件树，使用既有 guarded Company 查询范围，不让内部 OR 代替授权。customerCriteriaWhere 映射现有 nullable 公司字段 country／industry／leadSource／timezone／website／phone／description／customerLevel／productInterest 的 SQL null/not-null。其他字段明确 BadRequestException，不静默跳过；尚未确认 OKKI “为空”是否包含空字符串，因此只声明本项目 SQL null 语义，非1:1语义已验证。

条件树目前通过列表API可查询，没有编辑器或URL parser；CustomerSegmentFilters 显式排除 criteria，避免当前UI不支持而保存后应用时丢失条件。真正持久化与UI接入仍待后续完整完成，不能把新增API称为完整客群。新增查询逻辑2项／4断言通过，API类型和变更文件格式通过；隔离权限套件country场景增加OR(null,not-null)不能读取隐藏客户及facet不包含隐藏国家的实际服务断言，类型通过但数据库仍55440 TCP1500ms超时，未运行集成测试。没有迁移、扩大共享授权或修改真实客户，完整目标active。

2026-10-09 客群条件保存与应用接入：CustomerSegmentFilters恢复criteria，保存时customerCriteriaWhere验证当前字段映射，不允许存入后续必然无法查询的字段。companyListInput新增segment ID；列表按显式actor查询定义，当前公司读权重新assert，即使owner也不能读取他人个人定义，找不到返回错误不退化为全部。保存定义的字段条件、树、mine/followed范围及相对联系窗口形成独立AND，与当前列表筛选/权限范围交集；facet同步使用该segmentWhere。URL保存ID，服务端加载树，避免nuqs未知objectkey丢失criteria。

我的客群按钮应用URL平面条件和segment ID，当前criteria由已加载定义保留用于保存／替换；定义查询期间禁用提交。新增退出当前客群，修改后刷新整个companies查询范围。改名使用原完整filters，防止丢树；复杂树编辑器仍未完成，未声称完整1:1。前后端类型检查与格式通过，保存契约回归3／18通过。隔离权限套件准备实际保存not-null树后应用列表／facet不暴露隐藏公司及owner借用他人ID拒绝，未执行数据库；修正旧测试fixture名称到32以内。真实JSON持久化、并发、删除已选定义后的行为、完整读权与浏览器需后续验收。无迁移或真实客户修改，目标active。

2026-10-09 客群可视化编辑首批：新增 packages/ui CustomerCriteriaEditor，复用共享 Select/Button/fieldset，支持and/or组、递归嵌套、添加条件与组、条件移除及保留非空组；UI添加遵循当前128节点／8层／32子项本项目边界，无useEffect或业务端样式覆盖。个人客群表单接入criteria草稿、编辑已有定义、移除整树和真实saveSegment；成功、取消、切换编辑对象、删除编辑对象／替换定义时重置草稿。修正editing定义无树时错误回退到当前应用客群的树，避免编辑另一客群继承无关条件。配置显示目前可映射九个公司字段、null/not-null，等级／产品兴趣按本项目字段名称显示，不冒充已验证的星级／采购意向映射。

App类型通过；App文件Biome通过。根Biome配置忽略packages/ui，最初check未处理共享UI文件，因此另用.scratch/customer-criteria-format最小formatter配置实际格式化共享UI（Formatted1），不称该文件已通过根lint。预览清单320文件、checkOnly=true、copied=0。尚未运行实际浏览器交互、JSON数据库保存／并发或跨角色验收，编辑器当前字段和操作符明显少于OKKI完整集合，且共享、二级分群／AI客群、公海等仍未完成。完整目标active，不能以类型检查代替1:1验收。

2026-10-09 编辑器隔离浏览器检查：新增 customer-criteria.browser.tsx/server，Bun实际bundle共享CustomerCriteriaEditor，无数据库／tRPC／真实记录。BSK新session qzcy使用已连接Chrome原生click，初始root and+country null；添加条件组后出现真实嵌套group，点击子组Select→满足任一条件后只读DOM记录子组or、父组and。点击禁止编辑后只读DOM检查fieldset内所有按钮disabled=true且树仍为此前结构。证据.scratch/customer-criteria-ui-proof.json，仅证明共享组件状态和禁用交互，不证明业务权限、完整CustomerSegments表单、保存接口、数据库或OKKI跨角色一致性。

初次fixture有pre aria-label非法属性Biome错误，已移除；浏览器bundle使用修改前wrapper，但共享编辑器源无变化，不能称新版wrapper无诊断已被浏览器重新验收。fixture最后Biome通过，App类型通过。BSK session stop确认qzcy关闭、无借用tab失败；通过3262监听进程commandLine匹配仅停止本轮创建的fixture服务器，原exec57092返回exit_code1，停止已验证，未重启业务服务或改数据库。全目标仍active，真实页面和数据运行验收、共享／二级／完整字段仍待补齐。

2026-10-09 客户权限实际对照：已通过腾讯BSK实际角色页查看客户设置管理员，独立动作／当前勾选状态与五项角色可见范围记录在 docs/plan/okki-customer-permission-matrix-2026-10-09.md。原项目company资源只有read/create/update/delete/assign/export/share和own/team/all/shared，不能据此称客户／公海操作及部门范围1:1。角色编辑只读、未保存、更改勾选或管理成员；取消后实际标题返回角色权限，session xgsk停止无失败。当前浏览器在线、数据库TCP55440仍1500ms超时。共享客群具体角色授权、其他角色、真实执行与成员映射仍缺证据，保持完整目标active。

2026-10-09：补齐单条件客群的编辑入口。条件编辑器将已有单条件以单子项 AND 组呈现，保留查询含义，用户可继续添加条件及嵌套分组；打开编辑器本身不写入存储。沿用禁用状态、128 节点及深度限制。共享组件格式化通过，apps/app TypeScript 检查通过。本次改动未执行浏览器和数据库验收，上一轮分组浏览器证据不覆盖此新增入口。角色对照证据见 okki-customer-permission-matrix-2026-10-09.md。目标保持进行中，数据库迁移及真实跨角色验证未完成。

2026-10-09 单条件编辑入口浏览器复验：BSK session ntug，自建无数据库 fixture 127.0.0.1:14219。初始 state 仍为 country/is_null 单条件；界面呈现单子项 AND 组及添加入口。原生点击添加条件组后，原条件保留，形成外层 AND 与新增内层 AND。原生切换禁止编辑后，DOM 只读检查确认全部 fieldset 按钮 disabled，条件未改变。session stop 成功，监听进程命令行核实为本轮 fixture 后终止。此证明仅覆盖共享编辑器及禁用属性，不证明角色权限或数据库保存。数据库 55440 本轮仍超时。

2026-10-09：修复客群定义加载失败/已删除后的保存风险。定义请求未成功时禁用保存操作；当前 segment ID 无对应定义时，新建和“替换为当前筛选”禁用并由提交处理再次检查，避免丢失尚未加载的条件树。显示不可用提示，退出当前客群在加载失败时仍可用。编辑其他已加载客群沿用自身 filters。应用 Biome 和 TypeScript 检查通过；未执行业务页面与数据库保存验收。SQL null/空字符串语义维持现状，不能在未取得 OKKI 执行证据前宣称一致。

2026-10-09：开始补齐已观察到的批量关注/取消关注。新增严格批量输入（1至200个唯一客户ID，此上限为本地实现限制，非OKKI已验证上限）和 CustomerFollowsService.setMany。事务先读取全部所选客户并核验读取范围，全部可读才写入；只写当前 actor 的关注关系，createMany skipDuplicates，取消只删除 actor 的对应关系。API 类型检查通过。服务假数据库测试覆盖权限拒绝无写入、批量重复操作不改变其他用户关系、重复ID拒绝；尚未接入 router/列表选择界面，尚未有数据库事务/撤权并发验收，不能标为批量功能完成。

2026-10-09 批量关注 API 接入：CompaniesRouter.setFollows 使用严格 companyBulkFollowInput，AccessService 显式把该 mutation 归为 company/read，服务使用相同路径生成 actor 上下文。tRPC CLI 实际重生成24 routers/243 procedures，旧生成文件保留唯一备份，复制后比较hash一致。API/app TypeScript 检查通过，5项关注服务单测通过（假数据库，不是SQL证明）。DataTable 尚无行选择能力，批量列表入口仍需在共享组件中实施。此轮未执行迁移或数据库业务测试。

2026-10-09 批量关注列表接入：共享 DataTable 新增可选受控 selection，表头本页全选/部分选择、行checkbox阻止点击冒泡、空态colspan与展开子行占位兼容。客户列表接入已选数量、关注/取消关注/清空、API错误提示，提交时禁用选择及重复操作，成功失效companies缓存。选择按完整列表输入key重置，返回之前筛选不恢复旧选择，当前数据已消失的记录不会提交。不新增useEffect或调用侧样式。app TypeScript及调用侧Biome通过，共享组件独立格式化通过；本轮未做浏览器、SQL、撤权并发验收。仅本页选择，OKKI跨页全选未实现，不能宣称批量功能1:1完成。

2026-10-09 新增 customer-selection.browser.tsx/server 隔离 fixture（无数据库/tRPC），BSK session jwjh 浏览器实测共享 DataTable selection：单行a勾选后ids=[a]、表头aria-checked=mixed、opened=0；原生表头点击后ids=[a,b]、opened仍0，再点击取消ids=[]；禁止选择后全部checkbox实际disabled=true。session正常结束，监听进程核实为本轮fixture后停止。app TypeScript检查通过。证据只覆盖共享表格交互与disabled属性，不覆盖真实批量API调用、权限、页面筛选选择重置或SQL事务。

2026-10-09 修正单个及批量关注的事务授权：两个入口现在都在事务客户端上重新读取当前 company/read 授权和当前客户可读范围，再与请求上下文范围取交集，不仅检查停用状态。新增服务测试：请求起始放行、事务内策略启用且读取授权撤销时，单个/批量入口均拒绝，关注关系无变化。6项假数据库测试/16断言通过，API TypeScript检查通过。尚未证明真实SQL并发撤权的提交顺序和serializable行为；该项仍须隔离数据库恢复后验证。

2026-10-09 新增隔离数据库批量关注验收测试（access-control.integration.spec.ts），沿用固定专用数据库保护。场景覆盖：setFollows实际授权动作read；管理员多条关注；销售混入不可读客户整批拒绝且无新增；重复批量关注唯一；管理员取消自身关注不删除销售关系；其他客户管理员关注保留；归属转移后旧actor不能取消；只读角色可关注可读客户；停用后批量取消拒绝。finally恢复测试账号状态/客户归属，清理仅隔离fixture用户关注。API TypeScript检查通过。55440再次连接超时，因此本轮没有运行此集成测试，不能把准备好的断言当成通过证据。真正同时进行的SQL撤权并发仍需另行补测。

2026-10-09 数据库恢复复查：旧 exec handles 38710/95407 已明确 Unknown process id，不再当成正在等待的有效句柄。当前 com.docker.service Stopped，WslService Running，后台18184/21884及Docker Desktop仍存在。当前Windows token非管理员；Start-Service实际失败Cannot open service。backend日志尾仍包含Oct5资源不足关停事件及Oct8诊断超时，不能把旧日志当成当前资源不足证明。本轮未终止后台/WSL，未重建数据，未重发任何邮件。数据库恢复与SQL验收依赖管理员侧恢复Docker服务；仍可继续独立源码实施，目标未完成。

2026-10-09 批量输入入口验证：服务测试以运行时非法输入覆盖空选择、空白ID、去空白后重复ID、201个选择、超过100字符ID、字符串布尔、伪造userId。全部在开启事务前拒绝，原有其他用户关注关系不变。7项服务单测/25断言通过，Biome通过。本地200条限制仍非OKKI一致性证据；SQL/跨页全选仍待完成。

2026-10-09 部门范围计算基础：新增 departmentScopeIds，在已有1000节点/8层树校验后计算指定根部门或根+下级闭包。拒绝不存在根、循环和孤立树，不含上级/兄弟，空根为空，重叠根去重。4项层级单测/26断言通过。该函数尚未接入 AccessService 或角色界面，未新增主管关系、未改变现有客户权限；仍需完成这些执行链及SQL验收，不能把算法通过当成OKKI部门范围已完成。

2026-10-09 新增共享DB部门成员解析 departmentOwnerIds（access-departments导出），供API及Agent统一使用。实际读取部门树，验证1000节点/8层、父节点存在/无循环；按显式根/根+下级查成员，多部门成员去重，空根不查询、不放大范围。假数据测试验证直属/子部门、排除上级兄弟、多部门去重、缺失根/循环拒绝；1项6断言通过，DB package类型及Biome通过。当前尚未挂接新scope枚举/AccessService/Agent运行时/角色界面，权限仍未变。本轮实现解析基础，不是部门权限执行链完成。

2026-10-09 接入 department/department_tree 两种显式权限scope：只允许company/contact/followup资源，validGrant与API输入refine拒绝其他资源，角色编辑器只在相应业务资源呈现本部门/本部门及下级部门。AccessService.scope及共享recordActionAllowed/recordAccessScope均调用departmentOwnerIds，区分直属/子树；已有role数据不自动修改。5项部门/层级测试32断言、API类型及调用侧Biome通过。仍须检查Agent所有消费路径、运行时授权专项测试及隔离SQL；主管关系及主管部门scope未实现。当前没有给真实成员配置新scope，不宣称与OKKI执行一致。

2026-10-09 Agent消费路径核对：agent/lib/read-access.ts 使用共享 recordAccessScope 构造公司/联系人/跟进读取；agent/lib/access.ts 的客户/联系人/商机任务写入检查使用共享 recordActionAllowed，因此已接入新增部门范围；本轮未修改Agent代码或eve逻辑。新增共享运行时测试：直属范围拒绝子部门客户，子树范围允许相同读取，读取scope包含相应owners；仅read grant仍拒绝update，mail/settings部门grant无效。2项假数据库测试12断言及API类型检查通过。尚不证明真实Agent会话/SQL/现有成员迁移一致，保留待验收。

2026-10-09 主管关系基础：AccessMember新增managedTeamIds默认空数组，独立于所属teamIds；新增追加字段迁移20261009030000_access_managed_departments，已列入15项SQL白名单，尚未执行。成员assign输入managedTeamIds可选，省略保留原值，显式空数组撤销；校验指定部门存在，沿用成员版本、policy版本、待执行Agent任务取消及审计，审计加入主管部门before/after。部门层级删除阻止仍被主管关系引用的部门。Prisma7.9.1 generate/validate、API类型、Biome、15项迁移静态检查通过。主管scope、管理界面、旧团队删除入口和真实SQL还需补齐；未修改真实成员或重启旧schema运行时。

2026-10-09 主管部门scope接入：managed_department_tree仅业务资源可用，AccessService.scope及共享记录读取/操作运行时只按managedTeamIds取主管子树，与所属teamIds独立；空主管列表不自动退化为所属范围。角色范围列表加入主管部门及下级部门。共享运行时测试证明仅所属关系仍拒绝，显式主管关系后允许；2项14断言、API/app类型与Biome通过。源码检查只有access-hierarchy.service.ts执行accessTeam.delete，已包含主管引用保护，没有额外旧删除入口。主管配置界面、迁移执行、SQL/浏览器/真实角色验收仍未完成。

2026-10-09 主管关系管理界面接入：成员权限卡片区分所属部门/团队与主管部门，主管复选框独立状态，保存传managedTeamIds（清空明确撤销），停用或保存中禁用主管编辑。文案说明主管关系本身不授予访问，需角色主管范围。现有version key重载已保存分配，无useEffect和新增调用侧样式。app TypeScript及Biome通过；契约测试区分省略/显式空数组并拒绝mail主管scope，部门测试3项18断言通过。尚未浏览器验证配置界面或迁移应用，未设置真实主管关系。

2026-10-09 部门管理页主管引用展示：departments接口增加supervisorCount；界面同时显示直属成员/主管/待接受邀请，在主管引用存在时禁用删除，与后台保护一致。替换过时的“部门树不扩大客户范围”说明为角色显式选择直属/下级/主管范围，邮箱仍独立授权。层级安装审查快照的assignment加入managedTeamIds，确保审查覆盖主管关系。API/app类型及Biome通过；尚未浏览器验证、SQL迁移或真实关系保存。旧权限和真实成员保持未修改。

2026-10-09 新增隔离SQL部门范围集成用例：建立fixture父子部门及仅company/read角色，经真实saveRole/assign切换直属、子树和主管子树；验证直属可读父部门客户不可读子部门，子树可读子部门但不可update，空主管关系不继承所属部门，显式主管子部门后仅可读子部门客户。finally恢复原成员role/team/managed映射，临时role/teams列入既有afterAll清理。API类型检查通过。测试尚未执行，数据库迁移及SQL仍无通过证据；兄弟排除目前只有假数据单测，需要SQL场景另补。

2026-10-09 主管配置审查补齐：mail-impact-snapshot完整读取managedTeamIds并将排序后的值纳入审查指纹，原mail内容范围未扩大。AccessService.assign在事务取得policy锁后重查管理员身份与目标成员有效性，避免仅使用请求起始检查保存主管关系。API类型及Biome通过。上述变更尚未进行SQL并发及审查fingerprint集成验收；未保存真实授权。

2026-10-09 预览同步准备修复：stage-okki-mail-preview.mjs新增完整apps/api/src、API package.json及packages/db/prisma目录，避免生成类型/共享代码已同步而API执行代码或新增迁移缺失。--check输出明确sourceValidated与targetCompared，源检查不再称目标已验证。实际只读检查638files/copied0/sourceValidatedtrue/targetComparedfalse，15项迁移静态验证通过，databaseChangedfalse。未复制到旧预览、未重启服务、未执行SQL；运行中页面仍不能代表当前源码。

### 2026-10-09：所选客户 CSV 导出首批实现

新增 companies.exportSelected、CustomerExportService 和列表导出按钮。输入限定 1–200 个唯一客户 ID，导出五个基础字段，保留选择顺序，CSV 使用 UTF-8 BOM、引用转义和公式防护。开启访问策略时，在 Serializable 事务内重新检查成员状态以及独立 company/read、company/export，并同时应用两个记录范围；任一所选客户不可访问则拒绝整批。关闭策略时沿用现有策略语义，没有新增强制授权规则。没有导出关联联系人、私人标签或其他关联数据。

4 项测试、18 个断言通过：输入边界、CSV 转义、独立导出授权、停用检查和范围交集。权限测试使用模拟数据库，并非 SQL 或跨角色实际执行证据。API 和应用类型检查通过，生成路由为 244 个过程。

当前只是所选客户基础 CSV；OKKI 导出字段选择、格式、跨页全选、完整界面及当前账号不可见入口仍未核实。数据库和 Docker 服务尚未恢复，未迁移、未更新业务运行实例，真实浏览器导出及 SQL 权限验收未完成。整体 1:1 目标保持未完成。

### 2026-10-09：手动跨页选择修复与隔离浏览器证据

列表选择键排除分页、每页数量和排序参数，保留全部筛选参数；已选 ID 不再与当前页取交集。分页和排序保留手动选择，切换搜索、范围、客群或其他筛选清空。关注和导出共用待执行状态，操作期间禁用选择变更；超过现有 200 项接口边界时显示明确错误且不接受额外选择。现有后端会重新检查完整请求的权限，没有以本页记录替代请求。

选择身份测试 1 项、6 断言通过，应用类型与格式检查通过。BSK 会话 fmfv 在无数据库隔离页面使用真实 DataTable 和新选择辅助函数验证：第一页选 a，分页至第二页仍有 a；第二页全选得到 a/c/d；取消第二页全选保留 a；返回第一页 a 勾选且表头混合；切换范围后全清空，行打开次数始终 0。独立服务器已按监听进程命令行核实归属后停止。此证据不覆盖完整 CompaniesTable、真实 API、SQL 权限或生产页面。

该修复支持手动跨页选择，OKKI 一键跨页全选与大批量执行仍未实现，不计为完整功能对齐。Docker 服务复查仍 Stopped，数据库迁移和业务运行更新未执行。

### 2026-10-09：分组／标签事务内权限重查

复核已有单客户分组、标签保存路径：原有 assertCompanyAccess 依赖请求开始时的 writeScopes，未单独计算事务内的新授权。新增 requireCustomerAssignmentAccess，两个服务在 Serializable 事务内保存关系前调用：重查工作区有效成员，保留原记录／关闭策略时的负责人检查，重查 company/read 和 company/update，并将两者新记录范围共同用于查询。任何失败发生在读取／修改分组或标签关系之前。没有新增角色、扩大范围、改变标签覆盖及私人标签保留规则。

模拟数据库测试 2 项、10 断言通过，验证范围交集以及两条入口对事务内停用、update 撤权和记录移出新范围的拒绝；API 类型和格式检查通过。未完成真实 SQL 并发验收。

BSK 会话 vtix 只读核对当前客户批量工具栏。DOM 明确显示设置标签按钮所在溢出项 aria-hidden=true、opacity=0、pointer-events=none，elementFromPoint 命中外层过滤行，因此之前 native click 没打开面板不能证明无功能。没有执行保存、移动、写跟进、发送等业务提交。已停止会话，未借用原有标签页。批量标签追加／移除／覆盖及移动分组语义仍缺可见面板证据，未据此盲目实现接口；这些功能保持未完成。

### 2026-10-09：批量标签实际面板与首批实现

BSK 会话 rmhs 将自有代理窗口调整为 1900 宽后，以原生点击成功打开设置标签。真实弹窗标题“给1个客户修改标签”，提供“批量添加标签”（默认选中）和“批量删除标签”，标签选择为空时确定禁用；没有覆盖模式。取消后打开移动分组面板，显示目标客户名称、分组搜索及“暂无此分组”，未保存或提交任何业务修改。会话已成功停止。此前失败是窄窗口溢出项不可点击；不能解释为 OKKI 功能不可用。

新增 customerSettings.applyBulkTags 和严格输入（1–200 个唯一客户、1–100 个唯一标签、add/remove）。Serializable 事务中重新检查当前成员、read/update 权限和记录范围，同时保留请求范围及关闭策略时原有负责人限制；一次查验全部客户，避免逐客户重复授权查询。全部客户和可见标签核验后才增删关系。添加 skipDuplicates；删除仅作用于明确选中的可见标签，保留其他标签及他人私人标签。

列表已接入设置标签弹窗，默认添加，可改删除，冻结打开时选中的客户，支持加载／失败／重试／空标签状态，保存后刷新列表并清空选择，保存期间禁用其他批量操作。共享 radio-group 由 shadcn CLI 加入 packages/ui，并改用现有 cn 工具；移除 CLI 因别名配置额外加入的 cn 依赖，没有保留新增第三方依赖。

批量标签及单客户授权模拟测试合计 5 项、41 断言通过；API、应用及共享 UI 类型检查通过。生成路由 245 个过程。模拟测试不代表 SQL、真实跨角色或业务页面验收。尚未验证真实批量标签页面、应用迁移或部署；大批量／跨页全选、OKKI 标签管理跳转和完整选择器外观仍有差异，移动分组替换语义未获证据。整体目标未完成。

### 2026-10-09：批量标签实际组件隔离浏览器验收

新增无数据库 tRPC 测试服务器与浏览器入口，加载实际 CustomerBulkTags、共享单选／复选组件、实际语言和 tRPC Provider。服务端仅返回模拟权限、标签及延迟成功／失败响应，不发送消息，不连接真实数据库。发现 mutateAsync 完成到列表刷新完成期间可再次操作的窗口，增加同步提交 ref 锁及覆盖整个流程的 working 状态，统一禁用模式、标签、取消、确认和入口。

BSK 会话 pmcq 验证：打开目标为 a/b 的两客户弹窗，默认添加，未选标签确认禁用；改为删除、选公司标签，原生确认后模式、复选、取消和保存均禁用；成功后弹窗关闭，completed=1，客户选择空。测试服务器只收到一次 companyIds a/b、company-tag、remove 请求。第二轮模拟失败：选择私人标签，默认添加，确认返回“模拟：修改权限已撤销”；弹窗及已选标签保留，可取消或再次操作，没有触发完成清空。记录总共两个显式确认请求，第二个为 a/b、private-tag、add。

应用类型与格式检查通过。会话停止成功，无借用页；监听进程核实属于本轮隔离服务器后停止，exec 终止。上述证据覆盖实际弹窗与模拟传输，不证明真实业务页面、SQL 权限、提交后真实关系或完整 OKKI 外观。没有扩大为已完成 1:1。公海、其他批量动作、跨页全选和实际数据验收继续未完成。

### 2026-10-09：批量标签 SQL 用例及部门分配目标补齐

隔离 access-control.integration.spec 新增真实数据库用例：重复添加幂等、不可访问客户混合选择整批拒绝且原关系保留、只读拒绝、他人私人标签拒绝、停用拒绝、角色撤权后旧上下文拒绝、管理员显式可见公司标签跨记录增删，以及其他公司／私人标签保留。finally 恢复销售成员映射、停用状态并删除本测试创建的关系／标签。API 类型检查通过，但 SQL 用例未执行。再次核实 Docker com.docker.service Stopped，127.0.0.1:55440 TCP 超时；没有执行迁移或更新运行实例。

检查 resolveOwnerId 发现新部门范围仍只使用旧 team 目标检查，导致已显式授予 department／department_tree／managed_department_tree 的分配操作无法选择对应成员。目标检查新增直接部门、下级部门及明确主管部门子树，复用既有 departmentOwnerIds。保留 all、team、自身、无策略时旧管理员／负责人语义和目标成员有效性检查；不授予任何实际成员新角色，不变更原邮箱权限。模拟数据库用例 1 项、7 断言通过：直属排除下级，子树包含下级排除兄弟，主管范围按独立映射选择目标且空映射不继承所属部门。API 类型和格式检查通过。

该分配范围支持是本项目已授权范围的一致性修复；OKKI 当前跨角色真实分配语义和完整客户权限迁移仍未验证，不能计为 1:1 完成。新 SQL 用例及部门分配真实保存均需数据库恢复后验收。

### 2026-10-09：新建记录分配的撤权检查

继续检查 resolveOwnerId，新建记录没有 recordId 时原逻辑依赖请求上下文的 assign grants，可能保留旧分配范围。开启访问策略时现在读取当前成员角色和当前 assign grants；非自身的目标须有当前分配权限，目标成员必须同时符合请求起始和当前范围。旧 all 被缩小至直属部门后不能分配下级；旧直属范围即使当前扩大到 all 也不能扩大该次请求。关闭策略时沿用已有上下文与旧负责人规则；没有修改实际角色。已有记录继续使用 recordActionAllowed 重查记录 assign 权限。

负责人模拟测试 1 项、10 断言通过，新增旧 all 撤权、缩小到 department、旧 department 新 all 三个拒绝场景。API 类型和格式检查通过。隔离 SQL 批量标签用例加入旧上下文在角色撤权后调用新建记录 resolveOwnerId 的拒绝断言；该 SQL 用例仍未执行。真实跨角色分配、保存和并发验证仍未完成，目标保持进行中。

### 2026-10-09：批量字段面板及采购意向语义

BSK 自有宽窗口会话 pqhz 原生打开“编辑字段”面板，标题“将1个客户编辑字段”，字段选择为空时确定禁用。可见字段：客户来源、默认付款计划、客户账期、客户类型、年采购额、采购意向、国家地区、时区、客户星级。选择采购意向并打开其值选择器，看到“未知、低、中、高”；它是意向等级，不是产品兴趣文本。客户来源也使用选择器。没有点击确定或提交业务修改，会话已停止。

新增独立 CustomerPurchaseIntent 枚举（UNKNOWN/LOW/MEDIUM/HIGH）及 Company.purchaseIntent 可空字段。新增事务包裹的 additive migration 20261009040000_customer_purchase_intent，旧记录保留 null，不回填或改写 productInterest。创建、修改、列表和详情查询已接入，省略不修改、显式 null 清空；四档合法值及产品兴趣独立性的契约测试 1 项、12 断言通过。Prisma generate/validate 与 API 类型检查通过，路由重新生成 245 个过程。

待迁移允许清单现 16 项，静态验证 databaseChanged=false。迁移未执行、旧业务运行实例未更新。采购意向还缺单客户／批量编辑 UI、导入导出、搜索和实际数据验收；付款计划、账期、年采购额缺对应客户模型及完整面板规则，其他字段尚需逐项核验。这是模型准备，不能计为批量字段功能完成或 OKKI 1:1 完成。

### 2026-10-09：采购意向新建／详情 UI

新增前端统一四档选项和合法值判断。客户新建表单加入采购意向，初始为未设置，显式选择四档；提交独立 purchaseIntent，成功重置为空。详情使用现有 InlineSelectField，区分未设置与 UNKNOWN，支持显式清空，并沿用记录 update 权限及字段保存中禁用。productInterest 文本保持独立。

应用类型和格式检查通过；未在真实业务页面或 SQL 中验证该字段，未执行迁移。检查预览准备脚本发现缺少本阶段新增 customer-bulk-tags.tsx、customer-selection.ts、customer-purchase-intent.ts，已补入文件清单。只读 --check 检查源文件，copied=0、targetCompared=false，不代表运行实例已更新。待迁移 16 项静态检查通过、databaseChanged=false。整体仍缺采购意向批量编辑、查询／导入导出和实际业务验收，以及其余 OKKI 字段完整实现。

### 2026-10-09：批量字段首项采购意向端到端源码接入

新增 companies.applyBulkField、CustomerBulkFieldsService 和严格契约。当前明确支持 purchaseIntent 四档枚举，拒绝任意字段、伪造 userId、空值、空选择和重复客户；1–200 个客户上限沿用本项目批量边界，不是已验证的 OKKI 限制。Serializable 事务内复用整批 read/update 范围重查；所有客户合法后仅 updateMany purchaseIntent，返回更新记录数，数量不一致抛冲突以回滚。

列表接入编辑字段弹窗，打开冻结选择目标；先选择字段、再选择四档值，未选择时确定禁用。提交锁覆盖接口及刷新流程，保存中禁用选择／取消及其他批量操作；成功刷新清空客户选择，失败保留弹窗与错误。字段选择器目前仅采购意向，其余八个 OKKI 字段保持未完成，没有将首项支持算作完整功能。该新组件加入预览源清单。

模拟测试 3 项、14 断言通过：只写明确字段、停用／撤权／混合不可见记录在写入前拒绝、严格输入。API／应用类型和格式检查通过，生成路由 246 个过程。源预览只读检查 copied=0，未更新业务实例。没有浏览器验证新批量字段弹窗、SQL 更新或迁移；产品兴趣与采购意向仍保持独立。整体 1:1 目标保持进行中。

### 2026-10-09：批量采购意向实际组件浏览器证据

扩展既有无数据库测试入口，加载实际 CustomerBulkFields 与真实 Provider，模拟端使用严格 customerBulkFieldInput。BSK 会话 qyuz 验证：初始未选字段确认禁用；选择采购意向后未选值确认仍禁用；值菜单完整显示未知／低／中／高；选择高后确认可用。提交中两个选择器、取消、设置标签／编辑字段／更改选择全部禁用。成功后弹窗关闭，completed=1、客户选择清空；测试服务仅收到 a/b、purchaseIntent、HIGH 一次请求。

第二轮模拟撤权，选择采购意向低并明确确认：弹窗保留字段和值，显示“模拟：修改权限已撤销”，可再次操作；服务记录第二次且仅第二次请求 a/b、purchaseIntent、LOW。模拟传输没有数据库写入。应用类型和格式检查通过。会话成功停止；独立服务器监听进程命令行确认归属后停止，exec terminal。该证据覆盖实际弹窗和模拟传输，未验证业务 CompaniesTable、SQL 更新、真实角色及完整 OKKI 九字段支持。迁移及目标运行实例仍未更新，整体目标未完成。

### 2026-10-09：年采购额完整档位与模型

BSK 宽窗口 dapg 原生打开年采购额选择器并滚动完整菜单，确认 12 个档位：无采购额、0~1千美元、1千～5千美元、5千～1万美元、1万～3万美元、3万～5万美元、5万～10万美元、10万～30万美元、30万～50万美元、50万～100万美元、100万～500万美元、500万美元以上。它是美元区间分类，没有金额输入，不能实现为任意数字。没有选择值后提交，没有修改业务数据；会话已成功停止。档位边界的数值自动分类规则未验证，本项目不自动推断。

新增 CustomerAnnualPurchaseBand 枚举、独立 Company.annualPurchaseBand 可空字段、共享 12 档标识及数据包导出。迁移 20261009050000_customer_annual_purchase_band 事务内只新增类型和列，旧记录保持 null，不转换成 NONE。创建／修改／列表／详情 API 已接入，省略与清空可区分，不修改 purchaseIntent 或 productInterest。

契约测试 1 项、22 断言通过，拒绝数字和任意货币文本，验证 12 档、未设置／无采购额、产品兴趣和意向独立。Prisma generate/validate、API 类型与格式检查通过；生成路由 246 个过程。待迁移静态检查 17 项 databaseChanged=false，未执行 SQL。年采购额单客户／批量 UI、查询／导入导出及真实业务验收仍未完成；账期、付款计划还需继续核验，不把模型准备计为完整批量字段完成。

### 2026-10-09：年采购额批量端点与界面

applyBulkField 契约扩展为字段判别联合 purchaseIntent／annualPurchaseBand，各字段有独立枚举，禁止意向等级用于金额档位或反向使用，拒绝数字金额。服务按字段明确构造更新数据，继续执行整批 read/update 授权核查，不覆盖其他字段。实际批量弹窗加入年采购额，显示已核实的完整 12 档；切换字段先清空值，确认前再次校验字段和值。前端标签同时支持中英文，待同步文件清单加入新选项辅助文件。

批量字段模拟测试 4 项、18 断言通过，新增年采购额只写本字段及交叉值拒绝。API／应用类型和格式检查通过，路由 246 个过程。没有进行扩展后真实浏览器或 SQL 验证，数据库迁移仍未执行。单客户年采购额 UI、剩余七个批量字段及全部实际数据验收继续未完成，不能计为完整 OKKI 对齐。

### 2026-10-09：年采购额单客户界面与批量浏览器验证

新建客户和客户详情加入年采购额选择器，共用已核实的 12 档选项；未设置为 null，与 NONE 无采购额分开。新建沿用创建权限，详情沿用记录修改权限及字段保存状态；创建成功清空该状态，提交显式包含该字段，详情可清空。应用类型和两文件格式检查通过，没有修改旧记录。

BSK qsnb 加载实际批量编辑组件与隔离模拟接口：年采购额未选值时确认禁用，12 档完整显示；选择无采购额后切换采购意向、再切回年采购额，两次都清空值并禁用确认。重新选择无采购额提交，保存期间两个选择器、取消及其他批量操作禁用；成功关闭、completed=1、客户选择清空。模拟服务收到且仅收到 a/b、annualPurchaseBand、NONE 一次请求，database=none。没有验证实际 SQL 或单客户界面的真实保存。

会话成功停止；监听 3977 的进程经命令行确认是本轮测试服务后停止，exec 已终止。预览源清单只读检查 652 项，copied=0，targetCompared=false，目标实例未更新。数据库仍需恢复，迁移、真实角色验收、其余七个批量字段和其他客户差异保持未完成，目标继续进行中。

### 2026-10-09：批量字段清单修正与客户星级

BSK tcvn 原生打开 OKKI 批量字段，未提交任何业务变更。此前“九字段”只是下拉框首屏，滚动位置变化后还能看到客户分组、客户阶段、产品分组，完整字段数量仍需继续核验，不能将九项视为全集。星级呈现五个单选星位，初始无选择且确认禁用。客户账期为 spinbutton，DOM step=1、字段 payment_term_days，未见 min/max；允许范围、清空及执行行为未验证。

时区下拉显示固定数字档位，例如零时区伦敦、东一区罗马巴黎、东八区北京香港台湾，并非本项目现有 IANA 地区时区列表，不能直接视为已对齐。客户类型可见分销商、批发商、出口商、其他、采购办事处、进口商、原材料供应商、个人消费者、零售商、贸易商、采购咨询公司、渠道商、代理商、生产商、加盟商、代销商、机构/团体消费者、工程商，与本项目现有 CustomerType 不同；配置来源和完整列表仍需核验。会话已成功停止。

新增独立 Company.customerStarRating 可空整数，API 只接受 1–5 或 null，省略保留；不转换现有 customerLevel。迁移 20261009060000_customer_star_rating 事务内新增列和范围 CHECK，尚未应用。新建、详情及批量编辑接入共享 StarRating 五档星形控件，支持方向键、Home/End、单选 ARIA 和禁用状态；新建成功重置，详情沿用记录权限，批量使用既有整批授权复核且仅修改本字段。

星级契约和批量模拟测试共 6 项、45 断言通过，包括非法数字／字符串拒绝、等级字段独立和批量权限拒绝。Prisma 生成、API／应用／共享 UI 类型及格式检查通过，路由仍 246 个过程。待迁移静态检查 18 项 databaseChanged=false；预览清单 654 项 copied=0、targetCompared=false。星级浏览器、实际 SQL／跨角色验收尚未完成，完整类型配置、时区行为与其余批量字段继续未完成。

### 2026-10-09：星级批量浏览器与客户列表

BSK iape 使用实际 CustomerBulkFields 和共享 StarRating，在隔离模拟端点验证五个单选星位：初始全未选、确定禁用；点击三星后方向右键选四星，End 选择五星。提交时五个星位、字段选择、取消及其他批量按钮全部禁用。完成后关闭弹窗、completed=1、客户选择清空；模拟服务只记录一次 a/b、customerStarRating、数值 5，database=none。没有真实数据库写入或 OKKI 业务提交。

客户列表新增星级列，CustomerStarEditor 使用每条记录的修改权限，保存及刷新期间保留同步提交锁，出错提示且保留服务端显示值。共享星形按钮阻止点击冒泡，避免同时打开客户详情。应用类型和格式检查通过。新列表编辑组件加入待同步清单，实际业务表格及跨角色保存尚未验证。

测试会话已成功停止，监听 6579 的进程经命令行确认本轮测试服务器归属后停止，exec 已终止。Docker 服务重新读取仍为 Stopped，数据库迁移和实际验收继续受阻；仍有可继续核验及实施的客户差异，整体目标保持进行中。

### 2026-10-09：默认付款计划与客户类型管理实查

BSK edby 宽窗口只读核验。批量默认付款计划为可搜索下拉，当前账号列出七项：定金+尾款见提单、多期分批、100% 账期 O/A、定金+尾款到货/验收后、L/C 信用证、D/P 付款交单、D/A 承兑交单。菜单 DOM 可读独立 ID（不是名称即标识）；滚动至底部仍为这些项。该账号的方案内容、分期比例／触发条件、配置入口与其他账号默认项未验证，不应硬编码为七种不可配置枚举。

企业管理 → 销售管理 → 客户设置 → 客户类型，明确显示“此处设置会应用于线索和客户的客户类型，管理员可针对全公司统一设置客户类型的排序”，存在新增、逐项编辑／删除入口。打开新增表单，只有客户类型名称输入，DOM maxlength=32；未输入或提交。当前首屏管理列表为分销商、批发商、出口商、其他、采购办事处、进口商、原材料供应商、个人消费者、零售商、贸易商，列表完整性仍需滚动核验。

同一企业客户设置还存在客户阶段、公海管理、客户跟进规则、客户成交规则、建档黑名单、客户上限、客户查重设置、动态设置、写跟进设置、布局设置。它与客户模块局部“客户设置”的分组／标签／来源等页面是不同配置入口，应纳入完整目标，不能只完成局部设置页。客户类型须独立公司级配置与业务选择关联，不直接把 LEAD／BUYER／DISTRIBUTOR／AGENT／CUSTOMER 枚举替换成截图选项。删除在用类型和跨角色管理行为未验证，后续必须明确并验收。

会话成功停止，未提交业务变更。本轮补充配置证据，未新增代码或数据库写入，默认付款计划、客户类型配置、所有实际 SQL／权限验收仍未完成。

### 2026-10-09：客户业务类型配置基础

新增 CustomerBusinessType 独立配置模型，包含稳定 ID、32 字名称、排序位置、乐观版本和时间；Company.businessTypeId 可空外键，不修改旧 CustomerType 或 customerLevel，不为历史记录猜测类型。迁移 20261009070000_customer_business_types 事务内创建表、索引、可空关联列和 RESTRICT 外键，尚未执行。删除在用配置的最终用户行为仍需 OKKI 验证，这里的 RESTRICT 仅作为基础完整性约束，未宣称复刻了其删除业务。

新增严格管理契约：明确 create/update 判别，更新及删除必须提供正版本，名称 trim 后 1–32 字，拒绝伪造 userId／未知属性；分页和排序的本地边界不是已验证的 OKKI 限制。契约测试 1 项 10 断言通过，Prisma 生成及模型校验通过，待迁移静态检查 19 项 databaseChanged=false。

本批仅配置存储与输入契约准备；没有注册管理 API、修改业务创建／更新 API、迁移旧类型、增加管理或选择界面，没有数据库写入。后续需完成管理授权和事务复核、在用项删除行为、业务关联、批量字段、筛选、浏览器及 SQL 验收，不能将该基础标为客户类型功能已完成。

### 2026-10-09：客户业务类型管理端点

新增并注册 CustomerBusinessTypesService，customerSettings.businessTypes/saveBusinessType/deleteBusinessType 提供分页列表、创建、版本编辑、删除。事务使用 Serializable，事务内重新查当前活跃成员、系统角色、启用策略、角色分配和 settings.read/manage 全公司授权，避免只依赖请求开始时权限。修改只更新名称／位置并递增版本，不改变类型 ID，避免名称修改破坏业务关联。删除当前先拒绝在用类型并保留数据库外键保护；OKKI 在用删除行为仍未证实，该保护不能计为 1:1 行为验收。

服务模拟测试与契约测试共 4 项、21 断言通过：匹配版本编辑、事务内撤权／停用、过期版本均拒绝写入；在用删除拒绝、未使用配置可删除。生成路由 249 个过程。未增加类型业务选项端点或管理界面，未接入 Company 创建／修改／批量／筛选；没有 SQL 执行、真实角色或浏览器验证，客户类型功能仍未完成。

### 2026-10-09：客户业务类型关联接口

Company 创建／修改输入接入 businessTypeId，可空、trim 后 1–100 字，省略与清空区分；创建事务保存可空关联 ID，修改明确 connect/disconnect，引用完整性由独立类型外键保障。客户列表／详情返回 businessType 的 ID 和名称，使配置重命名后仍可保持关联。没有替换旧 CustomerType 分类和 customerLevel，没有从字符串猜测历史类型。

契约及管理服务模拟测试共 5 项、29 断言通过，新增类型 ID 规范化、空／数字／过长拒绝、省略保留、显式清空、原分类独立验证；API／应用类型检查通过，生成路由 249 个过程。没有 SQL 写入或不存在类型的实际外键错误验收，尚未提供业务选项查询、管理界面、表单选择、批量更新和类型筛选，不能视为完整客户类型实现。

### 2026-10-09：客户业务类型选项与表单

新增 businessTypeOptions 查询并明确归为 company.read，事务内复核当前活跃成员及客户读取授权，配置管理仍使用独立 settings 权限；读取选项不授予编辑字典能力。返回按配置位置和 ID 排序的 ID／名称。新建及详情接入共享 CustomerBusinessTypePicker，加载时禁用、查询失败显示错误和重试；未配置时保持真实空选项，未设置用 null。已选值可保留展示，不以名称猜测 ID。创建成功清空状态，详情使用记录修改权限与保存状态。

原 CustomerType 分类在两处明确显示客户分类，新的配置关联显示客户类型，避免两个字段混淆。业务读取权限模拟新增验证能读取选项而不能管理字典，撤权／停用后拒绝选项访问。API／应用类型与格式检查通过，生成路由 250 个过程。未执行数据库迁移、实际浏览器和 SQL 保存；配置管理界面、批量字段、筛选、完整历史迁移与跨角色验收仍未完成。

### 2026-10-09：客户类型管理界面

客户设置加入 CustomerBusinessTypeSettings 页签，配置读取按 settings.read，写入按当前 settings.manage 全公司授权或策略关闭时系统管理角色。实际界面接入 businessTypes/saveBusinessType/deleteBusinessType，支持搜索、20 条分页、新增、编辑名称与排序位置、删除确认。名称最多 32 字；操作携带原版本，提交同步锁延续至刷新结束，保存期间禁用输入和操作，错误保留弹窗与提示；成功刷新配置选项及客户列表，查询失败可重试。

该界面沿用共享表格、表单和弹窗组件，没有仅添加空菜单入口。排序当前通过数字位置编辑，OKKI 排序的具体交互仍未核实，不能当作 1:1 界面验收。根类型任务首次发现 SimpleTable 缺 columns，修正后应用类型检查通过；其余根任务输出八项成功，未把首次根任务标为全通过。没有浏览器加载该界面、真实配置写入、SQL 迁移或跨角色测试。客户类型配置已具备源码端点和界面，但整体 1:1 及该功能实际验收仍未完成。

### 2026-10-09：批量客户业务类型

applyBulkField 严格判别联合新增 businessTypeId，只接受非空配置 ID，不接受隐式清空、数字或任意字段。Serializable 事务内先执行整批当前客户读取／修改范围检查，再检查类型仍存在，全部通过后仅更新 businessTypeId。类型删除、停用账号、撤权或选中不可访问客户均在写入前拒绝。列表弹窗新增客户类型字段，复用真实业务选项查询；切换字段清空类型和值，选择有效 ID 后才能确认，继续保留提交锁与错误状态。

批量字段模拟测试 6 项、38 断言通过，新增独立关联写入、已删除类型、权限混合拒绝和严格输入验证。API／应用类型及格式检查通过，路由 250 个过程。没有扩展后的浏览器、真实 SQL 或跨角色验收；原批量浏览器测试入口尚缺新的业务类型选项查询模拟，不计为已验证。类型筛选、完整导入导出和配置浏览器行为继续待完成。

### 2026-10-09：客户业务类型列表筛选

列表契约及 URL 参数新增 businessType，all 不加关联过滤，unassigned 匹配 null，其他值按稳定配置 ID 精确匹配；仍与旧 customerType 分类过滤独立。列表筛选计数按既有权限查询范围 groupBy businessTypeId，未设置映射到 unassigned。前端从业务选项查询解析类型名称并按计数提供筛选，读取失败提示并可重试；列表增加可选显示类型名称列。保存客群明确包含新筛选值，不因保存遗漏退回 all。

API／应用类型和格式检查通过，路由仍 250 个过程；未验证真实 SQL 筛选结果、跨角色计数、浏览器 URL／客群恢复及完整 OKKI 搜索操作符，不能视为完成筛选验收。未执行数据库迁移，完整类型功能和整体目标继续进行中。

### 2026-10-09：批量业务类型浏览器证据

隔离测试入口补充 businessTypeOptions 模拟查询，BSK cnnr 加载实际 CustomerBulkFields 与 CustomerBusinessTypePicker。验证初始未选类型确定禁用；菜单包含未设置、模拟分销商／批发商；选中批发商后确定可用。提交中字段和值选择、取消及其他批量操作禁用；成功关闭、completed=1、选择清空。测试端只记录一次 a/b、businessTypeId、business-wholesaler 请求，使用稳定配置 ID 而不是展示名称，database=none。

会话已成功停止；监听 5165 的进程通过命令行确认归属本轮测试服务后停止，exec 已终止。此证据仅覆盖实际组件与模拟传输成功场景，没有真实 SQL、管理页浏览器、类型选项错误／失效恢复、实际业务列表和跨角色验证，整体目标继续未完成。

### 2026-10-09：客户类型管理浏览器初验

隔离入口增加 /settings，加载实际 CustomerBusinessTypeSettings 与真实 Providers，配置端点使用严格生产契约，但只写测试服务器内存。BSK lzoy 验证现有类型表格、空新增名称确定禁用；输入测试客户类型后提交，1200ms 模拟保存中名称／排序／取消／确定及列表操作禁用。完成后自动关闭弹窗并显示新增项，服务只收到一次 mode=create/name=测试客户类型/position=0 请求，数据库为 none。

重新加载模拟只读角色，保留 settings.read，移除 settings.manage，能读取类型列表和搜索；新增、各行编辑／删除均禁用。该证据为模拟角色界面行为，不是实际数据库或 OKKI 跨角色操作证据。编辑、删除、分页、版本冲突、失败保留和读选项错误仍需浏览器补验。

会话成功停止；监听 3191 的进程经命令行确认本轮服务器归属后停止，exec 已终止。没有配置业务 SQL 或 OKKI 写入。整体目标未完成，数据库迁移及全部真实验收继续待恢复运行环境后执行。

### 2026-10-09：客户类型编辑／删除浏览器证据

BSK cwyr 在隔离内存接口加载实际管理组件，将分销商改名为分销商测试改名，保存期间操作禁用；刷新后显示新名称。模拟接口仅一次 update 请求，id=business-distributor、version=1，结果 ID 保留、version=2。随后原生打开该行删除确认，名称与更新后记录一致；确认后删除期间取消、删除和列表操作禁用。完成后弹窗关闭，列表仅保留批发商。第二次且仅第二次请求为该 ID、version=2，证明界面使用刷新后的版本。

上述两次写入仅服务器内存，database=none，不证明生产服务的 SQL 事务或真实外键行为。排序、分页、失败／冲突状态、真实角色和在用项删除仍需补证。会话成功停止，监听 5999 进程经命令行确认测试归属后停止，exec 已终止。整体 1:1 目标继续未完成。

### 2026-10-09：测试选项配置一致性修正

重新查 Docker 服务仍 Stopped，55440 无监听。测试入口原 businessTypeOptions 是固定数组，与管理端内存配置不一致，新增／改名／删除无法体现到模拟选项；本轮改为同一 types 集合按位置／ID 排序映射。仅对本地隔离测试服务器 13746 调用严格契约接口验证：创建 Fixture Type 后选项出现 fixture-type-1，改名为 Fixture Renamed 后选项保留 ID 且显示新名称，版本 2 删除后选项恢复初始两项。没有浏览器验证本轮联动，也没有生产服务／数据库写入。

验证后监听进程经命令行确认本轮服务器归属后停止，exec 已终止。该修正避免用错误模拟固定选项继续验收；真实配置联动、数据库迁移、客户完整差异仍未完成。

### 2026-10-09：客户阶段与颜色实查及模型基础

BSK qvjw 原生访问企业客户设置 → 客户阶段，当前账号配置为供应商、及时关注、NEW，存在新增和逐项编辑／删除。新增表单为阶段名称与标签颜色，名称 maxlength=32。只读 DOM 确认 18 色：#000000、#bc5959、#d87538、#209890、#4b679d、#595dbe、#333333、#e43e3e、#eb9955、#61bc81、#5d89e9、#8d54bd、#7b8291、#ee7b7b、#e2ad28、#80c463、#4aa8eb、#acacac。没有提交或改变任何配置，会话已成功停止。当前名称不是出厂默认值，默认选中颜色、排序和在用删除行为尚未验证。

新增独立 CustomerStage 模型及 Company.customerStageId 可空关联，名称 32 字、颜色、版本、位置和时间；不使用 DealStage 代替客户阶段，也不推断历史客户当前阶段。迁移 20261009080000_customer_stages 只新增表／索引／可空关联及外键，未应用。阶段保存契约显式要求已观察颜色、名称、位置；更新需 ID／版本，未知属性拒绝，没有根据未验证默认值自动填颜色。

共享阶段颜色常量、契约测试 1 项 25 断言、Prisma 生成及模型校验通过，待迁移静态检查 20 项 databaseChanged=false。尚未注册阶段 API、业务关联或管理／选择界面；排序的本地模型仅存储准备，不是 OKKI 排序交互验收。真实数据及整体目标继续未完成。

### 2026-10-09：客户阶段配置 API

新增注册 CustomerStagesService，阶段列表、业务选项、新增／版本修改和删除端点。配置管理按 settings.read/manage，业务选项按 company.read，Serializable 事务内复核当前成员和角色授权。保存显式写名称、观察颜色和位置，稳定 ID 保留且版本递增；在用阶段暂拒绝删除，OKKI 在用删除行为仍待核实。名称／颜色与商机阶段独立。

阶段契约及服务模拟测试 2 项、32 断言通过，验证颜色随名称保存、稳定 ID／版本、撤权／旧版本／在用删除拒绝。API 类型检查通过，生成路由 254 个过程。尚未接入 Company 创建／修改／详情／列表、批量字段、管理与选择界面，没有 SQL 或实际角色验收，整体目标继续未完成。

### 2026-10-09 客户阶段关联接入

- 新建、更新接口增加可选且可清空的 customerStageId；读取列表和详情返回阶段 ID、名称、颜色。阶段与客户分类、客户类型、商机阶段保持独立。
- 新建表单与详情编辑使用真实 stageOptions 查询；查询失败明确显示错误与重试，加载中及无更新权限时禁用。新建成功后清空阶段选择；详情按记录更新权限保存。
- 阶段选择器显示配置颜色，但未核实与 OKKI 的全部像素级样式一致。
- 已安全备份并更新生成路由。API 与应用 tsc --noEmit 通过；customer-stages.spec.ts 3 项、42 个断言通过。这些是源码/替身测试，不是数据库与跨角色执行证明。
- 预览源码清单检查 666 文件，复制 0；迁移静态检查 20 项，数据库变更 0。没有更新 localhost:3200，也未发送额外邮件或修改 OKKI。
- 阶段管理页面、批量阶段修改、阶段筛选和真实数据库验收尚未完成。数据库服务未恢复，目标继续保持未完成。

### 2026-10-09 客户阶段管理页面及隔离浏览器证据

- 客户设置新增客户阶段入口，实际使用 stages/saveStage/deleteStage 接口；列表显示名称与颜色，支持新增、编辑、搜索、分页与删除确认。保存提交现有版本，并刷新配置及客户查询。
- 色板使用已观察的18种颜色，集中在 packages/ui 的 ColorPalette；可用方向键、Home、End切换，radiogroup/aria-checked 与焦点同步。新增不猜测 OKKI 默认颜色，要求用户明确选择。
- 页面遵循 settings.read/settings.manage 权限，加载/失败有明确状态，提交期间锁定表单与重复请求，失败保留输入。已有数字排序仍是本地接口实现，不能宣称与 OKKI 排序交互一致；默认颜色、正在使用时的删除行为及完整视觉一致性未证明。
- BSK session nirb，隔离服务5581，database=none：空名称和未选色时禁用确定；填名称仍未选色禁用；选择黑色后按End选 #acacac；提交锁定18色/表单；新建测试阶段后刷新列表；只读模式新增/编辑/删除禁用。
- 后续编辑同一 fixture-stage-1 的名称及颜色到 #209890，以version1提交，删除以version2提交；成功后剩初始两阶段。模拟权限撤销时编辑NEW到失败保留阶段/#e43e3e，弹窗及值保留、错误明确显示、原始行未修改。总4次配置调用，都是内存替身。
- session已停止；核验5581监听进程CommandLine确属测试服务器后停止，exec87917确认终止。没有修改OKKI、业务数据库或发送邮件。
- 应用与共享UI类型检查通过；阶段测试3项42断言通过。源码预览检查668文件复制0。数据库服务仍停止且55440无监听，未应用迁移，未更新现有3200运行实例。
- 批量阶段修改、列表筛选及真实数据库/跨角色验收仍待完成，目标未完成。

### 2026-10-09 客户阶段批量修改、列表筛选与客群条件

- 批量字段契约新增customerStageId，非空稳定ID；服务在Serializable事务内重新核对全部所选客户读取/更新权限，再核实阶段存在，最后仅写阶段关联。删除的阶段、权限撤销、停用用户和任一不可访问记录均拒绝，替身测试零写入。
- 批量界面增加真实stageOptions选择器，使用阶段名称和颜色；切换字段清空先前值，保留独立阶段选择对象，以ID提交；提交期间锁定表单及父列表选择，成功刷新并清空选择，错误保留输入。清空批量阶段未观察，不新增隐式清空能力。
- 列表增加可选客户阶段列、customerStage筛选、未设置条件及基于现有权限where的分组计数；URL参数和客群保存条件包括customerStage，与客户类型及商机阶段保持独立。实际SQL计数与跨角色运行仍未验证。
- 生成路由254过程安全备份后更新、哈希核验；API与应用类型检查通过。批量字段测试7项51断言；URL序列化恢复测试1项10断言，包括具体阶段、未设置、所有、类型独立及旧URL默认值。
- BSK hfmy / 隔离内存服务6003：初始两个目标，选择客户阶段时未设置不能确定；选择及时关注后确定启用；保存期间字段/阶段/取消/客户选择/其他批量入口锁定；成功完成1次、清空ids；唯一请求为companyIds=[a,b],field=customerStageId,value=stage-focus。属于真实组件配替身RPC的行为证据，不是数据库执行证明。
- BSK session停止；核验监听进程CommandLine确属测试服务器后停止，exec60321终止。预览源码检查668文件复制0，20个待应用迁移静态检查，数据库改动0；Docker服务仍Stopped，55440无监听。
- 一次从仓库根目录启动路由生成因src不存在失败，随后从apps/api运行成功；仓库bun.lock修改时间未被该失败命令改变。未更新3200、未修改OKKI或发送额外邮件。
- 客户阶段排序交互/默认颜色/在用删除、完整列表与筛选视觉、真实数据库权限仍不能声称1:1完成。继续原始全量目标。

### 2026-10-09 客户阶段默认颜色与排序界面修正

- BSK只读复核OKKI企业管理客户设置/客户阶段，session oten：列表列为阶段名称/操作，新增入口为新增阶段；新增弹窗只包含阶段名称、标签颜色，名称maxlength32，无数字排序输入。
- DOM只读查看18色块及其子元素：黑色rgb(0,0,0)有选中SVG，其他17块无子元素，证明当前账号新增默认选黑色。取消弹窗，未向OKKI提交配置；session已停止。
- 修正本地新增默认颜色为#000000、文案新增阶段/编辑阶段/阶段名称；移除数字排序字段及列表排序列。stage save契约不再接收position，严格拒绝伪造该字段；新建在Serializable事务内读取最后位置后追加，改名改色不更改位置。自动追加是本地顺序保持实现，未在OKKI执行真实新增确认排序行为。
- 阶段测试4项45断言通过，包括首个阶段/已有阶段后追加、输入排序拒绝、旧版/撤权/在用删除及关联独立。API和前端类型检查通过，路由254过程备份及哈希核验后更新。
- BSK隔离session mtvi、内存服务7546：新增弹窗默认黑色checked，无排序；空名称确定禁用，填写默认黑色阶段后确定启用；唯一请求mode=create/name/blackcolor，不含position；列表刷新新行。该证据仅是组件与内存RPC行为，不代表真实SQL或OKKI创建结果。
- 一次测试状态检查因PowerShell严格模式读取不存在position属性报错，不能将其后位置2打印视为断言证据；不含position以实际JSON请求为证据，后台追加以单元测试与源码为证据。没有将该检查称为成功。
- 编辑脚本曾误删跨行内容导致解析失败，已重新从现有业务类型管理组件构建正确阶段页面并通过格式与类型检查；无残留损坏源码。
- 两个BSKsession均已停止；隔离服务核验监听进程CommandLine后停止，exec96034确认终止。预览检查668源码文件复制0，迁移检查20项databaseChanged=false。业务实例未更新，数据库仍待恢复。
- 此项取代前文“新增颜色未观察、需用户明确选色”与“阶段数字排序为本地暂存方案”的状态。阶段管理搜索/分页、在用删除与完整视觉一致性仍未验证。

### 2026-10-09 公海配置只读对照

- 腾讯BSK session jxyr核对公海管理、领取上限新增、自动移入新增和表内原因新增，未保存任何配置，取消未提交输入并停止会话。
- 已观察自动移入规则/提前通知/白名单、原跟进人领取限制、历史商机查看范围、成员上限的日周月年周期、联系人隐藏后禁止编辑、移入原因必填设置及50字名称。
- 已检查Company.ownerId为空的现有语义及companies源码：尚无独立公海业务实现，不能将未分配负责人当成公海来声称完成。
- 详细证据、未验证语义、模型边界、事务及权限验收要求写入docs/plan/okki-public-pool-parity-2026-10-09.md。界面证据不能证明真实执行或出厂默认值。
- 未更改业务数据、OKKI、数据库或3200实例，未发送邮件。目标未完成；后续开始独立公海模型和配置/执行流程。

### 2026-10-09 公海数据基础

- 已落独立公海状态、配置、50字原因、按成员周期领取上限、白名单及版本化幂等事件模型和增量迁移。旧空负责人客户不自动进入公海。
- 公海严格输入契约与4项33断言通过；Prisma校验及生成通过，API与应用类型检查通过。迁移清单21项静态检查databaseChanged=false。
- hideDisabledWhitelistMembers仅表示观察到的白名单列表显示过滤，不把它当作执行豁免切换。周期与限制具体业务执行仍待补证。
- 数据库仍不可用，没有执行迁移或更新3200；配置服务、页面、动作权限、并发领取及自动移入仍未完成。详细状态见公海对照文档。

### 2026-10-09 公海配置服务

- 公海配置、移入原因、成员上限、白名单服务和10个接口已注册，版本、成员有效性、事务内授权与审计检查已实现；路由264过程备份核验后更新。
- 配置及服务测试9项61断言通过，API与应用类型检查通过；不是SQL回滚或并发证明。
- 源码预览676文件复制0，21项迁移静态检查数据库改动0。真实页面、领取移入与自动执行仍未完成，目标继续进行。

### 2026-10-09 公海设置表单

- 公海配置实际读写表单已接入，保存版本、权限、数字校验、锁定及失败草稿保留。
- 腾讯BSK隔离验证成功读回version2，模拟撤权失败保留9天/历史商机可见草稿而后台仍为version2/7天/历史隐藏；只读控件禁用。内存替身证据不代表真实SQL或业务规则执行。
- 会话与测试服务器已清理。原因/成员上限/白名单管理页面、真实领取移入及自动通知尚未完成；页面布局和保存方式未证明完全1:1。目标保持进行。

### 2026-10-09 移入原因管理

- 已补实际原因管理表内新增/编辑、50字限制、版本化删除及失败草稿保留。
- 浏览器发现并修复编辑按钮复用造成默认提交，重测点击编辑零写请求；改名版本1→2、失败保留原行、只读禁用、删除版本2成功。
- 所有证据来自隔离内存RPC，测试会话与服务已清理；应用类型检查通过，真实SQL与公海动作仍未完成。

### 2026-10-09 当前全量缺口复核（覆盖前文阶段性状态）

以下状态依据当前源码和已有隔离证据，不把菜单、替身测试或未应用迁移算作整体完成。公海后续证据详见 okki-public-pool-parity-2026-10-09.md。

| 范围 | 当前实现与证据 | 仍缺的验收或实现 |
| --- | --- | --- |
| 客户配置 | 分组、来源、阶段、业务类型等管理和关联已存在；部分真实组件经过隔离内存接口验收 | 真实 SQL、在用删除、排序和配置默认值逐项对照 |
| 列表与批量 | 阶段筛选、批量字段、单目标分组移动已有实现；分组取消、失败重试、未分组和只读入口有隔离浏览器证据 | OKKI 跨页全选；完整列、洲级筛选、视觉和交互对照；实际替换分组语义未在 OKKI 执行验证 |
| 私海详情 | companies/[companyId]/page.tsx 仍重定向至现有记录侧栏 | 独立完整详情页，以及与 OKKI 动态、联系人、商机、文档等逐项对照 |
| 公海详情 | 资料、联系人、跟进、邮件摘要和统一游标历史已有源码；混合历史分页与错误有隔离证据 | 领取入口与完整领取链路、公海独立分组、历史商机可见范围及完整界面 |
| 历史记录 | 客户修改、联系人新增、分组变更与公海事件聚合已实现 | SQL 事务和并发证明、其余字段覆盖、历史姓名策略；旧数据没有回填 |
| 公海规则 | 配置、候选、批次、运行记录和内部调度实现存在 | 领取周期与冷却口径、管理员例外、通知与真实执行；未经确认的规则未启动定时运行 |
| 权限 | 部分事务内复核与隔离拒绝测试已实现 | OKKI 跨角色可见范围、主管上下级与专用角色迁移、真实撤权与并发访问 |
| 导入、导出及其他操作 | CSV 预检、写入、任务及报告等源码存在 | 真实数据、重复与恢复、多角色及 OKKI 行为完整验收；源码存在不等于全部完成 |
| 运行环境 | 25 项待应用迁移；当前 Docker 服务仍 Stopped | 数据库恢复、迁移执行、业务实例更新和真实浏览器验收；localhost:3200 未据此更新 |

本轮修正 CustomerGroupMove：读取选项、入口按钮、树选择、确定按钮和提交共同要求客户读取及更新权限。此前仅提交同时要求两者，会出现只有更新权时入口可用却无法提交。没有扩大后台授权。应用 bun run check-types 通过；本轮没有新增浏览器或 SQL 证明。初次编辑使用了重复相对目录，未修改文件；随后改用绝对路径完成并重新通过类型检查。

后续优先补私海完整详情与公海领取链路，再完成列表、配置及权限差异。原始客户功能、配置、界面、权限 1:1 目标保持未完成，不以某一小批验收结束替代全量目标。

### 2026-10-09 私海独立详情页面接入

companies/[companyId] 不再重定向至列表抽屉，改为 requireSession 后渲染 PageShell 和 CompanySheet 的 page 表面。复用现有资料编辑、联系人、商机、动态、Agent 与记录操作，不新增数据授权或独立接口。RecordSheetFrame 的页面分支使用共享 Card 标题及 CustomerDetailLayout surface=page，不在抽屉上下文之外使用 SheetTitle；原 sheet 分支保留。

RecordActions 与 CustomerPoolRelease 增加可选成功回调。页面删除或移入公海成功后 replace 至本工作区客户列表；原抽屉继续关闭记录栈。CompanySheet 查询错误时不再从旧 query.data 构建客户标题、摘要和操作，错误主体继续显示。客户页提供返回列表链接，默认动态及显式 tab 参数沿用原 URL 状态。

五个修改文件完成格式化，应用 bun run check-types 通过。首次 apply_patch 使用同一路径删除/新增组合被工具拒绝，未写入；随后改为 Update 完成。没有真实浏览器、SQL、删除或移入执行证据，没有更新业务实例。页面目前复用原侧栏内容，尚缺完整 OKKI 页面对照、文档等未有能力和浏览器导航/权限/窄屏验收；不能称私海完整详情已 1:1 完成。本条仅覆盖上表“路由仍重定向”状态，其他缺口继续保留。

### 2026-10-09 独立详情入口、重试与权限缓存衔接

原客户抽屉新增“打开完整详情”链接，使用工作区 URL 与编码后的客户 ID 进入独立页面；列表行仍保留原生抽屉操作。独立页不会重复显示该入口。RecordSheetFrame 新增可选读取重试，客户详情错误可重新请求，而其他记录未传回调的行为不变。

CompanySheet 资料查询使用原 tRPC 查询键加当前权限快照，调用 queryFn 时还原严格接口的原查询键，不把权限元数据发送为 API 输入。只有 company.read 可用时自动查询；权限加载中或无读取权不构建旧客户数据、摘要和操作。缓存失效仍通过既有 byId 查询键前缀匹配，已阅读 useCrmCache.company 的 invalidateQueries 实现确认。本项不是实际撤权或跨角色证明；权限接口网络失败的缓存语义仍需完整检验。

两文件格式化、应用类型检查通过。第一次格式命令用了与工作目录重复的相对路径，未处理文件；随后绝对路径格式化成功，重新类型检查通过。没有浏览器交互、真实业务接口写入或数据库证明，仍待隔离页面及真实角色验收。整体 1:1 目标继续未完成。

### 2026-10-09 权限查询失败时停止使用旧缓存授权

useAccess.can 现在同时要求权限查询没有错误；查询错误时返回的 permission 为 undefined，避免读取 permission.grants 的界面继续使用错误状态下的旧授权快照。保留正常后台重新查询期间的已知权限，不把 isFetching 直接当成撤权。useRecordAccess.can 同样在错误时拒绝使用旧记录授权。错误提示区分读取失败和缺少授权。

useAccess 增加 retry（TanStack refetch）。CompanySheet 的重试按钮无读取权时重试权限，恢复授权后由 enabled 自动读取资料；有读取权而资料查询失败时重试资料。此为共享前端权限状态修正，后台授权仍是最终边界，不改变角色或扩大访问范围。

格式化与应用 bun run check-types 通过。尚未执行浏览器网络失败/恢复场景，也不证明真实权限撤销时序。现有隔离服务器尚无权限读取故障开关；下一步补隔离故障注入及浏览器验证，再继续完整页面、领取、列表和跨角色差异。未启动服务、修改数据库或业务实例，整体目标未完成。

### 2026-10-09 权限故障与恢复隔离浏览器验证

测试服务器新增严格单布尔字段 /fixture/access-failure，仅影响内存中的 access.me 与 recordPermissions 查询；/access-status 使用真实 useAccess/useRecordAccess 显示授权状态及两个无业务写入的测试操作按钮。生产接口没有故障入口。格式化和应用类型检查通过。

腾讯 BSK xefh / 本地隔离服务器8343：初始两个操作按钮可用、当前授权可用；原生点击模拟权限读取失败后，立即快照尚保持旧授权（TanStack 重试尚未结束）；10秒后快照两按钮均 disabled，当前授权不可用，并分别显示权限/记录权限读取失败。原生恢复查询后，两按钮恢复可用，当前授权可用。该证据证明最终查询错误状态不使用缓存授权，不证明错误发生的首帧立即禁用，也不证明真实角色撤权时序。恢复状态提示当前使用 reason 默认无权文案，虽然按钮可用；测试展示并非产品文案，本轮未将它称作产品正确提示。

初次点击未对 @e1 加引号，PowerShell 拒绝且未执行点击；随后引用正确的原生 ref 执行。BSK session stop 确认 xefh 已停止；核验8343监听进程 CommandLine 确属本测试服务器后停止，exec73803终止。数据库none、未调用真实业务写入、未更新3200。完整详情页、真实权限和全量OKKI对照仍未完成。

### 2026-10-09 领取链路源码复核与动态撤权测试

实际源码确认 customerPoolClaimInput 和 requireCustomerClaimPermission/Access 已存在，但 CustomerPoolTransitionsService 只有 releaseOptions/release/autoRelease；现有 CompaniesRouter 和 CustomerPoolRouter 均没有领取 mutation。原跟进人冷却窗口、日周月年周期起点/时区及管理员例外仍未有真实对照证据。因此不能把领取权限基础、CLAIM 事件枚举或最近领取展示当成完整领取功能。

customer-pool-action-access.spec.ts 新增两项动态授权场景：一次领取读取授权成功后，分别移除公海读取/领取授权，下一次在客户查询之前拒绝；旧策略管理员成功后被停用，下一次也在客户查询之前拒绝。读取次数保持1，证明权限重新读取的替身行为，不证明SQL并发或实际领取事务。

bun run test:unit -- customer-pool-action-access 实际 runner 没有按附加参数过滤，运行完整104文件，490项通过、2455断言、0失败；不将它报告为仅定向执行。测试文件格式化完成。未新增虚假领取按钮或绕过上限的领取接口；领取完整事务、UI和真实验收仍待完成，整体目标保持进行。

### 2026-10-09 公海真实详情标签再次对照

腾讯BSK vpxz 原生进入 dashboard → 客户 → 公海客户 → 第一行客户链接，仅读取页面，没有领取、修改或保存。快照 .scratch/okki-pool-detail-vpxz.json 显示实际详情标签：动态、资料、商机&交易、Tips、AI背调、数据分析、文档、操作历史。当前本项目公海详情只有动态/资料/操作历史，私海页面复用原概览/联系人/商机/动态/Agent；不能以新增独立路由声称标签和内容已一致。

本次快照未出现可见领取/限制/上限文本，不能由此断定账号没有权限或OKKI没有领取功能。领取窗口、周期及管理员例外仍未补证。下一批需要对商机&交易和文档的实际内容与权限分别取证，再实现对应能力，不能加入空标签当作完成。原公海配置管理和私海联系人功能不等于详情对应标签的完整实现。

BSK session stop 返回 stopped=[vpxz]、failed=[]，会话已清理。此次仅真实界面只读证据，没有本地代码修改、数据库写入、业务实例更新或发送。完整功能/配置/界面/权限目标继续未完成。

### 2026-10-09 文档页真实界面证据

腾讯BSK gvwh 只读进入客户列表的第一行客户链接，链接打开新详情页后原生切换文档。详情文档包含搜索文件名称输入框/搜索按钮、树区域、行选择、文件名称和操作两列，以及页码和20条/页选择。快照 .scratch/okki-document-gvwh.json 显示暂无数据，但分页同时显示共10条；这是当前界面观察到的不一致，不能据此推定实际文件总数或正常空态计数。三个无名称按钮功能未确认，未点击上传/删除/下载操作。

本项目 companies/deals 中没有客户文档接口，现有 storageKey 是邮件导入等用途，不等于客户文档。后续需要独立客户文档数据关联、文件存储、列表与搜索、上传/下载/删除及对应记录授权，不复用邮件附件权限来扩大访问范围。树功能、上传限制、文档来源与跨角色权限尚未证明，不能仅新增菜单/空表验收。

随后尝试切换商机&交易；该次快照未找到对应tabpanel，读取片段因索引-1报错，本轮不报告商机内容已验证。session stop confirmed gvwh 已停止、failed=[]，未修改OKKI或业务数据。此次为真实文档界面证据，不是源码能力完成，原全量目标继续未完成。

### 2026-10-09 客户文档元数据与增量迁移

新增独立 CustomerDocument：客户可空关联、文件名/MIME/字节数/SHA256、唯一内部storageKey、上传者标识、状态、版本与时间。Company.documents 关联新增。PENDING/READY/DELETING/DELETED 为本地文件生命周期模型，不冒称OKKI内部实现。目录树归属尚未证明，本轮不固化文件夹层级。

迁移20261009140000_customer_documents为增量建表/枚举/索引，包含非负字节数、正版本、64位小写SHA256、非空名称/key和删除状态/时间一致性检查。客户删除采用SET NULL，保留存储元数据，供后续清理任务识别，不把文件地址丢失在数据库级联删除中；孤立文档不会具有客户读取路径，但实际清理和访问服务尚待实现。

已读取Prisma和环境规则；现有blob镜像使用public模式，仅适用于图片，不能用于客户私有文档。本轮没有新增环境变量、存储服务或接口，未把公共图片URL当文档下载。Prisma validate与generate通过；API及应用类型检查结果见本轮输出。迁移未应用，待迁移数量由25增加为26，无SQL约束执行证明；没有更新3200。上传/下载/删除、目录树、真实角色和浏览器仍缺，整体目标未完成。

### 2026-10-09 客户文档严格接口契约

新增 customer-documents.contracts.ts：按companyId搜索/稳定分页输入、companyId+documentId目标、带正版本的删除输入。分页默认20与观察界面一致，200上限/搜索255字/名称255字为本地输入边界，不声称OKKI同限制。删除版本上限2147483646，为后续递增留出整型空间。内部storageKey、URL、上传者和授权覆盖字段都不能从严格对象输入通过。

名称独立校验保留中文/括号/空格，拒绝路径分隔符、点路径和控制字符；名称永远只是显示值，后续仍必须服务端生成存储key。仅通过契约无法证明跨客户访问被拒绝，服务尚未注册。上传大小、类型、目录树与下载/删除能力完整对照仍需补证；没有提供空菜单入口或公开文件链接。

契约测试3项新增，完整API单元493项通过/2489断言/105文件，日志.scratch/customer-documents-unit.log；API类型检查通过，格式化完成。未应用迁移、未新增环境变量或存储写入，整体目标继续未完成。

### 2026-10-09 客户文档列表服务与权限测试

新增 CustomerDocumentsService.list，严格输入，Serializable 事务内成员/停用检查及重新读取有效授权。私海按company.read记录范围；公海按customer_pool.read/all（旧策略仅owner/admin）。文件查询还绑定客户关系与同一客户where，限定READY，按创建时间/id倒序稳定分页；搜索和总数使用相同where。这里只落实客户读取边界，未声称OKKI独立文档授权已对照；下载/上传/删除必须另行核实。

列表select不含storageKey、SHA256和上传者标识。BigInt大小转换十进制字符串，日期转换ISO，避免JSON精度损失。两项新增测试验证缺授权/停用/客户缺失时零文件读取、搜索分页/计数范围和超MAX_SAFE_INTEGER精确大小。模拟授权与数据返回，不是真实SQL或跨角色证据；公海分支尚缺本轮单元覆盖。

API类型检查通过；完整API单元495通过、2504断言、106文件，日志.scratch/customer-documents-list-unit.log。服务尚未注册Nest provider或tRPC路由，前端未接入；没有迁移/文件写入/业务实例更新。实际文件生命周期与目录树仍缺，整体目标继续未完成。

### 2026-10-09 文档列表正式API注册与公海权限覆盖

CustomerDocumentsService 已注册 CompaniesModule，companies.documentList query 调用严格契约和服务；复用登录中间件，不新增授权角色。生成路由25 routers/284 procedures，旧server.ts备份到.scratch/trpc-before-customer-documents.ts；隔离src生成目录仅删除本次server.ts和空目录。

新增公海测试：仅公海读取all时客户与文件关系where只含PUBLIC；成功后撤销授权下一次在客户查找前拒绝。旧策略普通用户范围不含PUBLIC，管理员包含PUBLIC；该用例只检验where构造，不能证明真实记录被过滤。去掉一条基于对象引用includes的无意义断言，保留结构内容判断。

API/应用类型检查通过；API单元497项、2511断言、106文件全部通过，日志.scratch/customer-documents-registered-unit.log；相关文件格式化完成。只注册列表查询，下载/上传/删除接口和文档前端未完成；SQL迁移26项未应用。没有更新3200、启动业务发送或写入数据库，原1:1全量目标未完成。

### 2026-10-09 文档列表前端接入

CustomerDocuments 实际调用 companies.documentList，已接入私海抽屉/独立详情的文档标签及公海详情文档标签。列表包含文件名称、显式搜索提交、20条分页/总数/前后页、加载和错误重试；读取失败隐藏旧列表，不放虚假下载/上传/删除按钮。当前仅列表能力，不是完整文档功能。

外层按当前权限控制并以客户ID/完整权限快照重挂载内层，权限变化清空页码/搜索状态；查询缓存也包括权限快照，queryFn使用原严格tRPC查询键，未把授权元数据发送成输入。公海遵循read/all；私海入口遵循company.read，实际记录范围由服务再检查。权限失败时通过共享useAccess不暴露旧授权，允许重试权限。

复用shared UI、未增加callsite样式或useEffect。应用类型检查通过、三文件格式化。尚无本轮浏览器、真实SQL或跨角色验证；文件目录/存储和上传下载删除仍缺，没有更新3200。新标签已经接真实API，仍不标为1:1完成。全量目标继续进行。

### 2026-10-09 文档列表隔离浏览器验收

测试服务器增加严格documentList内存接口及/documents入口，渲染真实CustomerDocuments和useAccess。43条测试PDF元数据，无文件存储、数据库或发送。BSK jonm/13670：初始43条第1/3页，上一页禁用；搜索报价后21条第1/2页，进入末页仅报价-42.pdf，第2/2页且下一页禁用。前一次未搜索的下一页点击后直接搜索，没有取得该次页2快照，不把它单独算分页证据。

原生模拟权限读取失败后等待查询最终失败，快照只有权限错误及重试权限，文档表/文件名不显示；恢复后输入为空、43条第1/3页，证明权限恢复重挂载并清空搜索页码。证据文件.scratch/document-list-{first,search,last,denied,restored}-jonm.json。仅证明权限查询失败/恢复，不证明真实撤权；文档查询独立失败、重试与窄屏尚未本轮验证。

session stop jonm成功，核验13670监听CommandLine归属后停止测试服务器，exec76571确认终止。前端类型检查通过、测试文件格式化完成。没有部署或SQL执行，目录/上传/下载/删除仍缺，整体目标继续未完成。

### 2026-10-09 私有文档存储基础

新增 customer-document-storage.ts，CUSTOMER_DOCUMENT_STORAGE_DIR 可选且仅根.env.example文档化/API验证声明；缺少配置返回null，不在启动时抛错。没有为客户文件使用public blob。存储key由服务器UUIDv4生成，拒绝名称/路径作为key；根目录canonical realpath，文件exclusive创建，Unix mode0700/0600，写入sync并计算SHA256。

读取lstat常规文件/非链接/大小/canonical路径，open可用平台O_NOFOLLOW，文件句柄读取限定初始大小并复核大小/修改时间，返回字节；权限必须由未来业务服务先检查，存储工具本身不等于授权接口。Windows权限位不等于ACL保证，未执行符号链接/目录替换故障测试；目录配置需位于非公开服务路径。maxBytes必须由调用方提供正安全整数，OKKI大小限制尚未验证，不在本轮猜测产品上限。

两项真实临时文件测试验证4字节往返、生成key/hash格式、超限读写拒绝且未创建额外文件、路径key拒绝。只清理本测试生成的单文件和空目录，无递归删除。API类型检查通过；完整单元499项/2523断言/107文件全部通过，日志.scratch/customer-document-storage-unit.log。

未更改实际.env或真实存储配置，没有上传业务文件。数据库迁移未应用；存储删除/异常恢复、上传/下载API、目录树和真实权限仍待完成，整体1:1目标未完成。

### 2026-10-09 文档文件删除存储与重试验证

新增 deleteCustomerDocumentStorage，只接收验证的UUIDv4 key与配置根目录，canonical路径/lstat常规文件检查后unlink，不递归。目标不存在允许幂等重试；删除后再次lstat确认ENOENT才返回deleted=true，其他异常传播。根目录缺失仍失败，避免把配置路径错误当成清理完成。

真实临时文件测试：写两文件，删除其中一个并重复删除，另一文件仍读回原字节；../outside拒绝，目录仅剩保留文件；最终逐个清理生成文件并rmdir空目录。未执行客户业务删除，也未证明目录替换或符号链接竞态。删除工具本身没有客户权限语义，下一步业务服务必须先检查实际文档与客户范围，再完成DELETING/DELETED状态与审计，不能仅凭company.update推断OKKI独立文档删除授权。

API单元500项通过、2528断言、107文件，日志.scratch/customer-document-cleanup-unit.log；API类型检查与格式化通过。数据库26项迁移未应用，文件操作API、失败恢复调度和文档权限仍未完成；全量目标继续进行。

### 2026-10-09 文档内容完整性读取

新增 readVerifiedCustomerDocument，要求数据库期望BigInt大小与SHA256，先验证元数据与读取上限，再读取字节并校验精确大小/完整SHA256。普通读取增加打开句柄与前置lstat的dev/ino匹配检查，降低检查后文件被替换的风险。最终授权、READY状态和版本仍须业务下载服务重新检查，完整性工具不替代客户权限。

真实临时文件测试验证正常original读回、错误大小/错误摘要拒绝，以及写成同长度replaced后拒绝返回。测试只替换自己的UUID临时文件，最终单文件清理及空目录删除。未证明全部OS/符号链接竞态，也没有真实业务文件读写。

API单元501项通过、2532断言、107文件，日志.scratch/customer-document-integrity-unit.log；类型检查通过、格式化完成。下载接口未接入，目录/上传/删除业务恢复和真实验收仍缺，整体目标未完成。

### 2026-10-09 文档公海路由与请求范围修正

源码检查发现 companies.documentList 由 AuthMiddleware 生成company私海范围，之前服务内PUBLIC分支无法证明在正式请求上下文可用，且仅公海read/all的用户会在路由级被拒绝。此前服务模拟测试及私海浏览器证据不能作为公海路由可用证明。

新增 customerPool.documentList，复用该路由的公海读取中间件范围。服务增加内部publicPool参数：companies入口只查询PRIVATE，customerPool入口只查询PUBLIC，客户端不能指定该参数；前端按所在详情调用对应接口。既有公海用户只需原read/all，没有增加company权限或角色。CustomerPoolRouter注入已注册文档服务；单独构造旧测试的默认服务使用同一db，不创建新数据连接。

更新测试验证公海only范围、撤权及旧策略私海/public分别边界。生成路由25/285，备份旧server.ts并清理本次空生成目录。API/应用类型检查通过，单元501项/2534断言/107文件全部通过，日志.scratch/document-route-scope-unit.log，四文件格式化。

尚缺公海正式中间件与扩展Prisma运行的SQL/浏览器验证；未更新隔离公海fixture或业务实例。26项迁移未应用、上传下载/文档独立权限/目录及全量1:1仍待完成，目标未完成。

### 2026-10-09 文档路由请求上下文测试

新增测试直接调用实际 AccessService.requestContext：仅公海read/all时 customerPool.documentList 返回resource=customer_pool/action=read/Company PUBLIC范围，Company写范围为空；companies.documentList拒绝，完全无授权的公海入口也拒绝，零文件查询。此项覆盖正式权限服务的路由分类，补前文只验证列表服务where的缺口。

fixture增加tx方法至db供实际AccessService调用，没有替换requestContext实现。仍不是真实AuthMiddleware网络请求或Prisma SQL扩展执行证明；没有用该测试宣称实际公海下载或跨角色迁移完成。

格式化完成，API单元502项/2542断言/107文件全部通过，日志.scratch/document-request-context-unit.log。未改业务配置、数据、文件或运行实例；文档操作、目录、领取及完整详情等全量缺口仍存在，目标保持进行。

### 2026-10-09 文档独立查询失败、恢复及空态浏览器证据

隔离服务器新增严格单布尔document-failure开关，仅模拟companies.documentList故障，不影响权限查询。BSK drmp/12637使用真实组件：搜索报价21条并进入第2/2页；查询最终失败后授权仍可用，保留报价输入，显示测试文档读取失败与重试文档，旧表格/计数隐藏；恢复查询后仍为报价21条第2/2页且唯一报价-42.pdf。此处恢复通过测试控制按钮触发invalidate，不把它算原生重试文档按钮已点击。

搜索不存在文档后显示暂无数据、共0条第1/1页、前后页均禁用。证据.scratch/document-query-{page2,error,restored,empty}-drmp.json。仅替身API验证组件，未证明真实SQL/文档权限或完整视觉。公海隔离路由尚未更新。

初次patch未匹配格式化后的代码而拒绝；随后补丁完成，中途多余空条件块已删除，无残留。文件格式化、应用类型检查通过。session stop drmp成功、12637进程CommandLine核对后停止，exec12209终止。未修改业务数据库或实例，全量目标继续未完成。

### 2026-10-09 文档流式存储与取消清理

新增 writeCustomerDocumentStream，消费Readable逐块写文件、累计大小与SHA256，不集中读取全部文档；正安全整数上限由调用方传入，未猜测OKKI文件大小政策。内部生成UUID/exclusive文件，完成后sync。源错误、超限或AbortSignal取消进入关闭/单文件unlink清理；清理错误传播，不能当成功。

真实临时文件测试验证one+two读回onetwo且摘要一致；上限5拒绝6字节输入、源在partial后断开，两次均无新增残留文件。另项测试使用等待后续数据的Readable，已产partial后10ms取消，拒绝cancelled且目录为空。仅清理自有临时文件与空目录。未验证断电、进程强杀或磁盘写满，此类仍需持久恢复任务，不由该测试证明。

API类型检查通过；最后完整单元504项/2548断言/107文件全部通过，日志.scratch/document-stream-abort-unit.log；格式化完成。尚未接multipart上传控制器、数据库生命周期、文档操作权限与UI，26迁移未应用；没有修改实际.env、业务文件或3200，整体目标继续未完成。

### 2026-10-09 文档写入输入快照与同步后取消检查

缓冲区写入在首个await前复制输入，写入与SHA256使用同一快照，避免调用方在异步目录准备期间修改原buffer导致内容改变。新增真实临时文件测试：调用后立即把输入填零，最终读回仍为original且摘要一致。流式写入sync返回后再次throwIfAborted，取消进入既有清理路径；该边界尚无sync故障注入证明，提交数据库/请求取消之间的完整恢复协议仍待实现。

API单元505项通过、2549断言、107文件，日志.scratch/document-buffer-snapshot-unit.log；两文件格式化。Docker服务重新读取仍Stopped。没有SQL或业务文件写入，26迁移未应用；上传/下载控制器、业务文档权限、恢复与目录等仍未完成，整体目标继续进行。

### 2026-10-09 文档multipart流式解析

新增receiveCustomerDocumentUpload，严格只允许file字段单文件、使用filename原路径进行显示名校验，不接受表单业务归属/授权字段。busboy流接既有有界写入与SHA256；解析失败、额外字段、第二文件或大小limit后，等待传输终止并删除本次已生成文件。调用方仍须提前授权并提供可信root/上限，没有对外控制器或业务写入。

首次测试parts=1在正常文件结束时触发busboy partsLimit导致拒绝；已改parts=2并由files=1/fields=0拒绝额外第二项。真实临时目录multipart测试证明quote.pdf完整读回；../文件名、多文件、101字节超过100上限、ownerId额外字段和空multipart拒绝，每次目录仅剩原成功文件；最后清理成功文件及空目录。

最终API单元506项/2561断言/108文件全部通过，日志.scratch/document-multipart-unit.log；API类型检查通过，格式化完成。初次失败没有当成成功证据。尚未补格式破损/网络中断的multipart级验证，流存储中断测试不能替代完整解析链路证明。数据库/控制器/文档操作权限与UI仍缺，整体目标继续未完成。

### 2026-10-09 multipart损坏与网络断开修复

新增真实请求流测试：缺少关闭boundary的multipart和已发送partial后源抛出request disconnected，两者拒绝且临时目录为空。首轮暴露Busboy file流在异步存储准备完成前emit error没有及时监听，产生未处理Unexpected end of form；在file回调立即注册error监听记录failure，既有外层catch等待存储传输和清理，修复后通过。未隐藏格式错误为上传成功。

最终API单元507项/2565断言/108文件全部通过，日志.scratch/document-multipart-failure-unit.log；API类型检查及格式化通过。故障证据仅真实本地流与文件，无SQL/HTTP控制器或真实账号；前文流级中断未证明multipart的缺口本项补齐，但进程强杀/断电仍未验证。文档业务接口、独立权限、生命周期恢复及全量客户差异继续未完成。

### 2026-10-09 文档操作实际菜单补证

腾讯BSK oqml 原生客户/客户链接/文档，仅读取和打开更多菜单，未点击文件选择或提交。完整加载快照.scratch/okki-document-loaded-oqml.json确认列为文件名称、父级文件夹、操作；树含全部文档。先前gvwh未显示父级文件夹是较早快照，不能当完整列清单。hover显示筛选/更多；某隐藏按钮ref几何重叠，未按一次hover坐标猜测功能。

实际点击更多后.scratch/okki-document-more-oqml.json出现上传文件、上传文件夹两个菜单项。本项目单文件multipart是上传文件基础，不能替代文件夹上传或完整目录树。需要补文件夹批次/父级归属、逐文件结果和失败恢复，及相应权限。当前只确认当前账号菜单可见，不证明普通成员上传权限、大小限制或下载/删除授权。

session stop确认oqml停止、failed=[]。没有OKKI写入或本地源码修改；此次证据改变后续需求：完整文档至少还包括文件夹上传与父级文件夹列，现有单文件/平面列表不能标1:1完成。原目标继续进行。

### 2026-10-09 文件夹上传逻辑路径映射

新增customerDocumentRelativePath/FolderManifest，保留浏览器相对路径的显示名称/父目录路径，统一目录祖先并按深度先父后子排序。逻辑路径不直接用于磁盘，实际文件继续使用UUID storageKey。拒绝绝对/盘符/反斜杠、空/点/控制字符片段、前后空白被归一化的歧义路径、重复文件路径及文件被另一个文件作为祖先目录的冲突。

4096字符/32片段/200文件为本地技术批次边界，不是观察到的OKKI限额，也不是整个文件夹上传总量限制；完整上传任务后续需要支持分批/结果恢复，不能把超过200文件直接当产品能力不存在。当前没有目录数据表或批次写入。

两项新增测试验证中文目录/共享祖先/文件父级映射和路径冲突拒绝。API单元509项/2580断言/109文件全部通过，日志.scratch/document-folder-manifest-unit.log；API类型检查与格式化通过。没有业务目录/文件写入或迁移执行，文件夹上传、权限与完整文档还未完成，整体目标继续进行。

### 2026-10-09 客户文档目录数据模型

新增CustomerDocumentFolder与文档folderId，以及待应用迁移20261009150000_customer_document_folders。父目录和文件目录用(id,companyId)复合外键约束，阻止跨客户归属；根目录额外部分唯一索引处理NULL父级，同级名称唯一。目录版本为正、拒绝自指父级。多层循环仍须后续业务接口检查，当前SQL不宣称覆盖全部循环。

客户删除时目录CASCADE，文档companyId保留既有SET NULL以留下文件清理元数据。复合外键采用默认MATCH SIMPLE，孤立文档可能保留旧folderId；真实SQL中的删除顺序、孤立文件清理与恢复尚未验证。直接删除仍被文件或子目录引用的目录受NO ACTION约束，尚无对外目录删除接口。

Prisma validate及db:generate通过，API与app的check-types均退出0，日志.scratch/document-folder-api-types.log与document-folder-app-types.log。此前509项单元测试是逻辑路径/存储代码证据，没有因模型生成而重复宣称SQL已测试。累计27迁移未应用；没有数据库或原客户文档修改。目录上传任务、列表父级/目录树、业务文件操作与独立权限仍待完成，目标继续进行。

### 2026-10-09 文档父目录列与按目录浏览

列表返回每个文档父目录的id/name，界面新增父级文件夹列，可点击目录限定文件列表，再返回上级或全部文档。新增folderId可选且可为null：省略表示全部文件，null仅根目录文件，指定id仅该目录直属文件；搜索保留当前目录并重置页码，目录切换重置页码。没有把此入口标为完整目录树，空目录和子目录树仍待接口/UI补齐。

指定目录在同一Serializable事务内先完成新鲜成员/客户读取授权，再按id+companyId+授权company关系验证目录，缺失目录拒绝且不读取文件。rows/count保持同一folderId及客户scope；仅输出父目录id/name，不输出私有存储字段。浏览器隔离fixture补父目录和按目录筛选响应，本轮没有实际浏览器运行或真实SQL证明。

新增测试覆盖目录归属where、无目录时零文件读取、null根目录与省略全部的区别；既有测试增加父目录选择字段证据。API单元510项通过/2590断言/109文件，日志.scratch/document-folder-filter-unit.log；API/app类型检查均退出0，日志.scratch/document-folder-filter-api.log与document-folder-filter-app.log。格式化通过。27迁移仍未应用；目录树、空目录、上传下载、操作权限与真实运行验收继续未完成，目标保持进行中。

### 2026-10-09 子目录与空目录导航

documentList同一授权事务返回直属子目录及独立folderPage/folderTotal/folderPageSize，100条一页，按name/id稳定排序。目录查询与count使用同一个companyId+授权company关系+parentId；省略目录和null目录的导航均列根子目录，文件列表仍保留全部/根区别。目录不以是否有文件为存在依据，空目录可进入。界面逐层进入、返回上级/全部，目录与文件分页独立，切换目录重置两页码。当前是逐层导航，并非已经达到OKKI完整左侧展开树的布局。

新增单元测试验证空目录返回、公海授权scope、目录页2偏移100、总数101及rows/count同scope；拒绝读取场景同时零目录读取。API单元511项/2606断言/109文件通过，日志.scratch/document-directory-unit.log；API/app类型检查退出0，日志.scratch/document-directory-api.log与document-directory-app.log。

腾讯BSK klek真实本地隔离fixture11886：根页面全部文件43条；点击报价资料→该目录21条并出现空目录；点击空目录→0条、暂无子文件夹、标题空目录、文件分页两端禁用；点击上级→报价资料21条。快照.scratch/document-directories-{root,quotes,empty,parent}-klek.json。目录分页按钮尚未浏览器验证（单元验证分页where/offset），公海文档fixture分支及真实SQL仍未验收。

session stop返回stopped=[klek],failed=[]；Get-NetTCPConnection确认11886进程，CimCommandLine匹配bun test/customer-groups.browser-server.ts后停止；exec42171终止。没有真实客户/OKKI文档写入，27迁移仍未应用。上传下载、目录创建/批次恢复、完整树布局、独立文档权限和全量客户差异仍未完成，目标继续进行。

### 2026-10-09 文件夹批次目录持久化内部处理

新增persistCustomerDocumentFolders内部函数，接受调用方事务客户端、已授权客户、完整相对路径批次和可选基础目录。完整manifest先校验再读写；基础目录必须属于同一companyId；目录按祖先深度依次查找或创建，以companyId+parentId+name复用，最终将每个逻辑文件映射到folderId。重复批次复用目录，本函数不写文件记录，不代表文件上传幂等。

该函数没有对外路由，也没有独立授权逻辑，未来调用方必须在同一事务先验证新鲜权限并使用Serializable事务，处理并发唯一索引/序列化冲突及失败回滚。当前未调用于业务接口，目录创建能力不能标已交付；没有把内部companyId参数当用户授权。整个上传任务与文件存储/DB恢复仍待实现。

新增内存目录存储测试：已有同客户根目录只创建一个缺失子目录；共享祖先/重复批次不重复创建；其他客户同名目录不复用；无效后续路径在首次读写前拒绝；外客户基础目录零写入；有效基础目录生成子级。API单元513项/2618断言/109文件通过，日志.scratch/document-folder-persist-unit.log；API类型检查退出0，日志.scratch/document-folder-persist-types.log。此为测试替身，不是SQL唯一约束或真实事务回滚证据。

重新读取com.docker.service仍Stopped，27迁移仍未应用。没有客户/OKKI/数据库文档写入，源码检查继续有可推进项，整体目标未完成且保持进行中。

### 2026-10-09 客户文档独立权限目录

复核既有只读OKKI角色页证据：客户和公海客户均有下载文件、删除文件独立项，不能复用客户删除或编辑。权限目录新增company/customer_pool的download及delete_document；邮件download仍显示下载附件，客户两资源显示下载文件，delete_document显示删除文件。新delete_document不允许在邮件/联系人/设置使用。

所有默认业务角色生成排除这两个新客户文档动作；没有修改持久化角色、成员或权限版本。系统owner/admin既有全资源机制会包含新动作，属于本项目管理模型，未证明与OKKI角色逐项一致。本轮没有上传权限新规则，因为现有OKKI证据尚未确定其归属。

新增两项测试证明编辑/删除客户不产生下载/删文件授权、交叉资源无效、所有默认业务角色不扩权。API单元515项/2665断言/110文件通过，日志.scratch/customer-document-permissions-unit.log；API/app类型检查退出0，日志.scratch/customer-document-permissions-api.log与customer-document-permissions-app.log；格式化通过。菜单目录存在不等于下载/删除执行已接入，后续须fresh read与action范围交集、文档companyId/READY状态及生命周期检查。

本轮BSK uxkk仅创建后关闭，未新读取OKKI角色页，不把先前证据写成本轮观察；session stop确认stopped=[uxkk],failed=[]。27迁移未应用。业务文档控制器、目录任务/恢复、实际跨角色与SQL验收以及全量客户差异仍未完成，目标继续进行。

### 2026-10-09 文档操作实时授权与内部元数据读取

新增requireCustomerDocumentAccess：先验证企业成员/停用和fresh权限，私有客户使用read与download/delete_document范围交集并限定PRIVATE；公海要求customer_pool对应read/all和action/all并限定PUBLIC，不能凭company权限放行。兼容策略普通成员不自动获得新文档操作，owner/admin沿用管理权限。返回授权company条件用于后续关联查询。

CustomerDocumentsService.documentForOperation在Serializable事务内调用该检查，再按documentId+companyId+authorized company relation+READY查询内部存储元数据。方法没有对外路由，storageKey/sha256只留内部返回，不加入列表响应；本轮还没有读取磁盘或删除文件。未来下载控制器须处理字节读取后权限变化、摘要校验及响应头；删除须独立版本状态/恢复，不可用该只读方法冒充删除成功。

测试替身覆盖own操作/all读取交集、移除action后下次拒绝、无read/普通兼容/停用拒绝且零客户查询、公海独立授权、错误动作和资源拒绝、文档READY与客户关联条件、缺失文档拒绝及无权时零文档查询。首轮测试错误假定ownerId直接actor，实际scope是ownerId.in=[actor]；改为结构化检查真实scope后通过，没有改变授权实现来满足错误预期。

最终API单元519项/2697断言/111文件通过，日志.scratch/document-operation-final-unit.log；API类型检查退出0，日志.scratch/document-operation-final-types.log；格式化通过。真实SQL/事务/跨角色尚未验证，27迁移仍未应用，没有业务文件或权限写入。完整客户目标仍缺上传下载删除执行链及其他差异，继续进行。

### 2026-10-09 客户文档下载控制器

注册CustomerDocumentController于CompaniesModule，GET api/customer-documents/private/:companyId/:documentId和public/...分开边界。Better Auth Session必须存在；调用documentForOperation检查read/download及客户归属/READY，读取私有storageRoot并验证长度/SHA256，再次重新授权读取元数据，版本/storageKey/摘要/长度变化拒绝响应。返回attachment，UTF8文件名、no-store、nosniff和sandbox使用既有sendMailFile响应实现。storage未配置仅请求时返回不可用，不影响启动。

目前缓冲读取技术上限64MiB，不是OKKI观察限额，不能视为完整大文件能力；后续须有界流式/摘要验证下载以覆盖更大文档。读取后第二次检查与响应发送仍有极短时间窗口，未宣称零竞态撤权。暂无前端下载按钮或真实HTTP浏览器证明。

新增真实临时文件+服务替身控制器测试验证字节与响应头、第二次授权失败/版本改变不发送任何字节、未登录零元数据查询。初次fixture把storage返回number长度当DB bigint导致摘要校验失败，改测试元数据BigInt后通过，未绕过完整性检查。最终API单元521项/2716断言/112文件通过，日志.scratch/document-download-final-unit.log；API类型检查通过.scratch/document-download-final-types.log。误在根执行check-types触发全量任务10/10成功及TRPC重新生成25/285，本轮不再重复全量检查。

无真实DB/客户文档写入，27迁移未应用。删除/上传、前端文件操作、跨角色真实SQL/HTTP与完整客户1:1仍未完成，目标继续进行。

### 2026-10-09 文档前端下载入口

CustomerDocuments新增操作列及真实同源api/customer-documents/{private|public}/companyId/documentId下载链接，id编码、download显示名，使用共享Button asChild无样式覆盖。沿用app/api/[...path]代理，不依赖客户端裸API域名。策略开启时私有客户要求company/download任一scope，公海要求customer_pool/download/all；兼容模式仅owner/admin显示新下载动作。没有授权只显示占位，不给列表读取权限自动加下载。

入口可见性只说明角色有该动作，私有具体客户范围仍由后端read与download交集保证，本轮没有加入记录级UI预查；不能把链接可见当作该记录一定获准。权限快照失败沿用父组件隐藏全部数据，permissionKey改变重建列表。没有UI模拟下载成功。

app类型检查通过.scratch/document-download-ui-types.log。首次格式化使用包内工作目录但路径含apps/app前缀未处理文件，改绝对路径后格式化完成；类型成功不掩盖首次格式失败。本轮未执行真实浏览器点击下载，部署DB/SQL/文件验收尚待完成，27迁移未应用。上传删除/大文件/完整客户差异仍未完成，目标继续进行。

### 2026-10-09 文档下载入口记录范围校验

AccessService.recordPermissions新增download/delete_document布尔结果；recordActionAllowed对这两项限定company，读取与动作各自必须获准，兼容普通成员不自动放行（owner/admin沿用管理规则）。保留现有scope算法，own/team/部门/共享均按原记录判定；没有新增成员授权。

useRecordAccess支持两动作及可选enabled，私有文档列表使用记录download能力与上层动作授权共同决定显示；公海关闭私有记录查询，继续使用公海all授权及下载后端检查。记录查询pending/error均不给下载入口。该变更补前文仅角色动作控制的缺口，但定时轮询并非瞬时撤权，实际请求仍由后端fresh判断。隔离fixture明确两项false，没有伪造下载可用。

新增runtime测试覆盖本人获准/他人范围拒绝、无读取拒绝、兼容普通成员拒绝/管理员允许、联系人错误资源拒绝。API单元522项/2728断言/112文件通过，日志.scratch/document-record-capabilities-unit.log；API/app类型检查退出0，日志.scratch/document-record-capabilities-api.log与document-record-capabilities-app.log；格式化完成。没有真实SQL/浏览器跨角色验收，27迁移未应用。全量客户目标与上传删除/恢复/大文件仍未完成，继续进行。

### 2026-10-09 下载控制器公海边界与完整性故障补证

扩展真实临时文件控制器测试：publicDownload传publicPool=true并在两次授权均保持公海边界；正确字节按attachment发送。增加错误SHA256元数据，即使读取权限允许也在内容校验阶段拒绝，response.send调用为零、仅一次元数据查询，未以二次授权补偿损坏内容。先前只有存储helper摘要测试，本次补控制器完整路径；服务仍为替身，不代表真实HTTP/SQL公海角色已验收。

API单元522项/2739断言/112文件全部通过，日志.scratch/document-download-integrity-unit.log；仅测试修改及格式化，不重复整项目类型检查。临时文件和空目录finally清理、还原环境变量。没有真实客户文档写入，27迁移仍未应用。上传/删除/恢复、大文件与实际HTTP以及全量客户差异仍未完成，目标继续进行。

### 2026-10-09 文档删除状态预留

新增内部beginDeletion，在Serializable事务先fresh read/delete_document范围交集，随后按documentId+companyId+授权company关系+READY+输入version读取并updateMany为DELETING/version+1。未匹配或更新count不为1返回Conflict，不以删除客户权限替代删文件。返回storageKey只供后续内部文件清理，不新增对外路由。

新增测试替身验证READY/version及客户条件、读写同where、版本递增、普通客户delete不能预留、文件缺失零更新。API单元523项/2749断言/112文件通过.scratch/document-delete-reserve-unit.log；API类型通过.scratch/document-delete-reserve-types.log；格式化完成。尚未验证真实并发count=0/SQL回滚，文件删除、DELETED收尾/恢复和公开接口未实现，不能标删除完成。27迁移仍未应用，没有业务DB/文件写入，整体目标继续进行。

### 2026-10-09 删除预留并发失败分支

新增updateMany.count=0测试，模拟文档读取后版本/状态变化：beginDeletion抛Conflict，不能返回后续磁盘清理目标；写入where仍含旧version/READY。API单元524项/2753断言/112文件通过.scratch/document-delete-conflict-unit.log，格式化完成。本项是替身分支覆盖，不是实际并发SQL证明；没有重复无变更类型检查。27迁移未应用，删除文件执行和恢复未完成，整体目标继续进行。

### 2026-10-09 删除收尾内部方法
新增finishReservedDeletion，仅匹配id/storageKey/version/DELETING后清理私有文件，再按同where标DELETED并记录deletedAt。文件清理失败不更新DB；DB收尾失败保留待恢复记录，重复磁盘删除沿用ENOENT幂等。没有外部路由，不接受用户storageKey直接清理。API类型检查通过；新增未预留状态拒绝且零更新测试，全部单元525项通过（日志.scratch/document-delete-finish-unit.log）。成功清理与断开后重试链路、真实SQL并发仍待测试，尚未宣称完整删除交付。27迁移未应用，目标继续进行。

### 2026-10-09 删除收尾失败重试证据
真实临时文件测试：finishReservedDeletion移除文件后模拟DB update抛错，目录确认为空；保留相同DELETING目标重试，ENOENT不阻断收尾，按id/storageKey/version/DELETING标DELETED并记录deletedAt。临时目录删除、环境还原完成。API单元526项/2761断言/113文件通过（.scratch/document-delete-retry-unit.log）；格式化完成。数据库为替身，无真实SQL/进程崩溃证明，公开删除接口/恢复调度仍待补。27迁移未应用，整体目标继续进行。

### 2026-10-09 删除HTTP接口
注册DELETE api/customer-documents/private|public/:companyId/:documentId，只接严格version正整数body，拒绝storageKey等额外字段并返回BadRequest；未登录拒绝。存储未配置请求拒绝，不进入DELETING；调用fresh授权beginDeletion后执行finishReservedDeletion。两个边界独立，磁盘或DB收尾失败不会伪报成功。API类型检查通过；测试拒绝不合法body/未登录且零预留，单元527项通过（.scratch/document-delete-controller-unit.log）。成功HTTP/真实登录/SQL与前端确认操作、恢复调度仍未验证；27迁移未应用，目标继续进行。

### 2026-10-09 待删除恢复扫描内部处理
新增recoverPendingDeletions：仅扫描DELETING，以id升序/afterId游标每批100，逐条执行既有收尾，区分deleted/failed并返回下一游标。存储未配置返回available=false且零数据库扫描，不影响启动。仅内部方法，无自动定时或对外管理员路由，不能标自动恢复完成；失败记录需下一次从首批重扫，当前不记录退避时间。新增缺失配置零扫描测试；API单元528项/2768断言/113文件通过（.scratch/document-delete-recovery-unit.log），类型通过（.scratch/document-delete-recovery-types.log），格式化完成。成功扫描/部分失败/多页真实SQL与调度仍待补，27迁移未应用，完整目标继续进行。

### 2026-10-09 删除恢复调度接入
新增CustomerDocumentRecoveryService并注册CompaniesModule：配置存储时启动立即扫描及30秒固定周期，每次一批100、游标接续，页尾回首扫失败项；进程内pending防重叠，关闭停止定时器并等待正在执行批次，timer.unref。不配置存储不创建定时器，调度错误捕获记录日志。30秒为内部恢复周期而非OKKI产品设定；无指数退避/多实例锁，跨实例依赖状态条件与文件删除幂等，真实并发仍需验收。
新增调度替身测试证明任务未完成时第二tick不启动、下一批用last-id、shutdown后无新工作。API单元529项/2771断言/114文件通过（.scratch/document-delete-scheduler-unit.log），类型检查通过（.scratch/document-delete-scheduler-types.log），格式化完成。实际启动/数据库扫描与崩溃恢复尚未验证；27迁移未应用，前端确认、上传和全量客户差异仍未完成，目标继续进行。

### 2026-10-09 前端删除确认接入
文档操作列加入独立delete_document权限控制、共享AlertDialog确认，DELETE请求仅带version，同源代理，取消零请求，pending锁确认/取消。失败保留错误及刷新文档入口，成功检查deleted=true并刷新列表。尚未浏览器验收；刷新不会替换确认窗口旧version，旧版本重试仍由后端Conflict保护。app类型初次暴露API存储0n在app低target编译限制，改BigInt(0)等价实现后通过。无数据库业务文件删除，27迁移未应用，完整目标继续进行。

### 2026-10-09 删除确认刷新版本
确认窗口刷新成功后按同id替换最新行/版本；当前列表不含该行关闭窗口，失败不替换。函数式更新避免刷新期间已取消的窗口被重新打开，切换另一行也不覆盖选择。query fetching/error时禁用确认。app类型检查通过、格式化完成，浏览器交互证据仍待补。27迁移未应用，目标继续进行。

### 2026-10-09 删除交互隔离fixture准备
仅browser-server测试fixture为admin添加company/delete_document/all与记录布尔；sales/viewer仍拒绝。专用DELETE处理严格version=1/id43行，支持测试失败开关、请求记录、成功移除列表数据；GET fixture/document-delete-state可验证取消零请求及成功数量，database=none。仅内存测试能力，没有真实角色/客户/文件删除。app类型检查通过、格式化完成；本轮未启动浏览器，因此不把fixture实现当浏览器验收。27迁移未应用，目标继续进行。

### 2026-10-09 删除确认浏览器验收
腾讯BSK nlev隔离fixture10507：打开规格-01.pdf删除窗口后取消，状态端点证实documentDeleteCalls=[]/deleted=[]；重新打开并原生确认，仅1请求id=document-1/version=1，成功后共42条且规格-01不存在，窗口关闭。快照.scratch/document-delete-start-nlev.json与document-delete-success-nlev.json。仅内存fixture，无真实客户文件删除或SQL。失败/刷新版本/撤权交互仍待浏览器证明。session stop成功；端口进程CimCommandLine匹配后Stop-Process，exec24104终止，清理完成。27迁移未应用，目标继续进行。

### 2026-10-09 删除失败及刷新重试浏览器证据
腾讯BSK ibbp隔离fixture4541：故障开启后确认document-1，窗口保留删除未完成错误，记录1请求、deleted=[]；恢复测试故障后原生刷新文档，错误清除，再确认成功，记录2请求且deleted=[document-1]，列表42条、窗口关闭。快照.scratch/document-delete-failure-ibbp.json和document-delete-retry-ibbp.json。未模拟版本变化或权限撤回，不宣称这些浏览器场景通过。session stop成功，端口归属匹配bun fixture后停止，exec59357终止。无真实DB/文档删除，27迁移未应用，目标继续进行。

### 2026-10-09 删除版本变化浏览器证据
隔离fixture加入文档版本更新控制/严格版本对比，app类型通过。腾讯BSK aghm在版本1窗口打开后将测试document-1升2；确认旧版得到失败且不删除；原生刷新后确认请求实际version2并成功。状态端点请求依次1/2、仅document-1删除，快照.scratch/document-version-conflict-aghm.json。仅内存，无SQL/真实客户删除。session stop成功，6925端口进程CommandLine匹配后停止，exec68323终止。27迁移未应用，目标继续进行。

### 2026-10-09 删除窗口撤权浏览器观察
腾讯BSK bzpr隔离fixture8029：admin打开document-1确认窗口后测试角色切viewer，早期快照仍有确认按钮；原生点击旧ref后观察最终viewer无删除按钮、无确认窗口、列表仍43条，状态deleted=[]/documentDeleteCalls=[]。没有网络响应证据，不能断言旧click确实发出403请求；可以证明本场景未接受任何删除且权限快照更新后撤去入口。快照.scratch/document-revoked-request-bzpr.json与document-viewer-bzpr.json。仅内存模拟，不是真实跨角色SQL。session stop成功，8029归属匹配fixture后停止，exec16872终止。27迁移未应用，整体目标继续进行。

### 2026-10-09 删除响应身份与授权刷新
前端删除收到401/403立即invalidate access.me及recordPermissions，拒绝继续成功状态；409显示版本或状态变化提示；成功响应必须deleted=true且id等于当前文件。未复用HTTP200判断删除完成。app类型检查通过、格式化完成；新错误分支未补浏览器证明，既有成功/故障/版本浏览器证据属于前一实现。27迁移未应用，上传、大文件与真实数据库等整体目标继续进行。

### 2026-10-09 恢复扫描部分失败及分页测试
新增100条替身扫描测试：record-050失败仍尝试全部100，返回99已删除/1失败，游标record-099；下一批where.id.gt匹配游标、空页nextCursor=null；严格DELETING/take100/id asc。覆写收尾未触碰磁盘，tmpdir仅提供配置值且还原，不能当SQL多页或真实部分失败证明。API单元530项/2780断言/114文件通过（.scratch/document-recovery-pages-unit.log），格式化完成。27迁移未应用，整体目标继续进行。

### 2026-10-09 公海文档fixture分支补齐
隔离浏览器router新增customerPool.documentList，共享测试文档响应函数，但公海必须admin且companyId为pool-1..25，私有仍仅fixture-company。补此前public文档调用无路由的测试缺口；不混用companies.documentList去证明公海。第一次PowerShell双引号转义错误在解析阶段未执行，改合法字符串后完成；app类型/格式化通过。本轮未启动浏览器，不声明公海交互通过；仅测试fixture无真实授权变更，27迁移未应用，整体目标继续进行。

### 2026-10-09 公海文档浏览器读取
腾讯BSK qqzf隔离13131/pool-detail原生文档tab：43条1/3页、文件名称/父级文件夹/操作，点击报价资料后21条及空目录。当前fixture仅公海read/all，无download/delete_document公海授权，因此无两操作入口；本轮没有公海删文件或下载验收。快照.scratch/public-documents-qqzf.json与public-documents-folder-qqzf.json。仅内存APIfixture独立customerPool.documentList，不代表真实SQL/角色。session stop成功，13131归属匹配后Stop-Process，exec6499终止。27迁移未应用，整体目标继续进行。

### 2026-10-09 领取配置内部读取
复核ClaimLimit为userId唯一的quantity/period配置，Settings有timezone/cooldown/historicalDeals开关。新增claimConfiguration内部方法：同Serializable事务fresh领取权限与PUBLIC/owner-null客户校验后读取该用户限制和领取相关配置，返回poolVersion/settingsVersion等；无配置Conflict，不使用默认猜值。尚无对外claim mutation，没有计算周期或冷却日期，不宣称领取通过。API类型/格式化通过；原service整体格式化归一，未改自动移入/手动移入业务逻辑。该新方法单元/SQL仍待验证，27迁移未应用，目标继续进行。

### 2026-10-09 领取配置读取边界测试
新增替身测试：客户查询必须PUBLIC/owner-null，配置读取之前fresh公海read/claim；ClaimLimit.where.userId为actor，返回配置版本/时区/数量；无领取/无公海读取/停用均零配置读取，缺失Settings明确拒绝。API单元531项/2792断言/114文件通过（.scratch/customer-claim-configuration-unit.log），格式化完成。没有真实SQL/领取执行/冷却计算证明，27迁移未应用，完整目标继续进行。

### 2026-10-09 领取周期日期边界基础
新增独立ClaimWindow时区日/周/月/年日期边界计算，通过当地日期key二分边界，避免滚动24小时误替自然日；周起始作为明确参数无默认。尚未从OKKI证明按自然周期或滚动计数、周起始规则，因此不接业务计数或声明1:1，只准备可测试日历组件。测试纽约23/25小时DST日、上海周日/周一不同边界及月/年，通过API单元533项/2798断言/115文件（.scratch/claim-window-unit.log），格式化完成。先前rg Windows通配路径失败后改目录+glob检索；既有dashboard nextLocalDay只支持下一日，未直接满足整周期需求。真实领取计数与规则仍未完成，27迁移未应用，整体目标继续进行。

### 2026-10-09 领取周期参考复核
查得旧原始快照.scratch/okki-quota-mcuj.txt只有添加领取上限规则/指定成员/数量/上限周期，没有重置时间说明。腾讯BSK sdgd本轮只读进入客户设置/移入公海规则设置，快照.scratch/okki-claim-settings-sdgd.json记录可见配置；没有修改保存或领取。此次不能证明自然周期/周起始规则，不把ClaimWindow接实际计数。Escape后session stop成功。仅证据新增，无SQL，27迁移待应用，目标继续进行。

### 2026-10-09 领取配置输入校验
claimConfiguration复用customerPoolDetailInput，空/超100字符客户id在事务前拒绝，trim归一。新增测试证明非法输入零客户/配置查询、前后空白规范化。API单元534项通过（.scratch/claim-input-unit.log），格式化完成。已向用户异步询问OKKI自然/滚动周期及周起始，等待答案不阻止其他源码工作，但不替用户设定领取规则。27迁移未应用，整体目标继续进行。

### 2026-10-09 数据库运行条件重新核验
Docker Desktop PID6252与backend18184/21884现存，LinuxEngine管道存在；com.docker.service状态Stopped，55440无监听。wsl运行列表失败；docker version查询exec54387保持无输出且PID88552确认仍运行，等待后仍无结果。这不是引擎终止证据，未重复启动Docker，也未停止其他docker ps/Agent查询。仅按精确CommandLine终止本轮只读version查询88552并确认exec终止。不能迁移或执行SQL，27迁移未应用；其他源码事项仍可推进，目标不标blocked/complete。

### 2026-10-09 日历周年份处理修复
ClaimWindow原Date.UTC对0..99年隐式按1900年份处理，可能改变周起始；改setUTCFullYear构造当地日期ordinal。新增0065年三种周起始验证start年份65/正确星期/午夜、包含now及UTC七天长度。API单元535项/2822断言/115文件通过（.scratch/claim-window-year-unit.log），格式化完成。没有改变OKKI未确认周期规则、未接入实际计数，数据库条件仍不足，27迁移未应用，整体目标继续进行。

### 2026-10-09 文档目录隔离SQL测试准备
新增customer-document-folders.integration.spec.ts，明确仅localhost/127.0.0.1且数据库精确crm_access_control_20261006运行，其余跳过。各场景事务创建临时随机company；重复根目录应P2002、跨客户父目录应P2003，失败事务回滚；客户删除应清目录而保留文件cleanup元数据，该场景断言后强制rollback，任何非预期错误继续抛出。没有创建磁盘文件或业务库写入。API类型/格式化通过，本轮未实际运行SQL，不能算约束已通过；27迁移未应用，数据库服务恢复后执行，目标继续进行。

## 文档添加菜单复核（2026-10-09）
腾讯 BSK cnil，当前登录客户详情文档页：搜索文件名称、目录树、文件列表；原生打开添加菜单，确认菜单项为上传文件、上传文件夹。未选择本地文件、未上传、未修改客户；Escape 关闭菜单并停止会话。菜单可见性仅证明当前账号具备入口，不证明其授权来源、大小限制、目录重复策略或批次事务行为。现有单文件接收器和目录清单解析尚未接通外部上传接口，不能算完成。


### 2026-10-09 文档上传内部入库与权限缓存进展
文档 HTTP 下载和删除统一校验客户及文件标识，非法路径返回 400，元数据和存储操作之前拒绝。文档列表增加 storageAvailable，缺少可选存储配置时界面隐藏下载/删除操作；私海/公海切换纳入组件 key，重置目录与旧删除确认。

新增 customer-document-persistence.ts：单文件入库验证元数据、同客户目录、READY 状态和 BigInt 大小，返回仅 id/name/version；内部提交结果查询按唯一 storageKey 和全部关联元数据核对，查库断连继续抛出，不能据此删除文件。文件夹入库先校验整批路径、元数据和 storageKey 唯一性，再在调用方事务内映射目录和创建文档。此模块不自行授权、不启动事务、不接外部上传；调用方仍须新鲜授权、事务边界、存储完整性和持久化不确定结果恢复。不能把内部函数存在视为上传完成。单元故障模拟不是实际数据库提交故障。当前单元 539 通过／2869 断言／116 文件，证据 .scratch/document-folder-persist-unit.log；API 类型检查通过。

隔离 SQL 测试新增文件跨客户目录拒绝、多层目录上传归属/READY/大小测试，均只允许精确隔离数据库且事务回滚。类型通过，SQL 未运行；27 项迁移仍待应用。

公海邮件、联系人、跟进、流转及字段变更查询缓存加入当前权限对象，包含 userId/policyVersion/memberVersion/grants。综合时间线和联系人历史已有相应处理。前端类型通过。腾讯 BSK ebah 在真实组件隔离内存夹具中移除 contacts/followups/mail 权限，等现有 15 秒轮询后确认旧联系人隐藏且动态页无权限提示；.scratch/pool-cache-denied-ebah.json。夹具无数据库、无发送服务；未证明角色切换、邮件先显示后撤权或真实 SQL 授权。浏览器 session stop 成功，精确核对 bun fixture 命令行后停止 3025 监听进程，exec7527 已终止。

仍未完成：上传接口/文件及文件夹选择/权限映射/大批目录与断连恢复；64MiB以上文档下载；公海实际领取及周期规则；完整详情页和配置差异；真实数据库迁移、跨角色与真实业务验收。整体目标保持未完成。

### 2026-10-09 下载流式HTTP与数据库窗口状态
文档下载接口改为64KiB块校验/临时快照/复核授权/HTTP pipeline，取消旧64MiB限制；客户端断开abort停止校验或传输，正常/拒绝/取消清理快照。65MiB真实本地HTTP完整下载摘要、长度、响应头通过；取消后pipeline中止，两份快照不存在；API类型与542单元/3935断言/118文件通过，证据.scratch/document-http-unit.log。元数据为隔离mock，没有登录中间件或SQL验证；临时目录在进程强制退出情况下的恢复仍未实现。
Computer-use只读选择list_apps唯一Docker窗口69120并激活；前一遮挡截图误显示其他窗口内容，不用于判断Docker，随后聚焦截图明确Docker为空白；无可用按钮。服务Stopped，55440无监听；backend18184/21884现存，当前日志更新时间00:46:31。没有重启Docker、停止他人进程、执行迁移或业务写入。27迁移及SQL仍待验证。


### 2026-10-09 Docker状态命令核验
docker desktop status exec23121无输出；重复查询同handle仍运行，精确确认docker58420及其status插件子进程97472。观察超时不是引擎终止证据，未因超时重启Desktop。按当前ParentProcessId及CommandLine分别清理本轮诊断子进程和父进程，不动其他docker查询或backend。已异步询问可切换的只读客户测试角色，以确定上传权限来源，不索取密码。数据库与上传权限验收仍未完成。


### 2026-10-09 独立 PostgreSQL 17 迁移与文档 SQL 验收
Docker 无响应期间改用 EDB 官方 PostgreSQL 17.11-3 Windows 便携包，解压于 .scratch/postgres-isolated；本地测试实例仅监听 127.0.0.1:55441，数据库精确 crm_access_control_20261006。未修改根 .env，也未连接或写入原业务数据库。
空库首次迁移实际发现 purchase_intent 与 annual_purchase_band 两处 SQL 引用了不存在的 Company 表；schema 的映射为 company，已修正两处 migration.sql。在隔离库将失败且已回滚的迁移标记 rolled-back 后重试，全部迁移成功（.scratch/portable-pg-migrate-retry.log）。这证明空库迁移可执行，不代表业务库已部署。
文档目录 SQL 验收实际运行：5 pass / 0 fail / 17 assertions（.scratch/portable-pg-document-sql.log），覆盖批量嵌套目录入库、根目录重名、跨客户父目录及文件目录引用、客户删除后文件清理元数据保留；测试事务回滚，无原邮箱或客户数据改动。
最新 API 单元 544 pass / 3951 assertions / 119 files（.scratch/document-crash-unit.log），API/应用类型检查通过。文档下载快照在写入前取消目录项，Windows 子进程强制退出测试确认无遗留已链接文件内容；空临时目录可能遗留，尚未实现目录清理器。文档路径浏览器夹具已确认根目录返回与删除入口显示；不作为真实角色或数据库 UI 证据。
尚待：其余 SQL 权限与邮件验收、真实登录及跨角色场景、上传端到端与权限来源、公海领取与周期规则、独立公海分组、完整客户详情与配置。授权测试旧脚本硬编码端口 55440，需明确兼容此隔离 55441 实例后运行，不能直接当作已通过。整体目标继续 active。

### 2026-10-09 客户授权、部门与邮箱 SQL 补证
确认便携 PostgreSQL 127.0.0.1:55441/PID35136 实际监听后，四份原本硬编码 55440 的隔离测试允许 55440 或 55441；仍强制 127.0.0.1 与数据库精确 crm_access_control_20261006，没有放宽到业务库。
客户授权/部门层级/团队树 49 pass / 0 fail / 292 assertions（.scratch/portable-pg-access-sql-retry.log）。首次失败源于旧断言假定 member.assign 总审计数为 1，而该套件此前已有合法变更；修复为捕获此前完整审计并比较无新增、旧审计非空、成员未变、policy version 未变，保留且加强过期更新原子性验证。
账户与两个撤权入口 SQL 23 pass / 0 fail / 206 assertions（.scratch/portable-pg-mail-account-cleanup.log），覆盖账户独立授权、旧草稿撤权阻止、任务取消与版本审计；发送/同步使用测试替身，无真实邮件发送，不能代替真实供应商验收。
发现邮箱测试创建 workspace organization 后未清理，两个测试增加“仅本套件新建且 slug 匹配”的清理。上一轮遗留组织按精确 id/name/slug 在隔离库删除 1 行；复跑后实际查询 user/company/organization/accessPolicy 全部 0 行。API 类型检查通过（.scratch/portable-pg-access-types-final.log），格式化完成。测试库仍运行以供后续验证，原业务库未写入。
这些结果证明项目现有权限与 SQL 行为，不证明与 OKKI 角色配置 1:1；上传权限来源、真实跨角色行为及其余功能差异仍未完成。整体目标 active。

### 2026-10-09 私海详情操作历史接入与验收
新增 CustomerHistoryService / companies.operationHistory，注册 CompaniesModule/CompaniesRouter，真实 Serializable 事务内重新核验成员及 company.read，客户查询和两类事件关系都限制 PRIVATE 与当前读取范围。联系人创建历史仅查询当前 contact.read 范围可见联系人；无联系授权不查询联系人历史。客户资料事件解析已保存前后值，不用现有字段覆盖快照；公海事件与客户事件共用稳定时间/source/id 游标。移入公海后私海接口拒绝。
私海 CompanySheet（页面与侧栏）新增操作历史实际入口；将已验收公海历史展示抽到共享 CustomerOperationHistory，公海包装保留原入口。两种查询使用各自真实 API，缓存键与组件 remount 包含当前权限/客户/公私海上下文，分页、错误重试、展开前后值延续。没有新增空标签来代替 Tips/数据分析/商机交易功能。
路由生成前备份原 server.ts 于 .scratch/private-history-server-before.ts；使用隔离 DATABASE_URL 生成成功，25 路由/286 过程。SQL 套件 39 pass / 0 fail / 261 assertions（.scratch/private-history-sql.log）：同时间 CUSTOMER/POOL 两源分页恰好三条无重复，隐藏其他负责人联系人快照；撤回 contact.read 后即时隐藏联系人记录；无权客户拒绝，客户进入公海后私海历史拒绝。使用专用测试库，无业务数据修改。
腾讯 BSK aiuy / 隔离 fixture 8826（database=none/providerSending=false）：/private-history 真共享组件23条假记录，展开显示修改前1/修改后1，第二页剩余21..23且下一页禁用；/pool-detail 公海历史仍显示流转及编辑记录。证据 .scratch/private-history-expanded-aiuy.txt、private-history-page2-aiuy.txt、public-history-shared-aiuy.txt。BSK stop 成功；按监听 PID 当前 CommandLine 验证 bun test/customer-groups.browser-server.ts 后停止，exec75050 终止。
API/应用类型检查通过（.scratch/private-history-final-api-types.log、private-history-final-app-types.log）。完整客户复刻仍需领取、上传、公海分组、提前通知、完整详情分区及配置/跨角色补证；目标继续 active。

### 2026-10-09 客户详情数据分析只读补证
腾讯 BSK session kwso，从已登录客户列表读取实际 DOM 客户链接并进入详情，仅切换数据分析/沟通分类和展开粒度选项，未提交、发送、编辑、下载或修改客户；session stop 成功。
数据分析包含开始/结束日期、按月聚合与销售订单视角、销售情况/沟通情况（新）/贸易数据三个分类及排序设置。销售分类最终加载后确认客户销售趋势、产品销售排行、产品销售趋势对比；产品排行含产品、产品规格、产品型号、产品类目、产品分组页签及产品金额视角。初始快照中的客户成交趋势与最终客户销售趋势不混为固定同名指标，具体数据视角对应待补证。当前账号页面多个区域显示暂无数据，这不是本项目功能完成证明。
沟通分类确认客户跟进趋势（新，查看详情）、邮件收发趋势、客户EDM发送趋势（查看详情）。粒度展开实际观察按周、按月、按季度、按年；未选择或保存，不推断周起点/时区/日期包含边界及完整出厂默认。当前日期字段为2025-10-09至2026-10-09，属于此页面状态，不作为通用默认。
参考快照 .scratch/okki-customer-analysis-kwso.txt、.scratch/okki-customer-communication-kwso.txt。仅本地参考，客户名称不复制为产品示例。
源码映射：SalesOrder 有 dealId/状态/币种/Decimal totalAmount/createdAt；SalesOrderItem 有 sku/description/quantity/unitPrice/totalPrice，但没有完整产品规格/型号/类目/分组关联。现有授权资源只有 company/customer_pool/contact/followup/mail/user/settings，不新增猜测的订单或财务独立权限；分析必须沿用既有商机/订单父客户读取边界及领取历史限制，并复核跟进与邮箱实际可见范围。不同币种不能直接相加，暂无数据与无权限须区分。EDM 和贸易数据真实来源未取得，不加入空标签/假趋势宣称已实现。
后续完整验收要求：日期及四种聚合、销售视角与真实订单/产品关联、跟进及邮件/EDM各自权限范围、详情下钻、排序配置持久化、空/错误/撤权状态、真实SQL及浏览器；未知定义继续补证。此轮只完成对照与源码映射，数据分析功能尚未实施，目标继续 active。

### 2026-10-09 客户销售分析真实查询首批
新增 customerSalesAnalyticsInput / CustomerSalesAnalyticsService / companies.salesAnalytics，注册模块并生成25路由287过程（.scratch/customer-sales-generate.log，原server备份customer-sales-server-before.ts）。输入强制from/until ISO UTC半开区间、四种粒度、IANA时区、显式weekStartsOn、显式订单状态集合；拒绝重复状态、非法时区和倒序日期，不擅自确定OKKI默认纳入哪些订单或周起点。产品分页1..200为项目技术分页，不声称OKKI限制。
Serializable事务内fresh成员、company.read、PRIVATE及当前读取scope授权父客户；原始SQL固定关联salesOrder→deal→company，仅该父客户与PRIVATE、状态和时间范围。SUM Decimal/COUNT返回字符串，按币种分别汇总，产品按币种内金额排序，无汇率时不混币种比较。趋势支持周/月/季度/年及明确周起点；产品按现有sku/description/currency聚合，不将订单行冒充完整产品规格/型号/类目/分组。
真实SQL首次发现Prisma timestamp无时区列被AT TIME ZONE直接解释成本地时间，导致月边界错误；修复为先赋UTC再转目标时区，日期参数也显式转UTC timestamp，避免依赖数据库会话时区。第二次失败是测试把未配置销售角色的成员假定为仅本人读取，实际默认读取范围更大；更正为显式sales/own角色读取已知无权客户，不更改生产授权迎合测试。
SQL授权全套40 pass / 0 fail / 273 assertions（.scratch/customer-sales-sql-periods.log）：0.10+0.20精确0.30、EUR/USD分离、UTC+8跨月边界、取消及until边界订单排除、周日起点、季度/年聚合、产品分页及空越界页仍保留真实总数、无权客户拒绝、移入公海后拒绝。API/应用类型通过（customer-sales-final-api/app-types.log）。
尚未接图表UI、沟通/邮件/EDM/贸易分析、产品完整分类、下钻和排序设置；领取后的历史商机范围仍缺执行模型，当前只证明普通PRIVATE客户查询，不能宣称已满足领取后历史限制。业务运行实例未重启、根.env和业务数据未修改。整体目标继续 active。

### 2026-10-09 私海销售分析页面接入
CustomerSalesAnalytics 已接入 CompanySheet 页面及侧栏数据分析标签，调用真实 companies.salesAnalytics。日期为浏览器本地日历的包含结束日区间，转换下一日午夜作为 until，时区取浏览器实际值；客户端就绪后再初始化，避免服务器与浏览器时区导致日期 hydration 不一致。上一年日期处理闰日夹至目标月末。默认按月及全部订单状态属于本项目当前实现，未确认等同OKKI默认；按周时允许明确选择周起点，额外控件是当前差异，不宣称1:1。
显式查询按钮保留筛选草稿，提交复位产品页；按币种分别显示精确金额/订单数及趋势表，产品按已有sku/description/currency分页。新共享 UI CustomerSalesTrend 统一主题样式，绘图坐标用数值、提示和趋势表使用原Decimal字符串；无混币种加总。页面显示当前已应用日期和状态，错误时隐藏统计内容，保留筛选及重试。权限/客户变更重置内部状态并分离查询缓存，不加入useEffect或调用侧样式覆盖。当前趋势仅含有订单的期间，完整零值期间及产品趋势对比还未补齐。
腾讯 BSK ctew / fixture5861（database=none/providerSending=false）：USD0.30/EUR1.00独立显示；23产品第二页仅21..23，状态已取消查询后空数据且回第1页、下一页禁用；服务失败后仅错误/重试，恢复并原生重试后金额与23项恢复。重建共享CSS后读DOM确认两个chart容器1004x240且SVG存在、无横向溢出。证据 .scratch/sales-ui-initial/page2/empty/error/recovered-ctew.txt。
日期 fill 首次参数写法错误，改--value后工具明确不支持input[type=date]；未用脚本写DOM绕过，日期原生交互及无效日期禁用未计通过（sales-ui-invalid-dates-ctew.txt 不能作为成功证据）。CSS构建首次直接import postcss失败，改从已安装@tailwindcss/postcss依赖解析后成功，无新包安装。共享UI目录被Biome配置排除，使用stdin虚拟格式化路径只格式化本次新文件，不修改排除规则。单点图补dot，后续类型检查通过，该小改动未另声称浏览器已重验。
应用及共享UI类型检查通过（.scratch/customer-sales-ui-final-types.log、customer-sales-chart-formatted-types.log）。BSK stop成功；按5861监听PID当前CommandLine确认属于隔离fixture后停止，exec5038终止。
数据分析仅销售查询/界面当前部分，沟通/邮件/EDM/贸易、产品分类/型号/规格/分组、下钻、排序设置、领取后历史范围、原生日期、完整布局和真实角色仍未完成；目标 active。

### 2026-10-09 销售趋势补齐空期间

销售分析现在按实际查询时区和周起始日生成周、月、季度、年期间，没有订单的期间显示金额 0.00、订单数 0；已有金额保留原始 Decimal 字符串。图表超过 500 个期间时提示调整时间粒度，原始有订单期间表及总金额仍完整显示，不截断业务数据。辅助函数包含时区、排他结束边界、夏令时、跨年和低于 100 年的日历测试：4 项通过；应用类型检查通过。

腾讯 BSK 会话 mkbz 在无数据库、无发送能力的独立浏览器夹具端口 7946 验证两种币种各有 13 个期间，12 个零期间及最后一个有销售期间；两张图均有 13 个点、实际 SVG 和 1004×240 尺寸。验证后停止会话及本次夹具进程 30360。本次没有变更业务数据库、业务服务或 OKKI 数据。仍不表示客户模块完整 1:1 对齐，沟通、贸易等分析及其权限尚待补齐。

### 2026-10-09 客户沟通统计接口

新增 companies.communicationAnalytics 并注册实际 Nest 服务，生成类型当前为 25 个 router / 288 个 procedure。接口要求显式日期范围、时区、周起始日、周/月/季度/年粒度和跟进类型。先检查当前私海客户读取范围，再在 Serializable 事务内重新构建当前跟进及邮箱范围；不以客户读取权限替代跟进/邮箱读取权限。按 1000 条游标批次读取所有授权记录，不截断统计。跟进以 occurredAt、缺失时 createdAt 分桶；已关联同步邮件的 Activity 不重复计入跟进；邮件按 sentAt、方向统计并排除已删除记录。计数以 BigInt 累加、字符串返回，并返回两种统计源的当前权限可用性。

本项目当前映射不代表 OKKI 已确认的全部统计口径；自动跟进、EDM 关联、历史领取范围、明细跳转及完整页面仍未补齐。此次未变更数据库结构，未调用发送接口，未向业务数据库写入。

隔离 PostgreSQL 实际集成测试为 41 项 / 279 断言通过，新用例覆盖 1001 条授权跟进跨批次、外部作者记录过滤、授权邮件与他人邮箱过滤、同步邮件去重、月份及显式周起始日、排他结束边界、已删除邮件、外国客户拒绝及转公海拒绝。清理后 user/company/activity/emailThread/organization 数量均为 0。契约测试 1 项 / 8 断言通过（空/重复/未知跟进类型、非法时区、逆序日期、非法周起始日、额外销售状态字段）；已将其放到标准 test 目录以纳入后续常规 unit 运行。此前常规 unit 为 547 项 / 3960 断言通过。API 类型检查通过；应用生成接口后的类型检查通过。
生成接口引入后应用首次类型检查发现 API 中的 BigInt 字面量与应用低于 ES2020 的编译目标不兼容，已改为 BigInt 构造调用；复跑应用类型检查通过，权限 SQL 再次 41 项通过。

### 2026-10-09 沟通情况页面接入

私海客户数据分析页面已接入 companies.communicationAnalytics，与已查询的日期/时区/周起始日/粒度同步，销售状态不作为沟通统计条件。当前显式查询 NOTE/CALL/EMAIL/MEETING 四种跟进，分别呈现客户跟进记录、电话、手动邮件、会议及邮件收发趋势。统计缓存包含完整当前权限对象；失败隐藏旧数据并提供独立重试；无跟进或邮件读取权限时隐藏对应图表并显示权限说明；合法零记录显示零次数、零期间和空数据文字。统计纵轴采用整数刻度，金额图表仍允许小数，提示数值使用原始字符串。

腾讯 BSK 无数据库/无发送夹具 csyk（13599）验证 1001/2/0/0/3/1 六类计数、每类 13 个期间、两类零记录提示、权限全部关闭后仅保留两张销售图且显示两条权限说明；故障场景显示两种失败信息及 0 张图，原生点击重试沟通统计后恢复六类沟通数据。注意 BSK 导航相同 URL 未触发实际重载，故障最终证据来自不同查询参数地址 error2，不能使用此前同 URL 的缓存快照作为故障验证。csyk 已停止，本次夹具进程 42608 已清理。

修改整数刻度后旧 Bun 夹具仍提供旧包，首次快照仍有小数；重启本次夹具后 bhqf（13610）确认六张沟通图刻度均为整数，之后停止会话及夹具进程 33956。应用及 UI 类型检查通过；标准 API unit 548 项 / 3968 断言通过。未重新启动业务服务或修改 OKKI 数据。当前页面布局、跟进合并口径、查看详情、排序、EDM 和贸易数据仍未 1:1 对齐，继续实施。

### 2026-10-09 跟进报表真实入口及口径补证

腾讯 BSK qvye 从实际 DOM 私海客户链接进入数据分析沟通分类。客户跟进趋势原生标题中央点击只折叠内容，之后读取真实 .okki-collapse-extra span 并原生点击“查看详情”，实际打开 /statistic/biz/report/detail/khgj2 独立报表。读取到报表说明：发送聊天消息/发送邮件/发送EDM/写跟进记录数量；数据范围为有权限查看的客户。报表包含跟进时间/跟进人页签，查看范围/跟进时间/周期筛选，时间表列为跟进时间、发送聊天数、发送邮件数、发送EDM数、写跟进数。此次已点击跟进人页签但未等待加载完成，不能宣称其内容已核实；qvye 已停止，未修改 OKKI 数据。

本项目新增私海公司 /companies/:companyId/analytics/followups 独立页面，从客户数据分析“查看客户跟进趋势详情”携带显式查询时间/时区/粒度/周起始日。页面要求登录，客户端当前权限门控及完整权限缓存键，数据来自已验证 communicationAnalytics 服务。人工跟进当前映射 NOTE/CALL/EMAIL/MEETING 合并计数，收件邮件不计入人工跟进，整数用 BigInt 精确相加。聊天和 EDM 尚未关联，明确说明且表格用 — 表示，不造零值。无读取权限同样显示 — 和独立权限说明；不以客户权限替代数据源权限。URL 严格校验空/重复周起始日、数组参数、时区、日期及额外字段。当前仅时间报表，尚缺跟进人、全客户范围筛选、图表视角/完整布局等，不等同 OKKI 报表全量实现。

BSK djzq 在无数据库/无发送夹具 12548 原生点击真实入口，确认 /communication-report 路由、全部范围参数、五列及 13 期间，末期邮件发送 1 / 人工跟进 1003；关闭跟进/邮箱读取能力后分别提示无权限、末期数值均为 —。djzq 停止，夹具进程 12064 清理。精度/URL 测试 2 项 / 8 断言通过，包括 9007199254740993+2 精确结果；应用类型检查通过。真实 Next 登录/深层报表路由尚未在业务服务运行验收。此变更不涉及业务数据库迁移、邮件发送或业务服务重启。

### 2026-10-09 跟进人报表及发送归属

BSK dmgd 只读重走实际私海链接、沟通分类、真实查看详情，并等待跟进人页签加载。人员报表明确包含发送聊天/邮件/EDM/人工跟进的次数及各自客户数，保留查看范围/跟进时间；本轮完整读到邮件客户数、人工跟进记录及客户数口径。dmgd 已停止，未写 OKKI 数据。

communicationAnalytics 返回当前授权记录对应的作者聚合。人工跟进用原始 createdBy；邮件不会按 syncedByUserId 推断发送人，仅在当前可读取的 EmailSendAttempt 范围内，匹配已 ACCEPTED、已归档、RFC Message-ID 及同线程的发送记录，使用真实发起用户。无授权发送证据或 REJECTED 记录仍在合法邮件总次数内，但发送人标为未知，不查询其他用户私有发送记录。人员统计不包含收件邮件。私海独立跟进报表已接时间/人员页签，以当前客户统计各人员的动作次数及有动作客户数（当前客户为 0/1），明确当前客户范围，未模拟全客户报表。未知发送人独立展示；未接聊天/EDM仍保留未实现状态。

首次新 SQL 验证因补测试时把 communicationAttempts 声明插入另一个同名局部 threads 位置，发生 ReferenceError，finally 未完成并影响后续用例；已修正声明位置，并在严格隔离数据库 55441 / crm_access_control_20261006 内按本次 suffix aa91eb14-d315-49f0-8d41-7053fba680a5 清理已验证的测试用户及关联数据，未清理业务数据。复跑 SQL 41 项 / 281 断言通过；新增发送归属断言覆盖当前成功发送 1 条、其他用户成功记录及当前拒绝记录共 2 条均未知，不误归属。SQL 清理后 user/company/activity/emailThread/emailSendAttempt/organization 均 0。

客户端合并及 URL 单元测试 3 项 / 9 断言通过，精确合并 9007199254740993+2；应用及 API 类型检查通过，生成接口仍 25 routers / 288 procedures。BSK ghdl 夹具 4849 原生切换跟进人，确认五列、测试跟进人 1003 次/1 客户、未确认发送人发送 1 次/1 客户及归属说明。停止会话和本次夹具进程 87660。尚缺全客户范围、聊天/EDM、人员图表及其他报表布局/筛选；未部署业务服务。

### 2026-10-09 所有可读取私海范围及真实客户去重

新增 companies.communicationReport（生成 25 routers / 289 procedures），允许 CUSTOMER（必须 companyId）或 ALL（必须没有 companyId），严格拒绝混合范围，保留时区/日期/粒度/显式周起始日/跟进类型校验。原 communicationAnalytics 仍要求单客户，未扩大原接口输入。服务使用当前 private company read scope 的关系过滤查询所有授权跟进和邮件，不先列举有限客户 ID；仍同时使用独立跟进/邮箱及发送记录授权。按每个作者的已授权人工动作/发件对应客户 ID 分别 Set 去重，返回 authorCustomerTotals 字符串；客户端改用后端真实去重计数，不将所有范围当作单客户 0/1。

独立跟进报表增加当前客户/所有范围原生选择；范围在本地报表状态，不持久化到 URL。切换查询参数及权限缓存键随范围改变，报表文字明确所有可读取私海范围。仍缺 OKKI 的更多范围选项、其他图表视角和完整筛选；ALL 不代表公海统计已实现。

API 类型检查通过。隔离 SQL 41 项 / 283 断言通过：同一个额外授权客户 2 条 CALL 使次数从 1001 到 1003，而人工跟进客户数只从 1 到 2；不可读客户和公海客户即使同一作者记录也被排除。契约新测试拒绝混合范围/缺失客户/错误日期。标准 unit 549 项 / 3972 断言；客户端精度/去重源/URL 测试 3 项 / 9 断言；应用类型检查通过。SQL 清理后 user/company/activity/emailThread/emailSendAttempt/organization 均 0。

腾讯 BSK doeq 无数据库/无发送夹具 12270 原生打开查看范围、选择所有范围、切换跟进人，确认测试跟进人 2006 次/2 客户，未知发送人 2 次/2 客户。范围夹具证明页面连接，真实 SQL 提供授权及去重证据，不以模拟总数替代真实数据库验证。doeq 已停止，本次夹具进程 86832 已清理。没有业务迁移、业务重启或外部写入。

### 2026-10-09 沟通主图合并对照

沟通主区从六张按 ActivityType 分散图改为客户跟进趋势（发送邮件/人工跟进）及邮件收发趋势（收件/发件）两张组合折线图，对齐已观察到的主区分组。人工跟进仍为本项目 NOTE/CALL/EMAIL/MEETING 映射，聊天及 EDM 尚未连接并明确说明，不添加假零曲线。常规主区移除重复 13 行期间表，保留独立报表真实查看详情；超 500 期间时禁画图而显示全部有记录期间表，不截断总数。共享图表组件位于 packages/ui，整数刻度、主题 chart 色、图例、原始计数字符串提示；绘图坐标仍转换为 Number，超过安全整数的坐标精度不等于提示值精度。

新合并辅助函数精确分离收件/发件/人工跟进并补零；客户端测试 4 项 / 10 断言，包括大整数合并及去重来源；应用和 UI 类型检查通过。共享源通过虚拟 app 文件路径 Biome 格式化，未改排除配置。

BSK wlxd 无数据库/无发送夹具 9627：2 张销售图 + 2 张组合沟通图，各沟通图 2 曲线/26 点/1004×240，客户跟进发送 1/人工 1003，邮件收件 3/发送 1。关闭邮箱读权仅留下人工曲线及对应图例，原生悬停最后点提示 2026-10-01 / 写跟进数 1003；关闭跟进权保留邮件曲线及两类邮件图例，不出现人工计数；两权均关后沟通图为 0，保留两条权限说明。会话停止及本次夹具进程 97408 清理。没有业务 API/数据库迁移或业务服务重启。仍不代表聊天/EDM、排序、所有详情图表或完整 OKKI 布局已实现。

### 2026-10-09 排序可见条件补证及分析分类

BSK fjor 从已观察客户 DOM 链接只读进入数据分析。先在沟通、销售分类寻找排序均不存在；读取实际 radio 标签得知还有全部（value 0），原生选择全部后出现排序设置，点击后为 draggable-item / data-draggable=true 弹层，六项为客户销售趋势、产品销售排行、产品销售趋势对比、客户跟进趋势、邮件收发趋势、客户EDM发送趋势。未观察独立保存按钮。本轮仅展开、Escape、停止会话，没有拖动或保存，因此不能证明其持久化作用范围、跨客户/跨账号行为。弹层快照 .scratch/okki-analysis-sort-fjor.txt；前面旧说明“排序在三个分类都存在”不应推定成立。真正排序持久化尚未实现，不能用只新增入口或个人默认存储代替。

本项目数据分析新增共享 ToggleGroup 单选分类全部/销售/沟通，默认全部是本项目初始值，未声称与 OKKI 已保存账号偏好相同。沟通分类停止销售查询、隐藏订单状态及销售结果；销售分类隐藏沟通组件；切换保留已提交日期，全部展示已实现两类实际能力。贸易分类及六项完整排序仍待实现，未增加不可用空入口。

腾讯 BSK cims 无数据库/无发送夹具 11961 原生依次点击沟通、销售、全部：沟通仅跟进/收发图且无订单状态；销售保留 USD/EUR/产品排行且有订单状态；全部恢复两类结果，选中状态正确，日期始终 2025-10-09 到 2026-10-09。应用类型检查通过。停止 cims 会话及本次夹具进程 96820，未修改业务数据库或业务服务。

### 2026-10-09 产品趋势接口与隔离 SQL 验证

新增 companies.productTrends，按明确选择的 SKU、订单行描述、币种组合返回期间、数量、金额和去重订单数。沿用销售分析的显式日期、时区、周起始日和订单状态，并在事务内重新检查当前客户读取权限及私海状态。查询参数绑定，金额保留数据库十进制文本，不合并币种；空 SKU 使用 SQL 空值相等语义。

独立 PostgreSQL 127.0.0.1:55441 / crm_access_control_20261006 验证覆盖上海时区跨月、空 SKU、金额精度、不同币种、错误币种不匹配、取消订单及结束时间排除、他人客户拒绝、客户转公海后拒绝。授权集成套件 41 项通过、287 次断言，日志 .scratch/customer-product-trends-sql.log。选择契约测试 3 项通过、6 次断言，覆盖重复/空/超过技术上限的选择、原始快照文本、严格日期及字段验证。API 类型检查通过，tRPC 生成 25 个路由、290 个过程。

完成后独立库 user、company、activity、emailThread、emailSendAttempt 均为 0，测试数据清理完成。业务库及本机 3200 服务未修改。

此项尚未完成：界面选择、对比图及浏览器验收未接入；当前产品标识来自订单行快照，并非 OKKI 产品规格、型号、类目、分组模型。最多 20 项是技术查询上限，未认定为 OKKI 业务规则。不能据此将产品趋势对比或客户模块标为 1:1 完成。

### 2026-10-09 产品趋势界面与 BSK 验证

已接入 CustomerProductAnalytics 与共享 CustomerProductTrend。产品排行支持加入/取消对比；选中产品保存在当前客户分析组件内，可跨产品分页保留；无选择时不发送产品趋势请求。支持表格、折线、柱状、横向条形四种视图，USD/EUR 等不同币种分别展示；数据库原始金额文本用于表格和工具提示，数值坐标用于图形。每个产品的期间明细保留数量、金额和去重订单数。沿用已应用的订单日期、状态、时间粒度。权限快照加入查询键，客户或权限快照变化时父组件重建。请求最终失败时隐藏旧趋势图和明细并支持重试。

隔离浏览器页面 127.0.0.1:2564/sales-analytics，无数据库及发信能力；使用腾讯 BSK 会话 meaf：从第一页选产品 1/USD 和产品 2/EUR（空 SKU），翻到第二页后选产品 21/USD，确认三个选择仍在，USD 两个系列及 EUR 一个系列分别展示。表格最后一期间金额分别为 0.30/0.30、1.00；柱状图三组系列、条形图三条非零横条。模拟产品接口失败后实际 DOM 中产品对比区图表和表格均为 0，显示测试产品趋势失败；恢复接口并原生点击重试后恢复两个币种图表；切回折线图后有两条系列、26 个期间点。快照 .scratch/customer-product-meaf-*.json。应用及共享 UI 类型检查通过。

已停止 BSK 会话及核对过命令行的专用 Bun 浏览器夹具 PID 73044，未重启业务 3200 服务。

保留项：OKKI 账号没有产品数据，产品选择方式及多产品实际行为尚未补证，当前跨页选择不能认定为 1:1 对齐；最多 20 项仍是技术上限。产品规格、型号、类目、分组、原始汇总数、视图保存及排序仍未完成。数据库权限检查由上一节隔离 SQL 验证，夹具仅证明界面行为，不能代替真实产品或生产验证。

### 2026-10-09 产品对比汇总与订单去重

productTrends 新增每个币种的 quantity/amount/orderCount 汇总。数量与金额是选中订单行的数据库十进制 SUM 文本；关联订单数在全部选中产品间执行 COUNT(DISTINCT s.id)，不能通过累计产品或期间行中的订单数得到。前端按币种显示产品数量、产品金额、关联订单数；成功空结果显示零，接口失败继续隐藏全部结果。

独立 SQL 场景在同一订单添加一个重复 SKU 行和另一个产品行，验证重复 SKU 的数量 3.000、金额 0.30、订单数 1；全部选中 USD 产品数量 7.000、金额 0.80、关联订单数 2，EUR 独立保持数量 1.000、金额 1.00、订单数 1。测试包含取消/截止时间排除、读取范围和私海状态检查，41 项通过、290 次断言，日志 .scratch/customer-product-totals-sql.log。清理后独立库 user/company/salesOrder/salesOrderItem 均为 0。API 类型检查、tRPC 生成 25 路由/290 过程、应用类型检查通过。

腾讯 BSK xvra 浏览器夹具 127.0.0.1:4103/sales-analytics 选择三个产品，真实 DOM 显示 USD 两个系列、汇总 2.000/0.60/1，EUR 一个系列、汇总 1.000/1.00/1，空 SKU 正常显示。浏览器夹具不证明数据库去重，数据库结论来自前述 SQL 测试。证据 .scratch/customer-product-totals-xvra-*.json。已停止 BSK 会话及核对过命令行的自有夹具 PID 12168。

产品规格、型号、类目、分组及 OKKI 实际产品数据的跨账号补证仍保留；业务数据库和 3200 服务未修改，不能声称已在业务环境完成复刻。

### 2026-10-09 客户销售趋势展示方式

复查现有 OKKI 只读证据 .scratch/okki-analysis-sort-fjor.txt：客户销售趋势支持 table/vertical-bar/horizontal-bar/line，当前账号 line 被选中。共享 CustomerSalesTrend 已由面积图改为折线，并支持纵柱、横条；客户销售分析各币种提供四种展示方式，表格模式展示完整期间、原始金额及订单数量，普通图表模式不重复显示表格。长日期范围超过现有图表周期上限时仍保留全部实际期间表格。原始十进制文本继续用于提示，不从绘图浮点数还原金额。

应用与共享 UI 类型检查通过。腾讯 BSK ukan 浏览器夹具 127.0.0.1:1154/sales-analytics 验证：USD/EUR 初始分别 1 条折线、13 个点，无面积图，无重复表格；原生悬停 USD 最后一点提示 2026-10-01 / USD 0.30。USD 表格显示最后期间 0.30、订单 2，EUR 保持折线。USD 纵柱有非零竖柱（宽 55/高 200），横条有非零横条（宽 906/高 12），EUR 独立保持折线。翻到产品第 2 页后 USD 横条、EUR 折线选择均保留。快照 .scratch/customer-sales-views-ukan-*.json。

已停止 BSK 会话及核对过命令行的专用夹具 PID 52464。无数据库、发信或业务服务修改。

当前视图仅在组件内保留，未声称已复刻 OKKI 视图保存、排序作用域或其全局默认值。平均成交金额及平均订单间隔、贸易数据、聊天/EDM、完整产品维度及角色补证仍未完成；本节不是客户模块 1:1 完成证明。

### 2026-10-09 平均成交订单金额

salesAnalytics 每币种汇总新增 averageAmount，数据库执行 ROUND(AVG(s.totalAmount), 2)，以十进制文本返回；沿用同一个客户读取范围、私海状态、订单日期与订单状态过滤条件。前端销售汇总显示平均成交订单金额，不以绘图浮点数计算平均值。不新增字段或迁移；现有订单金额为 Decimal(14,2)。

隔离 SQL：USD 0.10 + 0.20 / 两单平均 0.15，EUR 独立平均 1.00；追加 USD 0.20 后三单 0.50，平均舍入 0.17；追加合法字段上限 999999999999.99 后，USD 合计 1000000000000.49、四单、平均 250000000000.12，聚合结果仍按十进制文本保存精度。一次额外边界测试最初误用超出现有 Decimal(14,2) 的数值，数据库拒绝该插入，测试 finally 执行清理；按实际字段上限修正夹具后重跑 41 项全部通过、292 次断言。最终日志 .scratch/customer-average-sales-sql.log。最后独立库 user/company/salesOrder/salesOrderItem 均为 0。

API 类型检查、tRPC 生成 25 路由/290 过程、应用类型检查通过。腾讯 BSK pqkq 夹具 127.0.0.1:12515/sales-analytics 实际 DOM 显示 USD 0.30/2/平均 0.15，EUR 1.00/1/平均 1.00。证据 .scratch/customer-average-sales-pqkq-*.json。已停止会话及核对过命令行的自有夹具 PID 57304。

平均订单间隔的计算口径及 OKKI 空数据以外的对照仍未补证；目前公式是项目中的明确实现，不将其声称为已通过 OKKI 有订单账号的 1:1 行为验收。业务数据库与 3200 服务未修改，客户模块完整目标仍未完成。

### 2026-10-09 客户分析权限异常恢复

CustomerSalesAnalytics 原先在 useAccess 请求失败且 permission 缺失时直接 return null，导致整块客户分析无提示消失。已拆分客户端准备、权限加载、权限失败和无读取权限：加载提示明确，失败显示 Alert 及重试权限按钮，确认失败时仍不挂载任何数据分析子组件。沿用 useAccess 的权限结果屏蔽错误缓存、15 秒刷新以及原有权限快照查询键，不新增权限或放宽范围。

应用类型检查通过。腾讯 BSK bova 夹具 127.0.0.1:11798/sales-analytics：先模拟权限接口失败，实际 DOM 显示客户分析权限读取失败及原生重试按钮，图表/表格均为 0；恢复接口并原生点击重试后显示数据分析、两个币种销售趋势、跟进和邮件趋势，共 4 个图表。已加载后再次模拟权限接口失败，等待现有 15 秒权限刷新及重试结束（本次等待 20 秒），旧图表和表格全部隐藏，重新显示失败提示及重试按钮。DOM 中 Recharts 测量用 span 仍有轴刻度 0.25，已确认 aria-hidden=true 且 top=-20000px，不是可见的旧图表或销售结果。证据 .scratch/customer-analytics-permission-bova-*.json。

已停止 BSK 会话及核对过命令行的专用 Bun 夹具 PID 23628，无数据库或业务权限写入。本节只验证异常恢复，不代表真实 OKKI 跨角色访问已补证；其他客户模块及邮件目标继续保留。

### 2026-10-09 洲别筛选只读补证

源码检查：companyListInput 及 customerListFilterWhere 当前只有 country 精确匹配，没有 continent 输入和国家到洲的映射。未增加虚假的洲菜单或猜测映射。

腾讯 BSK svnm 只读打开 OKKI 客户列表，展开国家地区（洲）并原生点击各组，确认实际客户列表筛选及国家地区列显示。当前账号可见：亚洲 8（中国、印度、吉尔吉斯斯坦、沙特阿拉伯、约旦）；欧洲 1（俄罗斯）；北美洲 4（墨西哥、巴巴多斯、牙买加）；南美洲 2（智利、委内瑞拉）；非洲 2（埃及、尼日利亚）。国家只从实际国家地区列读取，未读取业务应用内部状态。虚拟表格可能重复渲染单元格，不能以单元格个数作为客户计数，以上数量来自洲别组标签。没有读取或复制客户名称、邮箱到本说明或结构化证据。

洲别导航 URL 使用 query 内保存客群标识及父客群标识，并且进入洲别后列布局变化；这表明不能仅凭文字入口假定它只是普通 country 列表框。保存作用域、完整客群条件、剩余国家的归属仍需补证。结构化观察 .scratch/okki-country-region-observed-svnm.json；界面快照 .scratch/okki-region-svnm-*.json。所有操作为筛选读取，没有保存业务设置，BSK 会话已停止。

这一轮补齐了后续实现的验收依据，尚未实现洲级查询。13 个当前账户观察到的国家并非全量地理字典，不能用这一子集冒充完整 OKKI 洲别映射。大洋洲、南极洲、未填写、其他跨洲国家及同用户不同角色的计数范围仍未验证，客户 1:1 目标保持未完成。

### 2026-10-09 洲别映射数据基础

已读取联合国统计司 M49 官方网页 https://unstats.un.org/unsd/methodology/m49/overview/，提取英语和中文表格，保留 248 个唯一 ISO-alpha2 国家或地区记录、ISO-alpha3、M49、区域及中间区域编码、官方双语名称。原始网页 .scratch/un-m49-overview.html，提取脚本 .scratch/extract-m49.ps1，数据 packages/db/src/customer-country-regions.json 保留官方来源、日期及网页 SHA256。初次提取因 HTML 注释中的额外 td 被完整性检查拒绝；修正注释处理并固定 PowerShell switch 的行变量后，最终数据经 TypeScript/Bun 验证，不沿用错误提取结果。

共有 Africa 60、Asia 50、Europe 51、Oceania 29、Americas 57；项目为了匹配已观察的北美/南美入口，将 M49 Americas 中 intermediateRegionCode=005 的 16 项归南美，其余 41 项归北美，包括中美及加勒比。该拆分属于明确的项目映射，并非宣称联合国本身只有这六个洲枚举。南极洲 AQ 在原表中无区域，保留未分配，不猜测 OKKI 南极选项。

新增无数据库依赖的 @crm/db/customer-country-regions 模块，支持原始双语名称、Intl 中英文显示名及 ISO/M49 代码；识别的国家代码优先于名称，未知代码可以回退已识别名称，歧义名称和完全未识别值返回 null。识别 AQ 时保留无区域，不用冲突的另一个国家名称替代。既有数据不改写。

4 项测试通过、1265 次断言：上一轮 OKKI 的 13 个国家归属全部一致；ISO2/ISO3/M49、正式和常用名称、首尾空白、代码与名称冲突、未知值、南极未分配、248 个唯一及有效双语记录全部验证。DB 包类型检查通过。洲级 API 筛选、侧栏计数、界面及浏览器验收尚未接入。

M49 字典不是 OKKI 的完整业务字典：当前只验证 13 个国家，台湾地区、科索沃及其他未在本 M49 快照出现的用户值继续保留未知；不能把官方数据基础当成全量 OKKI 一致性证明。后续需要比对归属差异并补充明确证据。没有数据库迁移、业务写入或 3200 重启。

### 2026-10-09 洲级客户查询与计数

companyListInput 新增 continent（all 和六个已定义洲值），默认 all，旧输入及旧客群保持兼容。新增 customerResolvedListFilterWhere：基于已有搜索、国家、owner 等条件和当前私海/个人范围，显式重新检查客户读取授权，查询当前可读取客户的 country/countryCode 去重组合，使用已验证字典解析归属，再以实际存储的国家组合加入 AND 条件。这样大小写、空格、NFKC 全角及正式/常用名称由映射解析，最终数据库匹配保留原始值；有效代码优先，不让名称与代码冲突导致同一客户进入两个洲。无匹配返回空集合，不回退全部客户。CompaniesService 列表及已保存客群使用异步解析；公海规则的客群范围也调用同一解析，不会静默忽略新增条件。

facetCounts 新增 continent，从已有权限及搜索/客群范围内的 country/countryCode 分组聚合，同一客户只计入其最终洲值；未知国家不分配到任意洲。沿用现有各侧栏统计独立于当前普通 facet 的语义，未宣称与 OKKI 保存客群范围完全一致。

隔离 SQL 场景：亚洲普通中文国家、全角 India 与无效代码回退；美国代码配印度名称进入北美；带空格的 RUS 进入欧洲；未知国家、他人客户、公海客户排除；无非洲匹配保持 0；国家与洲相交、搜索与洲相交、保存亚洲客群及其与欧洲空相交。验证洲计数 ASIA 2、EUROPE 1、NORTH_AMERICA 1、其他三洲 0，没有隐藏/公海计数。最终 42 项权限集成测试通过、303 次断言，日志 .scratch/customer-continent-filter-sql.log。552 项 API 单元测试通过、3978 次断言、122 文件，日志 .scratch/customer-continent-api-unit.log。API 类型检查、应用类型检查、tRPC 生成 25 路由/290 过程通过。

测试修复记录：首次公海夹具漏 poolEnteredAt 被现有数据库约束拒绝；并行创建未包事务，留下同一隔离测试 UUID 52356615-a153-470e-ad5b-393b31612a63 下 6 条记录，污染后续几个测试。已按检查过的名称前缀在独立库清除这 6 条，将创建改为原子事务并补入池时间。新增保存客群夹具一度漏 normalizedName，创建被 Prisma 拒绝；finally 正常清理，补齐现有必填字段并使用合法短名后完整重跑通过。最终独立库 user/company/customerSegment/activity 均为 0，业务库未修改。

洲别 UI 与浏览器筛选尚未接入；完整 OKKI 映射仍只有前一轮 13 国家补证，不能以 M49 标准替代全量 OKKI 一致性验收。公海规则新增洲条件的真实自动执行尚需专门场景，当前仅确认调用路径与既有单元/集成回归。没有迁移或业务服务重启，完整目标保持未完成。

### 2026-10-09 洲别界面、URL 与客群保存

新增无字典初始化的 @crm/db/customer-continents，集中洲值、校验函数与中英标签；原 country-regions 模块兼容 re-export。客户侧栏新增国家地区（洲），读取后端 continent 计数，只显示有数据的洲或当前选中洲。列表客户端查询、服务端预取、我的客群保存均传递该字段；默认 all 保持旧客群兼容。ListSearchParams 可为特定 facet 配置有效值，洲别 URL 不认识或缺省时按现有默认规则解析 all。筛选变化沿用通用 setFilter 重置 page=1，其他国家条件保持，选择键自动包含新增洲字段。

新增 URL 状态测试 2 项通过、4 次断言：洲、国家、页码组合保存；缺省、未知及错误大小写值回默认 all。共享国家字典回归 4 项通过、1265 次断言，DB 包类型检查通过。API 与应用类型检查通过。

腾讯 BSK heuf 隔离共享组件夹具 127.0.0.1:9756/continent-filter?page=3：原生点击亚洲，URL continent=ASIA 且回第 1 页；再点击中国，两个筛选均为选中且 URL 保留 country；翻到第 2 页后重新打开包含上述字段的 URL（用额外 restored 参数确保真正重新加载），恢复 ASIA/中国/第 2 页；原生点击洲别全部，删除 continent 和 page，国家中国保留，回第 1 页。快照 .scratch/customer-continent-heuf-*.json。已停止 BSK 会话及核对过命令行的专用夹具 PID 100720。

浏览器夹具使用实际 CompaniesSearchParams、UseTableQuery 和共享 CustomerWorkspace，但计数为静态夹具且没有挂载完整 Next CompaniesTable；它证明侧栏与 URL 的交互，真实数据库筛选与权限由上一节 SQL 测试证明，不能把两者合称业务 3200 环境验收。我的客群新增字段已接入源码并经类型检查，尚未浏览器验证保存按钮后的真实持久化。大洋洲/未识别地区及完整 OKKI 归属仍待补证，完整客户目标保持未完成；业务数据库及服务未修改。

### 2026-10-09 保存洲别客群的真实自动回收任务

新增 customer-pool-release.integration.spec.ts 的 SEGMENT 自动规则场景，通过 CustomerPoolRuleRunnerService.tick 的真实数据库入队、租约和执行链验证，并非只测试范围函数。

独立测试客群 filters 包含 continent=ASIA 与测试专属名称搜索；四个超过未联系期限的客户分别为中国/带空格 CN、印度名称/US 代码、俄罗斯/RU、无 owner 的中国客户。规则配置者只有自己的读取与移入权限，测试期间额外授予 settings/manage/all 以便运行自有规则。实际只有可读取的中国客户变为 PUBLIC/RULE/poolVersion=2；印度名称但 US 代码、欧洲及无 owner 客户保持 PRIVATE。规则事件列表只包含中国客户，唯一任务 status=COMPLETE 且 leaseId=null。finally 关闭自有 runner、禁用自有规则并恢复测试角色。

SQL 回收生命周期套件 6 项通过、39 次断言，包含现有并发、撤权、原因和事件约束回滚场景；日志 .scratch/customer-continent-rule-sql.log。最后独立库 user/company/customerSegment/customerPoolRule/customerPoolRuleRun/customerPoolEvent/customerPoolSettings 均为 0。无业务数据库、业务规则或邮件修改，未启动新的浏览器会话。

这补齐上一节保留的‘新增洲条件是否在真实自动执行中生效’验证，仅适用于本项目隔离执行；OKKI 的回收规则实际执行与跨角色配置仍未使用专用账号补证，完整目标保持未完成。

### 2026-10-09 跨页全选证据与后端查询

OKKI 的只读浏览器会话 bycy 中，当前列表共 22 个客户。勾选第一页后显示“已选 20 个客户”和“跨页全选”；点击后提示“您勾选了全部，操作时间将会比较长，是否继续？”。确认后显示已选 22 个及“取消跨页全选”；取消后恢复第一页的 20 个选择。只操作临时选择，没有执行客户批量业务动作。会话已停止。

证据保存在 .scratch/okki-customer-selection-bycy-{initial,ready,page-selected,all,confirmed,confirmed-ready,cancelled}.json。尚未验证 OKKI 的大数据量限制、筛选改变或逐项取消时的行为。

新增 companies.selectionIds，只返回匹配的客户 ID，沿用列表筛选、个人保存客群及最近联系范围，显式检查工作区角色和当前客户读取授权。不受页码或 pageSize 限制，不修改客户或数据库结构。隔离数据库权限测试 42 项通过、307 次断言，覆盖 page=99/pageSize=1 仍获取全部结果、不可读客户排除、洲别和保存客群交集。API 生成器输出 25 routers / 291 procedures，API 类型检查通过。

本项仍未完成：前端跨页确认、取消恢复本页选择及批量操作联动尚未接入。不能将后端查询完成视为整体跨页全选完成，也尚未证明大量结果性能或 OKKI 批量业务限制一致。

### 2026-10-09 跨页全选界面接入及浏览器验收

新增共享 CustomerCrossPageSelection，客户列表勾选本页后可确认选择全部匹配结果；取消跨页全选恢复当前页选择。查询失败保留原有选择并显示错误，允许重试。选择状态包含当前权限信息，筛选或权限改变会清空旧选择，异步查询结果只在对应范围仍有效时应用。允许选中超过 200 个客户，但现有批量接口最多 200 个的限制仍保留，界面明确提示并禁用对应业务动作，不假装已经补齐大批量处理。

Tencent BSK 会话 nuvs 在隔离页面验证了本页 2 个、确认后 4 个、取消恢复 2 个、模拟查询失败提示，以及范围改变清空选择；证据 .scratch/customer-cross-page-nuvs-*.json。使用实际共享选择组件与 DataTable，查询数据为静态测试值，不属于真实 Next 客户列表接口端到端验收。已停止 BSK 会话及核实命令行后的专属 Bun fixture PID 109440；终端返回 exit=1 是主动关闭结果。

选择范围单元测试 1 项 / 8 次断言通过，涵盖分页排序保留以及洲别、权限、搜索和范围变化失效。App 与 UI 类型检查通过。上一批真实隔离 SQL 查询验证仍适用。实际客户列表运行时、异步权限变更竞态浏览器场景、200 个以上批量执行及大量选择性能尚未验证或补齐；整体 OKKI 1:1 仍未完成。

### 2026-10-09 领取周期弹层补证与真实 SQL 预检

Tencent BSK tsoz 从企业管理进入客户设置、公海管理，原生打开添加领取上限规则并展开周期，再选择每周查看表单。实际选项每日、每周、每月、每年；弹层未见日历/滚动边界或周起点文字，DOM 可见 title/aria-label/data-tooltip 属性亦未提供说明。原生取消并停止会话，没有保存规则或修改客户。证据 .scratch/okki-claim-tsoz-{limit-dialog,period,week}.json。不能仅凭“每周”认定具体结算边界；此前周期确认请求仍无答案。

实际隔离 SQL 套件新增领取预检测试：PRIVATE 拒绝，PUBLIC/ownerId=null 接受；未指定上限返回 null，指定成员 WEEK/3 返回实际该成员上限；分别撤回 customer_pool.read 和 claim 均拒绝，禁用账号拒绝。预检不修改 owner、poolState、poolVersion，也没有创建领取事件。customer-pool-release.integration.spec.ts 合计 7 项通过 / 49 次断言，日志 .scratch/customer-claim-preflight-sql.log。现有事件唯一约束回滚测试输出预期 Prisma 错误，不是新用例失败。

本轮增强了领取前权限与配置读取的实际 SQL 证据，并未实现领取 mutation/UI；历史商机限制的执行模型、领取周期边界和全量实际验收仍缺。没有修改业务数据库或根环境配置，整体目标 active。

### 2026-10-09 文档下载完成审计校正与 SQL 权限补验

复查源码发现首页审计仍把大于64MiB下载和全部目录SQL列为缺失，属于过时清单。重新执行现有 download / download-http / download-crash 三文件：4 项通过、1070 次断言，日志 .scratch/customer-download-current-audit.log。真实 HTTP 使用 ExpressAdapter 和当前下载控制器、模拟 session 与文档元数据服务，验证 65MiB 完整内容/摘要/长度、客户端取消和快照释放；进程终止用真实子进程与临时文件。不能由此证明真实认证或业务数据库权限。

为补权限证据，在专用 SQL 生命周期套件新增实际 CustomerDocumentsService.documentForOperation 测试：私海读取权限不足独立下载权时拒绝，有 own 下载权时仅本人客户可读；移入公海后 company.download 不替代 customer_pool.download；公海读取和下载均需 all，分别撤权后拒绝；客户恢复PRIVATE后公海入口拒绝、私海入口接受；文档DELETING状态不可下载。使用真实角色、成员、数据库客户及文档元数据，无存储文件或HTTP请求。测试套件 8 项通过 / 59 次断言，日志 .scratch/customer-document-permission-current-sql.log。

下载 HTTP 与权限 SQL 为分离证据，尚未完成联合认证端到端或真实浏览器下载。前部矩阵已按证据更新，未将整体客户复刻标为完成。核实独立库81项迁移 finished_at 非空，user/company/customerDocument/customerPoolEvent 均0行；API类型检查通过。产品来源复查仍无完整产品目录模型，报价 specification 不等于产品规格目录；需后续建模、配置和订单关联，不能伪造排行分类。

### 2026-10-09 建档黑名单真实含义与写入路径补证

Tencent BSK vjge 查看客户设置→建档黑名单，页面明确说明“被加为建档黑名单的邮箱，将无法被公司内同事建档为联系人”。列表字段为邮箱、创建时间、操作，当前显示50条/页。原生添加弹层标题建档黑名单、字段设置建档黑名单、占位邮箱/邮箱后缀，输入type=text且无maxlength属性；包含取消和保存。只读查看后原生取消并停止会话，没有输入、保存或创建黑名单。证据 .scratch/okki-blacklist-vjge-{page,dialog,attributes}.json。尚未验证后缀语法、子域/大小写、批量输入或已有联系人改邮箱的处理，不能据占位推断这些规则。

源码定位确认该项不能只接CompaniesService，也不能复用邮件拦截：目前新联系人直接写入入口包括 ContactsService.create、CompaniesService.create 的内嵌联系人、CustomerImportWriterService、MailLeadIntakeService、GoogleMatchService联系人upsert、Agent tools/create_company及lib/mail-intake。API与Agent均会写联系人，需要共享策略在每条实际写入路径生效，并覆盖公司新建事务中联系人被拒绝时的回滚。

另发现 ContactsService.allowAgain 会在手工新建和改邮箱时删除 suppressedContact。该表属于删除后的自动建档抑制，而OKKI建档黑名单明确阻止公司同事创建，两者不可直接合并：否则手工建档会清掉管理员黑名单。现有 suppressedDomain/suppressedContact 也没有证明支持OKKI邮箱后缀规则。这项新的源代码证据改变下一步实现：独立建档规则及共用写入检查，保留删除抑制的原有含义，不将现有邮件blacklist或删除抑制标为已满足。

本轮是新的只读证据与写入路径审计，没有新增黑名单菜单、接口或迁移；建档黑名单配置、执行、规则匹配及实际验收仍未完成。上传权限来源仍等待跨角色证据，不能凭下载/编辑权限自动授予上传。整体目标 active。

### 2026-10-09 建档黑名单独立模型与共用规则基础

新增 CustomerIntakeBlacklist，EMAIL/EMAIL_SUFFIX、规范值、创建人快照ID、版本和创建时间，kind/value唯一约束。独立于 suppressedContact/suppressedDomain 和邮箱组织blacklist，现有手工allowAgain不会删除本表。20261009193000_customer_intake_blacklist仅部署到127.0.0.1:55441/crm_access_control_20261006，第82项迁移；根.env与业务库未改动。

共享 @crm/db/customer-intake-blacklist 提供 pattern解析、匹配、typed拒绝错误及事务客户端 assertCustomerContactIntakeAllowed。查询以完整邮箱和@域名两种规范值查索引，不加载全部规则。当前实现语义明确为完整邮箱或完整邮箱域名后缀，不包括子域；裸域名转换为@域名，大小写统一、IDN使用ASCII域名。以上是本项目实施选择，尚未证明OKKI子域/大小写/裸域名/国际域名完全等价；未来参考证据不一致时须修正，不能标为1:1完成。当前不支持通配符、URL或批量字符串，技术长度320亦非已确认OKKI上限。

测试先发现domainToASCII接受带路径的输入并截掉路径，已在调用前拒绝URL分隔符，未删掉失败场景来通过。规则4项 / 22次断言通过。真实隔离SQL 2项 / 6次断言通过：规范域名及邮箱拒绝、其他域/子域和其他邮箱不过度阻止、规则删除后可建档、唯一约束导致重复事务整批回滚。日志 .scratch/customer-intake-blacklist-sql.log；预期唯一约束错误来自拒绝测试。SQL清理后本表/user/company均0行。DB/API/App类型检查通过。

本轮还未接管理API/UI和现有联系人写入路径，规则函数存在不代表已生效；没有自动创建任何业务规则或改变角色授权。后续须接手工、内嵌客户联系人、导入、邮件、Google、Agent全部实际入口，并补客户事务回滚/规则新增并发及角色管理验收。整体目标继续active。

### 2026-10-09 建档黑名单管理 API

新增 CustomerIntakeBlacklistService 与严格列表/新增/版本删除契约；customerSettings.intakeBlacklistRules / createIntakeBlacklistRule / deleteIntakeBlacklistRule 已注册依赖并生成路由。列表默认50条/页，支持规范值搜索、稳定创建时间/id排序；新增使用共用规范化，删除校验id/version。Serializable事务内fresh检查工作区成员/禁用状态，沿用客户设置 read/all 和 manage/all（owner/admin沿用既有配置管理员行为），没有给实际成员新增授权。

新增与删除分别写 customer_intake_blacklist.create/delete 审计，同事务提交；唯一约束、过时版本、序列化冲突转为明确冲突消息。有效性解析异常转BadRequest。配置读写属于customerSettings，已有路由资源映射settings适用。没有实现未观察到的编辑模式。

实际隔离 SQL 管理测试在外层真实事务中创建成员/角色并用事务wrapper调用实际service：新增可查询，旧版本删除拒绝，撤回manage后删除拒绝但read继续可查，审计仍仅一次；恢复权限后删除成功与第二次审计，撤回全部权限后查询拒绝。外层事务最终主动回滚，证明角色与规则/审计均不留测试数据。wrapper不证明服务自身Serializable并发争用或HTTP认证，这些仍待验收。黑名单SQL整套3项 / 16断言通过，.scratch/customer-intake-blacklist-management-sql.log。

首次生成server.ts遇到Windows文件映射占用错误，重试成功25 routers/294 procedures，没有中断用户服务。随后全工作区check-types（含生成与API构建依赖）10任务成功。独立库customerIntakeBlacklist/user及本次action前缀accessAudit均0行，根环境及业务数据未修改。

管理UI、现有手工/导入/邮件/Google/Agent联系人的实际阻止尚未接入；当前API持久化规则不能称作整个建档黑名单已生效，仍须覆盖全部写入路径及真实部署。整体目标active。

### 2026-10-09 手工建档黑名单检查接入

新增API共享 requireContactIntakeAllowed，将共用typed阻止错误转BadRequest，其他数据库错误继续抛出。ContactsService.create 在邮箱规范化后、companyForEmail前检查，并在联系人实际写入事务内、allowAgain删除抑制前复核。CompaniesService.create 的新内嵌联系人在同一事务创建公司前检查；已有联系人关联沿用原流程，不把已有记录关联未经证据定义为新建档。

全API单元初次新增检查后有两项替身缺少customerIntakeBlacklist委托而失败，已补允许状态委托保留原断言，重跑552项 / 3978断言通过，.scratch/customer-intake-manual-unit.log。新增独立手工测试1项 / 8断言，证明已存在规则会在公司推断前拒绝，以及预检后出现规则会在联系人写入及删除抑制之前拒绝，均抛BadRequest。后续API类型检查通过。替身不是实际SQL写入回滚证明。

明确保留问题：独立ContactsService的companyForEmail仍在联系人事务外，若推断已创建公司后规则改变，事务内联系人虽拒绝，公司可能留下；还需把推断公司创建纳入正确事务并补并发SQL。CompaniesService内嵌流程事务边界已有，实际黑名单SQL回滚仍待验证。导入、邮件、Google、Agent、新邮箱更新和管理UI尚未接入；用户真实环境尚无新规则/授权/部署修改。目标active，不能把两入口检查视为全部建档黑名单完成。

### 2026-10-09 手工自动关联公司事务边界修复

CompanyDirectoryService新增companyForEmailInTransaction：在调用方tx读取域名，缺失时createMany/skipDuplicates创建并读取实际记录，返回companyId及仅由本次插入产生的createdDomain。既有companyForEmail供其他入口的行为暂不变。ContactsService.create已移除事务外自动创建公司，事务内先检查黑名单，再推断公司、核对客户范围、复核黑名单、处理删除抑制及写联系人/历史。提交成功后才notifyInferredCompany并触发联系人Agent任务；失败不会提前排队。

两个替身改用事务方法；原有的预检后规则出现测试现在在推断公司前拒绝，两种情况下推断次数均0，不再保留“先推断再拒绝”的旧期望。全API单元553项 / 3984断言通过，.scratch/customer-intake-transaction-unit.log。

新增真实SQL测试：事务中推断公司与联系人，第二次同域推断复用记录且不标记本次创建；模拟联系历史阶段失败后整笔回滚，公司及联系人均0，Agent任务调用0。黑名单SQL整套4项 / 23断言通过，.scratch/customer-intake-transaction-sql.log；该测试实际调用目录事务方法与SQL联系人创建，不是完整ContactsService或HTTP入口端到端，因此并发角色变化、同时新增规则和任务故障恢复仍需后续验收。API类型检查通过，独立库company/contact/customerIntakeBlacklist/user均0行。

黑名单导入、邮件、Google和Agent路径及管理UI仍缺；其他既有companyForEmail调用方不因本轮手工联系人修复宣称全部有事务保护。无业务数据、授权、根环境或部署修改，整体目标继续active。

### 2026-10-09 客户导入黑名单接入

CustomerImportWriterService在租约和PENDING行读取、严格输入解析后，创建客户前检查内嵌联系人的邮箱。使用同一个实际写入事务客户端requireContactIntakeAllowed；阻止错误为BadRequest。现有CustomerImportRunnerService捕获该类错误时保留error.message，并通过原有失败行事务写FAILED/errors，不将阻止行伪报导入成功。没有修改导入作业复用、租约或错误文件行为。

扩展现有SQL管理测试：普通成员具有company.create/read/all，真实RUNNING作业和PENDING联系行，实际CustomerImportWriterService在独立规则下抛建档黑名单；importRowId关联公司为0，行保持PENDING，随后外层隔离事务回滚。使用actual SQL +事务wrapper，不是完整runner的FAILED持久化或浏览器错误报告验收。黑名单SQL整套4项 / 26断言通过，.scratch/customer-intake-import-sql.log。全API单元553项 / 3984断言通过，.scratch/customer-intake-import-unit.log；API类型检查通过。独立库customerImportJob/customerImportRow/customerIntakeBlacklist/company/user均0行。

导入确认预览尚未提前显示黑名单错误，导入调度器端到端仍需专用失败/重试/规则撤销场景。邮件、Google、Agent和管理UI未接入；整体目标active，业务库、规则与部署未修改。

### 2026-10-09 API邮件建档黑名单接入

MailLeadIntakeService.persist在写事务内、创建公司或联系人前执行requireContactIntakeAllowed，仅当未匹配已有联系人时检查；手工输入与Agent提取结果都经过该共用保存流程。已有联系人的关联行为保持，因为当前OKKI证据仅确认阻止“建档为联系人”，未证明要阻止既有联系人的关联。

扩展邮件建档替身用例：原成功场景后启用拦截，再次保存抛建档黑名单，company/contact/thread/activity均未写入，Agent触发计数不增加。首次两项既有来源配置替身缺少新委托导致失败，已补允许状态并保留来源校验断言；全API单元553项 / 3987断言通过，.scratch/customer-intake-mail-unit.log。API类型检查通过。测试为替身执行顺序证据，不是邮件来源的真实SQL、并发或HTTP认证证明。

这次只接API MailLeadIntakeService，独立Agent tools/create_company、lib/mail-intake与Google同步入口仍缺；管理UI、完整导入调度与实际业务部署仍未完成。没有调用邮件发送接口、修改邮件或真实客户数据。整体目标active。

### 2026-10-09 独立Agent建档黑名单接入

已阅读docs/agent.md、eve技能及安装包docs/tools/overview.mdx，沿用defineTool和现有审批。Agent tools/create_company在事务内创建公司前、lib/mail-intake在新联系人保存事务起点执行共享assertCustomerContactIntakeAllowed；仅新建联系人适用，既有联系人关联仍沿用现有路径。未修改审批always()、邮箱任务allowCreate检查、模型抽取或成员授权。

Agent邮件归档替身加入动态黑名单，允许场景保留原断言，拦截后companyCreate/contactCreate/threadUpdate均为空。首轮允许替身缺委托导致一项失败，补正确允许与阻止状态后，Agent全单元142项 / 261断言通过，.scratch/customer-intake-agent-unit.log。Agent与DB类型检查通过。通用create_company工具仅源码接入及类型验证，尚无实际工具执行/真实SQL/审批后撤权竞态验证；邮件归档测试亦不是真实数据执行。

无发信、真实建档或Agent部署操作。Google入口、黑名单管理UI、完整实际部署及客户其他缺项仍未完成，目标active。

### 2026-10-09 Google同步建档黑名单接入

GoogleMatchService的新公司和联系人写入已合并到事务，创建前执行共享建档黑名单检查。已有客户新增联系人同样在写事务内检查；已有联系人匹配继续关联。仅捕获明确的CustomerContactIntakeBlockedError，跳过本次自动建档，保留邮件或日历同步流程与已匹配客户关联；其他错误继续抛出。公司推断任务和联系人后续处理在提交后执行。跳过自动建档的行为属于本项目实施选择，尚未证明与OKKI完全一致。

新增EMAIL/CALENDAR与已有/未有客户四种替身组合，验证拦截后不写入客户、联系人、任务或日志。全API单元554项 / 3999断言通过，记录为.scratch/customer-intake-google-unit.log。实际SQL测试扩展至Google：无客户时返回空关联；已有客户时保留客户关联且联系人为0。黑名单SQL整套4项 / 31断言通过，记录为.scratch/customer-intake-google-sql.log。API类型检查通过。独立数据库user/company/contact/customerIntakeBlacklist/customerImportJob/customerImportRow均0行。

SQL使用外层回滚事务包装客户端，不能证明Google服务自身事务的并发行为、真实Provider同步或提交后任务故障恢复。黑名单管理UI、修改既有联系人邮箱的规则、导入预览与完整调度验收、真实部署仍缺；领取、公海组、完整配置、产品分类与跨角色验收等客户模块缺项继续保留。当前独立库已应用82项迁移，业务库未应用本轮迁移，整体目标active。

### 2026-10-09 建档黑名单管理界面接入

客户设置新增建档黑名单页签和CustomerIntakeBlacklistSettings，使用共享Card/Table/Dialog/Field/Input/Button，无新增样式覆盖、代码注释或useEffect。真实查询与添加、按版本删除API已接入，50条分页，空状态、查询失败重试和提交错误保留。新增成功回第一页，末页删除最后一条回前页。表格显示邮箱与浏览器时区创建时间，添加弹窗使用已观察的邮箱/邮箱后缀字段及说明，不加入未经确认的编辑功能。

组件严格对应后端owner/admin或enabled settings read/manage all权限；权限查询失败或撤销读取权时隐藏列表，完整权限快照作为编辑器key以清除旧权限下的弹窗状态。重复提交使用同步ref锁。后端仍逐次验证最新权限和版本，不依赖按钮控制。前端check-types通过，两个文件格式化完成。尚无本轮浏览器交互、真实登录/API联调与业务部署证明，不能据此声明1:1验收完成。设置外层页签布局和全模块OKKI配置导航对齐仍需继续，整体目标active。

### 2026-10-09 客户导入预览黑名单提示

CustomerImportService.preview在联系人创建权限检查后，收集当前有效行的规范邮箱和精确域名后缀，一次查询相关规则，不逐行访问数据库，也不读取不相关规则。命中行标为无效，保留原recordNumber和明确建档黑名单错误，valid总数相应减少。未命中行继续进行既有来源校验。提交start原本会重新预览并核对expectedValidRecordNumbers，因此规则变化后旧有效行集合不能直接沿用；实际writer事务检查仍保留。

新增服务替身测试验证三行中被阻止行、允许行与子域名边界，规则撤销后再次预览全部有效；数据库替身只具备读取委托。两份预览测试4项 / 16断言通过，API全单元555项 / 4008断言通过，.scratch/customer-intake-preview-unit.log；API类型检查通过。本轮未执行实际SQL、导入调度器或浏览器端到端，后续仍需验证FAILED持久化、撤销规则重试、管理界面真实权限联调和部署。精确后缀不包含子域名是当前项目规则，OKKI该边界仍未验证。整体目标active。

### 2026-10-09 导入预览与旧确认集合实际SQL验证

扩展黑名单实际SQL集成测试，在隔离成员具有company/contact create all权限时调用CustomerImportService.preview：两行中命中后缀行无效并保留行号及错误，另一行有效；start携带旧的两行有效集合时抛重新预览错误；真实删除规则后重新preview两行均有效。黑名单集成整套4项 / 36断言通过，.scratch/customer-intake-preview-sql.log，API类型检查通过。事务回滚后user/company/contact/customerIntakeBlacklist/customerImportJob/customerImportRow均0行。

本次确实执行SQL和服务逻辑，仍使用外层事务包装客户端，不是HTTP登录、导入runner错误行持久化或自身事务并发证明。管理界面浏览器联调、业务迁移部署及客户其他缺项继续保留，整体目标active。

### 2026-10-09 导入调度器黑名单失败实际SQL验证

扩展同一隔离SQL测试，释放测试作业原租约后执行真实CustomerImportRunnerService与CustomerImportWriterService。命中黑名单时，实际行FAILED/errors写入明确原因，companyId/contactId保持空；任务FAILED且pending/imported/eventsPending均0、failed为1，finally释放leaseToken和leaseExpiresAt。实际错误报告CSV包含建档黑名单原因，importRowId关联公司为0，替身Agent任务触发0。

黑名单SQL整套4项 / 42断言通过，.scratch/customer-intake-runner-sql.log，API类型检查通过。隔离库user/company/contact/customerIntakeBlacklist/customerImportJob/customerImportRow均0行，未修改业务数据。此次补充证明runner和错误报告服务的SQL行为，事务仍由外层包装，HTTP身份认证、真实浏览器下载、并发租约和撤销规则后的失败行重试流程尚未证明。整体目标active，客户领取、公海分组、完整配置、产品分类和跨角色验收等缺项继续保留。
# 2026-10-09 领取上限周期初始值对照

腾讯 BSK 会话 pmyu 只读打开 OKKI「公海管理 → 领取上限 → 添加规则」，确认新规则数量为 1、周期为空并显示「选择周期」；周期选项为每日、每周、每月、每年。已取消弹窗并关闭会话，未保存业务配置。参考快照在 `.scratch/okki-pool-claim-pmyu-loaded.json` 和 `.scratch/okki-pool-claim-pmyu-period.json`。

本项目新建领取上限不再默认每日，必须选择周期才能保存；编辑保留已保存周期。使用共享 SelectGroup，前端类型检查和该文件 Biome 检查通过。此变更只覆盖配置表单，不证明领取执行、限额时间窗口、周起始日或历史商机访问已经完成；这些仍需补齐和验收。

### 2026-10-09 公海配置列表失败状态

公海白名单、回收规则、退回原因、领取上限四个列表仅在 read 为真且查询未失败时呈现数据。后台重新获取失败或读取权限撤销后，不再继续呈现缓存列表；原错误提示和重试入口保留。四文件 Biome 与应用类型检查通过。未执行真实登录下的权限撤销浏览器联调，不据此宣称权限整体验收完成。

### 2026-10-09 领取配置查询 API 接入

companies.poolClaimConfiguration 通过既有 companyIdInput 和 AuthMiddleware 调用 claimConfiguration，使用当前会话用户，沿用服务的 Serializable 事务、成员/公海读取与领取权限检查，返回公海版本、配置版本、冷却和领取限额。生成 tRPC 类型成功（25 routers / 303 procedures），API 类型检查通过。未增加领取 mutation，不改变归属或历史商机权限；真实身份 HTTP、前端领取操作及完整限额执行仍待实现和验收。

### 2026-10-09 领取配置 API 接入后权限回归

重新运行公海权限单元测试 7 项 / 48 断言及隔离数据库 release 集成测试 8 项 / 59 断言，全部通过。真实 SQL 覆盖当前成员领取授权、个人限额、授权撤销与无归属变更，并覆盖已有释放事务与失败回滚。清理后 pool-release 前缀测试用户为 0。此次为服务与 SQL 层回归，未启动 HTTP 身份链路，领取 mutation、界面及完整规则仍未完成。

### 2026-10-09 用户确定上传授权来源

用户明确选择沿用客户编辑权限。文档授权共用函数支持 update，读取与编辑范围相交，公海要求对应公海 read/update all。扩展权限回归包含 update，7 项 / 64 断言通过。增加严格 companyId/folderId 上传目标契约；文件名控制字符检查改用字符码以保持拒绝行为并消除已有 Biome 正则错误。API 类型检查通过。尚未接通外部上传、事务内复核与生命周期恢复，因此不宣称上传完成。

### 2026-10-09 上传服务授权与提交接入

新增并注册 CustomerDocumentUploadService：authorize 与 commit 分别在 Serializable 事务内检查当前客户读取/编辑权限及目录同客户归属；commit 调用已有严格元数据入库。receipt 按唯一存储键核对完整关联元数据，数据库读取失败继续抛出，不把失败当作未提交。调用方仍需接 multipart、存储校验和失败清理；HTTP 外部入口尚未接入，未证明完整上传或真实撤权联调。新增服务 Biome 与 API 类型检查通过。

### 2026-10-09 单文件上传 HTTP 入口初步接通

新增并注册 POST api/customer-documents/private/:companyId 与 public/:companyId，查询可选 folderId，multipart 使用 file 字段。当前本地接口上限 64 MiB 是项目实现值，未验证为 OKKI 上限。缺少存储配置时能力不可用；先检查会话与上传目标、读取/编辑授权，随后流式接收，入库再次检查授权。请求 aborted 取消传输；提交报错时查询匹配回执，确认已提交则返回结果，查询失败继续报错并保留文件。无回执时也保留文件以避免提交不确定误删；孤立文件恢复清理、HTTP真实认证、撤权中断、前端上传和文件夹批次仍需补齐。控制器 Biome 与 API 类型检查通过，尚不能宣称完整上传验收完成。

### 上传控制器调用链测试

新增控制器直接调用测试，实际 multipart 流与临时磁盘文件，服务为替身：无会话/非法目录在授权前拒绝；公海与私有分别传递正确范围；提交响应丢失后匹配回执返回成功；回执查询断连时保留文件并报错。2 项 / 9 断言通过，临时文件与目录在 finally 清理、环境变量恢复。不是真实 Nest HTTP 或 SQL 撤权证据；其余缺项继续保留。

### 客户文档页单文件上传交互

新增共享组件表单选择文件并 POST multipart 到当前客户/目录，禁用自动重试，64 MiB 校验；服务返回有效文档 id 后清空选择并刷新列表，结果不明提示先刷新核对。入口同时要求存储可用、编辑授权及私有客户当前记录编辑权限。应用类型检查通过；Biome 新组件无错误，现有文档组件保留一处非空断言警告。浏览器真实上传、失败结果恢复、上传期间目录切换及权限联调尚未验证，不宣称完整验收。

### 上传代理取消信号

确认 Next catch-all API 路由已经转发 POST multipart 流；补充 request.signal 到上游 fetch，使客户端取消可传播。新增代理替身测试验证路径/目录查询、原请求体、multipart boundary 和取消信号，1 项 / 6 断言通过，应用类型检查通过。尚非真实网络断线或认证 HTTP 证据；上传端到端与恢复仍待验收。

### 上传取消与重复点击保护

前端新增取消上传按钮，AbortController signal 传给 fetch，取消和连接中断提示刷新确认结果，避免宣称必定未入库。点击处理器同步占用 active 引用，在 React 更新前拒绝重复提交，mutation 完成后释放。组件 Biome 与应用类型检查通过；真实浏览器取消、目录切换卸载和服务端入库竞态仍需验收。

### 上传服务实际 SQL 权限验收

扩展隔离 release 集成测试调用真实 CustomerDocumentUploadService：只读授权拒绝；增加本人编辑权限后 authorize 成功；另一客户目录 commit 拒绝；authorize 后撤销编辑权限，commit 拒绝且 storageKey 记录为 0；恢复权限后真实事务写入 READY，匹配回执返回文档。整套 9 项 / 66 断言通过，finally 清除新增文档、目录并恢复角色授权。此验收是服务层 SQL 元数据流程，没有实际文件落盘或真实 HTTP；完整上传与恢复尚未证明。

### 上传控制器真实磁盘与 SQL 联合验证

隔离测试直接调用真实控制器与真实服务，使用 multipart Readable、临时磁盘和 PostgreSQL：验证 READY 记录的客户、上传人和 16 字节大小，读取存储文件并核对 SHA256/大小和正文。整套 10 项 / 71 断言通过，finally 清理文件、目录、文档并恢复配置/角色。session 参数仍由测试构造，不是浏览器登录、Nest 身份认证或网络请求证明；完整目标未完成。

### 上传请求错误与入库前取消

控制器将已知 multipart 格式、数量、超限和客户端取消错误返回 BadRequest，未知磁盘/存储错误继续抛出。接收完成后若取消且尚未调用 commit，删除已接收文件再返回取消；commit 报错仍保留不确定文件。上传相关测试 4 项 / 25 断言及 API 类型检查通过；新增取消时序分支尚需故障注入或真实网络验证。

### 上传失败文件清理验证

控制器新增实际流/磁盘失败测试：路径文件名 ../bad.txt、截断 multipart 均返回 400，commit 调用 0，临时目录为空。控制器测试共 3 项 / 14 断言通过。业务服务仍为替身，这些结果不证明真实认证网络、入库前取消竞态或不确定提交后的孤立文件恢复。

### 上传期间目录目标固定

上传点击同步通知父级占用引用锁与状态，全部文档、根目录、祖先、父目录、子目录和文件所属目录入口在上传时禁用；selectFolder 本身也检查引用锁，防止渲染前切换。mutation settled 后释放，成功刷新期间保持锁。移除现有文件目录跳转非空断言。两组件 Biome 与应用类型检查通过；浏览器实际交互验证尚未执行。

### Nest 上传 HTTP 路由验收

最小 Nest 测试应用绑定本机随机端口，真实 fetch multipart 到私有/公海路由，返回 201 和 private,no-store、真实磁盘文件；缺少 session 返回 401。1 项 / 9 断言通过，服务器及临时文件清理。登录 session 由仅测试 middleware 注入、上传服务为替身，未证明 Better Auth 真登录或 SQL 网络联合；不得将此写为真实身份验收完成。

### 上传事务审计

上传 commit 在文档 READY 入库后、同一 Serializable 事务中写 customer_document.upload 审计，包含 actor/文档目标、客户、目录、公海状态、字节大小及版本，不记录文件正文。隔离 SQL 验证成功文档审计为 1；整套 10 项 / 72 断言和 API 类型检查通过。审计写入失败回滚的专用故障注入尚待验证；完整复刻目标继续保留。

### 上传审计失败实际事务回滚

通过 Prisma 查询扩展仅在 accessAudit.create 注入故障，仍执行真实 Serializable 事务和文档 INSERT，commit 抛审计错误后数据库相应 storageKey 文档为 0。原成功记录和回执保持。SQL 整套 10 项 / 74 断言通过。该注入验证应用事务回滚，不模拟数据库提交断连或真实身份 HTTP。

### 上传撤权响应刷新

上传 POST 返回 401/403 时，刷新 access.me、recordPermissions 和当前文档查询，显示登录或客户编辑权限变化提示；借助现有权限 key 重建与记录范围检查更新按钮。两组件 Biome 和应用类型检查通过。真实登录撤权中的缓存及组件卸载时序尚需浏览器验收。

### HTTP、磁盘、SQL 上传联合验收

隔离 SQL 测试增加最小 Nest 随机端口服务，使用真实 CustomerDocumentUploadService 和 HTTP multipart，返回 201 后查数据库并读取校验磁盘 network-content 与上传人。整套 10 项 / 77 断言通过，服务器、磁盘和元数据清理。session 仍由测试 middleware 注入，未覆盖 Better Auth cookie 认证、生产代理、前端浏览器或跨角色迁移。

### 文件夹上传批次授权服务

新增 commitFolder，将当前读取/编辑授权、同客户基础目录校验、既有全批次路径/元数据校验、目录与 READY 文档创建及批次审计放入同一 Serializable 事务。真实 SQL 验证 quotes/2026/quote.txt 创建两级目录和正确客户/上传人文档，整套 10 项 / 80 断言通过，API 类型检查通过。文件夹 multipart 外部入口、批次存储清理/不确定提交恢复及前端选择文件夹仍未接通，功能未完成。

### 文件夹 multipart 接收与失败清理

新增接收器，保留完整相对路径，调用已有目录清单校验重复路径/非法结构；传入文件数、单文件、批次总字节上限，失败等待所有存储任务并清理整批已完成文件，清理失败显式抛出。实际文件测试发现 data 监听提前消费流，已改为同一读取生成器统计字节；总量超限需销毁 parser 以结束管线，修正后 1 项 / 9 断言通过，覆盖内容一致、非法/重复路径和总量失败后目录为空。外部文件夹入口和恢复仍未完成。

### 文件夹上传 HTTP 入口

新增私有/公海 POST :companyId/folder，先授权，保留 multipart filename 相对路径，调用批次接收与 commitFolder。本地实现限制 200 文件、每文件 64 MiB、整批 256 MiB，未验证为 OKKI 上限。提交错误保留文件，尚无批次回执恢复。最小 Nest HTTP 测试服务替身验证两类路由、相对路径接收与响应，1 项 / 13 断言通过，API 类型检查通过。前端、批次恢复和真实身份尚未完成。

### 前端文件夹选择与批次提交

文档上传组件增加 webkitdirectory 文件夹选择，读取 webkitRelativePath 作为 multipart filename，显示文件数，检查 200 文件/256 MiB 批次与单文件 64 MiB 本地限制，复用权限变化刷新、取消和目录锁定。响应 documents 数量与所选文件一致并且每项有 id 才判成功。Biome 和应用类型检查通过。未执行真实浏览器文件夹选择，webkitdirectory 浏览器兼容、批次不确定提交恢复、空目录和 OKKI 大小规则仍未验证。

### 文件夹提交回执核对

folderReceipt 在 Serializable 查询事务内核对每个存储键的文档完整元数据、上传人、客户及从叶目录到基础目录的路径；全批匹配才返回 documents，缺项返回 null、路径不符或数据库错误抛出。文件夹控制器 commit 报错后尝试恢复回执，仍不删除不确定文件。实际 SQL 验证匹配回执等于批次结果、错误目录路径拒绝，整套 10 项 / 82 断言与 API 类型检查通过。进程重启后的持久恢复和真实提交断连仍需验收。

### 文件夹 HTTP、目录、磁盘与 SQL 联合验证

真实 Nest HTTP 向隔离数据库上传 folder/a.txt 和 folder/sub/b.txt，验证 201、两文档正确客户归属、正文与 SHA256/大小校验、两级目录及一次批次审计。整套 10 项 / 90 断言通过，服务器、目录、文件和测试数据清理。仍使用 session 测试注入；Better Auth、前端真实选择、失败批次持久恢复与业务部署继续未验证。

### 文件夹请求错误 HTTP 验证

文件夹控制器将已知路径、重复、结构冲突、multipart 和大小错误映射 400，未知存储故障继续抛出。真实 HTTP 服务替身测试重复路径返回 400、磁盘文件数保持原值，1 项 / 14 断言通过；API 类型检查通过。持久恢复、真实身份浏览器与部署仍待完成。

### 上传浏览器隔离夹具准备

确认腾讯 BSK 支持 upload 命令。新增真实上传 React 组件隔离页面，模拟本机 multipart 响应并延迟两秒，提供目录禁用状态与完成次数，未连接业务数据库；应用类型检查通过。服务器尚未启动、浏览器操作尚未执行，此阶段仅为后续验收夹具准备。

### 腾讯 BSK 单文件上传浏览器验收

隔离服务器 127.0.0.1:1718、BSK iauy，使用实际生产上传组件，通过 upload 命令选择专用文本文件。实际快照确认选中 1 文件后按钮启用；点击后目录切换及两个文件输入禁用、取消按钮出现；完成后次数 1、文件选择清空、上传禁用、目录恢复。服务为延迟模拟接口、无业务数据库，不证明真实身份与后端。BSK 会话停止 failed=[]，服务器 CtrlC 退出。取消和文件夹选择浏览器验收继续保留。

### 腾讯 BSK 取消上传浏览器验收

隔离响应延迟改 10 秒，BSK plci 实际选择文本、开始上传、点击取消。快照确认取消后目录与输入恢复，选中文件保留，显示上传中止/连接中断需刷新确认，完成次数 0。BSK 停止 failed=[]，服务器 CtrlC 退出。仅验证真实 React/fetch 的取消界面行为，模拟端无数据库，不能证明服务端事务未提交或孤立文件清理。文件夹和真实身份继续待验收。

### BSK 文件夹选择限制核对

隔离 BSK etgx：upload --file 目录返回本地拒绝访问；向 webkitdirectory 输入传两个实际文件时命令返回 file_names，但真实 DOM files 仍为空，上传按钮禁用、完成次数 0。因此 BSK 此命令未完成浏览器文件夹选择，不能标为验收通过；后续需原生目录选择或支持目录的工具。会话停止 failed=[]，服务器 CtrlC 退出。既有 HTTP/SQL 文件夹证据有效但不替代这一 UI 验收。

### 文件夹批次事务回滚验证

真实 SQL commitFolder 在创建 rollback/nested/file.txt 的目录和文档后，注入批次审计写入失败。验证文档 0、rollback 目录 0、批次回执 null，成功批次保持。整套 10 项 / 94 断言通过。此证明数据库原子回滚，不证明未提交磁盘文件的持久清理；浏览器原生目录选择和真实身份仍待完成。

### 已拒绝上传事务的文件清理

新增上传事务包装，回调内错误标记为明确未发出 commit 的拒绝异常；保留原 HttpException 状态。单文件/文件夹控制器遇此异常清理已接收文件，不做成功回执恢复；回调成功后 transaction 外部报错仍视为不确定并保留文件。SQL/控制器相关 13 项 / 108 断言和 API 类型检查通过。进程崩溃后文件清理仍未覆盖，专用拒绝文件清理测试需补。

### 拒绝上传的真实磁盘清理测试

控制器服务替身抛明确事务拒绝异常（403），分别接收实际单文件/文件夹 multipart，验证错误状态保留、临时磁盘目录为空，不调用回执方法。控制器整套 4 项 / 18 断言通过。此为实际磁盘和模拟拒绝，不证明业务权限撤销网络或进程崩溃恢复；这些继续保留。
### 用户确认：上传沿用客户编辑权限

用户明确选择客户文档上传沿用客户编辑权限。单文件与文件夹上传均使用客户读取范围与编辑范围的交集；公海上传使用公海客户的读取、编辑授权。此项为用户确定的产品规则，不作为已验证的 OKKI 权限行为证据。

本次复核现有上传服务在授权及提交时调用 update 权限检查。客户文档权限、上传控制器和文档控制器的 15 项测试、134 条断言通过，API 类型检查通过。整体客户模块复刻、真实业务环境部署和完整验收仍未完成。

客户列表批量关注/导出同步锁：新增共享ref锁，点击事件发出mutation前锁定，阻止同次渲染连续点击两个操作产生并行请求；状态pending覆盖关注后的列表失效刷新，finally释放。关注完成只清除原筛选selectionKey的选择，不清空请求期间新筛选产生的选择。静态应用类型及Biome通过，真实列表连续点击和刷新期间浏览器行为尚未验收。200条以上仍禁用批量动作，不能当作OKKI大批量支持完成，未改变服务限额或拆批语义。

客户导出字段首批扩展：exportSelected 接受可选 columns，仅允许 13 个明确文本字段，拒绝空字段列表、重复字段和未支持字段，CSV 按字段传入顺序生成。默认保持 5 个基础字段；新增邮箱、城市、客户等级、客户来源、主营产品、语言、时区、描述。客户列表导出入口增加基础/扩展两种预设；读取及独立导出范围相交、全选拒绝部分越权和审计事务保持原流程。5 项/28 断言验证权限与序列化及字段校验，API/App 类型检查通过，生成 27 routers/315 procedures。未进行本批浏览器、真实 SQL 新字段验收；200 条限制、自定义逐字段 UI、关系/枚举/日期字段、其他导出格式及 OKKI 对照仍未完成，不能宣称完整导出已对齐。

导出逐字段配置：替换两预设菜单为生产 CustomerExportOptions 弹窗，默认勾选基础 5 字段，可逐项勾选 13 字段或全选；按显示顺序导出，空字段选择禁用提交。弹窗显示所选客户数，使用共享 Checkbox/Field/Dialog scrollable。导出执行中锁定字段与关闭，组件和父组件均有请求锁；失败在弹窗内显示原始错误并保留勾选，成功开始下载后关闭。客户列表调用同一受权限保护接口并传明确 columns。App TypeScript 与两文件 Biome 通过。未完成本批浏览器验收；不宣称下载到磁盘已验证、全字段覆盖、200 条以上或其他格式已完成。

腾讯 BSK zuwb 隔离生产导出弹窗验收：取消默认 5 勾选后空选择禁用提交；先选择城市再选择邮箱，执行回调记录唯一一次 [email,city]，符合界面显示顺序。1500ms 执行期间所有复选框、全选、取消和导出按钮禁用；完成模拟失败后显示原始错误、邮箱/城市勾选保留、可再次提交。证据 .scratch/customer-export-{empty,working,failed,call}-zuwb.txt。夹具 database=none、未调用真实导出 API，不证明 SQL 新字段读取、真实文件落盘、成功关闭、重复点击或重试成功；这些仍需进一步验收。BSK stop failed=[]，隔离服务 53260 已停止。新增两份夹具 Biome/App 类型检查通过。

扩展字段真实 SQL 验收：customer-export.integration.spec.ts 创建独立 actor/权限/客户于专用 127.0.0.1:55441/crm_access_control_20261006，生产 CustomerExportService 读取新增 8 字段并以请求列顺序输出，完整 CSV 精确断言涵盖中文来源、含逗号主营产品、多行描述和公式防护。混入无导出范围客户且选择 email 时整批拒绝，不增加成功审计；撤销导出、审计不可用仍拒绝。1 项/16 断言通过，日志 .scratch/customer-export-fields-sql.log；最终确认用户/客户/审计均为 0，外层事务回滚。服务事务适配到外层 tx，不证明独立并发提交或 Better Auth HTTP；未连接业务库、未真实浏览器下载。

大批量所选导出：exportSelected ids 上限从 200 提至 1000，仍检查唯一 ID、当前逐记录读取/导出相交和成功审计。客户列表分离 overExportLimit 与 overBatchLimit：201–1000 条允许导出，修改类操作仍限 200；提示明确两种上限。跨页 selectionIds 入口沿用现有过滤和读范围。201 条 SQL 初次验收通过；随后 1000 条边界测试验证 count、CSV 行数、逆序选择首行，混入越权客户使用 999+1 而非超限 1001，以实际覆盖权限拒绝。最终日志 .scratch/customer-export-limit-sql.log，1 项/22 断言通过；单元 5 项/29 断言覆盖 1000 接受、1001 拒绝。API/App 类型及生成通过。1000 是本项目当前同步导出上限，未声称等于 OKKI 限制；更大规模任务、全筛选导出、完整关系字段和浏览器跨页真实下载仍未完成。测试数据事务回滚，无业务库迁移。

导出关系与时间字段：新增客户阶段/业务类型名称、客户星级、创建时间和更新时间共 5 字段，生产弹窗扩展至 18 项。服务选择关联 name，序列化为文本，不返回关联 ID；星级文本，时间 ISO UTC 且标题明确 UTC，不推断为 OKKI 本地时区。真实 SQL 新建阶段/业务类型及固定日期客户，精确断言中文关联名称、星级4、两个 UTC 日期，输出不含 actor/关联 ID；整体 1 项/26 断言通过，原 1000 条及越权检查包含在内。新增关联 fixture 最终 count=0 验证回滚。单元 5 项/29 断言，API/App 类型、Biome和生成通过。新增字段未浏览器验收；购买意向/年度采购额/客户类型、联系人、分组/标签及其私有范围、负责人信息等仍未补齐，不能称为全字段完成。

导出枚举字段：生产字段扩展至 21 项，新增购买意向、年度采购额、客户类型可读中文名称。将既有前端采购额/意向 options 与类型守卫移至 packages/db/customer-field-options，前端保持原接口 re-export，导出复用相同 options。未新增或改变数据库枚举。SQL 精确验证 UNKNOWN→未知、NONE→无采购额、CUSTOMER→客户，另一实际客户两个 nullable 值输出空字符串、LEAD→潜在客户；1 项/27 断言通过，日志 customer-export-enums-sql.log。API 全部单元 597 项/4322 断言通过，API/App/db 类型通过。测试均隔离，业务迁移和部署未发生。本项目 customerType 枚举仍未证明等同 OKKI 自定义客户类型；导出 UI 新增3字段未浏览器验收，联系人/私有标签分组/负责人等字段和完整格式仍未完成。

导出分类字段：新增客户分组、公司标签、我的标签三列，生产弹窗共 24 项。分组当前为共享配置，按名称排序以单元格内换行连接；标签复用 customerTagReadScope(userId)，只含 COMPANY/owner=null 与当前用户 PRIVATE，分列输出。SQL 在同一实际客户挂接公司、本人及其他成员私有标签，精确 CSV 只含前两种、明确断言其他成员名称不出现；两个分组逆序插入仍输出 A/B。1 项/31 断言通过，最终标签/分组均回滚0，日志 customer-export-tags-sql.log。尝试创建带 owner 的 COMPANY 标签被既有 DB check 拒绝，已移除此无效 fixture，未修改约束。单元5项/29断言、API/App类型及生成通过。分组路径/同名分组消歧、联系人/负责人等字段、24字段UI浏览器验收仍未完成；不宣称OKKI所有个人分类模型一致。

导出负责人/主要联系人：新增负责人姓名、主要联系人姓名/邮箱/电话，生产可选字段共 28 项。负责人仅输出既有客户列表可见的 name，不导出账号邮箱或ID。选择 primaryContact 字段时，额外 assert contact.read/export 并按当前两个范围相交查询；任何实际主要联系人不在范围内则整批拒绝，不静默返回部分个人信息。无需联系人字段的默认导出不查询联系人或要求 contact 权限。弹窗说明新增权限条件。SQL 实际验证缺 contact grant 拒绝、read all/export own 时姓名/邮箱/电话及负责人输出、电话公式防护、联系人 owner移出own后拒绝且审计仅增加成功一次；整个 1项/38断言通过，日志 customer-export-contacts-sql.log。单元5项/29断言及API/App类型、生成通过。未声明该联系人授权模型与OKKI实际行为相同；业务库未更改。全部联系人明细/导出语言与时区配置/大规模任务/28字段新UI浏览器等仍未完成。

导出语言：exportSelected 新增可选 zh/en language，未提供保持中文；客户列表传当前界面语言。28字段标题支持英文，购买意向/采购额复用共享 options(language)，客户类型选择对应名称；用户录入名称、关联名称、标签内容保持原文。日期继续明确 UTC。真实 SQL 精确验证英文表头 Unknown/No purchases/Customer，同时保留中文阶段/标签；整体1项/39断言通过，日志customer-export-language-sql.log。单元5项/31断言验证不支持语言拒绝、英文标题保留中文原始名称，API/App类型及生成通过。未对OKKI导出语言行为作1:1声明；新语言浏览器下载、格式/时区偏好、超过1000条导出等仍未完成，未部署。

导出分组路径：按现有最多根+两级子分组查询祖先，customerGroups列改为根 / 子 / 孙路径，多个成员路径排序并以单元格换行连接。校验祖先匹配、缺失、重复ID循环及超过三层，拒绝输出不完整路径；仅明确请求分组列时执行完整路径校验，基础导出不被异常分组路径阻断。SQL实际把A挂B下，验证同一客户导出 B 与 B / A；整体1项/40断言通过，日志customer-export-group-paths-sql.log。新增6个树边界断言，相关单元6项/37断言，API/App类型和Biome通过。未证明OKKI路径分隔符一致；名称含分隔符时的机器可逆格式、同父同名分组、完整下载与其他格式仍未完成。未修改业务分组。

导出联系人权限界面：生产 CustomerExportOptions 接收当前 contact.read/export 能力；无此能力禁用未勾选的联系人字段，全选改为全部可导出字段，只选择允许字段。权限变化后若仍有已选联系人字段，保留可取消勾选，显示说明并禁止提交；全选可重新移除无权限项。后端逐记录检查保持独立。腾讯BSK xvzw 无联系人权限夹具实际验证三字段禁用、全选其余25字段、唯一回调 columns 不含 primaryContact。证据customer-export-contact-disabled/permitted-all/permitted-call-xvzw.txt，database=none，不证明实际API下载或动态撤权。App类型与Biome通过；会话stop failed=[]、服务38437停止。整体剩余工作仍在进行。

2026-10-10 腾讯BSK iapu 只读复核：从工作台客户导航进入实际客户列表，等待加载完成；仅临时勾选一条客户以查看批量工具栏，看到邮件/标签/字段/跟进/分组/共享等与更多按钮，但本轮更多与新建旁下拉检查未出现导出配置。不能推断入口缺失原因或OKKI格式/字段/数量上限；本项目同步1000条、28列、中英文CSV属于已实现能力，仍非双方行为一致证据。结束前按当前 checked复选框取消选择，停止会话failed=[]，未点击真实导出、业务更新或发送按钮。导出对照继续未验证。

2026-10-10 腾讯 BSK ihuv 只读复核找到企业管理 → 数据管理 → 客户导出独立页面。离开此前未保存的规则编辑页时选择“离开”，未点击保存。客户导出页面有筛选客户区（分词/前缀、跟进人、客群、标签任一/全部/不包含全部、关注、疑似重复、阶段、创建/跟进/日程/资料更新等日期、国家、类型、来源、采购额/意向、公海流转等）以及导出任务列表，列为任务名称、导出客户数、操作人、导出时间、任务状态。证据 .scratch/okki-customer-export-management-ihuv.txt。未点击筛选或触发真实导出，未验证字段选择、格式、数量上限、完成下载和取消行为。纠正上一轮“导出对照未找到入口”：实际存在独立管理页面，当前本项目列表同步 CSV 不足以构成1:1；后续需补齐授权范围内筛选导出、持久任务列表、后台执行/失败恢复及完成文件下载，并继续核实 OKKI 操作行为。会话停止 failed=[]，未改变业务记录。

2026-10-10 后台导出存储基础：增加 CustomerExportJob 与 CustomerExportJobItem、迁移 20261010040000_customer_export_jobs。任务保存创建人、请求幂等键/输入哈希、配置、名称、数量、状态、执行租约/次数、完成文件键/哈希/字节数、失败码；客户快照单独保存顺序与去重ID，不绑定客户外键，后续执行及下载必须重新授权。数据库 CHECK 约束拒绝无租约 RUNNING、无完整文件信息 COMPLETED、无失败码 FAILED、非法路径/大小和错误配置；唯一键限制重复请求/顺序/客户。Prisma validate/generate、数据库包类型检查通过。customer-export-job-schema.integration.spec.ts 在专用55441数据库临时schema内执行实际迁移，验证13个拒绝场景、合法运行/完成、任务删除级联快照及整事务回滚后用户和临时schema均不存在，1项17断言通过。只生成客户端，未部署业务迁移、未启动后台任务。当前仅存储基础，创建/幂等重试接口、筛选快照、授权复核、租约抢占与恢复、结果文件安全发布/清理/下载、管理页面仍待实现，不能标记导出任务完整或1:1。

2026-10-10 导出任务接口首批：CustomerExportJobsService/Router 注册到 CompaniesModule，提供 start/history/job/cancel；生成 28 routers / 319 procedures。start 严格解析并按输入顺序保存客户快照，默认列/语言归一后SHA256校验同创建人的请求编号；同请求同内容返回原任务，不同内容拒绝。创建在 Serializable 事务中分1000条检查客户read/export交集、写快照及队列审计；联系人列额外要求contact read/export。请求最多100000个ID是本项目运行保护，不是已证实OKKI数量上限。history/job仅创建人且当前有company read/export能访问元数据，不返回客户ID/配置/文件键；cancel要求当前有效成员及任务所有权，允许撤销export后取消QUEUED/RUNNING，清租约并同事务审计，重复取消无重复审计。P2002/P2034限一次重试。迁移仅应用专用127.0.0.1:55441/crm_access_control_20261006，91项；未迁移业务库。真实SQL服务验证1项22断言通过，覆盖顺序、幂等、冲突、范围拒绝、联系人授权、所有权、撤权后取消及旧租约更新失败，外层事务回滚用户/任务/审计均0。该测试复用外层tx，不证明独立事务/并发请求/HTTP鉴权或提交失败恢复。后台执行、筛选快照、文件发布/清理/下载和管理页面尚未完成，未运行业务服务器。

2026-10-10 独立事务与并发补证：customer-export-jobs-concurrency.integration.spec.ts 在专用55441数据库提交独立测试用户/权限/客户夹具，两个实际 Serializable 事务在 company.count 后设置屏障，确保双方都未读到既有任务再同时创建。实际产生请求唯一键冲突，由生产服务一次重试处理，两调用返回同ID，仅1任务/1快照/1队列审计。使用真实事务仅注入 accessAudit.create 错误，创建任务及快照回滚；取消注入错误后任务保持QUEUED且无取消审计，正常取消变CANCELED。1项18断言通过。初次基线访问策略enabled=false使前置断言失败，未创建夹具；修正为仅在隔离库临时启用并finally恢复原enabled。测试finally实际删除任务、审计、客户、权限角色/成员和用户，末尾验证用户/客户/任务/审计为0、策略enabled恢复。覆盖独立提交和双请求并发，仍不覆盖HTTP登录鉴权、未知提交结果、多实例执行者/文件发布与完整浏览器流程。Biome及API类型检查通过。业务库/服务器未操作。

2026-10-10 导出租约协调：新增 CustomerExportLeaseService 并注册DI（无自动定时执行），内部 claim/renew/fail；claim 对QUEUED或到期RUNNING使用数据库条件更新，60秒租约、UUID令牌、原子增加尝试次数，最多3次，到期耗尽改FAILED/RETRY_LIMIT。有效租约才能续期/失败，失败码限定集合，状态写入和claim/failed审计同事务；旧令牌、已取消/结束、到期租约均拒绝写入。扩展实际独立事务并发测试：两claim仅1成功，边界到期不能renew，可重抢并替换令牌，旧令牌不能fail，三次耗尽仅1失败审计，取消后renew/fail/claim均拒绝。注入claim/fail审计失败分别回滚为QUEUED attempts0及原RUNNING。最新整体1项38断言通过，Biome/API类型检查通过，夹具和隔离库策略恢复。60秒/3次是本项目执行策略，未证明OKKI对应值；此服务仅协调状态，未验证最终文件发布、有效租约完成CAS、最终权限复核、超时进程文件清理和后台调度，业务服务器未启动。

2026-10-10 导出结果存储：customer-export-storage.ts 使用现有经过验证的私有UUID文件存储，按最多1000条CSV批次流式写入.partial，完整计数匹配且流结束后sync/rename发布；仅第一批保留BOM/表头，后续要求完全相同表头并保留实际行转义。新增可选 CUSTOMER_EXPORT_STORAGE_DIR，根.env.example说明及API optional string声明；未配置返回null，后续执行/下载据此关闭。固定256MiB文件保护与100000行输入保护是本项目运行策略，非OKKI对照结论。实际临时磁盘测试2项12断言通过，精确对比中文/引号/嵌入换行/公式CSV，校验同大小篡改及路径穿越拒绝，缺批/字段变化/数量不符/取消均不留文件，临时目录已清理；Biome/API类型检查通过。读取当前使用受限整文件buffer，最终HTTP流式下载仍需实现；文件完成元数据还未接入任务完成CAS/权限复核，未声明结果发布数据库事务已经完成，未改业务配置或启动任务。

2026-10-10 实际导出来源快照：完成权限复核前发现仅查当前primaryContactId不足以保护已生成文件中的历史联系人，先增加迁移20261010050000_customer_export_render_sources，JobItem保存renderedAttempt/primaryContactId，未渲染不能带联系人，渲染轮次必须正数。CustomerExportService增加内部render，返回同一授权/生成事务实际使用的客户和联系人来源；selected移除sources保持公开返回结构。租约服务recordBatch严格解析1..1000项、唯一ordinal、有效租约，先条件更新租约锁任务行，使用一次参数化SQL按jobId/ordinal/companyId准确写入轮次及来源，数量不匹配整事务回滚。完成和下载未来必须依据实际来源及当前轮次授权，不能依据当前客户联系人替代。专用55441迁移92项，仅新增该项。真实SQL导出1项42断言（含实际联系人来源与公开结果无sources），独立事务并发1项43断言（含错令牌、错客户、来源持久化、取消后拒绝）通过；相关单元6项37断言、Prisma validate/generate、数据库/API类型与Biome通过。仍未实现最终complete CAS、下载授权和执行器连接，尚不证明联系人撤权后完整下载行为；未改业务库/启动服务。

2026-10-10 导出完成/下载服务：新增 snapshot-access，严格验证配置、总数、顺序完整性、每条renderedAttempt等于当前attempts，并按实际公司ID及历史primaryContactId分页检查当前read/export交集、成员及停用状态，不以客户当前联系人替代。ArtifactService.complete先实际磁盘大小/哈希校验，在Serializable事务最终复核、有效令牌及expiry CAS后原子写COMPLETED/文件元数据/清租约/完成审计；不完整或撤权拒绝，旧令牌/已完成返回false。download先授权，再生成哈希校验的临时文件快照，发送前再次授权并对比结果元数据，以64KiB流式发送，未依赖256MiB整buffer读取。注册HTTP GET api/customer-exports/:jobId/download，BetterAuth Session检查、严格任务ID、可选目录缺失503、private no-store、断开Abort和监听清理。真实SQL+临时磁盘1项20断言通过：未渲染完成拒绝、联系人更换后历史联系人撤权阻止完成与下载、合法完成仅1审计/清租约、有效下载CSV精确一致、停用账号/客户失权/同长度篡改阻止consume；外层SQL回滚与临时目录清理。Biome/API类型检查通过。该测试使用外层事务适配，不证明独立提交/完整HTTP登录鉴权、真实断开或执行器连接；最终服务已实现但后台调用/管理页面/未知提交文件恢复清理仍未完成，业务服务器未启动。

2026-10-10 导出执行器连接：新增Runner并注册DI，无自动定时任务。run在配置目录缺失时SKIPPED；claim后按1000条顺序读取快照、renew、实际render客户/联系人与batch审计、recordBatch来源，再流式写文件并最终complete。20秒非重叠heartbeat支持长执行，失权/续租错误中止流；完成校验前停止并等待heartbeat，避免自身事务冲突。租约丢失或complete明确false时仅确认无DB结果引用后删除本次文件；complete结果异常且已有文件则返回UNCONFIRMED并保留，不因未知提交误删。生成前权限错误转ACCESS_DENIED，无有效租约不能改任务；运行中取消返回SKIPPED保留CANCELED。独立SQL+磁盘整体验证1项59断言通过：1001条反序客户两批CSV精确一致、1001来源同轮、2批审计、完成重复执行不多文件、目录缺失不执行、实际COMPLETED后注入确认丢失保留文件、render期间真实取消不留partial、不再把取消标FAILED、排队后撤权明确失败。夹具用户/客户/任务/审计/磁盘清理、策略enabled恢复；600项API单元4346断言146文件全通过(.scratch/customer-export-runner-unit.log)，API类型/Biome通过。真实HTTP登录鉴权、心跳20秒定时/慢盘/多实例后台、未知提交未完成的后续自动对账、定时调度、筛选导出和管理页面仍未完成；未启动业务服务。

2026-10-10 自动导出队列：新增QueueService并注册DI，配置存储目录且CUSTOMER_EXPORT_QUEUE_ENABLED不为false时启动；测试环境不自动启动。bootstrap防重复，启动即扫描并每30秒继续；tick单pending防重入，按createdAt/id取最多5个QUEUED或租约到期RUNNING，依次调用Runner。单任务失败不阻断后续，查询失败记录有限字段日志后下轮可继续。shutdown停止timer、等待当前job、停止剩余候选。新增根.env.example与API optional string开关，false暂停处理不删除任务/结果。单元2项10断言实际控制阻塞promise验证非重叠、关闭等待且不执行第二任务、失败恢复、无目录零查询。扩展独立SQL/文件联测至1项63断言：仅测试用户范围包装生产队列查询，排队任务完成、过期RUNNING重抢至attempts2并完成，结果文件4个、全部测试夹具/磁盘清理与策略恢复；Biome/API类型检查通过。真实30秒定时、多进程调度、HTTP登录下载/断开、未知未提交结果后续自动对账、完整筛选管理页面仍未完成；未启动或重启业务服务，未配置业务导出目录。

2026-10-10 导出任务管理页面：新增 companies/export 登录页、CustomerExportTasks 和共享纯视图 CustomerExportTaskList，客户模块导航在company read/export同时具备时显示入口。history每5秒刷新/25条分页，显示名称/数量/本人操作人/创建及完成时间/状态/失败原因，仅QUEUED/RUNNING可取消、仅COMPLETED可下载；取消/download共用即时ref锁防重复，错误保留提示。下载走同源受保护API、credentials/no-store、严格CSV响应格式、Blob附件保存后回收URL。新增权限保护 capabilities 查询，只返回storageConfigured/processingEnabled；未配置或暂停显示区别说明，capabilities查询失败禁用下载。共享UI、无className覆盖、无useEffect。生成28routers320procedures，API/App类型通过，队列/文件单元4项22断言通过。腾讯BSK qssx 在6937 database=none生产纯视图夹具验证下载初始禁用、排队取消变CANCELED且按钮消失、能力恢复后completed下载回调仅1次；证据customer-export-tasks-disabled/actions-qssx.txt，会话stop failed=[]，服务21459停止。夹具初用Date与实际RouterOutputs字符串类型不符，修正ISO字符串后App类型通过，日期值和展示不变。浏览器只验证纯列表回调，不证明真实网络下载、完整页面capabilities提示或登录鉴权；尚未连接UI任务提交、OKKI完整筛选区及超过1000条选择入口，不能把页面入口视为整体完成。业务服务器未操作。

2026-10-10 列表后台提交入口：CustomerExportOptions增加queued模式，复用字段和联系人权限判断，显示后台导出/提交任务/提交中及状态说明；CompaniesTable新增后台导出按钮、fresh capabilities预检、共享directBulkLock、start接口及成功后管理页链接。处理与其他批量操作互斥，目录不可用/暂停/权限读取失败时禁用。同步CSV仍保持现有行为。新增customer-export-request，按账号及有序ids/columns/language的SHA256保存未确认requestId/name，不存客户ID/内容；支持Web Locks按同键协调、未知结果不清除、明确成功按同requestId清除，重载可复用，旧确认不能清除新请求。成功提交后本地确认/cache更新失败仅显示“任务已提交”警告并关闭，不转为可重复的新提交。单元1项7断言验证账号/内容隔离、哈希存储不含客户ID、复用及旧确认保护；App类型/Biome通过。腾讯BSK jmgh 6597 database=none生产弹窗+实际浏览器请求助手夹具验证1500ms提交期间字段/取消/提交禁用、首个错误保留选择、重试两个callback相同UUID、确认后弹窗关闭；证据customer-export-queued-working/retry-jmgh.txt；会话stop failed=[]，服务95197停止。夹具无真实HTTP/SQL，未证明完整登录提交；不支持Web Locks环境跨标签竞争、存储记录损坏恢复、未知任务管理查询、100000条筛选选择与完整OKKI筛选页仍待补齐。既有跨页选择上限尚待核对，后台接口可100000条不等于UI已覆盖该数量。未配置业务目录或启动服务。

2026-10-10 筛选后台导出服务与隔离SQL验证：新增严格筛选预览和任务提交接口，复用列表筛选、个人范围、保存客群与最近联系条件，取客户读取/导出权限交集。Serializable事务内核对expectedCount、按ID分批1000冻结最多100000条，配置保存筛选，重试同请求返回已有快照；渲染显式传columns/language避免筛选配置进入CSV严格契约。生成28routers322procedures，既有API类型检查通过。独立事务SQL/磁盘验收扩展为1项75断言，验证1001条跨批次冻结、读取全部但导出本人范围、数量变化拒绝、后来新增客户不扩展旧任务、不同内容请求号冲突、空结果及无效客群拒绝；连同原并发、撤权、队列、未知完成回执测试通过，清理恢复通过。筛选提交界面尚未接通，保存客群成功路径、完整OKKI筛选/格式及真实登录验收仍未完成。业务服务器与业务数据库未操作。

2026-10-10 筛选导出界面接通：客户列表增加当前筛选范围的导出数量预览和后台字段选择，剔除分页/排序参数，提交startFiltered；权限、后台能力与100000条上限限制按钮，未知响应保留请求。请求助手对筛选内容哈希不包含变化的数量，但持久保存首次expectedCount，重试复用原确认数量和UUID；明确CONFLICT清理匹配请求并刷新预览，成功后的本地确认失败仅提示已提交。新增11断言助手测试通过，App类型和Biome通过。尚未完成真实登录/网络浏览器筛选导出验收；入口位于列表而非OKKI专用管理筛选区，完整OKKI筛选与界面结构仍待补齐，不声明1:1完成。

2026-10-10 筛选导出真实文件与客群验收：独立SQL/私有磁盘测试扩展至1项84断言。1001条筛选任务执行COMPLETED，受保护artifact服务下载流逐字比对ID升序CSV，后来新增/无导出权客户未进入文件。真实保存CN客群仅2条，提交冻结正确ID；修改客群为US后预览0、同请求仍返回原任务，执行原快照COMPLETED。夹具客群显式清理，数据库与私有文件清理通过。筛选提交开始/结束同步父列表directBulkLock和pending状态，避免与列表批量操作同时发起；App类型及Biome通过。尚未覆盖真实BetterAuth浏览器筛选提交、专用OKKI管理布局和完整筛选，目标保持未完成。

2026-10-10 客户导出专页筛选区：CustomerExportWorkspace把客户搜索、国家地区、团队/本人/关注范围、本人保存客群、数量预览/字段选择/后台提交与任务列表放在同一导出页面，替换原仅任务列表。草稿条件需应用后才进入提交，重置恢复默认范围；提交期间筛选及重置禁用，账号/已应用条件key隔离提交组件。使用共享Field/Input/Select/Button，无样式覆盖、无useEffect；仅具读取与导出权限时显示筛选，保存客群查询失败显示错误且禁用客群控件。Biome和App类型通过。专页渲染与真实登录提交尚未浏览器验收，仅有基础4项筛选，不等同于OKKI完整专页（星级、复杂标签、日期、公海历史、来源详情等继续待补），未修改业务环境。

2026-10-10 创建日期导出范围：严格导出筛选契约增加createdAt.from/before UTC时刻，只允许有效ISOdatetime、起点早于终点；按实际时间戳比较，避免小数秒字符串排序误判。查询实际使用createdAt gte/lt并与列表、客群和读取/导出范围相交。专页用本地日期控件，开始日当地零点、结束日下一个当地零点转换UTC，结束日含当天；以setDate推进日历日避免DST固定24小时误差，重置清空日期。独立SQL测试88断言通过，验证起点包含/终点排除、冻结正确ID、倒置拒绝和小数秒有效；API/App类型及Biome通过。此为本项目明确本地日期语义，未验证OKKI实际时区；资料更新时间可能不同于updatedAt，未直接映射。浏览器日期输入、真实登录与完整OKKI筛选仍待验证。

2026-10-10 腾讯BSK再次只读核对导出筛选：howm通过企业管理现有菜单进入客户导出，点击创建时间输入后实际出现双月日期范围日历（2026年10/11月、周一开头、前后月/年按钮），证据okki-export-date-calendar-howm.txt；未提交筛选、未建立导出任务，具体端点/时区仍未验证。星级控件实际为多选checkbox，0星至5星，证据okki-export-star-options-howm.txt；本项目customerStarRating现有合法1..5或null，OKKI0星是否对应未评级尚未验证，不能只加1..5单选就标星级一致。资料更新、最近跟进、下次日程、公海进出是不同日期控件，需分源查询。会话已停止，业务环境未操作。

2026-10-10 双月范围日期组件落地及腾讯BSK验收：共享UI新增DateRangePicker，复用Calendar/Popover/Button和本地day格式，双月、周一开始、年月选择、范围/同日、清空/完成、disabled；客户导出专页改用该组件，保留本地开始零点/结束次日零点UTC转换。UI/App类型通过。隔离3078数据库none，BSK ygum实际验证清空为空范围、首次点10月8日为同日范围、再点10月10日得到8日至10日、完成关闭并显示范围、禁用后触发按钮disabled；证据customer-date-range-cleared/first/selected/disabled-ygum.txt。会话停止failed=[]，服务81454 CtrlC停止，无业务环境访问。只验证真实共享组件交互，不证明专页登录和API联动；OKKI时区/端点与截图级布局仍未证明一致。

2026-10-10 星级多选导出：筛选契约新增starRatings整数1..5唯一最多5项及includeUnrated布尔，SQL按已选星级in或未评级null组合，再与日期/客群/客户读取导出范围相交；无选择明确不限。专页共享Checkbox/Field实现1..5多选和明确未评级项，应用/重置沿用筛选草稿及提交锁。未把OKKI0星悄悄等同null，0值契约拒绝，0星参考语义继续待证。独立SQL95断言通过，验证1/5星2条、未评级1000条、1星加未评级1001条、日期交集为空、任务冻结正确2条、重复/0评级拒绝，实际权限范围仍排除无导出客户；数据及文件清理通过。浏览器星级控件与OKKI0星映射仍未验证。

2026-10-10 多标签组合导出：tagMatch严格契约any/all/not_all、1..100唯一ID。先核对每个标签属于公司标签或当前用户个人标签，缺失/不可读直接拒绝；随后按OR、AND、NOT(AND)形成客户范围，保留每项标签读取约束和客户读取/导出交集。导出专页显示合法标签checkbox及三种模式，未选择标签不限制；模式可先于选择设置，清空最后一标签保留模式，重置回any，个人项明确标注。真实隔离SQL102断言通过，any2/all1/not_all1001、他人私有标签拒绝、all任务冻结一条、空ID和重复拒绝；公司/标签夹具清理通过。生成322procedures。标签浏览器操作、OKKI not_all实际结果语义仍未实测，不声明完全一致；业务环境未操作。

2026-10-10 导出专页配置筛选：新增跟进人、客户分组、阶段、来源Select，复用users.list及公司读权限的分组/阶段/来源选项；来源以现有leadSource名称查询，其他以ID查询，配置请求失败显示错误并禁用控件，不扩大后台授权。独立SQL108断言通过，创建专用阶段/分组、来源，四条件相交预览一条并冻结正确ID；未分组/未阶段1001条、未分配负责人因导出本人范围0条、不存在来源0条，清理额外阶段/分组通过。UI/App类型及Biome通过。还不是OKKI跟进人多选/部门选择；历史删除来源、同名保留字、分组层级含子组语义、完整页面浏览器验收仍待补齐，业务环境未操作。

2026-10-10 跟进人多选：导出契约新增唯一ownerIds最多100和includeUnassignedOwner，SQL以负责人集合或null形成OR并与既有客户读取/导出、阶段等相交；旧owner单项仍兼容列表请求。专页替换单项负责人选择为多选Checkbox及未分配项，无选择不限，沿用提交锁和重置。真实隔离SQL112断言通过，选本人+不存在人员1002、其他人员+未分配0（本人导出范围仍阻止）、本人与未分配叠加阶段仅1条、重复人员拒绝。API/App类型通过。当前人员选择直接列表，尚未OKKI搜索弹层/部门选择/多负责人关系；不视为完整1:1，业务环境未操作。

2026-10-10 跟进人和标签搜索多选弹层：共享UI新增FilterMultiSelect，复用Command/Popover/Button内置checked勾选，不覆盖调用样式；按标签关键词搜索，保留跨搜索选择，数量上限禁用未选项，清空/完成，disabled fail closed。导出专页替换长人员与标签列表，保留跟进人未分配checkbox、标签模式和私人名称标识，最多100项与后台契约相同。UI/App类型通过。腾讯BSK eakt在4407数据库none真实组件夹具选择Alice、搜索Bob只显示Bob且Alice保留、选择Bob状态[a,b]、清空搜索后Carol因2项夹具上限disabled、清空后[]；证据customer-filter-multi-limit/cleared-eakt.txt，会话停止failed=[]，服务75093 CtrlC退出。只是共享组件验收，不证明专页真实查询/身份/提交或OKKI人员部门逻辑；部门及多负责人关系仍未完成。

2026-10-10 采购意向及年采购额导出：严格筛选契约新增唯一purchaseIntents/annualPurchaseBands，复用共享4意向与12采购额枚举，SQL各自in并与现有范围相交，未选择不限，不把null等同UNKNOWN/NONE。专页共享搜索多选复用已有字段中文/英文选项和类型守卫。真实隔离SQL118断言通过，高/低多选2、NONE1、意向采购额不相交0、低+超过500万美元提交冻结正确1条，重复/非法拒绝；数据清理通过。生成322procedures。OKKI参考页确有两项，双方具体枚举及缺失值/币种/边界是否相同仍待核对，浏览器只复用已验证共享控件，尚未专页真实登录验收。

2026-10-10 客户导出整页网络浏览器夹具：生产CustomerExportWorkspace+实际TRPCReactProvider/LanguageProvider接入本机10588模拟tRPC批量端点，数据库none，未注入业务session。腾讯BSK hswr验证搜索fixture-search/勾5星仅改草稿，接口previews仍初始q空；应用后实际query带q和starRatings[5]。弹窗联系人3项因无授权disabled；提交期间表单筛选控件disabled，首个模拟INTERNAL_SERVER_ERROR保留默认字段，第二次成功关闭并显示排队任务。服务器实收2请求，同UUID、同expectedCount、同filters，模拟任务1。证据customer-export-workspace-draft/applied/working/error/success-hswr.txt。发现并修正筛选入口误写所选客户、日期范围误写开始日期，专页h1移至筛选前，任务区独立h2；六文件Biome及App类型通过。会话停止failed=[]，服务83271 CtrlC停止。模拟端不证明实际BetterAuth、数据库任务幂等/队列/下载，本项目isolatedSQL证据独立有效，完整实身份专页仍未完成。

2026-10-10 真实密码会话及HTTP导出下载：新增隔离支持函数，实际BetterAuth signInEmail密码验证并取得签名session_token，最小Nest仅注册真实AuthModule/下载控制器/ArtifactService，未注入session、未启动业务模块或队列。真实HTTP无cookie401，实际会话200，CSV字节含BOM逐字及Content-Length准确、attachment文件名/no-store正确，篡改token401、撤销导出权限403、数据库删除session后仅token请求401。首次验证发现导出mime传text/csv带charset使邮件辅助正则回退octet-stream，前端严格格式拒绝；已改传纯text/csv并在导出控制器显式设置UTF8 Content-Type，保留nosniff/CSP。独立SQL/磁盘/HTTP130断言通过，真实账户/会话、服务器、目录、组织slug和权限状态清理恢复。登录使用实际auth API函数而非网络登录页；未证明全浏览器真实登录/提交/队列/下载，且本测试仅tokencookie不验证cookieCache的失效时序。参考BetterAuth session-management官方文档，业务服务器未操作。

2026-10-10 完整Cookie的导出会话撤销：真实密码登录返回session_token与session_data，扩展HTTP验收先带完整Cookie成功200，再删除数据库会话，复现旧接口仍200（缓存身份）；不能把前一轮仅token失效视为所有登录Cookie都安全。导出控制器现从实际请求headers调用auth.api.getSession disableCookieCache=true，校验非空和同用户/会话ID，再进入既有文件与权限复核；不改变全局登录缓存配置。独立SQL/磁盘/HTTP133断言通过，完整Cookie删除会话后401、仅token401、正常CSV与权限撤销保持正确。API类型检查通过。实际退出UI、过期时序及下载流中途撤权仍待验证，业务环境未操作。



### Authenticated export RPC verification (2026-10-10)

The isolated actual Nest/Better Auth/tRPC integration now covers anonymous denial, capabilities, filtered preview, submission, duplicate submission, history, detail and idempotent cancellation using a real login cookie and PostgreSQL. It exposed and fixed an AccessService mapping error: customerExportJobs mutations previously fell through to the generic company update requirement. Start/startFiltered now map to company export; queries and cancellation map to company read. Service checks still enforce creator and current scopes. The isolated integration passed 143 assertions and API TypeScript passed. This does not prove full browser authentication or OKKI parity. Customer document upload follows the user-confirmed customer edit permission.


### Export permission revocation HTTP verification (2026-10-10)

Using the same real cached login cookie, removing company export while retaining company read immediately rejects filtered submission and preview with FORBIDDEN and rejects artifact download with HTTP 403. A separate actual QUEUED job created before revocation can still be canceled by its creator over tRPC after revocation. This verifies cancellation of pending work, not merely repeating cancellation of an already canceled job. Full isolated integration passed 147 assertions with fixture cleanup. History/detail still require export in the service; this turn does not claim they remain available after revocation.


### Export task ownership HTTP verification (2026-10-10)

The isolated real authenticated tRPC/HTTP test creates another user and their actual QUEUED export job. The signed-in actor cannot retrieve or cancel it (NOT_FOUND), cannot download it (404), and cannot see it in their history. The foreign job remains QUEUED after those attempts. The helper deletes the foreign user and cascaded job in finally. Full integration passed 152 assertions. This covers task ownership at real HTTP boundaries, not cross-role OKKI behavior or a completed foreign artifact.


### Export filter UI: customer type and recent contact (2026-10-10)

CustomerExportWorkspace now exposes existing customerType and contactWindow filters using shared Select components, draft/apply state, pending locks and existing reset behavior. Customer type includes the existing five model values; recent contact offers unrestricted or last seven days. The backend already executes these through customerResolvedListFilterWhere and companyRecentContactWhere, including current readable activity/mail scope. An actual authenticated RPC/SQL preview verifies DISTRIBUTOR yields exactly the modified isolated customer and restores its original value. Integration passed 153 assertions; app TypeScript passed. The new controls have not yet been browser-verified, and recent-contact boundary/provider semantics remain unverified against OKKI.


### New export filter browser verification (2026-10-10)

BSK session hhws exercised the actual CustomerExportWorkspace against the isolated mock HTTP fixture on 127.0.0.1:8939. Selecting last-seven-days and DISTRIBUTOR changed draft controls without issuing a new preview. Apply issued both contactWindow=last7days and customerType=DISTRIBUTOR. Reset returned both controls to unrestricted and issued the initial filter object without either constraint. Evidence: .scratch/customer-export-new-filters-hhws.txt and .scratch/customer-export-new-filters-reset-hhws.txt, with fixture state observed directly. No submissions were made. Session stop returned failed=[] and fixture process 89600 terminated by Ctrl+C. This proves UI request wiring; it does not prove SQL/provider recent-contact semantics or OKKI equivalence.


### Export business type filter (2026-10-10)

CustomerExportWorkspace now loads customerSettings.businessTypeOptions under existing customer read/export access and exposes configured business types plus unrestricted/unassigned using the existing shared configured-filter controls. Loading and errors disable the control; draft/apply/reset/pending behavior is shared. BSK povz against isolated mock HTTP fixture 8066 selected the configured option and Apply issued businessType=business-one. Evidence .scratch/customer-export-business-type-povz.txt. Session stopped failed=[]; fixture 93958 terminated. Actual authenticated SQL/RPC preview with an isolated business type assigned to one of 1001 customers returns 1 for that type and 1000 for unassigned, then restores the customer and deletes the type. Integration passed 155 assertions; app TypeScript passed. OKKI type vocabulary and option visibility across roles remain unverified.


### OKKI export customer type correction (2026-10-10)

Read-only BSK xqql opened the actual OKKI customer-export Customer Type dropdown. It exposes configurable business categories (distributor, wholesaler, exporter, other, purchasing office, importer, raw material supplier, individual consumer and retailer in the observed menu), consistent with earlier customer-settings evidence; the visible list is not asserted complete. Evidence .scratch/okki-export-customer-types-xqql.txt. No option selection or filter/export submission occurred; session stopped failed=[]. Corrected CustomerExportWorkspace to label the configured businessType options Customer Type and removed the unrelated fixed LEAD/BUYER/etc selector from this parity page. The underlying fixed classification remains in existing APIs/data. App TypeScript and Biome passed. Earlier browser evidence for configured businessType request wiring still applies, but the corrected label has not yet been browser-verified. This supersedes earlier notes treating the fixed enum selector as the OKKI customer-type control.


### Export updated date range (2026-10-10)

Added optional updatedAt range to strict export filters using the same validated UTC range as createdAt. The filtered SQL scope uses inclusive from and exclusive before. CustomerExportWorkspace exposes a second shared DateRangePicker for locally interpreted inclusive-end updated dates, applies both date ranges through one localDateRange conversion and clears both on reset. Actual authenticated SQL/RPC test assigns one customer a fixed updated timestamp and verifies inclusion at the start bound and exclusion at an identical before bound, then restores it. Integration passed 157 assertions; API/app TypeScript and Biome passed; generated 28 routers/322 procedures. No migration needed. New date control remains browser-unverified; matching Company.updatedAt to all OKKI material-update event semantics remains unverified. Product selection remains a gap because free-text productInterest is not proven equivalent to OKKI main-product selections.


### Updated date filter submission snapshot (2026-10-10)

Actual authenticated tRPC submission using the updatedAt range freezes exactly one persisted item with the matching customer ID and ordinal 0. After changing that customer updatedAt outside the range, live preview returns zero; retry with the original request ID/content returns the original job instead of reselecting or creating another task. Creator cancellation succeeds. Isolated integration passed 161 assertions with outer fixture cleanup. This proves submission/idempotency for the new date filter, not worker execution for this particular date job or OKKI backend date semantics.


### Updated date range browser verification (2026-10-10)

BSK yksd exercised the actual workspace on isolated mock fixture 8066. The page now shows the corrected configured Customer Type control without the fixed enum selector. Updated Date Range calendar selection Oct 8 through Oct 10 leaves preview unchanged until Apply; Apply emits updatedAt.from=2026-10-07T16:00:00Z and before=2026-10-10T16:00:00Z, matching local UTC+8 midnight through exclusive Oct 11 midnight. Reset removes updatedAt from the preview request. Evidence .scratch/customer-export-updated-{calendar,selected,applied,reset}-yksd.txt and observed fixture /state. No job submissions; BSK stop failed=[]; fixture 72063 terminated. This covers UI conversion/wiring and corrected label, not OKKI timezone/event equivalence.


### Country name/code filter correction (2026-10-10)

Found a concrete mismatch between the export country input hint and shared backend query: the latter only compared country name. customerListFilterWhere now conjunctively matches either exact country name or countryCode, case insensitive, preserving keyword OR and all other filters. This shared correction also affects customer lists/saved segments and continent resolution. Actual authenticated export preview with a customer stored as country=China/countryCode=CN yields 1 for China and lowercase cn, and 0 for JP, with restoration in finally. Isolated integration passed 164 assertions including saved-segment country fixtures; API TypeScript/Biome passed. This does not map translated names or ISO3 to ISO2 or provide OKKI country dropdown parity. Suspected-duplicate filtering remains unresolved pending matching actual duplicate detection semantics.


### Searchable country options and canonical matching (2026-10-10)

Added customerCountryOptions from the existing sourced country dataset, with Chinese/English labels and searchable ISO2/ISO3/name keywords. Export workspace replaces free text with shared FilterMultiSelect limited to one country, clears to unrestricted and shares draft/apply/reset/pending behavior. Added customerCountryFilterValues to resolve known names/codes to dataset aliases (ISO2/ISO3/M49, dataset and Intl Chinese/English names); unknown input remains an exact fallback. The shared list filter matches those aliases against country and countryCode while retaining conjunctive scope. Authenticated SQL preview verifies China, cn, CHN, 156 and Chinese China each yields the one test customer; JP zero. Integration passed 167 assertions, DB/app TypeScript and Biome passed. New picker is not browser-verified yet; country vocabulary/ordering/selection cardinality remain unverified against OKKI. This supersedes the prior no-name-mapping limitation for known dataset aliases only.


### Country picker browser search correction (2026-10-10)

Actual BSK ifpg first exposed that CHN produced no options because shared FilterMultiSelect discarded custom search keywords. Added optional string-array keywords to shared options and passed them alongside the label to CommandItem; country option helper now provides that array. Rebuilt fixture and BSK jnkv verified CHN finds China, selecting China disables other options at the current maximum=1, Done then Apply issues country=CN. A mistaken intermediate Macau selection was deselected before selecting China; no submissions occurred. Evidence .scratch/customer-export-country-{search,selected,closed}-jnkv.txt and fixture state. Both BSK sessions stopped failed=[] and both isolated processes terminated. Shared UI/app type checks passed. Command search is fuzzy and can show other matches; OKKI country cardinality and vocabulary still require direct observation.


### OKKI country selection observation limitation (2026-10-10)

Read-only BSK lgrp opened customer export and scrolled to the actual country control. The screenshot .scratch/okki-country-lgrp.png confirms its visible select control; semantic click/keyboard did not expose an option panel, and filling the readonly combobox failed value verification. Snapshots .scratch/okki-country-{base,menu,open,scrolled,keyboard,search,enter}-lgrp.txt contain no usable country option/cardinality proof. Do not infer single-selection from this failure. The local maximum=1 remains a parity gap until the OKKI selection behavior is observed. No filter/export button was invoked; Escape then session stop returned failed=[]. Other implementation work remains available; this is not a goal-wide blocker.


### Customer type configuration persistence verification (2026-10-10)

Added isolated real PostgreSQL/service verification for configured customer types: an ordinary customer read/export role cannot save configuration; temporarily isolated settings manage/read grants permit creation. Options follow position ordering; rename preserves ID and increments version; stale update is rejected and does not overwrite the stored name. A type assigned to a real customer cannot be deleted and both reference/type remain intact; after unlinking, stale delete is rejected and current-version delete succeeds. Finally restores original role/reference and removes all created types, with zero-count cleanup assertion. Full isolated integration passed 180 assertions. This proves actual service/SQL configuration behavior, not full customer-settings authenticated HTTP or OKKI cross-role access/default vocabulary.


### Customer stage configuration persistence verification (2026-10-10)

Extended the isolated configuration verification to actual CustomerStagesService/PostgreSQL. Customer read/export only cannot create stages. With isolated settings management grants, sequential creates append positions; assigned stage rename preserves ID and increments version, and the real customer relation resolves the updated name. Stale update is rejected; deleting an assigned stage is rejected while preserving the customer reference. After unlinking, stale-version deletion remains rejected, current-version deletion succeeds. Finally restores both original configuration references/grants and deletes remaining stage/type fixtures, with zero-count assertions. Full integration passed 192 assertions and API TypeScript passed. This covers service/SQL stage configuration, not browser/authenticated customer-settings route or OKKI role behavior.


### Customer group hierarchy persistence verification (2026-10-10)

Actual CustomerGroupsService/PostgreSQL checks now create a root, child and grandchild; fourth-level creation is rejected. Reparenting the root under its child is rejected and persisted root parent remains null. Case-insensitive duplicate sibling name is rejected. A parent with children cannot be deleted; deleting grandchild, child and root in that order succeeds. Finally removes any remaining isolated tree references before deleting fixtures and asserts zero created groups. Full integration passed 202 assertions and API TypeScript passed. This proves persisted hierarchy guards, not OKKI authorization, subtree move concurrency or authenticated settings UI.


### Revoked cached session export RPC correction (2026-10-10)

Actual HTTP reproduction proved that after deleting the real authenticated server session, a full cached Better Auth cookie still resolved customerExportJobs.capabilities successfully. AuthMiddleware now revalidates only customerExportJobs procedures via auth.api.getSession(disableCookieCache=true), requiring matching current user/session identity. The existing download controller already uses the same approach; global cookie-cache settings remain unchanged. Actual HTTP tests now verify revoked full-cookie submission/history/cancel/capabilities return UNAUTHORIZED, no revoked-session task is persisted, and both cached/token download cookies return 401. Full isolated integration passed 207 assertions; API TypeScript/Biome passed. This does not claim instant revocation for other routers. Latest-follow-up depends on configured follow-up events and unsupported provider facts; next-schedule semantics/visibility still need parity evidence rather than substituting arbitrary activity dates.


### Customer source configuration persistence verification (2026-10-10)

Actual CustomerSourcesService/PostgreSQL checks verify target-specific options (CUSTOMER included, DEAL excluded), case-insensitive unique name conflict, and in-use checks against a customer storing an uppercase/space-padded legacy source name. In-use rename/delete are rejected. Disabling the source succeeds, hides it from new-choice options and preserves the customer legacy value. After unlinking, stale-version deletion is rejected and current-version deletion succeeds. Finally restores original customer source and removes created configuration fixtures with zero-count assertion. Full integration passed 217 assertions. This proves existing legacy source guards, not stable source-ID migration, OKKI source-details parity or authenticated settings HTTP behavior.

### Customer label ownership persistence verification (2026-10-10)

Actual CustomerTagsService/PostgreSQL checks verify that personal labels belonging to another user remain invisible and cannot be renamed or deleted, including by the isolated actor with settings management grants. The actor's personal label and company label can share a name; another personal label with the same case-insensitive name is rejected. An assigned personal label cannot be deleted; unlinking permits deletion. Finally removes all created label assignments, labels and the foreign fixture user, with zero-count assertions, and restores grants. Full isolated integration passed 229 assertions; API TypeScript and Biome passed. This covers service/SQL ownership and cleanup, not authenticated label-settings HTTP/UI or OKKI cross-role behavior. Customer document upload continues to use customer edit permission as explicitly chosen by the user.

### Customer group subtree and membership verification (2026-10-10)

Actual CustomerGroupsService/PostgreSQL verification now attempts to move an existing three-level subtree beneath a separate root. The move is rejected and the original root remains persisted without a parent. A separate leaf group with a real customer membership cannot be deleted; the membership remains present after rejection. Unlinking permits deletion. Finally removes only memberships referencing created fixture groups before group cleanup. Full isolated integration passed 234 assertions; API TypeScript and Biome passed. Next-follow-up time still lacks authoritative OKKI event and role-visibility evidence; no arbitrary activity date was substituted. This turn adds acceptance evidence for existing group guards, without claiming settings browser parity or concurrent subtree move validation.

### OKKI customer-linked schedule form evidence (2026-10-10)

Read-only Tencent BSK session cosb in the user-selected browser fe72f546 observed a real customer detail page with separate pending follow-up items and planned schedules. Opening the planned-schedule Add form showed default title "跟进客户：" plus the customer name, current-day start/end dates, all-day checked, and a notes/attachment drop area. Full editing additionally exposes recurrence, reminder time, adding reminders, a locked associated customer, required participants with the current user initially selected, and an unchecked preference to use full editing by default. The recurrence menu shows no recurrence, daily, weekly, monthly and custom choices. Evidence snapshots are .scratch/okki-next-followup-form-cosb.txt, .scratch/okki-next-followup-full-form-cosb.txt and .scratch/okki-next-followup-recurrence-cosb.txt. No confirm/save, participant change, reminder change or recurrence selection was invoked. Session stop reported stopped cosb with empty failed/return_failures. An attempted cancel click after Escape was not visible and reported effect_state none; this is not proof of a saved or cancelled calendar event. The observation proves form defaults and separate concepts, not how next-follow-up date is selected, cross-role visibility, recurrence execution, reminder delivery or attachment authorization.

### Customer planned-schedule read integration (2026-10-10)

Added companies.schedules and CustomerSchedulesService, registered in CompaniesModule, with strict bounded pagination. A RepeatableRead transaction rechecks active workspace membership and customer read scope, restricts the customer to PRIVATE, and independently applies CalendarEvent visibility from the existing access policy. The fallback remains the user's own synced events/sync links rather than expanding to all events on a readable customer. Confirmed/tentative events with endsAt greater than now are sorted by startsAt/id; cancelled/ended/unlinked events are excluded. The response contains only title, date interval, all-day/status and ID, with count and pagination. Customer detail summary now renders the real schedule list, loading/error/retry/empty states and pagination using shared UI; error states hide retained query data. All-day end dates are displayed inclusively from the synchronized exclusive end boundary. Generated tRPC now has 28 routers/323 procedures. Actual isolated SQL checks verify ongoing/future inclusion, foreign-event exclusion despite readable customer, adding the user's sync link granting visibility, cancellation/past/unlinked exclusion, pagination, missing-customer rejection and fixture cleanup. Full integration passed 240 assertions; API/app TypeScript and new-file Biome passed. This is a completed read integration for existing synchronized calendar data. Native schedule creation/edit/cancellation, member participants, recurrence/reminder execution, attachments, OKKI cross-role semantics, next-follow-up derivation and rendered browser verification remain incomplete; no database migration or live Google operation was performed.

### Planned-schedule browser and revocation acceptance (2026-10-10)

Added an isolated browser fixture rendering the production CustomerSchedules with real language/tRPC React providers and shared stylesheet; its local tRPC responses are fixture data, without database or providers. Tencent BSK tbxa verified first page displays five of six schedules with Previous disabled, second page displays the sixth with Next disabled, and switching customer context to an empty result resets pagination and displays the zero-count empty state. The all-day UTC start Oct 10/exclusive end Oct 11 renders Oct 10 through Oct 10 rather than extending to Oct 11. Permission-error fixture transitions through loading and then displays load failure/retry without schedule rows (snapshot .scratch/customer-schedules-error-tbxa.txt). Session stopped without failed/return failures; local fixture server stopped via Ctrl-C. Actual SQL acceptance separately removes the user's foreign-event sync association and proves visible total falls from three to two; replacing the isolated actor's grants with an empty set rejects the list immediately, then restores original grants in finally. Full integration passed 242 assertions; API/app TypeScript and fixture Biome passed. Browser fixture validates component rendering only, not a live authenticated customer detail/API deployment. Native schedule mutations and execution remain incomplete.

### Native customer schedule persistence foundation (2026-10-10)

Added separate CustomerSchedule and CustomerScheduleParticipant models rather than marking native schedules as Google synchronized events. Schedule records retain the customer, creator, request ID/input hash, title/description, UTC start/exclusive end, all-day flag, timezone, cancellation timestamp and optimistic version. Creator/request is unique; participants use a schedule/user composite primary key and real user foreign keys. The additive 20261010060000_customer_native_schedules migration includes database checks for positive version, nonempty title, end after start and whole-day boundaries for all-day records, plus relation cleanup constraints. Prisma schema validation/client generation succeeded and migration deployment succeeded only on guarded isolated PostgreSQL 127.0.0.1:55441/crm_access_control_20261006 (93 migrations). Actual SQL acceptance creates a native schedule with its participant, proves default version/all-day fields, rejects duplicate participants and invalid interval/all-day updates, verifies rejected updates preserve start, and proves schedule deletion cleans participants. Full isolated integration passed 251 assertions; API/database TypeScript passed and helper Biome passed. Native models are not yet exposed by create/update/cancel APIs or included in the merged schedule read list; creation UI, participant authorization, recurrence, reminders, attachment storage and production migration remain incomplete. No business database migration or provider operation occurred.

### Native schedule create implementation and unresolved runtime acceptance (2026-10-10)

Added strict companies.createSchedule contract/service/router with followup/create permission mapping, active-member/customer-read checks, followup/assign required for other participants, participant membership/customer-read checks, normalized dates and sorted participant hash, creator/request deduplication with changed-content conflict, and Serializable writes/retry for unique or serialization conflicts. No role grants were expanded. Generated tRPC has 28 routers/324 procedures; API TypeScript and focused Biome pass. One instrumented isolated integration run passed 259 assertions, including create permission denial, successful native persistence, identical-request reuse, changed payload conflict, unauthorized participant assignment and invalid timezone rejection. However noninstrumented runs reproducibly stall with a live Bun test process and PostgreSQL idle BEGIN, so runtime acceptance is NOT complete and the API must not be considered verified for deployment. First stalled test child 97828 was explicitly stopped after backend cancellation failed to unblock it; exact interrupted actor export-concurrent-0d12070f-d592-4f92-827f-c4dca6e075e2 was cleaned with guarded SQL. The pre-interruption isolated policy flag is not recoverable from that process; no business state was changed. Current rerun remains live in exec session 66640, Node parent 67236, PostgreSQL backend 45616, actor export-concurrent-50012361-5263-4633-8f09-b8f2860335bf. Continue diagnosing this exact handle before restarting or making success claims. .scratch/schedules-activity.mjs is read-only by default; its explicit cleanup/cancel arguments target the first interrupted fixture only and must not be reused for a different actor/backend. Temporary instrumentation was removed. Create UI, merged native/synced read list, update/cancel, recurrence/reminders, attachments and authenticated HTTP remain incomplete.

### Windows Bun runtime diagnosis and isolated test workaround (2026-10-10)

Revalidated session 66640/backend 45616 and its test child 93364 as live before stopping that specific stalled child. A minimal standalone production-service probe successfully reused an existing native schedule and returned changed-content conflict. A separate Bun test probe repeated reuse/conflict/assignment-denial/invalid-timezone checks ten times (40 assertions), also passing. These probes exclude a simple deterministic create/retry deadlock but do not prove the complete workload stable. The complete integration subsequently crashed Bun 1.4.2 Windows x64 with a native main-thread segmentation fault (address 0x24); the crash banner attributes the crash to Bun. Negative service checks now explicitly require HTTP 403/409 rather than accepting arbitrary errors. With BUN_JSC_useJIT=0 in only the isolated subprocess, two complete noninstrumented integration runs passed 259 assertions (approximately 12 seconds). This is evidence for a JIT-related runtime problem, not proof of its internal cause or a production fix. The isolated .scratch wrapper now sets that diagnostic JIT flag, disables automatic crash telemetry for its subprocess, and has a 40-second subprocess bound. Business runtime and root environment remain unchanged. Related upstream issue reports document this diagnostic switch: https://github.com/oven-sh/bun/issues/32684 and https://github.com/oven-sh/bun/issues/22901; their reported bugs are not asserted to be this exact bug.

Both stopped/crashed actors export-concurrent-50012361-5263-4633-8f09-b8f2860335bf and export-concurrent-d340cbaf-84d2-4a17-a787-5b7f527b43ef were explicitly cleaned through guarded isolated SQL. Final inspection finds no live PostgreSQL sessions, no native schedules with probe titles and no customers named Concurrent export with the fixture actor prefix. Temporary probe files and debug markers were removed. Stage/business-type rows have no creator column, so that inspection is not blanket proof that all anonymous configuration fixtures or empty temporary directories from hard-stopped processes were removed. The isolated policy's pre-interruption value remains unknown. Runtime verification with default JIT, authenticated HTTP, native schedule UI/read integration and the broader OKKI parity objective remain incomplete.

### Merged native/synchronized customer schedule read integration (2026-10-10)

The production schedule list now includes native schedules independently visible to their creator, participants or existing CALENDAR share recipients. Customer read access remains mandatory. Cancelled and ended native schedules are excluded. Both sources use shared time/source/ID cursor boundaries and bounded pageSize+1 queries, with consistent RepeatableRead counts; native/synced rows at the same time remain traversable without skipping either source. Stable merging preserves each database query's ID collation. The API now accepts cursor instead of numeric page; this newly introduced, undeployed feature's frontend and browser fixture were updated together. Previous/Next controls retain cursor history, and React keys include source plus ID to avoid cross-table collisions. Actual SQL verification traverses a same-time native/synced boundary, rejects visibility of an unrelated creator's schedule, grants visibility through participation or CALENDAR share, removes visibility after revocation and excludes a cancelled native schedule. Tencent BSK bswp validated next-page and previous-page navigation in the updated production component fixture. Browser session stopped with no failures and fixture process 62310 stopped. API/app TypeScript passed.

### Customer schedule creation UI increment (2026-10-10)

#### 个人日程提醒读取、已读与工作台入口

- 增加 `companies.myScheduleReminders` 分页查询和 `companies.markScheduleReminderRead` 幂等操作，生成后再次验证当前成员、客户读取范围、私海状态、参与关系、日程取消状态及版本；只返回本人到期未读记录，旧版本过滤。已读写入与审计在 Serializable 事务内完成，读取按 RepeatableRead；标为已读沿用读取能力，不要求编辑客户。
- 工作台增加个人日程提醒卡片，15 秒更新，支持分页、日程详情与标为已读；操作后重读首页。读取失败隐藏缓存记录，失效分页可重新读取，保留操作错误反馈。
- 日程各读取/写入路径与提醒路径加入真实会话检查，绕过 Better Auth cookie 缓存重新核对会话存续；注销/撤销会话后缓存 cookie 查询和已读均返回 401。
- HTTP 验收分页、旧版本不可读、只读角色可标已读、幂等重试、撤权和失效会话；SQL 验收生成后的读取/已读及修改后旧提醒不可访问。集成 438 次断言、11 项 Node 约束通过。
- BSK zmbt 使用隔离模拟接口验证首屏 6 条、第二页 2 条、标读后第二页只剩第 8 条、打开详情。证据 `.scratch/customer-schedule-notices-page1-zmbt.txt`、`customer-schedule-notices-page2-zmbt.txt`、`customer-schedule-notices-read-zmbt.txt`、`customer-schedule-notices-detail-zmbt.txt`。会话与隔离服务已停止。
- 提醒配置表单、桌面推送、完整运行进程重启、业务迁移/部署与 OKKI 实际通知形式仍待验收，本地工作台提醒入口不表示 OKKI 界面完全一致。


#### 持久化提醒生成与恢复扫描

- 增加 CustomerScheduleReminderNotice 与日程 remindersCheckedAt；唯一键包含日程、日程版本、接收人、发生时间和提醒时间，避免并发/重复扫描生成重复记录。迁移 `20261010090000_customer_schedule_reminder_notices` 仅应用隔离数据库，累计 96 项。
- CustomerScheduleReminderGenerationService 每次最多处理一天、以持久化进度恢复；规则与实例时间计算使用半开窗口，跨夏令时全天提醒按当地日历计算。生成前重新核对参与人的成员资格、客户读取权限与私海范围；通知记录、扫描进度、生成审计同一 Serializable 事务，冲突重试。
- 30 秒后台扫描器每批 20 个日程，避免同进程重叠，停机等待当前工作；已接入 CompaniesModule。修改日程重置扫描进度、作废旧版本通知，取消日程作废现存通知，均与原修改/取消事务一致。
- 隔离 SQL 验收并发仅生成一条、重复执行不增记录、扫描不改变业务 updatedAt、修改/取消旧通知失效、撤权不生成、重新实例化服务从已保存进度分日补扫及级联清理。集成 419 次断言、11 项 Node 约束检查通过；时间计算合计 8 项测试、19 次断言通过，API 类型通过。
- 本次曾因 F 盘满触发 Postgres 53100；将本任务下载且已解压的 `.scratch/postgres-isolated/postgres-17.zip` 移到 `C:/Users/Chen/AppData/Local/Temp/AIcrm-runtime-cache/postgres-17.zip`，保留可恢复安装包，腾出约 341 MB 后重跑通过。未处理用户其他文件。
- 当前只生成站内提醒记录，尚未提供前端收件入口/已读操作或桌面推送，不能称通知已实际展示。绝对时间暂按整日程单次处理，OKKI 重复系列中自定义绝对提醒语义未验证；长停机补扫吞吐与后台进程重启验收仍待完成。


#### 日程提醒持久化与回读

- CustomerSchedule 增加可空 reminders JSON 字段及数组/数量数据库约束；新增迁移 `20261010080000_customer_schedule_reminders`，仅在隔离数据库 127.0.0.1:55441/crm_access_control_20261006 应用，累计 95 项迁移。Prisma 校验、生成完成，业务数据库未迁移。
- 创建/编辑契约接入提醒；详情授权后返回规范化提醒数组。编辑省略字段保留，传 [] 清空；改变全天/定时类型时重新验证保留规则。保存、版本递增、参与人写入与审计仍在同一事务。
- 无提醒请求省略与 [] 使用相同既有输入哈希；含提醒请求纳入哈希，同一请求编号更换提醒返回冲突。创建和编辑审计记录提醒前后值。
- 真实登录 HTTP 验收保存/回读、规则省略保留、显式清空与重试、时段类型冲突；服务 SQL 验收审计失败回滚及后续保留/清空；Node SQL 验收拒绝非数组及超过 100 条的数组，合法规则回读。
- 集成测试 404 次断言、11 项 Node 数据库检查通过；API/App 类型与修改文件 Biome 检查通过。尚无提醒表单或实际通知投递，不能标为提醒功能完成。


#### 日程提醒规则与时区计算基础

- 根据已有 OKKI 全天/定时/自定义提醒的浏览器证据，新增严格提醒规则契约：定时日程按提前分钟数、全天按提前自然日与当地钟点、自定义按明确绝对时间。归一化自定义时间，拒绝重复规则、无效钟点及全天/定时类型混用。
- 新增 `customer-schedule-reminder-times.ts`：全天日期仍取保存的 UTC 日历标记，再按日程时区计算上午 9 点；提前一天按当地自然日，跨夏令时不简单减 24 小时。定时提前分钟按实际时长计算；同一投递时刻去重。
- 4 项单元测试、11 次断言覆盖上海/洛杉矶全天提醒、夏令时切换、绝对与相对时间重合、错误规则及非午夜全天日期；API 类型检查通过。
- 当前仅为待接入的契约与计算基础，尚未添加数据库字段、表单入口或通知投递，提醒能力仍未完成。每组 100 条、提前最多一年为当前本地计算边界，未验证为 OKKI 限制；重复日程的绝对提醒语义与取消后的待发处理仍需补证。


#### 日程真实 HTTP 与撤权验收

- 新增 `apps/api/test/support/customer-schedules-http.ts`，在已有隔离登录验收服务中挂载生产 CompaniesRouter、CustomerSchedulesService、认证/错误中间件和真实数据库；无关的客户服务未实例化，日程路径没有使用模拟数据。
- 通过 Better Auth 真实登录的 cookie（包含缓存会话数据）调用 HTTP，验证创建周期及回读、相同请求重试、不同规则冲突、修改日为双周、旧版本分页拒绝、无效间隔拒绝、清除规则、恢复周期、整系列取消、取消重试和 SERIES 审计。
- 同一旧 cookie 保留时，撤销编辑权限后仍能读取但修改/创建/取消返回 403；撤销客户读取权限后详情及实例列表返回 403。未登录详情/实例/创建返回 401，最终数据库版本保持已确认版本。
- `node .scratch/customer-export-jobs-concurrency-check.mjs` 通过：394 次 Bun 断言及 8 项 Node 数据库约束检查；新增 HTTP 检查包含其中，不代表整个客户模块已完成。API 类型及两个测试支持文件 Biome 检查通过。
- 隔离日程、审计、角色修改由 finally 清理/恢复；没有业务数据库迁移或部署。提醒交付、日程附件、跨角色 OKKI 实测和月末/夏令时语义仍待补齐。


#### 周期预设与自定义界面核对

- BSK 会话 hrie 重新只读查看 OKKI 客户计划日程：完整编辑内提供不设置、每天、每周、每月、自定义；选择自定义后在原表单内展开间隔、单位、周期结束时间。此前提及“自定义周期弹窗”不准确。本次关闭未保存，未创建 OKKI 日程。
- 本地表单改为相同五种选择。预设保存间隔 1、无结束日期；自定义展开间隔、天/周/月及结束日期。已保存的非预设规则编辑时自动进入自定义。
- 隔离浏览器 hrie 验证创建每周、编辑每两周、清除重复，详情和实例同步回读；zcwc 验证自定义每两天、编辑预填、改成每周后恢复间隔 1，并显示 10 月 17 日、24 日实例。
- 证据：`.scratch/okki-cycle-custom-hrie.txt`、`.scratch/customer-schedule-cycle-created-hrie.txt`、`customer-schedule-cycle-updated-hrie.txt`、`customer-schedule-cycle-cleared-hrie.txt`、`customer-schedule-cycle-custom-created-zcwc.txt`、`customer-schedule-cycle-custom-edit-zcwc.txt`、`customer-schedule-cycle-preset-zcwc.txt`。
- App 类型和修改文件 Biome 检查通过；两个隔离服务和浏览器会话已停止。浏览器使用模拟接口，实际 HTTP、业务数据库迁移、OKKI 月末/时区行为、提醒与附件仍未验收，不能据此判定完整 1:1。


#### 周期表单接入与上传权限确认

- 用户确认客户文档上传沿用客户编辑权限，不增加独立上传权限。
- 创建和编辑日程表单已接入不重复、按天、按周、按月、间隔和结束日期，编辑预填已保存规则；保存结果未确认时锁定周期字段。
- 隔离浏览器服务改为回读实际保存的周期和日期，显式清除周期后不再生成重复实例。
- 本次 App 类型检查和两个修改文件的 Biome 检查通过。周期创建、修改、清除的浏览器交互验收仍待执行；当前控件布局不表示与 OKKI 自定义周期弹窗完全一致。


夏令时区间坍缩修复：原实现同时保持本地起止时刻，在缺失时间如 02:30–03:00 上可能生成倒置区间并使详情/列表失败。已改为按原时区解析周期开始，结束等于开始加原始实际时长，依据 RFC 5545 3.8.5.3 的 DTSTART/DTEND 精确时长规则（https://www.rfc-editor.org/rfc/rfc5545.html）。这替代此前同时保持本地结束钟点的实现；全天仍使用 UTC 日期跨度。实例 UI 定时显示时区缩写以区分回拨时重复钟点。12 项时间/分页/下一实例测试、46 项断言，以及组合 360 项隔离断言与 8 项 Node 检查通过，格式检查通过。OKKI 夏令时行为未实证，定时显示浏览器、周期控件及提醒执行仍待完成。

周期规则保存 API 接入：创建/编辑契约接收可选 recurrence，提交规则时按开始日期/时区验证截止日期。创建事务写入规则与审计，幂等哈希对无规则沿用旧字段顺序与内容，对有效规则纳入哈希；相同 requestId 换规则拒绝。编辑省略规则保留已有值，显式 null 移除，有效规则可替换；规则比较纳入版本重试判定，规则与参与人/审计同事务保存，前后审计包含规则。隔离数据库证明周期创建/重复提交/换规则冲突，规则替换/省略保留/null 移除与重试，以及审计失败回滚。组合 360 项断言与 8 项 Node 检查通过，API/App 类型与格式检查通过，生成 28 routers/329 procedures。前端选择控件、真实浏览器保存、真实 HTTP、夏令时导致区间坍缩处理、单次例外与提醒执行仍未完成；业务库未迁移/部署。

周期整体列表首次接入：原生候选包含首次日期已过但有 recurrence 的未取消日程，按当前/下一次未结束实例的时间参与合并排序，每个系列计一条；无有效实例的系列排除。沿用客户与日程可见性，按数据库 ID 顺序每批 100 条扫描，内存只保留前 pageSize+1 结果；同时间游标的 ID 大小比较交由数据库执行，保持数据库排序语义。隔离 SQL 验证 2020 年开始的系列出现、已截止系列消失/计数减少，以及 101 条跨批次最后一条周期记录可成为首页第一条，既有同步/原生游标测试保持通过。组合 351 项断言与 8 项 Node 检查、API 类型及格式检查通过。当前精确统计需线性扫描可见原生候选，大规模性能、跨请求固定时刻和系列计数与 OKKI 对齐仍待验证；周期保存/执行及整体客户目标未完成，未部署业务库。

下一次有效实例详情展示：重复日程详情新增当前或下一次日程开始字段，定时按保存时区、全天按 UTC 日期显示，无实例显示无后续日程。仅对重复规则展示，复用共享详情字段。隔离浏览器 fixture 接入真实下一次实例计算与 ISO 序列化，取消状态为 null。App 类型及格式检查通过；新字段浏览器显示尚待验证，整体列表排序/统计、周期保存和执行仍未完成。

下一次实例详情接入：在原有详情读取授权与事务内，为已取消日程返回 nextOccurrence=null，普通日程按 endsAt 与当前时刻判断，重复日程复用下一次有效实例定位；输出索引和 ISO 起止时间。隔离数据库验证普通未来日程、首次日期改为 2020 年后仍有未结束周期实例，以及取消后无下一次实例，随后恢复/清理数据。组合 346 项断言与 8 项 Node 检查通过，生成 28 routers/329 procedures，API/App 类型和格式检查通过。该字段尚未用于整体列表排序/统计及界面，原列表对首次日期的过滤问题仍未解决；周期保存/执行仍未完成。

整系列取消浏览器证据：腾讯 BSK fe72f546/qulc 在无数据库 fixture 中验证取消整个重复日程按钮及范围确认文字；点击返回后实例列表与取消入口保留，再确认取消后详情关闭、列表 6→5 且原日程入口移除。证据 .scratch/customer-schedule-series-confirm-qulc.txt、series-back-qulc.txt、series-canceled-qulc.txt。浏览器会话关闭成功，隔离服务停止。此证明真实组件与模拟接口的交互，不能代替真实鉴权 HTTP、周期创建、单次取消或任务停止的证明；完整目标继续未完成。

下一次周期实例定位基础：新增 nextCustomerScheduleOccurrence，复用日期窗口分页及进行中实例过滤，以原时区 9999 年最后日期作为支持范围边界，返回下一条仍未结束的实例或 null。避免固定 90 天窗口漏掉四年后才再次发生的闰日规则。专项 2 项测试/8 项断言通过，覆盖闰日跳过、进行中保留、恰好结束后前进、截止后空值，以及正/负时区远期边界。尚未用于整体列表排序/统计、保存或任务执行，不表示这些范围完成。

周期时序契约异常修复：Zod 的日期/时区字段校验失败时仍可能运行跨字段校验，原调用 toISOString/Intl 会抛出 RangeError。现跨字段校验先检查有效时间并保护格式化器初始化，让字段错误保留为 safeParse 校验结果。新增无效定时日期、无效全天日期和无效时区回归场景，周期契约 4 项测试/17 项断言与格式检查通过；未因此宣称周期创建或完整目标完成。

已有周期日程编辑校验：更新服务在现有编辑授权和取消状态检查后，用严格周期/时区/首次日期契约检查原规则与新开始日期，拒绝首次开始晚于原 until 的修改；原周期规则不被编辑接口静默清空。隔离 SQL 为已有日程设置截止规则，尝试移到截止后返回 400，并证明开始日期、版本和 until 均保留，之后恢复测试数据。组合 suite 342 项断言与 8 项 Node 检查、针对性格式检查通过。当前接口仍不允许设置或编辑周期规则，完整保存/UI/列表/执行仍未完成。

周期取消范围与时区边界：重复日程详情的取消按钮/确认文案明确作用于整个系列；原取消事务审计增加原 recurrence 与 cancelScope SINGLE/SERIES，不新增删除权限。隔离 SQL 给已有测试日程设置每两周规则后取消，核对审计规则/范围及实例为空，组合 338 项断言与 8 项 Node 检查通过。定时实例专项增加缺失本地时间、重复本地时间的 compatible 解析证据，4 项测试/15 项断言通过。API/App 类型及格式检查通过；新取消文案浏览器、单次例外取消和 OKKI 夏令时语义仍未验证或实施，完整目标未完成。

周期分页冲突 UI 验收：隔离 fixture 增加 --occurrence-conflict，一次性在翻页时提升模拟日程版本，真实组件读取新版本后恢复。发现查询默认重试导致已确定的冲突提示延迟，修正周期查询 retry：CONFLICT/FORBIDDEN/UNAUTHORIZED/NOT_FOUND/BAD_REQUEST 不自动重试，其他错误最多两次。腾讯 BSK ctwc 验证下一页请求冲突后隐藏旧实例、显示重新读取入口，点击后恢复第一页并禁用上一页。证据 .scratch/customer-schedule-occurrences-conflict-ctwc.txt、reloaded-ctwc.txt。App 类型与格式检查通过，隔离服务及浏览器会话已关闭。此为模拟接口浏览器验证，未替代真实 HTTP 权限、周期保存、业务执行或整体对标验收。

周期实例浏览器 fixture 验收：增加周期日程场景，隔离浏览器服务复用实际周期分页计算，模拟读取接口与版本检查，不连接数据库或真实邮箱。腾讯 BSK fe72f546/ibjb 验证详情规则为每日、无结束日期，首次显示 10 月 10–14 日，下一页显示 15–19 日，上一页恢复 10–14 日并禁用上一页按钮。证据 .scratch/customer-schedule-occurrences-page1-ibjb.txt、page2-ibjb.txt；App 类型及格式检查通过，隔离服务已停止。此证据仅证明生产组件与 fixture 交互，真实鉴权 HTTP、冲突/错误 UI、定时实例和整体业务验收仍未完成。

周期实例 UI 接入：日程详情在有规则且未取消时展示未来 90 天实例，使用新 scheduleOccurrences 接口，固定窗口、每页 5 条、原时区定时时间或 UTC 全天日期，以及全天结束日期的包含式展示。查询失败隐藏缓存实例；版本冲突提供重新读取详情入口，按日程 ID/版本重新挂载重置游标。补加载、空态、重试、分页等待禁用及 15 秒刷新，沿用共享 UI 和无 useEffect 规则。App 类型及针对性格式检查通过；浏览器 fixture/真实浏览器显示、跨页期间变更交互尚未验收，周期保存和列表整体集成/执行仍未完成。90 天窗口是本项目当前呈现选择，未验证为 OKKI 行为。

周期分页版本一致性：scheduleOccurrences 翻页必须携带首次响应的 expectedVersion，服务先重新读取和授权，再比较日程版本，不一致返回 409 并要求重新读取。隔离 SQL 验证实际版本递增后旧游标拒绝、取消日程首次查询为空、取消后的旧版本拒绝，以及读取权限撤销后有效版本仍返回 403。组合 suite 336 项断言和 8 项 Node 检查通过；输入契约 14 项断言通过，拒绝无版本翻页/无效版本。分页期间更改日期窗口由客户端负责重置游标，尚未提供签名游标或固定数据库快照；UI、保存与执行仍待补齐。

周期实例只读接口接入：新增 companies.scheduleOccurrences，服务每次调用 detail 重新检查成员、客户读取范围和原生日程可见性，再展开规则，不新增角色。参数限制正数且最多 366 天窗口、1–100 条分页与有效周期索引；返回原时区、全天标记、日程版本、ISO 实例时间及游标。普通日程返回符合重叠范围的单条，取消日程返回空实例。隔离 SQL 验证真实每两周规则分页、普通日程以及缺失/无权客户拒绝；组合 332 项断言和 8 项 Node 检查通过，参数测试 12 项断言通过，生成 28 routers/329 procedures。未完成实例 UI、真实 HTTP、取消实例查询专项、版本游标一致性、周期保存/执行或完整客户对标；未部署业务库。

周期详情读取接入：scheduleDetail 在现有客户及原生日程可见性检查之后投影 recurrence，并使用严格规则契约解析。详情界面新增重复单位/间隔/结束日期或不重复字段，复用共享详情组件；浏览器 fixture 补 null 字段。隔离 SQL 验证默认无规则，以及写入每两周规则后实际服务读取，随后恢复并清理；组合 suite 326 项断言和 8 项 Node 检查通过，生成 28 routers/328 procedures，格式检查通过。真实浏览器周期详情展示尚未验证；创建/编辑保存、列表实例及执行仍未接入，未部署业务库。

周期进行中实例增量：日期窗口分页新增 includeOngoing 选项，按原时区跨日跨度向前定位候选索引，再以 endsAt > from、startsAt < to 过滤；窗口开始时恰好结束的实例不返回。支持分页保留多日实例，以及周期结束日期已过但末次实例仍在进行中的情况。分页专项 5 项测试、21 项断言通过，含夏令时跨日实例；此前默认开始时间窗口语义保留。仍未接入对外列表或数据库保存，不表示客户日程完整验收。

周期范围分页基础：新增按原时区计算起始周期索引的日期窗口查询函数，仅返回开始时间落在 [from,to) 的实例，输出稳定周期索引游标与最多 100 条记录。查询远期窗口不逐次扫描过去周期；结束日期缩短扫描范围，月末无效日期不改变游标身份。12 项周期相关测试、57 项断言及格式检查通过，覆盖跨 30 年窗口、分页无重复、月末跳过和结束后空结果。此函数未接入数据库列表，且不包含窗口前开始仍进行中的实例；后续列表集成需按其产品语义处理，不能把此基础函数当作整体列表完成。

周期实例时间转换：API 增加 @js-temporal/polyfill 0.5.1 依赖与锁文件，新增单次周期实例计算。以原日程时区的当地起止时间及跨日跨度计算，全天统一使用 UTC；首次实例保留原始时间戳，月度缺失日期及结束日期复用日期展开规则。使用 Temporal compatible 歧义处理，夏令时期间导致结束不晚于开始的实例明确报错。9 项测试、43 项断言通过，覆盖春秋夏令时、跨午夜、全天、首次时间戳及结束边界。OKKI 夏令时和歧义行为未核对；尚未接入保存、列表、提醒执行或部署。

周期日期展开基础：新增按首次日期及周期索引计算 DAY/WEEK/MONTH 日历日期的纯函数，支持间隔、包含结束日期、无结束日期、闰年及跨年，拒绝无效日期/索引与超出 9999 年范围。月度不存在的日期跳过，后续月份仍锚定首次日期，依据 RFC 5545 3.3.10（https://www.rfc-editor.org/rfc/inline-errata/rfc5545.html）；这是标准行为，OKKI 月末实际行为仍未验证。与周期契约合计 6 项测试、32 项断言通过。这里只计算日历日期，不转换定时时区、查询实例、执行提醒或写入日程；未宣称周期功能完成。

周期校验增量：新增独立规则与首次发生日期的校验函数。结束日期不得早于首次发生日期；定时日程按保存时区比较，全天日程使用 UTC 全天日期。3 项契约测试、14 项断言通过，覆盖跨时区日期边界、相同日期、无结束日期、无周期规则及无效日期/单位/间隔/额外字段。函数尚未接入对外创建和编辑契约，不能作为周期保存、展开或执行完成的证据。

用户确认：客户文件上传沿用客户编辑权限，不新增独立上传权限；后续验收沿用此规则。

周期日程基础增量：新增可空 recurrence JSON 字段、DAY/WEEK/MONTH 规则契约及数据库单位/整数间隔约束，迁移仅应用隔离库。间隔上限 365 是本项目实现边界，未验证为 OKKI 上限。隔离验证通过 324 项 Bun 断言及 8 项 Node 数据库检查，包含无效单位、非整数间隔拒绝和有效规则持久化。尚未接入创建/编辑接口、日期展开或执行，因此周期功能仍未完成；未执行业务库迁移或部署。

Fresh read-only OKKI BSK kqtp inspected the unsaved complete schedule form under collaboration schedules. Custom repeat defaults to interval 1 day, offers day/week/month units and an initially empty repeat end-date field. All-day reminder presets are none, same day 09:00, one day before 09:00, two days before 09:00, one week before 09:00 and custom date. Timed presets are none, event start, 5/15/30 minutes before, one/two hours before and custom. Switching off all-day reset the observed form to 08:00–18:00 and cleared reminder selection. Updated the local all-day toggle defaults from 09:00–10:00 to the observed 08:00–18:00. Snapshots: .scratch/okki-schedule-{custom-repeat,repeat-units,all-day-reminders,custom-reminder,timed-reminders}-kqtp.txt. No OKKI save was clicked; cancellation was clicked, but its immediate transitional snapshot still showed the form, so form dismissal is not claimed. Session stopped with no failures. Previous sswb was confirmed missing/stopped before a fresh session was created. Focused Biome/app TypeScript passed. Reference evidence establishes visible form options only, not saved recurrence semantics, end-date inclusion, delivery time zone or reminder execution. Full recurrence/reminder implementation and the broader goal remain incomplete.

Edit conflict UI now retains entered values, disables further stale-version saves and explicitly explains that returning to latest details discards unsaved edits. Closing edit refetches detail without silently adopting a new version into the existing form. BSK axlf injected a fixture CONFLICT, verified preserved title, displayed alert/explanation and disabled Save, then returned to readable detail with count still six. Evidence .scratch/customer-schedule-edit-conflict-axlf.txt. Browser session and fixture process stopped. Focused Biome/app TypeScript passed. This uses an injected response, not concurrent authenticated users; real concurrent update/cancel, time-zone/DST, recurrence/reminders, attachments and broad customer/mail parity remain unfinished.

Expanded actual SQL update acceptance to adding participants: without assign, addition rejects; a disabled candidate rejects despite assign; an active candidate with actual customer read can be added and version advances. Revoking that existing participant's customer read rejects a subsequent title edit, and database assertions prove the original title/version/two-participant set remain unchanged. Restored the colleague's grants before existing disabled-create scenarios. Combined suite passed 324 assertions plus five Node database constraints and fixture cleanup checks. This closes the specific new/revoked-participant service acceptance gap, not HTTP/browser race or exact OKKI role parity. Concurrency, cross-timezone/DST/conflict UI, recurrence/reminders, attachments and broader original objective remain unfinished.

Actual isolated SQL participant-update acceptance now verifies that an editor without assign cannot remove an existing colleague (403 and two participants retained), can edit title while preserving the existing participant set, and with assign can query candidates without create permission then remove the colleague atomically (one participant remains and version advances). Restored actor grants before disabled-participant creation cases to avoid masking them with an unrelated create denial. Combined suite passed 317 assertions plus five Node checks. The participant UI now disables all removal controls without assign, matching the tested update behavior. Focused Biome/app TypeScript passed. New-participant/revoked-participant update cases, departmental policies, authenticated HTTP, time-zone/DST/conflict UI, recurrence/reminders, attachments and broader original objective remain unfinished.

BSK rxjs opened native detail/edit in the no-database fixture, confirmed original title/description/participants/all-day dates were preloaded, changed the title and saved. The dialog closed and the list displayed the new title with count unchanged at six, demonstrating update rather than accidental create. Snapshot .scratch/customer-schedule-edit-rxjs.txt. Browser/fixture process stopped. Fixed edit explanatory text; fixture now handles update responses and read/list state. Actual SQL asserts canEdit false without update permission and true with own update permission. Combined suite passed 311 assertions plus five Node constraints; focused Biome/app TypeScript passed. Participant replacement permission cases, editor-only options, conflict UI, time-zone/DST edits, concurrent changes and authenticated schedule HTTP remain unverified; recurrence/reminders, attachments and broad original parity objective remain incomplete.

Connected the native edit entry to the shared creation/edit form, gated by server-computed canEdit and actual update creator scope. Editing freezes the loaded record/version rather than adopting periodic detail refreshes. The form preloads existing title/description/participants and inclusive all-day dates; timed inputs use explicitly displayed browser timezone, while unchanged start/end preserve original instants, subsecond precision and stored timezone. Update submission reuses immutable form values on uncertain failures, refreshes detail/list on success and retains entered content on rejection. Participant options now allow create-or-update plus assign, supporting editors without create permission. Focused Biome, API/app TypeScript and existing combined SQL suite (309 assertions plus five Node checks) passed. One generator attempt encountered Windows mapped-file error 1224; sequential retry succeeded without resetting files. Editing UI/browser, editor-only participant access, cross-timezone changes/DST and concurrent update coverage remain unverified; recurrence/reminders, attachments and wider customer/mail requirements remain unfinished. No business migrations/deployment performed.

Added native updateSchedule service/API using existing followup.update creator action scope, private-customer actual read permission and native visibility. Shared create/update field validators retain interval/all-day/timezone/participant validation. Changing other participants, including removing them, requires followup.assign; every proposed participant's active membership and actual customer read are rechecked. Cancelled schedules reject editing. Serializable updates compare expected version, replace participants and write audit atomically. An identical retry at the immediately following version returns the existing result without duplicate audit; stale different content conflicts and unchanged current-version input does not increment version. Original creation receipt hash is preserved. Actual SQL verifies update permission denial, stale conflict, audit failure rollback, successful edit, identical retry and one audit, followed by version-aware cancellation. Combined suite passed 309 assertions plus five Node constraints; API TypeScript passed, generated 328 procedures. Edit UI, authenticated HTTP, concurrent edit/cancel, participant-change and cancelled-edit acceptance, departmental mutation coverage, recurrence/reminders and attachments remain incomplete. No business data/roles/deployment changed.

BSK dzjx exercised the production cancellation UI against an isolated no-database fixture: confirmation Back leaves six schedules unchanged; confirming cancellation closes detail, removes the target and changes total from six to five. Updated fixture capabilities and cancellation receipts/list filtering. Evidence .scratch/customer-schedule-cancel-dzjx.txt; browser session and fixture process stopped. Added actual SQL audit-failure injection on cancellation and verified original version/canceledAt are preserved and no cancellation audit commits before a subsequent successful cancel. Combined suite passed 301 assertions plus five Node database checks. This is browser behavior under simulated responses plus separate service/SQL transaction proof, not authenticated production HTTP or exact OKKI cancellation parity. Concurrent cancellation, departmental/shared mutation policy verification, editing, recurrence/reminders and attachments remain unfinished.

Detail now computes canCancel from the fresh followup.delete grant, native creator action scope and cancellation state; the UI consumes this capability rather than inferring authorization from visibility. Added inline cancellation confirmation, frozen expected version, synchronous duplicate-click guard, pending control disabling, explicit failure feedback and list/detail invalidation on success. Conflict/permission/not-found rejection resets confirmation and refetches detail; uncertain failures retain the original cancellation version for retry. SQL asserts capability false without delete grant, true with own delete grant on own schedule, and false after cancellation. Combined suite passed 298 assertions plus five Node database checks; API/app TypeScript and focused Biome passed. Cancellation UI browser verification, authenticated HTTP, edit/update, recurrence/reminders, attachments and wider parity remain outstanding. No production data or permissions modified.

Added native cancelSchedule service/API using existing followup.delete and actual customer read permission. Creator action scope implements existing own/team/all/department/department-tree/managed-department-tree calculations; CALENDAR visibility, participation and existing Activity record-share IDs alone do not authorize native mutation. A visible target must also fall within the creator action scope. This is the project's current local policy, not verified OKKI role parity; native-specific shared mutation grants are still undefined. Cancellation uses Serializable transaction, expected version, atomic version increment and customer_schedule.cancel audit. Matching already-cancelled current/previous versions reuse the result without additional audit, after fresh permission checks. SQL tests cover permission denial, outdated version, inaccessible foreign target, successful cancellation, idempotent repeat, exactly one audit, readable cancellation state, list exclusion and denial after deleting the grant. Combined suite passed 295 assertions plus five Node constraints; generated 327 procedures and API TypeScript passed. UI cancellation and authenticated HTTP, concurrent cancellation/audit-failure cases, full department scope tests, editing, recurrence/reminders and attachments remain incomplete. No business roles or data changed.

Native schedule creation now writes customer_schedule.create audit metadata in the same Serializable transaction as the schedule and participants. The audit includes target/customer IDs, participant IDs, timing, all-day/timezone and version without description or request hash. Idempotent receipt reuse returns before audit creation. Isolated SQL asserts one audit after repeated creation; injecting audit-write failure into the actual transaction rolls back the schedule. Combined isolated suite passed 287 assertions plus five Node checks; focused Biome and API TypeScript passed. Existing fixture cleanup deletes actor audit rows. Cancel/update endpoints and their complete action-scope mapping remain unfinished; CALENDAR visibility alone must not be treated as modification permission. No business migration, role changes or deployment performed.

BSK rddq opened the production native schedule detail dialog in the no-database browser fixture and verified the title, description, participant, Asia/Shanghai timezone, all-day flag and inclusive same-day displayed end date. Evidence saved to .scratch/customer-schedule-detail-rddq.txt. Session stopped with no failures and its fixture process stopped. Added a 15-second refresh while the detail dialog is open, matching existing permission refresh cadence; failed queries hide retained detail data. This is bounded polling, not immediate permission-revocation proof, and authenticated HTTP/browser revocation remains unverified. Focused Biome and app TypeScript passed. Edit/cancel operation policy and interfaces, recurrence/reminders, attachments and broader customer/mail parity remain unfinished.

Added native scheduleDetail API and production read dialog, showing title, description, participants, all-day/date boundaries, stored timezone and cancellation state. Access requires active workspace membership, actual private-customer read scope and either creator/participant/CALENDAR share visibility. Responses exclude request receipts and input hashes. Ended or cancelled native schedules remain readable through this explicitly authorized detail route for history, while the planned list continues to omit them. SQL acceptance checks owner detail, missing-customer rejection, participant access and rejection after participation removal, plus absence of inputHash. API generated 326 procedures; API/app TypeScript and focused Biome passed; combined isolated suite passed 284 assertions plus five Node constraint checks. Browser fixture includes detail responses, but the new dialog itself is not yet browser-verified. Edit/cancel, recurrence/reminders and attachments remain incomplete; no business database migration/deployment occurred.

Strengthened participant SQL acceptance using an actual isolated colleague user, workspace member, access role and access-member binding. Own-only customer read excludes this colleague and rejects assignment with 404; granting all customer read exposes the colleague and creates two persisted participants. Disabling the colleague excludes them and rejects creation with 403; re-enabling but removing customer-read grants again excludes them and rejects creation with 403. Cleanup explicitly verifies zero colleague user/member/access-member/role rows. The earlier assertion against actor-other only demonstrated absence and did not establish a real workspace colleague's scope filtering; this new fixture supplies that missing evidence. Complete isolated suite passed 277 assertions plus five Node database constraints. This verifies service/SQL permissions, not authenticated schedule HTTP or exact OKKI role rules. Edit/cancel, recurrence/reminders, attachments and full objective completion remain outstanding.

Connected participant selection to the production creation dialog: self is selected by default; assignment permission enables eligible-member search and bounded cursor pages; selected members persist when search/page changes and can be removed. At least one participant is required and at most 100 are accepted. Frozen uncertain-save retries also freeze participant controls. Shared fields, checkboxes and buttons are used without callsite styling or useEffect. App TypeScript and focused Biome passed. BSK ayer verified selecting the fixture colleague, narrowing search to that colleague while retaining both selected members, and successful save/list refresh from six to seven. Evidence: .scratch/customer-schedule-participants-ayer.txt. Session and fixture server stopped. This browser fixture uses simulated membership/API responses and no database; cross-role production HTTP, full pagination browser scenarios, edit/cancel, recurrence/reminders and attachments remain unverified or incomplete.

Added companies.scheduleParticipantOptions with strict company/search/cursor input. It requires active workspace membership, followup.create and followup.assign plus actor customer read access. Bounded batches of 50 active workspace candidates are filtered by each candidate's actual customer read permission and scope; only ID/name are returned. Cursor advancement uses scanned candidates so a page containing no eligible results can still advance. Creation still rechecks participants transactionally. API generation now includes 325 procedures and API TypeScript passed. Actual isolated SQL tests verify assignment denial, self eligibility, exclusion of the other fixture member lacking customer scope and missing-customer rejection; combined suite passed 266 assertions plus five Node database checks. This is an API increment: the participant selection UI and authenticated HTTP coverage remain incomplete, and existing local permission rules are not evidence of exact OKKI role parity.

Tencent BSK session hebw exercised the real production dialog in the isolated browser fixture, which has no database. Observed the customer-name title, current-day start/end and checked all-day defaults. Successful creation closed the dialog and changed the count from six to seven. Added fixture POST handling, access.me permission data and request-ID deduplication. Injecting INTERNAL_SERVER_ERROR after the fixture stored a request kept input immutable and displayed retry; retry closed the dialog and produced exactly one additional row (seven, not eight). This verifies UI behavior against an injected transport seam, not authenticated production HTTP or SQL persistence. Saved the final snapshot in .scratch/customer-schedule-create-retry-hebw.txt. BSK session stopped with no failures; fixture process stopped. App TypeScript and focused Biome passed. Other-participant selection and broader native schedule behavior remain unfinished.

Added the production customer schedule creation dialog with the observed customer-name title, current local date and all-day defaults. It calls the existing native create mutation with the actor as participant, uses exclusive UTC end boundaries for all-day dates and browser timezone for timed inputs. Creation requires existing followup.create. A synchronous lock prevents double submission; uncertain failures preserve the immutable input and request UUID for retry, while explicit client rejection unlocks editing. Successful creation invalidates schedule queries and resets cursor history. Shared UI components are used without callsite styling, code comments or useEffect. App TypeScript and focused Biome checks passed. The dialog itself has not yet been browser-verified; participant selection, native edit/cancel, recurrence, reminders and attachments remain incomplete. No business database migration or deployment was performed.

### Refinement of runtime evidence and database constraint verifier (2026-10-10)

A subsequent run crashed Windows Bun 1.4.2 even with JIT disabled; therefore the prior diagnostic switch is not a reliable fix and the internal cause remains unproven. An isolated npm integrity-verified Bun 1.3.12 binary matching root packageManager was downloaded into .scratch without replacing the user's runtime; its full test timed out at 40 seconds. Exact actors export-concurrent-08b79e6b-29be-4ff7-aa28-734ddd1040cb and export-concurrent-b40ad14b-1644-496a-b345-e1325fbef81e were cleaned after terminal process results.

Moved the three deliberately rejected schema writes from the Bun/Prisma matcher path to apps/api/scripts/customer-schedule-db-check.mjs, executed through Node and the real PostgreSQL client before the Bun integration. It asserts exact PostgreSQL codes/constraint names for duplicate participants, invalid intervals and invalid all-day boundaries, verifies rejected writes preserve the stored timestamp, and verifies cascade cleanup. This preserves the database acceptance scenarios rather than deleting them. A timestamp-without-timezone is compared as database text to avoid Node pg's host-timezone parsing. The isolated wrapper now uses original Bun 1.4.2/default JIT again, retains its process bound and disables crash telemetry only in that subprocess. Three consecutive complete runs passed the five Node database checks plus 262 Bun integration assertions in approximately three seconds; focused formatting/API TypeScript passed. This isolates the problematic test seam and provides repeatable current evidence, not proof of a Bun runtime fix or full deployed-API stability. Creation UI, native edit/cancel endpoints, recurrence/reminder execution, attachments, authenticated HTTP and broader OKKI parity remain incomplete.

### Reminder configuration form increment (2026-10-10)

- Customer document upload remains governed by customer edit permission, as explicitly confirmed by the user.
- Schedule creation and editing now submit reminder rules through the existing API. All-day presets: same day, 1, 2 or 7 days before at 09:00. Timed presets: at start, 5, 15, 30, 60 or 120 minutes before. Multiple reminders, removal and custom absolute times are supported.
- Existing non-preset rules and absolute timestamp precision are preserved when unchanged. Switching timing mode surfaces incompatible reminder rules and blocks submission until corrected. Invalid custom dates and duplicate reminders are rejected before sending. Pending-save fields stay locked with the existing frozen request.
- Validation: app TypeScript and focused Biome passed; 5 direct form checks covered precision preservation, incompatible timing, empty custom date, duplicate rules and no-reminder defaults.
- Browser save/edit roundtrip has not yet been verified for this increment. Detail reminder descriptions, desktop delivery and business deployment remain pending. Full OKKI parity is not complete.

### Reminder configuration browser acceptance (2026-10-10)

- Added reminder descriptions to production schedule details, including stored timezone for all-day clock and absolute reminders.
- Updated the isolated browser fixture to retain reminder rules through create, update and detail reads, and to preserve the created timezone.
- BSK session nvik tested production components with the isolated in-memory fixture: create an all-day reminder 2 days before at 09:00, read its detail, open edit and verify prefill, select no reminder, save and verify cleared detail. Evidence: .scratch/customer-reminder-create-read-nvik.txt, customer-reminder-edit-prefill-nvik.txt, customer-reminder-cleared-read-nvik.txt.
- Focused Biome and app TypeScript passed. These browser results prove UI roundtrip against the fixture; production database persistence remains covered separately by earlier isolated HTTP tests. Timed, multiple and custom reminder browser scenarios remain pending.

### Timed, multiple and custom reminder browser acceptance (2026-10-10)

- BSK session raii used production form/detail components with the isolated in-memory fixture. Created a timed 08:00–18:00 schedule with 15-minute relative reminder and custom absolute 07:30 reminder, read both in detail, and verified both prefilled on edit.
- Empty custom time blocked submission while retaining inputs and keeping the schedule count unchanged. Entered the valid custom datetime through native keyboard interaction because BSK fill does not support datetime-local inputs.
- Removed only the relative reminder in edit, saved and read detail again: absolute 07:30 reminder remained intact.
- Evidence: .scratch/customer-reminder-custom-empty-raii.txt, customer-reminder-timed-multiple-read-raii.txt, customer-reminder-timed-multiple-prefill-raii.txt, customer-reminder-remove-preserve-custom-raii.txt. BSK session and fixture process stopped after acceptance.
- These results verify browser UI behavior against the fixture. Actual notification timing, business deployment, desktop delivery and full OKKI parity remain outstanding.

### Reminder generation transaction failure recovery (2026-10-10)

- Extended the dedicated SQL integration helper to fail the audit insert after reminder creation and scan-watermark advancement inside the real transaction.
- Verified failure rolls back reminder rows, watermark, business updatedAt and audit. A fresh generation service instance then retries concurrently with the original instance: exactly one notice and exactly one generation audit persist.
- Dedicated database runner passed 11 SQL constraint checks and 444 integration expect assertions; API TypeScript and focused Biome passed. The helper cleanup removes isolated schedule/notices/audits and restores grants.
- This verifies transactional failure/retry and service reinstantiation recovery. Actual process termination/restart, timer lifecycle, desktop delivery and business deployment are still unverified.

### Reminder scanner lifecycle acceptance (2026-10-10)

- Added two focused tests for the production runner with injected database/generation boundaries. A blocked in-flight generation proves a second tick cannot overlap, shutdown remains pending until that work resolves, remaining rows are skipped during shutdown, and further ticks do not query.
- A failure on the first of 21 schedules proves later rows still run, the next batch resumes after the first 20, and the next full cycle retries the failed schedule after recovery.
- Two tests and 11 assertions passed; focused Biome passed. These tests verify runner control flow, not actual database query behavior or operating-system process restart. Earlier dedicated SQL tests cover persistence separately.
- Existing mail desktop observer and browser permission UI were located. Schedule desktop notification delivery and persisted notification preference are not yet connected; closed-app push remains unimplemented. Full customer/mail parity and business deployment remain outstanding.

### Persisted schedule notification preferences (2026-10-10)

- Added per-user CustomerScheduleNotificationPreference with default desktopEnabled=false, positive version constraint and cascading user relation. Migration 20261010100000_customer_schedule_notification_preferences applied only to dedicated 55441 database (97 migrations); business database unchanged.
- Added companies.scheduleNotificationPreferences and saveScheduleNotificationPreferences. Fresh session validation, workspace membership, current company read capability and own-user targeting apply. Saves compare expected version, no-op unchanged saves, map concurrent creation/serialization conflicts, and audit atomically.
- Isolated SQL tests cover defaults, failed audit rollback, enable/disable, stale version rejection, unchanged save and revoked-read denial for query/save. Combined dedicated runner: 453 assertions and 11 SQL constraint checks passed. API/app TypeScript and focused Biome passed; generated 28 routers/333 procedures.
- Prepared shared UI preference component with server reads, stale-save recovery and browser permission state. It is intentionally not mounted until actual desktop delivery is connected; no functional desktop notification claim. Notification observer/feed, browser preference acceptance, true process restart and business deployment remain pending.

### Schedule desktop notification delivery increment (2026-10-10)

- Added companies.scheduleDesktopNotifications with strict startedAt/after/id windows, 200-row chronological pages and a five-second overlap on completed pages. Preference and current recipient/participant/private-company scope are read in one RepeatableRead transaction. Read, canceled and outdated-version notices are excluded; disabled preference returns no page. Fresh-session validation applies.
- Global authenticated layout now mounts the schedule desktop observer. It establishes an initial baseline, follows paged windows, deduplicates, closes notifications when disabled or permission/read failures occur, discards stale in-flight responses on unmount, and uses generic count-only notification text. No customer names or schedule text appear in system notifications.
- Workbench reminder card now mounts persisted preference/browser-permission UI. The isolated browser fixture handles the new preference query/save endpoints for subsequent UI acceptance.
- SQL assertions prove disabled/baseline behavior, active notice retrieval, timestamp/id continuation, invalid future cursor, read/edit invalidation and revoked permissions. Dedicated runner passed 461 assertions plus 11 constraint checks. Observer tests: 3 tests/11 assertions passed. API/app TypeScript and focused Biome passed; generated 28 routers/334 procedures.
- Real OS notification display, preference browser acceptance, large equal-timestamp pagination, delayed transaction commit beyond overlap, multiple-tab deduplication and business deployment remain unverified. Closed-app push is unsupported. Full OKKI parity remains incomplete.

### Notification preference browser and equal-timestamp pagination acceptance (2026-10-10)

- BSK tonx verified the actual preference component in the isolated fixture: default unchecked, toggle enabled, reload and reopen retains checked, toggle disabled reads unchecked. Browser permission remains separately shown as unrequested. Evidence: .scratch/customer-notification-enabled-tonx.txt, customer-notification-refresh-tonx.txt, customer-notification-disabled-tonx.txt. No OS permission prompt was requested. Session and fixture stopped.
- Dedicated SQL seeded 205 additional notices at the same creation timestamp as the original. Production desktop query returns 200 then 6, hasMore/cursor transitions correctly, and combined IDs exactly match all 206 with no duplicates. Seeded records are cleaned through the isolated schedule cascade.
- Added recipientId/createdAt/id index for desktop feed ordering via migration 20261010110000_customer_schedule_desktop_feed_index, applied only to isolated 55441 database (98 migrations). No measured large-scale throughput claim.
- Dedicated suite passed 467 assertions and 11 constraint checks. API TypeScript and focused Biome passed. Real OS display, delayed-commit handling, multiple-tab deduplication, business deployment and full parity remain outstanding.

### Business runtime and preview deployment preparation (2026-10-10)

- Current port inspection confirms preview app 3200/API 3001 are listening, isolated PostgreSQL 55441 is listening, configured business PostgreSQL 55440 is not listening. Docker Desktop processes exist but docker ps did not respond; the specific CLI invocation was terminated. No business migration, service restart or container mutation was performed.
- F drive fell to about 5 MB free. Moved only the downloaded portable distribution's optional pgAdmin 4 directory to C:/Users/Chen/AppData/Local/Temp/AIcrm-runtime-cache/isolated-pgAdmin4 using native Move-Item with resolved source/destination scope checks. PostgreSQL bin/data are untouched. Transfer is still running on unified exec handle 8155 as of this record; F free space has reached approximately 688 MB. Await terminal outcome before treating transfer complete.
- Updated stage-okki-mail-preview.mjs to include CRM components, shared app library and workbench reminder dependencies. Fixed Windows slash duplication and made --check compare target bytes (previously only validated source). Dry run verifies 952 unique source paths, 526 missing target files and 39 changed target files; copies=0. Detailed differences require --details to avoid excessive output. Node syntax check passed.
- Business database recovery/backup, migration, preview source replacement and end-to-end acceptance remain pending. No completed deployment claim.
Transfer completion correction: handle 8155 finished with exit code 0; destination exists and original optional pgAdmin directory is absent. F drive has 751,595,520 bytes free. PostgreSQL binary and data sentinel remain present. The transfer is complete.

### Business database outage bounded diagnosis (2026-10-10)

- Fresh TCP probes: 55440 ECONNREFUSED, 55441/3001/3200 connected. Actual HTTP health: API 503, app sign-in 200. This is evidence of an unavailable business database, not completed deployment.
- Both Docker named-pipe /_ping probes time out after 2 seconds. Docker context metadata remains readable and Desktop processes exist; no conclusion that containers/data were deleted. Repository compose maps 5432/55432, which does not identify the 55440 runtime container.
- Added .scratch/business-runtime-check.mjs with bounded parallel TCP/HTTP/Docker checks and disk free-byte evidence, no response body or environment credentials. --save writes .scratch/business-runtime-status.json. Ran the diagnostic and syntax check.
- Asked user whether Docker Desktop restart is authorized because container inventory cannot be read and other projects may be interrupted. No restart, database recreation, stale-backup restore or business migration performed while that answer is pending. Independent code/isolated acceptance can continue; whole goal remains active.

### Schedule attachment association increment (2026-10-10)

- Read-only OKKI inspection via Tencent BSK session ulya confirmed that both compact and full schedule forms offer attachment drag/drop in the remarks area. The full form also displays an unchecked current-account preference for default full editing. No OKKI data or preferences were saved; session canceled and stopped.
- Added CustomerScheduleAttachment with composite customer/schedule/document foreign keys, and migration 20261010120000_customer_schedule_attachments. Applied only to isolated PostgreSQL 55441 (99 migrations). Business database remains unavailable and unchanged.
- Create/update contracts accept unique documentIds; supplied IDs must reference READY, non-deleted documents belonging to the same customer. Updates preserve attachments when omitted and clear links when explicitly empty. Create hashing canonicalizes non-empty IDs while preserving legacy hashes for omitted/empty attachments. Association and audit changes share the existing transaction and schedule permission checks.
- Detail returns attachment metadata without storage keys. Unlinking preserves the original customer document. Existing document download authorization remains separate; file upload must continue to require customer edit permission, as explicitly selected by the user.
- Dedicated SQL acceptance verifies preservation on edit, detail metadata, invalid-ID rejection without changing links, and explicit unlinking. Suite passed 471 assertions plus 11 constraint checks. Prisma validation/generation, API/app TypeScript and focused Biome checks passed.
- Attachment upload/selection/download UI, attachment create idempotency scenarios, cross-customer database constraint acceptance, status races and attachment-specific audit rollback remain pending. This is a backend association increment, not completed attachment parity or completed deployment.

### Schedule attachment selection and detail UI increment (2026-10-10)

- Added customer-document selection to schedule create/edit, with server search, 20-row pagination, cross-page selected state, editable association removal and the existing contract limit of 100. Selected document IDs are frozen into the existing receipt/retry request alongside schedule fields. Edit preloads attachment metadata from scheduleDetail.
- Detail displays attachment names and download links gated by fresh record download permission. Links use the existing private customer-document route, whose server authorization remains authoritative. Removing a link does not delete a customer file.
- Existing documentList filters READY documents and, with folderId omitted, searches across customer folders. New UI uses shared components, no custom styles/comments/useEffect.
- App TypeScript and focused Biome checks passed. Browser selection/save/reload/error/permission scenarios remain unverified for this increment. Direct upload/drag-drop, auto-association of uploaded results, operational deployment and full OKKI parity remain outstanding; goal stays active.

### Schedule direct upload integration (2026-10-10)

- Reused CustomerDocumentUpload inside the schedule attachment selector. Confirmed successful single-file upload receipts now optionally provide the new document ID/name to the caller, which selects the attachment automatically. Existing callers and folder-upload behavior retain their refresh callback compatibility.
- Schedule uploader checks global and record-level customer update permission and keeps the existing private upload endpoint, size limits, ambiguous-result recovery, cross-tab upload lock and explicit upload action. Folder uploads are hidden for schedules. An unresolved upload is refreshed for inspection without guessing which document belongs to the failed receipt.
- Added optional single-file drag/drop selection to the existing file input. Directory/multiple-file drops are rejected; upload requires the explicit Upload button. This differs from OKKI's remarks-wide drag target and is not a visual-parity completion claim.
- Schedule save, cancel/close and attachment selection are disabled during the upload callback lifecycle. New attachment association is persisted when the schedule is saved; canceling an otherwise idle schedule form leaves the uploaded customer document intact.
- App TypeScript and focused Biome passed. Actual browser file input/drop, byte upload, permission revocation, ambiguous-result recovery and schedule save/reload acceptance remain pending. Business runtime remains unavailable pending the previously requested Docker restart authorization; no deployment or full-goal completion.

### Attachment database and rollback acceptance (2026-10-10)

- Extended dedicated SQL acceptance to inject schedule update audit failure after attachment clearing. Transaction rollback preserves the original link, schedule version and audit count.
- Verified both composite foreign-key sides at transaction commit: wrong association customer rejects; detaching the document from the customer and reattaching it to the schedule rejects. Both failed transactions preserve the original document customer and attachment link. Deferred commit errors surface as DriverAdapterError ForeignKeyConstraintViolation in this installed adapter.
- PENDING/DELETING documents reject explicit association changes without advancing schedule version and are omitted from detail metadata. DELETED documents with a valid deletion timestamp also reject association. The existing document deletedAt constraint prevents invalid READY-with-deletedAt states.
- Dedicated suite passed 486 assertions plus 11 independent database constraint checks. Focused Biome passed. Initial test failures were corrected: the FK test originally collided with the existing primary key, and the deleted-state seed violated the existing check constraint. Final tests exercise the intended guards without weakening them.
- This acceptance uses isolated metadata, not actual uploaded bytes/browser behavior. Browser file upload/save/reload, cross-customer existing-document service rejection, create hash retries and broader parity/deployment remain pending.

### Schedule attachment browser flow acceptance (2026-10-10)

- Extended the isolated schedule fixture with in-memory document listing/upload receipts and schedule attachment association. It receives multipart File metadata but does not persist file bytes or connect to a database/provider. Twenty-two synthetic documents allow paging scenarios; those paging scenarios are not yet browser-verified.
- Tencent BSK fe72f546 session ldui exercised the actual upload/selector/create/detail/edit components. Browser upload of .scratch/schedule-attachment-fixture.txt, explicit Upload, automatic selected association, schedule save, detail filename/download link and edit prefill passed. Removing the association, saving, reloading and reopening detail shows no attachment region.
- This acceptance uncovered an actual integration defect: publishing uploadWorking changed the parent's disabled state, which changed the uploader allowed prop before its mutation started and incorrectly rejected the upload. Separated upload authorization/receipt locking from selection locking using uploadAllowed; rerun passed. Actual server permissions remain authoritative.
- Evidence: .scratch/schedule-attachment-detail-ldui.txt, schedule-attachment-edit-ldui.txt, schedule-attachment-cleared-ldui.txt. Isolated fixture process 46747 stopped; original fixture 62873 stopped before rebuilding. BSK session stop invoked with the CLI's positional session ID.
- App TypeScript and focused Biome passed. Actual bytes/storage/download, drag/drop, revoked permission and ambiguous receipt flows are not covered by this fixture acceptance. Deployment and complete customer/mail parity remain outstanding; full goal remains active.

### Schedule attachment create and retry acceptance (2026-10-10)

- Dedicated SQL uses the actual CustomerSchedulesService.create with a READY customer document. Repeating the identical request returns the same receipt and leaves exactly one schedule and one attachment association. Reusing the request ID while clearing attachments rejects with content conflict.
- Empty documentIds and omitted documentIds yield the same existing receipt, verifying compatibility of the legacy hash path. Injected create audit failure leaves no new schedule for that request ID; association creation is part of the same transaction.
- Isolated suite passed 493 assertions and 11 database constraint checks. Focused Biome passes without warnings after using a fixed request-ID tuple and copying it for Prisma cleanup. API TypeScript rerun completed successfully after fixing the readonly tuple cleanup input.
- Acceptance does not yet cover reordered two-document hash retries, concurrent create with attachments or fresh-role revocation during create. Actual storage/download, broader customer/mail parity and business deployment remain open. Goal remains active.

### Upload result-check lifecycle and runtime revalidation (2026-10-10)

- Result recovery now publishes onWorkingChange while refreshing an unresolved upload, with finally restoring idle. This keeps schedule save/close and attachment selection locked during recovery just as during upload. Focused Biome passed; browser recovery acceptance still pending.
- Bounded live runtime recheck: business 55440 ECONNREFUSED, isolated 55441/API3001/app3200 connected, API health503 and sign-in200; both Docker pipes still time out. Previously requested Docker restart remains unanswered; no service/container mutation.
- F drive has 245,649,408 free bytes. Scoped inspection identifies 4,968,712,250 bytes across 11,704 files in this task's preview .next/dev/cache/turbopack; isolated PostgreSQL pg_wal is only 67,108,864 bytes. Cache is owned by the live supervised app on port3200, so no live-cache deletion/move was attempted. Cache relocation requires coordinating the owning supervisor rather than deleting files beneath the running process. This diagnosis supersedes assuming isolated-test WAL is the main current disk consumer.
- Goal stays active; runtime recovery, browser recovery, storage and full parity remain unfinished.

### Owned preview cache relocation and verified restart (2026-10-10)

- Added .scratch/relocate-preview-cache.ps1. It verifies resolved source/destination scopes, rejects existing links/destination, checks capacity, invokes the existing identity/creation-time guarded preview stop, then moves only owned generated Turbopack cache. It validates file count/total bytes and creates a junction back to the original cache path. Finally restarts the same local supervisor workflow; no Docker/container/database mutation.
- Execution handle 12370 completed exit0. Old supervisor41468 and9 validated descendants stopped; cache11704files/4,968,712,250bytes relocated to C:/Users/Chen/AppData/Local/Temp/AIcrm-runtime-cache/preview-turbopack-20261010. Original F cache path now a junction to that exact target. No source files, database files or customer data were moved/deleted. Count/size equality is inventory verification, not a content hash check.
- New supervisor59232 reports agent53312/API76120/app36596 started. Actual TCP3200/3001/55441 connected; app sign-inHTTP200. F free5,339,340,800bytes. Business55440 remains ECONNREFUSED, APIhealth503, Dockerpipes TIMEOUT. Recovery of preview processes/cache is proven; business database recovery and full deployment are not.
- Docker restart remains subject to the unanswered earlier question because unrelated container impact cannot be inventoried. No duplicate migration/restart was launched while transfer was live. Full customer/mail goal remains active.

### Schedule attachment real storage and fresh permission acceptance (2026-10-10)

- Added dedicated-database guarded acceptance using actual CustomerDocumentUploadService, CustomerDocumentsService and CustomerSchedulesService with a unique OS temporary storage directory. This does not use mocked service authorization or fixture upload responses.
- Authorized upload, wrote six binary bytes through production storage, committed READY metadata/audit through the actual upload service, created a schedule association and read metadata back. documentForOperation plus readVerifiedCustomerDocument returns the exact bytes after size/hash verification.
- Removed company update/download grants while preserving read and schedule create. Fresh download authorization, upload authorize and upload commit all reject; no extra document is persisted and schedule attachment metadata remains readable. Removing read grants makes schedule detail reject.
- Finally removes the isolated schedule/document/audits, restores the original grants and storage setting, deletes the exact generated storage key and verifies the temporary directory is empty before removing it. No business document or database was touched.
- Dedicated suite passed 502 assertions and 11 constraint checks. Focused Biome and API TypeScript passed. This proves service/database/storage behavior, not live browser HTTP streaming, full role matrix, broad OKKI parity or business deployment. Goal remains active.

### Schedule editor preference backend increment (2026-10-10)

- Added separate CustomerScheduleEditorPreference (own userId, defaultFullEditor false, positive version, updatedAt, cascading user relation). It does not share notification preference versions, avoiding desktop observer resets when editing preference changes. False is the local default informed by observed unchecked OKKI current-account state, not proof of OKKI factory defaults.
- Added authenticated companies.scheduleEditorPreferences/saveScheduleEditorPreferences. Fresh membership/customer-read authorization precedes reads and serializable writes. Expected-version conflicts and write races reject; unchanged saves preserve version; writes and audit share a transaction. Actor determines target user, with no editable account ID.
- Added strict-session middleware paths and read-capable mutation routing. Migration 20261010130000_customer_schedule_editor_preferences applied only to isolated55441 (100 migrations); Prisma generated and tRPC generated336procedures. No business migration/deployment.
- Dedicated tests cover default read, injected audit rollback, enable, unchanged save, stale version and disable. Suite passed509assertions plus11constraintchecks. API TypeScript and focused Biome passed; HTTP provider fixture registers the new service.
- Compact/full forms and preference checkbox UI remain to be connected next. Full goal remains active.

### Compact/full schedule editor and preference UI acceptance (2026-10-10)

- Create entry loads fresh editor preference before initializing the form, with loading/error/retry/cancel states. New schedules default to compact when preference false. Full mode exposes recurrence, reminders, participant controls and the default-full checkbox; mode switching retains all form state. Existing schedule edits start full for reviewing stored settings (this choice is not yet verified against OKKI edit behavior).
- Checkbox uses own authenticated preference API with expected version, guarded mutation, authoritative response cache and failure refetch. It does not mutate the current form mode or save schedule data. Upload/receipt locking disables switching and preference editing.
- Tencent BSK fe72f546 session bang verified initial compact mode, Full editor transition, unchecked preference, enable to checked, cancel the unsaved schedule, reload and reopen defaulting full with checked preference. Fixture uses in-memory preference/schedule state and no database/provider writes; real SQL preference semantics were independently verified in the preceding increment.
- Evidence .scratch/schedule-editor-compact-bang.txt and schedule-editor-default-full-bang.txt. Browser session stopped with empty failures; fixture handle20360 stopped. App TypeScript and focused Biome passed.
- Detailed visual fidelity, disable/default-compact browser case, switching with populated advanced fields, preference conflicts and production deployment remain pending. Full customer/mail goal remains active.

### Linked customer and mode-switch retention acceptance (2026-10-10)

- Schedule detail returns the current authorized customer name as companyName, without exposing the internal selected company object. Full create/edit form displays a disabled/read-only linked-customer field; the create company name is supplied by its parent, while edit uses the fresh schedule detail name. Existing customer and calendar scope checks still precede detail retrieval.
- Tencent BSK session hskz verified creating in compact mode, opening full, selecting daily recurrence, switching back compact, saving, then reopening detail showing every1day/noend. Edit preloads daily recurrence and the locked linked customer. This tests preserved recurrence through hidden controls; populated reminder/participant retention remains unverified.
- Evidence .scratch/schedule-editor-retained-recurrence-hskz.txt and schedule-editor-linked-customer-hskz.txt. Session and fixture38728 stopped. API/app TypeScript and focused Biome passed; generated tRPC336procedures updated; isolated SQL suite509assertions plus11constraintchecks passed.
- Browser fixture and production SQL tests provide different scopes of evidence; no live deployment or completed customer/mail parity claim. Full goal stays active.

### Notes-area attachment drop integration (2026-10-10)

- Moved the optional upload drop handlers onto the shared upload Field wrapper and rendered controlled Notes inside it. Schedule notes now advertise attachment dragging, with the existing single-file/directory checks, edit authorization, ambiguous-result recovery and explicit Upload action. Drop selection clears stale native file/folder picker values. Existing document callers keep their default no-drop behavior.
- Notes remains rendered if permission query becomes unavailable; upload disappears but unsaved text remains in the parent state. No custom styles/comments/useEffect were added.
- Tencent BSK emda attempted native drop onto the observed Notes textbox after scrolling and fresh observation. Tool refused before delivery because its action point hit BROWSER-SKILL-OVERLAY; read-only rectangle/hit-target inspection confirmed that exact overlay. No bypass or synthetic drop was used. Real notes drop acceptance therefore remains unverified.
- Ordinary picker upload through the revised component passed: notes text remains unchanged and confirmed file becomes a selected attachment. Evidence .scratch/schedule-notes-upload-emda.txt. Session and fixture86439 stopped. App TypeScript and focused Biome passed.
- Explicit upload after drop remains a documented difference from unverified OKKI automatic-drop behavior. Visual fidelity, native drop, live deployment and full customer/mail goal remain open.

### Fresh editor preference revocation acceptance (2026-10-10)

- Added real SQL/service tests after removing the isolated actor's grants. Editor preference read and save both reject; stored preference version remains2 and editor audit count is unchanged. Tests use the fresh authorization path rather than client-cached permission flags.
- Dedicated suite passed513assertions and11constraintchecks; focused Biome passed. Tests restore the isolated actor's original grants and remove preference/audit fixtures through existing cleanup.
- Remaining desktop feed delayed-commit/multi-tab delivery semantics, form visual fidelity and native notes drop, production recovery/deployment, full cross-role parity and mail/provider verification are still open. This permission increment does not complete the full objective.

### Desktop reminder click destination (2026-10-10)

- Authenticated layout supplies its verified route slug to the desktop observer. Observer identity includes user/slug/language; clicking a schedule notification focuses the existing window, routes to the workspace overview #schedule-reminders anchor and closes the notice.
- Added stable id to the actual workbench reminder Card. The overview renders this component through DashboardSummary/WorkbenchPriorities; the destination is the existing workspace root, not an invented /workbench route. Existing fresh reminder permissions still determine whether the card appears.
- App TypeScript and focused Biome passed. Native OS notification click/navigation/anchor timing remains unverified; no permission prompt or synthetic Notification object was used. Delayed commit/multi-tab delivery, deployment, full customer/mail parity remain outstanding. Goal stays active.

### Desktop delivery acknowledgement backend increment (2026-10-10)

- Added separate desktopDeliveredAt and partial pending-delivery index (migration20261010140000, isolated55441only,101migrations). It does not set reminder readAt. New authenticated acknowledgement mutation validates unique1..200 IDs, fresh own recipient/customer/calendar permissions and current schedule version, then updates delivery metadata with audit in one serializable transaction. Disabled desktop preference returns zero; repeat acknowledgements are no-ops.
- Desktop input optionally enables acknowledgedDelivery. That mode filters confirmed notices and resets a completed page scan to startedAt, so a late-visible row earlier than the old moving cursor can be found on the next scan. Legacy clients retain the existing time-overlap query behavior until the observer is migrated.
- SQL tests verify advanced cursor resets to start, next scan finds the earlier still-pending notice, audit failure leaves delivery timestamp null, first/repeat acknowledgements report1/0, confirmed notices disappear from acknowledgement feed while remaining unread in normal reminder feed. This tests scan recovery, not a controlled real delayed transaction commit.
- Browser observer is not yet connected to acknowledgement mode; multiple-tab races and OS delivery remain unresolved. Full goal remains active; no business migration or deployment.

### Desktop observer acknowledgement integration (2026-10-10)

- Browser reader now enables acknowledgedDelivery; successful Notification construction queues IDs for the authenticated acknowledgement mutation. Same-tab pending acknowledgements are retained and retried after a freshly authorized feed read. Failed acknowledgements keep the scan cursor and dedup state, avoiding same-tab re-display. Successful acknowledgements release dedup entries because the server excludes confirmed records.
- Notification construction failure/read errors preserve the existing watch window for retry while closing the active notice. Foreign-user responses, revoked browser permission, changed preferences and unsubscribe still reset/close. A successful constructor means browser accepted the notification request, not proof of native OS display.
- Added tests for failed acknowledgement then retry without another popup and notification-constructor failure followed by successful retry. Observer suite5tests/20assertions passed, focused Biome and app TypeScript passed. Preceding backend suite521assertions/11constraints and API TypeScript passed.
- Multiple-tab race before acknowledgement, controlled delayed SQL commit, native OS display/click, browser reload recovery and production migration/deployment remain unverified. Full customer/mail goal remains active.

### Controlled delayed SQL commit acceptance (2026-10-10)

- Dedicated test holds a real SQL transaction open after inserting a due notice with createdAt09:45:20. A second transaction reads the desktop feed with cursor09:46 while the insert is uncommitted and sees no items. After releasing and awaiting commit, the next acknowledgement-mode scan from returned startedAt finds the late-visible notice.
- This is actual transaction visibility evidence rather than only preseeded old metadata. It does not require sleeping: the test barriers control commit order. Failure cleanup releases and awaits the transaction, deletes the exact notice, and races insert-ready against transaction failure to avoid an orphaned blocked test.
- Dedicated suite passed523assertions plus11constraintchecks, focused Biome passed. Native OS display/multi-tab races/browser reload and deployment remain unverified. Full goal remains active.

### Desktop single-tab leader implementation (2026-10-10)

- Added lifecycle-managed desktop leader using the browser's exclusive Web Lock keyed by account. Only the lock holder mounts the notification observer; queued tabs wait until release. Last unsubscribe aborts queued acquisition and resolves a held lease. Generation checks prevent stale queued callbacks from becoming active.
- Release handle is installed before notifying subscribers so synchronous unmount cannot strand a lock. Browsers without Web Locks retain prior per-tab behavior; cross-tab deduplication is not guaranteed there.
- Leader lifecycle tests and observer tests passed7tests/26assertions. App TypeScript and focused Biome passed. Tests substitute lock acquisition; real browser multi-tab takeover/native notification behavior remains to be verified.
- Leader takeover/reload currently establishes a new watch baseline; late unconfirmed notices from a previous session may remain in the unread reminder feed without a new desktop notification. Durable watch-window recovery remains open, along with live deployment and broader customer/mail parity. Goal stays active.

### Real browser lock contention and takeover acceptance (2026-10-10)

- Added isolated leader probe using production createScheduleDesktopLeader and real navigator.locks. It renders lock status and mount/unmount controls without notifications, database or provider actions.
- Tencent BSK fe72f546 sessions qcrb/gjzj opened two same-origin fixture pages. qcrb held the lock, gjzj waited. Stopping qcrb coordinator made gjzj hold it. Restarting qcrb coordinator made it wait. Closing gjzj session/window released the native browser lock and qcrb took over.
- Evidence .scratch/schedule-leader-waiting-gjzj.txt, schedule-leader-takeover-gjzj.txt and schedule-leader-close-takeover-qcrb.txt. Both sessions stopped with empty failures; fixture69125 stopped. App TypeScript and focused Biome passed.
- This proves native same-profile/same-origin lock exclusion and lifecycle takeover for the shared manager, not actual notification delivery/count across tabs. Unsupported Web Locks fallback, durable baseline recovery, browser freeze, native OS display and production deployment remain open. Full customer/mail goal remains active.

### Desktop watch-window recovery implementation (2026-10-10)

- Added a local checkpoint scoped by authenticated account and workspace. It stores only the server-established start timestamp and notification preference version, without customer content, notice IDs or credentials. Loading occurs when the observer subscribes; unavailable storage and malformed records fall back to a fresh baseline.
- Reload or leader takeover resumes from the saved start, rescanning the full window rather than persisting a later pagination cursor. Every response still undergoes account/browser permission checks and fresh server authorization. Preference changes, disabled notifications and rejected account/browser permission clear the checkpoint. Unmount preserves it for takeover.
- Added tests for baseline establishment, unsubscribe/reconstruction with pending delivery, changed preference suppression, separate storage keys, invalid records and denied storage. Combined observer/leader tests passed 9 tests and 39 assertions; App TypeScript and focused Biome passed.
- Real browser checkpoint reload/takeover and native notification display remain unverified. A display accepted before an acknowledgement is lost may be repeated after takeover; this deliberately avoids treating an unconfirmed attempt as confirmed delivery. Storage unavailable fallback cannot guarantee recovery. No business database migration or preview deployment was performed; full customer/mail goal remains active.

### Desktop recovery failure-state acceptance (2026-10-10)

- Reconstructed a production observer after failed delivery acknowledgement. The new observer reads the saved baseline, redisplays the still-pending item and acknowledges it; the next fresh empty feed does not redisplay. This confirms recovery favors retry over silently losing an unconfirmed attempt, rather than claiming exactly-once delivery across reconstruction.
- With a saved baseline, disabled server preferences, a foreign-account response and denied browser permission each clear the checkpoint and suppress display. Denied browser permission also suppresses the feed request. Combined observer/leader tests now pass 11 tests and 54 assertions; focused Biome passes.
- These tests exercise actual observer state transitions with controlled feeds/storage; real HTTP authorization and native browser storage/notifications are distinct acceptance scopes. No business deployment or full parity completion is claimed.

### Real browser checkpoint recovery acceptance (2026-10-10)

- Added an isolated recovery probe using production observer/checkpoint code and real browser localStorage under a dedicated fixture key. Reminder feed and display callback are explicitly simulated; no database, provider or native system notification is used.
- Tencent BSK fe72f546 session rail: first baseline showed 0; observer reconstruction showed 1 pending simulated reminder; full page navigation/reload then reopening the probe showed 1; clearing the fixture baseline and reconstructing showed 0. Evidence: .scratch/schedule-recovery-rebuilt-rail.txt, schedule-recovery-reloaded-rail.txt, schedule-recovery-cleared-rail.txt.
- Browser session stopped successfully; fixture20904 stopped. Probe App TypeScript and focused Biome passed before execution. This proves real local storage persistence and recovery for the production observer, not real HTTP delivery or native notifications. A fixture-only timestamp/version checkpoint remains available under its dedicated test key; no customer data or delivery identifiers are persisted there.
- Latest bounded runtime check: business55440 ECONNREFUSED; isolated55441/app3200/API3001 listen; app200/API health503; both Docker engine probes TIMEOUT. Docker restart approval remains pending. No business migration or deployment, full goal remains active.

### Fresh OKKI schedule editor observation (2026-10-10)

- Tencent BSK fe72f546 session yfgu navigated through collaboration > schedules. The current October view returned zero schedules, so existing recurring-item edit/exception behavior cannot be verified from that view.
- Opened new schedule without entering content or submitting. Compact mode showed content/date/all-day/notes and full-edit action. Full mode additionally showed recurrence, reminders, linked object (customer), required participants and unchecked default-full-edit checkbox. Notes placeholder explicitly says attachments can be dragged there for quick upload. Snapshot .scratch/okki-schedule-full-editor-yfgu.txt.
- Cancelled the unsaved dialog and stopped the session with empty failures. No OKKI records, preferences or permission changes were saved. No conclusion is made about factory defaults, rich-text internals, single-occurrence edits or real attachment execution from these visible controls.

### Docker failure read-only diagnosis (2026-10-10)

- Current process inspection finds Docker Desktop/backend processes still present and responsive to the Windows process query; this does not prove engine health. com.docker.service is stopped while vmcompute and WslService are running. No services or processes were changed.
- The backend log contains a 2026-10-05T05:48:15Z Linux/WSL shutdown request caused by failure writing vm/init.log with “Insufficient system resources exist to complete the requested service.” A stopping event follows. Later host metadata queries time out. These historical lines supply a concrete resource-related failure clue, not proof of the present root cause or data loss.
- Combined with fresh engine ping timeouts and business55440 ECONNREFUSED, recovery requires engine diagnosis/restart before business migration or deployment. Existing restart approval remains unanswered; no restart, container mutation, volume repair or backup restore was attempted. Broader independently actionable parity work remains available, so the full goal is not marked blocked or complete.

### Attachment parent-customer deletion database acceptance (2026-10-10)

- Added an exact-ID isolated fixture containing a customer, schedule, pending document metadata and composite attachment association. Committed fixture creation first, then deleted the parent customer in a separate real transaction to exercise final commit constraint checking.
- Verified schedule count zero, attachment association count zero and preserved document companyId null. Thus schedule cascade and document SetNull do not conflict with the deferred composite attachment foreign keys in this case. Exact fixture cleanup runs in finally; no physical file is created by this new case, and no business customer is deleted.
- Guarded isolated55441 suite passes 526 assertions plus 11 PostgreSQL constraint checks; focused Biome passes. This is database relationship acceptance, not customer-delete API permission, actual READY-file lifecycle cleanup or full OKKI deletion-policy parity. Full goal remains active.

### Schedule attachment upload permission refresh fix (2026-10-10)

- Compared the schedule attachment uploader to the existing customer document uploader. On a definitive 401/403 response, schedule attachments refreshed global access only, leaving per-record permissions cached until the polling interval.
- Updated the rejection callback to refresh global access, invalidate active record-permission queries and refresh the attachment list together, matching the existing document workspace recovery. Fresh backend authorization remains authoritative; no grant or access scope changes.
- App TypeScript and focused Biome pass. Native browser withdrawal during an actual upload remains unverified; no separate low-impact implementation-mirroring unit test was added. Full parity and business deployment remain incomplete.

### Schedule upload record revocation browser acceptance (2026-10-10)

- Extended the isolated schedule fixture with a record-only revocation scenario: global company/update stays granted; an upload POST returns403 and the subsequent fresh recordPermissions returns update=false. No uploaded fixture document is added on this path.
- Tencent BSK fe72f546 session athz opened production schedule create for that fixture customer, selected an actual local test file through the native picker, and clicked upload. Observed permission-change alert and immediate disabled file picker/upload button after the refusal. Evidence .scratch/schedule-upload-revoked-athz.txt.
- Browser session stopped with empty failures; fixture50507 stopped and its in-memory state discarded. Focused Biome passes. This validates production client behavior through a controlled HTTP rejection; real deployed server withdrawal during a streamed write and actual role mapping remain separate unverified requirements. Full goal remains active.

### Editor default disable and notes retention browser acceptance (2026-10-10)

- Tencent BSK fe72f546 session jlrt used production create/editor preference components against the isolated HTTP fixture. Entered notes in compact mode, switched to full, enabled default-full, then switched back to compact. Notes remained unchanged.
- Cancelled the unsaved schedule; reopened and observed full mode with default checkbox checked. Unchecked it, observed the confirmed unchecked state, cancelled and reopened; the new dialog was compact with full-edit action. No schedule was submitted.
- Evidence .scratch/schedule-editor-notes-retained-jlrt.txt, schedule-editor-default-off-jlrt.txt, schedule-editor-default-compact-jlrt.txt. Session stopped with empty failures and fixture85967 stopped. Preference writes were fixture memory only; actual database persistence has separate existing SQL evidence. Conflict/error browser behavior and business deployment remain open; full goal remains active.

### Editor preference version conflict browser acceptance (2026-10-10)

- Added opt-in --editor-preference-conflict fixture mode: first save encounters a newer server preference version and returns409 through the existing contract; subsequent reads return that newer state. No production behavior was changed.
- Tencent BSK fe72f546 session khjj opened full editor and checked default-full. The controlled conflict left the checkbox unchecked and displayed the conflict message. A second explicit user click succeeded with refreshed version, checkbox checked and no conflict alert.
- Evidence .scratch/schedule-editor-preference-conflict-khjj.txt and schedule-editor-preference-retry-khjj.txt. Session stopped with empty failures, fixture39569 stopped, focused Biome passed. No schedule was submitted and fixture preferences were in-memory only. This proves client recovery through controlled HTTP conflict, not concurrent real-user persistence or deployed role behavior. Full goal remains active.

### READY attachment parent deletion coverage (2026-10-10)

- Extended the parent-customer deletion fixture to run separately for PENDING and READY document metadata. Each case commits the parent/schedule/document/link first, then deletes the parent and verifies no schedule/link remains while the preserved document is detached.
- Guarded isolated55441 suite passes 529 assertions plus 11 database constraint checks; focused Biome passes. Exact-ID fixtures are cleaned in finally. READY here is database metadata, not a physically uploaded file; actual storage cleanup, delete API authorization and deployed behavior remain unverified. No business records or schema changed, full goal remains active.

### Foldered attachment parent deletion coverage (2026-10-10)

- Added a separate READY document case in a child folder beneath a root folder, linked to a customer schedule. Parent customer deletion commits despite folder/document and folder-tree NO ACTION composite foreign keys; verified both folders, schedule and attachment association removed, document detached.
- Isolated55441 suite passes 533 assertions plus 11 PostgreSQL checks; focused Biome passes. This closes the nested-folder commit-order database concern for the tested shape. It does not prove orphan storage recovery, physical file deletion, arbitrary-depth directory scale or real customer-delete authorization. Fixtures cleaned, no business changes, full goal remains active.

### Detached document lifecycle gap and detection (2026-10-10)

- Source verification shows customer deletion only detaches documents; recovery scans DELETING only. Detached READY files therefore remain referenced metadata and are not automatically removed. Retention versus deletion policy is now requested from the user; no automatic removal is inferred while that answer is pending.
- Added detachedCount to the existing paginated READY storage inspection and its internal recovery warning. This detects detached metadata alongside missing/invalid storage without changing status, authorization or removing files. Counts are per inspection page, not a full database total.
- Actual isolated storage reconciliation test passes 14 assertions, including three detached READY rows with real valid/missing/invalid storage cases and preservation of all referenced statuses. API TypeScript passes. Biome passed with an existing unrelated non-null assertion warning in deletion pagination; no new warning introduced. Full cleanup policy, restore UI, physical deletion and deployment remain open.

### Customer delete action authorization verification (2026-10-10)

- Traced companies.delete through AccessService mutation/action classification and assertCompanyAccess write scopes. The deletion procedure is mapped to company/delete, and service scope checking consumes the resulting write scope; a read helper name alone does not establish a permission defect.
- Added real isolated role test with company/read/update/download grants but no delete: requesting companies.delete context rejects and the exact customer remains present. The same grants continue through the existing upload acceptance. Full suite passes 535 assertions plus 11 database checks; focused Biome passes.
- This proves fresh action classification/role rejection in the policy service, not a deployed authenticated delete HTTP request or concurrent revocation during the transaction. No deletion access was granted and no business data changed. File retention decision and business recovery approval remain pending; full goal remains active.

### Confirmed upload versus list-refresh failure handling (2026-10-10)

- Shared CustomerDocumentUpload previously allowed onUploaded list-refresh failure to propagate through mutation success handling, making an already confirmed upload look failed. Now catches only that post-confirmation callback failure and explicitly states the file was uploaded but list refresh failed.
- Added a separate retry-refresh action, which calls the existing refresh callback without another upload POST or guessing attachment IDs. Pending/unconfirmed upload handling remains separate. Successful refresh clears the warning; refresh failure preserves it. Upload/refresh working state still disables enclosing schedule save.
- App TypeScript and focused Biome pass. Controlled browser refresh failure and retry remain to be verified; backend confirmation and streamed-upload status are not changed. No business deployment, full goal remains active.

### Confirmed upload list-refresh recovery browser acceptance (2026-10-10)

- Added opt-in --upload-refresh-failure fixture mode: upload confirms one document, next documentList request fails once, later refresh succeeds. Dedicated read-only fixture counter reports upload POST count without exposing file content.
- Tencent BSK fe72f546 session cifl selected the local test file with native picker and uploaded through production schedule attachment/uploader components. Observed explicit uploaded/list-refresh-failed alert, selected attachment preserved and retry-refresh action. Clicking it restored the list and removed the warning. Fixture counter remained uploadRequests=1.
- Evidence .scratch/schedule-upload-refresh-failed-cifl.txt and schedule-upload-refresh-recovered-cifl.txt. Session stopped with empty failures; fixture38141 stopped. Focused Biome passes. This proves client behavior on controlled HTTP success followed by query failure, not actual business storage availability or deployed permissions. No schedule submitted, full goal remains active.

### Runtime/cache revalidation (2026-10-10 01:02 UTC)

- Bounded runtime probe still finds business55440 refused and API health503, while isolated55441/app3200/API3001 listen and app returns200. Both Docker engine probes time out. These are fresh terminal probe results, not evidence of a live background recovery job.
- Confirmed the preview cache junction still resolves to its intended C temporary cache directory. Current cache inventory is 11,781 files / 4,826,615,031 bytes, below the original relocated 4,968,712,250-byte total; the cache has not grown into the suspected missing-space source. No additional move or deletion is justified by this evidence.
- No process restart, Docker change, filesystem deletion or business migration was performed. Independent parity work remains available; Docker restart and detached-file retention decisions remain pending. Full goal stays active.

### Multi-specification creation UI and authenticated axes acceptance (2026-10-10)

- Catalog now has a new multi-specification creation entry. The basic information form includes paginated specification options, controlled selections, server preview with 50-row pages, 1000-combination validation and a single products.create request carrying expected specification versions from the preview. Save remains disabled until a valid preview is ready. A version conflict offers re-preview without discarding basic information.
- Real Better Auth / Nest HTTP suite passes 149 assertions: unauthenticated axes creation 401; stale specification version 409 leaves no atomic product; read/create without update successfully creates a product and two variant rows. Temporary parent deletion clears references before later configuration acceptance, and finally cleans unknown test leftovers.
- Shared selector uses project UI components and event/query state, with no useEffect or style overrides. New creation browser acceptance, inline custom specifications, creation-time per-row data, images/code handling and full goal remain outstanding. No business deployment changed.

### Atomic multi-specification product creation API (2026-10-10)

- products.create now accepts optional specification axes with expected specification versions. Parent creation, automatic number allocation, variant/selections batches and creation audit occur within one Serializable transaction. Creation requires fresh read/create access, preserving independent manual-code authorization; no edit grant is required for a new multi-specification product.
- Extracted shared persistProductVariants transaction helper used by both creation and existing-product initialization. It validates organization-scoped specification/value references, versions and 1000-combination limit, then performs bounded batches. Existing-product initialization retains its separate read/update authorization and version increment.
- Isolated create suite passes 30 assertions, including successful parent/version 1 plus two variants, stale specification/oversize/audit failures leaving no atomic product or selections and restoring the number sequence. Configuration suite passes 135 assertions (including 1000 / 32000 boundary); authenticated HTTP regression passes 144 assertions after extraction. Router generation remains 29 routers / 358 procedures.
- New multi-specification creation UI and direct authenticated HTTP acceptance of the axes input remain outstanding. No database migration or business deployment changed; full goal remains active.

### Product variant editor failure, conflict and cost clearing browser acceptance (2026-10-10)

- Added opt-in --variant-cost saved-data fixture and --variant-update-conflict-once concurrent-change fixture. Conflict increments fixture parent/variant versions and replaces the target note before returning 409; no business records are involved.
- Tencent BSK fe72f546 session aznj changed a saved note and price, observed injected failure retaining both draft fields while confirmed table values stayed unchanged. Explicit reload/discard restored saved fields even with unchanged version. A subsequent note edit hit the injected version conflict and preserved the local draft until explicit reload loaded the other member's note.
- Clearing the amount then saving removed both target cost and currency, preserved the refreshed other-member note and enabled state, and left Blue cost 12.34 USD/version 1 untouched. Fixture state recorded three requests (failure/conflict/success), target/product versions 3 and null cost pair.
- Evidence .scratch/product-variant-details-failed-aznj.json, product-variant-details-conflict-aznj.json and product-variant-details-cost-cleared-aznj.json. Focused Biome passes. Session stopped without failures; fixture 9873 shut down and process exited zero. Browser scenarios use controlled HTTP; actual transaction rollback/constraints are covered by isolated database acceptance. Full goal remains active, with images/codes/packaging, broader product functions and business deployment incomplete.

### Product variant details editor and successful browser save (2026-10-10)

- Detail table displays notes, description and exact decimal cost/currency. Edit access exposes a per-row editor with explicit amount/currency validation, blank amount clearing the pair, retained state on mutation error and reload/discard action. Opening an editor disables basic editing, toggles and other editor entry points; unsaved basic edits block opening it.
- Editor reload uses an explicit revision key so even an unchanged server version resets the failed mutation and discarded fields. Automatic mutation retry is disabled. Configured currency management remains unimplemented; currency entry currently uses a three-letter code.
- Tencent BSK fe72f546 session ysfl edited Red notes/description and amount 123.123456 with currency usd. The field normalized USD, and successful save displayed exact 123.123456 USD plus both texts. Fixture state confirmed only Red version 2 changed, Blue retained empty texts/null cost/version 1 and enabled state unchanged. Evidence .scratch/product-variant-details-saved-ysfl.json. BSK fill reported value mismatch because of uppercase normalization; observed result and fixture state confirm the intended uppercase value.
- App types and focused Biome pass. Session stopped without failures; fixture 6483 shut down and process exited zero. Failure recovery, cost clearing and version-conflict browser cases remain outstanding; images/codes/packaging and complete goal remain incomplete. No business deployment changed.

### Product variant notes, description and cost persistence (2026-10-10)

- Confirmed recorded OKKI multi-specification table includes product notes, description and tax-inclusive cost currency columns. Added variant notes/description and optional Decimal(18,6) cost/currency storage; migration 111 applied only to isolated 55441. Paired price/currency, nonnegative amount, uppercase three-letter currency and text-length constraints are database enforced.
- updateVariant accepts partial details plus optional enabled state, preserving omitted fields and requiring an actual supplied field. Amount arrives as a decimal string with at most 12 integer / 6 fractional digits; detail returns a string to preserve exact precision. Those numeric limits and currency validation are project rules, not proven OKKI settings.
- Isolated configuration suite passes 135 assertions, including maximum precise amount 123456789012.123456, text round-trip, enabled state preserved, audit failure rollback, negative/over-precision input rejection, database negative/unpaired rejection and clearing cost while retaining notes. Authenticated HTTP regression remains 144 assertions and passes with the new schema.
- Prisma validate/generate pass. Cost editor UI, configured currency choices, real OKKI row editing behavior and business migration/deployment remain outstanding; full goal stays active.

### Product variant enabled-state UI and browser acceptance (2026-10-10)

- Detail table now exposes enabled-state checkboxes only with effective edit access. Requests use current parent/variant versions; pending/error states disable all toggles. Failed saves keep the confirmed state and offer an explicit detail reload. Unsaved basic information blocks toggles and displays a save-first explanation; pending toggles disable basic editing. Automatic mutation retry is off.
- Tencent BSK fe72f546 session ucnt verified injected first disable failure, original Red enabled state retained and toggles disabled; reload then explicit disable succeeded, Red version 2 / product version 2 / Blue unchanged. Blue enable subsequently succeeded. Editing the Chinese name then disabled both toggles while preserving the unsaved field value.
- Evidence: .scratch/product-variant-state-failed-ucnt.json, product-variant-disabled-ucnt.json, product-variant-enabled-ucnt.json and product-variant-dirty-blocked-ucnt.json. App types and focused Biome pass. Session stopped without failures; fixture port 11491 shut down and process exited zero. This is controlled browser acceptance; full row editing/prices/images and business deployment remain incomplete, full goal active.

### Product variant enabled state API (2026-10-10)

- Added products.updateVariant with explicit product/version and variant/version expectations. Fresh read/update authorization, organization/product membership, state change, both version increments and audit run in one Serializable transaction. Same-state requests return unchanged versions; stale requests still conflict. No database migration needed.
- Isolated configuration suite passes 119 assertions, including successful disable, stale parent/variant versions, missing variant, no-op, revoked edit and injected audit rollback of state plus parent version. API types pass; generated router has 29 routers / 358 procedures.
- Enabled-state UI and its browser acceptance remain to implement; complete variant editing/pricing/images and full goal remain incomplete. No business deployment changed.

### Product specification builder browser save recovery (2026-10-10)

- Extended opt-in browser fixture to serve specificationOptions/previewVariants/createVariants and inject one confirmed save failure. Variant request count is reported in fixture state.
- Tencent BSK fe72f546 session rgcf selected Red/Blue, observed two ordered preview rows, then first save failure with selections/preview retained and save disabled. Reload preserved both selections; explicit second save refreshed detail to two enabled variants and removed the initialization builder. Fixture state showed version 2 / two variant rows / variantRequests 2 / basic updates 0.
- Evidence: .scratch/product-variant-preview-rgcf.json, product-variant-save-failed-rgcf.json and product-variant-save-success-rgcf.json. Session stopped without failures; fixture 8945 shut down and process exited zero. This is controlled HTTP/browser acceptance, not business deployment or real storage. Dirty-draft and version-race browser scenarios remain outstanding, as do full variant editing/prices/images and the overall goal.

### Existing product specification builder implementation (2026-10-10)

- Added production ProductVariantBuilder for products without variants: paginated specification options, value checkboxes, server preview, 50-row preview pages, 1000-combination validation and versioned createVariants save. It appears only with effective product edit permission. Existing variants remain read-only pending full row editing.
- Preview accepts an optional productId. Existing-product previews require fresh read/update access and an organization-scoped existing product; new-product preview keeps read/create access. Real Better Auth / Nest regression passes 139 assertions, including read/create denied for existing-product preview, read/update allowed, and missing product 404. API types pass.
- Basic information edits mark the draft dirty and disable specification saving to avoid discarding a basic information draft when product version refreshes. Pending specification save disables basic information editing. Save errors retain specification selection and offer reload; automatic mutation retry is disabled.
- Browser selection/save/conflict recovery acceptance remains outstanding. Inline custom specification creation, atomic new multi-spec product creation, variant row editing/prices/images and full goal remain incomplete. No business deployment changed.

### Product variant 1000-SKU persistence boundary (2026-10-10)

- Added real isolated-database boundary acceptance: 32 specification axes with 10 x 100 x single-value remaining axes produce 1000 variants / 32000 selections, all readable in position order. 11 x 100 is rejected before writes and leaves product version 1 with zero variants.
- Initial sequential variant inserts timed out the 20-second suite. Replaced them with in-transaction batches of 500 variants and 1000 selections, preserving UUID identities, combination hashing, fresh permissions, optimistic versions and transactional audit. Response still exposes only id/position/enabled/version.
- Configuration suite passes 110 assertions in 9.29 seconds; authenticated HTTP regression passes 136 assertions. The 9.29-second timing is for the whole isolated suite, not a production latency guarantee. Updated selector fixture query to pageSize 100 because newly seeded boundary specifications exceed the original first-page size.
- No business migration or deployment changed. Full multi-specification editor, per-row data and whole goal remain incomplete.

### Product variant read-only browser acceptance (2026-10-10)

- Added opt-in --variants browser fixture with ordered Red/enabled and Blue/disabled combinations. Tencent BSK fe72f546 session fwhw exercised the production ProductsCatalog and ProductDetail components with read-only grants.
- Observed disabled basic information fields, no save action, and the specification table showing two combinations in order: 1 颜色：红色 启用; 2 颜色：蓝色 停用. Evidence: .scratch/product-variant-detail-readonly-fwhw.json.
- Session stopped with no failures; fixture port 7689 shut down and process exited zero. App types pass after fixture changes. This verifies controlled browser rendering and read-only presentation; actual authorization is covered separately by isolated authenticated HTTP tests. Full variant editing, pricing/images and business deployment remain incomplete; full goal remains active.

### Product variant detail reading and display (2026-10-10)

- Product detail now includes ordered variants and their ordered specification/value references, enabled state and versions, within the existing fresh read authorization and organization-scoped RepeatableRead transaction.
- Product detail sheet adds shared-table display of sequence, specification names/values and enabled state, including an explicit empty state. No edit actions or price/image fields are represented as complete.
- Real Better Auth / Nest HTTP suite passes 136 assertions, including successful generation followed by detail reading of Red/Blue in order with the expected specification IDs and enabled state. API types pass. Browser rendering remains to be verified; business deployment and full goal remain incomplete.

### Product specification selector access (2026-10-10)

- Added products.specificationOptions for product read permission, with organization-scoped search, pagination, ordered values and specification versions in a RepeatableRead transaction. Configuration listing and mutation remain protected by manage permission; selection does not grant configuration access.
- Isolated configuration suite passes 102 assertions, including readable options without manage, revoked read rejection and disabled account rejection. Real Better Auth / Nest HTTP suite passes 133 assertions, including selector access, no-session rejection and revoked session rejection. Generated router has 29 routers / 357 procedures.
- This supplies the multi-specification editor selector API; the editor itself and full goal remain incomplete. No business database or deployment changed.

### Product variant authenticated HTTP acceptance (2026-10-10)

- Isolated 55441 real Better Auth login and Nest/tRPC HTTP acceptance now covers createVariants: unauthenticated 401, read/create without update 403, stale specification version 409, successful two-row creation with two selections and product version increment, stale product version and repeated initialization 409.
- Deleting a referenced specification or value returns 409; the failed value deletion rolls back the specification version increment. Temporary product removal cascades variant references and permits subsequent configuration acceptance. Fixtures and variant audit records are cleaned in finally.
- Product catalog update suite passes 1 test / 130 assertions. This verifies initial variant persistence and authorization, not the complete OKKI multi-specification editor, pricing, packaging, images, or business deployment. Full goal remains active.

### Customer upload permission decision confirmed (2026-10-10)

普通成本直接SQL与真实HTTP补验（2026-10-10）：Node/pg边界脚本扩展至16检查，拒绝成本负数/NaN/币种或金额单边缺失/小写币种，合法999999999999.123456精确存储，最终rollback清理0。真实Nest/BetterAuth/tRPC整组173断言通过：普通创建成本作为组合子项精确快照；NaN/缺币种/七位小数400；组合固定成本可授权更新，详情strict成本契约精确读取；撤权后的定价/成本清除403，数据库原成本55.123456和双阶梯保留。helper finally恢复权限/序列、关闭应用、清理会话/账号/产品引用与审计。混合币种求和、成本source后续重算、真实部署尚未证明，目标active。

OKKI组合含税成本模式补证（2026-10-10）：腾讯BSK zwqw只读进入交易→新建组合→选择现有Always Happy子产品→未保存新建表单。初始固定成本模式checked，成本币种CNY。选择“按子产品含税成本价总计”后该radio checked，币种combobox disabled、成本spinbutton disabled，显示CNY0。首次表单被锚点定位引导遮罩挡住，点击“我知道了”关闭引导后观察；未填写产品名/成本、未提交保存。明确取消新建并停止会话，失败列表为空。证据 .scratch/okki-bundle-cost-default-zwqw.json、okki-bundle-cost-sum-zwqw.json。证明该模式与计算字段只读，不能单凭一个CNY0案例证明缺失成本按0、混合币种换算、数量乘数、子项后续变更重算或角色授权。组合成本求和仍待这些来源行为补证与实现，目标active。

同版本冲突保护补验（2026-10-10）：fixture新增--conflict-same-version；BSK qxwd、fixture52315，输入成本55.123456后确认409，服务器version1/updates0，草稿保留且保存disabled，放弃基本信息/价格/成本的说明可见。明确重新加载后原123.123456恢复、冲突消失且保存可用，即便version仍1；输入77.000001后明确保存，state updates1/version2/USD77.000001。证据 .scratch/product-conflict-disabled-qxwd.json、product-conflict-same-version-reloaded-qxwd.json、product-conflict-same-version-state-qxwd.json。会话清理失败为空、fixture退出0。此补齐上一轮同版本UI保护待验，不证明真实数据库并发，完整目标active。

成本冲突/加载/清除浏览器验收与提交保护（2026-10-10）：BSK zmbh、--cost --conflict夹具52789，修改为CNY55.123456后注入版本409，本地成本保留。明确重新加载恢复服务器USD123.123456；取消成本设置并明确保存，state updates=1、version3、cost=null。证据 .scratch/product-cost-conflict-zmbh.json、product-cost-reloaded-zmbh.json、product-cost-cleared-state-zmbh.json。会话停止失败为空、fixture退出0。验收发现旧详情冲突仍允许再次提交旧版本，随后新增updateConflicted禁用保存与submitguard，明确提示重载放弃基本信息/价格/成本；重载成功以本地revision重新初始化表单，即便服务器version相同也能清除旧冲突，并清理basicDirty。App类型/Biome通过；新增禁用/同版本重载交互尚待浏览器补验，此处未将旧浏览器记录当作新行为证明。目标active。

含税成本价编辑器（2026-10-10）：产品新建/详情表单增加独立共享组件成本编辑器，checkbox明确设置/清除，金额字符串、币种大写、同后端strict productCost校验；无效草稿禁止提交，受现有创建/编辑和pending控制，onDirty使未保存成本阻止规格操作。详情加载cost、新建默认未设置，提交cost/null，失败保留状态。未用useEffect/样式覆盖，App类型与Biome通过。浏览器夹具--cost预置、创建/更新成本保存及普通子项成本快照同步补齐；新界面浏览器验收、成本真实HTTP与组合求和未完成，目标active。

普通产品成本接口及组合快照（2026-10-10）：新增产品 Decimal(18,6) costPrice/costCurrency与成对、非负、非NaN、币种检查，迁移20261012004000_product_cost仅隔离55441（116）。create/update top-level cost严格契约、可省略/nullable，沿用现有权限及版本事务；审计costProvided，detail返回精确字符串cost对象，创建/更新响应Decimal显式转字符串。普通组合子项现在读取真实产品成本并保存快照，规格继续用其独立成本。生成29routers/358procedures；真实服务SQL创建集成69断言通过，验证成本更新、省略、清除、旧版本拒绝、组合已存成本快照不被后续修改覆盖。成本界面、组合成本求和及真实HTTP验收未完成，业务未迁移、目标active。

区间价更新及清除浏览器验收（2026-10-10）：腾讯 BSK tpnp、预置固定价HTTP夹具27618，详情切换区间、输入下限10.123456/上限9.123456，保存disabled；改上限11.123456后保存成功。重开详情两端值和USD正确；选择未设置后价格字段隐藏，明确保存后state updates=2、product.version=3、pricing=null。证据 .scratch/product-range-invalid-tpnp.json、product-range-saved-tpnp.json、product-range-state-tpnp.json、product-price-clear-draft-tpnp.json、product-price-cleared-state-tpnp.json。浏览器停止失败为空、fixture退出0。此为受控HTTP更新/清除成功路径，失败/并发/完整OKKI成本配置及业务部署仍未验证，目标active。

定价真实登录HTTP验收（2026-10-10）：隔离Nest/BetterAuth/tRPC整组168断言通过。空区间/空阶梯/NaN创建400，匿名401；区间创建后严格详情契约读取999999999999.123455..123456。仅新建权限更新403，授予现有product.update后转换EUR双阶梯200，旧版本清除409，详情version2/精确价格/MOQ一致；即时撤权清除403、SQL阶梯数保持2。首次新增更新审计影响旧外层总数断言，补齐helper finally按测试组合target清理其审计，复跑通过，未放宽旧断言。应用/会话/账号/权限/序列/组合引用清理继续执行。真实业务部署、多用户并发和所有OKKI定价/成本细节仍未证明，目标active。

阶梯价验收及空值崩溃修复（2026-10-10）：腾讯 BSK yysc 首次切换空阶梯发生界面崩溃，定位为Zod refine在regex失败后仍调用抛异常decimal parse，区间亦受影响。增加比较前合法格式保护，5契约测试/25断言通过，覆盖三模式空字段 safeParse 不抛。终止yysc与夹具9300后重建（代码变更，非超时重启）。BSK lcur/无数据库夹具11636验证空阶梯不崩溃、数量10→1保存disabled，修正10→20后可保存；保存前requests0，明确保存后requests1/created1，金额3.123456与2.123456、顺序和nullMOQ正确。详情价格及增删按钮全部disabled。证据 .scratch/product-tiered-invalid-lcur.json、product-tiered-readonly-lcur.json、product-tiered-state-lcur.json。会话清理失败为空，夹具退出0。区间价、阶梯删除/更新/冲突、真实定价HTTP仍待验收，完整目标active。

定价跨行数据库一致性（2026-10-10）：追加迁移20261012003000_product_pricing_consistency，仅隔离55441（115迁移）。延迟约束触发器在事务末检查阶梯模式必须1..100项、其他模式无阶梯、连续0起始位置、数量严格递增；允许事务内替换模式及级联删除。真实Node/pg直接SQL10检查通过，覆盖负价/NaN/币种/零MOQ/倒置区间/空阶梯/固定价含阶梯/位置缺口/数量倒序及合法双阶梯；SAVEPOINT失败回滚、最后整笔ROLLBACK后产品count0，cleanup=true。事务helper既有14断言仍通过。此关闭此前单事务跨行一致性缺口，直接SQL并发写偏差与真实业务部署尚未验证，完整目标active。

固定价浏览器验收（2026-10-10）：腾讯 BSK istd、仅新建权限无数据库夹具32101，固定价空字段时保存disabled；填usd自动显示USD（BSK因此fill_value_mismatch，观察确认格式化后未盲重试）。填MOQ0.000001、金额999999999999.123456，首个保存注入500后全部保留；再次明确保存，state createRequests=2、createdCount=1、pricing字符串完整。创建详情所有价格模式和价格输入disabled，金额及MOQ原样展示。证据 .scratch/product-pricing-failed-istd.json、product-pricing-readonly-istd.json、product-pricing-state-istd.json。会话停止失败为空，夹具shutdown退出0。区间/阶梯、更新/清除/冲突、真实定价HTTP与业务部署仍待验收。

定价编辑界面接入（2026-10-10）：新建普通/多规格/组合及产品详情表单增加离岸价编辑器，支持未设置、固定、区间、阶梯、三字母币种及可空MOQ；受产品编辑/创建与请求pending控制。草稿存储字符串，切换模式保留本地输入，用同一严格契约校验并阻止无效提交；提交携带 pricing，失败保持草稿，详情以产品版本key加载当前价格。阶梯支持添加/移除，100上限为暂定项目限制。使用共享组件，无useEffect/样式覆盖。App类型与Biome通过；HTTP浏览器夹具新增pricing响应与持久化、--pricing预置，实际浏览器定价验收尚待执行。未完成全部OKKI定价配置和成本模式，业务部署未执行。

定价接口类型复核：并行检查曾使 API Node 内存不足退出；应用检查发现共享契约的 bigint 字面量与其较低 TS target 不兼容。改用 BigInt 构造保持整数精度后，顺序运行 App/API check-types 均退出0。未将首次 OOM/类型失败记为通过。

产品保存接口接入定价（2026-10-10）：create/update 契约增加可省略的 nullable pricing。创建和更新在已有实时读取/操作授权、版本、编号与审计同一事务中保存价格；update 省略保留、null清除，并审计 pricingProvided。detail 在同一授权快照内返回严格三模式价格契约，将所有 Decimal 转精确字符串，隐藏内部关联标识。生成 tRPC 29routers/358procedures。创建集成扩展为61断言，验证固定价创建、审计故障回滚、区间更新、旧版本清除409、省略保留、显式清除。定价编辑界面与真实登录定价 HTTP 未完成，业务迁移未执行，整体目标 active。

定价数据库基础（2026-10-10）：新增 ProductPricing/ProductPriceTier，Decimal(18,6)、产品工作区复合 FK、级联清理、数量/金额非负且排除 NaN、币种/模式字段组合及区间顺序检查，阶梯位置/数量唯一。迁移 20261012002000_product_pricing 仅在隔离55441应用（114），Prisma validate/generate 通过。事务 helper 校验后替换定价并返回有序阶梯，不自行扩大权限或修改父版本，须由授权服务事务调用。SQL集成 1 pass/14 assertions 验证精确金额、MOQ、异常回滚保留旧阶梯、切换区间删除阶梯、非法输入保留原价、显式清除及产品删除级联。首次 nested create 传入父复合关联自动填充字段失败，修正后通过；测试 finally 删除隔离产品。阶梯跨行顺序/模式一致仍依赖 helper，未完成直接 SQL 边界测试。尚未接保存接口及界面，业务数据库未迁移、定价未宣称完成。

产品定价接口基础（2026-10-10）：依据 rmxm 已记录 OKKI 表单的固定单价/区间定价/按数量阶梯定价、币种与最小起订量，新增独立 productPricing 严格联合契约。金额与数量使用 Decimal(18,6) 对应字符串，通过 bigint 微单位准确比较，不转浮点；区间有序、阶梯数量正值且严格递增，拒绝 NaN/指数/负值/多余字段。币种三字母大写，MOQ 可空；100 阶梯上限及精度是本项目暂定边界，不宣称 OKKI 上限。没有推断阶梯价格必须递减。4 测试/22 断言通过，尚未连接数据库、API保存和编辑界面，因此定价功能未完成。

产品目录类型筛选（2026-10-10）：目录增加全部/无规格/多规格/组合四个共享按钮，aria-pressed 表达选中状态，查询发送 kind，与已有搜索词组合；类型切换重置第一页。未改访问范围，无 useEffect/样式覆盖。应用类型与 Biome 通过。腾讯 BSK dbns、只读无数据库夹具 81311 验证全部22、无规格21、多规格1（ESR TUBE）、组合0；普通列表第二页后切换多规格，ESR TUBE 显示且上一页 disabled，证明分页重置。证据 .scratch/product-kind-multiple-dbns.json、product-kind-bundle-empty-dbns.json、product-kind-page-reset-dbns.json。会话停止失败为空，夹具 shutdown 后退出0。真实筛选 SQL 已有前轮证据，当前布局未宣称与 OKKI 完全一致，业务部署未执行。

组合真实登录 HTTP 验收（2026-10-10）：扩展现有 Nest/Better Auth/tRPC 隔离集成，以新建普通产品作为组合子项。匿名创建 401；子项过期版本创建 409 且组合数量 0；当前版本创建 200，读取 200 返回正确 childProductId、null childVariantId、productVersion=1。即时撤权后读取和创建均 403，组合数量保持 1。完整集成 1 pass、158 assertions；finally 先删除组合避免引用阻止清理普通产品，并关闭应用、恢复编号序列与角色、删除会话和测试账号。此为隔离真实 HTTP/数据库证据，不证明业务部署或多用户竞态。

组合初始化边界与审计 SQL 验收（2026-10-10）：扩展真实隔离 PostgreSQL 创建集成，确认组合创建审计记录 childCount=2、variantCount=0；即使当前成员有产品读取/更新权限，组合也不能初始化规格，拒绝后父版本仍为 1，且无 product.variants.create 审计。完整该测试现为 1 pass、54 assertions，夹具权限恢复与 finally 清理均执行；预期唯一/序列约束错误不计为测试失败。此为服务/数据库证据，真实认证 HTTP 与部署仍未证明。

组合冲突恢复浏览器验收（2026-10-10）：腾讯 BSK jcsy、无数据库夹具 2063 在首次创建时更新已选普通子产品的名称及版本。界面保留“组合冲突验收”与子项，保存 disabled，显示重新确认按钮。明确重新确认后，选中项名称变为 ESR TUBE 已更新、保存恢复；再次明确保存，state 为 createRequests=2、createdCount=1，子项 productVersion=2 与最新名称快照一致。证据 .scratch/product-bundle-conflict-jcsy.json、product-bundle-refreshed-jcsy.json、product-bundle-conflict-state-jcsy.json。浏览器停止失败列表为空，夹具 shutdown、退出 0。读取失败/失效规格/多子项部分失败及真实并发 HTTP 仍待补验，不代表全部目标完成。

组合子项版本冲突恢复（2026-10-10）：创建返回 CONFLICT 后阻止保存旧版本，保留基本信息与子项。新增明确“重新确认已选子项”操作，逐个重新读取当前详情，校验普通产品仍无规格、规格仍存在且启用、子产品非组合；全部成功后一次性替换当前名称/编号/规格展示/版本并清除提交冲突。任何读取或校验失败均保留原选择与禁用保存，支持先移除失效子项再重新确认。未增加 useEffect，应用类型检查通过，新增交互浏览器验收仍待执行；响应丢失后的创建幂等恢复及完整目标未完成。

腾讯 BSK 组合新建验收（2026-10-10）：会话 vgaw、隔离 HTTP 夹具 85197（无数据库）验证红色规格可选、停用蓝色规格禁用；选择红色后翻至第二页，选择普通子产品 21，已选数量为 2 且两项均保留。首次明确保存注入 500，名称“组合跨页验收”与两项选择保留；再次明确保存，state 显示 createRequests=2、仅一个 created，isBundle=true、编号 00000001、无父规格，有序子项为 variant-red 与 plain-21，普通子项 variant=null。证据 product-bundle-create-failed-vgaw.json、product-bundle-create-failure-state-vgaw.json、product-bundle-create-saved-vgaw.json、product-bundle-create-state-vgaw.json 位于 .scratch。浏览器停止失败列表为空，夹具 shutdown 后退出 0。此验收不证明真实数据库/API、版本冲突恢复、响应丢失幂等、组合定价或完整 OKKI 布局；整体目标仍 active。

组合新建浏览器夹具补齐（2026-10-10）：产品列表返回规格数量并按 all/plain/multiple/bundle/children 筛选；新增 21 个普通候选用于跨页验收。详情按候选 ID 返回，创建组合时检查子产品与规格版本、启用状态及类型，保存有序子项和名称/编号/成本快照，避免普通创建继承组合状态。应用 TypeScript 与本文件 Biome 通过。尚未运行此新增路径的浏览器验收，不能据此宣称组合新建完成或已部署。

- User explicitly selected existing customer edit permission for file uploads. Do not introduce a separate upload grant.
- Verified upload authorization and transactional commit both call requireTarget, which requires customer read and update access; the document UI requires both effective and record update permission. Download remains a separate permission.
- This confirms the project policy choice; it does not establish unobserved OKKI role behavior.


#### 当前代码隔离回归复核（2026-10-10 01:42 UTC）

客户组合集成验收重新执行通过：535项断言、11项日程数据库约束。实际调用涵盖客户配置持久化、日程与提醒生成、附件存储及权限撤销、导出并发幂等、租约恢复和认证下载；使用专用55441数据库，未向业务库迁移或发送邮件。预期唯一键/事务冲突日志由负向及并发测试触发，测试退出0。此结果只证明所覆盖的隔离场景，不证明完整OKKI界面、实际角色或线上功能一致。

同轮业务探测仍为55440 ECONNREFUSED、API503、前端200、两个Docker引擎探测TIMEOUT；F盘可用1432641536字节。客户单次周期例外、完整产品配置及权限对照等原未完成项保留；目标未完成。

#### OKKI 周期配置重新取证（腾讯 BSK frhj）

登录后的协同日程在2026-10-01至2026-10-31范围显示0条；只打开新建表单、切换完整编辑与自定义周期，未填写或提交。周期选项实见不设置、每天、每周、每月、自定义；自定义在同一表单内展开间隔（初始1）、天/周/月、可空周期结束时间。证据 .scratch/okki-schedule-custom-recurrence-frhj.txt。此前提到自定义周期弹窗的未验收项应以本次内联表单事实修正，不应新增不存在的独立弹窗。本项目已有对应内联字段，尚不能仅凭控件存在认定布局/行为完全一致。

未取得已有重复日程，因此单次修改/取消能力与规则仍未验证，不能从新建表单推断。关闭未保存表单并停止frhj会话，failed与return_failures均为空；未修改OKKI数据。

#### 解除日期筛选后的历史日程证据（腾讯 BSK gqdn）

前一轮0条仅是2026年10月日期筛选结果，并非账号没有日程。清除日期范围后列表显示831条、42页，人员筛选仍存在；见 .scratch/okki-schedules-unbounded-gqdn.txt 和 okki-schedules-rows-gqdn.txt。打开系统生日记录：编辑与完成禁用，删除入口可见；这只能证明当前管理员界面状态，不足以推断其他角色或后端删除授权。

本人会议记录可打开编辑，默认简版，完整编辑回填关联客户、本人参与人、无周期、自定义绝对提醒时间。证据 .scratch/okki-schedule-existing-edit-gqdn.txt。本项目已有ABSOLUTE提醒契约及实际时间转换，不需要因本次证据重复新增。该会议详情显示定时时间段，但编辑表单全天为选中，可能涉及同步记录特殊行为，未保存以探测结果，不据此修改本项目时间语义。此样本无周期，仍不能证明单次修改/取消规则。

已取消未保存编辑并停止gqdn，failed和return_failures均为空；未删除、完成或修改任何OKKI日程。后续应从历史列表寻找确实有周期的原生记录，而非继续把当前月份空列表视为阻塞。

#### 产品目录重新取证（腾讯 BSK aymi）

产品列表充分加载后为475条，不再沿用历史0条判断。列表含全部/无规格/多规格/组合产品及树形分组、编号/型号/名称、产品规格，行内编辑、邮件、更多等入口。证据 .scratch/okki-products-loaded-aymi.txt；本轮没有产品导入或发送邮件。

无规格新建表单证据 .scratch/okki-product-simple-create-aymi.txt：编号可空系统生成，名称必填，中文名称、最多6图、型号、分组、单位、描述、备注、链接；固定/区间/数量阶梯离岸价、起订量、币种与含税成本；产品尺寸/体积/净重，包装与外箱尺寸/数量/重量，类目/HS编码/报关中英文名/退税增值税率，按类目加载属性和自定义属性、附件。这些是实际目录能力，不能以SalesOrderItem sku/description代替。

列表加载期间先显示0条，应在完成状态取证。取消点击后页面语义树仍有残留表单，再次点击被BSK拒绝（element not visible），未绕过；终止该自建会话处理清理。没有填写/保存产品。多规格与组合组成、类目/属性规则、目录权限及订单关联仍需补证与实现。

#### 产品基本信息契约起步

新增独立productBasicInformation及创建/更新包装契约：编号可空、名称必填、中文名称、型号、描述、备注、链接；更新要求正整数version，不接收ownerId等额外字段。拒绝NUL、非HTTP(S)链接和链接内凭据。长度限制为本项目技术边界，未认定为OKKI限制。2项测试14断言通过，格式检查通过。

本轮仅契约，未注册产品API、写数据库或新增菜单；编号分配、分组/单位/类目关联与规则、多规格/组合产品、图片/附件、定价/包装/报关、订单快照和排行分维度均未完成。客户1:1完整目标继续active。

#### 产品基础存储与隔离迁移

增加ProductCatalogEntry及20261010200000_product_catalog_basic_information迁移，关联组织，独立保存编号/规范化编号、名称、中文名、型号、描述、备注、链接、正整数版本和时间戳。组织内编号大小写归一唯一，跨组织可重复；组织删除受外键限制。长度与唯一策略为本项目明确实现边界，仍需与OKKI编号配置对照。空编号由后续分配服务生成后才能入库，不直接保存空编号。

临时schema执行真实迁移后验证无效版本、空名称/编号、规范化编号不符、超长型号、同组织大小写编号重复及组织删除均拒绝；合法跨组织同编号与型号/默认版本回读成功。事务整体回滚后组织与临时schema均不存在，1项11断言通过。Prisma validate通过，Bun客户端生成崩溃后Node生成成功，数据库包类型通过。随后仅隔离55441应用迁移成功，共107项；业务库未迁移。

产品保存权限尚未对照，不注册未经授权的写入API。编号分配、管理界面、规格/组合、分类分组、定价/包装/报关/文件与订单关联仍未完成；存储基础不代表完整产品目录或整体客户目标完成。

#### 产品权限真实角色配置取证（腾讯 BSK qshh）

企业管理角色列表存在产品管理管理员，共5位；进入编辑只读查看，无勾选/保存。证据 .scratch/okki-product-roles-qshh.txt、okki-product-role-settings-qshh.txt。产品权限项实际为查看、创建、编辑、删除、编辑产品编号(新建产品)、编辑产品编号(编辑产品)、产品批量下载，另有设置字段权限/布局权限入口；管理项另有产品设置。该角色前四项和批量下载已选，两个编号编辑未选，故普通创建/编辑不能推断编号可写。未看到产品区独立导入勾选，不凭导入按钮推断规则。

后续接口必须区分手填新编号与默认分配、更新基本信息与改编号；字段/布局权限、实际成员联合角色及跨角色执行仍待验证，不将该角色现有成员自动迁移到本项目。取消角色编辑后停止会话成功，failed/return_failures为空，未修改权限或成员。产品基础契约现无权限执行，仅未注册的存储基础；新增写入接口前应接入独立产品能力并补撤权与编号权限测试。

#### 产品独立权限目录接入

共享access-policy增加product资源：读取/创建/更新/删除/批量导出、新建编辑编号、更新编辑编号及产品设置管理。现有默认业务角色不追加product权限；系统owner/admin仍按已有机制获得全权。角色配置展示对应中文动作，目录当前仅组织级all授权，未实现个人/部门/共享产品范围，不能认定为OKKI全部数据权限。

2项19断言验证普通更新不附带两个编号能力、所有业务默认角色无产品授权、拒绝未实现范围及邮件发送动作。未注册产品写API或迁移任何成员，后续服务必须实际调用这些能力并复核版本/组织/禁用状态。字段/布局权限、分组及产品设置细项仍待实现。

#### 产品基础更新服务与撤权验收

新增未注册ProductCatalogService.update：Serializable事务内fresh工作区成员/停用校验、product.read/update、固定WORKSPACE_ID记录边界、expected version，编号变化额外product.edit_code_update。编号按数据库lower归一以匹配SQL约束；保存及不含产品正文的version/codeChanged审计同事务。P2002/P2025/P2034映射冲突。更新契约编号省略保留，显式空编号拒绝；创建空编号待分配逻辑仍未接入。兼容模式下普通成员不自动获新产品权限，owner/admin仍按系统规则。

隔离SQL13断言验证普通更新保留编号、版本增量、旧版本拒绝、无编号权拒绝且版本不变、授权后改编号、撤权/停用拒绝、仅成功修改2条审计；测试finally清理产品/用户/角色/成员/审计并恢复原策略enabled。契约/权限4项33断言及Biome通过。没有注册路由、创建产品或操作业务环境；审计失败回滚、并发及跨组织读取/修改、实际浏览器仍需补齐。

#### 产品审计失败原子回滚与双请求版本验证

实际事务中仅注入accessAudit.create失败，产品改名称/型号/编号后抛错，查询完整记录（含updatedAt/version）与此前快照完全相同，审计仍2条。两个Promise同时提交version3修改，只有一个成功，一个拒绝，最终version4且仅新增1条审计；没有设置双方读取屏障，故不将此结果作为真正重叠SQL事务冲突的完整证明。更新集成1项20断言通过，格式检查通过，测试夹具清理及策略恢复。路由、跨组织、编号重复冲突及真实浏览器仍待补齐，整体客户目标未完成。

#### 产品列表及跨组织查询边界

新增未注册ProductCatalogService.list与严格分页契约，RepeatableRead事务fresh读取权限，固定工作区组织，编号/名称/中文名称/型号不区分大小写搜索。列表及count共用where、同事务快照，时间/id稳定排序；每页上限100和页数上限为技术边界，不等同OKKI配置。

隔离SQL加入其他组织同编号产品，验证当前组织total1/仅自身产品、第二页空；其他组织ID更新404，撤权后list403。更新组合1项25断言通过，格式检查通过；测试清理跨组织产品/组织及原有夹具。未注册路由或更新3200，完整产品创建、字段权限、图片/规格/组合、配置、订单关联与界面仍未完成。

#### 产品路由接入与真实 HTTP 权限验收

注册 ProductsModule、products.list/update 路由，沿用 AuthMiddleware 与独立 product 权限，产品请求强制重新查询登录会话，防止撤销会话后的缓存 Cookie 继续调用。前端服务类型重新生成，包含29个路由和341个过程。

隔离55441使用真实 Better Auth 凭据登录和 Nest/tRPC HTTP 服务，验证未登录读取/更新401、授权列表200且仅本组织产品、没有编号编辑权限改编号403且记录完全不变、撤权后读取/更新403、恢复授权后改编号200且版本增加、旧版本409、删除实际登录会话后旧 Cookie 读取/更新401。与服务事务/跨组织测试合计1项41断言通过；临时服务关闭，凭据/会话/角色/产品夹具清理并恢复策略。未操作业务数据库或部署3200界面。完整产品创建、配置、规格/组合、文件与订单关联仍需继续，整体目标保持未完成。

#### 产品详情读取与独立读取权限

新增 products.detail，严格只接受产品ID，RepeatableRead事务内 fresh 成员/停用/读取权限校验，固定组织边界。返回基本信息、版本及时间，不返回组织ID或编号归一内部字段。列表仍只包含摘要，编辑页面可通过详情获取描述、备注和链接。

隔离服务与真实HTTP验证完整字段读取、内部字段不暴露、跨组织和不存在ID拒绝、请求注入organizationId拒绝、未登录/撤销登录401、撤权403、停用拒绝。仅update授权不能读取详情，仅read授权可以读取但更新403。联合测试1项60断言通过；类型生成成功，29个路由342个过程。没有上线业务环境，详情接口不能视为完整产品界面/创建/配置完成，整体客户OKKI目标继续active。

#### 产品列表与基本信息编辑界面接入

增加登录后 /[slug]/products 页面及桌面/移动主导航产品入口。列表搜索编号/名称/中文名/型号、显示总数与分页、明确加载/错误/空结果；产品名称按钮及可操作表格行打开详情抽屉。基本信息编辑包含编号、名称、中文名、型号、描述、备注、链接，提交携带version；无编号编辑权时输入禁用且不传编号，只有读取权限时所有字段禁用且不展示保存。新资源在兼容模式下仍仅系统owner/admin通行，避免useAccess默认兼容放行误用。共享SheetBody增加可滚动抽屉正文，不在产品页面覆盖组件样式。

腾讯BSK fe72f546会话knjo在独立无数据库夹具中验证列表与抽屉、编号禁用、冲突时保留ESR UPDATED输入、重新加载恢复服务端版本、重新输入后保存成功/列表更新。夹具state确认updates1、version3、编号P0001保持且描述/备注/链接保留；另启动read-only夹具，所有基本字段disabled且仅关闭按钮。证据 .scratch/product-edit-conflict-knjo.json、product-edit-saved-knjo.json、product-read-only-knjo.json。自建会话停止且failed/return_failures为空，两次验收服务已关闭。格式与App类型检查通过。

此为真实前端组件接受受控HTTP的验收，不等于业务数据库/部署3200或全部OKKI产品界面一致。创建、类型/分组/单位/图片/规格/组合/价格/报关/附件/字段与布局权限及订单绑定均待补齐；新增导航入口不作为完整产品模块完成，整体目标继续active。

#### 产品设置只读补证与自动编号创建基础

腾讯BSK fe72f546会话cpcz只读查看产品设置，确认分组、同步、字段、规格及布局标签。字段设置明确多规格产品价格/尺寸/包装自动合并在规格信息，基本字段与包装单位/外箱/报关字段存在；规格设置含新建规格和规格分组管理。布局当前两项：默认布局（全部模块/多个现有角色，不能删除）和仅产品详情可见（无使用角色），有分配布局、新建、编辑入口。证据 .scratch/okki-product-field-settings-cpcz.txt、okki-product-spec-settings-cpcz.txt、okki-product-layout-settings-cpcz.txt。未编辑/保存配置；会话停止failed/return_failures为空。

未观察到编号配置入口。已有产品样本00011168等为八位数字，新建编号可空自动生成已观察；八位递增作为当前实现的样本推断，不能认定OKKI起始值/作用域/重置规则已经验证。新增组织级ProductNumberSequence持久lastValue，迁移20261010210000_product_number_sequence，仅隔离55441应用后共108项；业务库未迁移。

products.create在Serializable事务中fresh读取/创建授权，手填额外edit_code_create，自动编号取组织内八位数字产品最大值与持久序号较大值加1并补零。删除产品不删除序号，编号耗尽返回冲突，数据库约束0至99999999；产品/序号/审计同事务，序列化冲突最多重试4次，唯一冲突明确拒绝。未默认授权任何成员。

创建隔离SQL20断言验证基础字段和版本、删除后不复用且跨过已有数字编号、两个并发请求不同且连续编号（未设置读取屏障，不作为完整冲突交错证明）、无新建编号权拒绝手填/授权后成功/大小写重复拒绝、数据库序号上下界约束、审计失败产品和序号完整回滚、耗尽、仅编号权无创建权拒绝、撤权/停用拒绝；finally恢复原序号与策略并清理数据。既有更新/详情HTTP回归60断言通过，Prisma validate/生成成功，类型生成29路由343过程。创建界面及创建HTTP全场景、幂等重试、完整产品模型/配置/订单仍待补齐；整体目标未完成。

#### 产品创建真实 HTTP 验收

在隔离55441既有真实 Better Auth/Nest/tRPC harness追加创建请求：未登录401、原更新角色无创建权403、只有create缺read403、有read/create时手填编号403、注入organizationId400、空编号创建200且数据库单条/八位编号/version1、追加edit_code_create后手填200、重复编号409、撤权403且仅两条创建记录、删除实际登录会话后旧Cookie创建401。与既有详情/更新联合1项72断言通过；关闭临时HTTP服务，清理创建产品及对应审计并恢复原序号，登录凭据与会话按原流程清理。创建界面尚未接入，自动编号格式完整规则仍为未验证，整体目标继续active。

#### 产品创建基本信息界面与浏览器验收

在产品目录增加受create控制的新建入口，复用基本信息字段表单与抽屉。没有edit_code_create时编号禁用且请求省略；有该权限可手填，留空仍自动分配。名称必填，创建不要求version/已有产品ID；更新仍沿用原版本及编号规则。创建成功刷新目录并关闭，失败保留输入，创建冲突不展示仅适用于更新的重载按钮。无useEffect或页面样式覆盖。

腾讯BSK fe72f546会话hves在无数据库受控夹具验证无编号权禁用、填写名称/型号后注入一次明确失败，名称“隔离新产品”/型号“Tube NEW”保留；再次保存成功，列表出现00000001，夹具state仅1个created/version1。独立手填权限夹具编号可写，填写MANUAL-NEW成功，state记录该编号及名称。证据 .scratch/product-create-failed-hves.json、product-create-saved-hves.json、product-create-manual-hves.json。两次夹具服务关闭，会话停止failed/return_failures为空，App类型及格式通过。

仅基本信息创建，未将其他OKKI已核实字段隐藏为已完成：图片/分组/单位/价格/规格组合/尺寸包装报关/附件仍缺，完整自动编号配置、创建结果不明时幂等恢复和权限迁移仍待继续。未部署业务环境，整体目标未完成。

#### 产品分组可见范围与规格唯一性补证

腾讯BSK fe72f546会话njtf只读打开新建产品分组：名称、上级分组必填，根为所有产品，可见范围说明“查看和调用该分组及其所有下级分组的产品”，支持部门/成员/角色权限选择。未勾选或填写/保存，取消成功；初始角色列表全未勾选不能据此推断all与空选择执行等价。父子分组可见规则冲突、部门子级/停用/多角色联合行为仍需实际角色验证。全部范围的隐藏button点击被工具拒绝不可见，随后快照中可见combobox正常打开；未绕过限制。加载后的真实分组列表已保存，先前空表为加载阶段。

新建规格只读表单含规格分组（默认未分组）、规格类型及规格值必填，并明示“规格类型不允许重复，如果不同规格分组的规格类型一样，建议区分命名，比如电脑颜色、手机颜色”。后续数据库应至少同组织跨规格分组限制类型重名，大小写/Unicode等价尚未观察。未填写/保存，取消后会话停止failed/return_failures为空。证据 .scratch/okki-product-group-create-njtf.json、okki-product-group-visibility-njtf.json、okki-product-group-role-visibility-njtf.json、okki-product-groups-loaded-njtf.txt、okki-product-spec-create-njtf.json。

增加未注册productGroupDefinition/productSpecificationDefinition输入契约：分组父级与显式all/restricted范围，restricted必须有部门/成员/角色主体且同类型同ID不重复；规格保留值顺序，拒绝空值与trim后重复值。限制200字符/200值/500主体为项目技术边界，未声称OKKI相同；契约不执行授权、树继承或规格类型全局唯一。2项15断言及格式通过，存储/API/配置界面待接入，整体目标继续active。

#### 产品规格持久化与跨组织外键

新增ProductSpecificationGroup、ProductSpecification、ProductSpecificationValue模型，规格类型在组织内跨分组按数据库lower名称唯一，规格分组在组织内名称唯一；规格以groupId/organizationId复合外键限制同组织关联，分组有规格时禁止直接删除。值按position排序，同规格值名称和position分别唯一；名称/归一/版本/位置有SQL约束。大小写不敏感、值唯一、200上限及删除策略是本项目技术规则，不认定OKKI全部边界已验证。未实现实际产品变体或产品分组可见范围。

迁移20261010220000_product_specifications只应用隔离55441，共109项，业务库未迁移。真实SQL15断言验证值顺序/version1、跨规格分组类型重名拒绝、跨组织分组关联拒绝、跨组织同类型名可用、空/错误归一/版本0、重复值/重复位置/位置负数与200拒绝、仍有规格的分组删除拒绝、规格删除清理其值；finally清理组织/分组/规格并验证无夹具组织。Prisma validate/生成、Db类型和格式通过。

本轮完成存储与约束，配置保存服务的fresh管理权限/审计事务、读取/更新/删除/界面、与多规格产品的引用及引用后删除保护仍未实现，不能标记规格配置已完成，整体目标继续active。

#### 规格配置服务、独立管理授权与真实 HTTP

新增ProductConfigurationService以及products.specifications/specificationGroups/createSpecification/createSpecificationGroup，产品设置manage独立于目录read/create/update。共享authorizeProduct保持fresh成员/停用/策略与角色检查。分页读取组织隔离与同事务count，返回规格分组及按position排序的值。创建Serializable事务校验分组同组织、数据库lower归一名称和值、大小写重复值拒绝，nested值和不含名称正文的version/valueCount审计同事务。路由沿用products fresh实际会话检查；上下文针对配置查询和 mutation明确manage，未自动授予其他业务角色。

隔离服务18断言验证manage-only可建分组/规格、同组织跨分组重名409、外组织groupId404、归一重复值冲突、值顺序/未分组/分页、审计失败规格与值回滚、成功4条审计、只有目录read/create/update不能配置、停用拒绝；测试清理角色/组织/数据并恢复策略。真实Better Auth/Nest HTTP追加manage-only创建和读取200、普通角色403、重复409、撤销会话旧Cookie401；初次查询拦截错误已修复并重新验证，联合产品HTTP84断言通过。目录创建回归20断言通过，生成29路由347过程。

这仅规格配置读取与创建；更新/删除、管理界面、产品多规格引用、跨角色可见范围和配置幂等仍缺，业务环境未部署，整体目标未完成。

#### 规格设置列表与创建管理界面

新增 /[slug]/products/settings 页面及产品页导航入口，权限组件明确product.manage（兼容模式仅系统owner/admin），可仅有manage进入设置。规格设置/规格分组管理两个标签，分页列表、搜索规格类型、名称和有序值显示；添加规格表单选分组/类型、增加或删除值，至少保留一个值，失败保留输入。规格分组选择使用独立分页追加查询，可加载超过100项；新建分组成功刷新列表与选择缓存。没有useEffect或页面样式覆盖。尚无更新/删除按钮，未虚构未实现能力。

腾讯BSK fe72f546会话ulpt在真实前端组件、无数据库HTTP夹具测试101分组：先100项，加载更多后选第101项；填电脑颜色/红色/蓝色，注入明确保存失败后分组与全部输入保留，再保存成功。state仅1个规格、group-101、值position0红色/1蓝色，表格按顺序显示。规格分组标签创建验收规格分组，state总数102且新增名称正确。证据 .scratch/specification-group-selector-more-ulpt.txt、specification-create-failed-ulpt.json、specification-create-saved-ulpt.json、specification-group-created-ulpt.json。会话停止failed/return_failures为空、夹具服务退出0，App类型和格式通过。

这是受控HTTP客户端验收，未部署业务环境；规格更新/删除、产品变体引用、规格值引用保护、产品分组层级可见范围、其余配置和客户整体OKKI对齐仍待完成，目标继续active。

#### 规格分组冲突与删除失败浏览器证据

夹具增加首次改名冲突与删除拒绝开关。腾讯BSK会话ezzn验证：后台模拟其他成员改名及version1至2，本地提交收到409，输入“冲突后保留输入”仍在；重新读取显示“其他成员已改名”。删除拒绝后确认框保持打开，错误可见，取消按钮可点击，state仍101组且group-1/version2未删除。证据specification-group-conflict-ezzn.json、specification-group-reloaded-ezzn.json、specification-group-delete-rejected-ezzn.json。会话停止无failed/return_failures，夹具退出0，格式/App类型通过。

本次发现夹具删除拒绝开关错误影响改名冲突提示，已把该提示条件限定到删除过程。上述冲突证据来自修复前运行的夹具，证明输入保留和重新读取，不能证明修复后的冲突提示已浏览器验证。真实后端版本与删除边界有前述SQL/HTTP证据；真实业务部署、跨角色浏览器及全量OKKI对齐仍未完成，目标active。

#### 规格分组改名与删除接口

新增规格分组更新和删除接口，使用组织范围、fresh产品设置管理权限和预期版本。改名保留分组ID，关联规格读取显示新名称；仍含规格的分组拒绝删除。写入与审计同一Serializable事务，审计失败回滚，重名及版本冲突返回409。删除限制为当前项目规则，尚未验证OKKI对应行为。

隔离配置服务35断言与联合产品SQL/真实认证HTTP92断言通过，覆盖改名关联、旧版本、跨组织、重名、审计失败回滚、空分组删除及普通角色拒绝。并行调用仅验证单次成功与冲突结果，不宣称强制事务重叠。生成29路由349过程，API与App类型检查通过。界面改名/删除、规格更新/删除、产品变体与业务部署仍未完成。

再次确认用户选择：客户文件及文件夹上传沿用客户编辑权限；提交时重新检查目标读取与编辑范围，下载继续独立授权。此规则来自用户要求，不标作OKKI跨角色验证结果。整体目标保持active。

#### 产品首次规格明细初始化接口

新增products.createVariants，对已有产品fresh read/update授权，产品ID/版本与规格版本、值归属同事务核对，超过1000组合拒绝；已有明细时拒绝再次初始化，尚无明细编辑接口。组合按规格ID排序后SHA256生成固定key，位置保留用户轴/值顺序。产品版本递增、变体创建、选择引用批量写入与审计同Serializable事务；不是完整新建多规格产品流程。

SQL配置97断言通过，覆盖仅manage拒绝、规格版本过期、审计失败后0变体/产品version1、两变体四引用成功、产品旧版本与重复初始化拒绝。首次Prisma嵌套组织字段写入失败，改为同事务createMany引用后重跑通过。生成29路由356过程。真实HTTP新接口、多规格创建原子流程、变体编辑/价格包装/编号、界面及业务部署仍待完成，目标active。

#### 产品变体存储与真实引用外键

新增ProductVariant及ProductVariantSelection，产品/变体、规格/选择使用组织复合外键，值/规格使用复合外键，禁止外组织或他规格值关联。变体组合key及position按产品唯一、position0至999，规格轴position0至31并唯一，版本正数。引用规格和值为Restrict；产品删除Cascade清理变体和选择。key/选择匹配、非空完整组合仍需创建服务校验，当前存储不能单独保证合法SKU。

迁移20261010230000_product_variants只应用隔离55441，共110项；Prisma validate/generate、Db/API/App类型通过。新SQL14断言验证跨组织产品/规格、错误值归属、重组合、1000位置边界、引用中规格和值删除拒绝及产品删除后引用清理。初次PrismaPromise断言方式修复，随后Bun崩溃；修正跨组织用例position避免唯一约束掩盖后重跑通过，崩溃遗留2夹具组织已清理remaining0。配置SQL87断言回归通过。此为存储与引用约束，业务变体创建、价格包装、编号、界面、订单引用及业务部署未完成，目标active。

#### 多规格组合真实读取预览接口

新增严格axes输入与products.previewVariants查询，将组合计算接入本组织真实规格和值。RepeatableRead同事务fresh产品read/create，验证值归属，返回组合里的规格ID/名称/版本和值ID/名称；总SKU1000上限按OKKI表单已观察值。32轴及每轴200值为项目技术边界，非已核实OKKI限制。管理权限独立，不自动允许无产品read/create的管理员业务角色。

SQL配置87断言验证仅manage拒绝、read/create可预览2乘1、值归属与缺失拒绝、版本返回。实际BetterAuth/Nest HTTP未登录401、manage-only403、read/create200及total2、无效值404，联合118断言通过。生成29路由355过程，API/App类型通过。此接口仅预览，尚无变体持久化/创建/价格包装/引用保护及界面，完整目标active。

#### OKKI多规格产品表单与组合计算

腾讯BSK trgv只读从产品新建菜单打开多规格产品，表单明确总SKU不可超过1000、自动添加规格明细默认开启、规格类型/值可选择或输入，明细0时要求先填写类型和值。明细列含序号/图片/产品编号/备注/描述/含税成本价币种/启用/操作。证据okki-multiple-product-form-trgv.json；未填写或保存，取消后停止会话无failed/return_failures。价格/包装明细编辑及已有变体引用行为尚未验证。

新增纯组合计算函数，保留规格和值ID及输入顺序，计算笛卡尔组合前拒绝超1000、空值及重复轴/值。7断言验证2乘2具体组合、1000边界与1100拒绝等，格式通过。该函数尚未接入创建API/数据库/界面，不代表多规格产品功能完成；完整目标继续active。

#### 规格类型整体删除确认界面

规格列表增加删除类型按钮，确认框明确类型名称及全部值数量，失败提示保留并可关闭后重新读取。成功回第一页刷新列表；请求中确认、取消和外部关闭禁用。腾讯BSK ctfr受控无数据库夹具验证删除1类型/2值，首次明确失败弹窗及错误保留，再确认成功列表0与暂无规格、state规格数0、分组数仍101。证据specification-type-delete-failed-ctfr.json和specification-type-delete-saved-ctfr.json。会话停止无failed/return_failures，服务退出0，格式/App类型通过。未知提交结果恢复、变体引用保护、排序、OKKI行为和真实业务部署仍待完成，整体目标active。

#### 规格类型删除接口

新增products.deleteSpecification，fresh管理授权、组织范围、预期版本检查，规格删除和审计同Serializable事务，现有数据库Cascade清理值。SQL配置81断言通过，覆盖200个值删除清理、审计失败整批回滚、旧版本、不存在及普通角色拒绝；真实HTTP401/200/409/404/403，联合113断言通过。生成29路由354过程，API/App类型通过。

当前产品变体引用尚未建模，不能以无引用数据测试证明引用中的规格删除已安全；OKKI真实删除细节也未验证。整体删除确认界面、变体引用约束、排序、业务环境恢复及完整客户目标仍待完成，目标active。

#### 规格值删除确认界面

面板增加删除操作及确认框，编辑/追加/删除互斥，请求中禁用确认与关闭，失败保留弹窗并提供重新读取，成功刷新；最后一个值删除禁用。腾讯BSK vffw无数据库夹具验证删除红色首次明确失败后弹窗与错误仍在，重试成功仅蓝色保留、value-blue未变、position1至0、version2，删除蓝色按钮禁用。证据specification-value-delete-failed-vffw.json与specification-value-delete-saved-vffw.json。会话停止无failed/return_failures，服务退出0。格式/App类型通过。OKKI真实值删除细节、真实变体引用保护、重排、规格整体删除、未知提交结果与业务部署仍待完成，目标active。

#### 规格值删除接口

新增products.deleteSpecificationValue，fresh管理、组织、规格版本及值归属检查。至少保留一值，删除后按现有顺序逐项压缩position，保留其余ID；规格版本、删除、位置调整与审计同Serializable事务。最小一值为当前项目约束，OKKI真实删除行为未验证。现有模型尚无产品变体值引用，未来引用保护仍需补齐，不能宣称已支持引用中的删除。

SQL配置74断言验证中间值删除/尾值position压缩、原ID不变、旧版本、他规格值拒绝、最后一值拒绝及审计失败回滚；HTTP新过程401/200/409/403，联合108断言通过。生成29路由353过程，API/App类型通过。删除确认界面、规格整体删除、重排、变体引用与业务部署及完整客户目标仍未完成，目标active。

#### 追加规格值界面与失败重试

规格值面板增加追加入口，输入与已有值改名互斥，调用createSpecificationValue并按当前规格版本提交。失败保留输入，成功刷新列表，200项时入口禁用；此上限为项目技术规则，未核实OKKI。腾讯BSK sffq在无数据库夹具首次明确失败后保留绿色，再保存成功，state version2、原value-red/value-blue和position0/1不变，仅新增绿色position2，列表显示红色、蓝色、绿色。证据specification-value-append-failed-sffq.json、specification-value-append-saved-sffq.json，停止会话无failed/return_failures，服务退出0。格式/App类型通过。客户端未知提交结果的重试恢复、删除/排序/引用保护及全量业务目标未完成。

#### 已有规格追加值接口

新增products.createSpecificationValue，fresh产品设置管理权限、组织范围及预期版本检查，数据库lower归一与唯一约束，新值追加max(position)+1，已有值ID/位置不变。规格版本递增、值创建和审计同一Serializable事务；200值及position上限为本项目技术约束，非已核实OKKI限制。

SQL配置66断言通过，覆盖追加position2、旧值不变、旧版本、重名、审计失败回滚、200值上限。真实认证HTTP覆盖未登录401、管理200、旧版本409和普通角色403，联合104断言通过。生成29路由352过程，API/App类型通过。追加值界面、移除/排序、变体引用保护、OKKI对应细节及业务部署仍未完成，整体目标active。

#### 磁盘空间恢复与配置创建回归

核对启动脚本当前3200使用.scratch/mail-e2e/apps/app，主项目apps/app/.next/dev/cache约2.89GB、无嵌套reparse。校验源与目标绝对路径后使用PowerShell原生Move-Item迁移到C:/temp/AIcrm-runtime-cache/root-app-dev-cache-20261010，原路径建立Junction。F盘从约40MiB恢复至2931482624字节，C盘剩4372373504字节；未迁移源码、业务数据或运行中暂存服务缓存。

2026-10-10T02:56:11Z业务probe仍55440 ECONNREFUSED，55441/3001/3200连通，API503/App200，Docker engines TIMEOUT，healthy false；未重启Docker、未业务迁移。磁盘恢复不等于数据库服务恢复。

腾讯BSK会话zsci检查恢复源文件：未分组新建恢复回归规格/标准成功，state group null/version1/position0；管理页未分组编辑删除禁用，自定义分组创建恢复回归分组成功，输入清空、总数101至102、state新增group-102/version1。证据configuration-recovery-created-zsci.json、configuration-recovery-ungrouped-zsci.json、configuration-recovery-group-zsci.json。会话停止无failed/return_failures，夹具退出0。此次仅创建和默认项回归，分组冲突/删除及完整历史交互仍需恢复后补证，完整目标active。

#### 规格值改名面板及磁盘写入恢复

新增单独规格值面板，单次选择一个值改名，错误保留输入，可重新读取；保存发送规格ID/version/valueId/name，成功刷新列表，不与规格名称/分组未保存表单混写。腾讯BSK会话scms夹具首次失败后深红色保留，重试成功列表深红色/蓝色、version2，value-red/value-blue及position0/1不变。证据specification-value-failed-scms.json、specification-value-saved-scms.json。停止会话无failed/return_failures，服务退出0。

本轮F盘耗尽导致apply_patch写入失败，product-configuration.tsx被截为空。迁移可恢复Bun安装包到C盘、删除App可生成tsbuildinfo后恢复源文件和已有创建/编辑/分页/分组操作逻辑，格式/类型通过并完成上述浏览器检查；恢复文件另备份于C:/temp/AIcrm-runtime-cache/recovered-builds/product-configuration-20261010.tsx。恢复后的全部历史浏览器路径未重跑，尚需创建/分组回归；F盘仅约40MiB，不宣称运行环境已恢复。真实业务部署、规格值增删/排序、引用保护及OKKI全量仍未完成，目标active。

#### 已有规格值改名接口

新增products.updateSpecificationValue，严格规格ID/version/valueId/name输入，fresh管理权限和组织范围，值必须属于目标规格，名称数据库lower唯一。规格版本递增、值改名与审计在同一Serializable事务内，保留值ID和position。此规则尚无OKKI已有值编辑行为证据，不宣称1:1；新增值、移除、重排及真实产品变体引用仍待实现。

配置SQL回归57断言通过，验证ID/位置不变、旧版本、其他规格值拒绝、大小写重名、审计失败后的版本和名称回滚及普通角色拒绝。真实Better Auth/Nest HTTP验证401/200/409/403，联合产品100断言通过。生成29路由351过程，API/App类型通过。尚无规格值改名界面，业务环境未部署，整体目标继续active。

#### OKKI未分组默认项只读复核

腾讯BSK会话edyt从dashboard经交易/产品/分组管理进入产品规格设置，重复快照确认当前未分组规格为0，管理规格分组仅显示未分组，编辑和删除按钮禁用。证据okki-product-specifications-edyt.json、okki-specification-groups-loaded-edyt.json。未新增OKKI数据，未能查看已有规格值编辑/删除/排序，相关行为仍未验证；会话停止无failed/return_failures。

本项目分组管理第一页增加未分组虚拟行与禁用操作，统计明确自定义分组，不向数据库新增默认分组或把null改成实体ID。格式/App类型通过，未额外浏览器验证本次虚拟行。全量规格值编辑和客户整体目标未完成。

#### 规格名称与分组编辑界面

规格列表增加编辑入口，复用创建表单分组分页选择、名字输入、失败提示、重新读取及按版本重建表单。编辑发送ID/version/name/groupId，值输入及增删按钮只读并说明当前能力，已有分组未在前100条加载结果时保留可见选择项。成功刷新规格列表。未实现规格值增删重排；不能宣称完整规格编辑或OKKI全部布局一致。

腾讯BSK会话muza在无数据库HTTP夹具验证已有规格打开正确分组、名称和红蓝值，只读值按钮；改名保存后列表显示新名，state version2，value-red/value-blue及position0/1原样保留。证据specification-edit-open-muza.json与specification-edit-saved-muza.json。会话停止无failed/return_failures，服务退出0；App类型与格式通过。跨页旧分组选择项修补未额外浏览器验证，真实业务部署、规格值编辑、删除与多规格引用及客户全量对齐仍待完成，目标active。

#### 规格名称与分组编辑接口

新增products.updateSpecification，严格ID/version/name/groupId输入；fresh product.manage、组织范围、版本、目标分组同组织检查，规格名称数据库lower全组织唯一。Serializable更新与审计同事务，保留规格值ID、名称和顺序。此接口只编辑规格名称和所属分组，规格值编辑/排序/删除及产品变体引用保护未完成。

隔离配置SQL47断言通过，覆盖取消分组、重新分组、值ID/顺序不变、旧版本、外组织分组、重名和审计失败回滚；真实认证HTTP增加未登录401、管理权限200、旧版本409、普通角色403，联合96断言通过。首次HTTP测试清理仍按旧规格名导致外键失败，修正前缀清理及新审计动作后重跑通过。生成29路由350过程、API与App类型检查通过。业务数据库未迁移/部署，完整规格编辑界面及其余目标仍未完成。

#### 组合产品新建与子项选择界面（2026-10-10）

新增受控 ProductBundleSelector，按候选类型/search 分页读取列表，已选数组独立于当前页保留顺序，普通产品直接选择，多规格按需读取详情并选择具体启用规格；显示已选名称规格、支持移除，保存期间控件禁用。新建菜单增加组合产品并打开基本信息与子项选择，至少一项方可提交；请求仅序列化引用 ID/版本，不发送界面名称，复用 products.create 和已有关闭保护，失败保留基本字段与选择。没有新增菜单空占位，接口链已实现，但浏览器成功/失败/跨页选择和真实认证验收仍未完成。价格模式、图片/包装/报关等仍缺，与 OKKI 1:1 尚未达成。选择器单独格式/类型通过，接入后继续类型检查，整体目标 active。

#### 产品类型筛选与子项候选查询（2026-10-10）

products.list 新增 kind=all/plain/multiple/bundle/children，默认 all 保持原调用；plain 与 multiple 均排除组合，分别要求无规格/有规格，children 排除组合供选择器全部候选，bundle 只查组合。相同组织及 fresh read 约束、名称编号搜索、分页和 total 共用 where，列表返回 isBundle、当前版本与规格数，不一次展开全部规格。生成 29/358 成功，隔离创建测试扩展至一项 50 断言，验证组合与多规格列表准确、规格数、普通类型和 children 排除组合。格式通过；选择器界面、跨页选择、过滤页签及真实认证验收仍未完成，整体目标 active。

#### 组合只读详情浏览器验收（2026-10-10）

腾讯 BSK 会话 klfc 使用 --bundle --read-only 的无数据库 HTTP 夹具，产品基本字段全部 disabled，新建入口隐藏，子项表显示 CHILD-01、子产品验收名称、颜色红色及精确 123.123456 USD，表头明确当前规格与创建时成本。空规格区、规格初始化、编辑/启停入口均不存在。证据 .scratch/product-bundle-detail-readonly-klfc.json；会话停止无失败，夹具 85092 退出 0。本轮仅验证前端接受受控响应的只读展示，真实认证/跨角色行为及完整组合创建编辑仍未完成，整体目标 active。

#### 组合详情规格名称与布局（2026-10-10）

组合详情移除不适用的空规格明细区，子项表增加规格当前名称，detail 通过子项具体规格读取按顺序的类型和值名称，列明确标注规格当前、成本创建时，避免把可编辑规格名称误称为冻结快照。隔离创建测试增加实际 Red 名称断言，一项 45 断言通过；29/358 类型生成和 App 类型检查通过。浏览器夹具新增 --bundle，提供红色子项与 123.123456 USD 成本用于后续展示验证。具体规格历史名称快照、子项编辑、价格模式和图片仍未实现；新布局尚待浏览器验收，整体目标 active。

#### 组合子项详情读取与初步展示（2026-10-10）

产品 detail 在 fresh read 和组织限定下返回 isBundle 与按 position 排序的子项 ID、产品/规格引用及版本、编号名称成本快照，Decimal 成本转精确字符串。前端详情新增只读子产品表，标注成本为创建时快照；组合父项不提供规格初始化入口。尚未隐藏空规格明细区、未显示具体规格名称/图片或子项编辑，不能称完整 OKKI 组合详情。

扩展隔离创建测试至一项 44 断言，验证 detail 的组合类型、子项顺序及不暴露 organizationId，生成 29/358 成功，API 类型通过。初次前端使用了不存在的 SimpleTable headers 参数，改为共享组件 columns 后重新检查；新表格浏览器验收及真实登录范围仍待补齐，整体目标 active。

#### 组合新建事务与授权隔离验收（2026-10-10）

扩展真实数据库创建集成测试至一项 41 断言：旧子产品版本与注入审计失败后组合父项不存在且编号序列完整恢复；拒绝同时 axes/children；成功创建版本 1 的组合父项，普通及规格两子项顺序与规格引用正确，父项没有规格；撤权后组合新建拒绝。清理先删除本轮组合父再删除子产品及其他测试记录、恢复编号及策略。格式检查通过（去除初次 non-null assertion 警告），API 类型检查通过。此为服务与隔离数据库授权证据，真实认证 HTTP、子项详情读取、选择器、界面与完整价格等仍待验收/实现，整体目标 active。

#### 组合新建接入现有创建服务（2026-10-10）

现有新建输入增加可选 children，与 axes 互斥；拆出独立子项契约避免基本信息/组合契约循环引用。ProductCatalogService.create 延用事务内 fresh read/create 与手动编号独立权限，创建 isBundle 父项，保存子项快照及 childCount 审计，与序列分配、父创建共用 Serializable 事务。未新增 API 名称，沿用 products.create，生成 29 路由/358 过程成功；API 类型检查、既有创建隔离回归一项 30 断言通过。新增组合创建的真实授权、审计回滚和序列回滚场景尚待专项验收，组合编辑/读取子项/选择器和界面尚未实现，不能宣称整个组合产品完成。整体目标 active。

#### 组合子项事务保存与运行器问题（2026-10-10）

新增 persistProductBundleItems 内部助手，检查同组织父项 isBundle、拒绝已有子项/规格，然后解析新鲜引用并批量存储顺序与编号/名称/成本快照。调用方必须负责授权、父创建、审计和 Serializable 事务；尚未注册公开接口。隔离测试验证下游异常回滚子项、成功两项有序持久化、精确成本快照、重复初始化拒绝以及父删除级联，最终一项 17 断言通过，API 类型检查通过。

直接 Prisma 拒绝断言首次遇到 Bun PrismaPromise 兼容问题，改成 Promise.resolve 后两次出现 Bun 1.4.2 segmentation fault。移除该组运行器崩溃的直接删除/更新断言后完整测试通过；崩溃前输出外键及版本 CHECK 拒绝日志不能作为完成的全套边界验收。新增仅隔离库、十五分钟内严格 bundle-UUID 名称的残留清理工具，先删组合父再删子产品/组织，清理后 remainingProducts=0。直接 SQL 边界应改用独立稳定运行器补验，公开保存、权限和界面仍未完成。整体目标 active。

#### 组合产品子项类型保护（2026-10-10）

子项解析新增 isBundle 检查，禁止组合产品作为子产品，与 rmxm 选择器仅提供无规格/多规格的观察一致；此规则仍需后续其他角色/既有组合证据确认。既有 createVariants 增加组合产品不能初始化规格的拒绝，不改变已有规格编辑行为。子项隔离 SQL 测试增加组合标记场景，一项十断言通过；既有配置回归一项 135 断言通过（预期唯一键/成本约束失败日志属于断言），格式及 API 类型检查通过。初始化组合拒绝的新分支尚无直接权限集成验收，存储边界、原子保存及 UI 仍未完成，整体目标 active。

#### 组合产品存储结构（2026-10-10）

新增产品 isBundle 标记（旧产品默认 false）、ProductBundleItem，保存有序子产品/具体规格引用、产品及规格版本、编号/名称/成本快照。复合外键将父产品、子产品和规格限制在同一组织，并将规格绑定到正确子产品；父删除级联子项，被引用产品/规格删除 Restrict。增加位置、重复引用、自引用、版本对和成本币种约束。审查发现 SQL CHECK 对 NULL 的三值逻辑漏洞，追加版本对修正迁移要求具体规格版本显式非空，未修改已应用迁移。

Prisma validate/generate 成功，112/113 两个新迁移仅应用隔离 55441，113 migrations 全部完成。业务数据库未迁移。真实存储边界 SQL 测试、isBundle 与子项非空的一致性、循环组合、初始化规格对组合产品限制及服务保存仍待实现；结构存在不作为组合产品业务完成证据。整体目标 active。

#### 组合产品子项隔离 SQL 验收（2026-10-10）

新增 product-bundle-children.integration.spec.ts，强制数据库为 127.0.0.1:55441/crm_access_control_20261006。真实事务读取验证选择顺序及成本精确字符串 123.123456/USD，并拒绝旧产品版本、其他组织产品、把多规格产品当普通引用、错误产品下的规格、旧规格版本和停用规格。一项测试九断言通过，finally 删除本轮 UUID 前缀产品（级联规格）及组织；没有修改业务数据库或访问策略。格式与 API 类型检查通过。此证据仅证明内部解析助手，未证明公开接口授权、组合存储/保存/计算或 OKKI 全功能一致，整体目标 active。

#### 组合产品事务内子项解析（2026-10-10）

新增 resolveProductBundleChildren 内部助手，在调用方事务中按 WORKSPACE_ID 查询子产品，验证产品当前版本；普通引用要求没有规格，规格引用要求该产品下的具体规格存在、版本匹配且启用。结果保留选择顺序，携带编号、名称和规格成本精确字符串，供未来原子保存及快照使用。未接入公开路由，助手不替代调用方的新鲜读取/新建授权；尚无组合类型存储，不能据此证明递归组合限制。格式与 API 类型检查通过，真实隔离 SQL 验收、存储模型、原子保存和权限测试仍待补齐。整体目标 active。

#### 组合产品子项输入契约（2026-10-10）

新增独立 product-bundle.contracts，基础信息复用既有契约，子项区分无规格产品与具体规格，要求产品版本以及规格 ID/版本，保留选择顺序，拒绝空子项、重复引用、非法版本及未声明的数量字段。子项上限 1000 为项目暂定保护值，未验证 OKKI 上限，未新增注册 API 或迁移数据库。契约测试两项通过，覆盖有序混合引用与五种非法输入；格式及 API 类型检查通过。后续仍须实现组织/权限/实时版本、普通产品类型、规格启用与归属、循环引用及原子保存，不能将输入校验作为真实保存能力或 OKKI 全量对齐完成证明。整体目标 active。

#### OKKI 组合产品草稿只读对照（2026-10-10）

腾讯 BSK 会话 rmxm 从交易产品新建组合产品进入选择子产品，初始加载 0 后重新观察为 475 条，不能用加载瞬间 0 当作空数据。选择器含全部、无规格、多规格三个页签，编号/型号/名称、规格、分组及产品字段筛选，已选区域支持清空和移除。仅在未保存草稿中选中一个现有子产品并确认，打开新建组合产品表单；未输入名称、未保存、未改现有产品，随后取消并停止会话无失败。

表单包含基本信息与最多六张图片、子产品列表添加/移除、离岸价固定/区间/数量阶梯定价、最小起订量、含税成本价固定或按子产品成本总计、币种、尺寸/包装/外箱信息、报关字段、自定义属性与附件。本次子产品行未观察到数量编辑控件，不推断数量或递归组合规则。证据 .scratch/okki-bundle-product-selector-rmxm.json、okki-bundle-product-draft-rmxm.json。组合产品模型、权限校验、价格计算、保存及订单快照仍未实施；整体目标 active。

#### 产品新建菜单浏览器验收（2026-10-10）

腾讯 BSK 会话 gkow 使用新建权限夹具验证新建产品下拉含无规格产品、多规格产品，选择多规格打开新建多规格产品弹窗，红蓝选择可见，空选择保存禁用；Escape 完全返回列表后重新打开菜单，选择无规格打开基本表单且无规格选择。证据 .scratch/product-menu-multiple-gkow.json、product-menu-simple-gkow.json；createRequests=0、created=[]，未写业务数据，会话停止无失败，夹具 23891 退出 0。本轮证明菜单及对应表单打开，不证明焦点返回位置、无新建权限隐藏或组合产品实现；这些仍待验证/实施，整体目标 active。

#### 产品新建菜单入口对齐（2026-10-10）

依据 OKKI trgv 只读新建菜单证据，将现有普通与多规格新建合并到新建产品下拉菜单，菜单项无规格产品、多规格产品分别打开已实现且验收过的表单。使用共享 DropdownMenu，不增加样式覆盖。组合产品仍缺业务模型和执行能力，未以空菜单冒充完成。格式和应用类型检查通过，新菜单焦点、打开对应表单及权限隐藏尚待浏览器补验；原保存验收继续作为表单逻辑证据，不直接证明此次菜单交互。整体目标 active。

#### 规格初始化请求关闭保护浏览器验收（2026-10-10）

腾讯 BSK 会话 dtou 使用 --specification-edit --detail-delay，为无规格现有产品选择红色并保存，延迟期间 Escape 后详情仍打开，基础输入、关闭、规格选择与保存禁用，右上角 Close 不存在。重复观察原运行夹具后确认成功：详情显示一个红色启用规格，基础操作恢复，初始化表单消失；variantRequests=1、产品版本 2、规格数 1。证据 .scratch/product-variant-init-pending-dtou.json、product-variant-init-saved-dtou.json。会话停止无失败，夹具 4163 退出 0。外部点击关闭、延迟失败与真实业务部署仍待验证，客户及邮件全量 OKKI 对齐目标保持 active。

#### 规格资料保存关闭保护浏览器验收（2026-10-10）

腾讯 BSK 会话 lxmg 使用 --variants --detail-delay，编辑红色规格备注为延迟保存规格备注并保存，延迟期间按 Escape，详情及编辑表单保留，输入、取消、基础关闭和规格操作均 disabled，右上角 Close 不存在；确认响应后仅编辑表单关闭，详情表格显示新备注，其他操作恢复。证据 .scratch/product-variant-editor-pending-lxmg.json、product-variant-editor-saved-lxmg.json、product-variant-editor-state-lxmg.json。会话停止无失败，夹具 74589 退出 0。另修正初始化区域文案：基础保存期间显示正在保存基本信息，未保存修改仍显示原提示，格式与应用类型检查通过；新文案本身未额外浏览器验收。初始化请求、外部点击及真实业务部署仍待验证，整体目标 active。

#### 规格启停请求关闭保护浏览器验收（2026-10-10）

腾讯 BSK 会话 kjxl 使用 --variants --detail-delay，点击停用红色规格后按 Escape，详情仍打开，基础输入与关闭按钮禁用，两条规格的启用与编辑入口禁用，右上角 Close 不存在；等待确认后红色显示停用，所有入口恢复，详情保持打开。夹具 variantUpdateRequests=1、产品版本 2、红色 enabled=false/version=2，蓝色仍 enabled=false/version=1。证据 .scratch/product-variant-toggle-pending-kjxl.json、product-variant-toggle-saved-kjxl.json、product-variant-toggle-state-kjxl.json。会话停止无失败，夹具 89423 退出 0。规格明细保存和初始化请求及外部点击尚待补验，整体目标 active。

#### 产品详情基础保存延迟浏览器验收（2026-10-10）

腾讯 BSK 会话 nyfm 使用 --specification-edit --detail-delay 夹具，对没有规格的现有产品直接保存未修改的基本表单。延迟期间按 Escape 后详情仍打开，所有基础输入及关闭按钮禁用，右上角 Close 不存在，红蓝规格选择和规格初始化保存均禁用。确认响应后弹窗完全消失返回列表，夹具 updates=1、variantRequests=0、产品版本 2。证据 .scratch/product-detail-basic-pending-nyfm.json、product-detail-basic-saved-nyfm.json；会话停止无失败，夹具 96406 退出 0。本轮只覆盖基础保存成功和初始化入口互斥；规格明细、启停、初始化请求本身及外部点击关闭尚待浏览器验证。保存期间初始化区域提示沿用了未保存修改文案，需进一步区分正在保存状态。整体目标 active。

#### 产品基础信息与规格写入互斥（2026-10-10）

基础信息提交期间单独记录 basicBusy，禁用规格启用、规格编辑和初始化入口，即使基本表单没有变更也不会同时提交旧产品版本。规格请求期间基础表单关闭按钮显式禁用，保留父层关闭拦截。夹具增加 --detail-delay，延迟基础信息更新、规格状态/明细更新及初始化十秒，供下一轮浏览器验证。格式与应用类型检查通过；本次互斥及详情关闭行为尚待浏览器验收，整体目标 active。

#### 产品详情请求期间关闭保护（2026-10-10）

详情页将基础信息保存、规格启用切换、规格明细保存及规格初始化的请求状态传到目录页，执行期间拒绝关闭 Sheet 并隐藏右上角关闭入口。规格编辑及初始化同时阻止基础表单关闭回调，明细保存的保护持续至详情重新读取完成，失败 finally 恢复。未使用 useEffect。首次类型检查发现 onMutate 的 void 返回与 tRPC 的 undefined 上下文不兼容，显式返回 undefined 后应用类型检查通过，格式检查通过。关闭行为及并发时序尚待浏览器验收，新建关闭保护同样仍待补验。整体目标 active。

腾讯 BSK 会话 dbfh 使用 --create-delay --create-error-once 验收新建流程。提交后的快照显示正在保存与关闭按钮 disabled，右上角 Close 不存在；按 Escape 后弹窗仍打开且名称保留。确认失败后表单恢复输入、保存和关闭入口，createRequests=1、created=[]，没有自动重试。再次 Escape 触发关闭过渡，快照中表单卸载但动画中的 dialog 仍存在，未将此快照当作完全关闭证明。证据 .scratch/product-close-guard-pending-dbfh.json、product-close-guard-failed-dbfh.json。会话停止无失败，夹具 34650 退出 0。未验收外部点击、成功响应及详情页的关闭保护，整体目标仍 active。

#### 新建产品请求期间关闭保护（2026-10-10）

新建表单在提交事件中通知目录页 pending 状态，并在 finally 中恢复；目录页保存期间拒绝 Sheet 的关闭状态变更，隐藏右上角关闭入口，表单已有关闭按钮继续禁用。成功确认后仍可正常关闭。未使用 useEffect 或修改共享组件样式。浏览器夹具增加 --create-delay 的十秒响应延迟以便验收 Escape、外部点击及关闭入口；代码格式和应用类型检查通过，此交互尚待浏览器验收。产品详情编辑的请求关闭保护和未知提交结果恢复仍未完成，整体目标 active。

#### 多规格新建冲突提交保护（2026-10-10）

多规格新建遇到 CONFLICT 后，保存按钮及提交处理均阻止再次发送旧版本，须重新预览成功并重置错误后恢复保存。产品新建与基础信息更新显式 retry=false，避免继承查询客户端的自动 mutation 重试策略。Biome 和应用类型检查通过；此前 oixy 浏览器记录验证了重新预览成功路径，本次新增禁用状态尚待浏览器补验。响应丢失后的创建幂等恢复仍未完成，整体目标 active。

腾讯 BSK 会话 bqvp 补验新增保护：注入规格版本冲突后，快照明确保存按钮 disabled，产品名称及红色选择保留，夹具 createRequests=1 且 created=[]；重新预览后保存恢复可用，再次明确点击生成一个产品，createRequests=2、createdCount=1。证据 .scratch/product-conflict-guard-disabled-bqvp.json、product-conflict-guard-saved-bqvp.json、product-conflict-guard-state-bqvp.json。会话停止无失败，夹具 53242 退出 0。此结果补齐上一段待验的按钮状态，未覆盖网络响应丢失后的恢复或真实业务部署。

#### 多规格新建失败与冲突浏览器验收（2026-10-10）

腾讯 BSK 会话 oixy 使用本项目 React 界面及隔离 HTTP 夹具，账号仅有产品读取和新建权限。输入产品名称、中文名称并选中红蓝两个规格；首次注入确认失败后，字段与选择保留，createRequests=1、created=[]。第二次注入规格版本冲突后，仍保留字段及两行预览；点击重新预览规格后清除冲突提示，第三次保存生成且仅生成一个产品，自动编号 00000001、产品版本 1、两个启用规格版本 1，使用更新后的规格类型版本 2。

新建后打开详情，基础字段禁用、两条规格可见，无编辑按钮或启用切换入口。证据位于 .scratch/product-multiple-create-failed-oixy.json、product-multiple-create-conflict-oixy.json、product-multiple-create-readonly-oixy.json、product-multiple-create-state-oixy.json。浏览器会话停止无失败，夹具 78182 正常退出 0，应用 tsc --noEmit 通过。本轮未使用业务数据库，不证明真实业务部署、网络响应丢失后的创建恢复或全部 OKKI 布局一致；整体目标保持 active。

#### 规格分组管理界面改名与删除

规格分组列表增加改名表单与删除确认框，发送当前ID/version，失败保持表单与提示；重新读取可取回新版本，成功使规格及分组查询缓存失效，删除返回第一页。使用共享组件，无useEffect和页面样式覆盖。待请求期间禁用本行操作和确认框关闭。

腾讯BSK会话hfvo在无数据库前端HTTP夹具验证分组001改名为验收改名分组，列表显示正确；确认删除后总数101变100，state确认group-1不存在。证据specification-group-renamed-hfvo.json与specification-group-deleted-hfvo.json。会话停止failed/return_failures为空，夹具退出0。格式与App类型检查通过。此轮浏览器仅验证成功路径，失败保留/版本冲突浏览器场景及真实业务环境仍待验收；规格更新/删除、多规格产品及其余客户OKKI范围未完成，目标保持active。

### OKKI 产品体积自动计算与手动覆盖补证（2026-10-10）

腾讯 BSK jrnq 在交易的新建无规格产品未保存表单中观察：尺寸长宽高单位 cm，产品体积 m³，净重 kg；包装和单箱分别具有尺寸、体积、重量与产品数。输入产品尺寸 10、20、30 后体积自动成为 0.006；直接填写体积 0.123456 后保留该值；随后长度改为 11 后体积重新计算为 0.0066，覆盖手动值。证据 .scratch/okki-product-logistics-initial-jrnq.json、okki-product-logistics-dimensions-jrnq.json、okki-product-volume-override-jrnq.json、okki-product-volume-recalculated-jrnq.json。明确取消新建，session stop 的 failed 和 return_failures 均为空；未保存源产品。此证据确认产品体积可编辑且尺寸变化会重算，未证明小数舍入、空尺寸、包装/单箱的同类计算或跨角色权限。对应本地物流存储与编辑器仍待实施，整体目标 active。

### 产品物流契约首步（2026-10-10）

新增 product-logistics.contracts.ts，分离 product/packaging/carton 的尺寸、体积、重量和数量、包装说明；严格拒绝未知字段，使用十进制字符串，缺省测量保留 null，体积可独立于长宽高填写以保留已观察的 OKKI 手动覆盖行为。当前测量采用本项目 Decimal18,6 边界，包装数量采用非负整数字符串；这些精度及数量限制是本地暂定约束，尚待 OKKI 来源验证，不声称等价。4 项契约测试 / 26 断言通过，覆盖精确数值、不完整/非法输入、未知字段与说明 NUL。Biome 格式修正通过。此契约尚未接入路由、数据库、编辑器与体积计算，不能作为物流功能已完成证据；整体目标 active。

### 产品物流存储与服务接入（2026-10-10）

ProductCatalogEntry 新增 nullable logistics JSONB；migration 20261012005000_product_logistics 只应用隔离 127.0.0.1:55441/crm_access_control_20261006，117 migrations。数据库检查只保证 SQL NULL 或 JSON object，深层字段目前由严格 Zod 契约校验，直接 SQL 深层约束尚未补齐。创建/更新输入物流 optional nullable：省略更新保留、null 清除；保存使用既有 Serializable 权限复核/版本/审计事务，审计增加 logisticsProvided。授权详情和保存响应重新严格解析 JSON，避免递归 Prisma JSON 类型泄露引起前端 TS2589；修复后 API 与 App 类型检查均通过，tRPC 仍29 routers/358 procedures。扩展隔离创建服务整组78断言通过：创建精确体积/大重量读取、审计故障回滚、更新保存/省略保留/null清除、旧版本拒绝、撤权更新拒绝且数据库值保留。finally恢复序列/权限并清理测试数据。物流编辑器/自动计算、真实HTTP和浏览器验收、来源精度/数量限制验证及业务库部署未完成，整体目标 active。

### 产品物流编辑器接入（2026-10-10）

新增共享组件组成的 product-logistics-editor.tsx，显示产品、包装、外箱的尺寸/体积/重量/产品数与说明。ProductForm 从授权详情初始化 logistics，创建/更新提交严格解析数据，全部空白为显式 null 清除；无编辑权及保存中禁用，非法值阻止按钮和 submit，现有失败草稿保留与冲突重载适用物流字段，放弃提示同步更新。产品尺寸有效变化使用 BigInt 十进制精确换算 cm³→m³，10×20×30=0.006，11×20×30=0.0066；可手动修改体积，下次有效尺寸变化覆盖，符合已观察来源案例。极小尺寸计算保留全精度而非静默舍入；超过现有六位小数存储上限会被契约拒绝，来源舍入规则未验证，这仍是差异保留项。包装和外箱目前不自动计算，等待来源观察。2项编辑器辅助测试/13断言通过，验证换算、非法/空尺寸、极小值、空白清除与独立体积序列化；App类型/Biome通过。浏览器夹具增加--logistics初始值、保存与更新解析，用于下一步真实UI验收；本轮尚未执行浏览器交互，不声称UI已验收或业务库已部署。整体目标 active。

### 产品物流浏览器保存与冲突验收（2026-10-10）

腾讯 BSK ofwx、无数据库夹具7757：详情初始化产品尺寸10/20/30、手动体积0.123456、每包装12、单箱毛重123.123456；长度改11后自动0.0066，手动改0.234567明确保存，state updates1/version2/volume0.234567；重新打开值和包装数量/重量保留。负体积-1显示校验提示、保存disabled，updates仍1。证据 .scratch/product-logistics-initial-ofwx.json、calculated-ofwx、after-save-ofwx、reopened-ofwx、state-ofwx、invalid-ofwx（后五者完整前缀product-logistics-）。启动传入--error不属于夹具失败参数，实际保存成功，因此未把这次算作失败草稿验收。

随后单独 BSK ixjl、夹具9091 --logistics --conflict：输入体积0.654321并明确保存后409，草稿仍0.654321，保存disabled，提示重载会放弃物流修改；state updates0/服务器体积0.123456。明确重新加载后恢复0.123456、保存可用。证据 .scratch/product-logistics-conflict-ixjl.json、product-logistics-conflict-state-ixjl.json、product-logistics-reloaded-ixjl.json。两会话清理失败列表均为空，两夹具通过shutdown退出0。证明当前组件本地保存/非法输入/模拟版本冲突行为，不能替代真实HTTP角色验收、源精度舍入验证或生产部署；整体目标active。

### 产品物流真实登录 HTTP 验收（2026-10-10）

扩展既有隔离 Nest/BetterAuth/tRPC 回归：组合创建携带物流产品尺寸10/20/30与独立手动体积0.123456、包装数量12、单箱毛重999999999999.123456；授权详情使用严格 productLogistics 解析并精确相等。NaN体积、七位小数、分数产品数量和隐藏额外section提交均400。创建权限不足以更新仍403；补充update后明确修改体积0.654321成功，详情值相等；版本过期更新409；撤权后包含logistics:null的清除请求403，数据库仍为更新后的完整物流。既有身份、定价、成本、规格验证保留；整组1项/180断言通过。API类型与Biome检查通过。helper finally恢复权限/序列、关闭Nest并清理认证会话/账号/产品引用/审计。此证明本地真实授权HTTP路径，不证明业务库部署、OKKI源角色映射、深层直接SQL约束及源舍入/包装计算；整体目标active。

### OKKI 包装与外箱体积补证并接入重算（2026-10-10）

腾讯BSK egyt只读进入新建无规格未保存表单：包装10×20×30cm自动0.006m³；外箱20×30×40自动0.024m³；手动分别改0.123456/0.234567保留；随后长度11/21分别重算0.0066/0.0252并覆盖手动值。证据 .scratch/okki-packaging-initial-egyt.json、calculated-egyt、overridden-egyt、recalculated-egyt（完整前缀okki-packaging-）。据此移除本地重算仅限product的条件，product/packaging/carton均在有效长宽高变化时精确换算并覆盖体积；手动体积保持可填。App类型/Biome通过，既有辅助测试2项/13断言通过；包装/外箱的新本地UI行为尚待浏览器验收。

同一未保存源表单的精度样例：输入产品长度1.234567被格式化1.23，宽高1/1，体积0.000001；改1.56后体积0.000002；改1.50被格式化1.5，体积0.000001。BSK格式化造成fill_value_mismatch后观察实际值，未重复盲填。证据 .scratch/okki-volume-precision-egyt.json、okki-volume-rounded-egyt.json、okki-volume-half-egyt.json。这些案例证明观察到的尺寸两位小数及体积六位显示，但半位结果不能直接当成精确十进制四舍五入规则，可能涉及源浮点计算路径；来源机制、其他字段精度仍待核验。本地目前保留精确计算/六位存储校验，仍有来源精度差异，不标为1:1。明确取消未保存表单并停止会话，failed/return_failures为空，未保存源产品。整体目标active。

### 产品物流数据库深层约束补齐（2026-10-10）

新增 migration 20261012006000_product_logistics_validation，immutable validProductLogistics 校验存储后的完整标准结构：顶层恰好product/packaging/carton，各section字段完整且没有额外键；测量只接受null或非负Decimal18,6格式字符串，数量只接受null或非负12位整数字符串，说明须字符串且不超过20000字符；SQL NULL允许清除，JSON null拒绝。该约束采用当前本地契约，不声称源精度一致。迁移仅应用隔离55441，共118 migrations，未迁移业务库。

Node/pg直接SQL20检查通过：数组/空对象/JSON null/额外键/缺失section、NaN/负数/指数/七位小数/前导零/数字布尔、分数或错误数量、null包装方式及超长说明拒绝23514；精确手动体积和大重量仍完整相等，SQL NULL清除合法。全部BEGIN事务最终ROLLBACK，remaining fixture count0/cleanup true。格式检查通过；加入约束后重新执行创建服务78断言及真实登录HTTP整组180断言均通过，确认API默认化保存与新约束兼容。产品精度/舍入对照、本地包装外箱浏览器验收和生产部署仍待完成，整体目标active。

### 包装外箱与只读物流浏览器补验（2026-10-10）

腾讯BSK bgny、无数据库夹具7443：包装10/20/30自动0.006，外箱20/30/40自动0.024，产品原手动体积0.123456保持；手动改包装0.345678、外箱0.456789明确保存后state updates1且两值精确保留。证据 .scratch/product-packaging-calculated-bgny.json、product-packaging-saved-state-bgny.json。本轮验证本地新增两区域重算与独立保存，未实际执行覆盖后再次改变尺寸，本地该后续行为仍不能用这轮快照证明。

随后BSK sako、夹具14437 --logistics --read-only：所有产品/包装/外箱物流输入均disabled，保存入口不显示，updates0；已有体积/数量/重量正常显示。证据 .scratch/product-logistics-readonly-sako.json、product-logistics-readonly-state-sako.json。两session stop failed/return_failures均空，两个fixture shutdown后退出0。证明当前组件权限显示与本地保存，不等同OKKI跨角色访问对照或真实业务部署；来源精度/舍入差异及其余全范围仍待完成，目标active。

### 体积六位舍入对照修正（2026-10-10）

腾讯BSK vmfz未保存源新建产品，宽高1/1cm，长度3.5→体积0.000004、5.5→0.000006、6.5→0.000007，快照 .scratch/okki-rounding-3-5-vmfz.json、okki-rounding-5-5-vmfz.json、okki-rounding-6-5-vmfz.json。与前轮1.23→0.000001、1.5→0.000001、1.56→0.000002联合比较，Node两计算候选测试显示先各尺寸/100换为米再相乘并toFixed(6)匹配所有观察，直接cm乘积/1000000在多个半位案例不匹配。该机制是根据可见案例作出的推断，不声称取得源代码或涵盖全部边界。取消源未保存表单并停止session，failed/return_failures为空。

本地productVolume改用各尺寸换米相乘、toFixed(6)、去尾小数零；产品/包装/外箱复用该规则，存储继续十进制字符串。替换原精确BigInt未舍入方案，减少小体积因超过六位导致保存无效的已确认来源差异；2项/21断言包含六个来源案例、普通尺寸、整数末尾零、不完整非法输入与手动值序列化，均通过，App类型/Biome通过。尺寸输入两位格式化尚未接入，其他区域半位来源/极大边界及舍入更新后的本地浏览器验收未证明，仍非全量1:1；整体目标active。

### 六位体积舍入本地浏览器补验（2026-10-10）

腾讯BSK zjpx、无数据库夹具1893：产品尺寸1.5/1/1时体积0.000001且保存可用；长度改3.5后体积0.000004且保存可用。明确保存后state updates1/volume0.000004。快照 .scratch/product-volume-half-zjpx.json、product-volume-rounded-zjpx.json、product-volume-rounded-state-zjpx.json。当前组件重算/保存匹配对应源半位案例；非对所有输入或其余包装半位的完整等价证明。停止session failed/return_failures为空，shutdown夹具退出0。尺寸输入格式化、其他物流字段精度、其余目标范围和实际部署仍待完成，目标active。

### 物流输入精度与数量差异新证据（2026-10-10）

腾讯BSK wlmj在未保存新建无规格源表单：产品长度输入1.239，实际1.23；产品净重输入1.234567，实际1.2345。两者fill_value_mismatch后读取快照，未盲重试，显示样例为截取小数位而非四舍五入。包装每产品数输入1.9保留；随后外箱每产品数输入1.9，快照前者仍1.9、后者1.9，未显示整数错误。证据 .scratch/okki-logistics-fields-wlmj.json、okki-dimension-format-wlmj.json、okki-weight-format-wlmj.json、okki-count-format-wlmj.json、okki-counts-blurred-wlmj.json。明确取消表单并停止session，failed/return_failures为空，未保存源记录。

此新证据与本地尺寸/重量均六位及数量整数限制不一致，必须继续修正/核验；不能将此前本地整数测试、SQL约束或HTTP400当作OKKI等价证据。数量小数仅验证可见输入及焦点切换，源后端提交是否接受仍未证明；不应未经来源验证将其标为全链路允许。本轮记录实测差异，尚未改相关契约/迁移/编辑器。整体目标active。

### 产品尺寸与净重输入格式接入（2026-10-10）

ProductLogisticsEditor 的product区域在输入事件中格式化长宽高两位、netWeight四位小数，截去多余位后再重算体积，匹配源长度1.239→1.23、净重1.234567→1.2345。width/height使用同一尺寸规则，尚未逐字段复测来源。空串、1.等输入中间态保留；负数/NaN保留为非法草稿交由契约阻止提交；体积不应用尺寸截位。初始服务器字段不经格式化，不在加载或未编辑保存时静默改写现有精度。底层API/JSON约束仍保留六位以兼容已有数据，不能据此称源后端精度一致。辅助测试扩为3项/30断言通过，App类型/Biome通过；格式化实际浏览器交互尚待验收，包装外箱输入及数量小数支持仍为差异项，整体目标active。

### 产品输入截位浏览器补验（2026-10-10）

腾讯BSK jhhf、无数据库夹具12161：长度1.239输入实际1.23，基于宽20/高30自动体积0.000738；净重1.234567输入实际1.2345。两次fill_value_mismatch为预期格式化差异，观察后继续未盲重试。明确保存后state updates1且length1.23/volume0.000738/netWeight1.2345，证明本地输入→计算→提交保存值。证据 .scratch/product-logistics-format-jhhf.json、product-logistics-format-state-jhhf.json。session stop failed/return_failures空，fixture shutdown退出0。本轮未验证包装/外箱精度或数量小数源保存规则，其余目标与部署仍待完成，目标active。

### 物流数量小数本地接通（2026-10-10）

基于源包装/外箱1.9输入可保留的证据，productCount契约改用与测量相同的非负Decimal18,6字符串，UI两数量栏inputMode改decimal、校验文案取消整数限制。新迁移20261012007000_product_logistics_decimal_quantities替换immutable校验函数数量分支，保留旧已应用迁移，不改历史checksum。仅隔离55441应用，共119 migrations。数量六位及12位整数上限沿用本地数值范围，源对应上限/提交接受仍未验证。

5项物流契约/28断言通过，新增包装1.9/外箱0.000001精确读取；Node/pg直接SQL20检查通过，标准fixture使用两小数数量、存储deepEqual，拒绝七位数量与非法值，rollback清理true。真实登录HTTP整组180断言通过，组合创建包装1.9→严格详情productLogistics完全相等，超六位数量400，既有更新/撤权/版本检查保留。Biome通过。本地支持匹配可见输入，不等同OKKI源后端提交已验证；新数量小数浏览器验收和其余目标仍待完成，目标active。

### 数量小数浏览器验收与磁盘写入恢复（2026-10-10）

腾讯BSK srfj、无数据库夹具12009：每包装1.9、每箱0.000001均保留，保存可用；明确保存后state updates1且两数量精确保留。证据 .scratch/product-logistics-quantities-srfj.json、product-logistics-quantities-state-srfj.json，C盘visualizations目录另有完整备份。session stop failed/return_failures为空，fixture shutdown退出0。此证明本地新小数输入与保存，不证明源后端接受小数。

首次F盘快照写入失败，实测F free0/C约5.31GB。先写完整证据到已授权C盘visualizations路径并完成会话清理。检查项目.turbo/cache只有普通缓存文件、未发现turbo进程后，验证源精确F:/AIcrm/.turbo/cache及目标C:/temp/AIcrm-runtime-cache/root-turbo-cache-20261010边界，将完整缓存迁移并建立原路径Junction，未删除用户文件或活动Next缓存。迁移后F约131MB可用/C约5.17GB，快照复制回项目并写本记录；容量仍紧张，非根因已解决。新缓存链接必须保留，勿对链接递归删除。整体目标active。

### 部署备份目录完整保留并恢复磁盘余量（2026-10-10）

项目限定扫描跳过node_modules/.git、数据库data/distribution及reparsepoint，最大非依赖文件是ubuntu-deploy中的200988225字节数据库dump与101379454字节Agent归档；不作为可删缓存处理。确认目录无reparsepoint、无其他进程命令引用该目录，验证源精确F:/AIcrm/.scratch/ubuntu-deploy与目标C:/Users/Chen/.codex/AIcrm-preserved-artifacts/ubuntu-deploy-20261010边界，完整迁移目录并建立原路径Junction。dump及archive的SHA256迁移前后相等，递归文件数10相等，原路径仍可读取。未删除备份/业务数据或重启服务。实测F余量436400128字节、C4847796224；容量仍有限，不声称根因已解决。新的preserved-artifacts备份目标与Junction需要长期保留，不得当cache清理。恢复了后续代码/证据写入余量，整体目标active。

### 包装外箱分字段输入精度来源与实现（2026-10-10）

腾讯BSK jnvl新建无规格未保存表单逐字段观察：包装长度1.239→1.23，包装毛重1.234567→1.2345；单箱长度1.239→1.23，单箱净重及毛重1.234567→1.23；每包装产品数1.23456789保留，切换到外箱字段后仍保留；每箱产品数1.23456789→1.23。每步使用新snapshot根据可见LabelText解析对应spinbutton ref，再fill并读回，格式化mismatch未盲重试。证据 .scratch/okki-packaging-precision-initial-jnvl.json、okki-packaging-length-precision-jnvl.json、okki-packaging-weight-precision-jnvl.json、okki-carton-length-precision-jnvl.json、okki-carton-net-precision-jnvl.json、okki-carton-gross-precision-jnvl.json、okki-packaging-count-precision-jnvl.json、okki-carton-count-precision-jnvl.json、okki-packaging-precision-final-jnvl.json。

本地formatLogisticsMeasurement按section分配：长宽高两位，产品净重/包装毛重四位，外箱净重/毛重/数量两位；包装数量不截位。全部区域输入事件接入，已有初始化值不静默改写。4项/37断言与App类型/Biome通过。新格式化本地浏览器尚待验收；每包装数量八位虽可输入，本地契约/DB仍六位，明确保留差异待修正。源保存行为仍未验证。已明确取消源表单，session stop jnvl命令仍以exec handle88919运行、连续poll未终止；本轮尚无清理完成证据，不将此称清理成功，下轮继续同handle。整体目标active。

### 每包装数量八位精度本地接通（2026-10-10）

包装productCount独立契约允许非负12位整数/8位小数字符串，外箱存储仍保留旧六位以兼容已存数据，外箱UI按来源截两位。校验提示注明每包装八位/其他六位存储边界。新增migration20261012008000_product_packaging_quantity_precision，仅替换immutable函数包装数量分支为八位；历史迁移未改，隔离55441累计120 migrations，未迁移业务库。八位是目前已观察最低支持能力，源实际最大精度/后端保存仍未验证，不能声称上限一致。

物流契约5项/29断言、Node/pg直接SQL20检查及真实登录HTTP整组180断言通过：包装1.23456789精确创建/存储/授权详情相等，九位被拒绝，其他测量六位约束保留。直接SQL最终rollback清理true；HTTP finally恢复权限/序列并清理账号会话/产品审计。App类型/Biome通过；新八位浏览器验收仍待完成。

上一轮cleanup handle88919本轮返回终态exit1：session stop timed out waiting for extension。随后session list仍有jnvl，不能标清理成功；复核原session的snapshot已执行，目前exec handle33931仍运行。没有另开或重启浏览器，下一轮跟踪该观测handle及原session。源表单之前已明确取消，未保存源记录。整体目标active。

本轮收尾补记：API类型检查也通过。原session snapshot handle33931已返回exit1/tool RPC timed out after30s，为命令终态，不再poll该handle；仅原jnvl会话仍有待核验清理。源浏览器连接响应未恢复，新浏览器验收尚不可执行，不影响继续独立代码工作。

### BSK连接恢复与分字段八位数量浏览器验收（2026-10-10）

先读取BSK status/browsers：原fe72f546 connected、unresponsive=false、版本一致，jnvl仍在；据此重试原session清理，返回stopped jnvl、failed/return_failures空，未重启daemon或浏览器。上一轮超时的清理待验在此补齐。

BSK drzj、无数据库夹具11468：每包装输入1.23456789完整保留；每箱1.239截1.23；包装毛重1.234567截1.2345；外箱净重和毛重1.234567均截1.23。各步用新snapshot匹配可见textbox ref、格式化mismatch后直接读取结果，未盲重试。明确保存后state updates1，包装数量1.23456789/毛重1.2345、外箱数量及净毛重1.23精确保留。证据 .scratch/product-packaging-count-precision-drzj.json、product-carton-count-precision-drzj.json、product-packaging-weight-precision-drzj.json、product-carton-gross-precision-drzj.json、product-carton-net-precision-drzj.json、product-logistics-precision-state-drzj.json。停止drzj failed/return_failures空，fixture shutdown退出0。证明当前本地分字段输入与保存，不涵盖源后台提交/最大数量精度或完整目标；整体目标active。

### 报关基础字段契约首步（2026-10-10）

读取既有来源快照okki-packaging-precision-final-jnvl.json与okki-product-simple-create-aymi.txt，确认报关包括产品类目、海关编码HS Code、报关中文名/英文名、退税率/增值税率，两个率字段可见%单位、默认空，产品属性随类目加载。现有源码无对应产品customs实现。

新增product-customs.contracts.ts五个基础字段严格契约：HS文本保留前导零，名称trim/拒绝NUL，率使用非负十进制字符串与null缺省，单位直接百分比而非比例。当前HS100/名称500及率0..100/最多六位是本地暂定约束，来源长度/范围/精度尚待观察，不称OKKI等价。3项/17断言通过，覆盖前导零/小数精度/空缺省/100边界、非法/超范围/超精度、额外字段/NUL/超长文本；Biome通过。产品类目及属性联动未实现，契约尚未接API、数据库、UI或角色验收，整体目标active。

### 报关基础保存与数据库接入（2026-10-10）

ProductCatalogEntry新增nullable customs JSONB，创建/更新输入customs optional nullable，省略更新保留、null清除；服务沿用read/create/update授权与Serializable版本/审计事务，customsProvided记录在审计内，详情及保存响应严格解析结构而非递归Prisma JSON类型。新迁移20261012009000_product_customs加入validProductCustoms，要求五字段完整标准结构、文本长度按UTF16单位对齐Zod、率为null或非负六位百分比且<=100，SQL NULL允许清除、JSON null拒绝。迁移只用于隔离55441，累计121 migrations，未迁移业务库。

首次函数PL/pgSQL IF内CASE未括号导致42601/P3018；原migration没有事务因此留下新customs空列。隔离修复脚本先确认具体迁移未finished/未rolled_back、customs非null记录0、函数不存在，才删除本次空列并migrate resolve rolled-back。修正CASE括号，迁移加BEGIN/COMMIT后重新deploy成功；未动业务数据或重启服务。repair脚本有专用数据库与失败状态guard，不可在成功迁移再次运行。

创建服务整组83断言通过：创建HS前导零和13.000001率详情精确读取，更新customs保存，省略保留，旧版本清除拒绝，显式清除及撤权写入拒绝后数据库null保留；已有物流故障事务测试携带customs但本轮尚未单独断言故障后的customs值。API/App类型及Biome通过，tRPC仍29/358。数据库直接SQL、真实HTTP报关字段、UI、来源范围/精度及类目属性联动仍待验收/实施，整体目标active。

### 报关数据库约束直接验收（2026-10-10）

新增 apps/api/test/product-customs.constraints.mjs，在限定的 127.0.0.1:55441/crm_access_control_20261006 隔离库执行真实 INSERT/UPDATE。36 项检查通过：严格 JSON 字段、数值类型与格式、0–100 百分比边界、六位小数、文本长度及 UTF-16 非 BMP 字符边界、前导零 HS 文本原样保存、空文本和空税率、SQL NULL 清除。无效更新触发 23514，保存点回滚后原值保持；最终事务回滚并查询确认测试记录为零。未操作业务数据库。报关界面、分类属性及 OKKI 实际字段边界仍待补齐，此项证据不代表整体报关 1:1 完成。

### 报关基础编辑界面接入（2026-10-10）

产品表单新增 HS 编码、报关中英文名称、退税率、增值税率，使用共享 Field/Input，无新增样式和 useEffect。从授权详情初始化，创建及更新均提交 customs，空字段整体清空为 null；非法税率同时阻止提交和禁用保存，沿用编辑权限、提交中禁用和版本冲突重新加载。重新加载提示包含报关未保存内容。编辑解析回归 3 项/9 断言通过，验证 HS 前导零与税率精确回读、空值和明确零、越界与格式拦截；App 类型检查通过。尚未完成浏览器交互验收；分类属性尚未接入；线上及3200旧预览未部署本改动。

### 报关真实 HTTP 权限与回读验收（2026-10-10）

扩展真实 Nest/Better Auth/tRPC 产品验收：报关随组合产品创建并从 detail 精确回读 HS 前导零及六位税率；更新保存与回读；非法税率、数字 HS 和未知字段返回400；无编辑权、撤权后的清除返回403，数据库值保持；旧版本请求409；审计失败注入包含报关更新，完整原记录比较证明事务回滚。隔离库回归1项/188断言通过，复用原 finally 清理和角色恢复。此证据仍不替代报关浏览器验收、源站完整行为边界与业务部署。

### 报关基础浏览器验收（2026-10-10）

扩展真实 ProductsCatalog 的内存测试服务，支持报关初始化、创建和更新。Tencent BSK emyi 在 http://127.0.0.1:12872 验证五字段初始值、HS 前导零、税率100.000001错误提示及保存禁用；改为13.000001后真实点击保存，测试服务 updates=1 且报关值精确保留；重新导航并打开产品仍显示000001和13.000001。证据 .scratch/product-customs-initial-emyi.json、product-customs-invalid-emyi.json、product-customs-saved-state-emyi.json、product-customs-reopened-emyi.json。会话停止成功，内存测试服务 shutdown 完成，未连接业务数据库。只读与冲突浏览器场景尚需单独验收；源站字段边界、分类属性和部署仍未完成。

### 报关只读与冲突浏览器验收（2026-10-10）

Tencent BSK nosu 的只读内存页面显示五个报关输入均 disabled，无保存按钮；证据 product-customs-readonly-nosu.json。冲突会话记录于 .scratch/customs-conflict-session.txt，同名 product-customs-conflict-{session}.json、conflict-state、reloaded 文件保留证据：修改 HS 为000001后保存返回冲突，草稿保留且保存禁用；服务 updates=0 且 HS 仍0101210000；点击明确重新加载后恢复0101210000，保存恢复可用。两个浏览器会话均停止，内存服务均 shutdown，进程均exit0。源站边界、产品分类属性和部署仍未完成。

### OKKI 产品类目选择只读补证（2026-10-10）

Tencent BSK 使用新的独立会话打开已登录 OKKI，经交易→产品→新建无规格产品，仅操作未保存表单。观察报关信息含产品类目、海关编码（HS Code）、报关中文名/英文名及两项百分比税率；产品属性说明明确选择报关产品类目可加载属性。类目选择为独立弹窗，所有类型/最近选择类型两个视图，中文/英文/拼音搜索，分层列表以及取消/提交；搜索 Test Tubes 返回 Blood Test Tubes（采血器）。证据 .scratch/okki-category-form-{session}.json、selector、search 文件，session 在 okki-category-session.txt。尚未选择该结果，未验证层级提交、属性加载及更换类目时保留规则，不据此实现臆测的类目/属性结构。取消类目弹窗及新建表单，停止会话；未保存源站数据。

### OKKI 自定义属性与税率精度补证（2026-10-10）

Tencent BSK heiu 仅操作未保存的新建表单：添加自定义属性后出现名称和值两个文本框；填写验收属性/验收值并再次添加，原行保留、新行为空。属性提示“输入属性名称后自动填充”，实际建议与删除/排序未验证。证据 okki-custom-attribute-heiu.json、okki-custom-attributes-two-heiu.json。类目搜索结果缺少可操作语义引用，截图 okki-category-search-screen.png；未选择结果，不宣称已验证类目联动。

退税率输入13.12345678显示13.12；增值税率输入13.129也显示13.12，证明这两个可见输入截取两位小数（非四舍五入）。BSK fill_value_mismatch 后重新观察确认格式化结果，无盲重试。证据 okki-customs-rate-precision-heiu.json、okki-customs-vat-precision-heiu.json。本项目输入处理改为两位截取，已有六位服务端值初始化时仍完整保留，API/数据库六位存储维持兼容；不推断源站存储限制。编辑回归4项/17断言通过；新格式化尚待本地浏览器复验。表单已取消、会话停止成功，无源站保存。

### 本地税率两位格式化浏览器复验（2026-10-10）

Tencent BSK popv 连接新构建的真实 ProductsCatalog 内存页面（无数据库）。分别输入退税率和增值税率13.129，观察均显示13.12；点击保存后 updates=1，服务状态两值均为字符串13.12，符合已观察的 OKKI 截取行为。BSK 提示 fill_value_mismatch 后核对实际界面，没有盲重试。证据 product-customs-precision-popv.json 和 product-customs-precision-state-popv.json；停止会话、shutdown测试服务及确认exit0。

### OKKI 类目选择及属性切换行为补证（2026-10-10）

Tencent BSK 独立会话（标识见 .scratch/okki-selection-session.txt）。针对已观察到的 Blood Test Tubes（采血器）搜索结果，只读取可见匹配 li 的标签/class，不读取隐藏业务状态；确认 li.item-flat 后点击该真实元素，类目路径显示 Health & Medical > Medical Consumables > Blood Collection & Transfusion Apparatus > Blood Test Tubes。点击类目弹窗提交只更新未保存表单，加载9项属性：Place of Origin、Disinfecting Type、Properties、Stock、Shelf Life、Material、Quality Certification、Instrument classification、Safety standard。多项为 combobox，产地为选择按钮。源站 Material 的可见建议混有织物值，不据此推断完整属性字典。

尝试点击 OTHER 的不可见 option 被拒绝；随后使用旧引用误选了可见 Nomex，重新观察确认该未保存草稿值，未宣称选中 OTHER。重新获取引用后添加并填写自定义“验收保留/未保存草稿”。选择 Blood Collection Needle（采血针）并提交后，Material 的 Nomex 及自定义名称和值仍保留，证明这两个相邻类目的该场景保留行为，不推广到所有跨类目情况。证据 okki-category-selected、attributes-loaded、material-options、custom-draft、attributes-before-change、attributes-after-change-{session}.json。新建表单已取消，BSK会话停止，无源站产品保存。尚缺不同属性集合类目切换、属性删除/排序/多选、字典来源及本地完整分类模型。

### 自定义属性保存契约准备（2026-10-10）

检查 Prisma 产品模型，当前不存在产品分类或属性字段，不能复用邮件 category。新增 product-attributes.contracts.ts：按顺序保存名称和值文本，保留值的空格/换行，允许空值及重复名称，未添加未验证的唯一名称要求；拒绝空名称、NUL、非文本和未知字段。1000行、名称500 UTF-16单位和值20000单位为本地载荷限制，非已验证OKKI限制。契约测试3项/14断言通过，Biome通过。此轮尚未接入数据库/API/界面，不将契约测试称为保存完成；后续需在现有事务/权限/版本框架接入，类目字典和属性选择结构仍须完整补证。

### 自定义属性数据库及API接入（2026-10-10）

ProductCatalogEntry 新增 customAttributes JSON（非空数组，旧记录默认[]），迁移122仅在限定隔离库55441应用成功。数据库约束检查严格名称/值结构、数组及行数、文本类型和UTF-16长度；直接SQL边界验收仍待补。产品创建/更新入参允许可选 customAttributes，创建省略为[]，更新省略保留、提交[]清空；详情与保存响应使用契约解析。沿用已有授权、Serializable版本事务和审计，记录是否提供属性而不记录内容。服务更新回读保留顺序、重复名称、空值及换行，审计失败注入不同属性验证整个记录回滚；产品综合回归1项/190断言通过，API类型检查通过，tRPC生成29路由358过程。属性编辑界面、真实HTTP专门属性断言、直接SQL验收、分类字典和类目属性联动未完成。

本轮F盘降到4141056字节，已将 F:/AIcrm/apps/app/.next/dev/server 原843个构建文件（202051995字节）迁至 C:/temp/AIcrm-runtime-cache/app-dev-server-20261010-attributes，原路径建立Junction，复核文件数量/总字节一致。未删除源码、数据或备份；F盘恢复约207MB。此为存储空间缓解，不代表后端连接故障根因解决。

### 自定义属性编辑界面接入（2026-10-10）

产品表单加入自定义属性名称/值的多行编辑、添加和移除；使用共享 Field/Input/Button，无样式覆写和useEffect。稳定本地行id不进入API；未触碰空行忽略，只有值而没有名称阻止提交；具名空值保留，移除全部提交[]。详情初始化、创建与更新一并提交、脏状态、版本冲突保护和明确重新加载均接入，沿用编辑权限和提交中禁用。编辑解析3项/5断言、App类型检查通过。产品内存浏览器服务支持 --attributes 初始化及保存，尚未实际浏览器验收。移除操作是本地编辑能力，源站删除/排序行为仍未验证，分类属性仍未接入。真实HTTP属性专项与SQL约束直接测试、部署未完成。

### 自定义属性浏览器基本保存验收（2026-10-10）

Tencent BSK 新会话标识保存在 .scratch/attributes-browser-session.txt，连接新构建的 ProductsCatalog 内存页面7069（database:none）。核验已保存两行显示，添加第三行只填值时提示必须有名称且保存disabled；补充名称后保存，updates=1，三行名称和值原样且顺序正确。重新导航打开第三行仍存在。依次使用每轮新引用移除三行并保存，updates=2且customAttributes=[]。证据 product-attributes-initial、invalid、saved-state、reopened、cleared-state-{session}.json。会话停止、测试服务shutdown且exit0。只读/冲突浏览器与真实HTTP、直接SQL专项仍待完成；类目联动及业务部署未完成。

### 自定义属性直接SQL验收与空白名称修复（2026-10-10）

新增 product-attributes.constraints.mjs，限定55441专用库，真实INSERT/UPDATE、逐例保存点和最终事务回滚。首轮失败证实已应用迁移122的 btrim 默认只去普通空格，制表符/换行及Unicode空白名称可绕过 API 空名称验证；失败 finally 已回滚清理。新增迁移123（未修改已应用122）将函数的名称空白集合补齐ECMAScript trim字符，专用库成功应用。复验20项通过，覆盖JSON null/错误结构/缺字段/未知字段/类型、空名称及Unicode空白、行数、UTF16文本边界、原值保存和空数组清空；cleanup=true。未操作业务数据库。约束函数收紧尚未单独验证已有外部写入脏行的迁移行为；真实HTTP属性专项、只读/冲突浏览器、分类与部署仍待补齐。

### 自定义属性真实HTTP专项验收（2026-10-10）

真实 Nest/Better Auth/tRPC 的产品回归加入 customAttributes 创建、更新与 detail 契约读取。保留顺序、重复名称、空值和原样换行；错误数组、空/Unicode空白名称、非文本与未知字段返回400；无更新权与撤权后请求403且DB值保持。追加省略属性的更新后数据库值保留，旧版本清空409，非法更新400，正确版本[]清空成功，HTTP detail 读取空数组且版本4。综合回归1项/205断言通过，隔离数据finally清理并恢复角色。只读/冲突浏览器、旧脏行迁移复核、分类联动和部署仍未完成。

### 属性旧行重校验与只读/冲突浏览器补证（2026-10-10）

新增迁移124，在事务内重建属性CHECK，确保替换约束函数后已有行也重新校验；只在专用隔离库应用，成功。SQL测试在保存点内临时移除约束、注入纯空白名称的旧行，再执行同样的ADD CHECK，捕获23514，回滚保存点恢复原约束和数据，最终ROLLBACK清理；21项检查通过。迁移遇到此类脏行会失败并回滚，不自动丢弃记录。

BSK eozy只读属性页面：四个名称/值字段及添加/移除按钮均disabled，无保存入口。bjow冲突页面：修改Material值为冲突草稿后保存409，草稿保留，保存disabled，内存服务updates=0原值Nomex未变；点击明确重新加载后恢复Nomex、保存可用。证据 product-attributes-readonly-eozy.json、product-attributes-conflict-bjow.json、conflict-state、reloaded。两个会话停止、两内存服务shutdown均exit0。类别字典、分类属性选择/切换及业务部署仍未完成，不能宣称整个产品或客户模块1:1完成。

### OKKI 属性移除与不同集合的跨类目切换（2026-10-10）

Tencent BSK izmu，在未保存新建无规格产品表单添加“删除验收/未保存”，截图 okki-property-removal-screen.png 显示行末减号；重新snapshot确认 e63后点击，名称和值行消失，保存前仅改变草稿。证据 okki-property-removal-before/after-izmu.json，本地移除能力有源站行为补证。

随后选择已验证采血器类目加载9项医疗属性，添加“跨类目保留/自定义值”；搜索Wheat，依据可见匹配li的tag/class/父元素及index选择小麦（未读取隐藏业务状态），弹窗路径 Agriculture > Grain > Wheat。提交选择后改为另一属性集合：Model Number、Brand Name、Place of Origin、Certification、Cultivation Type、Style、Texture、Freezing Process、Drying Process、Type；原Disinfecting Type/Properties等医疗字段消失，自定义名称和值仍显示。证据 okki-property-cross-before、cross-after、cross-after-stable、wheat-path-izmu.json。自定义行在快照中穿插到新模板字段附近，不能据此推断稳定排序或字段ID匹配规则；尚未填旧模板值验证其缓存/恢复。取消类目弹窗、新建表单，停止会话成功，无源站保存。字典全量、选择值形态、属性排序与分类持久化仍待实现和验证。

### 分类目录层级契约准备（2026-10-10）

新增 product-categories.contracts.ts，定义本地类目身份、父节点、显示名称及有序模板属性名称。校验重复ID、缺父节点和直接/间接环，使用迭代遍历避免递归栈耗尽，不要求传入节点按父子顺序排序。拒绝未知字段、空标签及NUL。范围限制是本地载荷规则，不宣称OKKI限制。以已观察 Agriculture/Grain/Wheat 和10项属性为测试数据（ID是本地测试标识，不是OKKI真实ID）；3项/11断言通过，Biome通过。尚未持久化目录、接入产品选择、提供全量字典或实现属性选项与类型；不将这份名称契约作为完整分类功能，也不使用部分测试目录冒充完整源站目录。

### 分类目录持久化模型及磁盘恢复（2026-10-10）

新增 ProductCategoryCatalog，按 organizationId 一组织一份目录，外键限制跨不存在组织，目录版本正整数、有序节点JSON和创建/更新时间。迁移125仅应用隔离库55441成功；Prisma validate/generate成功，既有产品真实HTTP回归1项/205断言通过。数据库当前只约束数组载荷形态和行数，节点/树完整性仍需契约和保存入口执行，并补直接SQL保护。尚无目录写入服务/API、选择及全量字典，不代表分类联动可用。

本轮F盘再次为0，首次apply_patch写schema失败且文件变为0字节。立即停止分类修改，从此前最近一次生成的 Prisma Client internal/class.ts inlineSchema 恢复131模型的完整语义schema，写入C盘副本 C:/temp/AIcrm-runtime-cache/schema-recovered-before-categories-20261010.prisma，复制回原路径并核对SHA256 3A677C108CA50951E9830636467895C30D38749E5F2BE31CAA888E8BC57FB84D；Prisma验证成功。恢复的是生成客户端中的规范化schema，原格式/注释不能保证逐字一致；已保持当时模型字段关系，并在恢复后加入新模型。未用Git旧版覆盖工作树。

将apps/app/.next/dev/static的532文件、101470589字节迁至 C:/temp/AIcrm-runtime-cache/app-dev-static-20261010-categories，原路径建立Junction，数量和总字节核对一致，F恢复约101MB，未删除数据或备份。磁盘压力仍存在，后续写入应先查可用空间，不能宣称故障根因解决。

### 分类目录读取API与隔离PostgreSQL迁移（2026-10-10）

新增 products.categoryCatalog 严格空入参query，ProductConfigurationService 在Serializable事务内先执行新鲜产品read授权，随后仅读取WORKSPACE_ID目录，契约校验节点再返回目录版本/节点；缺目录返回version0和空数组。真实Nest/Better Auth/tRPC验证授权空目录读取200、未认证401、注入organizationId400、撤权403，综合回归1项/210断言通过。未向目录填充部分源站测试数据冒充完整字典。目录写入、全量字典、分类选择与模板属性值仍待实现。

F盘仅剩872448字节，确认本任务隔离PostgreSQL pid35136、host127.0.0.1、port55441后，使用pg_ctl fast正常停止，迁移整套环境至 C:/temp/AIcrm-preserved-test-environments/postgres-isolated-20261010，原 F:/AIcrm/.scratch/postgres-isolated 建Junction。停止后的6643文件/353687504字节完整核对，最大静态文件SHA256一致（5FF9C8026344E886F280DDFA235A1E16E1BCD396E90F9ED600B6F71D9D881AE8），pg_ctl以原55441/127.0.0.1成功启动，真实回归证明连接可用。未迁移/重启业务数据库或Docker；环境含测试数据，不当缓存删除。F恢复约362MB，磁盘总压力仍未根治。

### 分类目录保存 API（2026-10-10）

已接入 products.saveCategoryCatalog：沿用产品管理权限，事务内重新检查权限，以目录版本防止覆盖旧数据，保存与审计同事务完成。修正接口入口将该操作默认判定为产品编辑的问题，入口与服务均检查 manage。非法目录结构返回 400，旧版本返回 409。隔离 HTTP 回归通过 216 项断言，API 与应用类型检查通过，生成接口为 29 个路由、360 个过程。测试数据在 finally 中清理。

本批完成保存接口，尚未完成分类选择界面、完整 OKKI 分类字典、分类与产品关联及分类模板选项。当前线上或 localhost:3200 预览未据此部署更新，不能视为全部对照完成。

用户清理 F 盘后实测可用空间约 34.6 GiB；此前迁出的备份和隔离 PostgreSQL 目录保留，未删除或迁回。

分类目录保存补验：真实 HTTP 覆盖目录从版本 1 更新至 2、清空目录、未登录写入拒绝、撤权后写入拒绝且数据库整条记录保持原样，核对两次成功保存的审计 before/after 与失败请求不新增审计。隔离回归 226 项断言通过，API 类型检查通过。分类选择及产品关联尚未实施。

### 分类选择组件基础（2026-10-10）
新增受控 ProductCategorySelector：中文和英文名称搜索，完整祖先路径区分同名分类，100 条分批展示，清除选择，原目录节点失效提示和只读控件禁用。使用共享 UI 组件、事件状态及派生数据，无直接 useEffect。4 项测试、16 项断言通过，包含真实组件服务端渲染验证只读 103 个控件禁用及失效选择提示；应用类型检查通过。尚未接入产品表单与持久化关联，未进行浏览器交互验收，未实现拼音搜索、最近分类、完整字典或分类属性模板，不能标为分类功能完成。

### 产品分类关联与表单接入（2026-10-10）
ProductCatalogEntry 新增 nullable categoryId（VARCHAR 100），迁移 20261012014000_product_category_selection 仅在隔离数据库应用，旧产品保持 null。创建及明确改动分类的更新在 Serializable 事务中检查当前工作区目录，失效分类返回 400；省略更新字段保持原关联，null 清除。详情返回 categoryId，审计记录是否提供分类。产品表单接入受控选择器及目录查询、加载失败重试，旧值未改变时不重写分类，编辑状态和冲突状态禁用选择。隔离 HTTP 233 项断言通过，覆盖创建选类/详情、无效分类无新增产品、更新省略保留/无效值无版本改变/显式清除。全仓 check-types 10 个任务通过，应用单独类型检查通过。
尚未进行浏览器交互验收，未部署业务数据库迁移；完整 OKKI 字典、拼音搜索、最近分类及分类属性模板仍未完成。分类引用当前由服务检查 JSON 目录，数据库不含目录节点外键，目录移除后的历史关联可保留并显示不可用。
分类关联浏览器验收（2026-10-10）：隔离服务补齐 categoryCatalog 返回和更新 categoryId。腾讯 BSK 会话 hrty 在无数据库页面 8239 验证搜索小麦、完整路径选择、保存 updates=1/categoryId=wheat、重开回显、清除后保存 updates=2/categoryId=null。快照 .scratch/product-category-*-hrty.json。浏览器会话停止，服务器 shutdown 后进程退出 0。应用类型检查通过。只读和冲突场景尚未补验，业务库未部署，完整字典及模板未完成。
分类权限及冲突浏览器补验（2026-10-10）：BSK fowv 只读页确认搜索和三个分类按钮 disabled，无保存入口。vrih 版本冲突保存失败后保留 Wheat 完整分类草稿、清除/选择/保存均禁用；明确重新加载后恢复未选择和可保存状态。隔离 state 确认 updates=0/categoryId=null，未覆盖服务端。补充重新加载提示明确分类草稿也会被放弃。两会话均停止，两个无数据库 fixture 进程 shutdown 后退出 0。证据 .scratch/product-category-readonly*-fowv.json 和 product-category-conflict*-vrih.json。
分类列表筛选 API（2026-10-10）：products.list 新增 optional nullable categoryId。省略为全部，null 为未分类，字符串为精确分类；在当前工作区权限检查后的同一查询 where 中联合关键字、产品类型和分页，total 使用相同 where。隔离 HTTP 回归 240 项断言通过，覆盖分类产品命中、未分类排除、不存在分类空结果、空字符串 400。父分类包含子类语义尚未验证，未声明此接口与 OKKI 行为完全一致。前端分类筛选入口尚未接入。
分类列表筛选界面（2026-10-10）：列表接入全部分类、未分类产品、Sheet 内搜索分类；筛选值传给 products.list，切换重置页码，保留搜索及产品类型条件。隔离 fixture 同步精确 categoryId 过滤。应用类型检查通过。腾讯 BSK pddm 验证 Wheat 分类显示 0 产品、未分类恢复 1 产品、全部分类恢复 1 产品，证据 .scratch/product-category-filter-*-pddm.json。会话关闭、服务器 shutdown 后退出 0。父分类包含子类语义、完整分类字典和分类属性模板仍未验证或完成。
新建产品分类浏览器验收（2026-10-10）：筛选摘要复用完整层级路径，修正 fixture create 保留 categoryId。BSK mfgn 新建无规格产品“分类新建验收”，选择 Wheat 保存；全部列表 2 产品，切换 Wheat 分类后 1 产品且命中该新建记录，摘要完整 Agriculture > Grain > Wheat。快照 .scratch/product-category-create-*-mfgn.json。会话停止、fixture shutdown 后退出 0。组件测试 4 项/16 断言、应用类型检查通过。此为无数据库浏览器验收，完整字典、属性模板及生产部署仍待完成。
分类属性独立存储（2026-10-10）：新增 categoryAttributes 契约，沿用 name/value 形状和本地长度上限，重复规范化名称拒绝，与 customAttributes 分离。产品创建/显式更新在 Serializable 事务核对当前目录 attributeNames，未选分类或未知模板字段拒绝；省略保留，分类改变且未提供新值清理旧分类属性，自定义属性不清理。详情及保存返回经过契约解析。迁移 20261012015000_product_category_attributes 仅应用隔离库，JSONB 非空默认 [] 并复用字段形状数据库 CHECK；数据库尚无分类节点成员及唯一名称约束，这部分服务检查。契约 2 项/6 断言、HTTP 回归 244 项断言通过，覆盖保存精确文本、省略保留、未知属性拒绝及分类清除同步清理。分类属性 UI、枚举字典/多选、真实 OKKI 模板完整数据和业务部署仍未完成。
分类属性表单接入（2026-10-10）：新增受控分类属性编辑器，基于目录 attributeNames 重建字段并按名称保留共有值；切换清除旧字段，customAttributes 状态独立不改。详情初始化 categoryAttributes，编辑记录变更标志，更新省略未改字段，创建提交分类字段。共享 UI、无样式覆盖及直接 useEffect。辅助逻辑测试 1 项/2 断言、应用类型检查通过。隔离 fixture 增加分类属性创建/更新保存及 Wheat 示例 Brand Name/Style，尚未进行此批浏览器交互验收。当前编辑控件为文本，OKKI 完整枚举、多选等字段能力未补齐，不能称属性界面完全一致。
分类属性浏览器验收（2026-10-10）：BSK tqps 在无数据库 fixture 6322 选择 Wheat 加载 Brand Name/Style，填写 INGCHO 保存，state 与重开界面回显一致；切到 Agriculture 后旧模板字段消失，保存 categoryAttributes=[]，Material/Nomex 和验收属性/未保存草稿两条 customAttributes 保留。证据 .scratch/product-category-attributes-*-tqps.json。会话关闭、fixture shutdown 进程退出 0。尚缺枚举/多选、完整模板数据及分类属性权限和冲突浏览器补验。
分类属性数据库唯一性（2026-10-10）：新增事务迁移 20261012016000_product_category_attributes_unique，独立 validProductCategoryAttributes 先检查 shape/长度，再按 ECMAScript trim 字符规范化名称并拒绝重复，替换分类属性 CHECK，customAttributes 重名规则不改。首次 SQL 多一个右括号导致事务回滚，修正后仅在隔离库标记该失败迁移 rolled-back 并重新 deploy 成功，现 128 迁移。直接 PostgreSQL 验证 8 项通过（非法形状/值类型/隐藏元数据/重名/Unicode 空白重名拒绝，拒绝后原值保留，[] 清空），事务 rollback 后确认 fixture 0 条。测试文件 apps/api/test/product-category-attributes.constraints.mjs，隔离包装 .scratch/category-attributes-db-check.mjs；repair 参数仅为本次失败迁移恢复，不应重复运行。目录成员仍由服务事务检查，真实业务库迁移未部署。
分类属性只读浏览器验收（2026-10-10）：fixture 新增 --category-attributes 设置已保存 Wheat/Brand Name=INGCHO/Style 为空。BSK qvpy 在只读场景验证两模板输入 disabled、已有品牌回显、清除分类禁用、无保存入口。证据 .scratch/product-category-attributes-readonly*-qvpy.json。会话停止、fixture shutdown 进程退出 0。分类属性冲突、完整枚举及多选、真实字典和业务部署仍待补齐。
分类属性冲突浏览器验收（2026-10-10）：BSK jqhl 在已保存 Wheat/Brand Name=INGCHO 场景改为冲突草稿，保存返回冲突后草稿回显、属性及保存禁用；明确重新加载恢复 INGCHO 和可编辑，state updates=0 且原值未变。快照 .scratch/template-conflict-*-jqhl.json。会话停止、fixture shutdown 后进程退出 0。重新加载提示补充分类属性。完整目录、选项及多选尚未补齐，业务数据库未部署。
OKKI Wheat 字段与选项补证（2026-10-10）：腾讯 BSK tkim，已登录源站交易/产品/新建无规格产品，未保存表单中搜索 Wheat 选 Agriculture > Grain > Wheat。Model Number、Brand Name、Certification、Type 为 textbox，另有 Place of Origin 选择入口及 Cultivation Type/Style/Texture/Freezing Process/Drying Process 五个组合框。首个组合框通过可见 DOM 字段行确认 Cultivation Type，弹层可见按钮 Other/Common/GMO/Organic；不可见 option 行首次点击被拒绝，无效果，改用可见按钮 Common 成功，再选 Organic 后 Common 消失，字段行只显示 Organic，证明此次 Cultivation Type 为单选。未验证其他字段选项、多选或 Other 额外输入规则。证据 .scratch/okki-template-*-tkim.json。取消未保存表单并停止会话，未点击产品保存，未修改 OKKI 业务记录。下一步扩展目录可选属性选项并实现单选控件，不能将文本编辑器视为 1:1 完成。
分类属性单选配置（2026-10-10）：目录节点新增 optional attributeChoices（字段名称及非空选项列表），旧目录兼容，拒绝字段不属于模板、重复字段和重复规范化选项。分类属性编辑器按配置显示共享 Select，支持单值替换、清除及历史原值回显，未配置仍为文本；产品表单传当前节点 choices。fixture Wheat 增加已观察 Cultivation Type 的 Other/Common/GMO/Organic。目录契约 4 项/16 断言、HTTP 244 断言、API 类型检查通过。尚未完成单选浏览器验收；服务目前检查模板名称，未限制值必须是枚举项（Other 自定义规则和历史值兼容需补证），选项完整字典、其他组合框及多选未完成。
分类单选浏览器验收（2026-10-10）：BSK rzhg 无数据库 fixture 14315 选择 Wheat，Cultivation Type 显示共享 combobox 与 Other/Common/GMO/Organic 四选项。选择 Organic、保存 state 字段=Organic、重开回显 Organic；清除后显示请选择、再保存字段空字符串且 updates=2。证据 .scratch/category-choice-*-rzhg.json。会话停止，fixture shutdown 进程退出 0。单选替换/权限/冲突可继续补验，完整目录及其他字段选项未完成，业务库未部署。
单选配置持久化补验（2026-10-10）：HTTP fixture 目录增加 Cultivation Type 四选项，成功保存响应与数据库 JSON 完整保留 attributeChoices；重复规范化选项及未知模板字段经真实接口返回 400，后续目录版本和审计既有断言证明非法请求未保存。HTTP 回归 247 项断言通过。分类属性编辑器新增实际服务端渲染测试，单选与清除按钮在 readonly 时均 disabled，测试 2 项/7 断言通过。完整 OKKI 字典和其他选项能力仍未完成。
目录新增字段回显修复（2026-10-10）：产品表单从当前目录 attributeNames 派生显示字段，合并已保存值；目录新增字段以空值显示，查看不主动重写数据，实际编辑后才提交属性。BSK idvt 已保存 Brand Name/Style 但目录额外 Cultivation Type 的只读场景确认品牌 INGCHO 保留，新单选正常显示请选择且 disabled。证据 .scratch/template-missing-*-idvt.json；会话停止、fixture shutdown 退出 0。组件 2 项/7 断言与应用类型检查通过。完整 OKKI 字典及其他字段选项仍未完成。
OKKI Style 选项补证（2026-10-10）：BSK jocl 已登录源站新建无规格未保存表单选择 Wheat；按可见 .product-attrs-row 的 Style 文本定位第 6 字段组合框，弹层 Dried/Fresh/Frozen。点击可见 Fresh 按钮，字段行 FreshFresh；重新打开选 Frozen 后字段行 FrozenFrozen，Fresh 消失，证实此次 Style 为单选。源站取消后停止会话，未保存产品。证据 .scratch/okki-style-*-jocl.json。隔离 fixture 目录新增 Style 三选项，生产目录未导入此数据，其他字段及完整分类字典仍未完成。
分类属性撤权与审计补齐（2026-10-10）：产品创建/更新审计增加 categoryAttributesProvided，记录本次是否显式提交分类属性，不记录字段值。HTTP 撤权请求实际携带不同分类属性值，403 后核对数据库原分类属性完全保留；成功创建审计 flag=true。回归 249 项断言通过。修正测试时一度把属性值混入后续清除分类请求，接口正确拒绝非空属性配 null 分类，已撤回该测试污染，保留原省略/清除场景。完整目录/选项、生产部署仍未完成。
目录字段移除的草稿保留（2026-10-10）：当前目录不再包含的已保存分类属性单独显示原名称和值；编辑其他模板字段时仍保留这些原属性，保存禁用，需明确点击应用当前模板才能移除旧属性并保存。未编辑属性时继续省略字段保存，服务端原值不变。明确切换分类沿用原模板重建逻辑。共享 Alert/Button，应用类型检查通过。fixture 新增 --retired-category-attribute 构造旧属性，浏览器补验尚未完成。此为数据保留修复，OKKI 对此边界的具体行为仍未验证，不能宣称完全一致。
旧模板属性保留浏览器验收（2026-10-10）：BSK vpml fixture 6607 已有 Legacy template field=保留原值但当前模板不存在。初始显示原值及应用模板说明；改 Brand Name=新品牌 后原值仍显示、保存 disabled；明确应用当前模板后旧属性提示消失、新品牌草稿保留、保存恢复。保存 state updates=1，旧属性移除、新品牌保留。证据 .scratch/retired-template-*-vpml.json。会话关闭、fixture shutdown 进程退出 0。此边界为本地数据保留行为，OKKI 同边界未验证；完整字典、其他选项、业务部署仍待完成。
模板字段唯一性校验（2026-10-10）：目录契约拒绝规范化后重复 attributeNames，避免模板身份重复而编辑器去重产生歧义；精确重复及前后空格重复均拒绝。真实 saveCategoryCatalog 重复模板名请求 400，原目录/version/audit 后续断言保持一致。目录契约 5 项/18 断言、HTTP 回归 250 断言通过。未填入完整真实目录，其他源站选项及业务部署仍待完成。
公海实际领取 SQL 复验（2026-10-10）：从当前源码确认 claim 已实施，定向运行 customer-pool-release.integration.spec.ts 的 claim persists ownership once 测试，隔离 127.0.0.1:55441/crm_access_control_20261006，实际 CustomerPoolTransitionsService 和 PostgreSQL。验证领取变 PRIVATE/owner=actor/version+1、相同 requestId 幂等、DAY 上限拦截第二客户且无事件、撤权后重试拒绝，1 项/7 断言通过。新增 afterAll 清理断言，客户/事件/领取限制/审计/用户/角色 0 条，原策略 enabled/version 恢复一致，重新运行通过。根包装 .scratch/customer-claim-check.mjs 禁用邮件/后台任务。既有大测试文件 Biome 有旧非空断言等 56 警告，不声称全 lint 清零。该证据替代旧清单“实际领取尚缺 SQL”的判断，但浏览器/生产真实领取、周期边界和完整 OKKI 规则仍待完成。
真实登录接口复验（2026-10-10）：补齐 CompaniesRouter 新增的三个日程服务真实依赖，使用隔离数据库及真实 Better Auth 密码登录会话，定向执行 real password login cookies enforce uploads and transactional claim routes，1 项测试、57 项断言通过。覆盖未登录拒绝、权限变更生效、客户编辑权限控制私人文档上传、公海文档独立权限、共享撤权版本与审计、归属接口及事务领取路由。API 类型检查通过；测试自身执行文件及数据库清理并校验策略恢复。此为本地真实 HTTP 验收，浏览器交互、业务环境部署和完整 OKKI 行为对照仍未完成。
客户文档生命周期补验（2026-10-10）：真实密码登录测试改为注入实际 CustomerDocumentsService 并注册实际下载/删除控制器，新增未登录下载/删除 401、缺下载权 403、成功下载 200 与原始内容及 private/no-store、删除版本冲突 409 保留 READY、撤权下载/删除 403 且磁盘内容完整、恢复权限删除 200 后数据库 DELETED/下载 404/磁盘文件移除。定向 HTTP 测试通过，断言从 57 增至 72。独立文档生命周期包装限定隔离 55441 数据库且关闭邮件/后台任务，七个测试文件共 14 项/74 断言通过，含目录 PostgreSQL 外键和唯一性、孤儿文件检查、65MiB 下载及取消清理、进程终止、删除失败重试及恢复批次。文件夹约束负例预期产生 Prisma 错误日志，测试正常通过。此证据区分真实 SQL/HTTP 与恢复单元测试，不证明多实例恢复或完整 OKKI 页面一致；相关浏览器验收和业务部署仍待完成。
文档双连接并发清理补验（2026-10-10）：新增 customer-document-deletion.integration.spec.ts，两个独立 PrismaPg 连接池与 CustomerDocumentsService 实例并发 finishReservedDeletion，真实 PostgreSQL 已提交 DELETING 记录及真实文件。至少一个完成、最终 DELETED/version 保持/deletedAt 存在、原文件消失、另一 READY 记录及文件保留；模拟文件已经移除而 SQL 仍 DELETING 后第二实例成功完成状态恢复。最后隔离 uploadedById 记录零条、连接关闭、临时文件夹删除、环境恢复。生命周期回归八文件 15 项/84 断言通过。初次改为独立连接时 API 无 adapter-pg 直接依赖导致导入失败，改为从 db 包依赖解析并指定 Prisma 日志泛型，修复后通过。此证明同进程双独立数据库连接的清理核心，不等同跨进程恢复任务租约或完整多实例部署验收。
文档目录树实施（2026-10-10）：腾讯 BSK iluj 已登录 OKKI 客户详情实际切换文档标签，观察到搜索文件名称、全部文档树及文件名称/操作列；只读未上传、下载或删除源站资料，停止会话。此客户仅观察到树根，未据此推断非空多层树具体行为。新增共享 UI DocumentFolderBranch 与客户懒加载目录树，复用私有/公海 documentList 权限接口；展开后加载子目录，每层100项分页、选择不丢父层展开、层级循环/32层上限保护、错误重试。替代原平面文件夹按钮，保留面包屑；上传成功刷新同范围目录查询，上传期间禁止切换/展开/分页。BSK sxxo 隔离 fixture 3258 无数据库：展开目录1出现子目录，选择显示 nested；101根目录第二页显示目录101/下一页禁用；上传锁定后全部/根目录/展开/选择/前后页均禁用。证据 .scratch/document-tree-*-sxxo.json；会话停止、fixture shutdown进程退出0。应用类型检查通过。UI包目录被当前Biome配置忽略，未声称该文件lint通过。业务部署、真实权限目录浏览器及完整OKKI布局/树交互仍需补验。
目录权限错误与恢复浏览器补验（2026-10-10）：隔离 fixture 增加显式权限切换，仅控制本地模拟接口；BSK jrba 初始101目录可见，切换权限版本后立即显示正在读取目录、旧目录不显示，接口403后显示目录读取权限已撤销与重试目录，目录1/分页行均不显示。恢复本地模拟接口权限并点击实际重试目录，目录1和第1页恢复，错误提示消失。证据 .scratch/document-tree-permission-*-jrba.json。会话停止、fixture shutdown退出0，应用类型检查通过。此为实际组件浏览器错误处理，真实服务角色权限已由独立HTTP/SQL测试证明；完整业务浏览器登录仍未完成。更新顶部完成矩阵，移除已被最新证据覆盖的旧缺口，保留完整范围。
公海规则 SQL 与领取浏览器复验（2026-10-10）：根隔离包装新增 --rules 定向执行当前源码六项 SQL 测试/107断言通过：持有量独立于领取周期且并发不能超容量；公海客户普通分组迁移的独立公海编辑授权与原子历史；提前通知窗口排除已到期客户及并发排队/投递；领取历史商机按当前领取点过滤且保留之后商机；上海闰年 DAY/WEEK/MONTH/YEAR 及纽约23/25小时日期边界按开始包含/结束排除计数；末位领取配额并发和原持有人冷却期。并发写冲突负例有预期 Prisma 错误日志，整体测试正常通过并完成既有清理断言。此验证普通分组的公海授权，不证明独立分组字典与OKKI完全一致。BSK dtcp 隔离领取fixture 7593：只读按钮隐藏、待执行按钮disabled、首次CONFLICT错误显示后可重试、第二次成功跳客户详情；本地probe确认2请求同requestId同version。证据 .scratch/pool-claim-*-dtcp.json。fixture新增显式shutdown，会话停止/进程退出0；应用类型检查通过。浏览器使用模拟mutation接口，真实SQL与真实登录HTTP证据独立，不声称业务浏览器领取已完成。
日程附件读取撤权修复（2026-10-10）：检查确认当前周期日程只有整系列编辑/取消，单次例外仍缺，未缩减该范围。BSK dowo 只读打开 OKKI 协同日程新建未保存表单及完整编辑，自定义周期显示数值1、单位天、周期结束时间日期；未填写主题或提交，确定始终disabled。后续单位操作时session返回not_found，status确认dowo已不存在；没有把单位集合或单次行为推断成已验证。附件选择原查询未按访问权限变化分离缓存，修复为 access.permission 查询键、公司读取和记录读取共同启用，撤权/读取失败/重取期间隐藏候选文档，禁用搜索/刷新/翻页。添加隔离附件权限浏览器fixture，BSK jhaf 初始候选附件可选，撤销读取权后候选checkbox全消失、显示权限说明、搜索刷新翻页disabled，恢复权限后附件0可选和控件恢复。证据 .scratch/schedule-attachments-permission-*-jhaf.json。会话停止、fixture shutdown退出0；应用类型和格式检查通过。此为模拟接口权限刷新UI，不替代实际部署日程权限或单次例外实现。
周期日程单次取消实施（2026-10-10）：CustomerSchedule 增加 excludedOccurrences JSON 默认[]，迁移129只部署隔离55441；PostgreSQL约束最多1000个唯一非负安全整数，旧日程无例外。cancelSchedule 可选 occurrenceIndex，复用 followup.delete 和公司读取/创建人参与人共享/操作范围，事务检查实例实际存在及版本，追加排除编号、版本+1、取消仅目标提醒，其他有效提醒同步版本并保留已读/桌面已投递状态，单条审计。全系列 canceledAt 保持null；已取消实例重试仍先检查当前授权。统一实例计算、详情下一次、列表和提醒计算跳过被取消编号，绝对提醒原锚点实例取消时跳过。编号跟随现有系列锚点，系列编辑的具体OKKI例外继承语义仍未验证。生产页面按 detail.canCancel 显示每个实例取消按钮，确认弹窗明确本次且显示时间，冲突/撤权错误保留提示、成功刷新。真实SQL测试1项/27断言通过：保留系列/其他实例、通知标记保持、幂等/400/409/撤权403/单审计/通知清理；五种非法JSON实际被23514拒绝且旧排除值保留。相关时区/日期/提醒/分页回归21项75断言通过，Prisma验证、API/App类型通过。BSK kmae 无数据库fixture 8096 取消10月11日后实例变10/12/13/14/15日、系列仍已安排、总6保留；证据 .scratch/schedule-single-cancel-*-kmae.json，会话停止/shutdown退出0。业务未部署，真实登录HTTP单次取消、跨角色、单次编辑及OKKI边界语义仍需补齐。
单次取消真实登录 HTTP 验收（2026-10-10）：在实际 Better Auth 密码登录、Nest/tRPC路由、scopedDatabase及隔离PostgreSQL联合测试增加周期日程。未登录401、缺followup.delete403，授权后不存在实例400、旧版本409，成功取消第2次200/同请求版本重试200；SQL version2/excludedOccurrences[1]/系列canceledAt null，单次取消审计仅1条。实例查询旧版本409、新版本200且只返回index0/2，确认真实查询链跳过取消项。撤销删除权后旧请求重试及取消其他实例均403、排除数组仍[1]。finally删除隔离日程并断言0条，既有fixture继续恢复角色和全局策略。整个真实登录权限HTTP用例现89断言通过，API类型检查通过。此替代单次取消尚缺真实HTTP的旧判断；跨角色范围、真实业务浏览器、单次编辑及OKKI例外继承语义仍待完成。
单次取消跨创建人范围 SQL 补验（2026-10-10）：新增独立创建人隔离用户，客户归当前actor，actor作为该日程参与人。followup.delete own 时详情canCancel=false，取消404，排除数组[]且审计0；同一actor授予delete all后canCancel=true且取消成功；移除参与关系后即使all取消权仍404，原排除[1]不变；恢复参与关系但撤销company.read后连已取消实例重试亦403。只有一次成功审计；测试日程与隔离创建人删除，角色恢复，既有afterAll继续验证策略恢复和清理。--occurrence 两项真实SQL测试合计38断言通过，API类型检查通过。此证明当前本地创建人范围、参与可见性与客户权限交集，不证明OKKI全部角色映射、部门层级或生产成员权限一致。单次编辑、跨角色真实HTTP/浏览器与完整目标继续未完成。

2026-10-10 提醒边界修正：此前记录的首实例取消后跳过 ABSOLUTE 提醒已更正。ABSOLUTE 按现有合同为整个日程的一次提醒，取消实例 0 时保留对应通知并推进版本，保留已读标记；相对提醒取消，取消整个系列仍取消全部通知。提醒单元测试 5 项、11 断言通过；隔离数据库单次取消两项测试、43 断言通过。此项不代表已验证 OKKI 提醒行为或已部署业务环境。

2026-10-10 提醒取消后的服务链验收：新增实际 CustomerScheduleNoticesService 与 CustomerScheduleReminderGenerationService 的隔离 SQL 验收。首实例取消后，保留的未读 ABSOLUTE 通知在版本 3 的提醒列表可见；重置扫描水位连续扫描两次均 created=0，活动通知只有一条；撤销客户读取权限后提醒列表返回 403。整系列取消后活动通知归零，清理验证通过。两项单次取消 SQL 测试现为 48 断言全部通过。

2026-10-10 OKKI 日程编辑重新只读核对（腾讯 BSK kppz，已停止）：当前月份列表为0条，清除日期筛选后为831条历史日程；系统生日提醒编辑禁用，普通本人历史日程编辑可用。普通日程首先出现简版编辑（内容、开始/结束、全天、备注），完整编辑另外包含周期、提醒、关联对象、参与人、以后默认完整编辑。普通日程原周期不设置；下拉选项明确为不设置、每天、每周、每月、自定义，自定义单位天/周/月及周期结束日期。仅在未保存表单查看自定义选项，未点击确认、删除或完成。证据 .scratch/schedule-reference-{all,detail,normal-detail,editor,full-editor,cycle-options,custom,custom-units}-kppz.json。当前 DAY/WEEK/MONTH 合同与已观察单位一致；不据此增加 YEAR。由于已查看普通日程原本不重复、系统生日不可编辑，尚未获得既有可编辑周期日程的仅本次/整个系列范围及继承规则证据，单次编辑继续待核对；不得将普通整体编辑视为周期单次编辑已完成。

2026-10-10 日程编辑偏好入口修复：customer-schedule-create.tsx 中新建和编辑共用 ScheduleEditorEntry，已有日程不再绕过 scheduleEditorPreferences 强制完整模式。偏好读取待定或失败时继续既有状态和重试，不渲染猜测默认值；表单首次挂载使用服务器偏好，当前模式切换继续保留字段状态。App 类型检查通过。腾讯 BSK kcji 本地隔离 fixture 7400（无数据库）：初始 defaultFullEditor=false，已有日程编辑出现完整编辑按钮；切换完整后勾选以后默认完整编辑，取消日程编辑并重开，直接完整模式且偏好勾选。证据 .scratch/schedule-edit-{compact,full,preference-saved,return,reopen-full}-kcji.json。浏览器会话停止、fixture shutdown 200、进程退出0。此验收真实组件和模拟偏好接口，不等同业务部署或真实账户浏览器验收。

2026-10-10 日程表单保存撤权修复：ScheduleForm 读取当前 access.me 与公司记录 read 权限，保存须满足 company.read、记录可读和 followup.create/update（编辑还须原详情canEdit）。提交入口及按钮共同检查，UNAUTHORIZED/FORBIDDEN/NOT_FOUND 后立即刷新全局与记录权限，保留当前草稿。现有附件拖拽入口已存在，仍采用客户编辑权限，不重复新增上传实现。App类型检查通过。腾讯 BSK zfpf 隔离fixture12202：编辑表单有权时确定启用；服务端fixture撤销公司读取后，当前表单不关闭、标题保留、文档候选隐藏、权限提示出现、确定禁用。fixture补齐既有canEdit场景应有的followup.update own grant。证据 .scratch/schedule-save-{start,detail,enabled,revoked}-zfpf.json，会话停止/shutdown200/进程0。此为真实UI及模拟撤权接口验收；细粒度创建人范围仍由服务端每次授权，不代表完整OKKI角色或业务环境已完成。

2026-10-10 单次取消跨创建人真实 HTTP 补验：现有真实密码登录Cookie/Nest/scopedDatabase隔离用例增加其他创建人用户，原日程createdBy迁移到该隔离用户、当前登录actor仍为参与人。delete own时cancelSchedule返回404且排除保持[1]；授delete all后取消索引2返回200；移除参与关系后索引0返回404；恢复参与但撤销company.read后已取消索引2重试403；最终排除[1,2]且成功取消审计2条。finally删除两创建人的隔离日程、外部创建人用户并断言0，既有真实Cookie/session/密码账户、文档及存储、策略恢复继续执行。--http 用例现97断言全部通过。此将跨创建人权限证据从service SQL扩至真实登录HTTP，不代表OKKI部门层级/生产角色已一致。

2026-10-10 新增缺口及日程完成存储实施：只读OKKI普通日程详情可见完成按钮；当前CustomerSchedule仅有canceledAt，原生完成流程确实尚缺。新增completedAt可空字段（旧记录默认null），迁移20261012030000_customer_schedule_completion增加有限完成时间且与canceledAt互斥CHECK。Prisma validate/generate通过；仅隔离55441部署第130迁移，未迁移业务库。实际SQL测试验证默认未完成、完成时间写入、同时设置取消被数据库拒绝且原完成状态保留、清理0条；连同单次取消测试共3项53断言通过。完成API、授权、UI、提醒停止与再次编辑约束仍待接入；不将存储模型称为完成操作已实现。

2026-10-10 日程完成服务链实施：companies.completeSchedule 契约仅companyId/scheduleId/version，显式映射followup.update；串行化事务重新检查成员、客户read范围、日程update创建人范围与创建/参与/共享可见性。首次完成以version/canceledAt/completedAt条件更新完成时间及version，取消活动提醒并写一次customer_schedule.complete审计；同版本及前一版本已完成请求在重新授权后返回原结果，其他旧版本409。完成后详情canEdit/canCancel/canComplete=false、nextOccurrence为空，原生计划列表排除完成项、实例页无活动实例；update/cancel明确409、提醒生成与通知读取排除完成项。生成29routers/361procedures。实际SQL完成验收覆盖无权403、错版本409、首次/重试结果一致、详情状态、活动提醒0、后续生成0、取消拒绝、单审计、撤权重试403及清理0。四项相关SQL共68断言通过，API类型检查通过。完成界面、真实HTTP/浏览器、周期完成范围与OKKI例外继承仍待验收，业务未部署。

2026-10-10 日程完成界面接入：共享AlertDialog确认完成，普通日程按钮完成日程，周期明确整个重复日程（此范围是当前本地定义，OKKI周期完成语义未验证）；确认说明停止后续提醒，当前全局followup.update/company.read与记录read联合禁用，重复点击ref锁、请求retry=false，失败保留确认错误并刷新权限/详情。成功关闭详情并失效companies查询。详情状态已完成，编辑/取消/完成与周期实例入口不再显示。Biome及App类型通过。腾讯BSK sxsc 隔离fixture10241（无DB）：普通详情完成入口、确认弹窗、确认成功关闭、重新查看已完成且无编辑/取消/完成按钮。证据 .scratch/schedule-complete-{start,detail,confirm,saved,reopen}-sxsc.json；会话停止/shutdown200/进程0。fixture接口模拟完成并保留列表用于重开，不证明真实计划列表移除；真实HTTP、周期范围和业务部署继续未完成。

2026-10-10 普通日程完成真实登录 HTTP 验收：真实BetterAuth密码登录Cookie、Nest实际router、scopedDatabase和隔离PostgreSQL。completeSchedule未登录401/无update权限403；授本人update后未来日程在schedules可见，错版本409；完成与原版本重试200。实际scheduleDetail完成时间字符串/version2/canComplete=false/canEdit=false/canCancel=false/nextOccurrence=null；实际schedules完成后不含原ID；完成审计1条；撤销update后原请求重试403。沿用finally清理日程/用户/session/password账户/文档与全局策略，真实登录用例现113断言全部通过。顶部日程矩阵已更新，移除单次取消真实HTTP及普通完成尚缺的旧表述。仍未证明周期完成范围与OKKI完全一致、生产角色和部署。

2026-10-10 客户原生日程记录入口实施：新增companies.scheduleHistory（ALL/COMPLETED/CANCELED）实际SQL查询，private客户read范围及创建/参与/共享可见性与详情一致，创建时间/id倒序有界50行分页，cursor必须仍在当前授权和状态范围；不将同步CalendarEvent完成状态臆造为本地完成。真实登录HTTP已验证完成筛选总数1/原日程id/完成时间、非当前状态cursor404、撤销company.read403，整个登录用例119断言通过。客户计划日程增加按需展开日程记录组件，三状态切换重置分页、可重开详情、空/错误/加载及上下页；权限快照加入查询key，撤权或刷新错误隐藏数据。API/App类型和变更文件Biome通过，生成29routers/362procedures。记录界面隔离浏览器、多页同时间稳定分页/跨可见范围还待补证；未部署业务环境。

2026-10-10 日程记录稳定分页/可见性SQL：新增五条同createdAt记录，d本人安排、c他人创建但actor参与、b本人完成、a本人取消、e他人创建且无参与不可见。第一页d/c与第二页b/a无重复漏项，总数4/末页cursor null；完成筛选仅b、取消仅a。移除c参与后旧cursor404且当前总数3；撤销company.read后403。隔离日程/外部创建人清理断言0、角色恢复；--history单项13断言通过。新增companyId/createdAt/id排序索引，Prisma validate通过，迁移20261012040000_customer_schedule_history_index仅在隔离55441第131迁移部署，未迁移业务。界面浏览器、业务部署和完整OKKI范围仍待验收。

2026-10-10 日程记录浏览器：腾讯BSK xaob 隔离fixture5284 --history，无DB：23条ALL记录、11条完成第一页10/末页1且next禁用、从末页切取消重置为12号起第一页、重开取消记录详情显示已取消且无编辑按钮；撤销company.read后记录行及总数消失、权限提示、分页禁用。证据 .scratch/schedule-history-{start,all,completed,last,canceled,detail,revoked}-xaob.json。会话停止/shutdown200/进程0，App类型通过。验收同时发现旧计划日程入口仍可显示缓存；源码已补相同company.read/记录read检查、权限快照querykey与刷新期间隐藏结果，当前新增修复还需重跑类型和浏览器。

2026-10-10 计划日程撤权修复浏览器复验：腾讯BSK waof 隔离fixture2555，当前代码启动。初始计划日程6及可查看按钮；撤销company.read后总数/全部记录/详情按钮均消失，仅权限提示；恢复权限后计划日程6和详情按钮重新出现。证据 .scratch/schedule-planned-{before,revoked,restored}-waof.json。等待为现有useAccess/recordAccess的15秒权限刷新，无业务数据修改；会话停止/shutdown200/fixture进程0。此补证上一批计划日程缓存修复，整体OKKI目标与部署仍未完成。

2026-10-10 08:04 UTC 业务运行环境重新核验（磁盘清理后）：F可用32.74GiB，业务55440 ECONNREFUSED，隔离55441可连接，API3001端口存在但health503；前端3200端口存在但sign-in请求5秒超时。Docker Desktop及backend进程存在，而docker_engine/dockerDesktopLinuxEngine两个管道_ping均2秒超时；不能将进程存在判为引擎可用。证据 .scratch/business-runtime-status.json（只读探测保存，不重启进程或迁移业务库）。因此当前磁盘足够，业务数据库/Docker服务恢复仍未证实，真实页面和业务部署验收保持未完成；其他隔离代码工作继续可推进，整体目标不设blocked或complete。此前邮件记录需以最新尾部证据为准，自动回复/回执等已实施范围不按过时顶部文字重复实现。

2026-10-10 客户标签编辑读取撤权修复：CustomerTagEditor同时要求当前全局company.read和记录read才显示当前标签名或候选项，候选查询在无读取权时禁用；编辑和提交同时要求上述读取及全局/记录update。保存失败刷新客户详情、access和标签候选查询，保留未提交selected/expected，不将拒绝当作成功。App类型检查和聚焦Biome通过。此为源码修复，尚需标签编辑实际浏览器撤权、保存拒绝后刷新及恢复重试验证；未修改业务数据或扩大成员授权。顶部资源流转审计同步此前已通过的周期边界和历史商机SQL证据，业务领取浏览器与完整OKKI规则仍保留未完成。

2026-10-10 客户标签读取撤权浏览器验收：为现有无数据库夹具增加/tag-editor路由、记录权限与assignTags模拟及仅本地/tag-access测试开关。腾讯BSK afss打开实际CustomerTagEditor，新增勾选私人标签；撤销record read后点击旧保存，服务模拟403，错误回调刷新权限后候选全部隐藏、保存禁用、错误保留。恢复读取与编辑权限，等现有15秒权限刷新，公司/私人两项仍勾选；重试保存关闭弹窗。两次请求tagIds均[company-tag,private-tag]且expectedTagIds仍[company-tag]，证明失败没有重置未提交选择或乐观基线。证据.scratch/tag-editor-{selected,revoked,restored,saved}-afss.json。App类型通过，Biome仅报告该旧夹具原有非空断言警告；会话停止、shutdown200、进程0。此是接口模拟的实际组件交互，不替代真实SQL授权或业务页面部署。

2026-10-10 客户标签撤回读取权真实SQL补证：增加当前access-control隔离用例，独立测试角色仅company.update/own，无company.read；先建立客户标签关联，再调用实际CustomerTagsService.assign尝试清空。实际scopedDatabase隐藏客户，接口返回NotFoundException/status404，关联逐字段与调用前一致。首次错误地预期403，改为符合隐藏记录契约的404后，新增用例和既有隐私用例共2项11断言通过；API类型检查通过。finally恢复本次sales测试成员原roleIds并删除标签关联及标签，套件afterAll清理角色/用户并还原策略。未改真实成员、未部署；此补齐后端读取撤回拒绝，不能代替真实登录浏览器和OKKI跨角色对应。

2026-10-10 客户分组读取撤权修复与浏览器验收：CustomerGroupEditor同标签一样联合全局company.read/update和记录read/update，读取撤回时隐藏现有分组名及候选、停止候选查询、禁用编辑/保存；提交事件再次检查canEdit。保存失败刷新客户、access及分组选项，不重置selected/expected。BSK pqfo打开实际组件，取消勾选测试分组，撤回read后旧保存模拟403；候选隐藏、保存禁用、错误保留。恢复权限并等15秒刷新后，测试分组仍未勾选；重试成功关闭弹窗，两次请求groupIds均[]、expectedGroupIds均[group-test]。证据.scratch/group-editor-{selected,revoked,restored,saved}-pqfo.json。App类型检查、修改组件与浏览器入口Biome通过，夹具现有非空断言警告保留；会话停止、shutdown200、进程0。夹具接口模拟、无数据库，真实SQL分组读取撤回及业务部署仍需单独验收。

2026-10-10 客户分组读取撤回真实SQL补证：在标签读取撤回用例中同时建立CustomerGroup和实际客户关联，仅保留company.update/own角色后调用实际CustomerGroupsService.assign清空分组。返回404，客户全部分组关联与调用前一致；标签关联不变检查继续通过。两项真实SQL用例13断言、API类型检查通过。finally恢复测试角色分配并删除本次分组/标签关联及定义，套件清理用户与策略。此补齐前轮分组组件模拟浏览器的后端证据，不表示生产角色映射、业务部署或全量OKKI一致完成。

2026-10-10 OKKI文档区第二轮只读对照：腾讯BSK cabr从工作台客户列表打开详情文档页，仅查看菜单，无保存/上传/下载/删除。观察名称搜索、全部文档目录树、文件行/全选复选框、每页20条选择。工具栏筛选弹层包含上传方式（邮件附件、手动上传、销售订单已导单据）、文件类型（文稿、电子表格、音频、图片、视频、压缩文件、其他）、开始/结束日期及重置/筛选按钮。仅为选项和布局证据，实际匹配扩展名/MIME及日期时区含边界尚未验证。当前customerDocumentListInput仅q/folderId/page/pageSize，日期、类型、来源过滤缺失；手动客户文档来源与邮件附件/销售单据来源需逐项接入，不能用空选项冒充能力。证据.scratch/okki-files-{filter,upload-scope,type}-cabr.json，未将客户名/文件名写入文档，会话停止。后续优先补真实筛选契约、SQL分页/权限、界面及验收；源菜单批量下载/移动/删除仍需进一步只读观察。

2026-10-10 文档类型/日期筛选后端：customerDocumentListInput新增七类fileType、createdFrom/createdBefore ISO偏移时间及起点必须小于终点校验；list在既有客户/目录/READY授权条件上组合类型及createdAt(gte/lt)，rows与count共用where。分类规则为识别MIME优先、未知MIME按大小写不敏感扩展名回退，OTHER排除六类；这是当前本地明确规则，OKKI MIME/后缀冲突和日期时区语义尚未验证。无迁移。隔离SQL在实际公海服务验证两页无重复且total2、+08:00等价UTC包含起点、排除终点、image/png命名.PDF仍IMAGE、未知MIME的.CSV为SPREADSHEET、DOCUMENT不误入、无权限404及相等日期拒绝。相关3项36断言通过，API类型通过，修改文件Biome有原service已有非空断言警告。界面及更多类别/私有目录场景仍待接入验收，来源筛选继续未完成。

2026-10-10 文档筛选界面接入：CustomerDocuments使用共享Select/Input/Button添加七类文件、开始/结束日期、筛选和重置。草稿条件仅筛选提交后应用，应用/重置均page=1；重置不改变名称搜索或目录选择。按浏览器本地时区生成当天00:00起点与结束日期次日00:00排他终点，使用setDate处理跨夏令时，页面明确时区/包含两天说明；HTML min/max与事件检查拦截反向/无效日期。实际documentList传递fileType/createdFrom/createdBefore，无菜单空壳或迁移。App类型及修改组件Biome通过。浏览器筛选结果/分页重置仍待下一步验证，OKKI时区与文件归类口径未验证，上传方式来源继续未完成。

2026-10-10 文档类型/日期浏览器验收：为既有无数据库目录树夹具添加--documents模式，实际CustomerDocuments及共享组件渲染21条模拟记录，记录documentList请求。腾讯BSK mipl初始21条两页，进入第二页后选择IMAGE草稿尚不改变结果，点击筛选回第一页/image.png唯一一条且下一页禁用。使用浏览器原生日期年/月/日键盘输入2030-01-02，应用后请求createdFrom=2030-01-01T16:00:00Z（当前浏览器UTC+8），组合IMAGE结果0。重置清空类型/日期并恢复21条第一页。证据.scratch/document-filter-{page2,image,date-entered,empty,reset,requests}-mipl.json，App类型及新夹具Biome通过，会话停止/shutdown200/进程0。类型/日期结果由模拟接口返回，真实SQL匹配已有上一批证据；结束日、反向输入、私有目录和更多分类界面仍未单独验收，整体与来源筛选未完成。
2026-10-10 文档筛选真实SQL扩展验收：在现有隔离公海文档用例补充未知MIME的.MP3/.MP4按后缀归入音频/视频、application/zip命名.png归入压缩文件、未知.BIN归入其他、application/pdf命名.jpg归入文稿；各类仅命中对应记录。另验证恰好位于createdBefore的音频被排除，名称搜索与类型组合、显式根目录与嵌套目录条件共同生效。相关3项50断言及API类型检查通过。分类是本地契约，尚不代表OKKI对应规则或真实业务页面已验证；来源筛选和生产部署仍未完成。
2026-10-10 文档每页条数接入：CustomerDocuments新增共享Select，默认20条，可选50/100；选择后page=1并保留搜索、目录、已应用筛选，查询真实传入pageSize，页数继续按响应pageSize计算。查询/上传处理中禁用选择。App类型和Biome通过。腾讯BSK qkfp实际组件夹具从21条第二页切换50条，回到第一页且21条全部显示、上下页禁用，请求page=1/pageSize=50；证据.scratch/document-size-{page2,menu,50,requests}-qkfp.json。源仅已观察20条选择入口，50/100是当前本地选项，未验证OKKI全部选值；此为模拟接口浏览器验收，未部署业务页面。会话已停止、夹具shutdown成功。
2026-10-10 文档列表元数据展示：直接使用既有权限范围内documentList的byteSize/createdAt新增文件大小和上传时间列，不新增接口或扩大读取范围。大小BigInt格式化保留完整字节数，上传时间使用浏览器本地时区并用time/dateTime保留原ISO。App类型及Biome通过。腾讯BSK wqst实际组件隔离夹具显示五列、7 B及2030/1/1 08:00:00（UTC输入转本地UTC+8），证据.scratch/document-metadata-wqst.json；会话停止、夹具shutdown成功。这是本地信息展示补齐，尚未证明OKKI具体大小格式或部署完成。
2026-10-10 OKKI文档操作只读补证：腾讯BSK xdff自工作台进入客户列表和文档页，只打开工具栏菜单并勾选一条（页面暂态，无保存），未执行下载/上传/移动/删除/发送。未选择菜单提供查看批量下载记录、查看回收箱；加号提供上传文件/文件夹。选择后出现跨页全选、清空选择、发送邮件、上传到云盘、下载文件、更多；更多包含移动到、删除文件。证据.scratch/okki-actions-{more,plus,selected,bulk-more}-xdff.json，会话已停止。源码未发现文档移动接口，当前删除为存储清理路径；回收箱菜单证明存在相关入口，尚未验证删除是否软删除、恢复期限/权限/彻底删除规则。文档剩余范围据此明确包含批量操作、跨页选取、下载记录、回收箱及移动，不得用当前单文件永久删除或新展示列认定1:1完成；源跨角色操作权限、移动弹窗/冲突行为仍待补证。
2026-10-10 文档移动后端首批：新增严格customerDocumentMoveInput（同客户、目标目录可为根目录null、1至200条id/version、拒绝重复）；CompaniesRouter与CustomerPoolRouter新增documentMove，实际CustomerDocumentsService.move在Serializable事务内重新检查读取+编辑权限、客户私海/公海边界、目标目录所属和所有READY版本。排序更新避免不一致锁顺序；仅改变folderId/version，文件内容/存储键/哈希/字节数保持；同目录不更新不审计，真实变化同事务写customer_document.move批量审计。无迁移、未改真实授权。隔离55441停止已检查无postgres进程后恢复仅该测试实例；SQL3项71断言通过，包含公海成功/批量回根、私海路由隔离、无公海权403、跨客户目标目录404/混合文档409、旧版本批量全拒绝、读取撤回403及内容元数据不变。测试finally清理额外外部客户测试目录/文档并恢复角色。tRPC生成首次Windows映射文件锁失败，类型检查结束后原命令重试成功29路由364过程。后端类型通过，Biome保留原有非空断言警告。移动UI、真实登录HTTP、并发冲突、私海实际变更和OKKI跨角色权限/同名冲突语义仍待验收，不标整体完成。
2026-10-10 文档选择与移动界面：实际CustomerDocuments新增共享Checkbox行/当前页选择，保留逐页选择快照（id/name/version，最多200）、清空及移动到；CustomerDocumentMove复用共享Dialog和现有递归分页目录树，目标隐藏全部文档选项，支持根目录，按实际public/private tRPC提交。权限联合读取/编辑记录条件，失效/查询/上传中禁用，提交再次检查，成功清选择回第一页并刷新，失败刷新文档与全局/记录权限。首轮BSK rgcj证明两页选择保留但100目录弹窗溢出点击失败；修为共享DialogContent scrollable后ojpm当前页选20条，选folder-1并滚动确认，实际组件请求含20个原version1，弹窗关闭选择0且列表父目录更新。再次选单条、打开弹窗后夹具撤回读取，旧确认得到模拟403，刷新后旧表/弹窗全部隐藏，只显示撤权警告。证据.scratch/document-move-*-{rgcj,ojpm}.json，会话停止/shutdown成功/夹具进程0。夹具新增--move内存状态和真实Zod输入校验，不是真实登录HTTP或SQL发送；后端SQL已有上一轮。App类型与聚焦Biome通过。跨页全选、200上限用户体验、并发及真实登录/源跨角色仍待继续验收。
2026-10-10 文档移动并发与私海补证：move将实际Prisma P2034序列化写冲突转换为ConflictException/status409，其他错误保持，不自动重试旧版本。真实隔离SQL同时发起两个相同id/version3移动，数据库实际产生写冲突；仅一个成功、另一个409，最终version4且新增审计仅1条。另以sales原角色实际私海文档从根移入同客户目录再移回根（version1→2→3），撤回读取后仍403。相关3项78断言通过，临时私海目录/文档finally删除，审计由套件按测试actor清理；后端类型与Biome通过（已有非空断言警告保留）。此为同进程两个独立SQL事务，不等同跨进程/真实登录HTTP或生产部署。
2026-10-10 文档移动真实登录HTTP与接口层修复：扩展实际BetterAuth密码登录Cookie+Nest+tRPC+scopedDatabase隔离夹具，注册实际CustomerPoolRouter/CustomerGroupsService。首轮404来自夹具缺路由；注册后403暴露AccessService公海通用mutation拒绝新接口。修为仅customerPool.documentMove额外允许且要求公海read/update all，限定CustomerDocument读写至PUBLIC客户、文件夹只读；其他公海写入仍拒绝，未改成员授权。AuthMiddleware两个documentMove路径显式disableCookieCache核验当前会话。实际HTTP1项137断言通过，包括私海无登录401/已有编辑200/撤回403、公海错误私海入口404/旧版本409/移回根200与SQLversion2、撤回公海编辑403、领取转PRIVATE后有公海编辑也404、同文件新私海路由恢复目录version3，注销真实会话后旧Cookie401；既有上传恢复、领取、日程、共享、下载删除与清理检查均保留。证据.scratch/document-move-http-check.log。API类型与聚焦Biome通过。该隔离HTTP证据补齐直接服务测试遗漏的通用鉴权层，尚非业务部署或OKKI角色映射完成。
2026-10-10 OKKI回收箱只读定位：腾讯BSK vkga自已观察客户详情文档更多菜单点击查看回收箱，实际跳转企业管理全局回收箱，页签邮件/客户/文档/产品/销售订单；文档列文件名称、关联对象类型、关联对象名称、归属、上传时间、操作，20条分页；当前总数0/暂无数据，一键清空文档入口未点击。无删除/恢复/清空。证据.scratch/okki-recycle-{menu,open}-vkga.json，会话停止。此纠正只在单客户实现回收箱的范围假设：需全局关联对象/权限边界；空列表不能证明恢复按钮、期限或具体软删除语义。现有永久清理保留，与OKKI差异仍未完成，下一步应补实际删除前确认与有测试回收文件的只读证据，不能对源真实文件执行删除来制造数据。
2026-10-10 文档选择上限UX修复：删除当前页全选的静默slice(0,200)，计算整页加入是否超量，超量时禁用本页全选并显示明确提示；事件函数按最新选择再次检查，拒绝超量而保留原快照，全选页仍允许取消。夹具增加--large=250条；腾讯BSK dekl设每页100，第一页选100、第二页再选100，第三页保持200，显示超限提示，本页全选和新单条禁用，未执行移动。证据.scratch/document-limit-*-dekl.json，浏览器滚动首次超时后同页复核重试成功，会话停止/shutdown200/进程0。App类型及Biome通过。当前批量200限制明确，OKKI一键跨页全选及超过200的完整执行仍未完成。另只读runtime检查2026-10-10T09:14Z：55440/3001/3200拒绝连接，55441可用、Docker双接口超时，F盘35201662976字节空闲；业务服务未恢复，不因类型/隔离测试通过认定部署完成。
2026-10-10 移动冲突恢复：新增严格documentSelection查询（1至200个唯一id），实际Serializable事务重新检查客户读取+编辑和私海/公海边界，仅返回READY文档id/name/version；任一所选缺失整组409，不静默缩小选择。两路由及生成类型29路由366过程。移动弹窗新增刷新所选文档，staleTime0实际查询，成功更新原选集当前版本并清旧移动错误，保留目标目录，不自动重试；刷新/提交中禁止关闭/目标变更/互相并发。真实SQL3项81断言含当前version4、无权限403、混入不存在id整组409。腾讯BSK amna实际组件夹具选择note-0到folder-1，模拟外部version1→2后旧提交409，刷新保留单条和目标，再次确认请求version2成功，弹窗关闭选择0；证据.scratch/document-refresh-*-amna.json，会话停止/shutdown200/进程0。前后端类型及Biome通过（原API非空断言警告保留）。刷新查询真实登录Cookie与源对应交互尚需独立验收；跨页全选/全局回收箱/业务恢复与部署仍未完成。
2026-10-10 所选文档刷新真实登录补证：AuthMiddleware两路documentSelection显式重新核验真实会话、绕过Cookie缓存。扩展已有真实密码Cookie/Nest/tRPC/scopedDatabase用例，私海未登录401、读取+编辑成功、混入不存在id409、重复选择400；保留update仅撤回read仍403且响应不含文件名称。公海实际移动后刷新返回同id/name/version2；撤回公海update刷新403，转私海后正确私海刷新可用。注销SQL会话后旧Cookie刷新401。完整HTTP1项149断言通过，其他上传/日程/共享/领取/下载删除断言和隔离清理继续保留，证据.scratch/document-selection-http-check.log。API类型与聚焦Biome通过。这补齐前轮刷新查询实际登录证据，业务页面部署与OKKI跨角色对应仍未完成。
2026-10-10 整包构建与登录故障展示：API bun build实际393模块/1.88MB通过，正式CompaniesModule包含两个文档路由/服务，产物包含移动与刷新鉴权路径。Next16.2.12默认Turbopack生产构建通过（编译、TypeScript、19 worker页面数据和7静态页）。业务3200此前停机，本次仅启动工作区正式app产物隐藏后台进程并记录.scratch/app-production-20261010.json；55440/3001仍停止、Docker接口超时，未恢复业务DB/重启Docker。初次实际生产/sign-in HTTP200但只有Google按钮，源码发现signInOptions读取失败时google默认true，误导显示不存在的可用方式。修为配置失败时AuthShell明确服务不可用说明及重试链接，新增中英翻译，读取成功时原SSO/Google/email分支保持。复核BetterAuth技能，无认证规则/密码/数据库修改。修改后重新整包构建通过，验证身份后只重启本次创建的前端进程，腾讯BSK ypwu实际生产页显示Sign-in service is unavailable/Retry sign-in options且无Google入口，证据.scratch/production-signin-unavailable-ypwu.json，会话停止。localhost3200可响应，不能因页面200认定登录/业务恢复成功；API/数据库及完整部署验收仍未完成。
2026-10-10 业务运行诊断定位：只读Windows服务/进程检查发现Docker Desktop及backend进程仍为9月29日启动，com.docker.service停止、WslService运行；Docker backend日志最近写入10月9日16:46，Desktop日志10月10日08:47，尾部仅超时记录，不能认定健康或仅磁盘问题。新增5秒有界只读wsl列表诊断，实际exit0无超时，两发行版均Stopped；Docker专用状态脚本只输出docker-desktop存在及Stopped布尔，不打印其他发行版名或配置。这将业务55440拒绝连接/Docker管道超时定位到未运行的Docker WSL发行版与仍存活Desktop进程的不一致状态，原因及恢复仍未证实。未调用wsl --shutdown、Docker重启、数据库迁移或改数据；已有业务Docker恢复确认尚无回复，独立功能工作可继续，整体不标完成。

2026-10-10 文档日期边界浏览器补证：修正隔离浏览器夹具为Date.parse时间比较，避免ISO字符串精度和偏移表示影响结果。腾讯BSK ykiy操作实际CustomerDocuments组件，结束日期2030-01-01提交createdBefore=2030-01-01T16:00:00Z，保留全部21条当日08:00文档；结束日期2029-12-31提交createdBefore=2029-12-31T16:00:00Z，结果0条。开始2030-01-02、结束2030-01-01时点击筛选，浏览器原生日期约束阻止提交，probe请求数保持4，无新查询。证据.scratch/document-date-{inclusive,reversed-submit,excluded,probe}-ykiy.json；会话停止、shutdown成功、夹具进程exit0，聚焦Biome通过。此为隔离接口与真实组件的时区边界证据，不代表OKKI相同时区语义或生产数据验证；来源筛选、全局回收箱、业务恢复及完整部署仍未完成。

2026-10-10 文档来源接入依赖核验：实际schema的CustomerDocument无来源、EmailAttachment独立保存内容、SalesOrder无生成单据文件。现有ConversationService.attachmentContent可复用邮件范围及附件下载检查，普通客户上传服务具备提交恢复，但不能直接将来源枚举放入普通上传参数。已写docs/plan/okki-customer-document-sources-2026-10-10.md，明确来源迁移、邮件归档、订单单据生成、组合筛选及逐项验收。尚未添加来源菜单或空结果占位；数据接入与生产迁移仍未实施。

2026-10-10 文档来源模型实施：CustomerDocument增加MANUAL/MAIL/SALES_ORDER来源、原附件与订单标识快照及来源筛选索引，迁移默认旧文件MANUAL。SQL检查限制三种合法组合并拒绝缺失、混用、空白、首尾空格/制表换行及超长标识。隔离PostgreSQL临时schema执行实际migration.sql，旧文件存储键/摘要/大小完整；18组来源输入、具体23514约束错误及事务回滚清理合计48断言通过，证据.scratch/customer-document-source-migration-check.log。Prisma生成、DB及API类型与聚焦Biome通过。未应用生产迁移或既有隔离业务表迁移；邮件归档、订单文件生成、来源筛选UI仍未实施，整体继续未完成。

2026-10-10 来源持久化与回执核对实施：内部来源参数严格验证三类组合，与客户端普通上传参数分离。保存来源标识快照，回执核对来源和原附件/订单标识，错误来源不能恢复同storageKey文件。来源迁移仅应用55441专用测试库；真实SQL三种来源、重复恢复不增记录、来源冲突拒绝及回滚清理，与单位测试4项46断言通过；原真实登录HTTP上传等1项149断言通过，证据.scratch/document-source-{persistence,upload-http}-check.log。API类型通过，Biome保留原文件两处非空断言警告。生产迁移、归档端点、订单生成、来源筛选界面继续未完成。

2026-10-10 邮件附件归档后端首批实施：CustomerDocumentMailArchiveService及私海/公海REST入口已在正式CompaniesModule注册，入口重新核验真实会话；服务联合客户读取/编辑及邮箱读取/下载权限，实际存储并保存MAIL来源、原附件及审计，提交前再次检查权限与文件摘要。隔离SQL/磁盘19断言（含提交前撤权清理）及真实登录HTTP156断言（成功归档/未登录/非法来源/注销旧Cookie）通过，类型与API395模块构建通过，聚焦生产文件Biome通过。未触发实际邮件发送或生产迁移。公海/多账户完整授权、未知提交故障、前端归档和来源筛选、订单单据生成仍待补齐。

2026-10-10 文档来源筛选首批接入：列表严格source枚举，来源与授权/目录/名称/类型/日期共用where计数；共享界面增加上传方式草稿/应用/重置。隔离SQL MAIL组合、MANUAL排除及SALES_ORDER记录来源过滤通过；腾讯BSK cpje实际组件source=MAIL请求仅显示1封邮件附件，重置恢复21文档，session/server已清理。API/App类型通过。此补齐筛选本身，不证明订单单据生成、邮件归档UI或生产部署，剩余目标保留。

2026-10-10 邮件附件归档共享界面接入：实际邮件详情附件旁新增归档到关联客户目录，联合邮件下载/客户读取编辑权限，成功刷新数据并防重复点击。腾讯BSK隔离真实组件确认目标目录提交成功，撤权后旧确认模拟403，刷新后隐藏按钮与弹窗；初次pending截图不计完成，独立补测完成。API/App类型及聚焦Biome通过，sessions/fixtures全部清理。生产浏览器整链路、订单单据生成及部署恢复仍未完成。

2026-10-10 邮件归档恢复与公海验证：实际提交完成后错误注入，服务及真实登录HTTP均恢复原来源回执，记录/文件/审计不重复；公海SQL确认私海入口404、无公海授权403、正确公海归档及字节保存。SQL31断言、HTTP159断言通过，清理本次公海数据和文件。尚不证明TCP丢响应与重复请求幂等，也未完成订单生成/生产部署。

2026-10-10 公海邮件归档HTTP补证：真实登录Controller/SQL验证公海未登录401、未授权403、范围混用404、正确201及真实磁盘内容，注销后两入口旧Cookie401。本次附件记录finally清理并确认0条，原套件清理客户与磁盘；HTTP169断言通过。多账户、网络断连幂等、订单单据生成及生产部署仍未完成。

2026-10-10 邮件归档独立账户补证：同一用户两非legacy账户，实际SQL分别验证只读拒绝、增加下载授权成功、授权不可跨账户、实际撤权后旧附件拒绝及文档/磁盘不增，账户与授权恢复清理。累计SQL40断言通过，未连接真实邮箱。Cookie/浏览器跨账户对应、请求幂等、订单生成和生产部署继续未完成。

2026-10-10 归档同请求幂等：新增MAIL请求唯一标识及来源约束，服务重放联合当前授权/内容/目标返回原文件，并发冲突恢复且无额外文件/审计；界面原标识重试。SQL51、真实登录HTTP171、迁移53及持久化46断言通过，BSK夹具503后手动重试复用相同标识成功，已清理。业务库未迁移；真实TCP断连与重载持久恢复、订单生成及完整部署仍未完成。

## 客户批量字段权限反馈与 SQL 补验（2026-10-10）

源码核对确认「编辑字段」已有星级、采购意向、年度采购额、客户类型和阶段五种字段的批量执行链，不据旧文档推断缺失。发现弹窗对权限拒绝只显示错误而不立即刷新权限；本次在 UNAUTHORIZED/FORBIDDEN/NOT_FOUND 后刷新 access.me 和客户查询，保留当前选择及草稿，保存期间继续锁定，并在权限不可用时显示明确提示。未新增字段或扩大角色授权。

新增实际隔离 SQL 验收 1项12断言：本人客户星级修改落盘并新增一次历史；相同值重试不新增历史；只读用户拒绝；混合本人/他人客户整批拒绝，两记录未改变；本人客户移入公海后旧私海选择拒绝且历史不增加。测试初版公海夹具缺少 ownerId=null/poolEnteredAt，实际数据库约束拒绝；修正为已有真实公海约束后通过，finally复原测试状态，suite清理隔离用户/客户。没有业务客户变更。

App/API类型检查、聚焦Biome通过。证据 `.scratch/customer-bulk-fields-sql.log`、`customer-bulk-fields-app-types.log`、`customer-bulk-fields-api-types.log`。权限刷新浏览器操作、批量字段真实Cookie HTTP与其他字段/历史回滚仍需补验；整体客户1:1及业务部署未完成。

### 客户批量字段撤权浏览器补验（2026-10-10）

使用腾讯 BSK 在隔离夹具中打开真实 CustomerBulkFields 组件，选择两个客户并将客户星级设为 4，然后在提交前撤销修改权限。夹具拒绝实际 tRPC 请求后，界面刷新 access.me，保留两个客户及星级选择，显示请求拒绝和当前角色无操作权限提示，禁用字段输入、星级、确定按钮及外部编辑入口；没有触发完成回调。证据：`.scratch/customer-bulk-fields-revoked-rdvd.json`。这是浏览器与模拟 tRPC 的交互验收，数据库授权证据仍来自此前独立 SQL 测试，不能代替真实登录 Cookie HTTP 或业务环境部署验收。夹具进程正常退出，BSK 会话 rdvd 已停止。

### 客户批量字段全部字段 SQL 补验（2026-10-10）

隔离 PostgreSQL 中执行真实 CustomerBulkFieldsService 与 AccessService：采购意向、年采购额、客户类型、客户阶段均写入正确，同值重复提交不新增历史；关系字段历史保存类型和阶段名称；不存在的配置 ID 被拒绝且完整客户记录及历史条数不变。连同星级、只读、越权混合选择和移入公海的已有验收，共 2 个测试、30 个断言通过，日志 `.scratch/customer-bulk-fields-all-sql.log`。新建的测试类型和阶段已删除，客户字段恢复原值。此证据不覆盖真实登录 HTTP、并发配置删除或历史写入故障回滚，业务部署仍未完成。

### 客户批量字段历史故障回滚补验（2026-10-10）

在隔离 PostgreSQL 的真实事务内，为两个当前可编辑客户设置星级，第一次历史写入实际执行后，注入第二次历史写入故障。服务向调用方报告失败，两个客户完整记录均恢复至提交前状态，第一次已执行的历史写入也被回滚。临时客户已删除；此前全部字段和权限测试一起通过，共 3 个测试、34 个断言，日志 `.scratch/customer-bulk-fields-rollback-sql.log`。此项证明当前批量字段修改与历史记录的事务原子性；不代表并发配置删除、真实登录 HTTP 或业务部署已经验收。

2026-10-10 补齐订单文档网格冻结区域跨行列分页保留、去重及网页合并片段处理。实际 XLSX 单元 28/256、真实 Cookie HTTP 1/388 通过；腾讯 BSK rdlz 证实翻至第 51 行/U 列仍保留冻结内容，模拟撤权隐藏全部内容，服务与会话已清理。详情见 okki-customer-document-sources-2026-10-10.md 最新章节。本批不代表业务部署或整个目标完成。

2026-10-10 再次只读确认 OKKI 导出副本编辑器支持上／下插行、左／右插列及删除行列，菜单证据 `.scratch/okki-row-column-options-xuan.txt`。实现结构操作合同与字段映射变换基础，8 项／30 断言和 API 类型检查通过；尚未接到工作簿转换、API 或 UI，结构编辑继续标记未完成。具体差距与下一步见文档来源计划最新章节。

2026-10-10 行列结构编辑补充公式引用基础及工作簿应用函数，相关 15 项／66 断言通过，API 类型检查通过。实际 XLSX 无合并夹具写出再读回验证移动、跨工作表引用及缓存清理；尚未接入业务结构转换或 UI，受影响三维公式处理仍缺失。整体目标维持进行中。

2026-10-10 完成实际 XLSX 行列结构转换基础，结合原映射／公式模块处理合并、样式、冻结、打印与分页、基础命名区域／校验／条件格式／图片锚点，46 项／356 断言通过，API 类型检查通过。仍未开放保存入口，Excel Table 与错误命名引用等缺口继续保留；整体 OKKI 目标未完成。

2026-10-10 补齐命名定义 ZIP 保留，结构删除可保留名称并生成 #REF!，普通编辑／打印／填单不再丢失这些定义。相关 48 项／376 断言及实际 Cookie HTTP 1 项／388 断言通过，API 类型检查通过。结构保存 API、UI、Table／三维公式与 Office 实测仍未完成。

### 2026-10-11 批量字段真实 Cookie/SQL HTTP 验收及会话修复

HTTP 夹具改为注入实际 CustomerBulkFieldsService、AccessService 和 scopedDatabase，沿用真实密码登录与 Cookie。五种字段（星级、采购意向、年度采购额、客户类型、阶段）均经生产 tRPC 路由持久化验证，同值重试不新增历史。另覆盖未登录401、无编辑权限403、重复客户/非法星级/伪造字段400、配置记录不存在404、混合私海与移入公海客户整批404且星级及历史不变、撤权403以及注销后旧Cookie401。临时类型/阶段解除关联并删除，客户由套件清理；没有操作业务客户。

首次注销后旧 Cookie 测试返回404而非401：TrpcContext 原先允许 Better Auth Cookie 缓存直接提供已注销会话。统一改为 getSession(query.disableCookieCache=true)，每次创建 tRPC 上下文核验当前会话。现有特定敏感路由的二次核验保留。该方式已核对 Better Auth 官方会话管理文档 https://better-auth.com/docs/concepts/session-management 的 Session Caching 与服务器 getSession 示例。

真实登录集成测试累计1项452断言通过，API类型检查通过。此证据属于隔离数据库真实HTTP，不代表业务预览恢复或完整OKKI跨角色1:1。并发配置删除及全部批量行为浏览器仍未补证。

## 2026-10-11 客户批量字段真实登录HTTP验收

新增拥有55441随机数据库测试，实际Better Auth密码登录、CompaniesRouter/AuthMiddleware/当前AccessService及scopedDatabase，注入真实CustomerBulkFieldsService。五字段星级、采购意向、年度采购额、客户类型、客户阶段分别真实POST成功，直接SQL值对应，本人以外客户保持空；重复提交同值不增加历史。仅read资格的两个用户初始均403，增加本人update后成功，混合他人客户选择404且本人值及历史不变；重复ID/非法星级/伪造userId400，不存在阶段404且历史不增，撤去update后旧Cookie403，实际sign-out后相同旧Cookie401。

1项92断言通过，其中保留既有查重/偏好真实HTTP验证，不能全部计作新增批量字段独立断言。拥有临时数据库删除核验成功，回执 customer-bulk-fields-http-integration-result.json。测试公司及会话/用户按原清理链删除；新增类型/阶段随拥有数据库删除，无工作库/原库写入，没有生产功能或授权变更，无需发布。此补齐五字段真实登录API边界，不替代OKKI跨角色、并发成员降级/配置删除竞争或全量客户目标，整体仍进行中。

## 2026-10-11 批量编辑序列化冲突反馈

CustomerBulkFieldsService仅将真实Prisma错误P2034转换为409及客户已更新/刷新后重试提示，避免串行化冲突被当普通服务器错误。不自动重放修改，未知连接结果及其他错误原样传递，既有授权和回收站检查不变。

新增错误注入单元证明P2034对应ConflictException/409且不写字段或历史，P2028及未知连接异常不被误分类；原10项单元75断言通过。首轮既有单元夹具缺少后来新增的回收站原始查询/锁接口而失败，补齐夹具接口后重跑全部通过，不删生产检查。真实密码Cookie/Nest/SQL HTTP原1项92断言复验通过，拥有库删除核验。此时尚未证明真实双请求同时写入的竞争及409响应，也未部署本批API修复；完整客户/邮件目标继续未完成。

## 2026-10-11 批量字段真实并发及本地发布

在拥有随机55441数据库的真实登录HTTP测试中，两个请求同时修改同一客户。夹具仅在事务首次真实成员查询后同步两条执行路径，使两事务在生命周期锁前建立真实数据库快照；未模拟Prisma错误或字段写入。实际响应分别200与409，持久化星级与成功请求一致，历史仅增加一次。套件1项96断言通过（包含保留查重及偏好验收），临时数据库删除核验成功，回执 .scratch/customer-bulk-fields-http-integration-result.json；API类型检查通过。

按已有进程身份及创建时间校验停止本地旧监督进程65384，启动95012加载P2034冲突反馈修复，前端继续使用 .next-mail-pool-notice-20261011。启动期间首次健康检查连接尚未就绪，等待同一监督进程后复验成功：2026-10-11T07:32:12.841Z API数据库健康、Agent ready、登录页200，OKKI Test隔离公司/联系人/邮件/任务均0，真实邮件关闭，独立Agent历史为空。证据 .scratch/isolated-runtime-verification.json。

用户找不到已有多联系人的OKKI测试客户，该源站行为继续未验证，不要求用户提供业务客户，也未修改OKKI。并发成员降级或配置删除、OKKI跨角色行为及整体1:1仍未完成。

## 2026-10-11 外层检查后撤权及阶段删除边界

扩展真实Cookie/SQL HTTP套件，在外层requestContext完成之后、业务事务开启之前提交另一连接的真实权限变更或配置删除。移除writer-role公司编辑授权后，原请求事务内再次核验返回403，客户星级保持并发测试胜方值，历史不增加。恢复编辑授权后，用相同窗口删除待选阶段，原请求返回404，原bulk-stage关联及历史保持不变；结束后恢复夹具原授权。没有模拟授权结果或修改生产检查。

套件1项102断言通过，包含保留查重/偏好等既有验证；拥有数据库crm_main_products_test_4e82589926b74d39878ac76c21bdc673已删除并核验。工作库健康复验2026-10-11T07:33:50.120Z通过，业务四类记录仍0，真实邮件关闭。本批仅测试及验收记录变化，无需服务重启。

此证据精确覆盖外层检查和事务开始之间的竞争，不覆盖事务已经建立快照后撤权、或事务内配置查验之后删除配置的更晚窗口，不能称所有并发撤权/删除均已验收。OKKI多联系人及跨角色来源行为仍未验证，完整目标保持进行中。

## 2026-10-11 事务内阶段验证后删除

真实Cookie/SQL HTTP套件新增更晚竞争窗口：实际串行化事务完成customerStage.findUnique读到有效阶段，夹具随后由独立真实连接删除这个尚未关联客户的阶段，再放行原事务。请求实际返回409，客户原bulk-stage关联不变，历史仍只包含此前成功修改，没有新增失败记录。没有注入数据库错误，沿用已部署P2034转换及原事务，生产源码无需修改。

套件1项104断言通过，拥有随机数据库crm_main_products_test_1f773f0341ab4ea4ac3e5e2664267783清理核验成功（.scratch/customer-bulk-fields-http-integration-result.json），API类型检查及聚焦Biome通过。本批仅测试与记录，不需要部署。此证明阶段删除具体窗口，不外推所有配置/所有角色；事务快照建立后角色授权变更及业务来源跨角色对照仍未证明。整体目标继续active。
