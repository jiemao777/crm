# OKKI 联系人昵称对齐

目标仍为完整客户及邮件功能、配置、界面、权限对齐；本文件记录其中联系人昵称的实施状态，不缩减整体范围。

## 源站证据

同一客户6联系人逐邮箱只读查重，4个联系人姓名与卡片标题一致，2个显示姓名占位符，6个邮箱均准确返回。两个已有编辑器的表单标签均为昵称、邮箱、社交平台、联系电话，邮箱标记required。昵称有值样本的卡片标题与昵称逐字一致；昵称为空样本的卡片标题有回退内容，查重姓名为空值占位符。证据位于.scratch/okki-named-contact-fields-readonly.json、okki-contact-name-inputs-readonly.json及okki-visible-contact-pairs-readonly.json。所有编辑器原生取消，无源站保存或权限变更。新建时空昵称提交、其他来源、其他角色尚未实测，不能据上述样本推断全站只有昵称而不存在姓名。

## 已实施的数据基础

Contact新增独立可空nickname字段，迁移20261012220000_contact_nickname只增加TEXT列，不回填或修改firstName/lastName。contactDisplayName纯函数对undefined/null昵称沿用旧姓名；明确空字符串昵称返回空，有值昵称去除首尾空格后显示。NULL兼容旧记录是本项目迁移规则，不宣称为OKKI旧数据语义。

纯函数2项6断言通过，独立SQL用例验证旧记录新增字段NULL、昵称有值及空字符串均保持原姓/名完整，查重回归合计4项98断言通过。拥有随机测试库crm_main_products_test_f108a8125f014fa885a242b667383c69删除核验成功，时间2026-10-11T08:31:10.142Z。迁移只在此拥有库执行，测试wrapper创建临时库后应用新列。Biome4文件及本地Prisma validate通过。第一次Prisma CLI错误使用不存在的根node_modules/prisma路径，改用packages/db/node_modules/.bin/prisma.exe后验证通过。

## 待实施及验收

- 创建/编辑合同及服务保存独立昵称，允许明确清空，写入客户历史，保持授权/重复检查/串行化冲突处理。
- 客户联系人表单的昵称及邮件联系人的无姓名创建规则，实际保存/取消/错误保留草稿及权限复验。
- 列表、卡片和查重接口选择/搜索/投影及界面显示独立昵称，旧NULL姓名兼容与空昵称占位不得混淆。
- Prisma客户端生成、真实HTTP/浏览器、迁移数据保全演练、仅独立工作库部署及完整构建发布。
- 其余导入/Agent/邮件关联来源应保留真实姓名与昵称，不用显示占位作为真实姓名写入。

当前基础函数未接入生产显示，Prisma客户端尚未重新生成，API合同/服务未接入，当前运行数据库和前端未变。基础测试不证明联系人功能已可用或整体1:1完成，目标继续active。

## 2026-10-11 API昵称保存、查询与历史接入

创建/更新合同新增可选nullable昵称，trim及最长200；undefined不改昵称、空字符串明确清空、null恢复旧姓名兼容。ContactsService创建/更新独立nickname，不改firstName/lastName，创建返回昵称；昵称变更才追加CONTACT_EDIT历史，同值不追加，按现有事务内权限/客户生命周期及重复检查处理。创建firstName仍必填，此不是无姓名邮箱联系人的完整创建实现。

新增20261012221000_contact_edit_history迁移扩展枚举，并在事务内更新contact_kind_check，保持公司历史contactId必须为空、联系人创建/编辑历史contactId必须非空。首轮存储试验因旧约束拒绝CONTACT_EDIT回滚，修补约束后新库复验通过。历史输入仅允许昵称编辑快照，timeline仅向有该联系人读取权的成员返回，私海/公海历史界面补齐昵称标签。公海创建记录仍只查询CONTACT_CREATE，未扩大其历史类型范围。

查重查询/投影选取nickname，有值或明确清空时联系人名称搜索以昵称为准；NULL兼容旧姓/名，昵称分词查询与投影一致。共享contactName及查重单元格接入显示函数。其余列表/选项API尚未全部选择nickname，完整联系人卡片及表单接入仍待完成，不能把此部分接入当全界面一致。

