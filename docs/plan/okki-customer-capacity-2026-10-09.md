# 客户持有上限

腾讯 BSK 只读会话 jvsj 核对企业管理 → 销售管理 → 客户设置 → 客户上限。加载完成后当前页面展示自动化建档超额的四种策略：保留原跟进人、指定成员（指定账号不受容量限制）、进入公海、不创建。当前配置选择保留原跟进人，不据此推断其他账号默认配置。编辑草稿已取消。

按成员设置显示实际占用额度及客户上限。选中成员后“编辑”弹窗提供“不限”和“客户上限”，不限为当前值；选择上限后输入框可编辑且初值为 0，确定按钮仍可用。本次只读取及切换本地草稿，未确认保存，所以零值保存语义仍需补证。弹窗取消，会话停止 failed=[]，无真实配置或归属修改。证据 .scratch/okki-capacity-loaded-jvsj.txt、.scratch/okki-capacity-edit-jvsj.txt、.scratch/okki-capacity-member-bounded-jvsj.txt。

持有上限与公海领取周期上限独立。本项目新增 CustomerCapacitySettings、CustomerCapacityLimit，严格输入、版本更新、成员验证、同事务审计及 settings.read/manage 全公司授权。成员列表显示实际私海归属计数、可空数量和版本。无持有上限配置时保持不限；没有初始化业务规则。数量 0 当前实现为禁止新增占用，null 为不限，属于尚待 OKKI 保存行为确认的实现语义。

共享 assertCustomerCapacityAvailable 在数据库事务内读取限额，以私海归属的完整计数检查增量；不以请求者可见客户子集低估占用。公海领取、手工新建及普通客户归属变更已接入，使用 Serializable 隔离；不增加占用的客户编辑不阻止。领取请求回执重放在检查前处理，已成功请求不会因后来额度已满而失去回执。

迁移 20261010010000_customer_capacity 仅应用于 127.0.0.1:55441/crm_access_control_20261006，当前共 88 项迁移。真实 SQL 18 项、229 条断言通过，验证零额度拒绝、既有客户编辑、归属修改拒绝且原归属保留、混合成员更新回滚、版本与撤权、并发领取及并发新建只消耗最后一个额度。完整 API 单元 582 项、4192 条断言通过，API、数据库和应用类型检查通过，生成 tRPC 共 25 routers / 310 procedures。证据 .scratch/customer-capacity-sql.log、.scratch/customer-capacity-unit.log。

基础策略目前仅保存，自动化邮件/Google/Agent/客户通/导入建档尚未消费四种超额策略；容量配置界面、批量归属入口、额度豁免条件和跨角色 OKKI 行为仍未完成。并发新建测试的 Agent 回调为替身，不证明真实任务触发与恢复。未部署业务库或重启业务服务，整体目标仍 active。

客户上限配置界面已接入现有客户设置页，包括四种自动化超额策略、指定成员选择、成员搜索与分页、部门和实际占用数、当前页批量上限编辑、不限与零值。配置查询补充经过成员有效性检查的指定成员名称，成员列表补充实际部门名称。未配置策略时不擅自选择默认策略。

腾讯 BSK 隔离会话 wqpq 使用生产 CustomerCapacitySettings 组件和模拟 tRPC 服务，database=none、providerSending=false。验证 PUBLIC_POOL 策略保存、两位成员上限为 0 的批量提交和保存后取消选择；保存期间单选框、输入和提交/取消均禁用；模拟配置版本冲突显示错误，重新加载恢复服务端配置；只读成员保留配置及成员数据，隐藏编辑和选择入口；撤销读取后隐藏配置和列表。探针记录实际提交版本与成员 ID。证据 .scratch/customer-capacity-ui-saved-wqpq.txt、customer-capacity-ui-probe-wqpq.json、customer-capacity-ui-conflict-wqpq.txt、customer-capacity-ui-readonly-wqpq.txt、customer-capacity-ui-revoked-wqpq.txt。会话停止 failed=[]，隔离服务已停止。此验收没有连接业务数据库，也未证明真实自动化建档策略执行。

本轮应用和 API 类型检查通过；真实隔离 SQL 18 项、229 条断言通过，日志 .scratch/customer-capacity-ui-sql.log。批量上限冲突恢复、指定成员分页选择和真实业务浏览器端到端仍需补充验证。上一段所列“容量配置界面未完成”现更新为已实现并完成上述范围的隔离浏览器验收；自动化策略消费、批量归属及额度豁免条件仍未完成。

最终复核：使用项目 test:unit 入口，582 项、4192 条断言通过，日志 .scratch/customer-capacity-ui-unit-corrected.log；单独重跑客户公海 SQL 18 项、229 条断言通过，日志 .scratch/customer-capacity-ui-sql-final.log。此前误用直接 bun test 混合不同专用数据库的集成测试，得到失败结果，保留 .scratch/customer-capacity-ui-unit.log，不作为通过证据。

