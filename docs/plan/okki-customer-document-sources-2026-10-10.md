# 客户文档来源接入

## 2026-10-11 外部链接模板真实页面结构编辑

在独立 OKKI Test 空业务数据库中创建拥有临时客户、联系人、询盘及订单，腾讯 BSK kgmk 原生点击客户询盘行、订单页、生成单据、管理模板。通过实际文件输入上传拥有 XLSX，配置 PI/B2 订单字段并关闭明细区域；该文件含已验证的外部链接及 '[1]Data'!A1 公式。进入编辑行列结构，原生填数量 2、加入操作并预览、保存新版本。

实际 SQL 读取两份已保存模板版本并解包：第二版公式位于 A3，外部目标仍 A1，链接 XML 和目标关系与第一版原文一致。证据 .scratch/linked-template-live-browser-result.json：verified=true、versionCount=2、cleanupVerified=true。源夹具首次脚本依赖解析路径错误，修正为 packages/db 的适配器解析后读取保留清理谱系完成核验，没有改动业务模块。

按拥有模板 ID、创建时间、创建人和版本 ID 删除本轮模板版本及保存审计，并核实模板不存在；自有输入文件删除。客户、联系人、询盘、订单经拥有清理和关联级联删除，浏览器拥有会话停止 failed=[]。全局独立运行检查六类记录回到 0、API 健康、Agent 就绪、外部邮件关闭。原业务库不参与。本证据补齐真实登录上传与行插入预览/保存，不代表所有浏览器轴、复杂模板、Office/WPS 或全量 1:1 完成。

## 2026-10-11 外部公式结构修改的登录接口补证

扩展真实 Cookie、Nest 控制器和 SQL 集成：在含外部公式的已编辑模板版本 2 上请求首行插入两行，未登录拒绝 401，登录创建版本 3；相同 requestId 重放返回同版本且版本总数保持 3。下载版本 3 后读取真实 XLSX，C1 公式移至 C3，但外部公式目标仍 '[1]Data'!A1，externalLink 与目标关系 XML 完整保留。

完整集成测试和 API 类型检查通过；拥有临时数据库 crm_main_products_test_379e29f3f0e44a5d9ab75a7f8ebd26a2 已删除并核实不存在，证据 .scratch/order-linked-http-result.json 与 order-linked-http.log。本轮仅扩展测试，无数据库迁移、业务数据修改或新发布。该证据补齐带引号外部引用的行插入结构接口，其他轴和未带引号形式由前轮真实 XLSX 直接调用测试覆盖，不混称已完成全部接口/浏览器/Office 对照。

## 2026-10-11 未带引号外部引用及四类结构操作

解析器接通未带引号的外部单元格、普通范围和整行/整列范围引用。外部目标原样保留，本地混合地址继续更新；外部命名区域及无法完整解析的形式仍拒绝，不读取目标文件。真实 XLSX 新测试将公式写为 [1]Data!A1，连续插入行、插入列、删除列、删除行，公式位置依次 A3/C3/A3/A1，每轮保持外部地址、链接 XML 和目标关系，旧缓存清除。首次测试夹具遗漏 XML 的 &apos; 转义导致仍写入带引号公式，增加原公式存在校验并修正后通过，没有放松输出断言。

相关六文件回归 67 项 495 断言、API 类型及格式检查通过。核实监督进程身份后重新启动本地 API 加载本批及前批引用修复，当前监督 PID 51440，前端保持 bglLCpRqIA460_KrQlSSV。完整结构接口、外部命名区域、复杂引用、Office/WPS 打开计算及含链接 PDF 仍有保留项，整体 1:1 未完成。

## 2026-10-11 带引号外部引用的本地结构修改

接通带引号的外部工作簿单元格/范围引用：其地址属于外部工作簿，本地插入或删除行列不改写该目标地址，本地引用继续按既有规则更新。支持带路径、文件名及数字工作簿索引的已解析带引号形式；未带引号的外部形式仍明确拒绝，复杂外部引用不据此宣布全部兼容。

新增真实 XLSX 生产结构修改测试，从含 externalLink 的模板在首行插入两行，公式单元格 A1 移到 A3，但外部公式仍 '[1]Data'!A1；链接 XML 与目标关系原文相同，旧计算缓存清除。解析回归同时验证混合外部/本地引用只改变本地地址。两文件 15 项 90 断言及 API 类型检查通过，格式检查通过（保留原字符串拼接风格提示）。本轮待 API 发布和更多插入/删除轴、接口及实际 Office 打开验收，未更改数据库或访问外部链接文件；完整目标继续未完成。

## 2026-10-11 链接模板预览与元数据接口补证

在同一真实登录 Cookie、Nest、临时 SQL 测试中，补充版本 1 和编辑后版本 2 的预览网格断言：C1 明确返回原外部公式，版本号正确且编辑后内容哈希改变。链接模板元数据未登录拒绝 401，登录返回 200、private/no-store，版本号及哈希与网格相同；临时改变模板拥有者后，网格与元数据均返回 404。测试恢复拥有者后完成既有编辑、下载与恢复验收。

完整集成测试与 API 类型检查通过，拥有临时数据库 crm_main_products_test_7dd44a4ce3f14b4689f5099d3e4047e8 已删除并核实不存在。证据 .scratch/order-linked-http-result.json、order-linked-http.log。该证据验证页面所用预览和元数据接口，不替代真实浏览器渲染、Office/WPS 打开或源站全部行为对照；未新增生产发布或业务写入。下文“链接模板专属网格/元数据”待验收状态已由本轮接口证据补齐，真实页面仍保留。

## 2026-10-11 外部链接模板真实登录接口验收

扩展真实密码登录 Cookie、Nest 控制器和 SQL 集成测试：网页编辑模板包含 C1 外部工作簿公式及真实 externalLink 部件。通过原生 HTTP multipart 上传、编辑 POST、首次编辑响应丢失后的幂等恢复、版本 1/2 下载，验证旧版本字节完全一致、新版本外部链接与目标关系 XML 原文相同，C1 外部公式保留，同时普通值、公式和格式编辑仍正确。其他模板继续使用无链接夹具，避免将尚不支持的外部公式结构修改误列为已通过。

运行器仅从独立 OKKI Test 数据库读取空表结构，创建 55441 上随机命名的拥有临时数据库；不向原业务库、独立工作库或旧测试基准库写入。修复旧测试夹具缺少的两个路由依赖，类型修正后完整复验通过：1 项集成测试、485 个断言、0 失败，API 类型检查通过。最终拥有库 crm_main_products_test_95185803faea438ba9a6c9ccb65a3dfd 已删除并查询核实不存在，证据 .scratch/order-linked-http-result.json 与 order-linked-http.log。此轮没有生产代码发布。

这补齐上传、编辑、幂等恢复和下载的登录接口证据；链接模板专属网格/元数据页面、Office/WPS 真实打开、外部引用结构修改及链接 PDF 等仍未完整验收或实现，整体 1:1 目标继续未完成。下文此前“真实接口待迁移”描述为本轮前的历史状态。

## 2026-10-11 外部链接集成后的相关回归

六个相关测试文件合并运行通过：65 项测试、473 个断言、0 失败，覆盖外部链接、多链接顺序、普通编辑、打印设置、填单、结构引用、表格元数据及 PDF 转换拒绝与失败清理。XLSX 包校验测试名称改为准确描述孤立外部链接部件拒绝，不再暗示全部有效外部链接均拒绝。

真实 Cookie 接口测试定位于 customer-pool-release.integration.spec.ts，现有运行器固定写入旧测试基准库，不适合直接执行。此次仅阅读其上传、元数据、编辑和下载流程，未运行该接口测试，也未写入该基准库；新链接功能的真实 HTTP 验收仍待迁移到拥有的临时数据库后补齐。本轮没有生产代码发布或业务数据库变更，整体 1:1 目标未完成。

## 2026-10-11 双外部链接索引与填单真实 XLSX 验收

扩展external-links测试：构造两份不同externalLink及源关系，workbook externalReferences顺序为文件编号2、1，公式使用[1]Second。依次执行实际普通编辑、打印设置、订单填单，再读取每次输出ZIP及生产模板读取器。三轮均保留两份原链接XML、第二份目标关系、关系ID与原引用顺序对应；公式始终[1]Second，填单B1确为SO-OWNED。源链接均为拥有虚构文件地址，没有实际访问。

该文件最终7项46断言通过，格式检查通过。本轮只修改测试，无新增生产发布、数据库或成员授权变更。此补齐此前填单及双链接顺序保留的实际文件证据，不代表更多链接/复杂缓存/DDE或OLE链接、真实Cookie接口及Office/WPS自动计算全部通过；外部链接公式结构修改和含链接PDF仍保持明确限制，完整1:1目标未完成。

## 2026-10-11 外部链接读取与输出接入

外部链接验证与保留共用processExternalLinks。新增校验externalBook的r:id与externalLinkPath关系ID对应、仅明确外部目标、关系类型正确及目标非空，错误引用、内部路径模式、错误类型和空目标均拒绝；验证过程不读取链接目标。读取层不再笼统拒绝externalLinks路径，仍保留宏、重复路径、展开大小等既有检查，并在ExcelJS读取前校验链接包。普通单元格编辑、打印设置、填单及结构写出均接入原链接部件和关系保留。

新实际ZIP/ExcelJS验证6项27断言，包含真实模板读取、普通编辑、再打印后原外部公式、链接及源关系字节和编辑内容保留。公式/表格/XLSX回归组合60项437断言通过；PDF原回归4项17断言通过。PDF先校验有效ZIP，含外部链接时明确要求导出Excel，在创建临时目录和启动转换器前拒绝，避免自动读取外部目标。首次PDF原失败进程用例传入非ZIP文本而不再到达进程，改为有效拥有XLSX后实际失败进程与目录清理断言恢复通过。无读取第三方文件、网络链接或业务数据库写入。

外部链接表格结构公式修改仍沿用拒绝，因为完整引用迁移尚未实现；普通编辑/打印验证不代替填单、多链接索引、真实登录HTTP和Office打开计算。模块接入不代表这些均已验收，整体客户/邮件1:1未完成。最终API完整类型检查通过，停止拥有监督111548及5个子进程，启动116144加载新API；前端保持.next-document-storage-notice-20261011，无数据库迁移。启动时Agent尚未监听，核验同一监督和子进程后等待，未因初次连接拒绝重复重启。

## 2026-10-11 外部链接 ZIP 保留模块基础

新增sales-order-document-external-links，读取源workbook externalReference及对应externalLink关系、Content_Types覆盖声明，核对唯一引用/关系、部件存在及限定的包内路径；保留externalLink XML和其源关系原字节。输出分配不冲突的关系ID，按原引用顺序生成externalReferences，在definedNames/calcPr等后续元素之前插入，避免错误追加到工作簿末尾。源缺失或输出已有外部链接时明确拒绝，完成全部检查后才修改输出包。没有访问链接目标文件或网址。

实际ExcelJS工作簿与JSZip构造外部链接包验证3项11断言：链接及源关系字节一致、关系/类型声明及元素顺序、关系ID碰撞保留旧关系、缺少源部件时输出不变。格式检查通过；初次检查发现escape与全局名称冲突，已改escapeAttribute。模块尚未接入readSalesOrderDocumentTemplate、编辑/打印/填单或结构输出，现有externalLinks读取拒绝及公式拒绝保持；因此不能将基础模块标为用户已有外部链接支持。还需验证内部链接元数据、多个链接及索引、完整读写路径、转换器行为和实际Office打开。无业务数据库、成员授权或服务重启，整体1:1仍未完成。

## 2026-10-11 外部工作簿引用检测遗漏修复

结构公式处理此前拒绝无引号[Other.xlsx]PI!A3，却接受'[Other.xlsx]PI'!A3，带本地路径的形式还可能误归为三维引用。先新增回归实际复现带引号形式未抛错，再在已解码工作表限定符中统一检测外部工作簿标识。带引号文件名、路径及数字工作簿标识现在与现有外部引用限制一致；双引号文本字面量中的相同文字继续完整保留，普通本地引用正常移动。

公式/实际XLSX及表格结构两文件15项85断言通过，API完整类型检查通过，格式检查保留原测试的一处模板字符串提示。没有改写输入文件、数据库结构或成员授权；受控重启API加载修复，前端仍.next-document-storage-notice-20261011。这修复不一致的检测边界，避免未验证的外部链接进入结构写出，不是外部链接编辑能力补齐。完整externalLinks部件/关系保留、Office实际打开计算及OKKI跨角色仍待实施和验收，整体1:1未完成。

## 本地真实 PDF 转换运行环境

2026-10-11 为本机准备项目目录内的 LibreOffice 26.8.1.1 运行环境。使用 winget download 下载官方 The Document Foundation MSI，安装包 SHA256 与 winget 清单匹配、Authenticode 签名 Valid，签名者为 The Document Foundation。只执行 MSI /a 解包，将程序移到已忽略的 .pi-runtime/libreoffice，未执行系统普通安装或文件关联设置；现有 VC 运行库不修改。非敏感来源、摘要和版本写入 .pi-runtime/libreoffice-runtime.json。根 .env 配置已有可选 ORDER_DOCUMENT_PDF_CONVERTER_PATH，沿用 .env.example 和 API 环境合同，不新增包内环境文件。

真实转换使用独立创建的 XLSX：正文、12+3 公式、页眉页脚，随后插两行。正式转换函数调用真实 soffice，产生一页有效 PDF；独立 pypdf 读取验证正文、页眉、页脚和计算结果 15，pdf-lib 校验有效页面，转换临时目录新增残留为零。首轮 MSI 使用非 Windows 路径格式返回 1619，修正为绝对 Windows 路径后解包退出 0；未计失败执行为通过。

隔离真实密码登录 HTTP 在配置转换器时验证 capabilities.pdf=true、下载 PDF 的实际魔数/类型/私有缓存头、正式 PDF 归档的来源与 contentType、磁盘字节及同请求恢复不新增文档。已有缺少转换器及错误程序拒绝分支继续执行。测试初次将文档字段误写为 mimeType，修正为实际 contentType 后通过；最终整组 1 用例 482 断言及 API 类型检查通过。配置启用后的慢转换验收超时调整为 150 秒，缺少转换器时仍使用 30 秒。本轮没有触发真实邮件发送或改变业务成员授权；所有 OKKI 文档布局、复杂 Office 模板及浏览器 PDF 交互仍不能据本次样例宣布完全一致。

本地服务已受控重启加载可选转换器路径，当前守护 113348，API 63844、网页 24872、Agent 94136；后端 /health 及网页 /sign-in 均 200。前端继续使用已验证的 .next-export-structure 构建，无需因环境配置重建。转换器程序保留在项目 .pi-runtime，实际浏览器登录和复杂模板 PDF 对照仍待后续验收。

## 导出副本行列编辑与有序草稿

2026-10-11 新增导出副本插行、插列、删行、删列和撤销最后一步入口。结构变化前的单元格修改及打印设置按顺序保存为 exportSteps，后续结构变化移动已修改的内容、公式和分页位置；当前待应用的单元格及打印设置在这些步骤之后执行。草稿沿用每用户、客户、订单的会话存储，源模板不修改。网页网格、编辑器、下载预览和正式生成合同均接收同一组步骤，生成回执审计核对 exportStepsSha256，改变步骤不得复用原请求回执。

隔离实际生成服务验证先修改 A1 为 Export label、再插两行后落盘 A1 为空、A3 为 Export label，相同请求恢复同一文档，改变步骤返回冲突；回收、生成及权限集成套件 279 断言通过，测试 schema 清理后为零。此前 Bun 原生进程崩溃的一次执行未计作通过，仅清理经所有权检查确认的残留 schema 后重新运行。XLSX 聚焦测试 34 项 303 断言通过，有序草稿 JSON 恢复及撤销测试 1 项 8 断言通过；API 类型检查通过。

腾讯 BSK tplf 使用无数据库的生产组件 fixture 验证：插两行后网页预览第 1、2 行为空，第 3 行为 SO-FIXTURE；关闭并重开对话框保留 PI 插行 1×2；删除未确认时应用按钮禁用；撤销最后一步后操作消失且撤销按钮禁用。会话停止 failed=[]，fixture 已关闭。切换工作表或行列类型会重置删除确认。真实登录 Cookie 下的结构编辑、删除后的 Office 布局、完整 OKKI 跨角色对照仍未由本轮证据证明完成。

生产构建 .next-export-structure 成功并完成类型检查，启动配置已切换到该目录。守护进程 34752 受控启动当前 Agent、API 和网页；后端 /health 及网页 /sign-in 均返回 200。本轮未修改数据库结构，未发送真实邮件，整体 OKKI 对照目标仍在进行中。

后续补齐真实密码登录 Cookie 的有序编辑 HTTP 验收，使用 55441 隔离数据库及临时文件目录。实际下载文件先修改 A1 再插两行，A1 空、A3 为 Ordered HTTP export、页眉保持；网格第 3 行与文件一致；缺失会话 401、非法行号 400、撤销客户编辑授权后相同 Cookie 的下载及网格预览立即 403，预览不创建归档及生成记录。正式生成加入先修改 A4 再插一行步骤，提交后故意断开 HTTP 响应，再用原请求恢复，磁盘 A4 为空、A5 为 Recovered ordered export，文档、生成及审计各一条，移除有序步骤后复用请求返回 409。现有上传、公海与来源权限用例一并执行，最终 1 用例 469 断言通过。此证据覆盖 Nest 后端实际登录请求，未等同于业务浏览器完整验收或 OKKI 所有角色对应。

## 导出副本结构处理后端接入

2026-10-11 当前代码复核确认模板结构保存与编辑器已实现，剩余差异为导出副本的结构操作。生成/预览合同新增可选structureOperations，沿用现有操作边界校验；统一renderSalesOrderDocumentExport执行订单填充→行列结构→变换后坐标单元格编辑→打印设置，使用变换后的字段映射读取文档。源模板不写入。预览与正式生成共用实现，生成审计增加exportStructureSha256并在回执恢复时核对，同请求改变结构返回409，旧无结构请求仍按null匹配。

实际XLSX用插两行验证订单号A1→A3、产品A5→A7、公式D5→D7及B7*C7、页尾D8→D10；随后B7编辑及A4页眉生效，源模板保持原值，缺失工作表拒绝。首轮页眉断言遗漏既有居中标记&C，改为实际格式后通过；36测试331断言。隔离实际生成服务读取落盘文件并验证A1空/A3有内容，同请求重试同结果、改变插入行数409、文件和生成记录各1。整个回收/生成/HTTP集成套件279断言，API类型检查通过。生产后端受控重启为守护47640；前端导出副本的行列控件、操作草稿恢复、真实Cookie结构预览/保存与浏览器交互尚待接入和验收，不能把后端能力记作完整功能完成。

当前状态（2026-10-10）：来源模型、邮件附件归档、订单 Excel 单据生成、来源筛选、批量 ZIP 下载、模板值/公式/样式编辑与网页网格已实施，相关隔离数据库、HTTP 和部分浏览器验收见后文记录。业务服务恢复、迁移与部署、PDF 转换、完整模板结构编辑及剩余验收尚未完成。后文按时间保留历史记录，早期「尚未实施」不代表当前状态；此文件不作为 OKKI 1:1 完成证明。

## 已核验的现有能力

- `CustomerDocument` 原先只有客户、目录、存储及上传者元数据。本次增加来源及来源附件、订单标识，现有单文件和文件夹上传通过 `CustomerDocumentUploadService` 写入实际文件及 READY 记录，默认来源为 MANUAL。
- `EmailAttachment` 保存邮件关联、文件名、类型和可选内容。`ConversationService.attachmentContent` 已执行邮件可读范围及邮箱附件下载检查，不能用客户读取权限绕过这些检查。
- `SalesOrder` 通过 Deal 关联客户，目前订单路由只有列表、创建、更新、删除，没有生成单据和文件存储能力。不能将订单记录本身作为“已导单据”文件。
- OKKI 已观察到三种上传方式筛选，但附件归档后的授权、原邮件删除后的行为和单据生成格式尚无直接证据。

## 实施顺序与接口约束

1. 为客户文件增加 MANUAL、MAIL、SALES_ORDER 来源及对应来源标识；既有手动上传记录迁移为 MANUAL。数据库约束限制来源与标识的组合，普通上传接口不接受客户端指定来源。来源文件删除后仍保留归档来源标识，避免误改为手动上传。
2. 接入邮件附件归档接口。输入客户、目标目录和附件标识；输出实际客户文件标识、版本与来源。检查当前会话、客户读取和编辑、邮件读取及附件下载，并在提交前重新检查。附件内容缺失时明确拒绝，不能创建空文件。复用实际文件写入、校验摘要、提交结果恢复及审计机制；拒绝时清理本次未提交文件，未知提交结果保留文件供对账。
3. 接入销售订单单据生成和归档。由有权读取订单及编辑客户的用户明确执行，将实际生成的文件存储并关联订单、客户及生成版本。仅持有客户权限不能读取不可见订单。文件生成格式先根据源界面和专用测试数据核对，不能用菜单入口或订单 JSON 代替单据。
4. 列表契约增加来源筛选，文件页和计数使用同一权限及来源条件，组合现有名称、类型、目录和日期条件。界面在数据接入后提供对应选项，提交筛选返回第一页，重置保留名称搜索的现有行为。

