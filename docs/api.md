## 报价转订单与客户寄样

- `quotations.detail` 返回转单能力、确认提示及同组订单状态。`quotations.convertToOrder` 接收报价版本、`expectedRowVersion`、客户确认标记，以及可选的确认样轮次和样品费申请。原始文件或邮件导入报价先复核另存为 CRM 版本。每组无商机报价至多一张未取消订单。订单保存所选版本的来源和明细顺序，外币单价沿用报价，订单汇率按转单日规则取值。审批后从同一订单生成正式 PI 和 SC。
- `samples` 提供客户样品查询、创建、编辑、改版、寄送、签收、反馈和归档。样品直接归客户，旧样品迁为第 1 轮。订单引用精确的已确认轮次。`deals.setOrderSampleChoices` 仅可编辑订单草稿，接收 `expectedUpdatedAt`，分别更新提交的轮次和抵扣申请。
- 样品实际到账登记在 `receipts`。样品费申请由财务在订单已审批且进入可核销状态后确认，要求同客户、同币种。财务核销以原到账日计入订单回款，按当前可抵余额及待收额校验。单条撤销解除该次核销并保留原收款。PI 可选字段取生成时已抵样品费和剩余应付，历史快照保留。

## 汇率自动同步与报价预警

`exchangeRates.list` 返回工作区汇率、来源和发布时间，以及上海时区的当日确认状态、自动同步开关和预警比例。`exchangeRates.syncToday` 按中行页面的现汇买入价确认当日汇率，单位为每 100 外币折合人民币。每日 10 点后定时同步，失败或暂无当日牌价时重试。同一币种和生效日只新增一次，保留已录入的汇率。拥有者和管理员可手动确认、录入汇率并通过 `exchangeRates.setAutomation` 修改规则。预警比例默认 1%，可设为 0.01% 至 99.99%。[中国银行外汇牌价](https://www.boc.cn/sourcedb/whpj/)

新建或重报时，报价保存适用的汇率快照。导入历史报价时优先使用确认后的原汇率，留空时按有记录的报价日期取值。对有效、未关联订单的最新报价，当前折人民币汇率相对报价基准下跌超过阈值时，给仍有报价访问权限的负责人创建工作台待办，附报价详情入口。报价金额由业务员复核后调整。

## 首次绑定 Zoho / IMAP 邮箱

`mailAccounts.connect` 在新绑定时分别记录收件箱、已发送和自定义等邮件文件夹的 UID 上限，提交后启动历史同步。各文件夹从最近的邮件开始逐封入库，每批保存各自的进度。新邮件继续使用独立的增量游标，重新连接已有账号保留原进度。历史导入跳过自动回复、桌面通知和收信规则。Zoho 草稿通过草稿同步服务单独读取。

`mailAccounts.list` 的 `initialInboxSync` 表示本人已启用的邮箱还有首绑历史待同步。「我的邮箱」中的邮件列表在这段时间加快读取已入库邮件，结束后使用原刷新间隔。数据库迁移为 `20261130030000_initial_inbox_history`。

## 邮件附件报价与回复草稿（M4）

在邮件阅读页按附件选择「纳入报价库」。`quotations.parseEmailAttachment` 接收 `messageId`、`attachmentId` 和目标 `companyId`，返回解析结果及有时限的 `uploadToken`。读取附件需要邮件读取权、下载权、原邮箱的下载权及目标客户写入权。确认时再次核验权限、来源邮件和附件摘要。确认成功后可从报价追溯来源邮件，并从客户文档取回原附件。附件内容缺失提示重新同步或上传；同一客户重复导入相同文件返回 409 和已有报价入口。

邮件阅读页的「查历史报价」默认查询关联客户的报价明细。未关联客户时可选择客户。结果包含货号、规格、价格、原文件位置及报价状态。

`google.startCompose` 支持在 `REPLY`、`REPLY_ALL`、`NEW` 中传入 `quotationPrefill`。字段包括 `quotationId`、`includeBodyTable`、`attachmentMode`（`none`、`template`、`pdf`），以及可选的预期 `version` 和 `updatedAt`。正文表和附件至少选一项。写信服务按一致性快照生成附件，在串行化事务中重查权限和报价指纹，再保存草稿、附件及正文。冲突返回 409。回复沿用原邮件的收件人、线程、引文和邮箱规则。发送沿用独立的邮件发送操作。

## 历史报价 Word 和邮件正文（M3）

- 文件上传、确认、原件下载和模板导出复用 M2 接口。`.docx` 在人工确认后归档为客户文档，每条明细保存从 1 起算的表号、行号和单元格列号。`format=template` 按所选版本返回 Word 文件。无法安全写回的结构提示改用 PDF。
- `quotations.emailSources` 列出所选客户最近 100 封可读的关联邮件。`extractFromEmailBody({companyId,messageId})` 返回原文、草稿及可用性提示。请求须同时满足邮件读取权限、单封邮件的可见范围和私海客户写权限。
- `confirmEmailImport` 保存核对后的字段、来源邮件及逐行引文，事务内复查邮件和客户。手动录入沿用同一接口，客户文档存储和 AI 服务均可缺省。`suggestColumns` 为文件草稿请求列映射建议，用户核对后可重新解析。

## 历史报价 Excel 导入和导出（M2）

- `quotations.listTemplates` 返回本工作区已安装的报价模板及可导出格式。已授权读取报价的成员可请求 `GET /api/quotations/:id/export?templateId=double-g&format=xlsx`，或在 PDF 转换器可用时选择 `format=pdf`。两个格式使用同一份已保存的报价版本和相同排版。Ingcho 的 Double G 原始工作簿安装于该工作区私有客户文档目录下的 `quotation-templates/ingcho/double-g.xlsx`，服务验证原件摘要。未安装时模板列表为空。
- 命名模板的 PDF 导出可追加 `transport=base64`，响应为 `application/json`、`{data: string}`，由浏览器解码并保存。省略该参数时直接返回文件。两种传输使用相同的权限和私有禁缓存响应头。
- `POST /api/quotations/parse-upload?companyId=…` 接收 multipart 字段 `file` 和请求头 `x-quotation-upload: 1`。当前用户须有该私海客户的写权限。单个 `.xls` 或 `.xlsx` 最多 20 MiB，响应含解析草稿与 24 小时有效的 `uploadToken`。
- `quotations.mapExcel` 可指定工作表、表头行及列映射重新解析。`quotations.confirmImport` 校验上传人、客户与源行，在一个事务中保存客户文档、报价和明细。同一客户并发确认相同文件只会创建一张报价，另一请求返回 409 和已有报价编号、ID。
- `GET /api/quotations/:id/source-document` 下载归档原件。`GET /api/quotations/:id/export?format=template` 按当前保存版本回填 `.xlsx`。旧版 `.xls`、含文本框的工作簿和无法安全增行的布局返回 422，并提示替代格式。`format=pdf` 使用已保存报价生成标准报价单，依赖现有 PDF 转换器。
- `quotations.fileAvailability` 返回客户文档存储的配置状态；工作区可独立使用已入库明细查价。

## 历史报价查价与改价（M1，2026-11-29）

- `quotations.list` 支持客户、原报价号或系统报价号、明细关键词、来源、报价日期区间和实时状态。`quotations.lookupItems` 返回明细及原始位置。`quotations.detail` 返回版本链、汇率依据和当前用户的改价权限。
- 上海日期相差超过 30 天即过期，未填报价日时取创建时间。未过期时，基准汇率与当前有效汇率的绝对偏差达到 1% 即提示。自带汇率优先，否则按报价日查表。人民币固定为 100。
- `quotations.createRevision` 接收父报价 ID、`expectedRowVersion`、报价头及明细。在同一事务内校验写权限、保存新编号和差异，并发版本冲突返回 409。无商机 CRM 版本通过 `quotations.convertToOrder` 转单。已关联商机的报价继续使用 `deals.convertQuotationToOrder`。
- 数据迁移为 `20261129010000_historical_quotation`。现有报价的客户从商机回填；删除商机后报价保留客户关联，合并客户同步迁移报价。
- 迁移 `20261130010000_quotation_company_default` 的插入前触发器在缺少 `companyId` 时从 `dealId` 对应商机补齐，缺少 `rootQuotationId` 时取自身 ID，保证回退到旧版 API 后仍可新建商机报价。

> 已验收版本现已发布 Ubuntu 两套，运行与回滚见 [最新发布交接](plan/ubuntu-dual-verified-release-2026-10-15.md)。ingcho 四项 true，pangoo / Windows 四项 false，ingcho 仅补齐后台客户导出目录，其余配置与四项开关保持，原站数据未导入。下方各历史发布记录按当时阶段读取。

## 系统问题反馈（2026-11-24）

- `feedback.unreadSummary`、`feedback.list`、`feedback.detail`、`feedback.create`、`feedback.update`、`feedback.markRead`、`feedback.markAllRead` 对所有在职工作区成员开放入口，服务端按工作区角色区分：`owner`（Peter）可查看与处理全部反馈（`scope: "all"`、`update` 含 `version` 乐观锁），其余成员（含 `admin` 老板与普通成员）仅可提交并查看本人反馈及处理进度。
- 新反馈提交后自动给 `owner` 产生未读消息铃铛提醒；`owner` 回复或变更状态后自动给提交人产生未读消息铃铛提醒。
- 截图附件接口：`POST /api/feedback-attachments/:id` 上传单张图片（PNG/JPG/WEBP/GIF，单张 ≤ 10 MiB，每条反馈最多 5 张，复用 `CUSTOMER_DOCUMENT_STORAGE_DIR`）；`GET /api/feedback-attachments/:id/:attachmentId` 仅限提交人与 `owner` 鉴权查看。依赖迁移 `20261124010000_system_feedback`。

## Pangoo 放行修复（3312，2026-11-23）

- `companies.merge` 及批量合并在同一事务内迁移订单、出运和出运关联，保留原出运明细。标签和邮件轨迹重复时保留主档关联，副档独有的关联及建档建议迁入主档。有出运关联时，目标须为私有客户。依赖迁移 `20261123120000_customer_merge_shipment_links`。
- `deals.order` 与 `deals.orderList` 的 `totalAmount` 返回十进制字符串。列表和详情继续提供兼容展示字段 `totalCents`。
- `paymentRequests.pay` 可传 `currency`。与请款币种不一致返回 400，付款记录保持原状。既有调用省略该字段时沿用请款币种。销售订单提交和跟单从销售模块鉴权，单据权限继续由工作流核对。审批人限制和工作流规则的写入入口直接校验工作区管理员。

## 审批与编号规则（M6，3310 正式）

`workflowRules.list` 和 `workflowRules.save` 仅所有者与管理员可用。保存传 `{ version, purchaseApprovalThresholdCny, numberPrefixes }`。门槛为人民币十进制字符串或 `null`。前缀按 `PO`、`SHIP`、`CI`、`PL`、`CONTRACT`、`PR`、`RCPT` 提供，格式为 1–12 位字母数字且以字母开头。保存统一转大写。同一前缀终身归属同一单据类型。已用号继续保留。陈旧版本或其他类型已用号段返回 409。

`purchaseOrders.detail` 对现行单返回 `approvalPolicy`，供审批表单展示。`purchaseOrders.submit` 可传 `workflowVersion`，规则变更后旧版本返回 409。始终审批或达到门槛时须有 `approverId`。门槛以下且未选主审批人时可自动批准，保存 `automaticApprovalRuleVersion` 与 `automaticApprovalThresholdCny`。已在审批中的记录沿用提交时的审批安排。 [3310 上线与验收](plan/fumeng-merge-M6-closeout-2026-11-22.md)

## 请款付款、收款核销与财务报表（2026-11-22）

### `paymentRequests`

- `list` 支持 `source: "current" | "fumeng" | "all"`（默认 `current`）及 `status`、`kind`、分页与搜索。`detail({ id })` 返回请款及关联记录。`options` 提供可选供应商、采购单、销售订单及审批人，按当前权限过滤。孚盟请款保留原号，可查只读。
- `save` 创建或编辑草稿，编辑带 `id` 和当前 `version`。金额使用十进制字符串，采购单、供应商或收款方至少提供一项。关联采购单时，`purchaseAmount` 为采购单币种的抵扣金额。同币种沿用请款金额；跨币种须提供抵扣金额，人民币请款可省略并按采购单锁定汇率折算。草稿、待审、已批准和已付请款合计占用采购额度，实付按本单付款比例抵扣，作废释放相应已付金额。既有跨币种请款缺少抵扣金额时，报表按已付本币和采购锁定汇率换算。无法核实的原币请款合计显示为空。`submit({ id, version, approverId, backupApproverId? })` 校验审批人和备用审批人，按提交者应用审批人限制，并禁止自审。`transition` 的 `action` 支持 `approve`、`reject`、`reopen`、`cancel`，按当前状态和权限校验。
- `pay` 接收请款 `id`、`version`、`amount`、`paymentDate`，可附汇率、账户、方式和参考号。只允许登记已批准且尚有余额的请款，币种随请款。申请人、提交人和审批人不能登记该单付款。非人民币付款锁定每 100 外币单位折人民币的汇率。`voidPayment({ paymentId, reason })` 保留作废记录并恢复可付余额。付款足额后请款变为 `PAID`。

- 2026-11-23 新建请款单表单：`save` 另收 `contractReference`（选填，1–500 字，可写非合同事项）、`purchaserName`（署名文本）、`ownerId`（申请人，与当前不同需所有者或管理员，且须为在职成员）、`approverId`（草稿预选审核人，保存时按审批人限制校验，提交时仍重新校验）。收款单位文案统一为「请填写收款单位」。`options` 另收 `payeeQuery`（可读供应商、已启用且可读的物流公司、可读客户与可见请款的历史收款单位，各最多 10 条，空字符串取首批候选）、`salesQuery`（按合同号或客户名搜索，空字符串取首批合同，最多返回 20 条及 `hasMoreSalesOrders`）和 `contractNumbers`（最多 20 个，返回在当前成员可见订单与归档合同中无法匹配的 SC 号 `unknownContracts`），并返回 `me`、`members`、`companyName`、`canChangeOwner`。`detail` 增加 `purchaserName`、`contractReference`、`documents`、`documentStorage`、`canManageDocuments`、`canChangeOwner`、`companyName`。附件：`POST /api/payment-request-documents/:id` 上传单个文件（64 MiB，需请款单更新权限，孚盟历史与已取消单拒绝），`GET /api/payment-request-documents/:id/:documentId` 按读取权限下载，`paymentRequests.deleteDocument({ id, documentId })` 删除并清理存储。数据库触发器禁止孚盟历史请款单增删附件。存储复用 `CUSTOMER_DOCUMENT_STORAGE_DIR`。

### `receipts`

- `list` 支持客户和 `state: "active" | "unallocated" | "voided" | "all"`，默认 `active`。`detail({ id })` 返回收款及核销明细。`options` 接收 `companyQuery` 或 `companyId`，提供候选客户、订单和入账账户。
- `create` 接收 `companyId`、`receiptDate`、`currency`、`amount`、`fundAccountId`，可同时提交 `allocations`。`allocate({ id, version, allocations })` 可继续核销余额。每条核销包含 `salesOrderId`、`orderAmount`、`receiptAmount`，分别用订单币种和收款币种计量。同币种金额须相等。单笔收款可分配给同一客户的多张现行订单，受收款剩余和各订单待收额约束。
- 每条核销在同一事务生成一条绑定的订单 `Payment`，以收款日期填写 `receivedAt`。订单列表、待回款和工作台沿用已到账回款口径。OKKI 快照只累加新到账。订单编辑和删除接口拒绝修改绑定的回款。`void({ id, version, reason })` 保留收款作废记录、撤回对应的订单回款并恢复待收余额。

### `finance`

- `receivables` 支持 `companyId`、`overdue`，以现行销售订单的待收额和应收期次为基础。`payables` 支持 `supplierId`，汇总有效采购单、相关请款和付款。`profit` 支持 `from`、`to`，用销售订单人民币金额减去关联采购明细的人民币成本。实付按采购单已付比例分摊，另加仅关联该销售订单的直接请款付款。
- 三组报表均为实时查询，需要 `finance_report/read/all`。应收和利润继续应用客户访问范围。收款核销同样沿用客户可见范围。启用权限策略后，缺少客户读取授权时返回明确提示。应付仅要求财务报表权限。报表在数据库内分页，汇总覆盖全部匹配记录。前台隐藏订单利润，后台保留采购明细成本口径。孚盟历史请款不纳入现行报表。 [Pangoo 3310 上线记录](plan/fumeng-merge-M5-3310-closeout-2026-11-22.md)

## 审批人限制（2026-11-22）

`approverRestrictions.list/save/remove` 仅所有者和管理员可用。`save` 接收 `{ approverId, submitterIds, version }`，新建传版本 0，过期返回 409，不能包含审批人本人，提交人须为有效成员。写入与审计同事务。有记录的审批人只能审批所列提交人的单据：`deals.salesApprovers`、`purchaseOrders.options` 的审批人列表按当前提交人过滤；`deals.submitSalesOrder` 与采购单提交校验所选审批人及备用审批人；销售订单审核、采购单批准和驳回校验单据提交人，提交人缺失时拒绝。销售订单待审队列同样过滤。无记录的审批人行为不变。权限校验允许 `sales_order/read/own`，供出运经办角色使用。迁移 `20261122010000_approver_restrictions`。[上线记录](plan/approver-restriction-3310-closeout-2026-11-22.md)

## 按客户新建销售订单

`deals.createOrder` 接受 `companyId` 和可选的 `dealId`。已有入口只传 `dealId` 时，从商机取得客户。两者均提供时必须属于同一客户。独立订单沿用私海客户的写入与回收箱限制，默认以客户负责人确定权限和业绩归属。已关联商机的订单继续使用商机负责人。报价转订单沿用所选报价的客户及已有商机关联。

订单列表及详情返回客户和可空的商机。客户详情使用 `deals.orders({ companyId })` 补充独立订单，`deals.orders({ id: dealId })` 仍查询关联订单。迁移 `20261121010000_sales_order_customer` 从原商机回填订单客户，并约束订单与所选商机的客户一致。

## 新建客户表单

`companies.create` 和 `companies.update` 接收 `leadSource` 与 `additionalLeadSources`。首选来源继续写入 `leadSource`，其余来源按选择顺序写入数组。客户列表的来源筛选和导出包含所有已选来源。企业管理的「来源设置」可补充 OKKI 预设，并保留已配置来源的设置。

`customerFields.createOptions` 向有客户创建权限的成员提供可见、可编辑的自定义字段。迁移在缺少对应字段时新增单行文本「录入日期」和「产品范围」，已有字段和记录值保留原 ID。国家建议在表单内按公司网址、联系人邮箱域名和国际电话号码推断。

`companies.create` 可在同一事务保存 `tagIds` 和联系人选填资料。头像或名片经浏览器压缩成单张 JPEG 后随联系人保存。

客户列表、邮件和 CRM 助手共用新建表单。`companies.aiExtract` 使用客户创建权限，返回待核对的资料，支持客户所在地和产品范围。识别结果仅预填表单，确认后由 `companies.create` 保存。

## 工作台经营数据（2026-11-20）

`dashboard.insights` 接收 `{ scope: "me" | "everyone", period: "week" | "month" | "30d" }`，只读，与 `dashboard.summary` 分开请求，避免拖慢首屏。

- `receivables`：与应收报表共用订单筛选及余额计算，排除草稿、已取消、历史来源订单，以及公海、历史或已回收客户的订单。仅统计待收余额为正的订单。缺汇率的待收订单计入笔数，不计入人民币合计。本月已回款只计本月登记了 `receivedAt` 的回款，按订单汇率折算。另返回 14 天内到期及已过期、尚未收款且填写了 `expectedAt` 的回款期次，最多 6 条。`me` 只取按商机或客户负责人归属本人的订单。
- `poolSoon`：复用客户列表 `view=poolSoon` 的 7 天公海预测，需要客户读取权限，否则为 null；`me` 只含本人负责的客户。
- `team`：仅 `everyone` 返回。所有者和管理员看全部在职成员；客户读取范围含 `managed_department_tree` 的成员看所管部门；其余为 null。每人返回周期内跟进及时率、邮件及时回复率、新询盘数、订单金额（人民币）、当前待回款及 7 天内将掉公海客户数。关联订单按商机负责人归属，独立订单按客户负责人归属。

所有记录查询仍经过请求的访问范围过滤，团队统计不会扩大记录可见范围。工作台订单及其回款按销售订单读权限取数，只有本人订单权限时，「所有人」视图也只统计本人订单。团队待回款与主卡片共用应收报表的订单筛选和余额计算。重点客户从各客户最早的逾期回款日期排序。工作台和应收报表按上海日期判断逾期。`dashboard.summary` 的重点客户返回 `localTimeZone`（客户时区或按国家推算）和 `country`。工作台状态栏的汇率直接读 `exchangeRates.orderDefault`。无迁移、无新环境变量。

## 字段显示、客户导出与回收箱（2026-11-18）

`access.fieldDisplay` 和 `access.saveBuiltinField` 仅对工作区所有者和管理员开放。保存接受 `{ key, visible, required, version }`，使用版本校验并写入权限审计。内置字段必填时必须可见。保存必填配置或角色权限时检查可新建记录的角色是否仍能录入该字段。`access.myFieldPermissions` 返回当前用户的有效字段权限及 `builtinRequired`，自定义字段维护沿用 `customerFields`。

客户和联系人的可见性取工作区配置和角色字段权限的交集。全局隐藏应用于列表、详情、查询及导出。普通字段操作提交有效权限拒绝的字段时返回错误，已存的值保留。数据库校验新建记录及清空已填必填值的写入。历史缺值记录仍可保存其他字段，交互写入的必填错误经 tRPC 返回 `BAD_REQUEST`。导入预览同时检查映射的必填值及字段可写范围。

客户导出预览和后台任务共用筛选。可按分词包含或前缀搜索本人可读字段，过滤近期联系时段、关注、主营产品和即将掉入公海的私海客户。导出列仍用现有 `columns` 合同。任务历史增加 `operator`，取创建人姓名。任务读取、取消和文件下载沿用原有权限。

`/settings/recycle` 及 `customerRecycle` 对企业回收箱的管理操作复用 `settings.manage_recycle_bin` 显式授权。列表及恢复继续校验对应的客户记录权限。页面提供「客户」页签。[验收记录](plan/wp14-wp15-closeout-2026-11-18.md)

## 数据权限查询（2026-11-18）

`accessQuery.members`、`accessQuery.records` 和 `accessQuery.check` 仅对当前工作区所有者和管理员开放。候选查询按名称或对应编号搜索，每次最多 25 条。邮件会话只按查询人可读的邮件主题搜索。输入完整会话 ID 可选择会话，查询人无权读取时只返回该 ID 作为显示文字。

`accessQuery.check` 接收 `{ userId, object, recordId }`，支持 `company`、`contact`、`order`、`mail`。四项结果 `read`、`update`、`delete`、`export` 各返回 `{ allowed, reason }`。诊断按所选成员运行现有请求权限、记录范围和业务操作授权，返回原因代码。公司及联系人的理由复用 `recordActionReason`，普通布尔判断调用同一函数。邮箱授权理由使用邮件读取的实际条件。

客户删除对应移入回收站。客户导出检查客户名称，联系人导出检查随客户导出的主要联系人姓名。订单导出检查现有单据预览使用的记录和客户文档权限。邮件写入及删除分别对应个人星标和个人回收站，导出要求会话内至少一封邮件具备 EML 导出权限。查询本身只读。[WP13 验收记录](plan/wp13-access-query-closeout-2026-11-18.md)

## 邮件自动建客户总览（2026-11-18）

`mailAdmin.customerCreation` 是工作区所有者和管理员的只读查询。可传 `page` 和 `q`，按邮箱地址或归属人姓名做不区分大小写的字面搜索，每页 20 条。响应为 `{rows, total, pageSize}`，每行只包含 `email`、`owner`、`autoCreate`。邮箱连接状态继续通过 `mailAdmin.bindings` 读取。

开关按邮件同步读取的配置展示。独立 IMAP 邮箱使用邮箱账户的值，旧 Zoho 使用旧邮箱记录的值，已关联 Gmail 使用同步记录的值。尚未关联新账户的旧 Zoho 邮箱可在总览查看。个人「邮箱账户 → 管理邮箱」通过 `mailAccounts.update` 提交当前版本与开关值，服务端校验邮箱归属和邮件更新权限，并在同一事务中保存账户及关联同步配置。[WP12 验收记录](plan/wp12-automation-closeout-2026-11-18.md)

## 企业邮箱管理（2026-11-18）

`mailAdmin.bindings` 是所有者和管理员专用的只读查询。接收可选的 `page`、`q`，按邮箱或归属人姓名做不区分大小写的字面搜索，每页 20 条。工作区成员关系限定绑定范围。响应为 `{rows, total, pageSize}`，每行仅有 `email`、`status`、`owner`。归属账号和绑定均启用、同步为 `IDLE` 或 `RUNNING` 且没有同步错误时为 `NORMAL`，其余为 `ABNORMAL`。数据库查询直接投影状态，连接信息、原始错误和凭据不进入查询结果。此查询不增加邮件读取或代重连的权限。

企业邮件模板页使用现有的 `mailLibrary.templates({scope: "TEAM"})` 及模板详情、保存和删除接口。富文本、占位符、图片发布确认、团队写权限和版本冲突均沿用已有校验。邮件里的模板库保留团队模板的使用和个人模板管理，管理员可从中打开企业模板页。[WP9 验收记录](plan/wp9-mail-admin-closeout-2026-11-18.md)

## 销售订单费用明细（2026-11-17）

`orderFeeItems.list` 分页返回费用项目、说明、启用状态、版本及 `canManage`。工作区成员可读，`orderFeeItems.options` 返回启用项目的 ID、名称和版本。所有者或管理员可调用 `orderFeeItems.save`，新增传版本 0，更新传当前版本。写入和审计在同一事务。

`deals.createOrder.fees` 接收由 `feeItemId`、`expectedFeeItemVersion` 和十进制金额字符串组成的可选列表。新行须选择仍启用且版本相符的项目。查询 `deals.orders`、`deals.order` 返回有序 `fees`、`feeVersion` 及兼容合计 `additionCostAmount`。更新通过 `deals.updateOrder.data.fees` 提交 `{version, currency, rows}`，以整组替换该订单的费用。保留已有行提交 `{id}`，修改金额提交 `{id, amount}`，未提交的旧行移除。新填金额为非负、最多两位小数。原历史负数可通过省略 `amount` 保留。服务端校验订单写权限、版本和币种，原子保存明细及兼容合计。费用项目的后续改名和停用保留已引用明细的名称快照。

附加费用继续单列。订单总额和 PI 总额使用现有值，人民币费用和其他列表金额沿用现有计算函数。迁移 `20261118050000_order_fee_details` 为合计非空的订单生成历史明细，保留零值和负数，原合计为空的订单保持无费用明细。[费用明细验收](plan/wp8-order-fees-closeout-2026-11-17.md)

## 资金账户与 PI 单据（2026-11-17）

`fundAccounts.list` 按页返回账户、状态、版本及 `canManage`。已登录的工作区成员可读取。`fundAccounts.options` 只返回启用账户的 ID、名称及版本。所有者和管理员可通过 `fundAccounts.save` 新增、更新及启停。新增传版本 0 和完整账号，更新传当前版本，账号留空时保留原值。账户名称按 NFKC 和不区分英文大小写判重。写入和审计使用同一事务，审计记录操作者、名称、状态、版本和是否提交新账号。

`deals.createOrder`、`deals.updateOrder` 和 `deals.convertQuotationToOrder` 接受 `fundAccountId` 和 `expectedFundAccountVersion`。选用时校验账户启用状态和版本，以订单快照保存六项收款字段。更新订单时省略账户字段可继续使用原快照，传 `fundAccountId: null` 可清除快照。重复转换报价返回已有订单。订单读写沿用现有记录权限，设置列表和订单只返回账号尾号，最多四位。

PI 模板可绑定 `fundAccount.name`、`fundAccount.holder`、`fundAccount.bank`、`fundAccount.number`、`fundAccount.address` 和 `fundAccount.moreInformation`。订单无快照时这些绑定输出空白。网格及 JSON 预览返回尾号，具有单据权限的文件预览和归档使用订单快照中的完整字符串。账号按文本写入，保留前导零。迁移 `20261118040000_order_fund_accounts` 增加账户及订单快照两张表。[WP8 验收记录](plan/wp8-fund-account-closeout-2026-11-17.md)

## 二级客户来源（2026-11-17）

`customerSettings.sourceTree` 返回含 `parentId` 和 `version` 的来源，一级的 `parentId` 为 null。旧 `customerSettings.sources` 继续分页返回一级来源。`customerSettings.saveSource` 新增子级时接收 `parent: { id, version }`，修改已有来源使用该行的版本。子级适用范围须包含在一级的范围内，一级收窄范围前要先调整受影响的子级。含有子级的一级来源不能删除，已被记录引用的来源沿用既有的改名和删除限制。

`customerSettings.reorderSources` 接收 `{ parentId, rows: [{ id, version }] }`，按传入顺序重排同级的全部来源。服务端在一个事务内验证集合及版本，只更新位置变化的行。过期版本、列表成员变化及并发写入冲突会返回冲突错误。树的读取沿用客户设置的读取权限，新增、修改、排序与删除沿用来源管理权限。

新增来源或修改排序值时，`customerSettings.saveSource` 会在同一级插入或移动来源，并在同一事务内调整受影响的排序值。填 `0` 会排到该级第一项，原有同级来源保留相对顺序。单独编辑名称、启用状态或适用范围时沿用原排序值。

`sourceOptions` 按一级及其子级顺序返回可选来源。隐藏一级会让其子级退出新记录候选，子级自己的启用状态保留。已有记录仍可保留原来源值。迁移 `20261118010000_customer_source_hierarchy` 为 `customerSource` 增加可空自引用与同级排序索引，既有行自动成为一级来源。`CustomerSourceDetail` 继续用于历史导入明细。[WP4 验收记录](plan/wp4-source-settings-closeout-2026-11-17.md)

## 销售订单日期汇率（2026-11-17）

`orderExchangeRate` 按币种与生效日存表，汇率为每 100 单位外币折合的人民币金额，保留四位小数。人民币为主币种，固定 `100 CNY = 100 CNY`。所有者与管理员通过 `exchangeRates.saveRate` 添加或编辑，新增传版本 0，修改传当前版本。币种和生效日确定同一条记录。`exchangeRates.list` 与 `history` 分页读取汇率和操作记录。写入时同步记录操作者、时间及前后值。规则开关用 `exchangeRates.setRule` 保存，跟随独立版本。

销售订单日期取值默认启用。`exchangeRates.orderDefault` 返回新订单的预填值，按 UTC 日历日选取不晚于订单日的最近生效记录。没有适用外币汇率或规则停用时，预填值为空。创建订单未提供 `exchangeRate` 时，服务端在保存事务内重新取值。显式数字采用手填值，显式 null 表示外币汇率留空。CNY 新订单固定保存 100。未指定订单日时沿用当天默认值，订单日明确留空时，外币仅能采用手填值。报价转换创建的是销售订单，按转单日保存同样的汇率快照。

维护汇率表、切换规则或编辑订单日期时，已存订单保留历史汇率。重复转换报价也返回原订单。显式编辑订单的汇率沿用原接口。迁移 `20261118030000_order_exchange_rates` 增加汇率和规则表。[WP7 验收记录](plan/wp7-exchange-rate-closeout-2026-11-17.md)

## 销售订单状态管理与流转（2026-11-17）

`salesOrderSettings.get` 返回工作区状态、被禁止的方向及当前成员是否可管理。所有者和管理员可用 `saveStatus` 新增或更新名称、对应阶段和排序值，用 `deleteStatus` 删除。新增提交版本 0。更新或删除提交当前版本，过期返回 409。改阶段会在同一事务内同步仍关联该状态的订单。删除会移除相关流转配置，订单保留记录及原阶段，清空状态项关联。失去关联的订单仍可在「全部」查看，状态项和旧阶段筛选均排除它们。管理写入和审计一并提交。

`salesOrderSettings.setTransition` 接收 `fromId`、`toId`、`allowed`、`expectedAllowed`。默认允许，在 `salesOrderBlockedTransition` 中只记录被禁止的有向组合。客户端送来的旧值与当前配置不同会返回 409。订单通过 `deals.updateOrder` 修改状态时，在同一事务内校验规则。禁止组合返回中文 400 错误，整笔修改回滚。只传旧的阶段参数时，仍先按阶段选择排在最前的状态。规则适用于起点和终点都有关联状态项的迁移。未关联状态项的历史订单可重新选择状态，新建订单与报价转订单沿用可用的初始草稿状态。

企业管理的销售订单设置同时提供付款计划。模板、版本与订单保存时记录的计划快照继续使用 `deals.paymentPlans`、`deals.savePaymentPlan` 及现有接口合同。迁移 `20261118020000_sales_order_status_settings` 将既有状态版本设为 1，原始值及关联保留，初始流转限制为空。

## 订单状态列表与人民币合计（2026-11-14）

订单状态改为可配置列表 `salesOrderStatusOption`（名称唯一、`sortOrder`、`phase` 对应原有 `SalesOrderStatus`、可选 `sourceId` 记录原站状态 id）。`salesOrder.statusOptionId` 指向它，`status` 保留为阶段，公海只读等既有业务规则仍按阶段判断。迁移 `20261114010000_order_status_options_cny` 按八个阶段各建一个默认状态并回填；Pangoo 本机库随后用原站 14 个状态替换（见 [交付说明](plan/order-status-cny-closeout-2026-11-14.md)）。`deals.orderStatusOptions` 只读返回列表。`orderList.status` 接受状态 id，旧的阶段值仍按阶段过滤；`facetCounts.status` 按状态 id 计数，状态已被删除的订单只计入"全部"。`createOrder` / `updateOrder` 接受 `statusOptionId`，同时写入对应阶段；只传旧的 `status` 时取该阶段排序第一的状态。不存在的状态 id 返回 400。

`salesOrder` 新增 `exchangeRate`（每 100 单位订单币种折合的人民币，与原站"100USD = 664.75CNY"一致；CNY 缺省 100）、`additionCostAmount`（订单币种）、`importedReceivedCny` / `importedOutstandingCny`（原站导入的已回款、待回款人民币快照）。`createOrder` / `updateOrder` 接受 `exchangeRate`。`orderList.summaryCny` 返回当前筛选范围的人民币合计：订单金额（每单 `round(金额×汇率/100, 2)`，四舍五入）、已回款（导入快照加本地已收回款折算）、待回款（有导入快照时为快照减本地新增回款，可为负数以与原站超收订单的合计一致；否则为订单金额减已回款，不低于 0）、产品总金额、附加费用总金额，以及缺汇率未计入的订单数。`deals.orders` 的行新增 `statusOption`、`exchangeRate` 和单笔 `cny`。原有按币种的 `summary`、`totals` 保留。

## 订单列表筛选与合计（2026-11-13）

`deals.orderList` 增加 5 个可选筛选输入，默认空字符串，空值不加条件：`customerName`（≤200）、`customerShortName`（≤200，匹配 `company.shortName`）、`orderNumber`（≤100）、`orderName`（≤500，同时匹配订单自己的 `orderName` 和询盘 `deal.name`）、`orderDate`（按 UTC 自然日，`gte` 当日 00:00、`lt` 次日 00:00；非法日期忽略）。原有 `q` 保留为跨字段模糊搜索，`status`、`owner` 不变。

响应新增 `summary`：按币种分组的 `{ currency, totalCents, receivedCents, outstandingCents }[]`，范围为当前筛选结果（不受分页限制）。`receivedCents` 只累加 `receivedAt` 非空的 `payment`，`outstandingCents = max(订单金额 - 已回款, 0)`。不做汇率换算，多币种分别列出；`totals`（仅订单金额）保留。列表行、分面计数、排序、分页与写入边界不变。

`deals.order({ id })` 返回单张订单，形状与 `deals.orders` 的行相同，另带 `deal`（id、name、inquiryNo）、`company`、`owner`；where 保留 `poolState` 边界，读不到返回 `null`。`orderList` 的行新增 `customerAddress`。两项都只读，不改变写入边界。

## 订单可选字段与付款计划（2026-11-11）

`salesOrder` 增加 6 个可选列：`orderName`（≤500）、`orderDate`、`customerAddress`（≤10000）、`priceTermsNote`（≤2000）、`paymentMethodNote`（≤2000）、`performanceOwnerId`（指向 `user`，用户删除时置空）。`deals.createOrder` / `deals.updateOrder` 接受同名输入；创建时未填地址会快照客户档案里的 `company.address`，未填业绩归属人取商机负责人，独立订单取客户负责人，`orderDate` 缺省为当天，空白订单名称由契约拒绝。

付款计划是「模板 + 订单快照」：`paymentPlanTemplate`（名称唯一，`installments` 为 `[{name, basisPoints}]`，合计必须 10000，1–24 期，`version` 做乐观锁）与 `orderPaymentPlan`（订单级快照：`paymentPlanId`、`templateVersion`、`name`、`installments`）。`deals.paymentPlans` 对所有成员只读；`deals.savePaymentPlan` 仅所有者或管理员，版本不符返回「付款计划已被修改，请刷新后重试」。下单时传 `expectedPaymentPlanVersion` 与模板当前版本不一致返回「付款计划已变化，请刷新后重试」。修改或删除模板不会改变已保存订单的快照。

写入边界：`updateOrder` 的 where 条件保留 `poolState = PRIVATE`，公海客户的订单只读，`createOrder` 仅接受私海客户；业绩归属人必须是工作区成员。订单字段没有独立的隐藏层——能读订单即可见，能写订单（通过 `assertSalesOrderAccess`、不在公海、未进回收箱）才可改；付款计划的编辑入口只有管理员能保存成功。

## Customer custom-field transfer (2026-10-15)

Company export columns accept built-in keys and `custom_<definitionId>` keys (at most 230 unique columns). `customerExportJobs.capabilities` exposes visible custom-field definitions to authorized exporters. Immediate and queued CSV exports include the chosen field names and scalar values, with existing CSV quoting and formula protection. Hidden or missing definitions are rejected. Company and contact read/export scopes still apply; custom fields do not grant contact access. Queued configuration freezes id/name/type/required/version and revalidates that snapshot during rendering, completion and download. Changed definitions require a fresh export. Default columns are unchanged.

`customerImport.inspect` returns visible custom-field definitions alongside file headers. Mapping accepts `custom_<definitionId>` for company fields. Preview returns `customFieldDefinitions`; start must echo it as `expectedCustomFieldDefinitions` when custom fields are mapped. The UI always sends it, including an empty snapshot. Text is limited to 500 characters; numbers must be finite; dates must be real ISO calendar dates. Visible required fields cannot be omitted or blank. Invalid rows are reported without company writes. Definitions are rechecked before start and inside each row transaction; stale snapshots fail safely and require a new preview/import. Custom values are saved by definition id on new companies only, without overwriting an existing customer's values. Existing public/private target permissions, duplicate handling, grouping, request idempotency, leases and cancellation remain in force. Legacy rows without custom metadata keep their existing path.

This delivery does not add contact custom-field transfer, custom-field filtering, duplicate matching, Agent reads, schema migrations or environment variables. Local evidence and deployment boundaries: [transfer closeout](plan/custom-field-transfer-closeout-2026-10-15.md).



> 2026-10-15 新范围：保留 ingcho，并已在 Ubuntu 建立独立 Pangoo 环境，两边由现有管理员分别管理。原站数据只导入 pangoo；当前尚未收到导出文件，未执行原站数据导入。ingcho 四项开启；pangoo 在导入阶段四项关闭；Windows 开发环境四项继续关闭。不使用 Git、不访问原站。 当前入口、隔离/验收及待导入范围见 [Pangoo 交接](plan/pangoo-isolated-environment-2026-10-15.md)。先前“Ubuntu 四项开启”指 ingcho，不含新建 Pangoo；先前收尾 0 项不含本次新增待提供文件的数据迁移。

> 当前收尾已重新核对：[现状与证据索引](plan/current-closeout-status-2026-10-15.md)。Ubuntu 报价 PDF 配置遗漏已补齐；本期已确认待修/交付 0 项、新增必需资料 0 项。历史模块/邮件计数及下方资料请求仅为历史，已暂缓与范围外不记为通过。Ubuntu 四项开启，Windows 四项关闭；不使用 Git、不访问原站。

> 2026-10-15 正式环境复查通过：立即发送和定时队列邮件各一封，SMTP 接受、真实 INBOX 收件、默认定时自动同步回 CRM 均已核实，每封只提交一次；后台 73 条实际任务 outcome=ran，过期租约 0；连续 270 秒健康 402/0，进程未重启。本机四项继续关闭，无根配置或产品代码变更。 详见[真实收发复查记录](plan/ubuntu-daily-live-check-2026-10-15.md)；下方首次启用时“未实投测试邮件”等记录保留为历史。

> 最新日常状态：2026-10-15 用户明确授权 Ubuntu 正式日常运行：发信、发送队列、邮件自动同步、后台 Agent 四项已开启。此前关于 Ubuntu 四项关闭的限制已被本次授权替代；Windows 开发环境仍全部关闭。不使用 Git、不访问原站；Google、阿里、公网追踪及此前暂缓的外部补验继续暂缓。 Ubuntu 四服务 active/enabled，API/App/Agent 实际进程四个环境开关均为 true；修复后 65 秒健康 369 次、0 失败，三个应用 NRestarts=0，局域网 HTTPS 登录、会话和 SSO 选项检查均 200 且证书校验通过。Windows 根配置哈希不变，健康 232/0，四项有效开关仍为 false。 具体启动修复、备份及回退见 [正式启用记录](plan/ubuntu-daily-activation-2026-10-15.md)。自动收信的下一轮定时重试已完成，Zoho 返回 IDLE，最后同步 2026-10-15T08:09:04.108 UTC，错误与重试标记清空；API 修复后持续 NRestarts=0。以下旧关闭状态均为历史记录。

## Quotation mail PDF prefill

`google.startCompose` accepts `quotation: { id, version, updatedAt }` only for NEW, mutually exclusive with initialMessage. Server-owned, permission-filtered quotation and contact data generate both the body and PDF. A RepeatableRead snapshot is converted outside the transaction; fresh mail permissions, source visibility, modification time and content fingerprint are checked before atomic draft/attachment persistence in a Serializable transaction. No send or quotation-status write occurs. Existing attachment limits include the generated PDF and signature assets. `google.mailRuntime.quotationPdfAvailable` probes the existing optional PDF converter; unavailable conversion retains the ordinary body-only entry. No new environment variable or migration is required. Quotation detail outputs expose the existing updatedAt as an ISO string.

## Zoho 草稿同步

显式「存草稿」先通过 `google.saveDraft` 保存 CRM 版本，再把草稿 ID、内容版本和附件 ID 交给 `google.syncDraft`。只有草稿所有者可以向自己启用的 Zoho 邮箱写回。在保存新版本成功之后，仅标记相同草稿的上一已确认版本。同步失败保留本地草稿，可通过再次保存重试。

`google.refreshDrafts` 与既有自动收信任务只读扫描各自拥有的 Zoho 草稿箱。草稿直接进入所有者的草稿列表，正文按编辑器支持的内容转换为可编辑文本及内嵌图片，保留普通附件和收件地址。两端分别修改时保留两边版本。删除草稿及发信与服务器草稿清理独立。

`google.startCompose` 的回复和转发引文，以及 Zoho 草稿导入，会把支持的 HTML 格式、表格、列表和已授权的 CID 图片转换为可编辑正文。只导入本地附件中已验证的内嵌图片。原布局无法转换时使用纯文本，已复制的内嵌图片放在文本后。

`google.recipientTimeZone` 将完整邮箱地址与当前用户可读取的私海客户或其联系人邮箱进行不区分大小写的精确匹配，并遵守邮箱、时区和国家字段的读取权限。只有唯一客户匹配且可解析出有效时区时才返回结果。时区取自客户的显式设置，或取自其单时区国家。
# API Rules - Always review when working on our API

For `managed_department_tree` grants, members managing the same selected root
department are excluded from each other's managed scope. A manager of a child
department remains in the parent manager's scope; an actor remains in their own
scope. Other independently granted scopes and record shares still apply. This
rule is used for scoped customer, contact and follow-up access, assignment
targets, and subordinate mail read/download checks. The rule is validated in
isolated tests and has not yet been deployed to the local Pangoo instance.

`mailSharing.grantMessage` accepts a nullable mailbox ID for an active workspace recipient and an optional `markRead` flag (default false). A CRM-distribution copy belongs to its recipient and is excluded from legacy and account-based sharing, download delegation and folder projection; a distribution-only copy cannot be redistributed as an original. Replies and forwards to distribution-only messages require the recipient's own sending mailbox, including during sender selection and send revalidation. This capability has been tested in an isolated database; the Pangoo working database has not been migrated by this change.

`mailAccounts.deleteAccount` accepts `accountId` and the current `version`. Only the owner with mail/delete permission can remove a disabled, disconnected IMAP/Zoho binding without saved credentials. The transaction locks and rechecks the binding, rejects legacy/OAuth associations and checks mail copies, sync records, drafts, attempts, distribution, grants, aliases, settings and folder-linked messages without read-scope filtering. Existing business records prevent deletion; only empty folder metadata cascades. The operation never contacts the provider, deletes provider mail, enables sync, or distributes messages. The settings page requires explicit confirmation. Disconnect remains available for disabled accounts that still retain credentials.

`google.recipientSuggestions` accepts optional `source` (`contact`, `history`, `user`) before deduplication and truncation, preserving the existing mixed-source default. The compose colleague picker restricts `source=user` to enabled workspace members. `source=history, excludeContacts=true` omits readable private-customer contact addresses from the bounded recent correspondents used by the compose sidebar. Both paths retain workspace membership checks, scoped contact reads and `readableMailMessages`; historical Bcc recipients remain excluded. The full customer picker uses the existing paginated `contacts.list` read scope. No contact, customer or mail write is performed by these queries.

`customerPool.selectionIds` is a read-only query under the same current public-pool all-read permission and list filters as `customerPool.list`. It returns all matching public company IDs in stable ID order, ignoring page and sort. Both paths share the filter builder, including contact/inquiry access checks. No history, task or customer write occurs. The 200-customer mutation limit applies to execution, not selection.

## Legacy Zoho deletion reconciliation

Legacy default-account association compares mailbox addresses and local SMTP sender addresses case-insensitively. It changes only mailboxAccountId, preserves copy identity and state, and does not infer a folder-specific source for ambiguous legacy copies.

Legacy zohoMailbox sync reconciles copies only when a mapped MailboxAccount
provides a reliable identity. The exact user/account/legacy-folder source and
a null copy folderId distinguish it from new mailboxAccountFolder copies.
Legacy cursor storage stays in zohoMailboxFolder. Existing two-observation
deletion confirmation, duplicate UID replacement and re-ingestion recovery
apply without migrating or guessing unscoped source=zoho history. No provider
network behavior has been verified while external mail remains disabled.

## Admin-managed accounts

When the access policy is enabled, product capabilities come from the member's
configured role grants. Every built-in role ships all eight product
capabilities at scope `all` (read, create, update, delete, export,
edit_code_create, edit_code_update, manage), so any member holding a role can
open the product catalogue and work with it; owners and admins reach the same
capabilities through their system role. Product stays a role grant rather than
an implicit membership right, so a custom role can still be narrowed in
Settings → Access; a newly created role starts with the full product
capability pre-selected for that reason. Workspaces created before this rule
are backfilled with
`cd packages/db && bun run db:grant-product-access` (dry-run by default,
`--apply` writes and records `role.backfill-product` in the access audit).
Disabling the policy retains the existing compatibility mode.

Owners and admins create sign-in accounts with `access.createAccount`: email,
name, an initial password of 8–128 characters, roles and teams. One transaction
creates the user, a Better Auth `credential` account hashed with the configured
Better Auth password hasher, a `member` workspace role, the `accessMember`
assignment and an audit entry without the password, accepts any pending
invitation for that address and bumps the policy version. An existing address
in any letter case is CONFLICT. Once fine-grained access has been initialized
at least one role is required. Sign-up through Better Auth stays disabled; the
allow-list does not apply to admin-created accounts.

`access.resetPassword` sets a new password and deletes the person's sessions.
Admins may reset members; only an owner may reset an admin or owner; nobody
resets their own password here. People change their own password through
Better Auth's `changePassword` from Settings → General, which signs out their
other sessions.

`access.disable` takes effect immediately whether or not the person still owns customers.
`access.ownedCustomers` returns the count and first 200 ids of their private,
non-recycled customers, and the members page moves them in batches through the
existing `customerOwnership.prepare`/`transfer` path, re-reading the owned set
before each batch so a retry after an uncertain failure cannot repeat work.

`access.deleteAccount` removes a local sign-in identity after private non-recycled
customers have been transferred. It refuses self-deletion, cross-workspace
memberships and insufficient current administrator privileges; only an owner
may delete an admin or owner. The transaction locks policy and workspace
membership rows, checks privileges again, revokes sessions and credentials,
removes membership and incoming access grants, consumes pending invitations,
and cancels pending Agent tasks. The disabled historical user row and business
records remain; its email becomes an internal accounts.invalid address, allowing
the original address to be registered again with a new user id. The audit entry
contains no password. The members page requires explicit confirmation.

The local preview assigns ordinary members the additional `access-public-reader`
role with only `customer_pool/read/all`. Existing grants and the policy enabled
state are preserved. The create-account form preselects this role when present;
admins can adjust it. This does not grant pool update or claim rights.

An explicit `customer_pool/read/all` grant also permits public-pool reads when
the fine-grained policy switch is disabled. With that switch disabled, owners
and admins retain their existing read access; members without the explicit
grant are denied. The API refreshes effective access before checking it, and
the list/detail panels use the same helper. Update, claim and mail/contact
visibility checks retain their existing rules. SQL integration coverage checks
that revoking the role takes effect and that the read grant does not permit
claiming a customer.

After a successful password sign-in, the browser navigates to `/` with a full
document request. This lets the server resolve the new session and workspace
without racing a client-side route replacement against a refresh of the stale
unauthenticated route.

## Calendar sync paging

Calendar sync reads at most five pages per tick. A tick that stops mid-window saves a JSON cursor holding the page token, the sync token (if any) and the original timeMin/timeMax, and settles RUNNING; the next tick continues that exact request. A finished pass saves the bare nextSyncToken and settles IDLE. A bare legacy cursor is still read as a sync token. Cursor writes compare against the cursor the tick read, so a concurrent tick's cursor is not overwritten. An expired page or sync token (410) clears the cursor and the window restarts. Cancelling an event removes only that account's link; the event is deleted when no account still holds it.

## SSO registration and trusted origins

Registering an OIDC provider fetches the issuer's discovery document only from an origin in Better Auth's trustedOrigins, which this app builds from APP_URL and API_URL. A public IdP whose origin is not listed is refused with a 400 before any request is made. Untrusted, mismatched-issuer, incomplete and missing discovery documents return 400; an unreachable issuer returns 502. Nothing is saved on failure, the client secret is never returned, and a duplicate provider id leaves the saved row unchanged. Removing a missing provider is 404. This is verified locally against a mock issuer; a real IdP still needs its origin trusted.

## Customer mail Tips

`customerMailTrail.tips` is the user-approved local mail-work view, not an
original-site recommendation algorithm. It reads existing MailWork owned by
the caller, linked directly to the customer, in NEEDS_REPLY or overdue WAITING
state, excluding active snoozes. Customer-mail-trail access and opportunity
boundaries apply; public-pool Tips require all-read, visible pool contacts and
the caller's own mailbox copies. Personal CRM trash, deleted messages and
provider-deleted copies are excluded. Display fields come from the latest
readable message. The read does not generate tasks or reconcile receipts.

Pages contain ten conversations with a customer/user-bound keyset cursor on
enrolledAt/threadId and a fixed query timestamp. Total and page use a read-only
RepeatableRead transaction. The client isolates customer and permission caches,
polls every fifteen seconds, hides stale rows after errors and links to the
existing mailbox. No database migration or sending capability is required.

`customerMailTrail.unopenedTips` follows the original site's "mail not viewed"
Tips: the caller's own tracked send attempts that SMTP accepted (ACCEPTED or
PARTIAL) at least two days before a fixed query timestamp, with no recorded
open, and with an accepted recipient that matches one of the customer's
contacts case-insensitively. Rows list only those matching recipients, newest
first, ten per customer/user-bound keyset page, under the same authorization
and public-pool contact visibility as Tips. Opening tracking requires real
sending and `MAIL_TRACKING_PUBLIC_URL`; without them the list stays empty. The
read writes nothing.