拥有SQL查重4项101断言通过；创建/更新实际服务回归先198，新增真实timeline读取撤权后1项200断言通过，验证清空与恢复不改姓名、重复清空历史只1条、撤去contact.read后创建/编辑历史均隐藏。最终拥有库crm_main_products_test_83db5f1e225e4462b043e8c8e9f64b9d删除核验，时间2026-10-11T08:38:48.180Z；查重拥有库818fed8fdd5f459ca0c48058855b495b清理核验。合同/历史/显示单元7项47断言通过。API/App类型通过，Prisma客户端及32路由380过程生成。Biome修正格式，既有大集成文件的无关非空断言警告保留。

初次创建服务回归的拥有库缺customerArchivedAt列，在创建公司前失败；wrapper改为各模式应用该现有迁移，保持约束，不通过跳过真实服务解决。其后发现CONTACT_EDIT数据库旧约束并修补如上。未连接或修改原业务数据库。

两项新迁移目前仅在拥有临时库执行，独立工作库尚未部署；运行前端仍为.next-schedule-permission-recheck-20261011，运行API未重启。重新生成客户端不等于发布，不应在完成工作库迁移前重启加载新API。新建/编辑表单、真实HTTP、浏览器、完整迁移数据保全与构建发布以及其他完整目标继续未完成。

## 2026-10-11 创建/编辑表单及读取入口接入

创建表单增加独立可选昵称，未触碰昵称时不传值、明确清空传空字符串；保存成功复位昵称。名不再强制填写，名为空时邮箱必填，创建按钮同步接受邮箱输入；浏览器原生email验证与API邮箱格式检查保留。API创建默认空firstName，拒绝姓名与邮箱同时为空，昵称本身不替代无姓名联系人的有效邮箱要求。有姓名旧流程仍可无邮箱，是明确保留的兼容规则，尚不证明OKKI所有来源均同样允许。创建成功提示使用昵称显示值，空值时回退本次邮箱，不显示虚构姓名。

详情新增按现有记录update权限控制的昵称InlineField，支持明确空字符串保存；名/姓仍独立保留。联系人列表/byId、公司列表主联系人及公司详情主联系人/联系人列表均选择nickname；联系人表格、客户详情摘要及联系人页签统一显示昵称，明确空昵称显示破折号。联系人标题空时使用模块标题保持可访问性，未假称为OKKI样本的四字符卡片回退文案。列表搜索增加昵称，其原姓名/邮箱搜索兼容保留；全部列表/选项、其他来源及完整排序尚需继续审查。

合同2项16断言通过：省略名字且邮箱有效可解析、昵称不能替代有效邮箱、无效邮箱拒绝。真实隔离服务创建空名/空昵称/有效邮箱，数据库保持姓名空值与邮箱，byId读回nickname为空；完整回归1项202断言通过，拥有库crm_main_products_test_c0715cb116bf426aadb52984a93337ae删除核验，时间2026-10-11T08:43:24.379Z。第一次byId新增验收发现测试夹具AgentQueueService没有isQueued，保留生产行为并补只返回false的测试stub后新拥有库复验通过，不是真实Agent任务执行证据。

API及App类型通过，32路由380过程重新生成，相关Biome通过并保留原文件无关的未用导入/非空断言警告。App最后修改后的类型检查另行复验。本批无迁移部署/服务重启/完整构建发布；生产组件浏览器新建及昵称保存/清空、真实登录HTTP、迁移保全和完整目标继续未完成。

## 2026-10-11 真实登录ContactsRouter昵称HTTP验收

扩展现有拥有随机库Better Auth/Nest/tRPC场景，注册实际ContactsRouter与ContactsService。使用真实密码Cookie，仅AgentTriggerService.contactCreated为空stub，不启动真实Agent任务；显式关联测试客户，不调用邮箱推断客户目录。

未登录创建401、无姓名无邮箱创建400。有现有company.update own与contact.create/update own授权后，通过实际HTTP创建省略firstName且有效邮箱、昵称含首尾空格的联系人，返回firstname空字符串及去空格昵称。按昵称查询返回此联系人及昵称；HTTP清空两次均200、数据库nickname空字符串，CONTACT_EDIT历史仅1；清空后昵称查询total0。撤去contact.update后旧Cookie提交昵称403，数据库仍空字符串，不扩大授权。finally精确删除测试联系人及历史并恢复测试角色，原有权限/偏好/注销旧Cookie回归保留。