## 验收场景

- 既有手动文件不丢失，来源迁移准确；普通上传不能伪造邮件或订单来源。
- 邮件只读共享、无下载权、客户无编辑权、撤权后旧页面及注销后旧会话均拒绝归档；拒绝不能留下 READY 文件或成功审计。
- 跨客户、跨邮箱和不存在的附件不泄露文件内容。内容缺失、超出大小限制和摘要校验失败均明确失败。
- 提交前失败与提交后响应不明确分别核验存储清理和原回执恢复，重复恢复不增文件或审计。
- 有权归档邮件附件和生成订单单据后，真实磁盘内容、摘要、来源关联、组合筛选、分页计数和下载一致。
- 源文件删除及归档后权限变化的对应行为仍待 OKKI 专用数据补证，不能据管理员可见界面推断所有角色行为。

## 来源模型验证

迁移 `20261012050000_customer_document_sources` 为既有记录补充 MANUAL 默认值，增加两种来源标识及客户/来源/状态/时间索引。来源标识采用归档快照，不建立随原邮件或订单删除而失效的外键；这保证标识保留，不代表原文件删除后的 OKKI 行为已核验。

隔离 PostgreSQL 临时 schema 执行实际迁移 SQL，验证旧文件存储键、摘要及大小保持，三种有效来源组合通过，缺失、混用、空白、首尾空格或制表换行及超长标识被来源约束拒绝。验证 SQLSTATE 23514 及具体约束名称，18 种组合、旧文件和回滚清理合计 48 断言通过。事务回滚后确认临时 schema 不存在。Prisma Client 生成、数据库及 API 类型检查通过。

生产数据库和既有隔离业务表尚未应用本次来源迁移；完整数据接入与浏览器验证仍待实施。

2026-10-10 保存及恢复接入：persistUploadedCustomerDocument和findCommittedCustomerDocumentUpload新增独立的内部来源参数，Zod严格区分MANUAL、MAIL及SALES_ORDER并验证原标识；普通上传元数据仍strict，客户端混入来源字段会拒绝。保存明确写入来源快照，回执联合来源及两个标识核对，默认手动回执不能恢复邮件归档记录。仅在受保护的55441专用测试库应用来源迁移，生产库未修改。真实SQL建立三种来源记录，正确来源可重复恢复、错误来源或原附件标识拒绝、记录始终3条；事务回滚后客户及文档均不存在。新SQL与持久化单元测试4项46断言通过，真实密码登录HTTP上传/公海/授权/旧会话原用例1项149断言通过。API类型及聚焦Biome通过，原持久化文件两处非空断言警告保留。邮件归档端点、订单单据生成和来源筛选仍待实施。

2026-10-10 邮件归档服务及REST接口：私海/公海archive-mail入口使用实际会话重新核验（禁用Cookie缓存）；严格客户路径与body，客户端来源字段拒绝。服务在Serializable事务联合客户读取/编辑、目录归属、全局邮件读取/下载、邮件关联客户及实际邮箱附件下载授权。读取真实已同步附件内容，64MB限制、名称/MIME验证、实际写盘和摘要；提交前重新授权与比对附件摘要及元数据。READY记录保留MAIL来源，单笔归档审计；确定拒绝清理本次文件，不明确提交结果重新授权核对原来源回执，未知结果不删文件。生产CompaniesModule注册Controller/Service，API395模块构建及类型通过。隔离SQL/磁盘1项19断言通过，包含只读共享拒绝、授权下载成功、跨客户/缺目录/客户只读/缺内容拒绝、提交前真实撤回邮箱读取后拒绝且存储/文档/审计不增；真实密码Cookie/Nest HTTP1项156断言通过，含归档201及磁盘内容、未登录401、伪造来源400、注销旧Cookie401。证据.scratch/document-mail-archive-{sql,http}-check.log。未发送邮件。归档界面、完整公海与账户授权场景、提交结果不明确故障注入、来源筛选和订单生成尚未完成，业务迁移/运行恢复仍待处理。

2026-10-10 来源组合筛选与共享界面：customerDocumentListInput增加严格三类source，实际list将source加入既有授权/READY/目录/名称/类型/日期where，rows/count共用条件并返回来源。生成tRPC仍29路由366过程。CustomerDocuments新增上传方式草稿与提交/重置，使用共享Select，提交回第一页，重置保留名称搜索。真实SQL验证MAIL联合DOCUMENT/根目录/日期/大小写名称、MANUAL排除邮件及无公海权限拒绝，来源改为SALES_ORDER后对应命中且MAIL不误入；与原权限/上传/移动测试3项88断言通过。腾讯BSK cpje实际组件隔离夹具21文档中选择邮件附件，提交probe source=MAIL/page1/pageSize20，仅显示image.png/总1；重置恢复全部上传方式/21条。证据.scratch/document-source-{mail,reset,probe}-cpje.json，会话停止、shutdown成功、夹具进程0。API/App类型与聚焦Biome通过（原service非空断言警告保留）。订单筛选是实际已归档来源查询，订单文件生成流程仍未实现；邮件归档界面及业务生产部署仍待完成。

2026-10-10 邮件附件归档界面：邮件详情关联客户新增poolState返回字段，附件旁接入共享CustomerDocumentMailArchive，私海/公海使用对应REST入口。按钮联合线程附件下载、全局邮件读取/下载、客户读取/编辑及记录授权，无权隐藏；目录弹窗复用实际目录树，默认根目录、提交期间锁定、成功按钮已归档并刷新文档/线程/授权，失败刷新权限。腾讯BSK urwo实际组件隔离夹具选择folder-1提交attachment-fixture，REST模拟201，弹窗关闭已归档按钮禁用，probe确认三项输入；首次撤权截图仍pending而非完成，不作为结果证据。重新独立sacj弹窗打开后模拟撤权，旧确认403，等待权限刷新结束后按钮/弹窗/目录全部隐藏，证据.scratch/mail-archive-{success-urwo,revoked-sacj,probe-urwo,probe-sacj}.json。两session停止、两fixture服务shutdown及exit0；API/App类型、聚焦新组件和夹具Biome通过。夹具接口模拟，上一批真实登录/SQL后端证据独立保留。实际完整邮件详情浏览器联调、公海/多账户授权、未知提交故障、订单生成及生产部署仍未完成。

2026-10-10 归档提交异常恢复及公海补证：真实SQL事务提交完成后仅注入提交返回错误，实际archive再次重新授权并按来源元数据查回执，三次事务（准备/提交/恢复）返回原READY记录；一份内容和一条归档审计，无重复记录。实际密码Cookie/Nest HTTP同样注入真实提交完成后的错误，入口仍201且原SQL、磁盘内容和单审计核对通过，未登录/非法来源/旧会话等继续保留。扩展公海SQL场景：相同公海客户走私海入口404，仅有私海权限用户公海入口403，owner公海入口归档成功且客户/source/字节正确；本次客户和文件显式清理。SQL服务1项31断言、HTTP1项159断言通过，证据.scratch/document-mail-archive-recovery-{sql,http}-check.log。此为提交回调返回故障，不是实际TCP响应丢失或浏览器重复提交幂等；公海完整HTTP/多邮箱账户、生产联调及订单生成仍未完成。

2026-10-10 公海归档真实登录HTTP补证：同一实际Cookie与Controller/Service/SQL完成私海及公海路径边界，未登录公海401、仅有私海编辑及邮件下载授权访问公海403；增加公海read/update后对私海客户走公海仍404，将独立测试客户正确入公海后走私海404、正确公海归档201。实际READY文件companyId、MAIL来源及磁盘内容正确。注销真实SQL会话后私海和公海旧Cookie均401。finally按本次原附件和测试用户清理归档文件记录并确认0条，独立客户由原套件清理，临时磁盘仍按已有清理。完整HTTP1项169断言通过，证据.scratch/document-mail-archive-public-http-check.log。此补齐上一轮公海SQL的真实登录接口证据；多账户授权、TCP响应丢失/请求幂等、订单生成与生产部署继续未完成。

2026-10-10 独立邮箱账户归档SQL补证：在原实际归档用例中创建同一测试用户两份非legacy IMAP账户，原消息sync绑定账户一；收件成员仅canRead时归档404且文档总数保持3，补canDownload后归档真实READY记录与磁盘字节成功。将同一消息sync移到账户二（未授权），账户一授权不能跨账户使用，归档404；移回账户一并实际撤回read/download后旧附件归档404，文档/磁盘均仅保留原4份，不增拒绝文件。finally还原sync为空账户，删除两账户，SQL确认其授权记录0条；原套件清理归档文件、临时目录及测试用户。SQL1项40断言通过，证据.scratch/document-mail-archive-account-sql-check.log。仅使用隔离SQL和磁盘，未连接真实IMAP/SMTP。独立账户完整Cookie/浏览器对应、网络丢响应幂等、订单生成及生产部署仍未完成。

2026-10-10 邮件归档请求幂等实施：CustomerDocument新增nullable唯一archiveRequestId，迁移限制仅MAIL使用合法UUIDv4；来源参数内部携带标识，普通上传元数据不能伪造。归档输入requestId规范为小写，未携带的旧调用生成新标识；新界面保留本次标识和目录以便失败重试，明确换目录生成新操作标识。服务在准备和提交事务重新授权并核对请求绑定的用户、客户、目录、附件、READY状态、内容摘要/大小/名称/MIME；相同请求返回原文件，冲突内容409。实际并发写冲突后再次授权恢复原回执，删除本次未引用文件；未知结果保留未证明无引用的文件。迁移仅应用55441专用库，业务未迁移。真实SQL并发首次提交两份同请求返回相同id，重复和大写UUID重放相同结果，唯一记录/文件/审计一份，换目录或无权限重放拒绝；累计1项51断言。真实登录HTTP同请求重复返回相同id/version并保留单记录/审计，原异常恢复、公海、授权及旧Cookie检查保留，累计171断言。真实迁移临时schema验证手动文件不能带请求标识、非法UUID拒绝，53断言及回滚清理通过；来源持久化回归46断言通过。腾讯BSK hmyo真实组件夹具第一次模拟503，错误保留可重试，第二次201；probe两次请求标识和目录相同，已归档按钮禁用。证据.scratch/document-mail-archive-idempotency-{sql,http}-check.log/.scratch/document-archive-request-migration-check.log/.scratch/archive-retry-{failed,success,probe}-hmyo.json。session/server均清理，前后端类型及聚焦Biome通过。首次回归发现额外审计字段误入严格来源参数，已移回审计并重跑通过。尚未证明实际TCP响应断开、页面重载后的请求标识持久恢复、订单生成及生产部署。

2026-10-10 页面刷新请求恢复接入：归档提交前将requestId与folderId写入sessionStorage，key联合实际权限用户、客户、公私海及原附件；打开弹窗从原待确认请求恢复标识与目录，结果不明确保留记录，成功清除。严格校验恢复字段，损坏或不可用存储阻止继续提交，未保存标识不发出请求。无需useEffect，无自定义样式。新隔离存储测试2项10断言，覆盖新消费者恢复同请求、四维隔离、损坏数据及存储写入失败；App类型与聚焦Biome通过。此为实现与逻辑测试，尚未完成真实浏览器刷新或TCP断开验收，不据此声称页面重载全链路已验证。生产仍未部署。

2026-10-10 腾讯BSK刷新恢复验收：实际共享归档组件夹具（--documents --archive --archive-response-loss），选择folder-1，第一次POST模拟503并显示结果不明确，navigate同一URL重新加载页面，再打开弹窗并确认，第二次201显示已归档禁用且弹窗关闭。仅通过交互及服务端probe核对，两次requestId相同、folderId同为folder-1、恰好2次请求；未读取浏览器存储。证据.scratch/archive-refresh-{failed,reopened,success,probe}-fpkz.json。第一次夹具漏带--documents导致无权限UI，已shutdown确认exit0后以正确参数启动；重开弹窗动画期scroll不可见后沿用同一session重试成功。session停止，fixture shutdown，进程退出。此补齐真实浏览器页面重载恢复证据，接口仍为模拟503/201，实际TCP断开及完整业务后端部署未验证。

2026-10-10 真实HTTP连接丢响应验收：隔离库真实密码Cookie/Nest Controller/Service/SQL/磁盘用例增加仅测试中间件，指定请求在response.end发送前直接destroy实际socket；实际归档已提交READY，而客户端fetch/json失败。相同requestId重新POST201返回同一id/version，附件文件记录1、单笔归档审计1、磁盘内容archive-http核验通过；清理本次文档和磁盘。原公海、权限、提交回调恢复及旧Cookie检查全部保留，累计1项179断言通过，API类型通过，证据.scratch/document-mail-archive-network-http-check.log。初次response.destroy不能证明断连，改socket.destroy后客户端确实未得到完整JSON；不将失败注入尝试当作成功证据。finally补齐异常情况下归档记录删除前读取storageKey并清理文件，修复初次测试失败掩盖原错误的ENOTEMPTY；首轮遗留的确切随机临时目录crm-upload-auth-ICsvC5按绝对路径及文件格式验证后原生PowerShell清除，确认目录不存在。全程测试端口/55441专用库，未改业务数据库/生产中间件，未发送邮件。生产恢复/部署、订单来源生成、全局回收站及其它全范围保留项继续未完成。

2026-10-10 OKKI订单单据只读对照：腾讯BSK mvsl工作台→交易→销售订单，等待真实列表加载后只读打开现有订单新标签。详情关联生成仅观察到新建日程；更多菜单包含导出/解锁/成员管理/复制/删除，只点击导出进入模板导出页面，未点击下载/保存、未修改订单或模板。页面左侧模板库和快捷文本，已有.xlsx订单/PI/Contract模板；主体Excel/Pdf切换、实际电子表格预览编辑区域，提示Office预览内嵌图片限制及WPS查看。未读取模板文件内容，未验证模板占位符、导出落盘、自动客户文件归档或生成版本行为；不能声称这些已与OKKI一致。新建入口先显示识别PI介绍（EXCEL/PDF智能识别及企业管理映射设置），仅关闭介绍，未创建任何订单。证据.scratch/okki-order-{detail-loaded,more,export-ready}-mvsl.json及.scratch/okki-orders-{ready,create}-mvsl.json，原业务文本仅存本地隔离证据，不写客户姓名/订单号至文档；session停止全部测试标签清理。下一步完整数据链路：模板记录与合法.xlsx资产及版本→严格模板字段/明细映射→实际Excel/PDF生成→权限联合订单read与客户read/update（不能复用需要订单修改的assertSalesOrderAccess）→生成版本及模板版本快照→来源SALES_ORDER和实际磁盘/摘要/回执→列表来源筛选和下载。仅现有客户权限不能越权读取订单；公海订单当前不可读，应先核验原权限契约。需要模板配置与预览格式补证，不能用订单JSON或固定表格替代模板导出完成声明。

2026-10-10 订单模板数据源实施：salesOrderDocumentSnapshot使用现有deals.orders只读权限上下文的SalesOrder实际范围，并联合company read范围查询；不能使用需要订单修改的assertSalesOrderAccess。返回模板内部schemaVersion1快照、客户/订单/明细标识、条款/备注/日期及真实decimal.toFixed数量3位/价格金额2位，稳定createdAt/id排序和SHA256版本摘要。无float金额转换，无生成或保存单据接口完成声明。真实55441 SQL用例1项10断言通过，核对999999999999.99金额和单价、0.001数量、明细顺序、重复读取hash相同、订单变化hash不同、移至sales不可见客户后拒绝、转公海后owner也拒绝；finally还原客户并删除订单/明细，SQL订单0。API类型及新生产模块聚焦Biome通过，证据.scratch/order-document-snapshot-sql-check.log。初次套用通用scopedDatabase对嵌套必选关系注入where触发Prisma参数拒绝，已改为显式现有上下文范围及客户读取条件；other成员有兼容权限，不能假设其无访问权，改核对确定不可见sales范围。该模块是后续生成服务数据接入，模板资产/version、Excel/PDF渲染、归档端点/UI及真实下载仍未实现。

2026-10-10 模板和生成版本数据模型实施：新增SalesOrderDocumentTemplate（ownerId、名称、当前version、软删除）、独立TemplateVersion（实际.xlsx字节、摘要/大小、bindings映射、创建人及版本唯一）和Generation（唯一请求标识、订单/客户/生成者快照标识、具体模板版本FK、JSON订单快照及摘要、XLSX/PDF格式、实际CustomerDocument关系）。模板版本限制删除以保留生成链路；文档删除时生成记录documentId置空、版本快照保留。SQL约束校验版本正数、字节长度匹配且1..10MB、合法摘要、xlsx文件名、JSON对象、合法UUIDv4、合法格式，模板版本及请求/文档唯一。实际模板文件包/公式合法性需后续上传解析验证，不能凭扩展名通过声称模板已可用；个人ownerId基础模型不声明已实现OKKI团队模板权限。隔离临时schema执行真实迁移1项19断言，验证版本2新增后生成仍版本1、受引用版本删除拒绝、字节/hash/扩展名/JSON/重复版本/格式/UUID拒绝、删除文档后版本链路保留；事务回滚schema0。仅55441专用库应用第134迁移，业务库未改。Prisma格式/Client生成及DB/API类型通过，证据.scratch/order-template-migration-{check,deploy-check}.log。上传/模板管理/字段映射、渲染、归档服务和界面继续未完成。

2026-10-10 Excel模板校验与填充模块：API增加exceljs4.4.0依赖及lock，先查看官方仓库https://github.com/exceljs/exceljs并按安装包README/index.d.ts实际API实现。严格bindings指定工作表、单值地址及支持字段、明细起始行/预留容量/列映射；10MB模板、1000ZIP成员/64MB实际流解压限额、不接受宏/外部链接包、重复路径或缺workbook、地址越界/非合并主单元格/单值与明细重叠拒绝。当前按模板预留明细区域填写和清空未使用行，超过容量拒绝，不声称动态插行行为已与OKKI一致。ExcelJS读取真实xlsx包、填入数据库快照、保留原模板样式/公式/页脚、输入模板字节不改；数值经toFixed精度回核后按Excel数值写入，字符串含等号作为literal单元格，不当作公式。开启fullCalcOnLoad，保留模板公式而不声明服务端已计算公式结果（PDF需后续转换器计算）。真实Workbook构造/渲染/再次读取2项21断言通过，核对字体/合并/中文/小数/大金额/数字格式/清空旧行/公式/页脚/打印方向/原模板不变，及无效包/缺sheet/越界/合并非主/重叠/明细不足/缺明细映射/无法无损数值拒绝。API类型与3新模块聚焦Biome通过，证据.scratch/order-document-xlsx-check.log。宏/解压炸弹限额代码尚未独立攻击夹具验证；其它Excel高级特性不依据当前小模板测试宣称全保真。模板上传/管理、生成归档HTTP/UI、PDF与生产部署继续未完成。

2026-10-10 模板管理服务接入：正式DealsModule注册SalesOrderDocumentTemplatesService，list仅返回当前活跃工作区用户自己的未删除模板元数据；asset联合owner/未删除/version范围并重新校验实际字节长度与SHA256。严格save输入含请求UUID（用作独立revisionId）、创建/更新期望版本、名称/安全.xlsx文件名及bindings，复制实际字节防调用者异步篡改；解析真实xlsx后Serializable事务创建模板/追加版本，旧版本无update，CAS阻止旧版本覆盖，单笔版本审计。同请求准备/提交回执均核对当前用户、模板、版本、文件名/摘要、bindings语义及审计名称（JSONB键序不作差异），未知提交结果重新授权查回执。原请求回执优先且无权/旧版本提前拒绝，减少不必要文件解析。真实55441 SQL用例1项16断言，覆盖同请求单版本、磁盘式字节内容实际持久存入DB并校验、仅本人可列/读、他人不能改、不同名称复用请求拒绝、版本2追加及版本1保留、原创建请求在后续版本追加后仍可恢复原回执、旧版本更新拒绝、停用用户读取/重放拒绝、finally模板和revision清理0。初次默认5s超时后Bun进程明确崩溃，未计成功；修正ZIP目录项跳过、30s测试预算和回执预检查后实际142ms通过。崩溃遗留1个模板按专用DB、创建时间、测试owner前缀、测试名称、具体.xlsx内容且无Generation引用逐项核验后清理，剩余0；只处理本次模板/版本及模板审计，未改业务库。XLSX21断言回归、API类型和4文件Biome通过，证据.scratch/order-templates-sql-check.log/.scratch/order-document-xlsx-check.log。服务尚无上传HTTP/controller、模板管理界面及团队共享权限；不能把provider注册当完整可用功能。

