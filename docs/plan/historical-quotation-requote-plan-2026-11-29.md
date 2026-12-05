# 历史报价查询与改价：开发实施计划（2026-11-29 修订版）

基于 Gemini 初稿修订。代码核对后补齐权限范围、附件权限、汇率口径、编号、删除行为与回填边界，并写入用户 2026-11-29 的决定：报价超过 30 天提醒；历史报价本期只用于查价与改价，不能转订单。

## 0. 执行前必读

- `AGENTS.md`、`docs/design.md`、`docs/api.md`、`docs/agent.md`、`docs/environment.md`。
- 不写代码注释；新界面只写简体中文；效率新版（`lark`，默认）与经典原版（`classic`）都要回归；共享样式变体放在 `packages/ui`。
- 所有大模型调用只在 `apps/agent`。API 只做确定性解析、校验与落库。Agent 返回的内容只作为待核对草稿，必须由业务员确认后写入。
- 一个根 `.env`。本功能不新增环境变量，复用 `CUSTOMER_DOCUMENT_STORAGE_DIR`、`AGENT_BRIDGE_SECRET` 与可选的 `ORDER_DOCUMENT_PDF_CONVERTER_PATH`。
- 商机入口已隐藏（2026-11-25），新界面不得链接商机。
- 不提交 Git。
- 先在隔离库跑通迁移与测试，不直接改运行中的工作库。本机目标：Pangoo `http://localhost:3300/pangoo`（API 3301），Ingcho `http://localhost:3201/ingcho`（API 3001）。Ingcho 只在本机发布。

## 1. 范围

### 本期交付

1. 报价单可以不挂商机，按客户（`companyId`）归档与查询。
2. 历史报价入库，支持四种来源：
   - Excel `.xlsx`／`.xls`：本地上传或从邮件附件解析。
   - Word `.docx`：本地上传或从邮件附件解析。
   - 邮件正文：由 Agent 提取，人工核对后入库。
   - CRM 内改价保存的新版本。
3. 历史报价查询。在邮件阅读页侧栏、「交易 → 报价单」和客户详情「报价」页签，可按客户、货号、品名、规格检索，并显示原表或原邮件中的位置。显示过期与汇率变动提醒。
4. 改价工作台。可修改数量、规格、单价、汇率和贸易条款；提供简易换算（按新旧汇率重算外币单价、整单加减百分比、单件附加费）；逐行高亮「原值 → 新值」。
5. 导出与邮件回复。可按原模板回填导出，或导出 PDF；在回复邮件时一键附上新报价，或在正文插入报价表。

### 用户决定（2026-11-29）

- **报价距今超过 30 天提示「已过期」**。汇率偏差达到 1% 提示「汇率已变动」的规则，用户此前并未确认（原文误写为「已确认」）。2026-11-30 用户决定：暂不启用，代码保持现状，以后再议。现状：两个工作区的汇率表为空，「汇率已变动」不会出现。同日用户决定隐藏「缺少汇率」：没有可用汇率时状态记为「有效」（`OK`），不再返回 `MISSING_RATE`，状态筛选也去掉该项；改价工作台的基准汇率和当前汇率照常显示为「—」。重新讨论时的建议是：先确定由谁录入汇率；只在人民币升值方向提醒；「已过期」和汇率提醒同时显示。
- **历史报价只用于查价和改价，本期不能转订单。** 不挂商机（`dealId IS NULL`）的报价，`convertQuotationToOrder` 一律返回 400「历史报价不能转为订单」。界面也不显示转订单入口。已有挂商机报价的转订单行为不变。

### 本期不做

- RFQ 拆解与多工厂比价。
- 定制样品多轮改版。
- 微信／WhatsApp 监控与无确认自动落库。
- 历史报价转订单。

## 2. 数据模型（`packages/db`）

### 2.1 现状

- `Quotation`（schema.prisma 约第 1553 行）：`dealId` 非空，`deal` 删除时级联删除（`onDelete: Cascade`）；有 `@@unique([dealId, version])`；`quoteNumber` 唯一且必填，由 `deals.service.ts` 的 `quotationNumber()` 生成。
- `QuotationItem` 已有 `productName`、`sku`、`specification`、`productId`、`quantity`、`unit`、`unitPrice (18,6)`、`lineTotal`。
- `OrderExchangeRate.rate` 为 `Decimal(14,4)`，含义是每 100 单位外币折合的人民币，按 `effectiveDate` 生效。
- `EmailAttachment.content` 是可空的 `Bytes`。
- 已有 `CustomerDocument`（约第 923 行）和 `customer-document-mail-archive.service.ts`，能把邮件附件归档为客户文档。

### 2.2 变更

