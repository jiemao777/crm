# M0 收发可靠性开发进度

日期：2026-10-04
状态：M0允许范围的本地验收已有完成记录，基线冻结；不等于生产或真实服务商验收完成。完整应用浏览器本地验收及剩余限制见文末。本文件保留各轮历史结果；2026-10-05的M1/M2回归与浏览器收尾结果见[M1/M2开发与验收记录](./mail-writing-work-progress-2026-10-05.md)。
前置：[P0邮箱权限开发验收](./mail-privacy-progress-2026-10-04.md)已完成。

## 已完成

`apps/api/src/google/email-draft.service.ts`：

- 已有草稿保存使用带本人身份及可编辑状态条件的updateMany。若另一个请求在检查后把状态改成SENDING，保存失败，而不是把状态和正文覆盖回DRAFT。
- 删除只允许DRAFT/FAILED；SENDING/SENT返回冲突，其他人的草稿或不存在的草稿仍不透露存在性。
- 未改变发送状态枚举或数据库结构，保留原SMTP连接和TLS配置；发送内容改从事务内的最新快照获取。后续结果判定保护见下文。

新增`apps/api/test/mail-draft-concurrency.integration.spec.ts`：在真实隔离数据库中，确定性地把发送状态更新插入保存的读取与写入之间；另测发送中/已发送删除保护及正常删稿。修复前4项中3项失败，修复后全部通过。用状态注入模拟并发时序，不调用真实SMTP。

## 附件与发送快照续作

附件增删与发送抢占现在都先更新同一草稿行，在ReadCommitted事务内取得行锁。不同API进程也由数据库串行化，不依赖内存锁：

- 上传在锁内读取附件总大小，再插入附件；两个上传不能各自用旧总量通过校验。
- 附件增删和草稿状态/更新时间一起提交，写入失败全部回滚。成功修改附件把FAILED恢复为DRAFT并清除旧错误；失败不会清除错误。
- 发送先抢占SENDING，再在同一事务中读取最新正文、收件人和附件，并重新验证引用邮件权限。收件人为空或引用无权读取时回滚抢占，不调用SMTP。
- SMTP调用位于提交之后，不在数据库事务内等待网络；此时保存、删稿、附件增删及另一发送请求均被状态条件拒绝。
- 发送前的归属检查只读取状态字段，避免在事务外额外加载一份完整附件内容。

新增`apps/api/test/mail-attachment-concurrency.integration.spec.ts`。最初5个复现用例全部失败，修复后通过；另补删除回滚、其他用户附件保护和发送中操作检查，共8项。测试使用真实隔离Postgres、受控时序/故障注入及SMTP/归档服务替身，没有连真实邮件服务。总大小边界用合成size元数据构造，不代表真实20MB文件上传或MIME体积验收。没有做本轮浏览器检查。

## 内容版本与前端保存续作

不新增数据库字段，以收件人、主题、正文、回复引用的SHA-256指纹作为`contentVersion`。它表示内容相同，不表示修改次数；相同内容保持相同版本，附件单独变化不让表单保存冲突。

- 现有草稿保存必须带`expectedContentVersion`，在草稿行锁内核对，再写入并返回同一事务中的保存结果。缺失或过期凭据返回冲突，不改正文、状态或更新时间。
- 公开发送/删除接口必须同时带内容版本与界面看到的附件ID列表，在锁内校验；避免保存后另一个窗口修改正文或添加附件，当前窗口却继续发送/删除。
- 旧前端没有这些字段的请求会被拒绝，升级时需刷新页面；本次未发布，也未做数据库迁移。
- `apps/app/lib/draft-save-session.ts`串行化表单保存，只有成功回执能推进版本。失败暂停后续自动写入；显式重试也不会偷偷获取新版本强制覆盖。
- 写信页区分已保存、未保存与保存失败。普通关闭等待保存成功；保存失败仍保留编辑框。提供复制当前内容（不含附件文件）、重试，以及二次确认的本窗口修改放弃操作。放弃本地修改不调用服务器删稿接口。
- 附件操作、发送、删除和关闭期间禁用表单并阻止重复动作。成功关闭或确认放弃前，通过`useCrmCache().drafts()`失效并刷新草稿缓存，避免重新打开仍取旧版本。没有添加useEffect，也没有把私有正文写进localStorage。