## Public-pool profile editing

`customerPool.updateProfile` edits an explicit ordinary-profile field whitelist,
requires current `customer_pool.read` and `customer_pool.update` with all scope
(or the existing owner/admin compatibility path), and refuses edits when the
workspace pool-contact display setting is false or absent. The serializable
transaction rechecks membership, disabled status, public state, pool version and
the expected update timestamp, applies the existing duplicate policy, and writes
real field history and an audit atomically. It never assigns owners, groups,
pool state or customer numbers. This permission rule was approved for the local
implementation; original-site parity is still unverified.

`customerPool.composeRecipient` requires current public-pool read and contact
visibility, returns a primary contact with an email or the first readable contact
with an email, and is independent of contact-list pagination. The UI additionally
requires mail-create permission and a sender capability. Browser component tests
mock sender capability and block transmission; preview mail-sending settings stay
disabled.

## Customer list view preferences

`companies.listPreference` and `companies.saveListPreference` store hidden
columns, column order, sort and direction per user and per view: `scope:mine`, `scope:all`,
`scope:followed`, `segment:<id>` for the caller's own saved segment, or
`dimension:group`, `dimension:contactWindow`, `dimension:customerStage`, `dimension:continent` for a shared preference per sidebar dimension, or
`pool:all` / `pool:followed` with public-pool all-read permission. Saving
requires the version last read and returns CONFLICT otherwise; another user's
or a deleted segment is NOT_FOUND. Explicit `hide`, `sort` and `dir` URL
parameters override the stored view, and changing a setting saves it and
removes that URL override. Versioned updates use an atomic conditional write; competing first creates return
CONFLICT. Legacy inputs without columnOrder preserve the saved order. The UI
serializes rapid edits, uses current cached values and stops queued writes on
conflict or revocation.