首次HTTP创建404源于测试角色没有已有的company.update授权，assertCompanyAccess按writeScopes.Company拒绝；核对源码后只补测试角色授权，未放宽生产规则。新干净库复验先64断言通过；加强响应内容及清空后搜索校验后1项66断言通过。拥有库删除核验见customer-duplicate-search-http-integration-result.json，Biome及API类型检查通过。此是真实登录/Router/SQL，不是浏览器提交或工作库发布；生产组件浏览器、迁移保全/部署与完整目标继续未完成。

## 2026-10-11 独立工作库迁移与构建发布

从独立工作库制作自定义格式备份，恢复到随机拥有库，演练昵称及CONTACT_EDIT两项迁移；143张原有表按原字段内容核对一致，结构与Prisma schema一致，拥有临时库删除核验通过。证据contact-nickname-rehearsal-result.json保留备份、schema及两项迁移哈希。原公司数据库未作为写入目标。

完整构建通过，1231个源文件构建期间无变化，目录.next-contact-nickname-20261011，BUILD_ID OpBZWijM7Ugu7JpHXJl6B。停止核验过的旧监督进程后，仅对独立工作库部署两项待执行迁移；143张原表数据保持一致，无新增表，昵称列可空TEXT，结构差异为零。更新两份独立运行配置并启动监督进程44448。

启动初期API和Agent依次尚未监听，保留同一监督进程等待启动，未反复重启。2026-10-11T08:54:12.851Z健康检查通过：API正常、Agent就绪、登录页200；OKKI Test的客户、联系人、邮件及任务数量均0，独立工作流历史为空，对外邮件关闭。见isolated-runtime-verification.json及contact-nickname-migration-deployment.json。生产界面昵称提交/清空的浏览器验收、其他来源与排序及全部剩余目标仍未完成，不能据发布标为1:1完成。

## 2026-10-11 已部署创建表单原生浏览器校验

腾讯BSK Chrome会话this实际进入localhost:3200/okki-test/contacts，显示OKKI Test且登录有效。打开真实新建表单并操作原生输入：昵称maxLength200，名非必填，空名时邮箱必填；仅填昵称按钮仍禁用，无效邮箱点击提交由浏览器validity拦截并保留表单，有效邮箱且无名时按钮可用。本次未提交有效创建，不能作为昵称持久化或权限撤销浏览器证据。

首次脚本将取消后重新打开应清空当作未经证实的假设，验收失败。检查现有组件确认只有成功创建时复位，关闭仅清除查重确认状态；这是既有草稿保留行为，尚未比对OKKI取消语义，因此没有据此修改生产行为。脚本改为记录实际草稿保留并重新干净导航复验，通过后再导航清除未保存草稿。见contact-nickname-form-browser-result.json，sourceCancelParityUnverified=true。会话停止failed为空；健康检查2026-10-11T08:56:22.309Z通过，客户/联系人/邮件/任务均0，未产生业务数据。

昵称创建/清空/改名持久化已有真实HTTP与SQL证据，生产组件浏览器实际保存、其他选项及完整排序仍待验证，完整目标继续保持未完成。

## 2026-10-11 快速搜索与同公司联系人昵称传播

排查发现SearchService.quick尚未选择/匹配nickname，ContactsService.relationship的同公司联系人及删除返回显示名仍拼接旧姓名。接入共享contactDisplayName：快速搜索增加昵称匹配并按共享函数显示；同公司联系人选择nickname并统一显示，删除结果及抑制记录说明使用同一显示名。保留已有作用域过滤及权限，不改变姓名数据、抑制规则、真实邮件或Agent行为。

实际拥有SQL集成新增快速搜索昵称命中、清空后原昵称无结果、明确空昵称不恢复旧姓名、NULL旧数据回退，以及同公司联系人昵称/空昵称两场景。完整回归1项208断言通过，拥有库crm_main_products_test_6af1af46b302433da96532228ef2c04d删除核验，时间2026-10-11T08:58:33.108Z；API类型检查通过。保留快速搜索旧姓名匹配和旧排序作为当前兼容行为，其OKKI全局搜索一致性尚未独立验证；邮件列表、导出、活动及其他来源仍有旧姓名选择/拼接，需要后续逐项核对，不能据本批宣称全部传播完成。

停止核验旧监督进程44448及其5个子进程，启动3404加载新版API，前端构建目录仍.next-contact-nickname-20261011；无新增数据库迁移。服务健康结果另见最新isolated-runtime-verification.json。

## 2026-10-11 客户导出昵称与CSV转义

