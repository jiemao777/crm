# OKKI 客户跟进规则对照

状态：已取得只读界面证据，持久化配置及事件执行尚未实现，不是完成证明。

## 证据与入口

2026-10-09 腾讯BSK会话jswc，企业管理→销售管理→客户设置→客户跟进规则。客户模块另有个人客户设置，不能与企业管理公司级配置混为一体。会话中只打开第一段编辑模式，未改变勾选，未保存，点击取消后停止会话，stop确认stopped jswc且failed为空。

证据文件：.scratch/okki-customer-follow-rules-jswc-loaded.json、.scratch/okki-customer-follow-rules-jswc-edit.json。首次页面尚未加载时显示全部未选，加载后全部选中；仅以后者作为当前账号配置证据，不能把早期加载状态当默认值。

## 两套独立事件设置

第一段说明：发生以下行为会影响客户的“最近联系时间”，进而影响客户被自动移入公海的时间。全选与单项在查看模式禁用，编辑后可操作，显示取消与保存。

| 字段值 | 事件 |
|---|---|
| refer_follow_company | 获取公海/同事客户 |
| refer_send_mail | 发送邮件（客户+商机） |
| refer_receive_mail | 接收邮件（客户+商机） |
| refer_edm | 营销邮件（客户+商机） |
| refer_modified_data | 编辑客户 |
| refer_remark | 新建跟进（客户+商机） |
| refer_modified_quotation | 新建/编辑报价单 |
| refer_modified_order | 新建/编辑销售订单 |
| refer_upload_company_file | 上传客户文档 |
| refer_contact_send_message | 发送聊天消息 |
| refer_contact_receive_message | 接收聊天消息 |

聊天说明列TM、WhatsApp、FB Messenger、WhatsApp企业版、Instagram Messenger、企业微信。未证明本项目支持这些Provider，不能创建无执行能力的可用配置代替实现。

第二段说明：发生以下行为会影响客户的“最近跟进时间”，进而影响跟进客户类型的任务截止时间。独立全选与编辑按钮，当前账号四项均选中：

| 字段值 | 事件 |
|---|---|
| refer_follow_contact_send_message | 发送聊天消息 |
| refer_follow_send_mail | 发送邮件（客户+商机） |
| refer_follow_edm | 营销邮件（客户+商机） |
| refer_follow_remark | 新建跟进（客户+商机） |

当前选中状态不是新租户默认值证据。字段值来自可访问DOM控件value，未读取内部应用状态、cookie或接口。

## 实施要求与未验证边界

两套配置分别持久化、按现有公司级settings权限读取和管理，采用版本检查与审计；保存一套不能覆盖另一套。界面复用共享组件并保留查看、编辑、取消、全选、错误与刷新语义。

必须连接实际事件来源与可追溯时间事实，再让最近联系显示、NO_CONTACT回收候选与最近跟进/任务消费正确配置。不可仅增加勾选界面，也不能仅改前端可见活动查询；回收判断必须使用完整事实，避免不可见联系造成错误回收。源事件和记录范围仍要遵循现有访问控制。

待确认：设置修改是否追溯历史、空选项行为、邮件发送成功与发送尝试的区分、报价/订单编辑时间、商机转移后的客户关联、领取事件时间、任务截止时间重算、并发事件/设置修改、历史迁移及不同角色权限。未授权在OKKI保存或产生业务事件，本次只读证据不能证明这些行为。

同轮查看公海管理页未发现独立公海分组配置入口。这仅证明该页面缺少入口，不证明OKKI不存在公海分组或它与私海分组相同。公海列表与企业管理配置快照保存在.scratch/okki-public-groups-jswc-*.json，后续仍须核对相关实际界面。

## 共用配置合同实施

packages/db/src/customer-follow-rules.ts提供观察到的11个CONTACT及4个FOLLOW_UP事件标识、严格类型和中英文标签，轻量子路径导出不加载数据库客户端。API customer-follow-rules.contracts.ts采用section判别联合，版本必须为正32位整数，严格拒绝额外字段、未知事件、重复事件和另一套事件标识，单次输入仅能指定一套配置。

合同测试1项 / 40断言通过，API类型检查通过。当前合同尚未注册路由或连接持久化和事件执行，不能称配置已生效。允许空数组仅为合同表示能力，尚无默认值或业务解释；未来启用前仍须明确空选和历史事实处理，不根据当前账号全选推导新环境默认配置。没有迁移、业务保存或自动回收行为变化，整体目标active。

## 配置存储与服务实施

新增CustomerFollowRuleSettings模型及20261009203000_customer_follow_rule_settings迁移：CONTACT/FOLLOW_UP分别一行、各自事件数组和版本，修改者快照与时间。SQL约束合法section、正版本、非空修改者、数组无null与该套合法事件；API额外拒绝重复事件。未配置不创建默认行，service.read返回该套null。迁移尚未应用任何数据库。