新增6项数据库检查，覆盖两个窗口同版本竞争、缺失凭据与回滚、附件独立编辑、过期发送/删除、收件人版本变化和附件列表变化；保存队列新增4项单元检查，覆盖串行凭据传递、冲突暂停、外部冲突暂停和网络失败后的显式重试。数据库检查使用原隔离库，未连接真实SMTP。恢复控件已通过下述组件级浏览器检查；刷新或关闭浏览器本身仍不保证保留内存中的修改。

## 草稿恢复组件浏览器检查

新增三个可复用入口：

- `apps/app/test/mail-compose.browser-server.ts`：严格限定原隔离Postgres测试库，加载生产EmailDraftService，建立合成用户和草稿。仅监听loopback，测试请求使用专用随机凭据。SMTP替身始终拒绝发送。
- `apps/app/test/mail-compose.browser.tsx`：加载真实ComposeDialog、语言与tRPC Provider；两页分别持有自己的草稿缓存和编辑状态。
- `apps/app/test/mail-compose.browser-check.mjs`：创建并只操作自己的页面，结束时删除fixture并关闭测试页/服务。

两轮各11项通过，独立计数，不并入App单元测试数：

1. 另一页保存后，冲突页保留自己的文字。
2. 保存失败时普通关闭不丢失编辑内容。
3. 暂停后继续编辑不再自动提交。
4. 显式重试不获取新版本强制覆盖。
5. 复制按钮向剪贴板适配器传出当前本地内容。
6. 取消本地放弃确认保留编辑器。
7. 确认放弃不调用服务器删除，也不覆盖服务器正文。
8. 重新打开使用刷新的服务器内容。
9. 暂时性保存错误消失后，显式重试可成功。
10. 成功关闭等保存完成后再消失。
11. 未见过的附件列表变化阻止发送，SMTP调用计数为0。

范围限制：这是组件加真实生产service/数据库的浏览器检查，不是完整Next/Nest认证路由E2E。没有加载完整应用样式，不作视觉验收结论。剪贴板writeText使用页内替身，未写入或读取用户的系统剪贴板，原生权限行为未验。没有连接真实邮箱。

首次执行在复制步骤因检查脚本把语句拼成表达式而失败，改为IIFE后通过，未据此修改产品代码。首次普通detached启动被执行器结束，留下一个测试用户，已按确切ID清理；后续用background模式运行，检查脚本负责正常关闭。测试页、监听端口和fixture均已清理。

从`apps/app`运行server时显式提供既定测试DATABASE_URL，再在另一终端执行`node test/mail-compose.browser-check.mjs <server输出的本地URL> <结果JSON路径>`。日志在临时目录`aicrm-mail-full-check/compose-browser-check.log`及`compose-browser-repeat.log`。

## SMTP结果防重发保护

本轮先修复“所有发送异常都回到FAILED”的风险，不新增状态枚举或数据库表：

- 新增`apps/api/src/zoho/mail-submission.ts`，将明确拒绝、部分接受和不确定结果区分。只有明确拒绝允许草稿变为FAILED并重试。
- Nodemailer成功回调也可能带有被拒绝的收件人。部分接受不能显示为全部成功，也不能把全体收件人再次投递；草稿保留SENDING锁及安全说明。
- 无法确定阶段的断线、超时和其他未分类异常保留SENDING，不保存原始错误、正文或收件人信息。既有发送日志也移除了主题、收件人列表和原始错误。
- SMTP已接受但写入SENT失败时，仍不开放重发。连错误说明都无法写入时，先前提交的SENDING锁仍在。
- 保存、删除、附件增删和再次发送都会拒绝被锁定的草稿；能读取说明时返回说明，而非只说“正在发送”。
- 已确认SENT后，本地归档失败的服务端再次调用只重试归档，不再次SMTP投递。当前没有专门的用户恢复按钮。