新增共享 resolveAutomatedCustomerCapacity 决策函数，仅在原成员实际容量不足时读取工作区策略；四种分支分别保留原成员、改派当前有效指定成员且豁免其容量、进入无归属公海、拒绝创建。未配置策略或指定成员已停用/不在工作区时不擅自豁免。一般数据库错误向上传播。函数要求调用者将决策与新建放在同一 Serializable 事务，返回策略版本便于调用者审计。尚未接入各自动建档入口，不据此宣称策略已经在业务运行中生效。

真实隔离 SQL 增加四策略及指定成员停用验证，共 18 项、234 条断言通过；数据库包类型检查通过。证据 .scratch/customer-capacity-automatic-decision-sql.log。下一步接入 CompanyDirectory 的 Google 自动建档，并同步核对公司、联系人归属、公海进入时间和并发事务；手工导入与用户明确确认的新建需先区分语义，不能直接当作自动化豁免入口。

Google 邮件/日历同步实际建档入口已接入：CompanyDirectory.companyForEmailInTransaction 接受显式 automated 标记，新域名才执行超额决策，REJECT 返回无公司且不创建联系人；PUBLIC_POOL 设置无归属、公海状态和进入时间；指定成员/保留原成员豁免按已存策略执行。发生超额策略创建时同事务写入策略版本和最终归属审计。GoogleMatchService 的建档事务改为 Serializable，并让新联系人继承新公司的最终归属（公海为 null）。既有公司匹配行为保留，不重新应用新建策略。

实际 GoogleMatchService.resolve + CompanyDirectory + Prisma 的隔离 SQL 验证拒绝时公司/联系人均不写入、公海创建与联系人无归属、指定成员容量为 0 时按配置豁免、两条同步任务竞争最后一个额度仅一条创建，实际私海占用不超过 2。相关 SQL 共 19 项、249 条断言通过，日志 .scratch/customer-capacity-google-sql.log；API 类型检查通过；单元测试 582 项、4192 条断言通过，日志 .scratch/customer-capacity-google-unit.log。Google 外部拉取、Agent 回调和 enrichment log 在该 SQL 场景为替身，未证明真实 Google 账号同步或 Agent 执行。

其余邮件/Agent 自动建档入口、手工联系人推断建档的容量限制、未使用的 CompanyDirectory.companyForEmail 方法仍需处理；Google 匹配既有公海公司的新联系人归属属于单独行为核对项。未改业务库、未发送真实邮件，整体目标继续 active。

联系人手工新建时推断公司已纳入容量检查：CompanyDirectory 的非 automated 入口在创建新公司前检查实际私海容量，不使用自动化超额豁免；ContactsService.create 使用 Serializable 并将超额或序列化冲突转为冲突响应。独立 companyForEmail 方法改为调用同一事务方法，只对本次确实创建的公司发出 Agent 通知，消除重复 upsert 创建路径。

真实隔离 SQL 使用实际 ContactsService.create 和 CompanyDirectory.companyForEmail，验证零容量时两个入口拒绝且公司、联系人均未写入；连同 Google 策略与公海场景共 19 项、253 条断言通过，日志 .scratch/customer-capacity-manual-inference-sql.log。API 类型检查通过；单元 582 项、4192 条断言通过，日志 .scratch/customer-capacity-manual-inference-unit.log。首次测试使用的长域名被邮箱校验拦截，修正测试域名后复跑通过；不将首次失败视为容量测试证据。

手工导入、邮件建档、Agent 创建工具、批量归属和真实业务验收仍需继续；整体目标 active。

客户 CSV 导入写入已加入事务内容量检查，仍使用原 Serializable 事务；成功行回执在容量检查前返回，达到上限后重放不新增客户。容量不足转换为导入运行器已支持的 BadRequestException，只将该行记为 FAILED 并保存明确上限原因，不混同租约或数据库暂态冲突。

真实隔离 SQL 调用实际 CustomerImportWriterService 与 CustomerImportRunnerService，验证零额度写入拒绝、原 PENDING 状态保留和无公司写入、增加额度后成功、上限处成功行重放、下一行拒绝、运行器将该行标为 FAILED 且错误为“已达到成员的客户持有上限”。Agent 派发为替身。相关 SQL 共 20 项、262 条断言通过，日志 .scratch/customer-capacity-import-sql.log。未改变导入为自动化容量豁免入口；邮件、Agent 和批量归属仍需推进。

用户主动触发的邮件建档（Agent 提取确认及手工输入）已接入普通容量检查，未套用自动化超额豁免。新公司、联系人、邮件关联和活动在 Serializable 事务中提交；超额和序列化冲突返回冲突原因。源码 GoogleRouter 的两个 mutation 均由用户触发，因此此处没有把 Agent 提取误判为自动化创建。