CustomerFollowRulesService以Serializable事务读取最新成员及settings/read或manage/all权限，owner/admin沿用现有管理边界。save仅保存指定section，首次期望版本1，已有记录匹配版本后递增，事件按共用列表稳定排序；同事务记录customer_follow_rules.save审计。旧版本、并发/唯一冲突映射Conflict。暂无路由注册、界面或事件消费者，此时存储基础不能称规则已生效。

Prisma 7.9.1 validate/generate通过。合同与保存替身两测试45断言通过，证明分别保存、稳定顺序、互不覆盖、旧版本拒绝及审计计数；不是实际SQL、权限撤销或并发事务证明。全工作区check-types10任务成功，随后新增保存测试的API类型检查也通过。业务配置、默认事件和自动回收行为没有改变，整体目标active。

## 隔离数据库验证

20261009203000_customer_follow_rule_settings迁移已应用到127.0.0.1:55441/crm_access_control_20261006，现83项迁移。未连接业务数据库应用迁移。

新增customer-follow-rules.integration.spec.ts严格限制隔离地址：真实SQL建立临时普通成员及settings all授权，验证未配置为null、两套分别保存、联系版本递增不覆盖跟进规则、旧版本拒绝且审计不增加、撤销管理权限拒绝保存、撤销读取权限拒绝读取、停用账号拒绝修改。另测数据库CHECK拒绝将跟进事件存为联系事件。2项 / 14断言通过，.scratch/customer-follow-rules-sql.log。事务回滚后配置表0行、临时用户0行。

服务事务使用测试外层回滚客户端包装，不能据此证明自身Serializable并发事务或HTTP认证。路由、界面、真实事件写入、历史处理和回收/任务消费者仍未接入，业务规则尚未改变，整体目标active。

## 读取与保存接口注册

CompaniesModule已注册CustomerFollowRulesService，customerSettings路由增加followRuleSettings查询与saveFollowRuleSettings变更，继承AuthMiddleware并仅使用ctx.user.id；客户端不能指定操作者。输入采用section判别合同，服务仍在事务内核对最新授权。tRPC生成25 routers/296 procedures成功，API及app类型检查通过，两处变更文件Biome检查与导入整理完成。

未启动新的业务服务或修改真实配置。此时接口与持久化已接通，但设置界面、事实事件来源、配置消费者、历史迁移及回收/任务时间行为仍缺。读取/保存的HTTP认证端到端与自身事务竞态也未验证，不能宣布配置执行完成。整体目标active。

## 联系事件查询基础

新增customer-follow-contact-facts.ts，按CONTACT选项构造独立完整事实谓词：领取CLAIM、消息INBOUND/OUTBOUND、客户COMPANY_EDIT历史、客户及商机手工NOTE/CALL/EMAIL/MEETING跟进、新建/编辑报价和订单updatedAt。时间范围严格验证，空选返回不可命中谓词；重复事件合并，不混入全活动updatedAt。查询未依赖前端当前角色可见范围，尚未被任何回收或界面调用。

营销邮件、聊天收发、文档上传暂返回unsupported列表，不能吞掉不支持项后应用部分规则。领取谓词目前只含CLAIM，不含同事转移，邮件谓词目前只含直接关联客户线程，商机间接关联待补。跟进用createdAt、新建/编辑报价订单用updatedAt是当前映射基础，仍需OKKI实际行为证据和SQL范围验证。不是完整事实模型或1:1行为证明。

谓词测试1项 / 5断言通过，API类型检查通过。实际SQL、营销/聊天/上传事件来源、历史事实、配置消费者与FOLLOW_UP任务时间执行继续实施，整体目标active。

## 商机邮件关联补齐

联系邮件谓词现同时检查Company.emailThreads与Company.deals.emailThreads，INBOUND/OUTBOUND方向各自独立。实际SQL创建只有dealId、companyId为空的线程和INBOUND消息，验证客户收件查询命中、发件查询不命中、窗口外不命中、空配置不命中；既有配置SQL测试一并通过，2项 / 18断言，.scratch/customer-follow-mail-facts-sql.log。

单元预期映射初次产生direction:string类型错误，已修为字面量tuple，API类型检查通过。事务回滚后company/deal/emailThread/emailMessage/customerFollowRuleSettings/user均0行。未执行发信或Provider操作。MailBulkJob/MailSendJob存在，但不能直接用任务updatedAt代替真实营销发送时间；营销事实仍需明确接受结果和关联来源。其他事件来源、配置消费者、任务时间及完整1:1行为仍待完成，目标active。

## 回收候选接入配置