The followed-customers view (`scope=followed`) without an explicit or saved
sort follows the original site's help-center rule: customers whose
`lastActivityAt` is later than the caller's follow time come first, newest
activity first, then the rest by follow time, newest follow first. The ordered
ids are computed over the filtered followed set, then the page rows are read by
id. What counts as an activity update and the direction of the follow-time
order are local interpretations; the help center does not define them. An
explicit sort, saved view sort or URL sort replaces this order.

## Customer timeline calendar groups

`activities.customerTimeline` returns `groups: { key, label, count }[]` and a
`groupKey` for each row. The current calendar month is labeled `recent`, other
months in the same year use month labels, and previous years remain annual.
Group counts use the complete filtered result, including unloaded rows.
Calendar grouping retains the requested personal mail time zone; all-day
meetings retain their stored UTC calendar month and year. The optional cursor
`groupingAt` freezes the first page's grouping reference across month or year
rollovers. Message visibility, sorting and keyset pagination retain their
existing boundaries. UI localization supplies Recent, Chinese month names and
year labels.

## Customer latest activity list projection

`companies.list.rows[].latestActivity` is `{ kind, text, at }` or null. Kinds are
`mail-in`, `mail-out`, `note`, `meeting`, `task` and `other`. Ordinary activities
use `occurredAt ?? createdAt`; mail uses the latest readable message's `sentAt`.
Mail subjects stay literal; empty subjects fall back to an 80-character snippet.
Follow-up previews strip markup and use at most 80 Unicode characters.
For imported `EMAIL` activities with `meta.okkiMigration.sourceType = "邮件"`,
source subjects beginning with `发送给` or `收到` project as `mail-out` or
`mail-in` respectively; other ordinary email activities retain `note`. Preview
text still comes from body or subject. This read does not rewrite stored data.
List rows also return the recorded nullable IANA `timezone` for local-time display.