1. 新增枚举 `QuotationSourceType`，取值为 `CRM`、`EXCEL`、`WORD`、`EMAIL_TEXT`。
2. 原始文件不新建表，**复用 `CustomerDocument`**：上传的文件和邮件附件都归档为该客户的客户文档，报价通过 `sourceDocumentId` 关联。这样客户合并、删除、回收箱和下载权限都沿用现有逻辑。邮件附件沿用 `customer-document-mail-archive.service.ts` 的归档路径。
3. 扩展 `Quotation`：
   - `companyId String`：迁移时先设为可空，再从 `deal.companyId` 回填，最后改为非空外键。
   - `dealId String?`，关联改为 `onDelete: SetNull`，删除商机不再连带删除报价。
   - 移除 `@@unique([dealId, version])`，改用两个部分唯一索引：`(dealId, version) WHERE dealId IS NOT NULL`，以及 `(rootQuotationId, version) WHERE dealId IS NULL`。用 SQL 迁移实现，并在 schema 中保持一致。
   - `sourceType QuotationSourceType @default(CRM)`。
   - `exchangeRate Decimal? @db.Decimal(14, 4)`，与 `OrderExchangeRate` 同口径；CNY 固定为 100。
   - `parentQuotationId String?`：自引用，指向改价前的版本，`onDelete: SetNull`。
   - `rootQuotationId String?`：同一版本链的首个报价，用于排版本号和查询版本链。
   - `sourceDocumentId String?`：关联 `CustomerDocument`，`onDelete: SetNull`。
   - `sourceEmailMessageId String?`：关联 `EmailMessage`，`onDelete: SetNull`。
   - `originalQuoteNumber String?`：原表或原邮件里的报价号，只用于展示和搜索，不要求唯一。
   - `sourceSummary String?`，`revisionDiff Json?`。
   - `rowVersion Int @default(1)` 做乐观锁；`version` 仍是业务版本号。
   - `createdById String?`：关联 `User`，`onDelete: SetNull`。
   - 索引：`(companyId, quotationDate)`、`(parentQuotationId)`、`(rootQuotationId)`、`(sourceEmailMessageId)`、`(sourceDocumentId)`。
4. 扩展 `QuotationItem`：
   - `sourceLocation Json?`，内容示例：
     - Excel：`{kind:"excel",sheetName,rowIndex,cells:{sku:"B14",...}}`
     - Word：`{kind:"word",tableIndex,rowIndex,cells:{sku:0,...}}`
     - 邮件：`{kind:"email",excerpt}`
   - `previousSnapshot Json?`：改价前该行的值。
   - `sku`、`productName`、`specification` 各建 `gin_trgm_ops` 索引，写法参照 `EmailAttachment.filename`。不要建普通 btree 索引，它对模糊匹配无效。
5. 报价号：
   - 导入的报价和改价生成的新版本都由 `quotationNumber()` 生成新的 `quoteNumber`。
   - 原报价号写入 `originalQuoteNumber`。
   - 同一客户的同一原始文件（按 `CustomerDocument` 的 sha256 判断）重复导入时，提示「该文件已导入」，并给出已有报价的链接。

### 2.3 必须同步修改的现有代码

| 文件 | 改动 |
| --- | --- |
| `apps/api/src/access/access.service.ts`（约第 745 行和第 1155 行） | `Quotation` 不再与 `Sample` 共用 `{deal:{is:...}}`。参照 `SalesOrder` 改为：有商机时按商机范围，无商机时按客户范围（`{dealId:null, company:{is:company}}`）；第 1155 行一支还要包含共享客户资源。`QuotationItem` 继续继承 `Quotation`。 |
| `apps/api/src/crm/access.ts` 的 `assertQuotationAccess` | 无商机时按客户负责人和客户写权限判断。公海客户和回收箱客户拒绝写入。 |
| `apps/api/src/deals/deals.service.ts` | 新建报价时写入 `companyId = deal.companyId`。`convertQuotationToOrder` 拒绝 `dealId IS NULL` 的报价。 |
| `apps/api/src/access/public-pool-deal-reads.ts` | 公海只读范围同样覆盖无商机报价。 |
| `apps/api/src/companies/customer-deletion-impact.ts` | 报价数改为按 `companyId` 统计。 |
| `apps/api/src/companies/companies.service.ts` 合并逻辑及 `company-merge-*.ts` | 合并客户时把报价的 `companyId` 迁到主档。原始文件已是客户文档，沿用现有文档迁移。 |
| `apps/api/src/google/quotation-mail-*.ts`、`mail-compose.service.ts` | 读取客户时改为 `quotation.companyId`。 |
| `apps/api/src/reminders/reminders.service.ts` | 检查报价到期提醒是否假设报价一定有商机。 |

## 3. 权限与安全