customerPoolRuleCandidates读取当前CONTACT行，无配置时保留原完整通信事实；有配置则严格解析版本和事件，使用customerConfiguredContactFacts替换未联系排除谓词。包含unsupported来源时在company.findMany之前抛明确Conflict，不忽略缺失项执行部分规则。客户范围、白名单、私海状态、游标与规则授权检查保留。

四份原有替身补未配置委托，原断言不变。全API单元558项 / 4058断言通过，.scratch/customer-follow-candidates-unit.log。随后新增专项测试证明收件方向与商机关联条件接入，切换未支持聊天来源后不新增客户读取；候选测试4项 / 30断言通过，API类型检查通过。此处尚无配置下的实际回收SQL及设置并发变化证明；缺失来源会使配置规则不能运行，是明确的未完成状态，并非完整1:1能力。配置界面、来源补齐、最近联系显示和FOLLOW_UP任务时间仍待完成，目标active。

## 配置回收候选实际SQL

同一隔离SQL用例增加实际NO_CONTACT规则和settings/manage all、company/read own授权。近期仅商机收件的旧客户，在CONTACT选择收件时排除；改选发件时进入候选；当前成员加入白名单后候选为空；加入未接入聊天来源后抛Conflict。另有旧的无主私海客户，始终不出现在自己的范围候选中。没有执行release或调用Provider。

初次测试缺少CustomerPoolRule必需enabled/createdById及误加白名单addedById而失败，按实际schema修正后2项 / 22断言通过，.scratch/customer-follow-candidates-sql.log，API类型检查通过。回滚后company/customerPoolRule/customerPoolWhitelist/customerFollowRuleSettings/user均0行。此证明真实候选查询受配置、方向、白名单与范围影响，不证明实际回收事务、并发配置变更或端到端部署；整体目标active。

## 营销发送事实关联验证

refer_edm新增客户或商机线程→草稿→bulkId群发任务以及草稿ACCEPTED发送尝试的谓词，使用finishedAt窗口，不使用任务updatedAt。实际SQL创建草稿、群发作业和发送尝试：ACCEPTED且窗口内命中，UNKNOWN不命中，ACCEPTED窗口外不命中；2测试 / 25断言通过，.scratch/customer-follow-marketing-sql.log。没有发送邮件，Provider未调用。

营销事件仍加入unsupported列表，回收候选仍拒绝执行带该选项的配置。原因是当前谓词仅覆盖已有线程关联草稿，尚未补archivedThreadId/evidenceMessageId及邮件归档、无线程群发、部分接受关联、后续草稿解绑或清理后的持久事实。不得将部分来源查询称为完整营销规则，更不能启用后错误回收漏计客户。全工作区类型检查10任务成功；后续新增SQL测试需API复核。整体目标active。

## 文档上传事实接入

核对现有persistUploadedCustomerDocument，文件接收成功后该函数直接create READY元数据，createdAt为本次提交记录时间，无PENDING→READY生产转换路径。因此当前上传事实使用不可变createdAt，而非后续重命名/删除会变化的updatedAt，查询READY/DELETING/DELETED元数据；PENDING不计入。记录仍关联客户时，后续删除不抹去已完成上传事实。这是当前项目历史处理选择，尚未证明OKKI同样处理。

实际SQL验证PENDING不命中、READY命中、DELETED仍命中、窗口外不命中；连同既有配置和事实测试3项 / 34断言通过，.scratch/customer-follow-upload-sql.log。API类型检查通过，回滚后customerDocument/company/user均0行。该事件已从unsupported移除并可参与候选计算。若将来引入延迟PENDING转READY流程，必须记录独立完成时间，不可直接沿用本轮createdAt假设。

外部上传接口/界面与授权仍未完成，不能用事实查询声称用户能够上传；历史元数据删除、实际文件上传到候选链路、完整回收SQL和OKKI行为仍需验收。其他事件来源、FOLLOW_UP任务时间及完整客户复刻继续进行，目标active。

## 独立最近跟进事实查询

核对ActivitiesService与合同：现有Activity TASK只具有手动dueAt，没有跟进客户任务类型、联系配置绑定或截止时间自动重算。不能擅自对全部手动任务重算截止时间。

新增customerConfiguredFollowUpFacts，将独立FOLLOW_UP标识映射到发送邮件、营销、手工跟进与聊天发送来源，保留该套unsupported标识，不将接收邮件混入最近跟进。SQL验证仅收件时发送跟进不命中，TASK不是新建跟进，NOTE命中；单元验证方向、商机关联、空配置与缺失来源身份。两份测试3项 / 36断言通过，.scratch/customer-follow-up-facts-sql.log，API类型检查通过；回滚后activity/company/user均0行。

该函数尚未用于最近跟进显示或任务执行，营销和聊天缺失仍保留，客户跟进任务模型与OKKI实际截止时间行为还需补证和实施。不能称FOLLOW_UP配置已执行。整体目标active。