Message-level mailbox visibility, business-role read permissions, the
non-follower mail setting, customer followers and the opportunity boundary all
apply before choosing the latest entry. Unreadable mail is skipped, including
for workspace administrators. Public-pool customers have no mail projection.
Deleted messages are excluded. Thread-cached subjects, snippets and dates are
not used. Queries batch the current page; their count does not grow per row.
No migration, provider request or background task is needed. The existing
`lastActivityAt` relative-time column retains its previous behavior.

## Logging: use the Nest logger, attach fields, never `console.log`

Logging lives in `apps/api/src/logging`. `ContextLogger` extends Nest's
`ConsoleLogger` and is installed in `main.ts`, so `new Logger(Thing.name)`
anywhere in the app picks it up. **Format and level are not configurable** —
they follow `NODE_ENV`: JSON at `log` and above in production, colourised with
`debug`/`verbose` locally.

- **Attach data as one object, not extra arguments.** Nest prints one line per
  argument, so `logger.log("Saved", { userId })` emits two lines. Write
  `logger.log({ message: "Saved", userId })` instead — the fields are hoisted to
  the top level in JSON and rendered after the text in development.
- **Errors pass the stack as the second argument**:
  `logger.error({ message: "…" }, error instanceof Error ? error.stack : String(error))`.
  Handing Nest the error object instead prints it as a second message and drops
  the trace.
- **Every request carries a `requestId`**, generated (or taken from an inbound
  `x-request-id`) by `RequestLoggerMiddleware`, returned on the response header,
  included in error bodies, and stored in `AsyncLocalStorage` so every log line
  during that request is correlated. `UserContextInterceptor` adds `userId` once
  the auth guard has resolved the session.
- **Better Auth routes are logged through its `middleware` option**
  (`BetterAuthModule.forRoot({ auth, middleware: logAuthRoute })`). It mounts its
  handler straight onto the HTTP adapter during module configuration, before
  Nest applies anything from `MiddlewareConsumer`, so `/api/auth/*` would
  otherwise never reach the middleware. `LoggingModule` must stay **first** in
  `AppModule`'s imports for the same reason.
- **Never log headers, query strings, or request bodies.** They routinely carry
  session cookies and personal data. Log the specific fields a handler knows are
  safe.
- **Prisma statement logging is opt-in** via `PRISMA_LOG_QUERIES=true`, and is
  emitted at `debug`. It is off by default because it buries every other line
  under a wall of `SELECT`s. Bound parameters are dropped even when it is on.
  Prisma warnings and errors always flow through the app logger via
  `PrismaLogBridge`; outside the API (seeds, scripts, the Next.js app) they fall
  back to the console sink in `packages/db/src/client.ts`.

## Intelligence never lives in the API

This is an **agentic-first platform**. The API serves HTTP, auth, tRPC and the
Google sync. It does not research, enrich, score, summarise, match identities or
decide anything about a person or a company — not as a fallback, not "just the
cheap bit", not behind a flag. That work belongs to the eve agent in
`apps/agent`, which owns the vendor clients, the confidence model and the
writes.