- 可读客户的用户，可以查看该客户的历史报价、下载原文件、导出。
- 对私海客户有写权限且客户不在回收站的用户，可以导入、改价、保存新版本。公海客户和回收箱客户只读。
- 从邮件附件导入，需要邮件 `download` 权限加上对该附件的访问权，与 `mail-attachment.controller.ts` 一致；只有 `read` 权限不够。从邮件正文提取需要该邮件可读，判断用 `readableMailMessages`。两种情况下，目标客户都必须在当前用户可写的私海范围内。
- `EmailAttachment.content` 为空时返回明确错误「附件内容未保存，请重新同步或下载后上传」，不能当作空文件解析。
- 文件限制：
  - 单个文件不超过 20 MiB。
  - 同时校验扩展名和文件头：`.xlsx`／`.docx` 必须是 ZIP 头，`.xls` 必须是 OLE 头。
  - 存储键由服务端生成，防止路径穿越。
  - 导出时，以 `= + - @` 开头的文本值要转义，但原表已有的公式单元格不能被覆盖。
- `CUSTOMER_DOCUMENT_STORAGE_DIR` 未配置时：
  - 文件导入、原文件下载、原模板导出都不可用，界面说明原因。
  - 查价、改价、邮件正文提取、正文报价表照常可用。

## 4. 后端（`apps/api`）

新建 `apps/api/src/quotations/` 模块（router、service、纯函数），并在 `app.module.ts` 注册。现有 `deals.*` 下的报价接口保留兼容，内部调用同一个报价服务，不维护两套写入逻辑。

### 4.1 纯函数（需单元测试）

**`quotation-rate.ts`：报价状态判断**

- 基准汇率：优先用报价自带的 `exchangeRate`；没有时用 `OrderExchangeRate` 中不晚于报价日的最近一条；两者都没有时不单独提示（2026-11-30 起不再有 `MISSING_RATE`）。CNY 固定为 100。
- 当前汇率：`OrderExchangeRate` 中该币种不晚于今天（上海日期）的最近一条。
- 输出字段：`{quotedRate, quotedRateSource:"quotation"|"table"|null, currentRate, currentRateDate, deviationPercent, daysElapsed, status}`。
- 状态判断按以下顺序，命中即停：
  1. 报价日距今超过 30 天（按上海日期计算，报价日为空时用 `createdAt`），状态为 `EXPIRED`。
  2. 汇率偏差 ≥ 1%，状态为 `RATE_CHANGED`。
  3. 以上都不满足（包括没有可用汇率），状态为 `OK`。

**`quotation-diff.ts`：换算与差异**

- 汇率换算：新单价 = round(原单价 × 原汇率 ÷ 新汇率, 4)，即人民币底价不变。
- 调价：整单或单行加减百分比，或单件加减固定金额。
- 差异：输出头部字段（`currency`、`exchangeRate`、`incoterm`、`originPort`、`destinationPort`、`validUntil`）和明细字段（`quantity`、`specification`、`unitPrice`、`lineTotal`）的结构化变更与涨跌幅。

### 4.2 解析与回填

**Excel（`excel-quotation.ts`）**

- 解析：
  - `.xlsx` 用 `exceljs` 读取，`.xls` 用 `xlsx`（SheetJS）读取。
  - 用同义词典识别表头：货号／Item No／SKU、品名／Description、规格／Spec、数量／Qty、单位／Unit、单价／Unit Price／FOB、金额／Amount。
  - 识别不出时：如果 Agent 可用，调用 `table_mapping` 获取列映射建议；否则返回原始列清单，由用户手动指定。
  - 记录每行所在的 Sheet、行号和各字段单元格地址。
- 回填：
  - 只支持 `.xlsx`。用原文件副本，只改有坐标且确实变化了的单元格。
  - 合计单元格如果是公式，保留公式，并设置打开时整本重算。
  - `.xls` 不支持原样回填，提示「旧版 .xls 不支持原样回填，可导出 PDF 或在正文插入报价表」。
- 保真要求：`exceljs` 会丢失文本框、图形和图表。回填完成后，比对原文件与新文件的图片数量和绘图对象；如有丢失，不给出原模板文件，提示用户改用 PDF 或正文表格。不得宣称「完整保留」。

**Word（`word-quotation.ts`）**

- 解析：用 `jszip` 读取 `word/document.xml`，提取各表格矩阵和表格前段落里的日期、币种、贸易条款，再用同一套表头识别方法定位明细。
- 回填：
  - 只支持 `.docx`。
  - 单元格内的多段文字（`<w:r>`），合并到第一段写入新值，删除其余段，并保留第一段的格式（`<w:rPr>`）。
  - 页眉、页脚和图片不动。
  - `.doc` 不支持原样回填，提示同上。

**新增行与删除行**

- 来源有原模板时，改价工作台允许新增行。回填时复制上一行明细的样式插到该行之后，Excel 和 Word 都按这一规则处理。
- 删除行在回填时清空该行的值，不移动行，避免破坏合并单元格和公式引用。
- 以上处理都要用样张测试验证，测不过就降级为 PDF。

### 4.3 tRPC 接口（`quotations.*`）