2026-10-10 模板REST上传/读取/下载实施：正式DealsModule注册SalesOrderDocumentTemplatesController，GET个人列表、POST单.xlsx+metadata multipart保存、GET指定模板/version下载真实原文件。各入口实际auth.api.getSession禁用Cookie缓存并比对用户/session，服务再次检查活跃工作区成员和归属；上传在读取文件前校验用户，严格metadata不能伪造owner/filename，实际filename取上传项；私有no-store响应，文件以xlsx MIME/RFC5987 attachment名称及真实长度输出。接收器单文件/单metadata，10MB文件/64KB字段、拒绝重复或额外parts、截断/格式错误/断开，完整收到后才提交，无临时磁盘文件。正常2part被最初parts=2事件误拒，改parts=3加既有单file/field及名称检查，真实额外文件HTTP400通过，不把最初失败当通过。合同拆分未refine基础metadata再完整input联合版本检查，避免Zod对refined schema omit的运行时限制。真实密码Cookie/Nest/SQL HTTP完整用例197断言，通过未登录list/upload/download401、伪owner400、正常上传201、同请求201同receipt/单版本、原字节下载200/no-store、改变owner后原Cookie下载404、多文件400、无效xlsx400且版本不增、注销后旧Cookie下载和保存401。finally清理模板/revisions0及原邮件/客户测试数据；隔离55441，业务无改。API类型/4文件聚焦Biome通过，实际API400模块/1.91MB构建通过，证据.scratch/order-template-upload-http-check.log。模板管理UI、自动映射/预览、团队范围、生成归档与PDF仍未完成；生产后端未启动或部署。

2026-10-10 真实Excel生成归档服务及HTTP实施：正式DealsModule注册SalesOrderDocumentGenerationService/Controller，POST api/order-documents/:companyId/generate刷新实际会话禁Cookie缓存并比对session，严格订单/模板版本/请求UUID/目录及可选expectedSnapshotSha256，不能客户端伪造来源。仅当前可读取且客户可编辑的私海订单、属于当前客户的目录、当前用户自己未删除模板具体版本；真实模板/订单快照渲染XLSX，既有客户文档存储实际写盘/摘要，READY来源SALES_ORDER及sourceOrderId，事务保存独立Generation指向具体模板版本/订单快照摘要/文件，单笔生成审计。准备/提交/回执恢复均重新授权，提交前订单摘要/模板摘要/文件名一致；数据变化409，确定拒绝清理本次文件，未知结果保留未证明无引用文件；相同请求并发事务冲突恢复原记录并清理自身未引用副本。文件名保留订单号与模板名，受控截取防超出客户文件长度。专用55441 SQL/实际磁盘1项25断言：并发/重放同结果、单Generation/审计/文件，读取实际xlsx订单号/产品明细/数字金额，客户只读/错客户/缺目录/期望旧摘要拒绝；真实提交后注入返回错误三事务恢复且总2份；提交前真实修改订单后拒绝并清理本次文件/Generation不增，停用或改变订单后旧请求不能越权重放；finally还原用户/环境、清理模板/订单/生成/文档/磁盘，SQL0。真实密码Cookie/Nest/SQL HTTP210断言，新增未登录401/伪造来源400/缺客户编辑403/正确201/重放同回执/实际文件source/独立Generation及单审计/实际xlsx字节读取与订单号、注销旧Cookie401及生成清理0；原邮箱异常恢复/模板管理/客户权限检查保留。API类型、4文件聚焦Biome及403模块后端构建通过，证据.scratch/order-document-generation-{sql,http}-check.log。仅Excel服务和接口，无PDF格式冒充、无自动写真实业务数据。订单生成UI、模板编辑/预览、团队权限、PDF转换、业务运行恢复/迁移部署及其它整体保留项继续未完成。

2026-10-10 订单生成共享界面接入：OrdersPanel实际订单行新增OrderDocumentGenerate，DealSheet传真实deal.company.id，使用共享Dialog/Select/Field/目录树/Alert/Spinner，无useEffect或新样式覆盖；操作列通过既有表格宽度属性适配。联合company read/update及实际record read/update，legacy仅owner/admin；选择本人模板/version与私海目录，预览真实订单号/币种/金额，提交带expectedSnapshotSha256。新增真实GET api/order-documents/:companyId/orders/:orderId/preview，同一刷新真实会话机制和事务客户编辑/订单读取范围，错客户拒绝。成功禁用已生成按钮并刷新文档/订单/权限/预览/模板；失败刷新权限/数据且手动重试，无自动重复执行。sessionStorage仅事件保存并按实际user/customer/order隔离，恢复requestId、模板/version、目录及原快照摘要，坏存储阻止提交；显式换模板/目录产生新操作标识。空模板显示需先上传，不声称模板管理UI已实现。实际密码HTTP214断言补预览未登录/正确字段/注销旧Cookie；API/App类型、5文件Biome通过及API403模块构建。腾讯BSK szvr真实组件隔离夹具，选择PI test v1/folder-1，第一次模拟503错误保留，navigate同URL重新加载，再打开恢复模板并确认第二次201；服务端probe恰好2请求，同请求UUID/目录/模板/订单摘要，完成按钮禁用、弹窗关闭。证据.scratch/order-generation-{failed,recovered,success,probe}-szvr.json/.scratch/order-generation-preview-http-check.log。未读取浏览器存储，session停止、fixture shutdown/exit0。纯UI接口模拟与上述真实HTTP/SQL证明区分，完整业务订单页浏览器尚未联调。生成权限撤回/真实TCP断开UI、模板管理/编辑/预览、团队权限、PDF及业务迁移部署仍未完成。

2026-10-10 单据模板管理界面：OrderDocumentTemplateManager接入订单生成弹窗，支持个人模板列表、原Excel下载、上传.xlsx（10MB限制）、模板名称/工作表/订单字段地址/产品字段列/预留明细行配置、编辑已有模板并保存新版本。使用共享UI，无新增样式覆盖或useEffect；FieldSet在保存和读取中禁用编辑。新增模板版本metadata真实GET入口，刷新会话及本人模板访问/字节摘要检查沿用asset服务。保存前持久化实际用户隔离的请求UUID、配置、原文件名/内容SHA，刷新重新选择同文件才复用请求；文件名或摘要不同拒绝原请求恢复，明确改配置生成新请求。损坏恢复数据禁用保存并显示错误，显式新建可开始新操作。App/API类型检查通过；配置契约2项9断言覆盖前后端映射兼容、地址规范化重复和无效明细区域。真实密码Cookie/Nest/SQL累计220断言补metadata成功/no-store/版本字段/未登录401/他人模板404。腾讯BSK iqko在真实组件隔离夹具中编辑v1、模拟提交已保存后503、重新加载恢复原配置与原文件名、重新选择真实本地xlsx后二次保存成功，probe两个请求UUID相同、expectedVersion=1、模板相同、字节大小相同，返回已有v2；未读取浏览器存储。证据.scratch/order-template-{edit,failed,recovered,reselected,success,probe}-iqko.json及.scratch/order-template-metadata-http-check.log。浏览器fixture属于模拟接口，不替代真实业务联调；session已停止，fixture已中断关闭。最后新建入口/损坏恢复禁用补丁经类型检查，未另重复浏览器。团队模板权限、Excel预览、真实PDF转换、业务服务恢复/数据库迁移/前端部署及整体其余差异仍未完成。

2026-10-10 订单生成真实TCP及提交中撤权补证：真实密码Cookie/Nest/SQL HTTP夹具仅在测试请求标识下拦截响应end并销毁实际socket，生成首次客户端读JSON失败且计数1；实际SQL已有READY/SALES_ORDER文档及Generation，再用同一UUID正常重试201返回原documentId，来源订单文档1份、Generation1份、审计1条，实际Excel订单号仍正确，finally清理。完整HTTP1项226断言，证据.scratch/order-generation-tcp-http-check.log；该测试与已有模拟503 UI证据区分。真实SQL在准备成功/实际写盘后、提交事务前通过AccessService.assign把用户从sales切为readonly，正常生成入口403；准备/拒绝提交/回执重新授权3次事务，撤权请求Generation0、新文档0、新生成审计0、目录仍原2份，恢复角色和测试用户/文件后清理0。累计1项31断言，证据.scratch/order-generation-revoked-sql-check.log。API类型检查通过。腾讯BSK semj真实组件夹具选模板后模拟撤权，查询刷新后生成按钮/弹窗全部隐藏；点击旧ref返回element_not_visible，重新观察为空页面，不能把它算作提交403浏览器证据；probe实际生成请求0，证据.scratch/order-generation-revoked-final-semj.json及.scratch/order-generation-revoke-probe-semj.json。session已停止、fixture shutdown及exit0。当前业务运行检查仍55440/3001拒绝、3200HTTP200、55441连接，Docker两引擎pipe均超时，wsl真实list确认docker-desktop stopped，F可用约32.7GiB，Docker诊断info自有挂起进程已中断；没有重启用户环境或迁移业务库。真实业务订单页联调、PDF、模板预览/团队权限、业务恢复部署及整体剩余项仍未完成。

2026-10-10 真实Excel预览文件下载：新增严格salesOrderDocumentPreviewInput（无requestId/folderId/source），POST api/order-documents/:companyId/preview-file返回200实际XLSX、private no-store/nosniff及RFC5987文件名。刷新真实会话后按客户编辑/订单读取/本人模板具体版本授权；真实订单快照与真实模板渲染，不要求客户存储配置，不创建CustomerDocument/Generation/审计。渲染后第二事务重新授权并比较订单/模板SHA及文件名，撤权或版本变化拒绝输出。订单生成弹窗新增“下载Excel预览”，带当前预览订单摘要；检查真实文件MIME，下载后释放Blob URL，下载期间锁定生成/选择/关闭，错误刷新权限和数据。真实SQL42断言补无storage配置仍可预览、读真实xlsx订单号/产品明细、目录0/Generation0/文档0、只读/旧摘要拒绝、渲染后通过真实assign撤权403，两事务/无新增文件；原生成并发、TCP和撤权用例保留。真实密码Cookie/Nest/SQL HTTP237断言补预览未登录401/缺编辑403/非法字段400/正确200及文件头、读实际xlsx订单号、Generation0/文档0、旧摘要409；API/App类型通过，聚焦Biome通过。腾讯BSK ghjc实际共享组件隔离夹具选择template-fixture v1，下载6407字节SO-FIXTURE-PI.xlsx，实际ExcelJS读取A1=SO-FIXTURE/B3=10，probe预览1次生成0次；证据.scratch/order-preview-{downloaded,probe}-ghjc.json、.scratch/order-preview-download-ghjc.xlsx、.scratch/order-file-preview-{sql,http}-check.log。夹具为模拟接口，不冒充真实业务联调；session停止、fixture shutdown及exit0。当前环境LibreOffice两个常规路径不存在，WPS本地目录存在但其转换接口尚未验证。此次实现为Excel文件预览下载，网页内Excel预览编辑、真实PDF转换、团队模板权限、业务服务恢复/迁移部署与整体其余差异继续未完成。

2026-10-10 个人模板删除生命周期：严格DELETE api/order-document-templates/:templateId只接受expectedVersion；刷新真实会话，Serializable事务重新验证workspace用户有效、本人模板及当前版本，CAS软删除deletedAt并递增父版本，单独delete审计含原name/version和删除时间。历史TemplateVersion与Generation/CustomerDocument内容不改、不删除，已有单据保持可读；列表/asset/metadata/预览/新生成统一排除deleted模板，旧保存请求不能恢复已删模板。重复删除通过本人删除状态+版本+真实审计恢复同结果，未知提交返回故障也重新授权查回执，外国/旧版本/停用用户拒绝。管理界面新增共享确认Dialog与删除按钮，保存/读取/删除期间锁定，失败保留错误并刷新列表，成功清除正在编辑的被删模板与同模板未完成保存记录，保留其他未完成操作。SQL模板28断言验证提交实际成功再注入错误、两事务回执恢复、重复结果/单审计/原两版本字节保留及各授权拒绝；生成SQL49断言补模板删除后原2份单据/Generation/实际磁盘仍保留、新预览/生成拒绝。真实Cookie/Nest/SQL HTTP252断言新增未登录401/额外参数400/错版本409/他人404，实际socket断开DELETE（底层可能重试，断开计数>=1）后SQL已删除，再显式重试同结果200、单删除审计、版本保留，下载/metadata/预览404。App/API类型、4文件Biome及后端构建通过。腾讯BSK ntvy实际组件隔离夹具取消确认时probe删除0；再次确认后删除1次、template-fixture/expectedVersion1正确、列表模板移除，最终删除弹窗消失；证据.scratch/order-template-delete-{cancel-probe,final,probe}-ntvy.json/.scratch/order-template-delete-{sql,http}-check.log/.scratch/order-template-delete-generation-check.log。浏览器为模拟接口，session停止、fixture shutdown/exit0。OKKI对应删除/恢复实际行为尚未只读补证，此为已实现的个人模板生命周期，不声称1:1回收站。网页内Excel编辑预览、PDF、团队模板权限、业务服务恢复/迁移部署及整体其它剩余项仍未完成。
# 2026-10-10 订单模板包校验补证

2026-10-10 网页Excel内容预览接口开始接入：POST api/order-documents/:companyId/preview-grid，实际当前会话刷新与原previewFile源授权/渲染/二次复查复用；严格订单/模板版本/摘要和工作表/区域参数，不接受生成UUID或归档目录。读取实际生成XLSX，返回工作表列表、实际总行列及每个地址文本、合并主单元格、数字格式、公式和未计算标记。单次最多50行20列，可通过区域参数继续浏览，Excel合法最大坐标限制；无单据生成/归档/审计写入。真实Excel单元格测试验证实际订单号、客户原样文字、合并从属为空与主地址、公式缺缓存时needsCalculation、指定区域和缺失工作表；XLSX测试累计4项38断言。真实密码Cookie/Nest/SQL HTTP318断言新增未登录401、缺客户编辑403、正常200/no-store/真实订单号、缺工作表400、区域超限/额外requestId400、旧摘要409，原0归档/0Generation检查仍在。证据 `.scratch/order-document-grid-unit.log`、`.scratch/order-document-grid-real-http.log`。此为网页预览数据接口，页面尚未接入；不是Excel视觉版式1:1或网页编辑完成，完整样式/合并版式/数字格式显示、分页交互、编辑、PDF及业务部署仍需推进。

2026-10-10 大文件与下载接管提示：新增65MiB真实文件流式写入、校验快照、实际ZIP打包及Parse逐块解包，用实际SHA核验完整内容、只含001-large.bin、最大读取块64KiB且ZIP长度大于文件长度；底层/实际HTTP中断测试3项21断言通过，日志 `.scratch/customer-document-bundle-large-unit.log`。页面识别实际204且statusText包含IDM时显示下载管理器接管说明，保留选择，不将其当下载成功，也不误执行权限/文档失效清理。腾讯BSK pydp正常点击确认该说明可见、“已选择1”保留且按钮恢复可用，证据 `.scratch/bundle-interception-message-pydp.json`；没有修改浏览器扩展或绕过拦截。API/App类型检查通过；session停止、fixture shutdown清理文件并exit0。无拦截浏览器成功保存ZIP、源站打包结构及真实业务部署仍待完成。

2026-10-10 腾讯BSK批量下载浏览器核对：隔离文档夹具--documents --download-bundle使用实际打包底层和真实临时文件；仅记录读取/下载权限、无编辑权限。gcat浏览器勾选note-0/note-1后“已选择2”、批量下载可用、移动到禁用，probe准确记录ID与version1。BSK下载捕获超时，正常点击也出现失败；随后读取该独占页的网络元数据发现POST响应204，status_text为“Intercepted by the IDM Advanced Integration”，同时ERR_ABORTED。直接请求同一自有夹具返回200 application/zip，276字节、ZIP头和两条内容正常。因此只证明只下载权限页面选择/请求及扩展拦截原因，不能标为浏览器成功下载。证据 `.scratch/customer-bundle-{two,probe,network,normal-click}-gcat.json`；未禁用用户扩展/修改浏览器配置。会话停止，fixture shutdown清理21份测试文件和目录；正常浏览器ZIP下载仍待无拦截环境或用户调整后补证。

2026-10-10 批量下载版本变化/实际HTTP中断：真实密码Cookie/Nest/SQL套件在第二次批次元数据读取前修改隔离文件版本，200交付前重新读取拒绝409且非ZIP响应，finally恢复fixture版本及原服务方法，完整回归308断言通过，日志 `.scratch/customer-document-bundle-version-http.log`。另有真实HTTP传输夹具，8MiB真实文件经实际ZIP底层生成，客户端读取首块后取消reader，服务端pipeline以中断终止；验证实际新建临时目录1份已清理、原始文件仍存在。两项底层/传输测试共15断言，日志 `.scratch/customer-document-bundle-transport-unit.log`。传输夹具不包含真实身份/数据库授权，不能替代真实登录套件；浏览器实际选择下载和源站ZIP结构、业务部署仍待完成。

2026-10-10 批量下载多文件/公海/交付前撤权补证：真实密码Cookie/Nest/SQL套件增加公海两文件请求：无登录401、无公海download403、授予customer_pool.read/download=all后200，实际解包两条正确内容且编号顺序001/002；公司download授权不能从private入口下载公海客户404。客户领取回私有后，以指定反向顺序下载两文档，ZIP条目依照请求顺序；含不存在文件的请求404且非ZIP响应。测试仅在第二次documentsForBundle调用前撤销真实SQL角色下载授权，此时ZIP已完成；新事务拒绝403，不交付ZIP，记录实际新建临时目录1份并验证响应后目录不存在，恢复服务方法和授权。完整套件305断言通过，日志 `.scratch/customer-document-bundle-multiple-public-http.log`。真实客户端中断清理、批次过程中版本变化、浏览器实际下载、源站归档结构及业务部署仍未完成。

2026-10-10 批次事务/页面接入：CustomerDocumentsService.documentsForBundle在单个Serializable事务完成当前工作区/客户下载权限和整批READY未删文档读取，逐份核对输入版本并保留输入顺序；接口打包前/后分别调用该批次方法，避免逐文件独立授权事务造成一批不同视图。原真实HTTP285断言保持通过，API类型通过。页面新增批量下载按钮、ZIP类型校验、Blob下载与URL释放、提交锁/错误提示/刷新权限和清空失效选择；文档复选框允许下载权限或编辑权限，移动操作仍只允许编辑权限，批次处理期间禁用选择/清空与上传/移动。公海专项、多文件实际请求、并发撤权/中断清理以及浏览器下载仍待验收；源站打包结构尚未验证，不声称1:1归档结构。证据 `.scratch/customer-document-bundle-batch-http.log`。业务环境尚未部署。

2026-10-10 批量下载REST开始接入：POST api/customer-documents/{private|public}/:companyId/download-bundle，实际会话身份要求、严格仅documents[{id,version}]且最多200/不可重复；逐份沿用documentForOperation(download)公海或私有客户授权，旧版本409，存储缺失503。打包完成逐份复查当前权限与version/storageKey/SHA/大小/名称，才设置200 ZIP/no-store/nosniff及附件响应，客户端断开触发取消和临时文件清理。真实密码Cookie/Nest/SQL套件累计285断言：批量下载未登录401、缺权403、额外字段/重复选择400、旧版本409、正确200 ZIP并实际解包读取authenticated-content、撤权后403。证据 `.scratch/customer-document-bundle-real-http.log`。公海入口代码已接入但公海专项、不同文档/并发撤权/中断清理、统一事务授权复查、页面按钮与浏览器下载仍待验证或完善；不标为全部完成。当前各份授权分别事务，仍需将批量元数据读取/交付前复查收敛为批次事务，缩短检查间隔并确保同一批次视图。

2026-10-10 客户文档批量下载底层开始实施：新增withVerifiedCustomerDocumentBundle，复用逐份已校验下载快照，最多200份/总256MiB，流式生成独立临时ZIP、不将全部文件载入内存；条目按序号前缀避免同名覆盖，替换路径/控制字符，打包结束调用授权复查后才交付。无压缩store模式保持大小可预测；客户端中断、校验失败、撤权及成功均销毁流并清理自有临时ZIP/目录。新增archiver7.0.1及类型声明，未增加环境配置。实际ZIP解包测试1项9断言证明两份文件内容、不同安全条目名、交付前授权、撤权与SHA不匹配不交付，日志 `.scratch/customer-document-bundle-unit.log`。当前仅底层工具，REST实际身份/版本/权限复查、界面选择/下载、SQL/HTTP/浏览器验收尚未接入，不能标为批量下载完成或OKKI打包行为1:1。

新增真实ZIP夹具：重建合法XLSX作为可读取基线，分别加入宏vbaProject、externalLinks、父目录路径、绝对路径、Windows路径/反斜杠、重复workbook条目、单条目解压超过64MB和超过1000条目。初次运行发现绝对路径仍被接受，已在读取器补充拒绝绝对路径、反斜杠及冒号路径。重新运行3项31断言通过，原模板样式、合并单元格、公式和文字/数值渲染测试保持通过；API类型检查与聚焦Biome通过。证据 `.scratch/order-template-package-validation.log`、`.scratch/order-template-package-types.log`。测试未连接业务数据库或发送邮件，尚未部署业务环境，不能据此认定模板与OKKI完全一致。