Nest's half of the contract is to **report that something happened** — a thread
was ingested, a company was created, an attendee is unknown — and let the agent
decide what it means. A Nest service that calls an enrichment API is a bug, and
the reason is in the tree: two identity matchers were copied across `apps/api`
and `apps/agent`, and the copies silently drifted until one of them matched
every employer on earth. See
[`docs/plan/contact-intelligence-agent.md`](./plan/contact-intelligence-agent.md).

`apps/api/src/enrichment/` is gone. What replaced it is
`apps/api/src/agent/agent-trigger.service.ts` — one service with one verb, which
writes an `AgentTask` row saying *this happened* and why it might matter. A row
rather than an HTTP call: the agent leases work from that table already, so the
row *is* the message, and it survives the agent being down, redeployed, or
slower than the request that produced it.

If you are about to add a vendor client to `apps/api`, you want
`apps/agent/agent/lib` instead.

### Model-provider settings stop at the Agent seam

`settings.aiStatus` returns the workspace AI state and whether the member can manage it. Workspace owners and admins save the switch with `settings.setWorkspaceAi`. The change and its audit entry commit together. Existing workspaces start enabled. New generation requests return `PRECONDITION_FAILED` while off, and the Agent checks the setting before handling research, verification, and background work. Saved analysis and usage history remain available.

The Settings router may list, save, activate, test and remove model-provider
configuration. That does not make Nest a model client. It authorizes owners and
admins, normalizes provider presets, encrypts API keys, writes
`AgentModelProvider`, and returns only a masked hint.

A connection test crosses the authenticated Agent bridge through
`AgentProviderVerificationService`; the Agent constructs the provider adapter
and makes the test generation. The API never imports a model SDK and never
interprets a provider error. Research-provider verification follows the same
seam: configuration is data, while exercising an intelligence capability
belongs to the process that owns it.

## There is exactly one organization, and it is not a tenancy boundary

This is an internal tool behind Google sign-in, and it is **single tenant**.
There is no `x-organization-slug` header, no org context interceptor, no
org-scoped cache keys, and **no `organizationId` on any CRM record**. A company,
a contact, a deal and an activity are scoped by nothing, because there is
nothing to scope them to.

What does exist is a **singleton workspace**: the Better Auth `organization`
plugin, holding one row whose id is the literal string `workspace`
(`WORKSPACE_ID`, defined in [`@crm/db`](../packages/db/src/workspace.ts) and
re-exported by `@crm/auth` — the agent reads workspace rows and does not depend
on the auth package, and one id must not be two strings). It is there to answer
three questions a CRM has to answer about *itself* — what is this company
called, who works here, and what do we sell — and for nothing else.

- **The id is a constant, never a parameter.** Every read says
  `where: { id: WORKSPACE_ID }`. The moment a function takes an
  `organizationId`, the plugin has become tenancy plumbing and the rule above
  is broken. If you are porting something from the Comp AI MVP, delete the org
  threading rather than stubbing it — an `organizationId` that is always the
  same value is a column, an index and a `where` clause that buy nothing.
- **Signing in is the join, and there is no invite flow.**
  `ensureWorkspaceMembership` runs in `databaseHooks.session.create.before`, so
  the workspace and the caller's `Member` row exist by the time any request is
  served. `ALLOWED_SIGN_IN` already decides who may sign in; an invitation
  would be a second, quieter answer to the same question. The plugin's
  `invitation` table is created because the plugin owns its own schema — it is
  unused, and nothing in this repo writes to it.
- **The first account is the owner; everyone after is a member.** When the
  workspace row is created the hook enrols *every user that already exists*,
  oldest first as owner — otherwise an install that predates the plugin shows
  an empty Members page until each person happens to sign in again, which looks
  identical to being broken.
- **`ensureWorkspaceMembership` degrades, it does not throw.** A failure there
  would fail the session create, which is to say it would lock everyone out of
  the CRM to protect a settings page. It logs, returns `undefined`, and the next
  sign-in retries — the hook runs on every session, so it is self-healing.
- **Permissions are read from one place.** `canRenameWorkspace` and
  `canChangeRole` in `@crm/auth` are what the service enforces *and* what the
  UI disables its controls on, so the button and the 403 can never disagree.
  They match the plugin's own default statements — owner and admin — rather
  than inventing a second model beside it. `WorkspaceService` adds the one
  invariant the plugin has no opinion about: **the last owner cannot be
  demoted.** It is enforced in a transaction that takes `FOR UPDATE` on the
  owner rows before counting them, because counting and then updating is two
  statements: two admins demoting the two remaining owners at the same moment
  both counted two and both wrote, and a workspace with no owner is a workspace
  nobody can rename or hand back. The lock makes the second one read the first
  one's result and refuse.
- **Reads and writes go through tRPC, not `authClient.organization.*`.**
  Renaming the workspace is data, not authentication, so it belongs on the data
  surface with everything else — see the next rule.
- **The name and the website are asked for once, at the door, and there is no
  skipping it.** Both fields are `required` in the form *and* in
  `updateWorkspaceInput`, so the website cannot be dropped later from the
  settings page either — a CRM that knows what we sell on Monday and not on
  Tuesday is worse than one that never knew. The gate only catches somebody who
  could *answer* it (`canRename`), so a member never meets a form they are
  forbidden to submit, and it posts the same `workspace.update` mutation as the
  settings page rather than a second write path.
- **The state is `onboardedAt` inside the organization's `metadata`, not a
  column beside it.** The plugin ships that blob and owns the table; a second
  timestamp column is a second place the same fact is recorded, and the two
  drifted the first time somebody wrote a website through a revision of
  `WorkspaceService.update` that predated the column. A row with a name, a
  website and a null timestamp is a workspace that has plainly answered the
  question and is asked it forever. `isOnboarded` and `markOnboarded` in
  [`@crm/db/workspace`](../packages/db/src/workspace.ts) are the only readers
  and the only writer; `markOnboarded` keeps the first answer and preserves
  every other key, because the blob is the plugin's, not ours.