| 接口 | 说明 |
| --- | --- |
| `list` | 分页查询报价单。筛选条件：`companyId`、`q`、`sourceType`、`status`（汇率状态）、`dateFrom`、`dateTo`。每行附带状态和来源摘要。 |
| `lookupItems` | 按明细行搜索。输入 `companyId?`、`q`、`limit`。返回货号、品名、规格、单价、数量、币种、状态、原位置、所属报价。 |
| `detail` | 报价详情、明细、原文件信息、来源邮件摘要、版本链，以及实时状态。 |
| `parseEmailAttachment` | 输入 `{messageId, attachmentId, companyId}`。校验邮件下载权限，只返回解析草稿，不写报价表。 |
| `extractFromEmailBody` | 输入 `{messageId, companyId}`。调用 Agent，返回草稿。 |
| `confirmImport` | 在一个事务内写入报价、明细和来源，原文件归档为客户文档。重复的原文件返回 409。 |
| `createRevision` | 输入 `{parentQuotationId, expectedRowVersion, ...头部字段, items}`。版本号不匹配返回 409。写入 `revisionDiff`、`parentQuotationId`、`rootQuotationId`，版本号按版本链递增。 |
| `delete` | 已被引用为父版本的报价，删除前需确认。 |

本期没有转订单接口。

### 4.4 REST

- `POST /api/quotations/parse-upload`：上传文件，返回 `uploadToken` 和解析草稿。上传的文件暂存在 `CUSTOMER_DOCUMENT_STORAGE_DIR` 下的临时目录，24 小时后清理；`confirmImport` 时才转成客户文档。
- `GET /api/quotations/:id/source-document`：下载原文件，按客户读权限校验。
- `GET /api/quotations/:id/export?format=template|pdf`：按原模板或 PDF 导出。PDF 依赖可选的转换器，未配置时返回明确的「不可用」。

### 4.5 邮件回复

- 扩展 `google.startCompose`，新增 `quotationPrefill: {quotationId, includeBodyTable, attachmentMode: "none"|"template"|"pdf"}`，可用于 `REPLY`、`REPLY_ALL` 和 `NEW`。
- 现有 `NEW` 加 `quotation` 的写法保持不变。
- 必须沿用现有报价写信的保护流程：
  - 在一致性快照里读取报价；
  - 在事务外生成附件；
  - 写入前重新核对权限、报价的修改时间和内容指纹；
  - 在串行化事务里保存草稿和附件。
- 附件计入现有的附件总量限制。不发送邮件，不修改报价状态。
- 回复场景中，报价正文表插在回复内容之前，引文保持现有格式。

## 5. Agent（`apps/agent/agent/channels/crm.ts`）

- 新增 `aiPost("/internal/crm/extract-quotation")`，写法参照 `extract-lead`。
- 有两种模式：
  - `email_body`：从邮件正文提取币种、贸易条款、报价日、有效期、汇率和明细，每条明细带 `excerpt`。
  - `table_mapping`：输入前 20 行表格文本，返回表头行和列映射建议。
- 只调用一次 `generateText`，用结构化输出；不建会话，不挂 CRM 写工具，不用沙盒，不向第三方搜索发送原文。
- API 端在桥接边界校验返回结果，并区分以下情况：

| 情况 | API 处理 |
| --- | --- |
| 密钥未配置 | 返回「AI 未配置」 |
| 401 | 返回「AI 连接配置不一致」 |
| 412（工作区 AI 已关闭） | 返回「工作区 AI 已关闭」 |
| 502 或超时 | 返回「AI 暂不可用」 |

  前端按这些情况提示，并提供手动录入入口。查价、改价和标准表头导入不受影响。

## 6. 前端（`apps/app`）

### 6.1 导航与页面

- 在 `main-navigation.ts` 的交易导航中增加「报价单」（`/quotations`），放在「销售订单」之后，`DEAL_ROUTES` 也加上该路径。新增导航文案前，先确认 i18n 是否要求每种语言都有 key；只需写简体中文。
- `/[slug]/quotations` 页面：
  - 两种视图：「按报价单」和「按货号查价」。
  - 筛选：搜索框、来源、状态（全部／已过期或汇率已变动）。
  - 主按钮：「导入历史报价」。
- 客户详情页的「交易」页签增加「报价」区块，显示版本链，提供导入、查价和改价。
- 不显示任何转订单或商机链接。

### 6.2 邮件工作区

- 附件条上，`.xlsx`、`.xls`、`.docx` 附件显示「纳入报价库」，只对有下载权限的用户显示。
- 阅读区操作：
  - 「查历史报价」：打开侧栏，默认显示当前邮件关联的客户，列出原位置标签（如「报价表.xlsx · Sheet1 第 14 行」）和状态黄标。
  - 「提取正文报价」。

### 6.3 改价工作台 `RequoteWorkbench`

- 顶部显示基准与汇率：原报价号和来源、报价日、基准汇率（注明来自报价本身还是汇率表），以及当前汇率。过期或汇率变动时显示提示条，并提供「套用最新汇率并重算单价」。
- 换算栏：贸易条款、币种、整单百分比、单件附加费。
- 明细表：每个改动的字段显示「删除线原值 → 新值」，表尾汇总原总价、新总价、差额和涨跌幅。
- 底部按钮：
  - 「保存新版本」；
  - 「按原模板导出」，仅 `.xlsx`／`.docx` 来源且保真检查通过时可用；
  - 「导出 PDF」；
  - 从邮件进入时，主按钮为「保存并回复」。