真实隔离 SQL 调用实际 MailLeadIntakeService.createCustomerFromThreadManual，零容量时拒绝，验证公司/联系人/活动均未写入、原邮件未关联。相关 SQL 共 21 项、268 条断言通过，日志 .scratch/customer-capacity-confirmed-mail-sql.log；单元 582 项、4192 条断言通过，日志 .scratch/customer-capacity-confirmed-mail-unit.log；API 类型检查最终通过。单元替身补充默认不限查询，未删容量检查以适配替身。没有真实收发邮件，Agent 创建工具及其邮件归档路径仍需接入。

Agent 邮件归档已明确区分自动任务和用户审批操作：file_mail_thread 工具把 isAutomated 会话判断传入 fileMailThread，自动新建执行工作区超额策略，手工新建执行普通容量检查。新公司、联系人、邮件分类关联、活动、超额策略审计使用同一 Serializable 事务；公海策略设置进入时间并让联系人无归属。REJECT 返回 filed=false，不改变邮件分类；容量或并发冲突返回明确失败原因。其他数据库错误仍抛出。create_company 的用户审批创建工具也已加入普通容量检查和 Serializable 事务，保留原审批策略。

真实隔离 SQL 调用实际 Agent fileMailThread，验证 REJECT 保留 OTHER 分类，PUBLIC_POOL 创建无归属公司及联系人、公海进入时间和邮件活动关联；相关 SQL 21 项、276 条断言通过，日志 .scratch/customer-capacity-agent-sql.log。Agent 类型检查通过；Agent 单元 142 项、261 条断言通过，日志 .scratch/customer-capacity-agent-unit.log。此 SQL 不证明真实 Eve 任务调度/审批恢复，create_company 工具尚缺独立 SQL 执行证据。自动归档已成功改派/入公海后同一任务重放、跨角色读取和指定不同成员的实际建档仍需验证，未将整体验收标为完成。

核对批量客户修改：CustomerBulkFieldsService 当前仅修改阶段、业务类型、星级、采购意向和年度采购区间，没有批量归属入口，不能把它当作已实现批量归属；后续仍需对照 OKKI 的归属操作补齐。

本轮修复领取配置查询的实际权限错误：AccessService.requestContext 将 companies.poolClaimConfiguration 与 claimFromPool 一样要求 customer_pool.read/claim 全公司权限，不再错误要求私海 company.read。服务仍在事务内重新验证读取/领取权限，没有借查询扩大访问。单元验证无领取权拒绝、独立公海授权可通过；真实 Better Auth 认证 + Nest tRPC HTTP + 隔离 SQL 验证无领取权 403，增加公海领取权后配置查询 200 并可领取，未提供私海读取权。相关 SQL 21 项、278 条断言通过，日志 .scratch/customer-claim-configuration-route-sql.log。API 类型检查通过。批量归属、Agent 重放、部门角色及整体业务验收仍需继续，目标 active。

Agent 自动邮件建档公海结果重放已修复。此前非管理员重试会因新建客户已无归属而误报其他成员归属。现在新建公司/联系人/邮件关联事务中保存 customer.mail_intake.create 回执，记录规范化输入 SHA-256、线程与联系人 ID；重放重新核对本人邮件、当前关联与分类、回执及有效工作区成员，返回原成功结果，不重新创建或改写关联。改变 evidence 等输入不匹配旧回执；停用成员不能重放。既有历史创建没有该回执时不猜测成功来源。create_customer 工具及 Eve 真正中断恢复仍需独立验证。

真实隔离 SQL 验证同输入公海建档重放原结果、客户和回执各一条、不同输入被拒绝、停用成员被拒绝，共 21 项、283 条断言通过，日志 .scratch/customer-capacity-agent-replay-sql.log。Agent 单元 142 项、261 条断言通过，日志 .scratch/customer-capacity-agent-replay-unit.log；Agent 与 API 类型检查通过。指定不同成员的实际建档和重放、批量归属、部门角色及整体验收仍未完成。

补充实际不同成员改派验收：新增独立隔离 SQL 场景，原成员和另一有效工作区成员容量均为 0，配置 ASSIGN_USER 后实际 fileMailThread 新建公司和联系人均归属指定成员，保持私海；原邮箱任务同输入重放返回原结果，指定成员公司和创建回执各一条。邮件分类被改成 OTHER 后旧回执不再适用，重放失败且保留 OTHER，不覆盖后续修改。

相关 SQL 22 项、292 条断言通过，日志 .scratch/customer-capacity-assigned-replay-sql.log。API 类型检查通过。测试覆盖实际数据库与 Agent 归档库函数，不包括 Eve 调度/审批恢复和 OKKI 跨角色实测。两位成员、公司、联系人、活动、邮件、回执及容量测试配置均在 finally 清理。整体目标仍 active，批量归属、部门权限迁移、真实业务端到端及其他剩余功能继续推进。