- **The gate is `proxy.ts`, and it asks the server on document requests and
  entry paths.** It used to live in `(app)/layout.tsx`, with a second, opposing
  redirect on the `/onboarding` page to stop the first one looping — two
  redirects pointing at each other is not a gate, it is a latch waiting for the
  two reads to disagree.
  - **`getSessionCookie()` decides signed-in, not a session lookup.** That is
    Better Auth's documented optimistic check for proxy, and it is all a
    redirect needs; every page behind it still resolves the real session
    server-side through `requireGoogleAccess()`.
  - **Nothing is cached in a cookie, and that is the second thing this got
    wrong.** The answers were kept in httpOnly `crm.onboarded` and
    `crm.research` markers with a year's life, on the reasoning that they
    change once in the life of an install. They do not: reset the database and
    both facts revert while the browser goes on insisting the gate was
    satisfied — so a fresh workspace was never asked to name itself and never
    asked for a key, and nothing anywhere said why. A cache with no
    invalidation is only correct for a fact that cannot go back, and neither of
    these is one.
  - **Both reads run concurrently**, so asking every time costs one round trip
    rather than two. Which question is asked *first* is still decided in order
    — a rep who has not named the workspace is sent to `/onboarding`, not to
    the key form — but there is no reason to wait for that answer before
    starting the other read.
  - **Only document requests and entry paths ask the two gates.**
    `isInAppNavigation` lets signed-in Next.js client transitions and
    prefetches (`rsc: 1`) through without querying the workspace or research
    gate, unless the path is `/`, under `/onboarding`, or one of the unprefixed
    legacy `SECTIONS` (`/companies`, `/contacts`, `/deals`, `/mail`,
    `/settings`). In-app RSC navigations are already under `/<slug>/…`, so
    skipping the gates saves two API round trips per navigation while
    `app/(app)/[slug]/layout.tsx` still enforces the slug check. Forging the
    `rsc` header has no security impact: the session cookie check runs before
    it, and every page still resolves the real session server-side. The side
    effect is that after a workspace rename, an in-app navigation via a stale
    client-held slug link hits the layout's `notFound()`, while a full-page
    load still redirects to the new slug.
  - **If the cost ever matters, cache it in the API**, where there is a place
    to invalidate from: `settings.setResearchProvider` and `WorkspaceService.update`
    are the only two writers, and `cache-manager` is already the documented
    pattern for exactly that shape. Do not put it back in the browser.
  - **`/sign-in`, `/grant-access` and `/eve` are ungated.**
    `requireGoogleAccess()` redirects to `/grant-access`, so gating it would
    ping-pong against the onboarding redirect for anyone who signed in without
    both scopes.
  - **`/sign-in` is the only path a stranger may read**, and that list is a
    different one from the ungated paths above. `/` joins it only when
    `IS_MARKETING` is set: the landing page in `app/(landing)` markets *this*
    product, so an install that is somebody else's sends a stranger arriving at
    the root to `/sign-in` rather than to a page selling them a CRM they are
    already running. See
    [the environment rules](./environment.md#the-landing-page-is-a-flag-and-it-is-off).
    - **The flag is read per request, not captured at import.** `isMarketing()`
      in `apps/app/lib/env.ts` is a function for that reason — `proxy.ts` runs
      in the Node runtime, so the variable is a live read, and a deployment that
      changes it does not need a rebuild to be believed.
    - **It changes nothing for anyone signed in.** A rep at `/` is sent to their
      workspace by `appPath` either way, so the flag is exactly one decision:
      what a stranger at the root is shown.
  - **An unreachable API fails open.** Each read returns `unknown` on a
    non-200, a timeout or a parse failure, and an unknown gate lets the request
    through. The alternative is an install that cannot reach its own API
    redirecting every request to a form that cannot be submitted.
- **There is a second gate behind the first**, `/onboarding/research`, which
  asks which research provider gives the agent somewhere to look — see
  [the environment rules](./environment.md#the-research-provider-is-saved-not-deployed).
  It is the same shape as the onboarding gate: a read
  (`settings.researchProvider`), a `required`/`settled`/`unknown` answer, and
  fail-open on an unreachable API.
  - **An unknown research answer does not hold a rep at the root.** With the
    access policy enabled, a member without settings permission reads
    `settings.researchProvider` as FORBIDDEN. Once the workspace answer is
    settled with a slug, the proxy still moves that rep into the workspace;
    only an explicit `required` sends anyone to the provider form. Requiring
    both answers to be settled left such members on the landing page after
    signing in.
  - **The order is fixed and the second read is not made early.** A rep who has
    not named the workspace goes to `/onboarding` and
    `settings.researchProvider` is never called. The test pins that call count
    at zero.
  - **There is no Skip.** The form can choose Tavily's official keyless mode,
    which requires no account or secret, so there is no reason to strand future
    companies in `PENDING` with no source configured.
  - **Settings → General is the same write.**
    `settings.setResearchProvider` is posted by both. Keyed configurations are
    checked over the Agent bridge and encrypted before persistence; Tavily
    keyless stores only the provider choice. See
    [the environment rules](./environment.md#the-research-provider-is-saved-not-deployed)
    for why the vendor call belongs to the Agent.
- **The name arrives as a placeholder, not as an answer.** A workspace is
  created as `DEFAULT_WORKSPACE_NAME` — the literal string `CRM` — and the field
  is empty with that behind it. It used to be derived from the sign-in domain,
  which put `Trycomp` in the box as though somebody had typed it, and a guess
  presented as an answer is a guess that gets accepted.
  - **Anything printing the name beside the product name has to allow for
    that.** The header renders `<name> CRM`, so the placeholder read `CRM CRM`
    until somebody typed something else. `workspaceLabel` in
    `components/app-header.tsx` tests the name rather than comparing it to the
    default, because a workspace genuinely called `Acme CRM` has the same
    problem and no comparison to `DEFAULT_WORKSPACE_NAME` would catch it.
- **The name is also the URL, and `workspaceSlug` is the one thing that says
  so.** The CRM is served under the workspace's slug — `/comp-ai/companies`,
  never `/companies` — which is what leaves `/` free for the landing page in
  `app/(landing)`. It is a **cosmetic** prefix and it is emphatically not the
  tenancy this file spends its first paragraphs refusing: no read takes it, no
  record carries it, and the app resolves every query through `WORKSPACE_ID`
  exactly as before. It exists so a rep reads their own company's name in the
  address bar instead of somebody's route table.
  - **The slug is the plugin's column, derived from the name.** Better Auth's
    organization plugin owns `organization.slug` and enforces its uniqueness, so
    that column is the answer and `workspace.get` returns it verbatim. What is
    derived is what gets *written*: `workspaceSlug(name)` in
    [`@crm/db/workspace`](../packages/db/src/workspace.ts) is the single rule,
    applied by `WorkspaceService.update` on a rename and at create. Deriving on
    *read* instead was the tempting shortcut and it is wrong the moment anything
    else — the plugin, a script, a future admin UI — writes the column: two
    answers to one question, and the URL a rep bookmarked disagreeing with the
    row.
  - **`ensureWorkspaceMembership` reconciles it**, in the same
    `databaseHooks.session.create.before` hook that already guarantees the
    workspace row and the caller's membership exist. That is what backfills an
    install created before the slug meant anything — its row says `workspace`
    and its name says `Comp AI` — without a migration that would restate the
    slug rule in SQL. It writes only when the two disagree, and it degrades like
    everything else in that hook.
  - **A slug never collides with a route the app serves.** `RESERVED_SLUGS`
    holds them — `sign-in`, `onboarding`, `settings`, `companies`, and the rest
    — and a name that slugifies onto one gets `-crm` appended. Without it a
    company called Settings has a CRM it cannot reach, and a static route in
    `(landing)` wins over `[slug]` silently.
  - **The proxy puts the slug on, and it is the only thing that does.** A path
    with no slug is a link that predates the move (`/companies`); a path with
    the wrong one is a stale bookmark from before a rename. Both are the same
    request with the wrong front on it, so both are redirected onto the current
    slug with the query string intact, rather than 404ing at somebody who did
    nothing wrong. `app/(app)/[slug]/layout.tsx` is the backstop and
    `notFound()`s on a mismatch the proxy could not read the slug to correct.
  - **A signed-in rep does not see the landing page.** `/` resolves to their
    workspace, which is what keeps every `callbackURL` and post-onboarding
    `redirect("/")` in the codebase correct without any of them learning what a
    slug is. There is one place to change that if the landing page should ever
    outrank the CRM: `appPath` in `proxy.ts`.
  - **Renaming moves the URL, so the form moves with it.** `workspace.update`
    returns the new slug and `workspace-form.tsx` replaces the current location
    onto it. Without that, saving a rename leaves the browser sitting on a slug
    that no longer resolves, and the next navigation 404s at the person who just
    renamed their own company.
- **The website is the field with a consequence.** Saving it queues the agent's
  `workspace-profile` task, and what comes back is read into the opening context
  of every session the agent runs — see
  [the agent's rules](./agent.md#every-session-also-knows-who-we-are). The API
  writes the row and decides nothing about it, which is what keeps this on the
  right side of the first rule in this file.
- **It is a hostname, and `normalizeDomain` is the one thing that says so.**
  `WorkspaceService.update` runs the field through the same helper a company's
  domain goes through (`apps/api/src/companies/domain.ts`) and rejects what
  comes back null, so the message about entering `acme.com` is now true — it
  used to strip `https://` and a trailing slash and store whatever was left,
  which meant a typed sentence was accepted, marked the workspace onboarded,
  and sent the agent to research a website that does not exist. A second
  hostname rule beside that helper would be a second answer to one question.
  The value is stored canonical (lower case, no `www.`, no path), so saving a
  website that was previously stored uncanonically counts as a *change*: the
  existing `WorkspaceProfile` stops matching and is dropped by `profileOf`, and
  the same save queues the research that replaces it. That is the intended
  order — a profile that no longer matches the website is a description of the
  company we used to be.

## SSO is a row, not a deployment

Google is the sign-in method a clone starts with. An install that has its own
identity provider adds one on **Settings → SSO**, and the whole of that
configuration is an `ssoProvider` row written by Better Auth's
[`sso` plugin](https://www.better-auth.com/docs/plugins/sso) — not an
environment variable, because a self-hoster's admin cannot redeploy.

- **OpenID Connect only.** `apps/api/src/sso` registers a provider from an
  issuer, a client id and a client secret; everything else — the authorization,
  token, JWKS and userinfo endpoints — is read from the issuer's discovery
  document at registration time. The plugin can do SAML as well and there is
  deliberately no UI for it: SAML needs an X.509 certificate and an SP signing
  key this app has nowhere to generate or keep, and a half-configured SAML
  provider fails at the IdP with an error nobody here can read.
- **The provider belongs to the workspace, and the id is still a constant.**
  `SsoService` passes `WORKSPACE_ID`; it is never an input. That is also what
  gives the plugin's own `sso/register` its permission check for free, and
  `canConfigureSso` in [`@crm/auth`](../packages/auth/src/sso.ts) is the second
  half — the same owner-or-admin answer the settings page disables its button
  on, beside `canRenameWorkspace`.
- **The management surface is tRPC; signing in is not.** Listing, adding and
  removing a provider is configuration, so it goes through `sso.*` like every
  other read and write. `authClient.signIn.sso()` stays on the auth client,
  because that one *is* authentication.
- **`sso.signInOptions` is the one public procedure in the app.** The sign-in
  page is unauthenticated and has to know what it may offer, so it returns each
  provider's id and the name to print on the button, plus whether a Google
  client is configured at all — nothing else. `sso.list` carries the issuer, the
  domains and the last four of the client id, and it — like `sso.settings`,
  `sso.register` and `sso.remove` — takes `AuthMiddleware` at the method rather
  than the router, which is what leaves `sso.signInOptions` open. A client
  secret is never read back out of any of them.
- **It is the API's answer, not the app's.** Both processes read one `.env`, but
  `/api/auth/*` is served by the API, so whether Google sign-in works is a fact
  about *its* environment. The app asking itself would be right until the day
  the two are deployed with different configuration, and then it would offer a
  button that 500s.
- **An install with neither says so.** No Google client and no provider is not
  an empty sign-in page: it is the one state where the reader is the person who
  can fix it, so `/sign-in` names the two variables to set. A read that *fails*
  is different and must not print that — an unreachable API is not a missing
  configuration, so the page falls back to offering Google.
- **A configured provider replaces the Google button, it does not disable
  Google.** `/sign-in?method=google` still offers it. Hiding is the point —
  locking an admin out of their own CRM because they typed an issuer URL wrong
  is not. It only offers it when there *is* a Google client, so the escape hatch
  is never a button that cannot work.
- **Signing in with an IdP does not cost you Gmail.** Google is two separate
  things here — a way to prove who you are, and a mailbox to read — and an
  install that replaced the first still wants the second. So Gmail and Calendar
  are a *connection* for an SSO rep, not a condition of entry: `needsGoogleGrant`
  in [`@crm/auth`](../packages/auth/src/scopes.ts) walls only an account whose
  sole sign-in row is Google, and Settings → Connections carries the button that
  links one. See [the sync rules](./environment.md#gmail-and-calendar-sync).
- **`ALLOWED_SIGN_IN` still decides who gets in.** SSO says where someone
  authenticates; the allow-list says whether that address may have an account,
  and `databaseHooks.user.create.before` enforces it on an SSO sign-up exactly
  as it does on a Google one. Two questions, one answer each.
- **The plugin does not do the workspace join.**
  `organizationProvisioning: { disabled: true }`, because
  `ensureWorkspaceMembership` already runs on every session create. Two things
  enrolling the same person is two things to keep in step.

## tRPC is the data surface; REST is for auth and health

Everything the app reads or writes goes through `nestjs-trpc` routers under
`/api/trpc`, wired in `apps/api/src/trpc`. The remaining REST controllers are
`/api/auth/*` (Better Auth) and `/health`.

- **One router per module**, named `*.router.ts` so the codegen glob finds it,
  carrying `@Router({ alias: "…" })` and `@UseMiddlewares(AuthMiddleware)`.
  A router with no `AuthMiddleware` is public — there is no other guard.
- **Routers are thin.** They validate input with zod and call a service; the
  Prisma work lives in `*.service.ts`, which is also where a REST controller or
  a background job would call in.
- **Services throw Nest's `HttpException` family** (`NotFoundException`,
  `BadRequestException`, …). `DomainErrorMiddleware` maps those onto tRPC error
  codes, so a service does not need to know it is being called over tRPC.
- **Filtering, sorting and pagination happen in Prisma.** List procedures take
  the shared `listInput` (`apps/api/src/trpc/list-input.ts`) and return
  `{ rows, total, facetCounts }`. Never return a whole table and filter in the
  browser, and never interpolate `sort` into a Prisma field name — resolve it
  through `resolveOrderBy` against the columns that module allows.
- **The router type is generated**, not hand-written:
  `bun run --filter=api trpc:generate` writes `src/generated/server.ts`, which
  the app imports as `type { AppRouter } from "api/app-router"`. `bun run dev`
  keeps it in watch mode. If the app cannot see a new procedure, the generator
  has not run.
- **`src/generated/server.ts` is committed, and `build` must never regenerate
  it.** The generator ships a native binary that needs GLIBC 2.39 — newer than
  Vercel's build image — so a `build` task that depends on `trpc:generate` fails
  every deploy. That is why `apps/api/.gitignore` ignores `src/generated/*` with
  a `!src/generated/server.ts` exception, and why only `check-types` and `dev`
  run the generator. Regenerate locally and commit the result with the router
  change that caused it.

## Not every address on a thread is a person

`externalParticipants` (`apps/api/src/google/participants.ts`) is the one gate
between what Google returns and what becomes a record, and it has to throw away
three different kinds of thing before it gets to a lead: **us** (the allow-list
domains and the `User` table), **a decision a rep made** (`SuppressedContact`,
`SuppressedDomain`), and **an address no human has ever read**.

The third is `isMachineAddress`, and it exists because of a company called
`group.calendar.google.com` with one contact on it named "Interviews
scheduled". A secondary Google calendar is invited to an event as an ordinary
attendee — it is not flagged `resource`, the way a meeting room is — so it
arrived with a display name and a plausible-looking domain and the sync did
exactly what it does for a stranger at a customer: made a person, made a
company, and queued research on both.

- **A machine domain never becomes a company.** `isMachineDomain` in
  `apps/api/src/companies/domain.ts` sits beside `FREE_EMAIL_DOMAINS` because
  the two answer the same question — *is this host a company* — and
  `domainFromEmail` returns `null` for both. That is the load-bearing half:
  `companyForEmail` is the only way a company is derived from an address, so a
  caller that never heard of this rule still cannot create one.
  `.calendar.google.com` covers the shared calendars, the rooms, the imported
  ICS feeds and the holiday calendars in one entry.
- **It matches the *host*, never a substring.** `calendar.acme.com` and
  `sendgrid.com` are somebody's real company; only the exact hosts and the
  listed suffixes are refused.
- **An opaque local part is the second door.** `c_f5ec…@` and a bare UUID are
  identifiers, not names, and they come from providers whose infrastructure
  hostname we have not learned yet. The patterns are deliberately narrow — 24
  hex characters or a formatted UUID — because the cost of a false positive
  here is a real customer who is silently never filed.
- **It is not a suppression, and it leaves no row.** A rep can still type any of
  these into the quick-add form; the rule is only that the *inbox* may not
  decide they are worth a record. `SuppressedContact` is for a person a rep
  deleted, and writing one for a calendar id would be recording a decision
  nobody made.
- **The attendee list is filtered too.** `syncAttendees` drops the same
  addresses beside `attendee.resource`, so a shared calendar is not listed as
  somebody who came to the meeting.

Shared inboxes and the machines that send invitations are a separate list,
`isAutomatedAddress` — `sales@`, `noreply@`, `bookings@`. That one is about the
*local part*, and it is the reason `support@acme.com` never becomes a lead at a
company we do genuinely sell to.

## Deleting a record is a decision the sync has to respect

Each of the three records can be deleted from the three-dot menu in its sheet —
`contacts.delete`, `companies.delete`, `deals.delete`, one confirm dialog each.
There is no soft delete and no archive: a row a rep meant to be gone that is
still in every list, facet and count is worse than either.

**A deleted contact is remembered by address.** Deleting the row is not enough,
because the Gmail and Calendar sync creates contacts from whoever is on a thread
— so the next message from that person put them straight back, with a fresh
`identify` task behind them, and the rep's only recourse was to delete them
again every few days. `ContactsService.delete` writes a `SuppressedContact` row
keyed on the email, and `externalParticipants`
(`apps/api/src/google/participants.ts`) drops that address exactly as it drops a
domain in `SuppressedDomain` — one filter, one place, so the address is
invisible to contact creation, company auto-creation and thread attribution at
once.

- **It suppresses the address, not the person.** A contact with no email cannot
  be recreated by the sync in the first place — the sync only knows people by
  address — so there is nothing to write down.
- **The key is the address as the sync will see it: lower case.**
  `parseAddress` lower-cases everything Google hands us, so a rep who typed
  `Paula.Marchetti@Fernhill.com` into the quick-add form and then deleted the
  contact left a suppression nothing would ever match, and the next thread put
  them straight back — the exact loop the row exists to break. `normalizeEmail`
  (`apps/api/src/crm/values.ts`) is the one canonicaliser, applied where a rep's
  typing enters the system: `contacts.create`, `contacts.update` and the
  suppression written by `contacts.delete`. The conflict check on create and
  `allowAgain` both match case-insensitively so a row written before this rule
  still answers.
- **The address is taken from the delete itself, not from a read before it.**
  `contacts.delete` runs `tx.contact.delete({ select: { email: true } })` inside
  the transaction and suppresses what comes back, so the row it writes down is
  the address the contact had at the moment it ceased to exist. A pre-check read
  is a different question asked earlier: a rep correcting the address in one tab
  while another deletes the record left the old address suppressed and the new
  one open, which is the same recreated-contact loop wearing a different hat.
  It is also what supplies the name in the `reason`, and the 404 — a missing
  contact is now the delete's own `P2025` through `translate`, rather than a
  pre-check that a concurrent delete could pass.
- **The colleagues are untouched.** Only the deleted address is filtered, so a
  thread with three other people at that company still files against them. A
  thread where the deleted person was the *only* outsider files against nobody,
  which is the correct reading of "we do not track this person".
- **A rep can always add them back, and doing so lifts the suppression.**
  `allowAgain` runs on `contacts.create` and on an `update` that sets the email,
  **inside the same transaction as the write**. Outside it, a database blip
  between the two left a contact the sync still ignores, and the retry hit the
  "already uses that email" conflict — a record a rep can see and cannot fix.
  The rule is *not added back automatically* — somebody typing the address in is
  not the inbox making the decision for them.
- **Deleting a company does not suppress its domain.** Its people survive the
  delete with no company, and a domain-wide suppression would silently stop
  filing their email too. Turning off a whole domain stays the explicit control
  on Settings → Connections, where it says what it does.

**What the database does not cascade, the service does.** `AgentTask` and
`AgentEvent` carry a `contactId` and a `companyId` as plain columns with no
foreign key — they outlive the records they name on purpose, so the queue
survives a redeploy — which means a delete has to clear them itself. Leaving
them behind queues research about a person who no longer exists, and the
dispatcher spends a session finding that out.

**The stamps are then recomputed on the records the delete actually reached,
and no others.** Deleting a record deletes its activities, and `lastActivityAt`
on whatever else those activities touched is a cached maximum that nothing else
recomputes — a company whose only recent activity was on a deleted deal would
sort as though the work were still fresh, forever.

- **The affected set is read before the rows go, inside the delete's own
  transaction.** `ActivityStampService.targetsOf(where)` groups the activities a
  delete is about to destroy by each of their three foreign keys and hands back
  the ids; `recomputeMany` restamps exactly those rows, one `UPDATE … SET
  lastActivityAt = (SELECT MAX(…))` per table, which covers "has newer
  activities" and "has none left, so null" in the same statement. Reading it
  after the delete is not an option — the evidence is what was deleted.
- **A company's `where` follows the deals it takes with it**, `{ OR: [{
  companyId }, { deal: { companyId } }] }`. Deleting a company cascades to its
  deals and those cascade to their activities, so a surviving contact whose only
  activity hung off one of those deals would keep a stamp for work that no
  longer exists. `test/record-delete.integration.spec.ts` pins that branch specifically.
- **`recomputeAll()` is still there and is still right for a purge.** It rebuilds
  every stamp in the CRM with six full-table statements, which is what
  disconnecting Google and dropping everything it synced needs. It is the wrong
  tool for deleting one record: it made the cost of removing a contact a
  function of the size of the entire CRM, and it repaired rows the rep's action
  never touched.

**Recomputing runs after the delete has committed, so it logs rather than
throws.** The
row is already gone by the time the stamps are rebuilt; letting that failure out
reports a completed destructive action as a failure, the browser never
invalidates its caches, and the rep's retry answers `No contact with id …`. A
stale sort order is a smaller wrong than that, and the next delete or
reconnection recomputes it. The delete itself is still translated: a record
removed between the pre-check and the delete is the documented 404, not a P2025
escaping as a 500.

## Test classification

Name database and end-to-end specs `*.integration.spec.ts` or `*.e2e.spec.ts`.
Other `*.spec.ts` files are unit tests. The runner uses filenames, not imports:
Prisma types, enums, mocked clients and Nest testing modules do not by themselves
require a database. `test:unit` does not probe Postgres; `test:integration`
requires it.

## Freshness: invalidate the query, don't disable the cache

There is no HTTP response cache in front of tRPC. Freshness is TanStack Query's
job: a mutation invalidates the query keys it affected, and the list refetches.

- **Invalidate on the client, in the mutation's `onSuccess`** — but **through
  `useCrmCache()`** (`apps/app/lib/trpc/cache.ts`), not by listing keys at the
  call site. Say *what changed* (`cache.deal(id)`, `cache.company(id)`,
  `cache.contact(id)`, `cache.activity()`) and the module owns the fan-out. Twelve
  hand-written key lists is how they drifted: a stage change did not refresh the
  timeline entry it writes, creating a deal did not refresh the board, and nothing
  refreshed the overview, so a rep could close a deal and watch their own numbers
  not move. **A new mutation adds a call there, not a new list of keys.**
- **A deletion is `cache.removed(ref)`, and it is the one call that skips a
  key.** Everything a deletion can reach is refreshed together — the lists, the
  timeline, the dashboard, and the other records that named this one, since a
  colleague list and a deal's attendees both go stale the moment a contact goes.
  The deleted record's *own* `byId` entry is invalidated with
  `refetchType: "none"`, which is the one place that option is right: its query
  is still mounted for the moment it takes the sheet to animate shut, so a
  refetch asks the API for a row that no longer exists and the sheet reads the
  404 as "this record could not be loaded" on its way out. Marking it stale
  without refetching keeps the closing sheet quiet *and* stops the entry being
  served from cache — `staleTime` is 30 seconds, so leaving it untouched meant a
  rep who reopened the record from a stale link or the back button read half a
  minute of a record that no longer exists. One wide fan-out is right here
  because deleting is rare and touches more than any edit does.
- **Pass `{ settle: "record" }`** when the caller is an inline editor. The
  default waits for every affected view to refetch, which is right when the point
  of the action *is* the view changing (a card moving between board columns);
  `"record"` waits only for the edited record so the field's spinner clears as
  soon as the value under it is right, and lets the table behind the sheet catch
  up on its own.
- **An infinite query needs `pathKey()`, not `queryKey()`.** tRPC stamps the
  query type into the key, so `queryKey()` yields `{ type: "query" }` and
  `infiniteQueryOptions` caches under `{ type: "infinite" }` — the two cannot
  partially match, and invalidating with the wrong one is silent: it reports
  success, refetches the sibling non-infinite queries, and leaves the infinite
  one stale until a reload. `pathKey()` carries no type and matches both, which
  is what you want whenever a procedure is read both ways (`activities.timeline`
  is, as a paged history and as a pinned top-ten).
- **`cache-manager` is still there** (`apps/api/src/cache`, Redis when
  `REDIS_URL` is set) but it is used deliberately, per value, by services that
  want it — `AuthService.getProfile` is the model: read through, write on miss,
  and an explicit `invalidateProfile` on change. It is not a global interceptor,
  so nothing is cached unless a service asks for it.
- **Background writes the browser cannot see** — enrichment finishing, most
  obviously — are not invalidations at all, because no client action caused
  them. Poll for those: `refetchInterval` while the record's status is
  `PENDING`/`RUNNING`, and stop once it settles. Use `isEnriching()` and
  `ENRICHMENT_POLL_MS` from `components/crm/enrichment-status` so the rule is one
  definition. **A list polls too, not just the record sheet** — the company sheet
  polled and the companies table did not, so a newly added company's logo and
  industry appeared in the sheet and stayed blank in the table behind it until a
  reload.

## Private mailboxes and explicit sharing

Mail ownership is message-level: `EmailMessageSync.userId` records each mailbox
that received a copy. Legacy `syncedByUserId` is also treated as ownership and
backfilled by the mailbox-sharing migration. Missing ownership is not public.

`@crm/db/mail-access` is the shared permission boundary for API projections and
Agent history. Never authorize a thread and then return all of its messages:
subjects, snippets, counts, dates, attachments and search matches must also come
from visible messages. Workspace administrators have no mailbox-read bypass.

Department managers are the one role-based exception, and it is explicit. A
role whose `mail.read` grant has the `managed_department_tree` scope may read the
mailboxes of active members in the departments that user manages, including
child departments, through `mailSubordinates.*` only. The policy must be enabled.
Each request runs `assertSubordinateMailbox`, then swaps the reader's mail scopes
for the subordinate's own messages and mailbox accounts, so mail shared with the
subordinate by someone else stays hidden and nothing is writable. Attachment
downloads need the same scope on `mail.download`. The ordinary mail surfaces,
time-line projections and the Agent keep the reader's own visibility; the Agent
never gains subordinate mail.

`mailSharing.list/grant/revoke` shares the caller's synced mailbox contents,
including future messages, with another workspace member. Granting through this
legacy entry point adds reading and attachment downloads, never new sending
permission; an existing explicit sending grant is preserved. Shares are not
transitive and do not expose the owner's drafts. Fine-grained mailbox grants
separate reading, sending and attachment downloads, subject to the user's
business-role permissions. Reply and forward references use the actual sending
grant rather than mailbox ownership; copying original attachments still needs
download permission. Provider-mailbox mutations remain owner-only.

Legacy sharing changes and fine-grained mailbox changes use
`changeMailboxPermissions`: create a missing policy with its default disabled
state using `createMany`/`skipDuplicates`, lock the workspace policy row, mutate both grant
representations, cancel the recipient's unfinished Agent tasks, increment the
policy version and write the before/after audit in one transaction. Legacy
revocation removes the legacy share and clears all fine-grained flags, including
any independent sending permission, even if only the fine-grained grant exists.
The disabled grant retains an increasing version so a stale settings page cannot
restore revoked access. A missing or already revoked grant returns 404 without
lifecycle side effects; stale fine-grained updates also roll back. New reads and
old-draft sends must recheck access after revocation. Downloaded content, prior
Agent conversations and past copies into shared CRM records cannot be recalled.

Time-line email entries use visible-message projections rather than cached
thread bodies or metadata. Contact briefs/facts and enrichment events are
conservatively withheld when the associated record has mail the reader cannot
access, because historical derived content has no complete source provenance.
Shared CRM fields remain shared; this is not a retroactive privacy migration of
all historical business records.

The customer activity setting (`customerActivitySettings.nonFollowerMail`,
off by default) narrows customer and contact time-line mail further: when off,
only messages held by the customer's owner or followers count as customer
activity, and public pool customers show no mail activity. It is applied when
reading, never as a write filter, and it never widens mailbox access: the
reader's own visibility rule above still applies to every message.

Mail address conditions (`address`, `from`, `to`) match consecutive word
prefixes, following the original site: addresses and display names are split
into lowercase words on every non-letter, non-digit character and between
letters and digits, the condition is split the same way, and its words must
appear consecutively and in order within one address or one name, the last
word as a prefix. So `alibaba.com`, `alibaba co`, `alisou` and `service alib`
match `alisourcepro@service.alibaba.com`, `Yulia Kis` matches the name Yulia
Kiseleva, and `sourcepro`, `iseleva`, `Yul Kis` and `com alibaba` do not.
`fromSearch` holds the sender address and name and `recipientSearch` the To and
CC addresses and names (never Bcc), one line per address or name, each word
preceded by a space. A database trigger maintains both on every write of
`fromEmail`, `fromName` or `recipients`; nothing else writes them. A condition
without letters or digits matches nothing. Case folding of non-ASCII text
follows the database locale; a C-locale database folds ASCII only. Unlike the
original, a condition such as `76kis` is also split between digits and
letters, so it matches `76kiselev`. Failed-send snapshots use the same rule
in `mail-address-terms.ts`. The subordinate "recent correspondence" window
counts natural days in the reader's mail time zone, from local midnight of
the earliest included day, and includes every visible message, not only
customer-linked threads.

The mail time zone is the personal `timeZone` mail preference, an IANA zone
validated by `Intl`, defaulting to `Asia/Shanghai`. It cannot be set per
mailbox account. The client converts advanced-search dates to the start of the
chosen day in that zone and sends instants; the API does not read the browser
time zone for mail. Mail work due dates and other modules still use the
browser time zone.

Gmail cleanup removes the requesting user's Gmail sync ownership and clears
that user's legacy fallback only when no other source still establishes their
ownership. Another user's copy is retained, including an older copy represented
only by `syncedByUserId`. Migrated legacy ownership is eligible for Gmail cleanup
only with Gmail-only provider evidence; unknown or mixed provenance is retained
rather than guessed. Zoho/SMTP ownership is not removed by Gmail cleanup.
Disconnecting Zoho stops the connection but retains previously synced mail and
explicit shares; revoking those shares is a separate operation.

## Draft attachments and send snapshots

Draft mutations must participate in the same database row lock. Attachment
addition/removal first updates the owned, editable parent draft inside a
ReadCommitted transaction, then checks totals and changes the attachment rows.
A child write without the parent lock can race both the total-size check and
sending. The metadata and attachment changes commit or roll back together.

Sending claims SENDING and reads the full draft within one transaction, including
reference authorization and recipient validation. SMTP runs only after commit.
Never send a body or attachment list loaded before the claim: another edit could
have committed between those two operations. Saves and deletion retain their
atomic owner/status predicates, so they cannot overwrite or remove the claimed
snapshot.

Draft reads return an opaque `contentVersion`, a SHA-256 fingerprint of editable
recipient, subject, body and reply-reference fields. Updating an existing draft
requires `expectedContentVersion`; compare it under the parent lock and return
CONFLICT without a write if it no longer matches. Return the saved row from the
same transaction, not a later read that could pick up someone else's edit. This
is semantic equality, not a monotonic revision number; identical content keeps
the same token. Attachment-only changes do not invalidate a form save.

The public send/delete procedures require both the content token and the
attachment IDs last displayed by the caller. Check both against the locked
snapshot before SMTP or deletion. A form flush must not silently adopt an
unseen attachment list. Internal calls that omit these optional service
arguments retain current-snapshot semantics; interactive callers must supply
them through the validated procedures.

The compose save queue advances its token only after acknowledgement. A failed
save pauses later writes; retry reuses the last acknowledged token rather than
fetching a new token to overwrite newer content. Closing the dialog waits for
save success. Unsaved edits remain in memory, with an explicit copy action and
a confirmed local-only discard that does not delete the server draft. This is
not a durable browser backup or an automatic merge.

Only a typed, definite SMTP rejection may change a claimed draft to FAILED.
Unclassified errors, partial recipient acceptance and uncertain transport failures
must retain the SENDING lock; persist a safe explanation, never a raw SMTP error.
A failed SENT write after SMTP acceptance must not make the draft retryable. Even
if writing the explanation fails, the previously committed lock remains in place.
A confirmed SENT draft may retry local recording, never SMTP transmission.

Nodemailer's CONN marker is also used after DATA and on socket timeout; it is not
proof that transmission never started. A resolved sendMail promise may contain
rejected recipients: inspect accepted/rejected instead of reporting full success.
SMTP logs must omit recipient lists, subjects, bodies, credentials and raw errors.

Every new submission first commits an EmailSendAttempt with a unique Message-ID,
actual claimed mailbox, immutable content and attachment snapshots. SMTP runs
outside the transaction. Persist its outcome before updating the current draft;
late receipts must not change a newer attempt or downgrade confirmed acceptance
to an uncertain failure. Validate the expected sender before writing large
attachment snapshots. Snapshot transactions have a bounded 30-second execution
and 10-second acquisition budget; SMTP still runs after commit, never while
holding that transaction. A draft with a current attempt must not bypass the ledger
through the legacy SENT recording path.

Recovery belongs only to the owner and uses version CAS. Interrupted SUBMITTING
attempts require at least ten minutes and an explicit check before a decision.
A matching local sent copy is evidence, not acceptance for every recipient;
absence proves nothing. Unknown release requires acknowledgment of duplicate
risk. PARTIAL cannot release the whole draft: create a reviewed draft containing
only exact rejected, non-accepted recipients. Manual acceptance is labeled as an
owner declaration, not an SMTP receipt. Accepted attempts retry local recording
from their frozen snapshot, never SMTP. Do not automatically resend on restart.

Compile the full MIME before transmission and enforce its encoded size limit.
Bcc belongs in the envelope, not the raw headers. Disable file and URL attachment
fetching. Snapshot attachment downloads are owner-only; reject missing or
incomplete bytes, forbid inline active HTML/SVG content, and use no-store,
nosniff and a sandbox policy.

Gmail cursors carry mailbox identity, history ID, page token and capped-page
offset. Scope provider-ID deduplication to user, source and mailbox. Expired
history, changed UIDVALIDITY, incomplete batches and unavailable/unparseable
messages pause sync rather than advance past missing mail. Cursor writes must
include the previous cursor predicate. Provider errors are sanitized before
storage and presentation; a pending or failed refresh is not reported as success.
Initial Gmail connection watches new history; it is not a historical backfill.

Provider deletion hides a copy, never the message. Gmail `messagesDeleted`
marks the reader's copy `providerDeletedAt`. Zoho IMAP has no deletion event,
so each synced INBOX/SENT folder of a mailbox account compares the UIDs already
synced with a `UID SEARCH` of the same range. A first absence only sets
`providerMissingAt`; the copy is hidden on the second consecutive absence, and a
reappearing UID clears the marker. Messages flagged `\Deleted` but not expunged
still count as present. Before hiding, the folder is searched by Message-ID and
the copy is repointed to a surviving duplicate UID. A failed listing changes
nothing, at most 200 missing copies are handled per tick, and only that user's
copy in that account and folder changes. A message that returns under a new UID
restores the same copy. Moving mail to an unsynced folder is indistinguishable
from deletion. Legacy `zohoMailbox` connections are not reconciled.

Gmail user labels are provider folders, not CRM folders. Each sync reads
`labels.list`; visible `user` labels become `mailboxAccountFolder` rows keyed by
`providerId` with path `label:<id>` and a renamable `name`, and labels removed or
hidden at Gmail are dropped with their links. `emailMessageSyncLabel` links a
copy to all of its labels and is replaced from `labelIds` whenever a message is
fetched. A failed label listing leaves links unchanged. System categories are
not shown, nothing is written back to Gmail, and local `MailFolder`
classification is independent.

SMTP acceptance is not delivery. Neither Message-ID nor these locks provide
exactly-once delivery. Component, database and local MIME checks are not a
real-provider acceptance test. M0 local joint checks are recorded in
[the reliability progress](./plan/mail-reliability-progress-2026-10-04.md).
M1/M2 local checks, completed browser verification and external limits are recorded in
[the writing and work progress](./plan/mail-writing-work-progress-2026-10-05.md).

## Personal mail state and shared follow-up work

Read, star, CRM trash and archive mutations write `MailPersonalState` for the
current reader and the existing readable message IDs. Never update the legacy
message flags to implement a personal action. Messages without an override use
the legacy baseline; a later arrival does not inherit a prior thread operation.
No action marks, moves or deletes the provider's original mail.

Permanent deletion (`google.purgeThreads`, the `mail.purge` permission) removes
only the reader's own copy of threads already in that reader's CRM trash: their
`EmailMessageSync` rows, legacy `syncedByUserId` ownership and personal state.
A message nobody owns any more is deleted, an emptied thread goes with it, and
the activity stamps it touched are recomputed. Other members' copies remain.
The same transaction writes a `MailCopyDeletion` row per user and Message-ID,
and ingestion skips that copy on later Gmail, Zoho and backfill runs, because
re-ingesting an existing message recreates a missing copy. An explicit file
import is the user's own decision and lifts the row, as re-adding a deleted
contact lifts its suppression. Each purge writes a `mail.purge` audit entry
with counts only.

Export (`GET /api/mail/messages/:messageId/eml`, the `mail.export` permission)
rebuilds one stored message as `.eml` with stored attachments. It needs the
reader's own copy or a mailbox grant with download rights, and it omits Bcc.

`MailWork` is shared processing state, not a mailbox grant. All reads still
require visible messages, and assignment never grants read access. Changes use
a version token and the thread row lock, require the processing owner or an
administrator, and validate the assignee's membership and access. A source owner
may reclaim an offboarded processing slot without an admin mailbox bypass.

Enroll follow-ups explicitly. Do not infer work from every historical message.
New eligible inbound events reopen enrolled work and clear snoozing; old,
duplicate and automatic messages must not override newer manual decisions.
Only accepted replies to the customer advance waiting automatically; forwards,
rejected, partial and unknown submissions do not. Persist receipt-processing
versions so a later queue read can repair deferred processing without resending.
Snooze expiration and follow-up due queries use persisted server-side dates,
not browser timers, and personal trash/archive does not complete shared work.
The reply count, focused queue and workbench preview use the reader's active
mail copies. The latest non-automatic inbound is selected by sent time and
message ID; explicitly tracked outbound-only conversations can still be shown.
Trashing the whole conversation hides it for that reader. A new customer
reply remains visible and opens at its own message ID. Recent customer mail
is a separate preview for conversations outside the reader's follow-up queue.


## Independent contact deletion permissions

`contacts.delete` rechecks active workspace membership and the current record-level delete grant inside its transaction before deleting associations or suppressing the email. A captured request context cannot preserve a revoked delete grant. Existing ownership scopes and optional trusted internal calls remain in place; no permission or schema is added.

## Contact suggestion decisions

`contacts.decideFact` locks the contact row inside its transaction, then rechecks
active workspace membership and the current contact update grant. Revoking the
grant after a request context was created prevents the decision with 403.
The decision uses the same private-mail boundary as contact detail reads: if
mail linked to the contact or its company is hidden from the reader, accepting
or dismissing the suggestion returns 404 without changing the fact or contact.

Only a PROPOSED fact may settle. A conditional status update returns 409 when
another decision already settled it. Decisions for the same contact serialize;
accepting another suggestion for the same field supersedes the previous APPLIED
fact. The decision, supersession and contact field write commit together, so
the final field matches the single APPLIED suggestion. No migration or new
environment variable is required.

Verified with `test/contacts-fact-decision.integration.spec.ts` in a runner-owned
database on port 55441: 5 passed, 0 failed, including five rounds of each
concurrent-decision scenario. The owned database was deleted and its absence
verified. Evidence: `.scratch/codex-fact-decision-green-20261015.log` and
`.scratch/codex-fact-decision-green-20261015-result.json`. This verifies the local
source. The local preview now runs this change in
`.next-codex-fact-decision-20261015` (BUILD_ID `lBGedIjpOLEzK8e4KqM3r`),
with the API restarted from the verified source. A 30-second health probe made
232 requests with no failures; the served page contains the expected BUILD_ID.
Sending, automatic synchronization and background Agent work remain disabled.
Deployment evidence: `.scratch/codex-fact-decision-deploy-result.json`.

## Ubuntu process startup readiness

The Ubuntu API, App and Agent systemd units execute `tools/local-runtime/wait-for-database.mjs` before starting. It uses the existing root `DATABASE_URL` and PostgreSQL driver to run read-only `SELECT 1`, retrying temporary startup failures within 600 seconds and rejecting credential/database configuration errors immediately. An open database TCP port or an active application process is insufficient readiness evidence. The units allow 660 seconds for startup. No migration or API environment variable was added. The repaired path passed an additional authorized whole-machine reboot without manual application restarts; health, strict HTTPS, configuration and business row counts were checked separately. See the [acceptance record](plan/codex-six-category-acceptance-2026-10-15.md).

## 个人邮箱绑定验收（2026-10-15）

2026-10-15 最新决定：管理员创建/删除 CRM 本地子账号；每位使用者在自己的账号下，通过“设置 → 邮箱账号 → 添加邮箱”自行绑定 Zoho/IMAP，仍需具备邮件更新权限。邮箱归属由登录会话确定，凭据加密保存，不要求管理员集中收集应用密码。第二真实邮箱、别名、阅读回执及原站日期/批量上限/角色对照补验均按用户决定暂缓；公网追踪、Google、阿里继续不接入。本轮不再索要这些资料，也不把暂缓项算作已通过。

`mailAccounts.connect` 采用 `ctx.user.id`，要求工作区成员身份及 `mail/update` 权限；重连、更新和断开通过 `owned(userId, accountId)` 校验归属。共享账号遵循显式授权，不授予管理他人凭据的权限。

已复跑邮箱既有集成测试：12 通过、0 失败、114 断言，使用 IMAP/SMTP 替身和独立 PostgreSQL 数据库，覆盖多邮箱连接、凭据隐藏、跨账号及撤销授权隔离；无真实发信，测试库清理已验证。证据：`.scratch/mailbox-self-service-20261015-result.json` 和同名 `.log`。页面仅要求登录，API 使用会话用户 ID，连接/重连/断开均校验归属；无需为本次要求新增绑定功能。真实第二账号连接未在本轮验收。


## r53 批次 4：公司标签历史与旧模式归属（2026-10-20）

`customerSettings.assignTags` 和 `applyBulkTags` 在关系写入的同一串行化事务内记录 `COMPANY_EDIT / companyTags` 名称前后快照。只记录 `scope=COMPANY, ownerId=null` 的公司标签，私人标签不进入共享客户操作历史；无变化不产生事件。单客户仍要求 expectedTagIds，批量仍整批原子提交。

`resolveOwnerId` 不再把旧权限模式下仅用于公海交易可见性的空 grants 上下文当成细粒度授权。实际 policy 开启或请求具有 grants 时继续执行原有范围校验；旧模式沿用管理员/成员规则，校验目标工作区成员及账号状态。没有放宽普通成员向其他成员分配的权限。

完整验收与运行版本见 [批次 4 交接](plan/customer-operations-handoff-r53-batch4.md)。

## 邮件固定、成员分发和待处理快捷时间（2026-10-23）

`google.setMessagePinned` requires `mail.update` and readable message access. It writes only the current reader's `MailPersonalState.pinned`, using createMany/updateMany under the request database guard. `mailSharing.distributionOptions` and `grantMessage` require `mail.share` and a message in the actor's own mailbox. Recipient lookup exposes only enabled workspace mailbox IDs, addresses and owner IDs inside a bounded metadata query; it does not grant general access to another member's mailbox credentials.

`grantMessage` rechecks permissions and recipient membership under policy/user/mailbox locks. It creates a unique message/recipient receipt, an inbound local `EmailMessageSync`, unread personal state and an audit entry atomically. Repeated delivery is idempotent, and an invalid recipient rolls the whole transaction back. No SMTP operation, send job or whole-mailbox share is involved. The migration `20261023190000_mail_pin_distribution` adds the pin column and receipt table. Request-scoped integration tests cover the real access guard, recipient filtering, rollback, isolation and inbox projection.

Pending shortcuts continue to call `mailWork.change` with its expectedVersion, processing-owner authorization and existing follow-up semantics. Date conversion uses the selected mail time zone and validates DST gaps. See [the acceptance record](plan/mail-actions-parity-closeout-2026-10-23.md) for browser evidence and remaining boundaries.

`mailWork.pendingList` returns the current user's readable active work in `needs`, `scheduled` or `done`, with customer-only and text filters, 50-row pagination and unfiltered tab counts from one repeatable-read snapshot. Future snoozedUntil takes precedence over followUpAt; null deadlines and elapsed effective deadlines belong to needs. Search applies to readable active message subjects, senders and snippets; each row presents the latest readable active message with the reader's personal state.

`mailWork.changePending` accepts up to 50,000 distinct thread/version pairs. Scheduling requires a future ISO timestamp and accepts a null expected version to enroll a conversation for the first time. Marking work as done requires an existing version. The mail list supplies each row’s `workVersion`. For selections across pages, `google.mailSelection` accepts `includePendingItems` and returns one thread/version pair per selected conversation. The mutation locks threads in a stable order and applies the single-item transition rules in one transaction. Any stale version or access failure rolls back the batch. Scheduling preserves the WAITING status and existing follow-up date.


## 谈单指南自定义销售流程（2026-10-25）

`mailLibrary.guideConfiguration` 返回标准只读流程、自定义流程、配置版本和管理权限；`saveGuideConfiguration` 仅管理员可调用，以 expectedVersion 校验完整自定义配置。流程、阶段、环节均使用稳定 ID，排序和改名不改变关联。资料保存、导入和配置修改共用配置行锁；删除结构时在同一事务内解除对应环节关联并增加资料版本，保留正文、富文本和文件。个人资料仍遵守原可见范围。批量导入支持自定义环节，重名须填写“流程/阶段/环节”。标准流程不可被自定义配置覆盖。原站当前账号仅实测到只读标准流程，自定义管理入口尚待用户确认；本地新增管理页的行为已验收，但未标记为原站完整视觉对齐。

## 邮件逐封通知与离线推送（2026-11-16）

`mailSettings.desktopNotifications` 的 `newMail` 现在返回每封邮件的 `threadId / fromEmail / fromName / subject`，并在 `desktopNewMailNotifications` 开启时附带收件箱未读总数 `unread`；页面按每封邮件各发一条系统通知，标题取发件人，正文取主题，图标按 `unread` 画角标，点击用 `?thread=` 打开对应会话。待处理与发送失败仍为按类聚合。

浏览器关闭后的投递由服务端完成，入口是摄取会话：只有「新写入或本邮箱首份副本」「入站」「收件箱副本」「非导入」「发件时间在 15 分钟内」同时成立才推送，避免首次连接账号时补推历史邮件。发送前重新读取 `desktopNewMailNotifications`，关闭即不推送。`mailPush.subscribe` 以 endpoint 唯一保存订阅并记录设备当前 slug（用于拼接 `/{slug}/mail?thread=`），`mailPush.publicKey` 在未配置 VAPID 密钥时返回 null，`mailPush.unsubscribe` 只删除调用者自己的行。

`apps/app/public/sw.js` 承担 push 与 notificationclick：存在窗口客户端时不重复弹窗（页面轮询负责同一条），仅无窗口时显示系统通知；图标在支持 OffscreenCanvas 时带未读角标，否则回落到静态图标。投递遇 404/410 立即删除订阅，其他失败累计 5 次删除。迁移 `20261116020000_mail_push_subscriptions` 新增 `mailPushSubscription`；缺少 `WEB_PUSH_PUBLIC_KEY / WEB_PUSH_PRIVATE_KEY` 时整条链路自动降级为页面轮询，不抛错。

工作台的 `dashboard.summary` 固定按上海时间划分今日任务。`dashboard.tasks` 按当前用户读取未完成任务，接收 `bucket`（`today` 或 `overdue`）及上一页末条的 `cursor: { dueAt, id }`，按截止时间和 ID 升序返回最多 10 条及 `hasMore`。

## 官网询盘分配

Pangoo 运营动态工作台从 `GET /api/pangoo-operations` 读取官网询盘。访问需要登录 Pangoo、持有运营管理员或工作区管理员身份，并具备工作区范围的询盘读取和分配权限。`mode=queue` 返回队列和统计，今日新增按北京时间计算。`mode=events` 返回收件、分配、首响超时和首次回复事件。页面首次加载以当前时间为起点，之后每 5 秒读取增量，按事件 ID 去重。批量导入的历史邮件不会触发收件动效。分配仍通过 `websiteInquiry.change` 提交并校验当前询盘版本。

运营队列中的「即将超时」按分配时间和当前首响时限计算，显示未来两小时内到期的待首响记录，到期即移入「首响超时」。「分配积压」按收到时间计算，列出已等候至少 24 小时的未分配询盘。队列支持按负责人、采集或历史导入来源以及关键词组合筛选。顶部指标与团队负荷始终统计整个工作区的有效询盘。分配建议从可接收询盘的成员中按待首响数量、近七天分配量依次升序排列，改派时排除当前负责人，由运营确认后提交。

业务员负荷列出可接单成员和仍有待首响询盘的原负责人。原负责人失去接单资格后仍可从该列表查到其存量任务，分配候选继续由已有邮箱与权限规则决定。

`websiteInquiry.list`、`detail` 按工作区询盘读取权限返回四个状态的记录和原文。入口适用于所有工作区。列表每页 30 条，`q` 最长 200 字，按客户名、邮箱、公司、需求及主题做不区分大小写的匹配，可与 `ownerId`、状态组合使用。`owners` 返回已有询盘的负责人供列表筛选。`list.configured` 表示工作区是否已有识别规则，有 `manage` 权限的成员可以在工作台设置。

分配、改派、退回、标记无效及恢复使用 `change`，调用方须提供当前 `version`。运营管理员预设授予 `website_inquiry/read,assign,manage`。分配候选 `members` 需要启用的邮箱和邮件读信、发信权限，分配提交时再次核验这两项权限。近七日分配量按分配事件计数，待回复量按当前负责人计数。业务员可通过 `getMine` 查看自己负责的记录并填写退回原因。

迁移 `20261201010000_website_inquiries` 为 Pangoo 初始化两个表单模板。新工作区可在工作台配置自己的来源、主题前缀和首响时限。分配保留原邮件并创建内部投递，改派只撤销该次分配创建的副本。导入、首次历史回看和早于启用时间的旧邮件跳过采集。手动建档走现有邮件建档权限和查重校验。

CRM 发信确认客户地址获接受时记录首响。Zoho 或 Gmail 的已发送邮件增量同步也能结案，条件是在同一邮件会话内由当前负责人发给已识别的客户，To 或 Cc 含客户邮箱，收件人不含官网通知地址，发送时间晚于原询盘。未分配时只接受接收邮箱所有人的回复，并将回复人记为负责人。两个入口复用同一个数据库更新，相关待回复项随之进入等待。外部结案写入 `websiteInquiry.REPLIED_EXTERNAL` 审计，重复同步不重复写入。

顶栏消息铃铛通过 `unreadSummary` 展示达到首响时限的未读询盘，默认分配后满 24 小时。负责人收到自己的提醒，有分配权限的成员可看到全部超时提醒。`markReminderRead` 按用户、分配版本和时限版本记录已读。`reminderDetail` 仅允许查看当前可见且仍超时的询盘，供无工作台读取权限的业务员从提醒打开单条详情。