客户导出服务的联系人Map类型及授权后查询增加nickname，主要联系人名称统一使用contactDisplayName，旧NULL昵称继续显示姓名，明确空昵称导出空单元格，非空昵称导出昵称。company.read/export及contact.read/export权限交集、拒绝时不新增成功审计、CSV转义路径保持原有规则，未扩权。

拥有SQL回归完整1项51断言通过：保留旧Alice Test预期，增加Export alias精确CSV、空昵称精确CSV、=SUM(1,2)前置单引号防公式执行的精确CSV，并核对姓名Alice/Test未变化。新增3次成功导出对应审计由原+1调整为+4；随后撤去联系人所属权限仍拒绝且不加审计。拥有库crm_main_products_test_bf7d5e8ba6c540c18de3ccea511926f0删除核验，时间2026-10-11T09:00:33.053Z。API类型检查及相关Biome通过。本证据覆盖实际CSV渲染与SQL权限，不是浏览器下载、异步导出产物或OKKI真实导出样本的逐字比对。

停止旧监督进程3404及5个子进程，启动42548加载新版后端，无新增迁移，前端仍.next-contact-nickname-20261011。邮件列表、活动、关联入口及昵称保存浏览器验收等仍待完成，完整目标保持未完成。

## 2026-10-11 邮件列表关联联系人昵称

mail-list的联系人关系查询选择nickname，线程列表contact.name使用共享contactDisplayName。没有修改mailListScope、readableMailMessages、mailboxAccountCopies、个人状态或代发/附件授权规则；本批没有新建角色、扩权、对外邮件或生产业务数据。

真实拥有SQL mail-center回归8项47断言通过，新增联系到已有测试联系人后旧NULL姓名Mail Recipient、昵称Mail alias、明确空昵称空字符串及存储姓名未改变四项，finally复位原关系和nickname，再执行原过滤/回收箱/草稿/失败重试等回归。SMTP及提取为测试stub，不是真实发件或OKKI跨角色证据。拥有库crm_main_products_test_7a854e282ff144da8903cfb9a82d006f删除核验，2026-10-11T09:02:28.235Z。复制附件授权单元5项9断言通过，包括旧附件撤去下载权后拒绝、原字节丢失拒绝、来源重查；此为mock单元，不替代真实共享/代发跨角色SQL/浏览器。

API类型及Biome通过，停止旧监督42548及5个子进程，启动114212加载新版API，无新增迁移，前端目录不变。客户导出、搜索、同公司联系人及邮件列表已接入；联系人建议/邮件详情/活动等尚待核对，完整目标仍未完成。

## 2026-10-11 写信联系人建议昵称

ConversationService.recipientSuggestions的联系人过滤增加nickname，查询选择nickname，以共享显示函数给建议name；邮箱标准化、去重、来源优先顺序、可读邮件历史过滤、排除bcc及原响应结构保持原有路径。明确空昵称返回name=null，不拼回旧姓名；按原邮箱仍能找到联系人，昵称不会改变邮箱地址。旧NULL数据继续返回姓名。

真实拥有SQL mail-center回归8项51断言通过，新增旧NULL姓名建议、按Mail alias昵称搜索得到原recipientEmail及source=contact、清空昵称后原昵称搜索无结果、按邮箱仍返回原地址和name=null。复用原列表、草稿及模拟SMTP重试测试，无真实发送或Agent执行；拥有库crm_main_products_test_ffb5e0d62ec54b79a710bacae4fdd89a删除核验，2026-10-11T09:04:15.492Z。API类型及相关Biome通过。

停止114212及其5个子进程，启动47184加载新版API，无新增迁移或前端结构变化。此证明实际服务/SQL的建议结果，不证明写信界面选中建议后的最终发送行为，也不替代OKKI联系人建议的跨角色实测。昵称保存浏览器、活动/邮件详情传播以及完整目标继续未完成。

## 2026-10-11 昵称真实部署页面修改/清空持久化

腾讯BSK Chrome会话wlik进入真实部署联系人详情，使用独立工作库唯一随机拥有客户/联系人；原工作库客户、联系人、邮件、任务均0后才原始SQL建立夹具，不经过Agent/真实邮箱。固定昵称初值与保留姓名Owned legacy/Browser及example.test邮箱，仅对该随机ID操作。

