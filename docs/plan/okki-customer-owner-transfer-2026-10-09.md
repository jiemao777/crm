# OKKI 批量归属对照

腾讯 BSK 只读会话 whdy 在客户列表加载完成后选中一位当前可见客户，打开“更多”的实际可见菜单项，核对“转移给”和“重新分配”。两个弹窗均提供成员选择以及独立“共享客户订单”“共享客户邮件”“共享客户日程”复选项，当前未勾选；未选择成员时确定禁用。转移说明为转移后跟进人可见全部客户详细资料，重新分配加载后也显示相应分配说明。转移成员选择器当前显示两位可选成员，不推断其他角色/账号可选范围。未选择目标、未勾选共享、未确认真实写入；两个弹窗取消，会话停止。

证据 .scratch/okki-bulk-transfer-whdy.txt、.scratch/okki-bulk-reassign-whdy.txt。初始无弹窗是隐藏工具栏按钮与实际“更多”菜单不同，使用新观察到的菜单项后正常打开，不据此推断无功能。首次列表加载空白，后续加载22项，未将首帧当作数据为空的证据。

本项目当前 CustomerBulkFieldsService 没有归属字段。完整实现需覆盖转移/重新分配行为差异、目标成员范围、私海客户读取与归属权限、目标容量整批校验、归属和关联联系人处理、三个独立共享选项、事务审计/历史/重放、跨页目标快照及 UI。仅批量写 ownerId 不能标为1:1完成。共享邮件不能直接借客户归属授予整邮箱读取权。真实跨角色与共享后可见范围尚未验证，后续使用隔离数据和测试账号补证。

已新增 customer-owner-transfer.contracts.ts 严格输入契约：UUID 请求标识、TRANSFER/REASSIGN 模式、目标成员、客户 ID/原归属/更新时间快照、订单/邮件/日程三个必填布尔共享选项。拒绝重复客户、遗漏共享选项、额外字段和无效版本时间。单批 200 为当前本地接口边界，未证明 OKKI 数量限制。请求快照用于后续原子冲突检查，不以最新归属覆盖用户未确认的变化。

契约测试 1 项、11 条断言和 API 类型检查通过。尚未注册可调用路由、写入事务或 UI；共享选项目前仅定义输入，不代表已经执行共享。下一步需持久化请求回执、关联资源共享记录，并在实际读取路径验证这些共享记录，而不能仅保存布尔值。完整批量归属仍未完成。

新增 customerResourceShare（客户、接收成员、ORDERS/MAIL/CALENDAR、授予者、版本）及 customerOwnerTransferReceipt（操作者、UUID请求、输入哈希、结果回执）持久化模型，更新关联元数据。资源共享按客户和资源种类唯一，不授予邮箱级权限；回执按操作者和请求唯一。数据库约束校验正版本、SHA-256格式、结果对象，客户或接收成员删除级联清理共享。

迁移 20261010020000_customer_owner_transfer 仅应用于127.0.0.1:55441隔离库，累计89项；Prisma生成成功，数据库包类型检查通过，两个新表为空。尚未有业务写入服务或读取规则消费共享记录，因此目前不产生额外访问权限；目标服务、资源读取、撤权和UI仍需实施。未修改业务库。

新增 CustomerOwnerTransferService（尚未注册路由/模块）。以 companies.transferOwner 的 assign 上下文执行，在 Serializable 事务内重新检查有效成员、私海读取/分配范围、目标成员授权范围、原归属/更新时间快照、整批新增占用及独立 company.share 范围。使用同事务历史、审计、共享记录和请求回执；请求输入规范化排序与时间后哈希，重复同请求返回原结果，不同输入拒绝；撤销 assign 权限后不能重放。当前不修改联系人归属。

真实隔离 SQL 直接调用服务：两客户与目标额度1时整批拒绝且原归属/无回执；额度2时整批成功；重放不重复历史；同UUID改变模式拒绝；撤权后回执也拒绝。相关SQL23项、300条断言通过，日志 .scratch/customer-owner-transfer-sql.log，API类型检查通过。首次从仓库根目录运行 Nest SQL 测试未加载 API 的装饰器配置而失败，改在 apps/api 下运行通过，不把失败运行算作通过。

TRANSFER/REASSIGN 当前仅在输入及审计区分，实际行为差异尚未补证与实现；三个共享选项写入持久记录但读取路径尚未消费，不代表共享已生效。故服务不向业务开放；资源读取边界、共享撤销、关联联系人语义、目标成员选择和UI仍待继续。未改业务库。