2026-10-10 网页单元格预览浏览器验收：OrderDocumentGridPreview已接入生成单据窗口，实际解析XLSX单元格内容，支持工作表选择、每50行/20列分页、无缓存结果公式显示“待计算”；使用共享UI组件，无样式覆盖或useEffect。隔离页面新增preview-grid请求处理，复用真实salesOrderDocumentGrid解析器，权限/订单仍为浏览器夹具模拟，不能代替真实业务授权验收。腾讯BSK会话vhjf：原小表显示SO-FIXTURE与金额10且分页禁用；额外实际XLSX含51行/21列和第二工作表，页面显示待计算、翻页读取ROW-51及COLUMN-U-51、切换明细读取SECOND-SHEET且行列分页回到首区并禁用越界。证据 .scratch/order-grid-browser-vhjf.json、order-grid-large-vhjf.json、order-grid-row51-vhjf.json、order-grid-columnU-vhjf.json、order-grid-sheet-vhjf.json、order-grid-probe-vhjf.json。模拟撤权后页面内容整体隐藏，旧SECOND-SHEET不再出现；未观察到独立撤权错误提示，不据此声称错误文案验收完成。App类型检查exit0，.scratch/order-grid-browser-types.log；聚焦Biome通过。自建浏览器会话已停止，两次夹具服务均退出0。业务环境尚未部署；完整Excel排版、合并区域布局、格式化金额、网页编辑和PDF仍待完成。

2026-10-10 网页合并单元格布局实施：preview-grid读取实际worksheet.model.merges，按当前50行/20列窗口裁剪合并区域，输出rowSpan/columnSpan/isCovered；被覆盖单元格保留在数据中但界面不重复渲染，窗口起点落在合并区域内部时由可见左上角显示原主单元格内容和公式状态。共享TableCell原生rowSpan/colSpan呈现跨行跨列，没有新增样式覆盖。新增跨行列分页S49:V52及单列C2窗口测试，原模板样式/公式/文字测试保持通过：5项43断言，.scratch/order-grid-merged-unit.log。真实密码Cookie/Nest/隔离SQL HTTP套件仍318断言通过，.scratch/order-grid-merged-real-http.log；API/App类型检查均exit0，.scratch/order-grid-merged-api-types.log与order-grid-merged-app-types.log。此次合并布局尚未新增浏览器验收；之前浏览器内容/分页证据不自动证明新合并布局。业务尚未部署，完整样式/列宽行高/数字格式、网页编辑、PDF仍未完成。

2026-10-10 合并布局浏览器补证及宽窗调整：腾讯BSK自建hbxb会话，实际XLSX含A1:B2和S49:V52合并；截图确认MERGED-ORDER跨两行两列，原内容只渲染一次。翻至第51行再U列，页面仍显示MERGED-PAGE；实际页面HTML中该单元格rowspan="2" colspan="2"、title="U51"，第52行没有重复内容。证据 .scratch/order-grid-merge-hbxb.json/.png、order-grid-merge-row-hbxb.json、order-grid-merge-corner-hbxb.json/.html。发现默认窗口过窄，生成单据窗口改用共享DialogContent size="wide"，不添加样式覆盖；重建隔离页面截图与HTML确认宽窗sm:max-w-3xl和原合并单元格，.scratch/order-grid-wide-hbxb.json/.png/.html。App类型检查exit0（order-grid-wide-types.log）及聚焦Biome通过。hbxb已停止，自建两次服务退出0。仅隔离页面与实际XLSX证据，业务未部署，未证明完整Excel样式或OKKI编辑能力。

2026-10-10 网页数字格式实施：API新增固定ssf0.11.2依赖（依据SheetJS官方SSF说明及安装版README，https://github.com/SheetJS/ssf），读取XLSX实际numFmt，格式化数字/已有缓存结果公式以及Date；保留原始text、另返回formattedText和formatError。日期先按ExcelJS实际UTC序列换算，遵循workbook.date1904，避免SSF直接Date参数使用服务器本地时区造成偏移。字串原样保留，不解释为公式；无计算结果公式仍待计算，非法格式捕获后显示原值，网页Alert明确提示。6项51断言包含美元千分位、百分比、UTC时间、缓存公式、等号开头字串、非法格式及1900/1904两种日期系统，.scratch/order-grid-format-unit.log。真实Cookie/Nest/隔离SQL套件318断言保持通过，order-grid-format-real-http.log；API/App类型检查exit0，order-grid-format-api-types.log/order-grid-format-app-types.log，API构建通过order-grid-format-api-build.log。未新增环境变量或数据库迁移。新格式浏览器视觉验收尚未完成，未证明全部Excel区域/国际格式；原XLSX源字节不变。业务尚未部署，完整样式/行列尺寸/编辑/PDF继续待完成。

2026-10-10 数字格式浏览器验收补证：浏览器夹具新增--grid-format选择实际XLSX文件，复用生产grid解析器；腾讯BSK自建vzmn会话读取实际共享生成窗口，snapshot和截图逐项显示美元千分位$1,234.50、百分比12.5%、日期2026-10-10 09:30、缓存公式2.00、原样等号字串=literal、非法格式原值42并Alert提示、无结果公式待计算，8项可见内容断言通过。证据 .scratch/order-grid-formats-vzmn.json/.png、order-grid-formats-browser-result.json。App类型检查exit0（order-grid-format-browser-types.log）、聚焦Biome通过；自建浏览器会话已停止，服务退出0。权限/订单仍为隔离夹具模拟，不能替代真实业务环境；不声称覆盖全部国际格式或完整Excel样式，业务尚未部署。

2026-10-10 隐藏行列实施：preview-grid输出实际worksheet行/列hidden元数据，网页列头与单元格过滤隐藏列、行过滤隐藏行。合并区域计算按窗口内可见行/列建立跨度，主单元格位于隐藏行或列时，当前可见左上角承接内容与格式，避免重复内容和跨行跨列布局错位。新增A1:C3合并且隐藏第1行/A列测试，实际B2显示原内容、跨度2x2，C3为覆盖单元格。7项55断言通过，.scratch/order-grid-hidden-unit.log；真实Cookie/Nest/隔离SQL套件318断言通过，order-grid-hidden-real-http.log；API/App类型检查exit0，order-grid-hidden-api-types.log/order-grid-hidden-app-types.log，聚焦Biome通过。此次隐藏行列尚未新增浏览器验收，亦未对照源站隐藏合并区域行为，不声称Excel/OKKI完全1:1。原XLSX下载字节不变，业务尚未部署；完整样式/尺寸、编辑、PDF仍待完成。

2026-10-10 隐藏工作表与隐藏行列浏览器补证：grid默认第一个visible工作表，仅返回visible工作表列表；显式选择hidden/veryHidden工作表拒绝400，未修改原Excel源。新增实际工作簿测试首张hidden、第二张veryHidden、第三张visible，8项60断言通过（order-grid-hidden-sheets-unit.log）。腾讯BSK自建dslf会话，实际XLSX第一表隐藏、Visible中A1:C3合并且隐藏第1行/A列，网页表头只有B/C、行号2/3/4，MERGED-VISIBLE仅显示一次，隐藏列HIDDEN-COLUMN-CONTENT及隐藏表HIDDEN-SHEET-CONTENT不显示；实际HTML B2单元格rowspan=2/colspan=2，工作表选项只有Visible。证据 .scratch/order-grid-hidden-dslf.json/.html、order-grid-hidden-options-dslf.json。真实Cookie/Nest/隔离SQL套件318断言通过（order-grid-hidden-sheets-http.log），API/App类型检查exit0（order-grid-hidden-sheets-api-types.log/order-grid-hidden-sheets-app-types.log）、聚焦Biome通过；自建会话已停止服务退出0。隐藏是显示规则，不是独立授权或删除；源站具体隐藏合并区域行为未验证，不声明1:1。业务尚未部署，完整样式/尺寸、编辑、PDF继续待完成。

2026-10-10 网页列宽行高实施：preview-grid返回实际工作表列width与行height，包含工作表默认值并限定Excel合法范围/有限数字。新增共享UI SpreadsheetTable/SpreadsheetRow/SpreadsheetCell/SpreadsheetRowHeader，列宽以常规7px字宽加5px换算、固定表格宽度并保留横向滚动，行高以pt设置；样式均位于packages/ui，调用处不增加className/style覆盖。默认字体字宽不同仍会有差异，不宣称完整Excel像素1:1。保留隐藏行列及合并跨度逻辑。新增实际XLSX B列24字符/第2行36pt元数据断言，8项62断言通过（order-grid-dimensions-unit.log），真实Cookie/Nest/隔离SQL套件318断言通过（order-grid-dimensions-http.log）；API/App类型检查exit0（order-grid-dimensions-api-types.log/order-grid-dimensions-app-types.log）。此次尺寸显示尚未浏览器验收；完整字体/颜色/边框/对齐、编辑、PDF与业务部署仍待完成。

2026-10-10 网页基本单元格样式实施：新增sales-order-document-cell-style，读取实际XLSX粗体/斜体/下划线/删除线、字号字体名、显式ARGB颜色/纯色底色、四边边框、水平/垂直对齐和自动换行；颜色仅规范十六进制，字体限制长度，边框转换有限CSS枚举。默认数值/日期右对齐、普通文字左对齐及底部对齐。共享SpreadsheetCell接收经过zod验证的appearance，在packages/ui内统一转换样式；单据白纸底色、关闭表格行hover，调用处无新增className/style。列宽仍以7px字符宽近似，字体不可用会由浏览器回退；主题色/渐变/复杂边框与双下划线/文字旋转/富文本段落样式等未覆盖，不声称完整Excel像素保真。新增实际XLSX样式读取与默认数字对齐测试，9项65断言通过（order-grid-appearance-unit.log），真实Cookie/Nest/隔离SQL套件318断言通过（order-grid-appearance-http.log）；API/App类型检查exit0（order-grid-appearance-api-types.log/order-grid-appearance-app-types.log），API与调用处聚焦Biome通过。packages/ui目录由现有Biome排除，此次共享组件通过App类型检查，样式浏览器验收尚未完成。业务尚未部署，编辑、PDF与其他原目标仍待完成。

2026-10-10 基本样式与行列尺寸浏览器补证：腾讯BSK自建kjlg会话，实际XLSX A列24/B列14、行1=36pt/行2=54pt，标题Arial16pt粗斜体下划线、#123456文字/#ABCDEF底色、双上边框/中虚线下边框、居中及中间对齐，长文本自动换行，金额保持右对齐。实际共享界面截图确认标题色块和边框、长文本多行、数值右对齐；浏览器HTML确认列宽173/103px、两行36/54pt及样式，12项HTML核对通过。证据 .scratch/order-grid-appearance-kjlg.json/.html/.png、order-grid-appearance-browser-result.json。自建会话已停止，服务退出0。该列宽是常规字符宽换算，并不证明与所有字体Excel像素宽一致；主题色、渐变、旋转、复杂富文本/边框等仍待实现或验证。业务未部署；编辑、PDF及原整体目标其余模块继续未完成。

2026-10-10 工作簿主题色实施：新增sales-order-document-theme，读取ExcelJS实际保留的theme1 XML并按Excel主题索引lt1/dk1/lt2/dk2/accent1..6/hlink/folHlink映射；解析显式RGB和sysClr的lastClr，应用HSL亮度tint，依据Microsoft OpenXML ColorType/ForegroundColor的亮度公式（https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.foregroundcolor?view=openxml-3.0.1）。新增直接依赖saxes5.0.1，复用ExcelJS同版本解析器，读取安装README与实际模型源码后实施；主题限制1MiB，DOCTYPE和畸形XML不解析，未知颜色返回空值由既有显示回退，不读取外部实体。实际XLSX自定义accent1为红色，theme0字体解析白色、tint0.5底色#ff8080、tint-0.5边框#800000；DOCTYPE主题拒绝解析。10项67断言通过（order-grid-theme-unit.log），真实Cookie/Nest/隔离SQL套件318断言通过（order-grid-theme-http.log）；API/App类型检查exit0（order-grid-theme-api-types.log/order-grid-theme-app-types.log），聚焦Biome通过。主题色浏览器验收仍待完成，国际色彩/索引色/透明度等未证明完整保真。业务尚未部署，编辑、PDF与原目标其他模块继续待完成。

2026-10-10 主题色浏览器补证：腾讯BSK自建qkde会话，实际XLSX自定义accent1红色，theme0文字、tint0.5纯色底色、tint-0.5中下边框。共享窗口截图显示白色文字、浅红底色、深红边框，实际HTML确认rgb(255,255,255)/rgb(255,128,128)/rgb(128,0,0)，3项核对通过。证据 .scratch/order-grid-theme-qkde.json/.html/.png、order-grid-theme-browser-result.json。自建会话已停止，服务退出0。重新检查业务服务，Docker两引擎仍超时、业务DB55440和API3001连接拒绝，App3200可响应；当前未部署，Docker/WSL恢复的既有确认仍未收到，不将磁盘清理解释为该确认。当前代码与浏览器证据不证明业务部署或完整整体目标完成。

2026-10-10 单元格富文本实施：抽取统一salesOrderDocumentFontStyle，grid保留actual richText片段，字体按单元格基本字体与片段覆盖合并，使用实际工作簿主题色解析器；被合并覆盖的单元格不重复输出片段。共享SpreadsheetRichText按片段渲染安全React文字与字体样式，调用处仍无className/style覆盖，原始text与formattedText继续保留。实际XLSX包含普通片段、红色粗体片段和斜体HTML字样片段，解析后片段/样式保持正确；11项70断言通过（order-grid-richtext-unit.log），真实Cookie/Nest/隔离SQL套件318断言通过（order-grid-richtext-http.log），API/App类型检查exit0（order-grid-richtext-api-types.log/order-grid-richtext-app-types.log），API/调用处聚焦Biome通过。富文本浏览器显示与HTML字样不解释的验收尚未完成；上下标、双下划线、旋转、渐变、索引色等仍待完善。业务尚未部署，编辑、PDF及原整体目标其他模块继续待完成。

2026-10-10 富文本浏览器補证：腾讯BSK自建bpre会话，实际XLSX包含普通/红色粗体/斜体HTML字样三个片段；共享界面截图逐段显示正确，实际HTML保留3个span，HTML字样为&lt;img文本且单元格没有img元素，核对通过。证据 .scratch/order-grid-richtext-bpre.json/.html/.png、order-grid-richtext-browser-result.json。首次夹具随机端口1720被Chrome ERR_UNSAFE_PORT拒绝，已停止该自建服务，夹具新增严格--port=选项，使用18080成功；未修改用户浏览器安全设置。App类型检查exit0（order-grid-richtext-browser-types.log）、聚焦Biome通过；bpre会话已停止，两次服务均退出0。当前仅实际XLSX加隔离网页证据，业务未部署，其他特殊样式/编辑/PDF和整体目标其余模块仍待完成。

2026-10-10 网页模板单元格编辑保存链路开始实施：新增editSalesOrderDocumentTemplate和严格edits契约，最多200个不同sheet/address，允许文字/有限精度数值/布尔/清空，文字以等号开头仍为字面值。校验原XLSX及映射，拒绝隐藏/不存在工作表、超Excel地址和合并从单元格；修改原工作簿副本后再校验。新增直接依赖jszip3.10.1（复用ExcelJS版本），重写ZIP目录时间为固定值保证同一源版本与修改生成稳定字节，未修改业务创建/修改时间；实际测试重复输出字节一致、源不变、样式/未动公式保留。新增POST api/order-document-templates/:templateId/edit-cells，真实会话刷新验证与严格body；service从实际拥有的旧版本取字节/映射，复用save的CAS版本、requestUUID/SHA回执及审计，不新增授权或迁移。实际隔离SQL测试新版本2、旧版本1原字节、外部用户拒绝、重复请求恢复、提交成功但响应失败后恢复、相同UUID不同内容冲突、停用用户拒绝，模板套件2项39断言通过（order-template-edit-sql.log）；底层12项82断言通过（order-template-edit-unit.log）。API类型检查exit0（order-template-edit-api-types.log）、构建通过（order-template-edit-api-build.log）、新增源聚焦Biome通过。真实HTTP新入口、模板原文件grid读取、编辑界面及浏览器验收尚未完成，不标为网页编辑完成。当前只支持单元格值，公式/样式结构编辑仍待补齐；ExcelJS重写可能不保留其不支持的原Excel特性，尚未声明无损完整Excel编辑。业务未部署，PDF及整体原目标其余部分仍待完成。

2026-10-10 网页模板编辑真实HTTP与原文件grid：新edit-cells入口加入真实密码登录Cookie/Nest/隔离SQL验证，未登录401、额外templateId/重复单元格400、实际原模板改外部owner404、TCP响应已提交后断开并以同一UUID恢复201/no-store/version2、旧版本下载原字节不变、新版本实际XLSX单元格=literal（字面值）、旧expectedVersion不同UUID409及同UUID不同内容409；新版本及审计各只写一次，专用模板与审计fixture清理。仅编辑入口阶段336断言通过（order-template-edit-real-http.log）。新增POST api/order-document-templates/:templateId/versions/:version/grid，严格仅范围字段，真实身份及模板拥有者检查、解析实际原文件字节后再次刷新身份/读取授权；只读不生成文档或新版本，返回原sha256/version。真实HTTP验证未登录401、额外参数/超范围400、合法200/no-store/原模板单元格/版本1、外部owner404，整个套件344断言通过（order-template-grid-edit-real-http.log）。API类型检查exit0（order-template-grid-edit-api-types.log）、构建通过（order-template-grid-edit-build.log）、controller聚焦Biome通过。前端编辑与浏览器保存尚未接入；只支持值修改，不声称完整Excel编辑。业务未部署，PDF及整体原目标其余部分继续待完成。

2026-10-10 前端模板单元格编辑开始接入：个人模板管理新增“编辑单元格”入口，OrderDocumentTemplateCellEditor读取实际原模板version/grid，复用共享Spreadsheet样式/富文本/隐藏行列/合并布局，工作表切换、50行/20列分页，输入地址和值类型（文字/数值/布尔/清空），按sheet/address去重且最多200项，展示待保存修改列表并可移除。保存调用真实edit-cells，验证回执templateId/version，成功刷新个人模板列表；发送前在本项目sessionStorage按user/template存完整UUID、expectedVersion、name、edits，失败锁定修改且重试原请求，重新打开优先恢复旧版本请求。存储读取失败阻止发送，明确放弃草稿并刷新入口只清自有待恢复草稿、不撤回服务器已提交版本。关闭与发送期间防重复锁，grid15秒复查、错误/刷新时隐藏旧模板表格，使用共享UI，无useEffect或调用处样式覆盖。App类型检查exit0（order-template-cell-editor-types.log），聚焦Biome通过。浏览器修改/保存/断线恢复尚未验收，不声明前端编辑功能完成；公式与样式编辑不支持并在界面注明，等号字串按原样保存。业务未部署，PDF及原整体目标其他模块仍未完成。

2026-10-10 前端模板单元格编辑浏览器验收：新增隔离fixture原版本grid及edit-cells模拟授权/版本回执，修改实际XLSX字节使用生产editSalesOrderDocumentTemplate，原版本字节保留于内存；首次已写入后返回502模拟结果不明确，重试相同UUID恢复回执。初次检查发现夹具原文件工作表为Sheet1而修改器映射误写PI，已修正为实际Sheet1及既有元数据，重启自建fixture后验收。腾讯BSK utrt：打开管理→编辑单元格→A1新字面值=BROWSER-LITERAL→加入修改→保存，错误后输入/移除禁用且显示重试保存；关闭后重开恢复原修改与旧version1；重试成功关闭并刷新列表v2，重新打开显示actual v2 XLSX新值、空修改列表/保存禁用且不再出现重试。probe记录两次editTemplateCells请求且requestId唯一1，无v3。证据 .scratch/template-cell-editor-open-utrt.json、template-cell-save-error-utrt.json、template-cell-reopened-utrt.json、template-cell-saved-utrt.json、template-cell-version2-utrt.json/.png、template-cell-edit-probe-first.json、template-cell-edit-probe-restored.json。模拟撤权后页面全部隐藏，新值不再可见（template-cell-revoked-utrt.json）；没有独立错误按钮状态可供观察，不将此证据扩大为具体错误文案验收。为窄列被裁剪内容增加单元格原始值/公式title，此后仅类型检查尚未新截图验证。App类型检查exit0（template-cell-editor-browser-types.log）、聚焦Biome通过。utrt已停止，两次自建服务退出0。此浏览器保存是内存版本/授权夹具，不代替真实DB或真实TCP；实际TCP断开恢复由此前344断言Cookie/Nest/隔离SQL套件补证。业务尚未部署，公式/样式结构编辑、PDF及原整体目标其余部分仍未完成。