实际原生点击概览昵称字段，输入带首尾空格的Owned changed nickname，Enter提交；SQL核对trim后的nickname、原姓名和邮箱未变、CONTACT_EDIT历史1条。真实导航刷新后标题仍为该昵称；再次打开昵称字段清空并Enter，SQL空字符串且历史2条、原姓名未变。真实导航刷新后详情标题联系人，不显示旧昵称或旧姓名。见contact-nickname-persistence-browser-result.json，覆盖当前管理员的真实组件/HTTP/SQL，不是内存fixture；未覆盖创建和撤权角色浏览器。

离开详情后按拥有ID精确删除两条历史、联系人及客户，清理证据contact-nickname-browser-cleanup.json验证全库company/contact/agentTask/emailMessage均0；BSK停止failed为空。2026-10-11T09:07:20.477Z工作区健康检查API正常、Agent就绪、独立工作流历史仍空、对外邮件关闭。没有原公司数据库写入或对OKKI源账号写入。完整目标继续未完成，昵称创建与撤权浏览器、其他关联入口仍待补齐。

## 2026-10-11 客户列表及邮件详情关联昵称接入

排查发现客户列表主要联系人单元格在API已返回nickname后仍拼接旧名/姓，改用共享contactDisplayName，明确空昵称显示现有EmptyCellValue。邮件thread详情查询增加nickname，mailbox联系人菜单及跳转按钮统一共享显示函数；空昵称使用查看联系人通用按钮文案，客户资料面板使用联系人通用标题，避免替换成旧姓名或另一发件人名称。实际收件邮箱、readableMailThreads/messages授权和代发处理路径未变。

真实拥有SQL mail-center完整8项53断言通过，在既有列表及建议昵称场景新增conversation.thread的非空nickname和明确空nickname返回断言，原姓名未变化；拥有库crm_main_products_test_af7b83ec6b894b22b950688db9734a7c删除核验，2026-10-11T09:08:36.532Z。API/App类型及相关Biome通过，生成32路由380过程。此为详情实际服务/SQL和类型证据，当前新增客户表格/邮件详情视觉浏览器场景未验收。

动态、公开客户联系人、询盘及其他关联入口仍需继续；不能把联系人已包含nickname的API形状当作所有调用方已正确使用。完整目标未完成。

本批完整构建通过，1231个源文件构建期间无变化，目录.next-contact-linked-nickname-20261011，BUILD_ID 5Z4GNpoLdnjya0zTwIA2V。停止47184及5个子进程，两份独立配置切换新目录，启动120260。2026-10-11T09:10:45.820Z健康检查通过，工作区四类业务数据均0，API/Agent正常，登录200，对外邮件关闭。无新迁移或原公司数据库写入；新增显示浏览器及完整剩余目标仍未完成。

## 2026-10-11 客户列表主要联系人实际浏览器验收

腾讯BSK Chrome会话uhmu，独立空工作库按随机拥有ID建立一对客户/联系人并设为主要联系人，无API创建或Agent触发。真实部署客户表格从可见thead识别主要联系人列，唯一行该单元格显示Owned initial nickname；不以整页文本碰巧出现昵称代替单元格验证。

通过真实联系人详情再次修改昵称、刷新持久化并清空，返回客户列表真实导航刷新，主要联系人单元格为破折号，而非原姓名。见company-primary-nickname-browser-result.json及更新的contact-nickname-persistence-browser-result.json。本次覆盖客户列表这一列，不证明公开客户、活动、询盘等所有入口。

按拥有客户/联系人ID精确清理及删除测试编辑历史，primaryContact关系按现有SetNull处理，清理证据确认全库四类业务数据均0。BSK停止failed为空；2026-10-11T09:12:02.858Z健康检查API/Agent正常、登录200、独立工作流历史为空、对外邮件关闭。原公司未写入，完整目标未完成。

## 2026-10-11 动态时间线联系人昵称

ActivitiesService.entrySelect增加联系人nickname，timeline-entry联系人RecordLink使用共享contactDisplayName；明确空昵称显示通用联系人文案，保持可点击链接及记录ID，不拼回旧名/姓。ordinaryActivityPoolBoundary、readableMailActivities、锚点及分页/过滤规则未变，未增加权限。

在拥有SQL mail-center场景实际调用ActivitiesService.timeline，验证已有联系人关联动态读取非空nickname和明确空nickname两场景。完整8项55断言通过，拥有库crm_main_products_test_b75f1d28fd834011b139afcc989dfb4b删除核验，2026-10-11T09:13:02.048Z。相关Biome通过，32路由380过程重新生成。本批实际服务读取证据不代表动态浏览器显示或OKKI跨角色一致性，完整目标仍未完成。