客户 MAIL 共享现已由通用 readableMailMessages 消费：仅所授予客户的私海邮件、有效工作区接收成员可读，不授予其他客户邮件、附件下载或发送权限。归属服务在请求共享邮件时比较所选客户全部邮件与操作者实际可读邮件数量；缺少源邮件权限则整批拒绝。ORDERS/CALENDAR 读取尚未接入，服务仍不注册业务路由。

隔离 SQL 24 项、308 条断言通过，日志 .scratch/customer-resource-mail-sql.log：单客户 MAIL 共享读取、其他客户隐藏、ORDERS 不获得邮件权限、无附件下载权、停用接收成员与删除共享后立即失效，以及无源邮件读取权时归属事务拒绝并保留原归属。API 单元此前583项/4206条断言通过，但源权限守卫最后修改后尚未重复全套；不作为该最后修改的单元通过证据。隔离库复核资源共享、转移回执和本轮 pool-release 用户均为0。真实接口撤权、跨角色OKKI行为及完整UI仍未验证。

补充正向真实 SQL：恢复源邮件读取权限后，实际归属服务成功转移客户并创建 MAIL 共享，接收者仅可读该客户邮件；重放返回同一结果且共享记录仍为一条、版本仍为1。相关 SQL 24项/313条断言通过，最新 API 单元583项/4206条断言通过。测试回执在 finally 删除，资源共享和测试用户复核均为0。未发送邮件或改动业务数据库。订单与日程的资源读取边界、独立撤权接口及归属UI仍未完成。

本轮检查统一读取层发现，通用邮件过滤已接受 MAIL 共享，但 AccessService 的请求级 EmailMessage 过滤尚缺同一分支。新增 sharedCustomerResource 的客户/资源种类/有效成员读取谓词，并将 MAIL 接入请求级过滤；保留 mail.read 入口要求，不赋予发送或下载权。隔离 SQL 使用实际 AccessService.requestContext 与 scopedDatabase 证明仅共享客户可读，并在删除共享后用同一上下文立即失效。24项/315条断言通过，API单元583项/4206条断言、API类型检查通过。日志 .scratch/customer-resource-mail-context-sql.log 与 customer-resource-mail-context-unit.log。订单和日程尚未消费该谓词，仍未完成。

日程读取范围新增客户 CALENDAR 共享分支，CalendarAttendee 同时按父日程读取过滤；写入范围仍仅原本人同步日程，共享不授予更新日程或删除参与人。隔离 SQL 使用真实请求上下文和 scopedDatabase：共享前不可读、单客户共享后读取一条日程及参与人、其他客户隐藏、更新/删除影响0行、删除共享后同一上下文读取0。相关24项/322条断言与API类型检查通过。API单元583项/4206条断言通过。日志 .scratch/customer-resource-calendar-sql.log、customer-resource-calendar-unit.log。共享/回执/测试日程均清理为0。尚未接入客户时间线的共享活动分支，缺真实跨角色界面验收；不称日程完整完成。订单读取、资源撤权接口、归属模式差异与UI仍待实施。

客户时间线新增 CALENDAR 共享活动读取分支，仍要求 followup.read、可读取对应客户与私海关联边界；写入继续采用原 followup 写入范围。隔离 SQL 调用实际 ActivitiesService.timeline/timelineCounts：共享前列表空、共享后一条带日程的活动/会议计数1、另一客户隐藏、删除活动影响0行、撤销后列表空/计数0。24项/330条断言、API类型检查、583项/4206条单元断言通过。日志 .scratch/customer-calendar-timeline-sql.log、customer-calendar-timeline-unit.log。此为真实服务及数据库验证，尚未用登录浏览器验收日程共享界面，也不证明OKKI跨角色行为完全一致。

ORDERS 共享接入请求级 SalesOrder 读取范围，关联 SalesOrderItem/Payment 沿父订单过滤；写入保持原普通订单范围，不消费资源共享分支。实际 DealsService.orders 隔离SQL证明共享客户返回一条订单及明细/付款，另一客户返回空，修改订单/付款及删除明细影响0行，删除共享后同一上下文返回空。24项/342条断言、583项/4206条API单元及API类型检查通过；首次类型检查发现索引类型可能undefined，改为显式普通订单谓词后通过。日志 .scratch/customer-resource-orders-sql.log、customer-resource-orders-unit.log。共享、测试订单、回执清理为0。当前尚缺源订单和源日程共享授权验证、独立撤销接口、真实浏览器共享展示及归属模式差异；转移服务仍未注册业务路由，未改业务数据库。