新增9项结果分类检查、6项真实隔离数据库故障注入检查和4项回环SMTP协议检查，共19项。协议测试使用已安装Nodemailer与仅监听127.0.0.1随机端口的合成服务器，覆盖完整接受、部分拒绝、DATA后明确550和正文发送完后断连，不使用真实账号或外部SMTP。

首次协议检查发现新分类实现错误地把CONN当作“发送前”：Nodemailer实际在正文结束后断线也标记CONN。移除该假设后，4项全部通过，另连续3轮通过。某些实际未发送的连接故障也可能被保守锁定；不能靠解析错误文案猜测安全重试。

**边界：这不是完整恢复方案。** 不确定/部分接受仍借用SENDING和lastError，没有专用待核对状态、发送尝试历史、实际发件账号和逐收件人结果快照，也没有自动解锁、重启核对或人工确认重试流程。不能据“已发送文件夹暂时没有”认定未发送，不能靠相同Message-ID保证去重。本轮不执行不确定邮件的自动补发。

证据：`C:/Users/Chen/AppData/Local/Temp/aicrm-mail-full-check/m0-outcome-*.log`、`m0-smtp-protocol-repeat-{1,2,3}.log`。测试用户`send-outcome-*`残留为0；回环服务器和连接由测试finally关闭，未启动业务服务器或新浏览器页面。

## 验证

- 最新API全量：275通过，0失败，37文件；App105通过，0失败，10文件。
- 新增8项并发/回滚检查另连续重跑3次，全部通过。已核实测试用户残留为0，所属草稿/附件随用户级联清理。
- API与App类型检查通过；命令仅临时设置8GB Node堆上限。
- 本轮编辑文件Biome检查通过。
- 测试库：本地55432的`crm_mail_privacy_20261004_01`。
- 原始记录：`C:/Users/Chen/AppData/Local/Temp/aicrm-mail-full-check/m0-red.log`、`m0-attachments-red.log`、`m0-attachments-final-*.log`及本轮`m0-version-final-*.log`。
- 版本功能轮次tRPC类型已重新生成，API/App类型检查、编辑文件Biome及git diff --check通过；草稿/附件测试用户残留为0。
- 前一浏览器检查轮次未改产品代码，App105项及类型检查、3个新测试文件Biome通过，当时沿用API256项记录；本轮SMTP保护改动后重新跑了上述API/App全量及类型检查。
- 测试代理的Prisma参数曾因交叉类型不满足生成类型而导致类型检查失败，拆开create/deleteMany签名后API/App类型检查均通过。

## 持久台账与同步续作

新增`EmailSendAttempt`、独立附件快照和`EmailSendOutcome`，草稿通过唯一外键关联当前尝试。状态为SUBMITTING、ACCEPTED、REJECTED、PARTIAL、UNKNOWN、RELEASED。数据库先提交发送账号、独立Message-ID、时间、内容版本、正文与附件，再调用SMTP。每次明确拒绝后的重试使用新Message-ID；晚到的旧尝试结果不能覆盖新草稿。本次三个迁移只应用在隔离库，历史SENDING和FAILED均保守进入核对；不推断旧失败表示未发送。

核对接口仅本人及工作区成员可用，管理员无读取旁路。操作使用版本CAS和事务锁；发送中断不足10分钟不可核对，超时也不会自动解锁。匹配本地已发送副本只提供证据，不证明全部收件人被接受，缺失副本不证明未发送。人工确认全部接受需要明确声明，界面与台账区分本人确认和SMTP回执。未知结果解锁需要接受重复风险；部分接受不可整封解锁，仅可为明确拒绝且未接受的收件人生成待审核草稿。确认已接受后仅补写CRM，不再次SMTP发送。历史分页、只读快照和附件下载仅本人可读。

`SendRecovery`和`SyncHealth`已挂载邮箱；锁定草稿进入核对而非编辑。发送结束无论成功失败均失效台账/草稿缓存。收件人输入保留引号中的逗号及非法项，发送前合并尚未提交输入，非法项阻止发送。