### 未提交单元格草稿恢复与预览（2026-10-10）

编辑器将加入修改的单元格及其原模板版本保存在当前用户、模板对应的会话草稿中；关闭再打开会恢复，保存成功或主动放弃会清除。未确认请求仍沿用原 UUID 和冻结请求。存储失败时不更新草稿列表，保留错误提示。旧版本草稿不会自动改成最新版本。

表格显示草稿原始值，清空显示为空，合并区域通过主单元格匹配；移除修改后恢复源模板展示。草稿显示不执行公式，也不代表服务器已保存。

腾讯 BSK 会话 dhhp 使用独立无数据库夹具验证：A1 加入文字 `=UNSENT-DRAFT` 后表格显示该值；关闭再打开后修改列表及表格恢复；移除修改后保存按钮禁用。本轮没有点击保存新版本，也没有访问业务数据库。会话及端口 18080 夹具已关闭。证据为 `.scratch/template-draft-preview-dhhp.json`、`template-draft-restored-dhhp.json`、`template-draft-removed-dhhp.json`。App 类型检查和该文件 Biome 检查通过，日志 `.scratch/template-cell-draft-types.log`。

尚未验证：浏览器存储不可用、草稿跨版本冲突、合并区域草稿及草稿保存后的清除浏览器场景；公式和样式编辑、PDF 转换、业务部署仍未完成。

### 表格选择单元格（2026-10-10，浏览器待验收）

共享 SpreadsheetCell 增加可选原生按钮，保留键盘操作、禁用状态及选中语义；预览页面继续使用原只读单元格。编辑器选择单元格时定位合并主地址，草稿优先，数字及布尔值通过服务器 rawValue 保留类型。日期、富文本和公式暂按已有文字值载入，保存依然需要显式加入修改及保存新版本，尚不支持公式编辑。

XLSX 单元测试 12 项、86 断言通过；App/API 类型检查日志分别为 `.scratch/template-cell-selection-types.log` 和 `.scratch/template-cell-selection-api-types.log`。浏览器选择、键盘、布尔值及合并跨窗口定位仍待验证；本段不代表完整模板编辑或 OKKI 1:1 已完成。

### 表格选择浏览器验收与 HTTP 回归（2026-10-10）

腾讯 BSK 会话 dlga、独立无数据库夹具 `--cell-selection` 加载实际 ExcelJS 模板：B1 显示 `$1,234.50`，选择后地址 B1、类型数字、新值 `1234.5`；C1 选择后类型布尔值、新值 `false`；A2:B3 合并区域选择后地址 A2、新值 `Merged original`。截图确认原模板文字、货币数字及布尔值仍显示。观察时有一次轮询刷新造成旧 DOM 引用失效，重新快照后同一会话点击成功，没有据此重建会话。

证据 `.scratch/template-selection-number-dlga.json`、`template-selection-boolean-dlga.json`、`template-selection-merge-dlga.json`、`template-selection-dlga.png`。隔离数据库真实 Cookie/Nest HTTP 回归通过 344 断言，日志 `.scratch/template-selection-http.log`；包含权限、旧版本、幂等重试及断开响应后的恢复，不代表业务环境已部署。夹具类型检查通过 `.scratch/template-selection-fixture-types.log`。浏览器会话及夹具关闭。

键盘操作、跨预览窗口合并选择、撤权后选择禁用和公式/日期编辑仍未完成验收；真实业务服务恢复、PDF 和完整模板编辑仍保留。

### 模板公式编辑（2026-10-10）

单元格值契约增加严格 `{ formula }`，长度 1..8192，服务器不接受前导等号、额外缓存结果或空白公式。前端提供独立公式类型，接受输入前导等号并移除；文字类型仍保持文字。选择已有公式会恢复公式类型与表达式，草稿预览显示表达式，保存后无缓存结果显示待计算。所有修改设置 fullCalcOnLoad，请求 Excel 打开时重算；服务器未执行或验证 Excel 公式语法，不代表已验证 Office 实际重算。

沿用原用户权限、不可变版本、CAS 和请求 UUID 机制，无数据库迁移。XLSX 单元测试 12 项 92 断言；实际数据库模板测试 2 项 41 断言；实际 Cookie/Nest/TCP 回归 346 断言，覆盖公式经过已提交响应丢失后的重试及版本下载内容。日志 `.scratch/template-formula-unit.log`、`template-formula-sql.log`、`template-formula-http.log`；App/API 类型检查通过对应 formula 类型日志。

腾讯 BSK najy 隔离浏览器验证：选择 A4 原公式 `=1+1`，修改为 `=SUM(B1,2)` 并加入草稿，保存生成 v2；重开无草稿，保存按钮禁用，A4 提示表达式且显示待计算。证据 `.scratch/template-formula-selected-najy.json`、`template-formula-draft-najy.json`、`template-formula-saved-najy.json`、`template-formula-version2-najy.json/.html`。夹具无数据库、使用真实 XLSX 辅助函数；浏览器会话和服务已关闭。

ExcelJS 已安装 README 的 Formula Value 说明及官方源 https://github.com/exceljs/exceljs#formula-value 已核对：库不执行公式计算。Office 实际重算、公式错误展示、已有依赖公式缓存失效、完整样式编辑及 PDF 仍未完成，未声明完整 1:1。

### 公式缓存失效及共享公式保留（2026-10-10）

模板编辑、订单生成在写入任何字段前，收集各工作表原公式表达式，移除所有公式缓存结果，并将共享公式压缩组展开为等价的独立公式。先收集再更新避免修改共享主单元格后导致其他单元格表达式意外变化。普通公式及数组公式保留原元数据；合并从属单元格不重复处理。设置 fullCalcOnLoad 请求 Office 重算，网页不显示旧缓存数值。

新增实际 XLSX 测试覆盖：普通缓存 900 清除、跨工作表引用缓存清除、共享 E5:E6 中 E5 修改后 E6 仍为 B6+C6、E6 粗体保留、源文件缓存不变，以及模板编辑和订单生成两条路径的网格显示待计算。当前单元测试 13 项、108 断言；真实 Cookie/Nest HTTP 回归 346 断言通过；API 类型检查、构建通过。日志 `.scratch/template-formula-cache-unit.log`、`template-formula-cache-http.log`、`template-formula-cache-types.log`、`template-formula-cache-build.log`。

本轮无业务数据库迁移或部署，无 Office 实际计算验收。数组公式结构复杂场景、实际 Excel 重算和 PDF 等仍保留，不据此声明全部完成。

### 独立样式修改（2026-10-10，浏览器待验收）

模板单元格修改允许值或样式之一，并拒绝空修改和空样式。新增字体名称、字号、粗体、斜体、文字/填充颜色、水平/垂直对齐及换行。样式只合并指定属性，未传值时保留原单元格值/公式；颜色 null 表示清除，边框及数字格式保留。前端独立「加入格式修改」，可与同单元格值修改合并为一条请求；格式随草稿及冻结请求保存，网格显示格式草稿。

实际 XLSX 测试验证样式修改不覆盖公式及原边框/数字格式、关闭粗体、字体颜色、填充与对齐，以及重复请求输出稳定。14 项测试 120 断言通过。真实 Cookie/Nest/TCP 回归 349 断言通过，包含公式加样式和无值的样式修改经过已提交响应丢失后的恢复；App/API 类型检查及 API 构建通过。证据日志 `.scratch/template-style-unit.log`、`template-style-http.log`、`template-style-app-types.log`、`template-style-api-types.log`、`template-style-build.log`。

本轮尚未浏览器验收样式表单和预览；边框编辑、数字格式编辑、尺寸和结构修改、富文本格式编辑、Office 实际计算及 PDF 均未完成。业务环境未部署。

### 独立样式修改浏览器验收（2026-10-10）

腾讯 BSK tgga 隔离无数据库夹具选择 A4 原公式 `=1+1`，仅通过「加入格式修改」添加字号 18、文字红色 #ff0000、填充绿色 #00ff00，未加入值修改。草稿 DOM 验证字号与颜色正确、原公式 title 保留；关闭重开恢复仅格式草稿。保存生成 v2 后重开，DOM 仍保留原公式与 18pt/红字/绿底，公式显示待计算，草稿列表清除、保存按钮禁用。夹具使用实际 XLSX 编辑与网格函数，但权限及版本存储为内存模拟；不替代此前真实 SQL/HTTP 测试或业务部署。

证据 `.scratch/template-style-draft-tgga.json/.html`、`template-style-restored-tgga.json`、`template-style-saved-tgga.json`、`template-style-version2-tgga.json/.html`。粗体、斜体和换行控件 aria 名称改为当前语言，最后 App 类型检查与 Biome 通过 `.scratch/template-style-browser-types.log`。本轮未浏览器重验更新后的 aria 名称。会话及端口18080夹具已关闭。

颜色清除、格式无效输入、撤权/断线时样式 UI、字体列表与富文本格式、边框/数字格式/尺寸/结构编辑、Office计算和PDF仍待补齐。

### 数字格式编辑与草稿预览（2026-10-10，浏览器待验收）

样式契约增加 numberFormat（1..255 字符），写入 Excel numFmt 而不改值。前端加入自定义格式输入和恢复 General 操作，沿用格式草稿/版本/请求恢复流程。使用与 API 相同版本 SSF 0.11.2 计算数字草稿格式；App 新增该直接依赖，根锁文件更新。网格增加当前 Excel 日期系统和安全有限数值的 formattingValue，日期按 UTC 序列数及原 date1904 设置计算。无法格式化的数字草稿显示「格式无效」与原数字；此版本不证明全部 Excel 自定义格式均支持。

实际 XLSX 单元测试新增 1900/1904 两种日期系统：百分比 12.5%、日期时间 2026-10-10 09:30、原值 0.125 与原 Date 均保留。15 项测试 132 断言通过；真实 Cookie/Nest/TCP 回归 350 断言验证 numberFormat 经已提交响应断开后的重试与版本下载。App/API 类型检查、API 构建通过。日志 `.scratch/template-number-format-unit.log`、`template-number-format-http.log`、`template-number-format-app-types.log`、`template-number-format-api-types.log`、`template-number-format-build.log`。

数字格式浏览器操作与错误展示、真实 Office 计算/国际格式、边框和结构编辑、PDF 及业务部署仍未完成。

### 数字格式浏览器验收（2026-10-10）

腾讯 BSK ejbo 隔离无数据库夹具选择 B1 原始数字 1234.5，加入仅格式 0.0% 修改，草稿 HTML 显示 123450.0%；改成未闭合引号格式后草稿降级显示原数字及提示，未保存此格式；恢复 0.0% 保存为 v2。重开 HTML 仍显示 123450.0%，选择 B1 后编辑类型数字、新值 1234.5，保存按钮禁用，证明仅改展示且草稿已清除。

提示文案在验收后从「格式无效」改为「无法预览格式」，准确区分预览支持与真实 Excel 格式有效性；新提示未重新浏览器验证，最终 App 类型检查和 Biome 通过 `.scratch/template-number-browser-types.log`。

证据 `.scratch/template-number-draft-ejbo.json/.html`、`template-number-error-ejbo.html`、`template-number-saved-ejbo.json`、`template-number-version2-ejbo.html`、`template-number-original-value-ejbo.json`。会话及端口18080夹具已关闭。日期格式浏览器、General 重置、撤权/断线格式 UI、边框结构编辑、Office实际重算、PDF 和业务部署仍待完成。

### 四方向边框编辑（2026-10-10，浏览器待验收）

样式契约新增 top/right/bottom/left 边框补丁，支持 Excel 13 种线型和十六进制颜色，null 表示清除。只合并指定边框方向，未修改边框及其他样式保留，拒绝空边框补丁、非法方向/线型/颜色。前端分别提供各方向线型和颜色控件，沿用格式修改、草稿及请求恢复；草稿边框转换为与已保存预览一致的 CSS 表示。复杂点划线在网页为已有近似绘制，并未声明与 Excel 像素完全一致。

实际 XLSX 测试验证：清除 bottom，新增红色 double top，保留蓝色 medium left，公式不变、重复输出稳定；实际网格绘制元数据一致。当前 16 项测试、142 断言通过；真实 Cookie/Nest/TCP 回归 351 断言验证边框经过已提交响应丢失后的重试及版本下载。App/API 类型检查、API 构建通过，日志 `.scratch/template-border-unit.log`、`template-border-http.log`、`template-border-app-types.log`、`template-border-api-types.log`、`template-border-build.log`。

边框浏览器操作、合并边框一致性、对角线及批量区域样式、结构编辑、Office计算、PDF 与业务部署仍未完成。

### 边框浏览器验收（2026-10-10）

腾讯 BSK rrgy 独立无数据库夹具为 A1 设置红色双线上边框，仅加入格式修改。草稿 HTML 验证 top 为 double、3px、rgb(255,0,0)，原文字 Select original 保留；关闭重开恢复仅格式草稿。保存生成 v2 后重开，HTML 中原文字和双线颜色一致，草稿列表清除、保存按钮禁用。夹具使用实际 XLSX 编辑和网格函数，权限及版本存储为内存模拟，不替代真实数据库/HTTP验收。

证据 `.scratch/template-border-draft-rrgy.html`、`template-border-restored-rrgy.json`、`template-border-saved-rrgy.json`、`template-border-version2-rrgy.json/.html`。浏览器会话及端口18080夹具已关闭。本轮没有代码变更。

其他边框方向、清除/非法颜色/撤权/断线浏览器操作、合并区域外边框、批量区域格式、结构编辑、Office计算、PDF 与业务部署仍未完成。

### 业务运行状态与 Office 转换能力核对（2026-10-10）

13:28 UTC 业务运行探针仍确认数据库55440/API3001不可达、Docker两个引擎管道超时；前端3200和隔离数据库55441可达，F盘约32.7GiB可用。未执行 Docker/WSL 重启或业务迁移，证据 `.scratch/business-runtime-status.json`。

Excel.Application 注册指向 Microsoft Office Office16 EXCEL.EXE，但该文件实际不存在，不能据此视为 Excel 可用。实际安装 WPS12.1.0.28505；32位 Ket.Application LocalServer32 指向本机 WPS 的 `/et /Automation`。使用生产模板编辑函数准备独立 `.scratch/office-input.xlsx` 和 `office-edited.xlsx`，修改 B1 从2到4，D1公式 B1*C1、C1为3，预期实际重算为12，旧缓存999应失效。

独立32位PowerShell测试脚本 `.scratch/office-validation.ps1` 在运行前被系统执行策略拒绝（UnauthorizedAccess），COM构造、打开工作簿、重算和PDF导出均未执行。未修改执行策略，未创建WPS窗口，不能声明实际Office重算或PDF能力通过。本机注册信息可供后续确认可用转换方案，生产服务仍应使用明确可配置且缺失时关闭能力的转换器，不绑定个人Windows桌面。

### 行高与列宽编辑（2026-10-10，浏览器待验收）

样式契约增加 rowHeight（1..409.5磅）和 columnWidth（1..255字符），作用于指定单元格所在整行/整列，不改变内容、公式或字段映射。前端表单明确作用范围，空值保留原尺寸，加入格式修改后网格行高/列宽随草稿更新。同批不同单元格若对同一工作表同一行/列设置不同尺寸，前端在更新草稿前拒绝，后端独立验证并拒绝；同尺寸可重复声明。没有新增角色、数据库迁移或环境配置。

实际XLSX验证行高36/列宽24、原文字及公式保留、输出稳定、网格尺寸一致，非法尺寸与冲突拒绝。17项单元测试153断言；真实Cookie/Nest/TCP回归353断言，验证尺寸经过提交后响应断开重试后的实际版本字节。App/API类型检查、API构建通过。日志 `.scratch/template-dimensions-unit.log`、`template-dimensions-http.log`、`template-dimensions-app-types.log`、`template-dimensions-api-types.log`、`template-dimensions-build.log`。

本轮没有浏览器尺寸操作验收。尺寸跨网格分页、合并区域展示、批量区域修改、插入/删除行列与映射调整、Office计算/PDF、业务服务恢复部署及整个目标其他模块仍未完成。

### 行高列宽浏览器验收（2026-10-10）

腾讯 BSK ects 隔离无数据库夹具：A1 加入行高36、列宽24的仅格式修改，实际DOM显示行高36pt、列宽按共享表格字符换算为173px。选择同一行 B1，另加行高40被明确冲突提示拒绝，修改列表仍只有原A1草稿。随后保存原草稿为v2，重开后36pt/173px仍在，保存按钮禁用；原文字Select original、原数值1234.5及原公式1+1均保留于单元格title。冲突草稿没有提交到服务器。

证据 `.scratch/template-dimensions-draft-ects.html`、`template-dimensions-conflict-ects.json`、`template-dimensions-saved-ects.json`、`template-dimensions-version2-ects.json/.html`。夹具使用实际XLSX编辑/读取函数，但权限与版本存储为内存模拟，真实SQL/HTTP证据独立保留。会话及端口18080夹具已关闭。本轮无代码修改。

列宽冲突、跨工作表/分页尺寸、合并区域、浏览器撤权/结果丢失、插入/删除行列、PDF/Office重算及业务部署仍未完成。

### 模板下划线与删除线编辑（2026-10-10）

当前模板样式表单新增下划线和删除线的保留原格式、开启、关闭选项，前后端严格契约同时接受可选布尔字段，写入现有版本保存链。预览已有的 underline/strike 属性由草稿格式覆盖；修改默认只作用于整个单元格字体，不提供富文本片段独立编辑。未选择下划线修改时保留原始单双下划线；显式开启写入普通下划线，关闭移除。实际 XLSX 测试验证开启与关闭、原字体名称字号粗体保留、公式表达式保留、原文件双下划线不变及重复输出稳定，模板单元套件 18 项、166 个断言通过（`.scratch/template-decoration-unit.log`）。本批尚未新增浏览器操作或真实登录 HTTP 验收，不据此宣布全部样式编辑、Office 计算、PDF 或业务部署完成。

### OKKI 模板页面设置只读补证（2026-10-10）

腾讯 BSK dygj 当前登录会话重新确认：客户详情文档新增菜单只显示上传文件与上传文件夹；模板工具位于交易→销售订单→现有订单更多→导出。打开编辑状态后，嵌入表格工具栏 Home/Insert/Data/Formulas/Collaboration/View/Efficiency、Merge、Wrap、Format、Freeze 启用，并出现插入分页符与页面设置。仅打开页面设置，没有修改单元格或执行确认、保存、发送、下载。页面设置实际显示纸张大小 A4、页眉/页脚/水印开关均关闭，注明水印仅适用于 PDF、Excel 暂不支持。纸张下拉实际返回暂无数据，不能由当前默认值推断完整可选纸型。证据 `.scratch/okki-template-page-settings-dygj.json`、`.scratch/okki-template-paper-options-dygj.json`。现有本项目单元格编辑未提供这些页面设置入口；后续需要实际保存打印设置、预览及 PDF 转换联合实现，不能只增加菜单。现有订单填充副本编辑与个人原模板版本修改也需要区分，不能把原模板版本编辑当作已复刻 OKKI 当前导出副本编辑。已关闭设置弹层并停止自有 dygj 会话；未对 OKKI 业务数据写入。

### 订单导出副本编辑后端链路（2026-10-10）

单元格修改契约提取为独立 sales-order-document-cell-edits.contracts.ts，原模板编辑继续使用同一严格校验。订单预览与生成请求新增可选 edits：先按原模板填充实际订单快照，再修改生成副本，不创建模板新版本。生成审计原子记录 exportEditsSha256；已有生成回执会比较该摘要，同一请求号删除或改变修改内容拒绝恢复，不把另一份修改静默视为原结果；旧未修改请求与既有审计兼容。仍逐次执行原客户编辑、订单读取、模板拥有者及快照检查。

隔离 SQL 与实际磁盘文件测试确认预览/归档内容包含修改文字与下划线、原模板字节不变且仅一个版本、同请求重复恢复一份生成/文件、改变修改或删除修改拒绝。连同已有并发/撤权/结果恢复测试共 2 项、59 个断言通过（.scratch/order-export-edits-sql.log）；模板底层 18 项166断言通过（.scratch/order-export-edits-unit.log）。初次新夹具缺少必填订单金额，修正为0.00后重跑通过；遗留空临时目录已清除。当前只完成后端服务能力，前端生成副本编辑、真实登录 HTTP 新请求参数、打印设置、Office计算/PDF及业务部署继续待完成，不能标记整个导出编辑完成。

### 订单导出副本编辑前端接入（2026-10-10）

OrderDocumentGenerate 新增编辑导出副本入口，复用 OrderDocumentTemplateCellEditor 的网格选择、分页、工作表、值/公式与格式草稿。副本模式从实际订单 preview-grid 读取已填充单据，应用按钮只将修改写入本次生成草稿，不调用原模板 edit-cells。未应用的单元格草稿按用户、客户、订单、模板版本和订单摘要隔离；已应用 edits 与原生成请求一同存入 sessionStorage，发送、恢复、Excel预览下载和网页预览均携带 edits。应用失败保留编辑器及草稿，重新选模板清除旧副本修改；换归档目录保留已有副本修改及其订单摘要。移除全部修改后可应用空草稿，生成请求省略 edits，回到原填充结果。