共享源资源校验新增订单与日程：在归属事务内重新建立权限上下文，原始 SQL 总量与授权 Prisma 可读数量比较，缺少全部源资源读取则拒绝整批。隔离 SQL：无日程读取权拒绝且原归属/无回执；注入受限订单读取上下文拒绝，证明过滤下数量不足不被当作资源为空；恢复全部源资源读取后一次成功转移并建立三个资源共享记录。订单拒绝为隔离人工范围约束，尚不证明OKKI真实角色分配或领取历史订单场景。24项/347条断言、583项/4206条单元、API类型检查通过，日志 .scratch/customer-resource-source-guard-sql.log、customer-resource-source-guard-unit.log。独立撤权入口、联系人迁移语义、模式差异、归属UI与浏览器验收仍待实现。

新增 CustomerResourceSharingService.revoke（尚未注册业务路由）。严格输入客户、接收成员、资源类型、共享记录ID和版本，Serializable事务重查有效操作者及客户读取/共享范围；CAS删除与审计同事务。ID加版本共同校验，避免撤销后重新授予且版本重置时旧请求误删新授权。隔离SQL24项/354条断言验证无共享权拒绝、版本冲突、成功审计、重复撤销拒绝、重新授予后旧ID拒绝且读取保留，使用新ID撤销后列表/计数归零；API类型检查通过。日志 .scratch/customer-resource-revoke-sql.log。服务层基础完成但撤权API/UI和浏览器还未接入，整体归属功能继续未完成。

共享管理API注册：customerSharing.list与revoke，CompaniesModule注册服务/独立路由，鉴权中间件沿用；AccessService为两个入口指定company.share，撤销不误用update。list事务内复核客户读取/共享范围，只返回所选客户共享记录ID/版本/接收成员名称状态/资源类型/更新时间，不读取其他客户记录。tRPC生成26routers/312procedures。实际隔离服务SQL24项/358断言验证无共享权列表拒绝、授权后列表仅指定客户、请求上下文revoke动作share，既有撤权场景继续通过；API单元583项/4206条断言通过。API与应用类型检查通过。日志 .scratch/customer-sharing-api-sql.log、customer-sharing-api-unit.log。尚未真实认证HTTP调用新路由、尚无共享管理UI；转移服务继续未注册。

客户详情 CompanySheet 接入 CustomerResourceSharing 生产组件：具备读取与共享管理权限时显示入口，弹窗查询实际 customerSharing.list，显示成员/资源及停用状态；选择记录ID/版本后单项确认撤销。同步锁及busy状态覆盖提交和缓存刷新期间，阻止重复提交/关闭/选择，成功刷新共享、活动、订单和邮件，错误刷新授权及access权限。查询错误不显示缓存授权，记录读取/共享权限不足隐藏入口。共享UI组件、无useEffect或样式覆盖。应用类型与新组件Biome检查通过。尚未浏览器或真实登录HTTP验收，不以类型检查证明交互完成；记录级share范围由列表API最终拒绝，入口当前仅按全局share及记录read判断。

记录级共享入口完善：access.recordPermissions新增share布尔值，前端useRecordAccess支持share，详情入口同时检查当前客户read/share与全局有效权限。recordActionAllowed的share动作要求客户可读；权限策略关闭时仅owner/admin沿用共享管理边界。隔离SQL24项/361条断言验证操作者未授予share时false、授予本人share后true、接收成员无share仍false；API单元583项/4206条断言通过，API/应用类型通过，新组件Biome通过。tRPC首次写入遇Windows映射文件临时占用，重试成功26/312，无服务重启。日志 .scratch/customer-share-record-permission-sql.log、customer-share-record-permission-unit.log。浏览器及真实登录HTTP仍待验收。

共享管理真实认证HTTP验收：隔离Nest模块注册真实CustomerResourceSharingRouter/Service，Better Auth真实密码登录获取会话cookie（不输出密码/cookie），使用实际tRPC中间件及scopedDatabase。未登录list/revoke401；原只读角色list/revoke403；授予本人share后list200且响应包含实际授权ID；旧版本revoke409且记录保留；有效版本200、授权删除及审计一条；停用账号/撤销share后原cookie读取403。相关24项/374条断言及API类型检查通过，日志 .scratch/customer-sharing-http-sql.log。HTTP测试服务已关闭，测试共享/用户/关联会话复核0，未发送真实邮件或修改业务库。浏览器生产组件交互与完整归属功能仍未验收。