Gmail游标保存账号、historyId、分页token及页内offset；120条上限保留页内进度，过期history暂停而非清空后跳到现在。去重按当前用户、来源、邮箱和providerMessageId查询，不以其他邮箱的Gmail ID授权。获取/身份/解析失败不推进游标；游标写入带旧值条件，过时执行不回退新游标。初次连接仍从当前history开始监听，不是历史全量导入。Zoho UIDVALIDITY变化、不完整/超限/缺失源、缺失批次条目或解析失败阻止游标推进；错误脱敏并在邮箱中展示。刷新返回完整/待继续，未完成不提示成功。新消息与附件嵌套原子写入，合并补充完成后才记录provider映射。

MIME由已安装MailComposer编译原始载荷，显式envelope保留Bcc投递但不在头中暴露Bcc，编码后限制30 MiB且禁止文件/URL抓取。真实20 MiB合成二进制附件编译、解析和逐字节比较通过；22 MiB附件编码超限被明确拒绝。没有连接外部邮箱，不能据此承诺服务商容量或送达。

新测试：`mail-delivery.integration.spec.ts`8项、`gmail-sync.spec.ts`7项、`mail-mime.spec.ts`3项、`zoho-smtp.spec.ts`4项、`mail-recipients.spec.ts`4项。附件下载补充活跃HTML/SVG强制下载、sandbox/nosniff、不完整内容拒绝和快照授权传参检查。SMTP适配层用受控transport替身验证区域/TLS配置、冻结时间、Bcc-only envelope、partial回执和错误脱敏；真实已安装Nodemailer回环协议测试仍保留。

发送恢复浏览器：`mail-recovery.browser{.tsx,-server.ts,-check.mjs}`使用真实SendRecovery、tRPC Provider、生产草稿/台账服务与隔离PG，SMTP和归档为无出网替身。8项通过：结果分列、快照只读/附件入口、未知解锁风险提示、取消保持锁、确认解锁不发送、部分拒绝新草稿不发送、人工确认仅本地归档、历史标记人工确认。不是完整Next/Nest认证E2E，也未含完整样式和实际下载验收。

最新全量API301通过、0失败；App109通过、0失败；两端类型及本轮Biome、git diff --check通过。tRPC类型已重新生成。证据`C:/Users/Chen/AppData/Local/Temp/aicrm-mail-full-check/ledger-final-*.log`、`recovery-browser-{check.log,result.json}`。recovery-browser和ledger测试用户残留均0，12319测试端口关闭，自建页面关闭。没有生产迁移、真实邮件、部署、升级依赖或Git提交。

## 实际进程中断及认证HTTP联合验收续作

新增`apps/api/test/mail-restart.integration.spec.ts`与`test/fixtures/mail-restart-worker.ts`。每次启动独立Bun发送进程，加载生产EmailDraftService/MailDelivery和隔离PG，使用已安装Nodemailer向随机loopback端口提交真实MIME。父测试在DATA终止符后暂缓250回执，随后终止确切测试PID或释放回执；不是只写数据库状态来假装进程中断。

三项通过：正文已经到达SMTP时杀发送进程，SUBMITTING/SENDING仍持久，另一个新进程不能重发；收到250且写ACCEPTED后在归档入口杀进程，新进程只补归档且SMTP次数不增加；原发送进程仍等待回执时模拟经过11分钟并执行显式核对/风险解锁，再由新进程发起新尝试，释放旧250回执后旧结果不覆盖新尝试。等待11分钟通过调整fixture startedAt实现，没有实际等11分钟。归档使用本地替身，无真实TLS和服务商。

新增`apps/api/test/mail-http.integration.spec.ts`与`test/fixtures/mail-http-worker.ts`，完整Nest AppModule、真实Better Auth签名会话、tRPC权限与附件controller，不加入产品测试身份头。两个合成用户均由真实会话cookie认证。SMTP适配替身编译真实MIME但不出网；后台邮箱轮询通过GoogleSyncService替身禁用。

三项HTTP检查通过：两个10 MiB二进制附件上传及总量溢出拒绝，发件账号变更冲突不调用SMTP，正常发送固定快照并由生产ConversationService归档；快照/归档附件逐字节下载一致，其他用户404、匿名401/403；已接受再次调用不投递；双窗口旧内容版本保存/发送409且不覆盖新正文；未知结果和本人恢复权限由实际tRPC middleware执行，风险解锁不投递。