App 类型检查 exit0（.scratch/order-export-edit-app-types.log），三个变更组件聚焦 Biome 已通过。尚未执行本批真实浏览器交互、修改草稿刷新恢复、真实登录 HTTP 新参数或撤权场景补验。打印设置、Office计算/PDF、业务运行恢复部署和原整体目标其他范围仍未完成。

### 订单导出副本浏览器应用与刷新恢复（2026-10-10）

腾讯 BSK xdcz 使用真实 OrderDocumentGenerate 与复用编辑器组件：选择 PI test v1，编辑副本 A1=EXPORT-BROWSER-COPY，加入修改并应用，网页预览通过生产 XLSX 修改及网格读取函数显示相同文字。初次夹具新修改路径错误使用 Sheet1 映射，而文件真实工作表 PI，导致区域无效；修正夹具并显式终止旧进程/启动新夹具后，同浏览器页面定期查询恢复正确内容。未读取浏览器存储。随后导航刷新页面，打开生成弹窗并生成，probe 请求仍包含 PI/A1/相同文字的 edits 与原订单摘要，界面显示已生成到客户文档并禁用按钮。证据 `.scratch/order-export-applied-preview-xdcz.json`、`.scratch/order-export-preview-probe-xdcz.json`、`.scratch/order-export-restored-generated-xdcz.json`、`.scratch/order-export-generated-probe-xdcz.json`。原模板 edit-cells 未被该流程调用。

生成响应与授权仍属于内存夹具；实际磁盘/SQL证据来自上一批服务测试，不能替代真实登录 HTTP 或业务部署。格式修改、未应用草稿恢复、撤权与结果丢失、Excel浏览器下载以及清空全部修改的完整浏览器场景仍待补验。BSK会话已停止，夹具shutdown正常退出0；源码聚焦Biome通过。

### 订单副本 Excel 打印设置后端（2026-10-10）

生成与 preview-file/preview-grid 契约增加可选 printSettings，按工作表严格校验，当前支持已观察到的 A4、页眉和页脚；省略字段保留原设置，null清除页眉/页脚，文本限制120字符且不含控制字符。ExcelJS安装包README和类型文件已核对：A4代码9；写入实际worksheet.pageSetup和headerFooter。文本中的&转义为&&，防止字面页眉被当成页码等Excel控制符；所有页型的对应页眉/页脚同步更新，原方向和内容保留。副本输出ZIP日期归一化，可重复生成稳定字节。纸型完整列表未知，没有推断新增其他OKKI选项；PDF水印尚未实现。

打印设置在审计中原子保存摘要，回执同时比较打印设置和单元格修改摘要，同请求号改动或省略打印设置拒绝复用。实际SQL首跑暴露无页眉原文件读取后headerFooter为undefined的问题，已初始化后修复；重跑2项63断言通过（.scratch/order-print-settings-sql.log），确认实际归档Excel含A4/页眉、原模板不变、请求重试及设置改变拒绝。单元套件19项176断言通过（.scratch/order-print-settings-unit.log），涵盖原内容、方向、页眉字面转义、清除页脚、稳定字节及无效设置拒绝。API类型检查exit0（.scratch/order-print-settings-api-types.log）、新增源Biome通过。页面设置前端入口、真正打印/PDF分页与水印、浏览器及真实Cookie新参数、业务部署仍未完成。

### 订单副本页面设置前端（2026-10-10）

新增 OrderDocumentPrintSettings 共享组件入口于生成弹窗：真实 preview-grid 获取可读可见工作表列表，逐工作表选择保留原纸张/A4、页眉/页脚保留/显示/关闭，显示时输入最长120字符字面文字。读取失败显示服务端原因并提供重新读取，15秒重新校验，错误期间隐藏配置内容，读取或生成忙碌时禁用修改。每次修改先严格解析完整生成草稿，再保存当前用户/客户/订单的 sessionStorage，失败保留旧值并显示错误，不使用useEffect或调用点样式覆盖。

printSettings 纳入生成草稿恢复、Excel预览下载、网页预览请求和真实生成请求；换模板清除旧工作表设置，换归档目录保留设置及原订单摘要。App类型检查exit0（.scratch/order-print-settings-app-types.log），三个组件Biome通过。本批尚未浏览器交互验收；网页单元格网格本身不渲染打印页眉页脚，真实Excel文件打印设置已由此前单元/SQL证明，不能据网格读取成功宣称打印页面预览完成。纸型完整列表、分页符、PDF水印和转换、真实Cookie联调及业务部署继续未完成。

### 订单副本行分页符及保留修复（2026-10-10）

页面设置与前后端契约新增 rowBreaks：按工作表指定行之后分页，最多200个不重复整数1..1048575，空数组清除，省略保留原分页。前端独立输入草稿以逗号分隔，点击应用才写入生成草稿，避免输入逗号过程中被受控值覆盖；错误保留输入。实际Excel worksheet rowBreaks包含manual标记与完整列跨度，不扩展客户数据或模板版本。

安装ExcelJS源码检查发现读取器未还原原文件rowBreaks，因此增加受校验XLSX解析：按workbook sheet名称及关系文件定位真实工作表，从XML读取分页符恢复至ExcelJS对象，禁止DOCTYPE/外部关系，限制数量和整数范围，不靠sheet序号假设。readSalesOrderDocumentTemplate统一恢复，覆盖原模板编辑、订单填充与打印设置，避免所谓保留原设置仍静默丢失分页。单元套件20项190断言通过（.scratch/order-row-breaks-unit.log）：实际worksheet XML含20/40行分页，页眉单独修改/单元格编辑/订单生成均保留，重复/越界/非整数拒绝，显式空数组清除。前后端类型检查通过（.scratch/order-row-breaks-api-types.log、order-row-breaks-app-types.log），聚焦Biome通过。真实Office分页结果、列分页符、浏览器分页设置操作、跨工作表组合及PDF转换/水印、业务部署仍未验收或实现，不声明整套打印设置完成。

### 订单导出副本与打印设置真实登录 HTTP（2026-10-10）

在专用55441隔离PostgreSQL、真实Nest监听及BetterAuth密码登录Cookie中扩展原端到端验收。HTTP preview-file返回实际Excel含A2副本文字、删除线、A4、字面页眉，preview-grid及生成均接受严格edits/printSettings。保留原401未登录、403只读、400伪造字段、409旧快照等检查。实际TCP在生成事务已提交后断开，原UUID与修改/打印设置重试恢复同一份文档，生成记录/文档/审计各1；移除edits、移除printSettings或改变页眉的同UUID请求均409。归档文件实际worksheet XML确认20/40行分页符存在，Excel读入确认副本文字及页眉。

完整对应HTTP用例1项364断言通过（.scratch/order-export-print-http.log），API类型检查exit0（.scratch/order-export-print-http-types.log）。范围包括此前其他客户文档与公海授权检查，364不是全部模板或整个项目验收数量。本次测试未部署业务55440/API3001或更新3200生产前端，也未真实打印、渲染PDF或核验OKKI完整跨角色。新页面设置浏览器操作、PDF转换与水印、结构/批量编辑及整体原目标其他范围继续保留。

### 页面设置与分页浏览器恢复验收（2026-10-10）

腾讯BSK ixpx真实生成组件隔离夹具：选择PI test v1→页面设置，从实际preview-grid获得PI工作表；输入20, 40并应用分页、选择A4、页眉显示并输入BROWSER PRINT HEADER。导航刷新后重开生成弹窗和页面设置，A4、20/40行分页、页眉显示与原文字均恢复。点击生成并归档，probe真实请求包含PI/A4/header/rowBreaks[20,40]及原订单摘要，界面显示已生成到客户文档并禁用按钮。证据.scratch/order-print-restored-ixpx.json、order-print-generated-probe-ixpx.json、order-print-generated-ixpx.json。未读取浏览器存储，BSK会话停止、夹具shutdown退出0。本轮请求生成结果为模拟回执；文件实际打印设置和分页内容由此前真实Cookie/Nest/SQL/磁盘364断言用例证明。清除/保留分页、页脚、非法分页、权限撤回、存储失败与不明确响应的本批浏览器场景及真实Office打印/PDF仍未全部验收；整体目标继续active。

### 可选 LibreOffice PDF 转换运行模块（2026-10-10）

阅读docs/environment.md并核对LibreOffice官方start_parameters与pdf_params文档（https://help.libreoffice.org/latest/en-US/text/shared/guide/start_parameters.html、https://help.libreoffice.org/latest/en-US/text/shared/guide/pdf_params.html），新增可选ORDER_DOCUMENT_PDF_CONVERTER_PATH，文档位于根.env.example且API环境校验已声明；未修改实际.env。模块检查绝对路径/文件/执行权限，使用shell=false参数数组调用headless Calc PDF过滤器，每次独立输入及UserInstallation目录，隐藏Windows窗口，60秒超时终止自身进程树，检查输出大小/PDF头与EOF，最终校验临时路径归属并清理。输出结构和实际渲染仍需PDF解析器及真实转换器验证，文件头不等于完整PDF证明。

单元测试2项10断言通过（.scratch/order-pdf-runtime-unit.log），只证明缺配置/相对或不存在路径拒绝，以及真实非转换器子进程失败后临时目录恢复；没有构造假的成功PDF，也没有声称Office重算或真实转换成功。API类型检查exit0（.scratch/order-pdf-runtime-api-types.log）、Biome通过。模块尚未接入生成服务、HTTP格式参数/能力接口和前端，当前主机未配置LibreOffice，不将其标为PDF导出完成；PDF水印、真实解析/字体/分页、权限重查、请求恢复以及整个目标其他范围继续待完成。

### PDF 格式预览与归档接口接入（2026-10-10）

生成/文件预览严格契约增加format XLSX/PDF，省略仍为XLSX，旧请求兼容。服务在实际订单填充、单元格副本修改及打印设置完成后，PDF模式调用可选转换器；文件名扩展名、HTTP Content-Type及归档document.contentType和generation.format按真实格式匹配。回执检查格式，不能将同UUID的Excel结果作为PDF恢复。预览转换后继续原来源权限/订单摘要/模板校验，归档转换后提交前仍执行原重新授权与快照校验。网页网格只接受Excel，PDF网格请求400，不把PDF字节当作Excel解析。

真实BetterAuth密码Cookie/Nest/TCP/隔离SQL HTTP用例累计371断言通过（.scratch/order-pdf-service-http.log），新增PDF401/403、缺转换器预览及生成503、网格PDF400，以及失败无生成/文档记录；原Excel副本/打印设置/分页及断线回执继续通过。API类型检查exit0（.scratch/order-pdf-service-api-types.log）。尚未在真实LibreOffice执行成功转换，不能据格式分支宣称PDF字体、分页、公式重算或内容已经验证；前端PDF能力/格式选择、PDF解析完整验证、水印、实际转换器配置及业务部署继续未完成。

### PDF 能力接口与前端格式选择（2026-10-10）

新增真实GET api/order-documents/:companyId/capabilities，刷新BetterAuth会话并重新检查当前客户文档编辑权限，private/no-store，仅返回本机转换器文件与执行权限检测状态，不返回配置路径。OrderDocumentGenerate 查询该状态、15秒复查，默认Excel，PDF未配置/读取失败/读取中禁用PDF选项；PDF草稿恢复后转换器失效时禁用生成且可主动切回Excel。格式修改产生新的请求号并先保存生成草稿，再更新界面；下载预览传format并按PDF/Excel校验MIME、显示对应按钮文案。PDF状态只证明检测到配置的可执行文件，不证明该文件就是有效LibreOffice或实际转换成功，最终接口仍检查转换结果并报错。

真实密码Cookie/Nest/SQL端到端1项376断言通过（.scratch/order-pdf-capabilities-http.log），新增能力接口401/403、授权200/no-store/pdf=false，原PDF无转换器503和Excel真实生成继续通过。API/App类型检查exit0（.scratch/order-pdf-capabilities-api-types.log、order-pdf-capabilities-app-types.log），三文件Biome通过。前端格式选择浏览器场景、真实LibreOffice成功转换/PDF完整解析/字体/分页与水印、转换过程中权限撤回/取消/超时及业务部署仍未完成，不标记整个PDF功能完成。

### PDF 输出结构校验

转换输出新增 pdf-lib 结构解析，拒绝伪造文件头、无页面、无效页面尺寸及加密 PDF；同时保留文件大小、文件头和结束标记校验。单元测试 3 项、13 次断言通过，API 类型检查通过。这些测试验证解析与失败清理，不代表真实 LibreOffice 转换、字体、公式重算或分页效果已验收。

2026-10-10 22:20（北京时间）运行检查：F 盘剩余约 32.6 GiB；业务数据库 55440 和 API 3001 仍拒绝连接，Docker 引擎检查超时；应用 3200 返回 200，隔离数据库 55441 可连接。尚未部署到业务环境。

### 页面设置保存失败处理

分页编辑器现在依据持久化结果决定是否重置输入；保存失败保留输入和已保存设置，并显示错误。工作表选择在当前返回列表中重新验证，避免继续使用失效的工作表名。浏览器夹具补齐 PDF 不可用能力响应，网格预览应用实际打印设置转换；夹具不代表真实业务服务器或真实 PDF 转换成功。

App 类型检查通过；XLSX/PDF 两组单元测试合计 23 项、203 次断言通过。上述页面交互修复尚未单独完成浏览器验收。

### PDF 降级与分页校验浏览器证据

BSK 会话 jiti 使用无数据库隔离夹具加载真实组件：PDF 能力为 false 时，PDF 选项禁用，Excel 的下载预览及生成归档入口保持可用。分页输入 20,20 后点击应用，显示“不重复的有效行号”错误并保留原输入；点击保留原分页设置后，成功持久化并清空输入和错误。证据为 .scratch/order-pdf-disabled-jiti.json、order-print-invalid-jiti.json、order-print-keep-jiti.json。

尚未模拟浏览器存储写入失败，不能将上述输入校验证据作为存储失败行为的验收证明。未执行真实 PDF 转换或业务文件归档。本轮浏览器会话已停止，夹具 shutdown 返回 200，进程退出 0。

### 浏览器存储失败验收

新增仅测试入口可启用的存储故障开关（URL 参数 storage-failure），使用隔离组件夹具模拟 Storage.setItem 抛错，未读取浏览器存储内容。BSK 会话 gkps 验证：输入 20,40 后应用分页，显示存储失败错误并保留输入；故障持续时点击保留原分页设置，同样保留输入且持续显示错误，不清空或伪装保存成功。证据为 .scratch/order-print-storage-failure-gkps.json、order-print-storage-keep-failure-gkps.json。App 类型检查通过。

该验收未核验故障恢复后的重试，也未执行业务订单归档。会话停止成功；夹具 shutdown 200，进程退出 0。

### 横向分页保留

确认已安装 ExcelJS 的 worksheet-xform 不输出 colBreaks。新增生成文件阶段的列分页保留：按工作表名称及 workbook 关系分别查找源与输出 XML，不依赖源文件的 sheet 编号；解析并校验列分页位置、跨度、手动分页及透视标记后，在正确的工作表元素顺序处写入。编辑模板、填充订单、修改打印设置均使用该处理；原文件不修改。

XLSX 测试 21 项、203 次断言通过：三条路径保留两处列分页及跨度/标记，重复处理只有一个分页块，非法列位置被拒绝。API 类型检查通过；隔离数据库订单生成 2 项、63 次断言通过，覆盖生成归档、重复请求恢复和权限/来源校验。日志为 .scratch/order-column-breaks-unit.log 和 order-column-breaks-generation-sql.log。

此改动保留已有列分页，不新增列分页编辑入口；真实 Office/PDF 的分页呈现尚未验证，整体模板编辑与 OKKI 对齐仍未完成。

### 分页布尔标记兼容与保留

依据 Microsoft Open XML Break 文档，man 和 pt 均为 XML Schema boolean，其中 pt 表示由透视表产生的分页：https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.break?view=openxml-3.0.1 。解析新增 true/false 与 1/0 的兼容，非法标记拒绝；行分页读取同时保留 pt，列分页生成保留对应标记。

实际 XLSX XML 输入测试验证 man=true、pt=true 的行分页以及 man=false、pt=true 的列分页经打印设置修改后保留正确数值标记；非法标记拒绝。XLSX 套件 22 项、206 次断言通过，API 类型检查通过。证据 .scratch/order-page-break-flags-unit.log。尚不代表透视表整体结构、重算、真实 Office 渲染或 OKKI 整体功能已经保真。

### 合并与取消合并单元格实施

模板及导出副本编辑契约新增 merge 修改：起始地址沿用单元格地址，指定结束地址和显式 discardOtherValues；null 表示取消该主单元格区域的合并。范围限于合法坐标、正向矩形且最多 10000 个单元格。默认其他位置有内容即拒绝合并，用户选择仅保留左上角后才允许清除其他内容；已有合并区域重叠拒绝；生成后复核字段绑定，映射落入从属单元格会拒绝，避免后续订单填充覆盖其他字段。原模板字节不修改。

编辑器新增结束地址、内容处理选择、添加合并及取消合并操作，修改随用户/模板版本/订单副本草稿持久化；值与格式修改保留同一地址的合并操作。待执行列表显示合并范围和内容处理方式。当前编辑表格仅预览值和格式草稿，合并版式需应用副本或保存模板后通过网页预览核对，界面明确说明。

XLSX 测试 23 项、221 次断言通过，覆盖显式内容丢弃、合并主地址/值/字体、重复输出一致、取消合并、原文件不变、重叠/绑定冲突/非法及过大范围拒绝；App/API 类型检查通过。证据 .scratch/order-merge-unit.log。合并操作的浏览器交互、真实登录 HTTP 和实际归档合并文件尚未单独验收；整体模板编辑和 OKKI 1:1 仍未完成。

### 合并副本归档与浏览器补验

真实隔离 PostgreSQL 订单生成测试增加合并 A1:B1：实际预览 Excel 和磁盘归档文件均读得 B1.master=A1；同一 UUID 再请求恢复同一回执，改变合并范围但沿用 UUID 拒绝；原模板仍为原字节，版本数 1，Generation/磁盘文件各 1。订单生成套件 2 项、66 次断言通过，证据 .scratch/order-merge-archive-sql.log。

腾讯 BSK 会话 vrki 的实际组件隔离夹具中，添加 A1:B1 合并、应用副本、打开网页预览成功；实际网格响应 A1.columnSpan=2、B1.mergedInto=A1。重新加载页面后重新打开编辑器，已应用副本的合并修改恢复。随后添加取消合并、应用并预览，实际响应 A1/B1.columnSpan 均 1且无从属地址。证据 .scratch/order-merge-{preview,probe,grid,restored}-vrki.json 和 order-unmerge-{probe,grid}-vrki.json。夹具不冒充业务 HTTP；源文件取消合并的数据行为另外由 XLSX 单元测试覆盖。会话停止成功，夹具 shutdown 200、进程退出 0。

真实登录 HTTP 合并文件与完整模板布局、PDF 呈现及业务部署继续未完成。

### 真实登录 HTTP 合并导出及坐标边界修复

真实密码登录 Cookie/Nest/隔离 SQL HTTP 验收加入 A2:B2 合并：未登录/缺编辑权限拒绝，实际下载预览 B2.master=A2，网格 A2.columnSpan=2、B2.mergedInto=A2；真实 socket 在生成提交后销毁，再以原 UUID 重试恢复单一 Generation/文档/审计；实际磁盘归档 Excel 保留合并及副本文字。已生成请求将 merge 改为 null 仍用原 UUID 返回409。

测试发现 XFE 合并结束地址先触发 ExcelJS 异常，实际 HTTP 返回500。修复为读取单元格前校验列数/行数边界，起始地址与结束地址均适用；实际 HTTP 两种越界场景现返回400。HTTP累计383次断言通过，XLSX23项221次断言通过，API类型检查通过。日志 .scratch/order-merge-real-http.log 和 order-merge-address-unit.log。

这些证明隔离真实 HTTP 链路；业务后端部署、实际用户角色和 PDF 呈现仍未完成。

### Excel 冻结窗格实施

单元格修改新增可选 freeze，按所选单元格的上方行及左侧列写入 Excel 冻结窗格；false 取消冻结。每个工作表只允许一条冻结修改，A1 无行列可冻结时拒绝。保留缩放、网格线等视图偏好，冻结时不保留不兼容的 pageLayout 样式；取消冻结移除窗格分割和顶端位置。原模板文件不修改。

编辑器新增冻结和取消冻结操作，写入原有版本/副本草稿；切换冻结位置移除该表旧冻结标记并保留其值/格式/合并修改。界面明确当前仅导出的 Excel 应用冻结，网页表格固定滚动尚未实现，不能认定完整 OKKI 冻结交互一致。