腾讯BSK hoem隔离浏览器验收使用生产CustomerResourceSharing及内存tRPC服务（database=none/providerSending=false）：三个资源授权显示，订单撤销确认，提交期间所有撤销/取消按钮禁用，成功后订单行消失，探针一次请求；模拟版本变化后邮件撤销显示冲突、授权保留、确认状态清除；只读及撤销读取时管理入口隐藏。证据 .scratch/customer-sharing-{saved,pending,conflict,readonly,revoked}-hoem.txt、customer-sharing-probe-hoem.json。BSK会话停止failed=[]，夹具服务停止，应用类型通过。此为生产组件交互与模拟服务证据，真实数据库HTTP证据另见前轮；尚非完整登录客户详情端到端验收。

新增CustomerOwnerTargetsService和严格分页搜索契约（尚未注册路由），按当前company.assign范围筛选目标：all、team、department/tree、managed_department_tree及本人，与resolveOwnerId的非本人分配范围对应。只列有效工作区成员，返回ID/名称，搜索与稳定分页在权限过滤之后执行，不用先分页再过滤造成总数错误；事务重新检查操作者。隔离SQL24项/380条断言验证无assign拒绝、all范围两成员搜索/两页、停用成员隐藏、own仅本人。API类型检查通过，日志 .scratch/customer-owner-targets-sql.log。部门/团队目标范围的专用SQL与路由/UI仍待补，未推定OKKI真实角色成员范围。

目标成员团队/部门隔离SQL专项通过：同团队及department排除下级，department_tree和managed_department_tree包含下级；移到同团队后候选计数2。相关24项/385条断言通过。首两次测试夹具未恢复接收成员启用状态/操作者角色导致失败，修正夹具恢复后通过，不记为产品失败或通过证据。新增customerOwnership.targets独立鉴权路由/模块注册，AccessService指定company.assign，生成27routers/313procedures。API类型与583项/4206条单元通过。日志 .scratch/customer-owner-targets-departments-sql.log、customer-owner-targets-unit.log。目标API尚未真实HTTP/浏览器验证，归属提交与UI仍未开放，未改变业务角色或成员授权。

目标查询真实HTTP：隔离Nest注册CustomerOwnershipRouter/TargetsService，实际密码会话及中间件。targets未登录401、无assign403；仅company.assign/own（无update或company.read）可查询本人，响应不含邮箱；撤销assign后原cookie403。24项/391条断言与API类型检查通过，日志 .scratch/customer-owner-targets-http-sql.log；测试用户/部门/共享清理为0，隔离HTTP服务关闭。成员选择弹窗、归属提交及完整详情浏览器仍待实施。

customerOwnership.apply注册归属事务服务及实际Mutation，别名上下文使用company.assign；内部继续按companies.transferOwner建立同一权限动作，保留Serializable源资源校验、容量、版本快照、历史/审计/回执。本地路由可调用，未部署业务库/线上。生成27routers/314procedures。真实密码HTTP使用本人归属不变场景：未登录401、无assign403、有read+assign/own200、原请求重放响应相同且回执一条、同UUID改变mode409、撤权后重放403。实际归属变化及三资源共享仍由之前服务SQL证明，未将本轮HTTP宣称为跨成员真实转移。24项/399条SQL断言、583项/4206条单元及API/应用类型通过，日志 .scratch/customer-ownership-apply-http-sql.log、customer-ownership-apply-unit.log。TRANSFER/REASSIGN暂共用归属事务、仅输入审计区分；OKKI提交行为差异和联系人归属仍未证明1:1。选择/提交弹窗及跨页批量UI待继续。

批量归属弹窗前置快照：列表跨页选择当前只有ID，因此新增customerOwnership.prepare及严格唯一1..200客户输入。Serializable事务复核操作者、整批私海客户read/assign交集，返回ID/原ownerId/ISO更新时间；任何一条不可访问则整批拒绝，不部分准备。实际SQL校验与原提交快照一致、混入不存在客户拒绝，真实密码HTTP准备200且含原更新时间。24项/403条断言、API类型通过，生成27routers/315procedures。日志 .scratch/customer-ownership-prepare-sql.log。尚未实现弹窗，不把快照接口当作UI完成；后续需在弹窗打开时固定快照、选择成员与共享项，并保持不确定提交的请求ID。

客户列表接入生产CustomerOwnerTransfer弹窗，提供TRANSFER/REASSIGN入口；打开时复制当前选中ID、实际prepare取固定归属/时间快照，目标成员真实分页搜索，三类资源独立勾选（缺share禁用）。提交创建UUID，失败后保留原请求/目标/共享/快照，锁定这些输入并提供原请求重试；处理中同步锁与父批量pending保护选择、关闭及其他批量操作，成功刷新客户/共享/设置并清除选择。使用共享UI，无useEffect或样式覆盖；应用类型及组件Biome通过。此为代码接通，浏览器、跨页快照冲突、永久冲突恢复与刷新后未决请求持久恢复尚未验收/完善，不宣称批量归属完成或OKKI行为1:1。