设置`MAIL_E2E_NEXT_DIR=F:/AIcrm-mail-full-check/apps/app`时额外启动隔离Next dev应用，将上述HTTP调用和大附件下载穿过真实Next API代理，并读取实际认证邮箱页面。当前源码通过既有stage脚本复制到同盘隔离目录，不复制.env或构建输出，不改运行中的业务应用。可选模式4项检查连续两轮通过；默认全量测试跳过这一个需要显式staging的Next页面检查。临时Next和API进程使用随机端口，结束只清理本次PID；会话和用户清除。仅可选Next模式临时设置测试库onboarding标记/researchProviderKind，退出恢复原值。

初期fixture页因工作区未完成onboarding返回307，不是邮件页故障；按当前workspace slug访问并补测试设置后恢复，测试设置退出后还原。默认英语页面不能按中文按钮文字断言，修正为双语检查。另一次20 MiB账号冲突返回500，未保存底层cause，不能声称已证实是事务超时。账号检查移到快照写入之前，减少无效大附件复制；发送快照事务设置有界30秒执行预算、10秒等待预算，SMTP仍事务外。新增真实PG事务故意延迟5.2秒检查，确认在新预算内保留提交后的UNKNOWN锁，不能把这项回归当作那次500的根因证明。之后完整代理两轮均通过，仍需完整浏览器与实际部署负载检查。

最新API全量308通过、1跳过、0失败；API类型与7个本轮TS文件Biome通过。证据`C:/Users/Chen/AppData/Local/Temp/aicrm-mail-full-check/restart-*.log`、`m0-joint-final-*.log`、`http-mail-next-repeat-{1,2}.log`。没有新迁移、业务部署、真实服务商收发或Git提交。

## 完整应用浏览器本地验收

`mail-workspace.browser-check.mjs`接入实际Next/Nest认证HTTP夹具，使用本次独有的127.77.*.*回环地址及自建页面，不覆盖用户已有站点cookie。12项通过：发送历史hydration、只读快照附件入口、模态键盘焦点、真实同步健康查询、模拟UID连续性变化的暂停提示、未完成刷新不提示成功、保留原UID游标、双窗口冲突保留本地正文、原生剪贴板不可用时保留正文并提示手动复制、390px实际iframe浏览上下文无页面横向溢出及弹窗边界。不是移动设备模拟，也不是实际服务商UID重置测试。

本轮原生剪贴板权限不可用，验证的是失败后的手动复制恢复提示，没有替换clipboard API，也没有读取用户原剪贴板。成功原生写入仍未验证。桌面与窄屏截图已查看；最终结果12项、captureWarnings为空。完整HTTP加浏览器5项通过，API类型及3文件Biome通过。证据在Temp/aicrm-mail-full-check/workspace-browser-final-2.log和mail-workspace-browser-result.json。

调试中修复的是夹具问题：随机加密密钥须为32字节base64而非hex；背景页面关闭动画保留closed DOM不能当成仍打开；状态变化须在页面加载前设置以免背景轮询暂停。直接CDP连接失败后复用既有proxy，未重启Chrome。失败日志保留，不归因于产品。

M0允许范围的本地开发验收完成，冻结基线并推进M1；这不代表生产发布或外部服务商验收完成。

## 发布前及外部验收缺口

1. 原生剪贴板成功写入、真实移动设备、真实Gmail/IMAP/TLS服务商检查；当前测试仅本地夹具与390px浏览上下文。
2. 实际部署负载/稳定性和生产迁移前旧FAILED/SENDING审计、历史附件完整性及规模检查；历史缺口保持暂停，不自动全量补抓或重置。
3. M1完整写信工作台、M2邮件跟进队列的允许范围内本地验收已于2026-10-05收尾完成，认证浏览器连续两轮各17项通过，见[M1/M2开发与验收记录](./mail-writing-work-progress-2026-10-05.md)。

未部署、未迁移业务库、未发送客户邮件、未Git提交。M0本地基线冻结；M1/M2本地验收完成，外部服务商与生产验收仍须另行授权。