XLSX 24 项、228 次断言通过，包含 C3 冻结为两行两列、订单填充后保留冻结、取消冻结、缩放/网格线保留、同表冲突/A1拒绝及原文件不变。API/App 类型检查通过。证据 .scratch/order-freeze-unit.log。浏览器操作、真实 HTTP/归档中的冻结设置、网页冻结效果及整体剩余目标继续待完成。

### 网页冻结窗格接入与真实 HTTP 补验

网格响应新增实际 Excel 视图中的冻结行列数量；无视图配置返回 null。共享 SpreadsheetTable/Cell/RowHeader/ColumnHeader 接入固定行列、有限高度滚动容器及重叠层级；共享行组件通过 ref 回调和 ResizeObserver 获取实际行高，固定位置由实际行高累积，无 useEffect。应用副本后的网页预览接通这些数据，调用处没有增加样式覆盖。

测试暴露 ExcelJS 无视图配置时 views 为 null，已同时修复网格读取和冻结编辑的空值处理。XLSX 24 项232次断言通过，新增有/无视图配置的冻结信息及取消冻结；App/API类型检查通过。真实 Cookie/Nest/SQL HTTP 385次断言通过，实际下载预览与磁盘归档视图均包含 frozen/xSplit=0/ySplit=1，原实际socket断开后幂等恢复仍通过。证据 .scratch/order-freeze-grid-unit.log、order-freeze-real-http.log。

网页滚动的像素/尺寸浏览器验收尚未完成；合并区域跨冻结边界、分页切换保留未加载的冻结区域、移动端及编辑器草稿实时冻结仍待验证或实施，不能声称完整 OKKI 冻结效果一致。

### 冻结滚动浏览器验收与刷新跳动修复

腾讯 BSK odkb 在大型实际 XLSX 夹具中添加 C3 冻结并应用副本、打开真实共享网页预览。DOM 几何测量确认：横纵滚动各100像素后，冻结行相对滚动容器顶部仍为36/56像素，冻结列仍为40/104像素；非冻结单元格随滚动移动。夹具已有 A1:B2 合并，冻结边界恰好为两行两列，不证明跨边界合并行为。

发现 query.isFetching 期间隐藏预览数据导致表格卸载，每15秒刷新会把滚动归零。修复为同一查询的后台读取期间保留已授权表格；查询失败或 allowed=false 仍隐藏，查询键切换不复用旧范围 placeholder。刷新重新构建夹具后，横纵滚动200像素，超过17秒定时刷新后仍200，冻结首行相对顶部36。随后撤销夹具权限，等待刷新，实际 DOM table 数量为0。App类型检查通过。

证据 .scratch/order-freeze-relative-{before,after}-odkb.json、order-freeze-refresh-{before,after}-odkb.json、order-freeze-revoked-odkb.json。会话已停止，夹具shutdown200并退出0。取消冻结的浏览器滚动、跨边界合并、跨分页固定区域、移动端和真实业务部署仍待完成。

### 合并区域内冻结位置修复

冻结窗格仅修改工作表视图，不写单元格内容；原实现却统一要求目标为合并区域主单元格，导致在合并区域内部指定冻结边界被错误拒绝。现将主单元格约束用于值、格式和合并修改，纯冻结或取消冻结允许指定合并区域内的坐标，仍执行 Excel 行列边界检查。

实际 XLSX 测试在 A1:C3 合并区域中，以 B2 设置和取消冻结，确认冻结边界为一行一列，原合并关系和值保留；夹带值、格式或取消合并修改仍拒绝，防止绕过主单元格限制。XLSX 25项240次断言通过，API类型检查通过。证据 .scratch/order-freeze-merged-position-unit.log。该证据只覆盖实际 Excel 文件，不证明网页跨冻结边界的合并呈现与 OKKI 一致。

### 编辑器后台刷新保留滚动

编辑器修复与预览相同的后台刷新卸载问题：同一查询读取期间保留原表格，并将编辑操作禁用；读取失败仍移除数据。纯冻结修改的列表说明改为视图设置，不再误称仅格式。

BSK fhtj 实际大型 XLSX 隔离夹具中，编辑器横向滚动150像素；超过17秒后台刷新后仍150，并保留同一个表格 DOM 的临时测试标记，确认表格未重建。撤销权限后等待刷新，DOM table 数量0。仅测量本地夹具 DOM，未读取浏览器存储；未提交订单或修改业务模板。App类型检查通过。证据 .scratch/order-editor-refresh-{before,after}-fhtj.json、order-editor-revoked-fhtj.json。会话停止、夹具shutdown200并退出0。

整体客户、模板布局、权限映射、真实PDF及业务部署仍未完成。

### PDF 能力版本探测

能力接口不再仅以文件存在判断 PDF 可用：执行配置程序的 --headless --version，校验成功退出及 LibreOffice 版本标识。进程隐藏且不通过 shell，输出最大4096字符，5秒超时清理自有进程树；按路径/文件大小/修改时间缓存60秒，缺配置仍返回false。转换输出结构校验及现有失败临时目录清理保留。

官方参数依据：https://help.libreoffice.org/latest/en-US/text/shared/guide/start_parameters.html 。PDF单元4项17次断言通过，包含把真实Bun程序作为配置路径时文件存在但能力为false、重复查询及取消配置；API类型检查通过。真实HTTP能力接口补验无关程序时仍200/pdf=false。版本探测仅证明程序身份及启动，不代表转换、字体、重算或PDF分页成功；本机真实转换器尚未配置，真实转换继续未完成。

### 当前版本正式构建与暂存检查

新增可选 APP_BUILD_DIR 并记录在根 .env.example，默认 .next；独立目录限制为应用内 .next- 名称，防止写到应用目录之外。Next.js distDir 官方依据：https://nextjs.org/docs/app/api-reference/config/next-config-js/distDir 。本次使用 .next-release-20261010，未覆盖正在服务3200的构建目录；根 .env 未改。

API正式构建成功415模块，main.js约2MB；App正式优化编译、类型检查及路由生成通过，Build ID RWr-AGZYZL6Ial0uK09Kk。临时在127.0.0.1:3201启动该构建，/sign-in返回200，页面引用的20个静态资源均200；但API3001连接拒绝，登录方式请求失败，页面实际显示不可用状态而没有密码表单。不能将路由200当登录恢复。新暂存进程已通过其自有会话停止，未替换业务服务。

构建日志 .scratch/app-release-20261010-build.log；资源状态、Build ID和API产物SHA证据 .scratch/release-smoke-20261010.json。业务数据库/API/Docker恢复、备份迁移、实际登录与完整1:1验收仍未完成。

## 冻结区域跨页预览补齐（2026-10-10）

实际 XLSX 网格解析现在同时返回冻结前缀与当前行列页，按原坐标排序、去重，保留隐藏行列元数据。合并区域按冻结边界及分页空隙拆成网页显示片段，每个片段读取同一原始主单元格，避免 HTML 合并跨越不存在的行列；原 Excel 合并未修改。超过 10000 个显示坐标单元格的冻结区在分配网格前明确拒绝并提示下载 Excel，不默默截断冻结区。冻结设置保留原值，即使冻结位置超出当前有内容的范围。

单元测试 28 项、256 断言通过（`.scratch/order-freeze-paging-unit.log`），涵盖第 51 行和第 U 列、分页与冻结重叠去重、隐藏行列、跨冻结和分页空隙合并、超大冻结区拒绝及此前全部 XLSX 测试。真实 Cookie/Nest/SQL HTTP 测试 1 项、388 断言通过（`.scratch/order-freeze-paging-http.log`），冻结首行随后续页返回并保持原合并行数据。HTTP 首次回归发现旧测试假设第一条总是请求行；已改为验证返回冻结首行并按地址检查请求行，再次通过。

腾讯 BSK 自建会话 rdlz、无数据库夹具使用实际 XLSX 解析器验证：翻至第 51 行和第 U 列后，表头为 A、B、U，显示第 1、2、51 行，FROZEN-HEADER、FROZEN-CORNER、ROW-51、COLUMN-U-51 同时存在；冻结行列实际 sticky 样式及位置存在。证据 `.scratch/order-freeze-paging-rdlz.json`、`order-freeze-paging-geometry-rdlz.json`。模拟撤权后的快照 `.scratch/order-freeze-paging-revoked-rdlz.json` 及 DOM 检查确认表格数为 0，冻结和当前页文字均不存在。首次启动夹具遗漏 --documents 导致空页面，已停止该服务并以正确参数重新启动；空页面不计为通过。两次自建服务均退出 0，会话已关闭。

这批浏览器权限来自模拟夹具，不替代业务角色验收。跨冻结合并目前只有实际 XLSX 单元测试，尚缺浏览器滚动截图补证；业务部署、Office 重算、PDF、结构编辑及整体 OKKI 对齐其余部分仍未完成。

## 行列结构编辑盘点与字段映射基础（2026-10-10，未接入业务）

腾讯 BSK 自建会话 xuan 重新读取已登录 OKKI：交易／销售订单的导出副本编辑器，Insert → Row & Column 菜单确实包含 Insert Rows Above、Insert Rows Below、Insert Columns Left、Insert Columns Right、Delete Rows、Delete Columns；插入数量输入默认为 1。仅打开菜单，未选择结构修改、保存、发送或下载。脱离业务内容的菜单证据保存在 `.scratch/okki-row-column-options-xuan.txt`，会话已关闭。尚未验证 OKKI 在结构修改后对订单字段、明细容量、公式引用或原模板的具体处理，因此不能将本项目的坐标规则声称为已验证的一致行为。

已安装 ExcelJS README 的 Splice / Columns 章节明确警告：移动合并单元格的 splice 结果可能不可预期。因此不直接把 spliceRows / spliceColumns 接到业务入口。

新增严格的结构操作合同：工作表、ROW/COLUMN、INSERT/DELETE、当前位置与数量；限制 Excel 坐标及批次大小。新增字段映射坐标变换模块，顺序执行操作，不修改输入；插入前方移动映射，明细区域内部插入增加容量；删除收缩或移除明细区、移动幸存单元格，报告每一步删除的单元格或明细范围及字段。移出 Excel 范围、明细超过现有 1000 行限制等情况明确失败。上述删除映射规则是本项目当前实现，尚需接入预览并向用户展示影响。

`apps/api/test/sales-order-document-structure-bindings.spec.ts` 8 项、30 断言通过（`.scratch/order-structure-bindings-unit.log`）；覆盖行列多次变换、字母列跨 Z、删除区域开始／中间／结束、全部删除、无关工作表、输入不变及越界。API 类型检查通过；首次类型检查发现测试常量字面量被扩宽，已修正并重跑通过。这里没有数据库、文件转换或浏览器结构编辑成功证据。

该模块尚未被业务入口调用，插入／删除行列仍未完成。下一步必须实现实际工作簿转换及公式引用、合并区域、冻结与打印区域的同步调整，连同变换后的字段映射保存到同一新版本；随后接入预览和编辑器、验证幂等／撤权／草稿恢复。不能通过显示菜单或仅有映射单元测试标记完成。

## 结构编辑公式引用基础补齐（2026-10-10，仍未接入业务）

新增公式引用变换模块及工作簿应用函数。识别 A1 引用、绝对／混合引用、二维范围、整行整列、Unicode／含空格／转义引号的工作表名；按目标工作表调整坐标，删除范围产生 #REF! 或收缩幸存范围。保留字符串、字符串内双引号转义、结构化表格字段名及普通名称，不把 LOG10 等函数或科学计数法当作地址。范围两端重复标注同一工作表的写法统一为同表范围，避免错误当作三维引用。公式原长度或变换后超过现有 8192 字符限制时拒绝。

工作簿函数先沿用现有共享公式展开与缓存清理，再修改所有工作表中的受影响公式及数组范围元数据，写出 fullCalcOnLoad。实际 XLSX 测试先读取源文件、处理引用，再仅对无合并的测试工作表插入两行、写出并重新读取：D6→D8 公式由 SUM(A1:$A$3) 变为 SUM(A1:$A$5)，共享公式展开后 E8/E9 分别引用 A5/A6，Detail 页引用 PI!A5；缓存结果消失，源文件原式及结果仍保留。fullCalcOnLoad 通过实际 workbook.xml 校验，ExcelJS 重新读取不返回该属性，因此不以读取后的 calcProperties 作证。

相关两套测试合计 15 项、66 断言通过（`.scratch/order-structure-references-unit.log`），API 类型检查通过。类型检查发现 ExcelJS 类型未声明部分共享／数组元数据，使用真实值类型判断与 Reflect 保留元数据，修复后通过。首轮单纯字符串测试曾尝试把三维范围改写为跨表联合引用，没有 Office 计算证据；该尝试已撤销。受影响三维引用和外部工作簿引用目前明确拒绝；不受影响三维引用保留。因此完整三维结构编辑仍属缺失项，不能以拒绝代替最终对齐。

依据已安装 ExcelJS 官方 README，Splice 对合并区域移动存在已知问题，公式移动也有官方仓库历史问题：https://github.com/exceljs/exceljs/issues/1188 。本批实际文件验证仅包含无合并测试，不代表通用结构转换。仍需合并与元数据位置转换、冻结／打印／分页／图像／表格等处理、同一版本写入调整后字段映射、真实接口权限与幂等、编辑器预览及 Office 重算。没有调用本机业务数据库，没有部署或修改用户模板。

## 实际工作簿结构转换基础（2026-10-10，保存入口仍未开放）

新增 `restructureSalesOrderDocumentTemplate`，读取并验证实际源 XLSX，按顺序调整公式、字段映射、单元格和行列模型，重建合并区域，返回新文件与映射及删除影响。没有使用直接 splice 搬移合并区域。单元格值／格式、行高、列宽、冻结分割／顶端位置、打印区域及标题、普通字符串自动筛选区域、行分页及列分页位置同步移动；列分页保留函数增加可选操作参数，既有调用默认空数组保持原行为。

加入普通命名区域坐标调整，数据验证及条件格式的区域和 formulae 调整，图片原生锚点处理：absolute 保持位置，oneCell 移动左上角并维持两端相对距离，其他锚点分别移动。隐藏工作表不能作为结构操作目标，但其受影响公式仍参与内部引用更新。文件日期归一化，同一输入再次执行得到相同字节；原输入文件不修改。

实际含合并、公式、样式、命名区域、图片、校验及条件格式的文件测试：插入行列后 E5→F7、字段映射和 Summary 跨表公式一起移动；A1:C2→A1:D4；冻结变为 3 列／4 行，打印范围 A1:G14，行分页 8→10，列分页 5→6；图片内容字节相同且锚点移动，校验与条件格式指向 F7。删除首列仍保留其他列的行内容，合并区域收缩。检测到 ExcelJS 工作表 model setter 不恢复 rowBreaks，已显式恢复新分页列表，重跑通过。

XLSX 与结构相关四套测试共 46 项、356 断言通过（`.scratch/order-structure-workbook-unit.log`），API 类型检查通过。ExcelJS 图片类型声明与支持的简略坐标写法不一致，测试改用正式字符串范围和 base64 图片输入，类型检查随后通过。尚未执行实际 Office 打开／计算／打印；图片测试是隔离单像素 PNG，不是用户业务模板。

当前转换器仍是内部实现，未接入保存 API 或编辑器。包含 Excel Table 的目标工作表、删除命名区域会产生错误引用、受影响三维公式等情况明确拒绝；这些拒绝表示功能缺失，不能算最终 1:1 已完成。表格结构、命名区域错误引用保留、复杂条件格式公式值、对象式自动筛选、自定义分页跨度、图片极端边界及 Office 计算等仍需补齐和验证；随后才能把新文件和映射原子保存至同一模板版本，并验收授权、重试与 UI。没有改数据库、实际模板或根环境配置。

## 命名定义保留及删除错误引用补齐（2026-10-10）

新增实际 workbook.xml 命名定义保留模块，读取源定义的公式、localSheetId、隐藏标记及扩展属性／命名空间，按结构操作更新坐标并写入输出。打印区域、重复打印标题和筛选的派生命名定义保留输出中的新版本；自定义名称从源恢复，避免 ExcelJS 仅保留普通范围、丢失公式或 #REF! 定义。拒绝 XML 声明实体及无效局部作用域，并限制定义数量与公式长度。

结构转换删除命名区域现在可生成保留原名称的 PI!#REF!，已取消此前整批拒绝；读取器的内存 names 模型忽略错误定义，但实际输出 ZIP 中保留。为避免后续操作再次丢失，该保留函数同时接入普通单元格／格式编辑、打印设置和订单填充输出。连续插行 → 普通编辑 → 再插行的实际文件测试确认局部公式 SUM(PI!A1)→SUM(PI!A3)，局部相对名 A1→A3、hidden、扩展属性与自定义命名空间保留，原始错误定义不丢且名称不重复。打印和填单路径也保留错误、公式及字符串定义，特殊字符正确 XML 转义。

四套 XLSX／结构单元测试共 48 项、376 断言通过（`.scratch/order-defined-names-all-unit.log`）；真实 Cookie／Nest／SQL HTTP 回归 1 项、388 断言通过（`.scratch/order-defined-names-http.log`），API 类型检查通过。首轮新打印测试误写 paper 字段，被严格合同拒绝，修正为已有 paperSize 后通过，未修改合同以放宽校验。

本批包含实际 ZIP/XML 与读回验证，没有 Office 计算或浏览器结构编辑证据。结构转换仍未开放保存 API／界面，Excel Table、三维公式、复杂元数据等缺口继续保留；不能把该批通过当作整体客户／OKKI 已完成。未部署、改业务数据库或发信。

## Excel Table 范围与插列基础（2026-10-10，未开放保存入口）

结构转换现在同步 Excel Table 范围、列定义和新增标题。表格内部插列生成不与已有名称大小写冲突的 Column 编号；整表移动更新筛选范围，删除汇总行清除汇总标志。实际 XLSX 重新读取及 table XML 校验三项测试、15 断言通过；源文件保持不变。

删除表格或表格列尚未同步结构化公式引用，因此业务转换明确拒绝这些操作。删除标题行、原始表格 XML 的复杂公式与筛选元数据、真实保存接口和编辑器验收仍未完成，本批不能视为 Excel Table 完整支持。

用户清理 F 盘后，2026-10-10T15:43:07Z 只读检查记录约 32.6 GiB 可用空间。业务数据库 55440 和 API 3001 拒绝连接，前端 3200 登录路径返回 200，Docker 两个引擎管道均超时；空间充足不代表后端恢复。没有重启用户 Docker、修改业务数据库或发信。

## 删除列的结构化公式解析基础（2026-10-10，未接入转换）

新增独立解析函数，识别显式表格引用、调用者指定上下文的本地引用及转义方括号字段；删除标量字段生成 #REF!，删除整个表格使其选择器失效。公式字符串与其他表格保留。两项测试、7 断言通过。部分删除结构化列范围暂时拒绝，尚需按幸存列裁剪范围；该函数尚未接入工作簿、命名公式或保存入口，不能据此声称删除列功能已完成。

后续补齐列范围裁剪：调用者提供原始列顺序，删除端点收缩至幸存列，删除中间列保留两端，全部删除生成 #REF!，反向范围保持原方向；字段内部冒号不误判为范围，特殊字段名重新转义。本地 @ 标记保留。新增工作簿应用函数使用原始表格位置确定本地引用上下文，更新各工作表公式并清除缓存。

五项测试、21 断言通过，包括实际 XLSX 写出读回：本地 [@Qty]→#REF!、Items[[Item]:[Qty]]→Items[[Item]:[Price]]、Summary 跨页引用变为 SUM(#REF!)，原始工作簿缓存未改。工作簿函数尚未由结构转换调用，命名公式和表格 XML 元数据尚未联动，保存入口仍关闭；没有 Office 重算或浏览器删除列验收证据。

## 删除表格列接入实际结构转换（2026-10-10）