归属未决请求增加按用户ID隔离的localStorage记录，严格解析用户/UUID/模式/原快照/目标/共享，发送前保存，阻止用另一请求覆盖未决记录；重新打开弹窗恢复原请求及目标名称，成功仅按匹配UUID清除。列表组件以当前用户ID为key，账号切换重建内存状态。存储读取/写入失败显示错误并不发出新请求。单元1项/5条断言验证恢复、跨账号隔离、覆盖拒绝、其他UUID不得清除与匹配清除；应用类型与三个文件Biome通过。刷新后实际BSK恢复、空选择时恢复入口、永久冲突及多标签同步仍待完善，暂不宣称完整恢复。

刷新后的空选择恢复入口：CustomerOwnerTransfer移到列表始终挂载区域，不再依赖已选数量>0。空选择时仅显示“恢复未决归属”，先读取当前账号保存请求并恢复原快照/目标/共享；没有未决记录时显示说明，不调用prepare或发出提交。有选择时保留转移/重新分配按钮。切换账号key仍重建，成功后即使清除选择组件仍挂载。应用类型及新组件Biome通过，恢复单元1项/5断言继续通过。完整刷新BSK与永久冲突恢复仍待继续，不把静态检查当作浏览器完成。

永久冲突恢复：仅实际TRPC响应CONFLICT时清除匹配未决UUID、退出已尝试锁定、清空过期快照并保留客户ID供重新prepare；存储清理失败继续保留未决状态。网络/内部错误仍保留原请求重试。成功清除重载ID，避免空选择入口误用上次冲突客户。新增生产归属组件隔离浏览器夹具，提供25成员分页与三种可控结果（成功、冲突、已记录回执但响应内部错误）及请求/回执探针，database=none/providerSending=false；尚未启动或执行BSK验收。应用类型与三文件Biome通过，后续需实际验证刷新恢复同UUID和冲突重新准备。

BSK归属首轮发现两个实际问题：tRPC原生路由拒绝保留字apply，提交路由统一更名customerOwnership.transfer（内部服务仍apply）；此前Nest原始HTTP可运行不能证明客户端代理可调用。重新生成接口，实际NestHTTP及SQL24项/403断言继续通过。浏览器生产组件20成员按钮使弹窗超高，候选00点击报告不可见；改共享Select下拉显示成员并保留搜索/分页。类型检查修复下拉value为undefined及路由调用保持服务apply后通过。此次BSK xwlq已停止failed=[]，两次夹具服务均停止；尚未完成修正后的刷新恢复/原UUID/冲突浏览器验收，不把首轮失败标为通过。日志 .scratch/customer-ownership-transfer-http-sql.log。

腾讯BSK njrg实际生产组件：成员Select可选，独立订单共享勾选，提交锁定；模拟已有回执但响应内部错误保留原请求；导航同源/?empty后恢复原两客户/目标/共享，原请求重试成功。探针calls2、receipts1、sameRequest=true，证据 .scratch/customer-ownership-{selected,pending,unknown,restored,retry-pending}-njrg.txt及restored-probe-njrg.json。成功后再点恢复显示无未决记录，证明本地记录清除，但同时暴露旧快照/目标仍保留使确定可用；已清空成功及无未决入口的快照/目标，并重置成功共享项，防止新重复提交。修正后浏览器仍待重验，应用类型通过。会话停止failed=[]、服务64577已停止；模拟夹具不是业务数据库归属执行证明。永久冲突、分页搜索和权限撤销仍待浏览器覆盖。
腾讯BSK bium复验生产归属组件：25成员第二页可选择成员24；永久CONFLICT清空过期客户快照并禁用确定，重新加载恢复两客户快照；重新选择后以新UUID成功，探针calls2/receipts1/newRequest=true。成功清除选择后恢复入口显示无未决请求，客户快照0、目标占位、确定禁用，验证前轮重复提交问题修正。证据 .scratch/customer-ownership-{page2,conflict-pending,conflict,success-pending,cleared}-bium.txt及conflict-probe-bium.json。冲突时发现Select由undefined切换造成旧名称残留，现改为空字符串保持受控；此显示修正通过应用类型及Biome，但尚未重新浏览器验证。恢复单元1项/5断言通过。会话停止failed=[]，夹具服务23976停止；database=none/providerSending=false，不能作为业务库或跨角色OKKI验收证据。文件上传按用户决定沿用客户编辑权限，不新增独立上传权限。整体客户1:1目标仍未完成。