## 7. 里程碑与验收

**M1：数据底座、权限与查价改价闭环**

- 迁移：`companyId` 回填、`dealId` 可空且删除商机时置空、部分唯一索引、模糊搜索索引。
- 完成第 2.3 节表中的全部改动；转订单拒绝历史报价。
- 实现 `list`、`lookupItems`、`detail`、`createRevision`、纯函数、页面和改价工作台。
- 验收：
  - 单元测试覆盖 30 天过期判断（上海日期边界）、基准汇率回退、汇率换算和差异计算。
  - 集成测试覆盖：无商机报价在私海、公海、部门经理和共享客户各范围下的可见性；乐观锁冲突返回 409；删除商机后报价仍保留；客户合并后报价迁移；历史报价转订单返回 400；已有挂商机报价的转订单不受影响。

**M1 隔离验收记录（2026-11-29）**

- 在新建的 PostgreSQL 17 实例回放既有迁移，插入旧结构报价，再执行 `20261129010000_historical_quotation`。已核实客户回填、版本字段和删除商机后的报价留存。
- 以真实数据库调用报价服务，验证私海、公海、交易共享、部门经理、回收箱、客户合并、同一父版本并发改价，以及有／无商机两种转单结果。单元测试覆盖上海日期、正负 1% 边界、缺失汇率和十进制换算。
- 在 1408、1024、390 像素宽的 Chromium 中，用连接隔离库的页面组件验证货号查询和金额预览；在 390 像素宽度保存新版本并读回。两套完整工作区外观随 M4 回归。M2、M3 使用文末样张验收。

**M2：Excel 导入与回填（Ingcho）**

- 验收：
  - 准备含图片、公式和合并单元格的 `.xlsx` 样张，验证解析坐标、回填后的值、图片数量和公式。
  - 含文本框的样张触发降级。
  - `.xls` 只能导入，不能原样回填。
  - 存储目录未配置时有明确提示。

**M2 隔离验收记录（2026-11-29）**

- 在独立 PostgreSQL 17 容器执行迁移，使用 Ingcho 油醋瓶脱敏 Excel 走上传、核对、确认、改价和导出流程。解析出 3 行商品、3 行运费和 1 行模具费，保留跨行规格及源坐标。确认前报价和客户文档数均为 0，并发确认后只归档一份原件，下载原件与输入逐字节相同。
- 将第一组 40 件商品的 `F16` 从 2.25 改为 3.25。`G16` 保留公式 `=F16*E16`，缓存值从 90 变为 130；含运费小计 `G21` 从 100 变为 140。另两组为 260 和 490。数据库中原版本 USD 850，新版本 USD 890。独立用 openpyxl 读回两个工作表、51 处合并区域和 8 个图片对象，回填前后的绘图与媒体文件逐字节相同。[下载回填验收件](historical-quotation-samples/ingcho-m2-requoted.xlsx)
- 补测旧版 `.xls` 导入和手动映射、文本框模板降级、平面模板增行的样式和公式、分组模板增行降级，以及删除商品后原行留空、小计重算。另已验证存储缺失提示、草稿过期、越权拒绝、PDF 转换器未配置提示。AI 列映射随 M3 的 `extract-quotation` 接入；邮件附件入口按 M4 验收。

**M3：Word 回填与邮件正文提取（Pangoo）**

- 验收：
  - 准备单元格文字分成多段的 `.docx` 样张，验证回填。
  - `extract-quotation` 覆盖鉴权、正常提取，以及 412／502 降级。

**M3 Pangoo 隔离验收记录（2026-11-29）**

- 独立 PostgreSQL 17 实例回放迁移后，仅用 Pangoo 脱敏形式发票验收 Word 流程。第 3 表的两行商品为 20 kg × USD 4.25 和 24 kg × USD 3.50，运费 USD 12，原版总额 USD 181。将第一行的品名改为 `Revised pellets`，单价改为 USD 5.25，回填金额为 USD 105，新版总额 USD 201。已复查归档原件、重复导入拦截、增行和删行。
- 导出文档保留第一个文字片段的格式。页眉、印章图片及关系文件逐字节一致。已用本机 Word 渲染复核一页版面、单号、日期、品名和总额。[下载 Pangoo 改价验收件](historical-quotation-samples/pangoo-m3-requoted.docx)
- 使用隔离库中的模拟邮件、实际 Agent 频道和本机模拟模型服务验证结构化提取、逐行引文、人工确认及权限。已验证密钥缺失、鉴权不一致、AI 关闭、上游失败、超时及连接失败。Chromium 中分别核对四种中文提示，并在 AI 不可用时手动录入和保存 USD 100 的报价。

**M4：邮件集成与双外观回归**