结构转换现在在移动单元格前依据原表格位置解析本地结构化引用，记录每步删除列及原列顺序，再同步跨表公式和实际 workbook.xml 中的命名公式。取消此前对表格列／整表删除的统一拒绝。删除 Qty 后真实 tableRef 为 B4:B7、列定义只剩 Item；跨表 SUM(Items[Qty]) 和 Quantity 名称变为 SUM(#REF!)，范围引用收缩为 Items[[Item]:[Item]]。删除整表的实际 ZIP 不再包含 xl/tables/tableN.xml。原始文件与名称保持不变。

六套相关单元测试共 58 项、421 断言通过。复杂表格 XML、条件格式／数据验证中的结构化引用、删除标题行和 Office 计算仍待补齐；保存 API 和界面仍未开放，因此不能把本批当作完整结构编辑或整体 OKKI 对齐完成。没有修改业务数据库、部署或发信。

后续结构转换补齐显式表格引用在数据验证和条件格式 formulae／cfvo 中的同步。实际测试发现已安装 ExcelJS 将 cfvo 公式字符串按浮点数解析为 NaN；新增源 XML 恢复函数按工作表关系、区域及规则优先级恢复公式后再调整，未修改依赖。输出 worksheet XML 证实阈值 SUM(Items[Qty])+F1→SUM(#REF!)+E1，数值阈值 10 保留。两套结构测试 8 项、61 断言通过。ExcelJS 读回仍存在此解析限制，普通编辑／填单路径尚未接入恢复函数，局部表格上下文及扩展条件格式仍未完成。

## 结构修改保存接口（2026-10-10，界面尚未接入）

新增 POST /api/order-document-templates/:templateId/edit-structure，严格校验版本、请求 ID、名称及结构操作；复用新鲜 Cookie 会话、当前成员权限、模板所有权和旧版本内容校验。结构转换后的文件和字段映射进入已有串行事务／幂等保存流程，保留旧资产。删除绑定字段默认拒绝并返回 removedBindings 清单，只有显式 confirmRemovedBindings 才保存；成功响应包含版本及删除清单。

隔离 SQL 结构保存测试通过：B3 插行后文件值与映射同为 B5，同请求重试返回同版本，旧文件字节保持，其他用户与旧版本新请求拒绝；删除映射未确认不新增版本，确认后版本增至 3；成员停用后旧请求也拒绝。API 类型检查通过。该测试调用真实服务与隔离数据库，尚未提供真实 HTTP 路由及浏览器入口证据；复杂表格元数据、操作预览、草稿恢复和完整撤权／审计场景继续待验证。业务数据库未修改。

首次模板回归组在打印结构保存测试通过后，Bun 1.4.2 于后续运行中发生 Segmentation fault，进程退出 1；不能记录整组通过。开始仅选择结构保存场景重新验证，未改测试断言或依赖版本。

单场景重跑在公共 fixture 初始化阶段遇到 Contact.email 唯一约束，尚未执行结构保存测试；可能有上次崩溃遗留的隔离数据，需要核对并仅清理本测试可归属的遗留记录后重新执行。该重跑不构成稳定通过证据；未删除业务数据。

固定 fixture 邮箱改为运行 UUID 后缀，并同步现有查询断言，以免崩溃遗留记录阻止新测试初始化。单场景重跑仍出现 Bun 1.4.2 Segmentation fault，原因未确定，遗留隔离数据尚未全部清理，不能把此改动记作运行器或清理问题已解决。

另外在既有真实 Cookie／Nest／隔离 SQL HTTP 套件中加入独立模板的结构保存场景，整个套件正常结束：1 项、401 断言通过，进程退出 0。新增证据覆盖未登录 401、请求伪造 templateId 400、外来模板 404、插行实际 A1→A3、重复请求同回执、旧版本新请求 409、删除映射未确认 400 且版本不增加、确认后保存成功，以及 no-store。该 HTTP 证据独立于崩溃的 Access 回归组；没有浏览器入口验收，保存回应丢失及结构专用撤权场景仍待补充。

## 结构修改预览接口（2026-10-10，编辑器尚未接入）

新增 POST /api/order-document-templates/:templateId/versions/:version/structure-preview。严格限制结构操作及预览网格范围，使用源版本资产与字段映射执行同一实际 XLSX 转换，返回网格、新映射、删除影响、源 SHA256 和转换后 SHA256。完成转换后再次检查真实会话、成员权限及模板所有权，响应 no-store。预览不写模板版本、文件或审计记录，删除绑定字段可以先查看影响而无需确认保存。

真实 Cookie／Nest／隔离 SQL HTTP 整组 1 项、414 断言通过：未登录 401、超范围 400、外来模板 404、插行映射 A3、删除清单一项，预览后版本数仍为 1；实际保存版本 2 的 SHA256 与之前预览结果一致。并非浏览器或 Office 验收，编辑器操作、错误恢复、权限变化期间响应及复杂文件支持仍待补齐。

## 结构草稿与未确认保存恢复基础（2026-10-10，界面尚未调用）

新增前端状态模块，严格校验行列操作、Excel 边界和版本。草稿按用户／模板隔离，编码键片段避免冒号碰撞。保存前持久化请求，未确认时恢复并重用同一 requestId，不允许覆盖结构草稿。只有模板 ID、revisionId 与原 requestId、版本加一全部一致才清除状态；损坏数据直接报错并保留，不静默重置。旧版本草稿标记 stale。

两项测试、11 断言通过，覆盖回应无法确认后的恢复与重试、伪造回执、账号隔离、键冲突、越界及损坏存储。当前仅为状态模块，尚未被编辑器调用；不是浏览器草稿恢复或结构界面完成证据。未新增菜单、改数据库或发信。

## 模板管理结构编辑界面接入（2026-10-10，浏览器尚未验收）

模板管理接入独立行列结构编辑对话框，使用共享 Dialog／Field／Spreadsheet 组件；工作表选择、插行／插列／删除及数量输入生成按当前坐标顺序执行的列表，支持撤销最后操作。实际调用结构预览接口，分页查看网格及删除字段清单，确认后调用保存接口；草稿存储和未确认请求模块已接入，保存回应仅在回执完整匹配后清除，重试保留同 requestId。查询每 15 秒重新验证，出错隐藏旧网格；未确认保存禁止编辑操作列表。

前端类型检查通过，首次检查发现列模型没有 label 属性，改为列编号转 Excel 字母。没有直接 useEffect 或调用处自定义样式。当前没有浏览器结构编辑验收证据；过期／损坏草稿交互、工作表刷新期间选择、真实保存失败恢复和权限变化仍需检查，导出单据副本编辑器尚未接结构操作，不能标为 OKKI 1:1 完成。

后续过期草稿增加勾选确认后按当前模板版本重建空操作列表，未确认保存存在时禁止重建，原请求保留。过期状态改为由草稿版本推导，重建后可继续操作。另修正预览错误时撤销按钮错误禁用：只按编辑锁判断，允许撤销不支持的最后操作后重新预览。状态测试 3 项、14 断言及前端类型检查通过。当前未执行浏览器复验，损坏草稿和真正过期冲突仍需补证。

## 结构编辑浏览器验收准备与首次检查（2026-10-11）

隔离浏览器 fixture 接入实际 XLSX 结构转换、逐版本映射、预览和幂等保存回执；可用 --structure-drop 模拟提交后回应失败。前端类型检查通过。腾讯 BSK 新建 hdib 会话实际打开模板管理及行列编辑器，读取 Sheet1、插行及编号／数量控件，加入一行操作。发现 fixture 预览漏 filename 导致前端严格响应校验失败，生产控制器已返回该字段；修正 fixture，完整交互尚未重跑。失败后撤销按钮确实可用，但没有插行预览成功、保存、恢复或撤权的浏览器完成证据。

本次隔离服务器 /shutdown 返回 200 并停止；BSK 仅关闭自己新建的 hdib 会话。不连接业务数据库，没有修改用户 OKKI 数据或发信。

后续 BSK poul 会话重新验证：实际插入两行后网格第 3 行显示原 Order number，操作列表为 Sheet1 行插入 1×2，保存按钮启用。--structure-drop 保存提交后返回 502，界面显示原请求重试和未确认提示；fixture probe 仅一条保存请求。重试点击被 BSK 可见性检查拒绝，DOM 几何证实按钮 top 853.5 超出 847 高视口，滚动页面无效；不是模板权限或新请求失败。根因是结构对话框漏启用共享 DialogContent.scrollable，已启用并通过前端类型检查。

修复后的完整重试、关闭重开恢复、删除确认与撤权仍待浏览器复验，不能声称重试成功。仅关闭自己新建的 poul 会话；隔离服务器 /shutdown 200、进程退出 0，业务数据库未改。

## 结构编辑恢复与撤权浏览器复验（2026-10-11）

腾讯 BSK gipd 会话使用修复后的生产组件和 --structure-drop 隔离 fixture：插两行后第 3 行显示原 Order number；保存提交后模拟 502，关闭并重开仍显示相同操作列表和未确认请求。滚动可见后点击原请求重试成功，对话框关闭、模板管理显示 PI test v2。fixture probe 两次保存调用 requestId 相同，未生成 v3，证明本次模拟响应失败后的浏览器恢复／重试链路。

重新打开 v2 显示第 3 行原文本，保存按钮无操作时禁用；fixture 撤权后等待 16 秒刷新，页面清除原文本、表格及对话框。该证据使用模拟权限，不替代真实跨角色或请求期间撤权验收。删除映射确认、过期草稿及损坏存储仍待浏览器补证。仅关闭自己新建的 gipd 会话，隔离服务器 /shutdown 200 并退出 0。

## 条件格式公式保留覆盖所有模板写出路径（2026-10-11）

将 cfvo 公式源 XML 恢复移到 readSalesOrderDocumentTemplate 的统一读取入口，移除结构转换中的重复恢复。普通单元格编辑、打印设置和订单填充写出因此同样保留公式，不再只保护插行／删列路径。

真实 XLSX 连续测试验证编辑 → 打印 → 填单均保留 SUM($A$1:A2) 及数值阈值 20，插两行 → 再普通编辑保留调整后的 SUM($A$3:A4)，源文件不变。两套单元测试 36 项、311 断言通过。首轮测试使用带明细的订单却未配明细映射，被既有合同正确拒绝；修正为无明细订单后通过，没有放宽校验。复杂扩展条件格式和 Office 计算仍缺证据。

## 自动筛选范围形式补齐（2026-10-11）

结构转换统一处理字符串范围及 ExcelJS 对象形式 from／to，包括字符串与行列坐标混合端点；删除整个区域取消筛选，部分删除收缩范围。实际 XLSX 测试由对象筛选 B4:D8 写出，插入两行再删除首个筛选列后读回 B4:C10，输出 XML 与原始不变证据一致。读取 ExcelJS 后对象通常规范化为字符串，所以另用直接模块测试覆盖对象及混合端点。

两套相关测试共 5 项、40 断言通过。此批仅为普通工作表筛选范围，不包含筛选条件、排序或 Excel Table 原始复杂 XML 的完整保留；不能视为该缺口全部完成。

## 局部行分页列跨度同步（2026-10-11）

结构转换在列操作时同步 rowBreaks 的零基 min／max 列跨度；局部范围插列扩大、删列裁剪、全部删除移除，覆盖整张表的跨度保持。行分页位置移动增加边界检查。实际 XLSX 测试验证 min2/max4 插入两列变为 min2/max6，删除首两列后变为 min2/max2，全部删掉局部范围不再含 id8；整表分页 id12、man／pt 标记与原文件保留。两项、6 断言通过。首轮断言误依赖 XML 属性顺序，按实际写出顺序修正，业务转换未因此变动。

发现 ExcelJS 写出 rowBreaks.manualBreakCount 将两条分页都计为手动，即使其中 man0；数量修正及其他写出路径仍待完成。非标准超宽局部跨度目前拒绝，不能作为完整分页兼容证据，也没有 Office 页面布局或浏览器分页验收。

后续新增写出分页数量规范化模块，通过实际 XML 中各 brk 的 man 标记重新计算 count／manualBreakCount，保留分页内容及标记。接入所有既有列分页保留调用，因此普通编辑、打印、填单和结构转换均使用。真实结构文件两条分页（一条 man1、一条 man0）输出数量 2／1；删除手动条目后数量 1／0。普通编辑后继续打印也保留数量 2／1 和 man0。新增／扩展分页测试 3 项、12 断言通过，此前 XLSX 回归组合 33 项、292 断言通过；填单路径仅有既有回归，没有此次混合 man 标记的独立填单测试。Office 布局仍未验证。

## 删除字段确认浏览器验收（2026-10-11）

腾讯 BSK mppz 在隔离实际转换 fixture 中选择删除 Sheet1 第 1 行：预览列表显示该操作，影响清单 A1 · order.number；确认框未选时保存按钮禁用，probe 保存请求数为 0。勾选确认后按钮启用，实际点击保存成功，模板管理显示 v2；probe 仅一条保存调用，confirmRemovedBindings=true。v2 网格读取确认原 Order number 不存在。

这证明本次模拟模板的前端删除影响展示与显式确认链路，配合已有真实 SQL／HTTP 删除确认测试，不代替 OKKI 真实结构编辑及全部角色验收。过期／损坏草稿浏览器验证、复杂表格原始 XML、导出副本结构操作仍未完成。仅关闭自己新建的 mppz 会话；隔离服务器 /shutdown 返回 200、进程退出 0，业务数据库未动。

## 特殊字段名与结构化选择器区分（2026-10-11）

修正公式解析将解码后的 #Data／@Qty 一律当字段或去掉 @ 的问题；依据原始转义区分 Items[#Data] 数据选择器、Items['#Data] 实际字段及 Items['@Qty] 字段。删除特殊字段不再误伤整表数据选择器，本地转义字段同样处理。

解析与表格回归 11 项、52 断言通过；另新增真实 XLSX 连续删除 #Data、@Qty 两列的测试，读回保留 SUM(Items[#Data])、两条转义字段引用为 #REF!、剩余列 Safe，表格套件 6 项、31 断言通过。该批没有 Office 重算或源 OKKI 同名字段验证，不能扩大为全部复杂公式兼容。

## 2026-10-11 表格 XML 元数据保留补证

普通单元格编辑、打印设置、填单输出已接入原始表格 XML 保留。按表格名称匹配输出部件，保留计算列公式、筛选条件及原有 XML 内容，同时沿用输出部件路径与新生成表格 ID。表格数量或范围意外改变时拒绝产生不一致输出。

验证：sales-order-document-table-metadata.spec.ts 与 sales-order-document-xlsx.spec.ts 合计 34 项测试、295 次断言通过；含实际 XLSX ZIP 中计算列公式及筛选条件的编辑、打印、填单保留，以及表格 ID/路径重新编号案例。此证据不覆盖结构修改后的表格 XML 元数据迁移，也不代表客户模块整体已达到 OKKI 1:1。

## 2026-10-11 行列结构修改后的表格元数据迁移

结构修改已迁移计算列及汇总公式中的 A1 引用和结构化表格引用、表格筛选条件的列位置、排序范围与排序列。删除列时移除该列的筛选条件；按原列的坐标身份跟踪，避免删除列后新增同名列误继承旧公式。整表删除后，其他工作表中的表格公式引用转为错误引用，并沿用生成器的部件路径和表格 ID。

发现 ExcelJS 4.4.0 不能稳定读取中间列带 calculatedColumnFormula 的表格。现使用仅供模型读取的兼容副本，将表格列子元素和筛选条件从读取副本中去除；实际源文件不变，输出时从原始 XML 保留或迁移这些内容。

验证：8 个相关测试文件合计 70 项测试、477 次断言通过。覆盖实际 ZIP 中连续行列插入和删除、筛选列迁移、排序坐标、跨工作表整表删除以及同名新列身份。API 类型检查另行完成。此前真实 Cookie/SQL HTTP 集成测试 414 次断言通过，但不等于 Office/WPS 实际打开与计算已验证。扩展命名空间中的专用引用字段、删除表格标题行以及完整 OKKI 功能和跨角色行为仍需补证。

## 2026-10-11 有效待确认请求优先恢复

修正 restoreOrderDocumentStructure 同时解析 pending 和 draft 的问题：pending 有效时，直接从同一请求还原版本、名称与操作，不读取另一份 draft。独立 draft 的损坏 JSON 或读取异常不再阻止恢复已提交请求，原 requestId 和删除映射确认保留；只有匹配模板、请求 ID、版本的服务端回执才清理两份记录。pending 自身损坏仍拒绝恢复，不静默删除。

状态测试4项21断言通过，包含损坏独立草稿、独立草稿读取异常、重试原请求及回执清理；App类型检查通过。首次类型检查暴露新增精确期望中的旧测试夹具字面量被推为string，给轴和动作标为字面量后通过。此证据不包含本次浏览器重开恢复复验；损坏 pending 的可导出恢复界面、导出副本结构编辑以及完整目标仍待完成。

## 2026-10-11 损坏恢复记录下载入口

结构编辑器在恢复错误时显示「下载恢复记录」，按当前用户及模板的独立存储键读取原始 pending/draft 文本，导出 schemaVersion=1 的 JSON，包含模板标识及未经解析的原文。下载不清理记录，不构造新保存请求；浏览器存储无法访问时给出明确错误。损坏 pending 不再只能查看错误提示，但自动修复/重放仍需有效请求数据。

状态模块5项24断言及App类型检查通过；测试核对损坏原文与换行保留、下载不修改原记录及其他用户隔离。尚缺真实浏览器下载及文件内容验收，因此该入口不是完整恢复验收或整体完成证据。


## 2026-10-11 恢复记录真实下载验收

新增仅内存浏览器夹具，使用实际OrderDocumentTemplateStructureEditor和当前用户/模板存储键，通过原生界面载入损坏pending/draft以及另一测试用户记录。腾讯BSK voot原生download点击实际下载恢复记录按钮，得到170字节application/json文件；解析确认schemaVersion=1、模板标识、损坏pending/draft原文、换行及中文完整，未包含另一用户记录。关闭对话框后通过夹具按钮验证原始三条记录保持；恢复错误状态保存按钮观察为disabled。证据 .scratch/order-structure-recovery-download-browser-result.json 和 .scratch/order-structure-recovery-download-20261011.json。App类型、Biome通过，无useEffect或业务数据库修改。浏览器停止failed=[]，拥有服务器shutdown200且进程退出0。首次记录脚本因shell引用和混合模块语法错误未写入，已用独立模块重验文件并记录；未读取到服务probe，故不声明后台请求计数已验证。此项补齐下载及内容验收，未替代过期草稿、有效pending重开恢复、实际跨角色或Office/WPS验收，整体目标仍未完成。


## 2026-10-11 有效待确认请求与损坏草稿浏览器补证

实际结构编辑器在拥有内存夹具中载入有效pending与独立损坏draft，显示未确认原请求提示，没有草稿恢复错误；关闭后验证原文保留，再打开仍恢复原操作与原请求。原生点击重试，页面显示保存确认，服务probe仅1次editTemplateStructure，requestId仍为初始有效请求ID。初次验收脚本错误按structureOrderTemplate筛选日志，UI保存已实际成功；修正筛选后读取同一仍存活会话和同一服务日志完成核验，没有重复保存。证据 .scratch/order-valid-pending-browser-result.json，App类型及Biome通过。拥有BSK lfkf停止failed=[]，拥有内存服务器shutdown200、进程退出0；无业务数据库或OKKI写入。此补齐有效pending优先损坏draft的浏览器重开与原请求重试，不替代真实跨角色、过期草稿及Office/WPS整体验收。


## 2026-10-11 过期草稿浏览器验收

拥有内存fixture通过实际有效请求保存生成v2，随后载入v1旧草稿。腾讯BSK avuh确认模板变化提示、保存禁用、重新开始按钮在未确认时禁用；关闭重开仍保留1条旧操作。原生勾选丢弃确认后才启用重新开始，点击后旧操作清空、变化提示消失，新版本无操作时保存仍禁用；关闭后按已知用户/模板键核验草稿版本2、操作空、pending空。服务probe确认除建立v2的1次保存外没有新增保存。证据 .scratch/order-expired-draft-browser-result.json。App类型及Biome通过，仅新增测试夹具能力，无生产代码/工作库/OKKI修改。拥有浏览器停止failed=[]，fixture shutdown200、进程退出0。此补齐过期草稿确认与版本重建的浏览器验收，不替代真实跨角色和Office/WPS以及其他未完成目标。

## 2026-10-11 表格标题行与整表删除边界验收

实际 XLSX 新增两项回归：仅删除标题行或跨标题行但保留部分表格时明确拒绝；先插入列再删除标题行的整批操作同样拒绝，输入字节、原标题、数据和表格列定义保持。删除包含标题及汇总行的全部表格行时允许完成，重读实际输出后表格模型为空、结构化公式为 SUM(#REF!)、表格 XML 部件消失、worksheet tablePart 引用移除，其他订单单元格保留。

该文件8项测试45断言通过，无数据库、业务文件或源站写入；只增加测试，没有放开生产删除限制。部分标题行删除功能仍未实施，真实Office/WPS打开计算及跨角色一致性仍待验收，不能据拒绝测试宣称功能补齐。新测试使用明确的工作表/XML存在检查；格式检查原文件其余非空断言警告保留。
## 外部命名引用结构编辑（2026-10-11）

结构公式扫描现在保留外部工作簿命名引用，包括 `[1]!Sales_A3` 和带工作表限定的外部名称，并继续调整同一公式内的本地引用。依据为微软 Office 名称规范：https://learn.microsoft.com/en-us/openspecs/office_standards/ms-oe376/a469e5f5-a102-49bd-9642-8a8e8aaf1623 。名称不能按单元格地址前缀拆分；原有外部单元格引用处理继续保留。

真实 XLSX 测试包含 externalBook 的 definedNames 定义和外部目标关系，插入两行后验证公式单元格移动至 A3、外部名称不变、本地 B2 更新为 B4、缓存结果移除，外部定义及目标关系 XML 字节不变。相关两文件共 17 项测试、114 断言通过，API TypeScript 检查通过。此证据不代表 Office/WPS 实际打开计算、含外部链接 PDF 或全量 OKKI 对照完成；这些保留项仍需继续处理。