本批API/App类型通过，完整构建目录.next-contact-timeline-nickname-20261011，BUILD_ID S5rj0VdiN_7yaXUmPkCz3，1231源文件构建期间无变化。停止120260及5个子进程，启动108524。初次Agent端口尚未监听，核验同一进程存活及随后监听日志后复查通过，未重复重启。2026-10-11T09:14:50.321Z API/Agent正常、登录200、四类业务数据均0、独立工作流历史空、对外邮件关闭；无新迁移或原公司数据写入。动态浏览器、其他关联入口及完整目标仍未完成。

## 2026-10-11 动态时间线真实浏览器昵称验收

腾讯BSK Chrome会话xkof，在独立空工作库建立随机拥有客户、联系人及一条NOTE备注。实际客户详情动态标签读取具体备注li内部的button文案，初始联系人链接为Owned initial nickname；原生点击链接可进入联系人，再实际修改/清空昵称、刷新持久化。返回客户详情真实导航刷新后，该备注内部button为联系人通用文案，不出现旧昵称或姓名，再点击仍打开联系人详情。见timeline-contact-nickname-browser-result.json，覆盖真实组件/接口/SQL及链接导航，不是mock或整页文本假阳性，跨角色仍未覆盖。

精确拥有ID删除NOTE、测试编辑历史、联系人及客户。会话停止failed为空。健康检查新增activity全表计数，2026-10-11T09:16:45.710Z客户、联系人、邮件、任务、动态均0，API/Agent正常、登录200、独立工作流历史空，对外邮件关闭。未写原公司或OKKI源账号。昵称创建/撤权浏览器及其他关联入口、全部剩余目标仍未完成。

## 2026-10-11 公开客户联系人及主要联系人昵称

CustomerPoolRouter.contacts授权后的联系人选择增加nickname，公开客户列表授权后的主联系人查询及响应也增加nickname；前端CustomerPoolContacts表格与compact摘要、customer-pool-table主联系人均使用共享contactDisplayName。空昵称表格为破折号，摘要通用联系人标题。保持customer_pool.read all、contact.read all、showContactsInPool、明确PUBLIC公司约束以及原分页/旧姓名排序；未放宽访问范围。

公海联系人与公海列表mock权限单元2项186断言通过，包括授权后昵称返回，缺联系人读取/公海读取/显式配置及移出公海的限制。本证据是mock单元，不是实际SQL或浏览器跨角色。首次API类型检查发现公海列表测试夹具未包括新增响应nickname字段，补相同字段/预期后重查；未通过省略接口字段绕过。App类型检查通过；构建.next-contact-pool-nickname-20261011通过，BUILD_ID tifzEY6bZyQ9Iu1UllP1A，1231源文件期间无变化。真实SQL与公海浏览器、完整排序一致性及全部剩余目标待验证，完整目标仍未完成。

修复夹具后API类型检查通过。停止108524及5个子进程，独立两份配置切换新构建目录，启动78072。初次Agent尚未监听，核验同一监督进程存活及监听日志后复查，未重复重启；结果见最新isolated-runtime-verification.json。无新增迁移或原公司数据写入，公海实际SQL/浏览器仍待补证。

## 2026-10-11 公海联系人昵称实际SQL与访问限制

扩展拥有随机库customer-duplicate-search集成，实例化实际CustomerPoolRouter，使用真实公海客户/联系人、现有成员角色和显式showContactsInPool设置。contacts实际读取Public alias及明确空nickname，存储firstName仍Pool Contact；关闭显示设置返回visible=false；将contact.read由all降为own但保留公海读取all，返回visible=false且rows为空；恢复权限后将客户移至PRIVATE，请求拒绝已移出公海。finally恢复测试角色、客户状态、昵称和显示设置，原查重权限/投影/偏好回归保持。

完整4项107断言通过；拥有库crm_main_products_test_403dfec6eb8b4deb8d316e8c8dcd87a6删除核验，时间2026-10-11T09:21:41.713Z。相关Biome通过。本证据是实际Router/SQL权限与响应，不是浏览器缓存撤权或公海列表主联系人逐格显示；这些仍待验收。仅测试文件修改，没有新部署/重启/工作库数据写入。2026-10-11T09:22:04.689Z运行健康及五类业务数据0通过。完整目标继续未完成。