- 实现附件「纳入报价库」，验证附件内容为空和没有下载权限两种情况。
- 实现「查历史报价」侧栏、`startCompose` 回复带报价，以及指纹冲突的回归。
- 两套外观在 1408×800、1024、390 三种宽度下验收；更新 `docs/api.md` 和 `docs/agent.md`。
- 各包的类型检查、lint、单元测试和集成测试全部通过。

**M4 业务验收已通过。全仓质量检查已于 2026-11-29 在隔离环境收尾。**

| 隔离工作区 | 导入样张与明细 | 390 像素界面「保存并回复」 | 从草稿取出的实际附件 |
| --- | --- | --- | --- |
| Ingcho | 油醋瓶 Excel，7 行，USD 850.00 | 首行单价 2.25 改为 3.25，第二版 USD 890.00 | [Excel 回复附件](historical-quotation-samples/m4-acceptance/ingcho-reply.xlsx) |
| Pangoo | 形式发票 Word，3 行，USD 181.00 | 首行单价 4.25 改为 5.25，第二版 USD 201.00 | [Word 回复附件](historical-quotation-samples/m4-acceptance/pangoo-reply.docx) |

- 两个独立 PostgreSQL 库各自核对了客户文档的 SHA-256、来源邮件、原附件以及按货号查到的原文件位置。各库均未出现另一工作区的样张。
- 有邮件读取权但无下载权、共享邮箱只授权读取、解析后收回下载权，均被接口拒绝。页面在无下载权时隐藏「纳入报价库」。附件只有元数据或内容不完整时提示重新同步或上传；解析后内容发生变化时要求重新解析。相同文件再次确认返回 409，页面可打开已有报价。
- 原格式附件生成期间修改报价子项、保持报价头修改时间不变，两个工作区均拦截了回复，草稿数及草稿附件数没有增加。成功的回复保留了原线程、收件人、引文和报价表。另验收了「全部回复」的抄送及仅正文模式。最终两个业务验收库的外发邮件数和发送尝试数均为 0。
- 每个工作区分别以经典和效率两种外观，在 1408×800、1024×800、390×800 的 Chromium 中验证附件入口、缺失提示、查价和创建回复草稿，共 12 组。手机宽度直接显示单价和原文件位置。[全部截图](historical-quotation-samples/m4-acceptance/)
- M4 专项测试在两库各通过 32 个断言。Ingcho Excel、Pangoo Word 上一阶段集成测试分别通过 39、52 个断言。两个工作区的业务验收使用各自的样张和数据库。

### 2026-11-29 全仓质量检查

| 检查 | 最终结果 |
| --- | --- |
| 类型检查和 lint | 7 个包的 TypeScript 类型检查通过。Linux Biome 检查 0 个错误，另报 583 个警告。 |
| 单测 | 442 个文件，2,069 个用例通过，0 项失败或跳过。包含仓库根目录下的本地服务监督器测试。 |
| 集成测试 | PostgreSQL 17 隔离库应用 238 个迁移，每个测试文件单独克隆数据库。最终串行执行 208 个文件，906 个用例通过，0 项失败，3 项按环境条件跳过。 |
| PDF | Linux 运行器配置 LibreOffice Calc、Writer 和中文字体。报价附件专项 9 个用例、64 个断言通过。从草稿取出的 PDF 可提取中文品名、币种和合计 USD 31.25。 |

- 历史报价改动影响了无商机报价的客户权限断言，新增报价服务也有格式错误。现已核对公海读取、回收箱写入限制和无商机报价的转单限制。商机下五个并发创建报价的请求得到连续版本号。
- 在历史报价实施前的安装副本中，商机报价创建已经使用串行化事务，且没有写冲突重试；客户文档下载也只监听了响应关闭。本轮分别补上有限重试和客户端中断后的资源清理。单文件、打包下载均使用真实 HTTP 连接验证。
- 初检发现 686 个含 lint 错误的文件。按内容比对，386 个文件的修复前版本与 11 月 27 日安装副本或 11 月 28 日归档一致，其余 300 个缺少整文件一致的历史基线。集成初检 207 个文件中有 53 个失败，涉及写死的库名及 Windows 路径、旧夹具缺表、审批状态和精度，以及隔离环境缺少依赖。仓库现用可复现的合成夹具验证邮件批处理和恢复，业务样张仍按工作区分别验收。
- Linux Chromium 已通过两项邮件编辑器端到端测试。另有三项既有的邮件工作台检查需要单独启动指定的 Next.js 或浏览器联调环境，本轮按原开关跳过，包括认证邮箱页面、恢复与同步状态、富文本库与持久化工作队列。上节历史报价的 12 组界面验收记录单独保留。
- 本次仅进行了本地修复和隔离验证，未部署。

### 邮件工作台隔离补跑（2026-11-30，上海日期）

启用 `MAIL_E2E_NEXT_DIR` 和 `MAIL_E2E_BROWSER=1` 后，两份集成测试文件串行运行，各自从 PostgreSQL 17 模板克隆新库。Next.js 16.2.12 绑定隔离回环地址，Playwright 启动 Linux Chromium 156。测试使用合成邮箱、真实登录会话和本地 SMTP 替身。

| 原先跳过的用例 | 本次验证结果 |
| --- | --- |
| 认证邮箱页面 | 使用登录 cookie 经过 Next.js API 代理取得工作区，访问该工作区的邮箱页面，返回 HTTP 200、HTML 和邮箱页标题。 |
| 提交恢复与同步状态 | 13 个浏览器检查点通过。核对了历史提交的附件链接、需要重连时的提示和刷新结果、暂停后保留的 IMAP 游标、草稿冲突时保留与复制本地内容，以及 390 px 视口的恢复对话框。[检查明细](historical-quotation-samples/mail-workbench-acceptance/mail-workspace-browser-result.json) · [桌面截图](historical-quotation-samples/mail-workbench-acceptance/mail-workspace-desktop.png) · [窄屏截图](historical-quotation-samples/mail-workbench-acceptance/mail-workspace-mobile.png) |
| 富文本、模板库和跟进队列 | 13 个浏览器检查点通过。核对了签名图片、团队模板发布确认、中文表格、撤销和重做、草稿重开、发送确认、个人归档与取消归档。移入个人回收站的会话仍按已保存日期出现在共享到期队列。390 px 同源 iframe 内的编辑区无横向溢出。[检查明细](historical-quotation-samples/mail-workbench-acceptance/mail-writing-browser-result.json) · [编辑器](historical-quotation-samples/mail-workbench-acceptance/mail-writing-desktop.png) · [跟进队列](historical-quotation-samples/mail-workbench-acceptance/mail-writing-queue.png) · [窄屏截图](historical-quotation-samples/mail-workbench-acceptance/mail-writing-browser.png) |

两份文件分别通过 5/5 和 17/17，0 失败、0 跳过。其中 19 项与上次全仓记录重复，按用例去重后累计通过 909 项。本次补跑范围为这两份文件。另有 9 项邮箱同步单测及 7 个包的类型检查通过。

补跑修正了测试夹具对 Windows 暂存路径的依赖，并更新了浏览器测试使用的菜单、编辑区和队列入口。另修复了前台刷新将未完成同步计为成功的问题。账户需要重连时保留原暂停原因并返回失败结果。业务邮箱未连接，未部署。

### 改价工作台 PDF 下载补验

修复前，邮件正文报价和没有原文件的 CRM 报价在工作台里看不到「导出 PDF」。修复后，有读取权限的用户可以下载当前已保存版本。原件下载和模板回填按归档文件及存储配置显示。

| 范围 | 验收结果 |
| --- | --- |
| Ingcho | 在独立 PostgreSQL 测试库导入油醋瓶 Excel 样张，改价后从导出控制器取回原件、回填的 XLSX 和 PDF。 |
| Pangoo | 在另一独立测试库导入 Word 样张并改价，取回原件、回填的 DOCX 和 PDF。另将邮件正文保存为报价，关闭客户文档存储后仍生成单页 PDF，提取文本核对了品名 Revised pellets、数量 20、单价 USD 5.25 和合计 USD 105。两个集成用例共通过 94 个断言。 |
| 浏览器 | Playwright 驱动 Chrome 渲染实际工作台，用上述隔离库的详情及控制器返回的文件回放下载。先重现旧界面缺少按钮，再在 390、1024、1408 px 验证三种报价的下载文件名和完整字节。另验证只读报价、旧版 XLS/DOC 禁用回填、存储关闭和转换器错误后的重试。 |
| 自动回归 | 新增两项工作台渲染测试，28 个断言通过。前端 TypeScript 检查通过。 |

### 2026-11-30 改价范围、报价来源与日期收尾

- 工作台的「调价范围」默认选中整单，也可按行号和品名选择一条明细，按百分比或单件固定金额加减。选中的行被删除后须重选范围。套用最新汇率时重算整单。
- 顶部显示当前报价的来源和报价日。改价产生的系统报价即使带有原附件，也显示「系统报价」。报价日为空时标注「按上海创建日期」。已验证上海午夜跨年的回退，以及已填写的报价日优先。
- 浏览器分别回放 Ingcho Excel、Pangoo Word 隔离库的改价版本，在 390、1024、1408 px 下核对每行单价和保存请求。Ingcho 首行从 3.25 加 10% 后减 0.5，得到 3.075；Pangoo 首行从 5.25 同样调整后为 5.275。保存载荷中的其他行单价均与原值一致。另验证了负价报错、目标行删除、只读视图及选中单行时的整单汇率换算。浏览器使用本地测试接口接收保存请求，未写入业务库。
- 本轮全仓复核覆盖 7 个包，类型检查全部通过，lint 为 0 错误、581 条警告。443 个单测文件共 2,074 项通过。208 个隔离集成测试文件共 909 项通过，最终 0 失败、0 跳过，包含邮件工作台 26 个浏览器检查点。
- 并行首跑有两项失败：客户跟随退出 HTTP 用例超过 5 秒，邮件批处理回滚预览的 CLI 以状态码 1 退出。两个文件使用相同代码各自串行复跑，分别通过 1/1 和 8/8；汇总按用例去重。未部署。