## 2026-10-11 公海列表和联系人摘要真实浏览器验收

腾讯BSK Chrome会话ixjx，独立工作区临时随机拥有客户置PUBLIC、owner清空、主要联系人关联保持。首次seed检查发现现有showContactsInPool未开启，在写夹具前退出；使用专用设置工具保存原完整行，事务临时开启，并在清理时FOR UPDATE核对当前完整行与测试应用后快照一致才恢复，防止覆盖期间其他变更。恢复后完整行与原快照一致（原不存在时删除测试创建行），见pool-browser-display-setting-restored.json。

实际公海列表按可见thead识别主要联系人列，唯一行显示Owned initial nickname；详情compact摘要heading显示该昵称。仅在拥有公共联系人夹具中原始SQL将nickname清空（不是通过越权公共编辑），分别真实导航刷新列表与详情，列表主要联系人单元格破折号、详情摘要通用联系人标题，均未回退原姓名。见pool-nickname-browser-result.json。此为当前管理员真实页面渲染，不是公开编辑权限、无权限浏览器撤权、未使用的非compact联系人表格或OKKI逐字行为证明。

按拥有ID精确删除客户/联系人并恢复原显示设置，会话停止failed为空。2026-10-11T09:25:03.939Z健康检查API/Agent正常、登录200，客户/联系人/邮件/任务/动态均0，独立工作流历史为空，对外邮件关闭。没有原公司或OKKI源账号写入，完整目标仍未完成。

## 2026-10-11 询盘联系人昵称传播

DealsService.byId关联联系人选择nickname；deal-sheet的联系人头像名及名称单元格改共享contactDisplayName，明确空昵称用现有空值组件。MailInquiry创建/关联询盘说明增加可选nickname，昵称优先，空昵称使用通用联系人文案；原firstName可空类型兼容保留，实际联系人ID、邮箱及询盘关联未变化。没有修改权限、询盘创建/关联决策或真实发送。

拥有SQL mail-center场景增加一条专用询盘关联已有联系人，实际DealsService.byId核对非空nickname及明确空nickname。finally精确删除测试询盘，其他列表/建议/动态/草稿回归保持。完整8项57断言通过，拥有库crm_main_products_test_d022ddbda4d54c868f0c96579be3d82a删除核验，2026-10-11T09:26:33.294Z；相关Biome通过，32路由380过程重新生成。此是实际详情服务/SQL，不是浏览器询盘表格或OKKI对应页面证据；剩余浏览器/权限及完整目标继续未完成。

本批首次API类型失败因测试recipient.companyId可空，增加夹具必须有公司的明确断言；App类型及首次构建失败因mail-quotation.browser-server测试联系人缺新增nickname，补NULL旧数据字段。未修改生产约束绕过检查。修复后API/App类型通过，完整构建.next-contact-inquiry-nickname-recheck-20261011通过，BUILD_ID -IzvyzoAqNhFQasUaPm88，1231源文件无变化。停止78072及5个子进程，独立两份配置切新目录并启动62492。无新增迁移，浏览器询盘昵称显示及完整目标仍待验证。

## 2026-10-11 询盘联系人列表真实浏览器验收

腾讯BSK Chrome会话jbmy，独立空工作库按随机拥有ID建立客户、联系人及询盘/DealContact Buyer关联。实际询盘详情点击联系人1页签，按该表格姓名单元格中可见span.truncate读取姓名，初值Owned initial nickname，角色Buyer、邮箱保持原值；原生点击联系人进入实际详情，修改/刷新/清空昵称后回询盘真实导航刷新，再点击联系人页签，姓名为破折号，Buyer和邮箱均未变。点击该空值仍打开联系人详情。见inquiry-contact-nickname-browser-result.json，未覆盖邮件关联询盘弹窗或撤权角色。

首次验收脚本语法缺少模板字符串闭合符，在浏览器操作前失败；修复后DOM检查又发现BSK映射的button是可点击单元格，不是真实DOM button，按可见DOM改读姓名span后复验通过，没有改生产组件迎合测试。

按拥有ID精确删除询盘（DealContact级联）、测试历史、联系人及客户。会话停止failed为空。健康检查新增deal计数，2026-10-11T09:31:43.947Z客户、联系人、邮件、任务、动态、询盘均0，API/Agent正常、登录200、独立工作流历史空，对外邮件关闭。未写原公司或OKKI源账号。完整剩余目标仍未完成。