### 2026-11-30 本机两个工作区部署

| 工作区 | 网页 / API | 已验证的网页构建 | 迁移前后客户 / 商机 / 报价 |
| --- | --- | --- | --- |
| Ingcho | 3201 / 3001 | `61l1JRlxKxiY4lZ-oJaYI` | 31 / 0 / 0 |
| Pangoo | 3300 / 3301 | `Wg0cHGbJC4X5GpFXGEMzM` | 8127 / 839 / 0 |

两个库分别应用了 `20261129010000_historical_quotation`，各有 238 项成功迁移。两边均通过登录页、API 健康、当前构建清单和报价接口鉴权检查。用各自已有的登录会话打开「交易 → 报价单」，均显示「导入历史报价」「按货号查价」，查询完成后列表为空。Excel 和 Word 的实际改价回填验收记录见上文隔离库测试。

两份迁移前数据库备份已由 `pg_restore` 完整读取并记录 SHA-256，保存在 `E:/CRM-Releases/historical-quote-1796030077734`。工作区核验结果分别见 `.scratch/historical-quote-1796030077734/ingcho-verified.json` 与同目录的 `pangoo-verified.json`。回退到旧 API 前须保全切换后的业务写入。报价的必填字段 `companyId` 由迁移 `20261130010000_quotation_company_default` 兜底（见下节）。

### 2026-11-30 回退兜底：报价客户字段由数据库补齐

迁移 `20261130010000_quotation_company_default` 给 `quotation` 加了插入前触发器：没填 `companyId` 而有 `dealId` 时，从商机取客户；没填 `rootQuotationId` 时用自身 ID。已填的值不改。既没有客户也没有商机的插入仍因非空约束失败。旧版 API 只会写挂商机的报价，回退后新建报价不再因缺客户字段失败。旧版 API 读到无商机的历史报价时类型不符，回退后应避免打开历史报价。

在两个独立的 PostgreSQL 17 容器中从零应用 239 项迁移。`historical-quotation.integration.spec.ts` 新增一条按旧版 API 写法插入的用例，5/5 通过。客户回收、CRM 完整性、销售订单设置、订单汇率和资金账户集成测试共 21 项通过。2026-11-30 经用户确认不做备份，已直接应用到 Pangoo 3300（`crm_pangoo_3300_current_20261125`）和 Ingcho 3201（`crm_ingcho_preview_view_86b1264bc6b281e0`）的工作库。两库各有 239 项迁移，触发器已启用，报价数分别为 0 和 1，与应用前一致。网页和 API 健康检查均返回 200，服务未重启。撤销方法：`DROP TRIGGER "quotationDefaultCompany" ON quotation; DROP FUNCTION "quotationDefaultCompany"();`，并删除 `_prisma_migrations` 中对应的记录。

另：先前怀疑权限策略关闭时，非报价接口能读到公海客户的无商机报价。复核发现，所有读取报价的非报价接口都显式限定私海客户；常见情况下旧模式本就不加范围限制。因此不需要改代码，这条判断撤回。

### 2026-11-30 邮件报价自动带入客户

从客户动态打开邮件时，链接带入客户和所点邮件。正文提取、附件导入和查历史报价共用同一选择规则。直接从邮箱进入时优先使用会话客户，其次使用当前邮件可见的客户匹配；外发邮件的主要收件人须全部匹配同一客户。来源与会话客户冲突时保留手选。

在 Pangoo 旧版复现了已知发件人仍需重选客户。更新后从收件箱打开同一封已读邮件，直接显示「从邮件正文提取」。Ingcho 从客户动态进入已读邮件也验证通过。两次页面验收均止于提取按钮，未向 AI 提交邮件正文。前端测试 558 项通过。Ingcho 构建为 `HVsFJV78x5imIc6seYaEy`，Pangoo 构建为 `vYw8YT2TEcZsib_IMOxRL`，两库迁移数仍为 238。

### 执行用脱敏样张

- [Ingcho 报价样张（.xlsx）](historical-quotation-samples/ingcho-quotation.xlsx) 由旧版 `.xls` 转制。工作表 `Quotation` 第 16、22、28 行是三组商品，规格分布在多行。原布局含合并单元格和 8 个图片对象，图像已替换。可将 `F16` 从 2.25 改为 3.25，检查 `G16` 保留公式并从 90 重算为 130。此样张覆盖正常回填；旧版导入和文本框丢失降级需另测。
- [Pangoo 形式发票样张（.docx）](historical-quotation-samples/pangoo-quotation.docx) 的第 3 张表为明细表。表内第 2 行的品名 `Sample granules` 分在两个 Word 文本片段中。可改写品名后检查旧字无残留，并核对页眉标识和正文印章占位图。
