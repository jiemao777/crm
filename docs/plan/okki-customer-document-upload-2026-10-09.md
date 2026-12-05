2026-10-11 英文存储提示补证：实际CustomerDocuments浏览器夹具通过language=en选择英文，腾讯BSK byok观察Document storage is not enabled说明，文件夹及提交禁用；证据.scratch/document-storage-missing-english-browser-result.json，database=none。会话停止failed=[]，拥有服务72753实际退出；只更改测试夹具语言参数和记录，无生产变更或工作区写入。此前中文/英文提示的浏览器缺口已补齐，仍不替代其他完整文档功能及权限验收。

2026-10-11 存储缺配置提示浏览器补证：测试服务增加--without-storage参数，仅改变隔离内存documentList响应。腾讯BSK fxyh加载实际CustomerDocuments，观察到“文档存储尚未启用，暂时无法上传文件。请联系管理员启用。”Alert，文件/文件夹选择及上传均disabled；证据.scratch/document-storage-missing-browser-result.json。夹具database=none，证明本次中文提示与禁用状态，不替代真实数据库权限或英文浏览器验收。会话停止failed=[]，拥有服务19238实际退出，工作区六类业务数据仍0且API/Agent健康，2026-10-11T12:21:11.297Z。只改测试夹具，无生产发布或存储开关修改。

本轮同时检查原生目录选择能力：BSK upload帮助只有可重复--file参数，未提供目录参数；Computer Use node_repl初始化返回“failed to write kernel assets: 系统找不到指定的路径。 (os error 3)”。js_reset后再次初始化仍相同错误，未取得窗口或执行Windows输入；拥有BSK vgru会话停止。原生文件夹选择仍未完成，不把工具初始化失败当作业务缺陷，也不通过自建Windows自动化绕过。仍可推进其他功能和验收，整体目标保持未完成。

2026-10-11 未启用文档存储的界面说明：生产CustomerDocuments在实际documentList.storageAvailable=false时显示共享Alert，中英文说明存储未启用、上传暂不可用、联系管理员启用。数据尚未返回时不提前显示，正常启用时不显示；仍沿用原上传权限判断，不因提示放开操作。此修复来自上一轮真实本地缺配置时只有禁用输入而无原因的观察。格式检查与完整生产构建/类型检查通过，1256源文件期间无变化；已切换.next-document-storage-notice-20261011，BUILD_ID Lbg9kqFidgY1qbMiP8jm9，监督75668。无数据库迁移、角色修改或新增环境变量。本轮未关闭已启用工作区的存储来制造缺配置分支，提示本身尚无浏览器缺配置验收，不能据构建代替界面证据。

2026-10-11 真实登录页面上传/下载/删除补证：腾讯BSK sjtl使用已有登录，在独立 OKKI Test 的精确拥有客户文档页原生选择43字节文本并提交。实际工作数据库仅新增1条READY/MANUAL文档、version1及1条上传审计；磁盘内容、byteSize及SHA256与拥有输入一致，见.scratch/live-document-upload-result.json。重新加载页面再打开文档页，原文件仍在，见live-document-upload-browser-result.json。原生download取得43字节text/plain，实际下载文件逐字节与输入一致；点击删除及确认后，实际SQL状态DELETED，原存储路径已不存在。

本次浏览器连接正式本地服务及独立数据库，不是内存组件夹具。随后按拥有文档ID清理测试文档和上传/删除审计、按拥有客户/联系人ID清理测试数据，拥有输入及下载文件删除，会话停止failed=[]。清理证据live-document-upload-cleanup.json；2026-10-11T12:16:43.510Z六类业务数据均0，API健康、Agent就绪、登录200、外部邮件关闭、独立工作流历史为空。此补齐当前登录所有者单文件上传/重载/下载/删除链路；文件夹原生选择、普通成员浏览器撤权、源站完整布局和提交阶段服务崩溃仍待验证，整体1:1未完成。

2026-10-11 真实本地页面发现并修复存储配置缺口：腾讯BSK zcue使用已有登录进入独立 OKKI Test，精确拥有测试客户的文档页在根目录仍禁用文件选择；检查实际documentList.storageAvailable依赖和根配置，确认CUSTOMER_DOCUMENT_STORAGE_DIR未配置。此前测试服务显式配置存储，不证明本地已有存储能力。本轮在根.env配置已有可选变量为F:/AIcrm/.pi-runtime/customer-documents-okki-test，创建独立私有目录，没有新变量合同、原存储迁移或角色变更。配置回执isolated-document-storage-configuration.json。停止监督101332及5个子进程后启动108048加载配置，前端构建不变。实际上传尚未执行，下一步必须重新在真实页面验收，不将配置写入等同于浏览器上传通过。测试客户/联系人按拥有ID精确删除、六类业务状态后续健康复验；BSK会话停止failed=[]，拥有文本文件已删除。

2026-10-11 停止/上传真实事务竞争补证：扩展随机拥有数据库用例，在两个生产 Serializable 事务首次获取客户生命周期 advisory lock 前分别设置测试屏障，确认双方已经到达屏障，再控制停止或上传先完成。停止先完成时上传拒绝、文档数量不增，最终状态 STOPPED；上传先完成时停止在真实主键冲突后重试并返回同一文档 COMMITTED 回执，文档数量仅增1。最终1项34断言通过、API完整类型检查及目标Biome通过，.scratch/customer-document-request-receipt-integration-result.json testPassed=true、cleanupVerified=true。本轮只更改测试与记录，无生产代码变化、无需重启。

首次屏障放在审计写入前，忽略生产流程已持有同客户生命周期锁，另一事务不能到达屏障，导致测试超时；该运行失败，不作为通过证据。待原拥有运行实际结束并执行清理后，将屏障移至取锁前，增加2秒屏障超时和finally释放，再执行最终用例。此次证据覆盖同客户停止/上传的两种先后竞争，不覆盖多进程崩溃、所有隔离级别或掉电持久性；此前“强制竞争屏障仍未完成”的记录仅为历史状态。整体客户/邮件1:1仍未完成。

2026-10-11 请求号上传恢复与停止流程已部署：前端持久保存 server:UUID 请求标识，发送 x-customer-upload-request；刷新检查通过服务端 GET 回执核对，而不是仅凭文档列表刷新清除。UNCONFIRMED 保持选择和提交锁定，COMMITTED 校验完整原回执并成功刷新后解锁。401/403、无效回执和刷新失败保留未决标识。旧客户端未决标识仍沿用旧检查流程，不冒充服务端请求号。

新增私海/公海 POST upload-receipt/:requestId/stop，重新检查当前客户读取、编辑、存续状态及目录权限。停止记录与上传回执竞争同一操作者请求号的审计主键：停止先提交则后续上传事务拒绝；上传先提交则停止返回原 COMMITTED 回执。目标客户、目录及私公海绑定不一致拒绝。复用现有审计结构，无数据库迁移和新增角色；必须保留上传与停止审计才能保持此保证。前端提供“停止此请求并重新选择”，只在服务端结果确认且刷新成功后清除相同未决标识。

本批验证：随机拥有 SQL 库 1 项25断言、真实密码登录/Nest/磁盘/TCP响应丢失与停止 HTTP 1 项40断言、前端恢复/持久标识/完整回执3项36断言、原控制器/HTTP回归5项32断言通过。两个随机测试库 cleanupVerified=true。真实 HTTP 提交8次，实际有效上传提交3次、文档/文件/上传审计各3份；停止审计另计。实际并行网络请求返回相同文档，但没有强制所有事务同时到达提交屏障，仍不能据此宣称所有竞争时序均已覆盖。

腾讯 BSK byxb 原生上传、取消、检查和停止操作验证生产组件：未确认检查保持输入禁用和完成次数0；点击停止后输入恢复，重新加载仍无未决锁。另一次无效 POST 回执通过服务端 COMMITTED 查询恢复。证据 .scratch/upload-request-recovery-browser-{committed,unconfirmed,stopped,stopped-reloaded}.json。浏览器使用 database=none 的独立内存夹具，证明交互和持久状态；真实数据库/事务保证由独立 SQL 与 HTTP 用例提供，不宣称这是完整真实数据库浏览器验收。会话停止 failed=[]，临时服务22594实际退出，拥有测试文件已删除。

最终构建 .next-upload-request-recovery-20261011，BUILD_ID AtjwMg9LbTYTCw4Bp6BGc，1256源文件期间无变化，API/应用类型检查通过，已切换本地监督进程101332。2026-10-11T12:06:46.730Z API健康、Agent就绪、登录页200，独立 OKKI Test 数据库六类业务数据均0，外部邮件关闭、独立工作流历史为空。现有业务数据库没有写入。强制事务竞争屏障、提交阶段服务崩溃对账、完整真实页面文档验收及整体客户/邮件1:1目标仍未完成。

以下为历史记录，未发布和未接入等状态以以上最新部署记录为准。

2026-10-11 服务端请求号回执与重传保护首批，尚未发布：新增customer-document-request-receipt，按userId和UUIDv4请求号生成SHA256审计ID，复用accessAudit主键唯一性，在同一Serializable事务中提交文档和含客户、根目录、私海/公海、类型及文档ID/名称/版本/实际目录的回执。缺少请求号继续原流程；有请求号的重复提交若触发审计主键冲突，文档/新目录事务回滚。未新增数据库结构或环境变量，回执持久性依赖保留原上传审计记录。

UploadService.requestReceipt先重新检查客户read/update、存续状态和目标目录，再查询当前操作者请求号；拒绝改用其他客户/目录/私公海，文档缺失、删除、名称/版本/目录变更均拒绝。不同成员同一UUID不共享回执。上传控制器接入可选x-customer-upload-request头，已确认回执在读multipart前返回原结果；事务已确认拒绝后先删除本次收到的新文件，再重新授权查找同请求原回执，不删除原已提交文件。新增私海/公海GET upload-receipt/:requestId，private,no-store。旧客户端无需请求号，原有异常恢复与拒绝清理回归保留。

真实随机拥有SQL用例1项20断言通过：单文件/嵌套公海目录回执、重复提交真实主键约束与回滚、原ID稳定、其他客户拒绝、其他成员隔离、无回执null、无效ID拒绝、重复目录不增目录/文档/审计、撤销编辑拒绝及原文档更新后拒绝。预期P2002日志对应已断言的主键冲突。真实密码登录/Nest/磁盘/TCP响应丢失测试扩展到37断言：用请求头上传，代理丢失返回后GET查询原ID，再次POST返回原ID；同时发起两次首次请求，两响应同ID，最终仅3次有效commit、3文档/上传审计/文件，HTTP请求6次。并发请求是实际网络，不证明所有竞争都已走到事务提交边界，强制双事务屏障及服务崩溃仍需继续。两个拥有库cleanupVerified=true。旧控制器/HTTP回归5项32断言通过，合计7项89断言；API完整类型及目标Biome通过。

根目录直接运行API单元测试未使用Nest实验装饰器配置而报descriptor错误，改回apps/api目录后正确执行；一次mock Request缺headers暴露新请求头读取位置，已兼容缺失头，不改权限规则。类型检查发现上批业务类型SQL用例可选ID数组类型，改为已生成ID切片并通过完整API类型；新增JSON回执用Zod解析，控制器单文件/目录返回值通过重载保持旧单文件调用类型。

本批没有构建、服务重启或部署。当前前端仍未发送请求号，也未用新GET恢复，因此不能将服务端代码通过当作本地用户已有完整幂等上传。下一步必须接入前端请求号持久恢复、区分旧未决记录、明确未提交状态和检查失败、浏览器实际验收，再发布完整版本。2026-10-11T11:53:19.795Z旧运行版健康，业务数据六类均0，外部邮件关闭、独立工作流为空，现有业务库和授权未改动。整体1:1目标保持未完成。
2026-10-11 上传成功回执严格校验已部署：生产上传组件不再仅凭任意字符串ID确认成功。单文件回执要求非空无边界空白ID、名称、正整数版本，名称与服务端一致按所选文件名trim比对；目录要求完整数量、唯一ID/相对路径、路径集合和文件名全部对应实际选择。无效回执抛错前已设置未确认状态，保留持久标识和选择/提交锁；不添加useEffect、不扩大权限、无迁移。新增生产customerDocumentUploadReceipt函数，更新浏览器fixture正常回执元数据。

两项回执及持久标识测试25断言通过，覆盖空/空白ID、无效版本、错名、缺失元数据、乱序完整目录、重复ID/路径、缺项和错路径；真实密码登录、SQL及TCP响应丢失回归25断言通过，直接将实际commit/commitFolder返回结果交给生产前端校验器，确认真实服务兼容。目标Biome通过，最终生产构建.next-upload-receipt-validation-v2-20261011，BUILD_ID oDABUD4195e8OIwQGTDDz，1254源文件期间无变化，类型检查通过。首次构建后发现服务端文件名trim规则，修正并重建最终版本，旧构建没有部署。

腾讯BSK gwan原生upload操作真实单文件、原生点击提交到独立组件夹具9674，刻意返回空ID；页面显示“上传结果未确认，请刷新文档”，两个文件输入及提交禁用、完成次数0。同源reload继续禁用且持久提示保留；原生点击检查后输入恢复、持久提示清除。证据 .scratch/upload-receipt-invalid-browser-{result,reloaded,cleared}.json；首份completedZero=false来自文字空格检测不足，reload回执用空白容忍正则确认0，不将false当作真实回调执行。此浏览器夹具database=none，检查为模拟回调，不证明真实数据库刷新；实际持久化兼容性由上述HTTP/SQL支持。session停止failed=[]，夹具进程Ctrl-C实际退出，拥有文本文件删除。

最终版已部署到独立监督进程105668；2026-10-11T11:43:43.211Z健康检查API正常、Agent就绪、六类业务数据均0、外部邮件关闭、独立工作流历史为空。此次修复确认结果校验，未实现服务端幂等重传，目录所有异常分支真实浏览器及完整OKKI跨角色仍需继续验收，整体目标未完成。
2026-10-11 真实TCP响应丢失补证：新增 `apps/api/test/customer-document-response-loss.integration.spec.ts`，只允许随机拥有55441数据库；真实BetterAuth密码登录、普通成员细粒度私海本人及公海独立read/update/download授权，Nest实际上传控制器、实际文件写入及实际Serializable提交。私海单文件和公海嵌套目录分别通过独立Node HTTP代理上传，代理只在上游返回201且完整响应结束后销毁下游socket，不将结果交给客户端。客户端请求结果丢失，数据库各保留一条READY，原始文件完整；重新授权receipt返回同一ID，实际list各一条，真实cookie下载HTTP200且内容正确。实际上传请求及commit均2次，文档及上传审计均2条，不发生后台重复提交。用例1项23断言通过，目标Biome通过；回执 `.scratch/customer-document-response-loss-integration-result.json` 确认拥有库删除核验通过，finally关闭Nest、杀停并等待代理实际退出、删除拥有临时文件和目录。

初始尝试在Bun兼容HTTP服务的Response上destroy，客户端仍收到200/null，故未作为TCP故障证据；改为实际Node代理切断连接才通过。首次下载路径误加/download导致404，核对生产@Get路由后修正测试为实际路径，未改变生产服务。该证据覆盖提交成功后响应连接丢失和随后查询/下载，不证明浏览器端完整恢复交互、幂等重传或多设备提交；本次没有新增服务端请求协议、生产改动、构建或服务重启。之前“真实TCP响应丢失未验证”的历史条目由本段更新，幂等重传仍缺，整体客户/邮件1:1目标保持未完成。

2026-10-11 部门范围补证：真实随机拥有SQL用例1项27断言通过，实际UploadService.authorize及拒绝commit验证客户读取与编辑范围交集。本部门编辑不能因部门树读取而上传下级客户；部门树编辑和主管部门编辑按当前范围允许，清空主管关系/撤销编辑/停用成员立即拒绝；公海必须独立授权；下载仍为独立动作。拒绝提交后文档/上传审计均0，拥有库删除核验通过。证据 `.scratch/customer-department-documents-integration-result.json` 和 `okki-customer-permission-matrix-2026-10-09.md` 最新段落。本次未执行实际文件写入、真实上传HTTP或普通成员浏览器，不替代这些验收；未修改生产代码或现有授权，无需部署。

客户文件上传权限复核：用户确定沿用客户编辑权限。CustomerDocuments使用company/customer_pool update，私有客户同时检查record update；CustomerDocumentUploadService authorize和commit重新检查read与update范围，不新增独立上传角色。

本轮修复上传结果不确定时直接重试：请求中止/连接异常、非成功响应或成功响应结构未确认后，当前上传组件锁定文件选择和再次提交，提供刷新文档检查入口；刷新成功后清空所选文件，需要用户检查文档后重新选择。查询refetch启用throwOnError，刷新失败保持锁定并显示错误。此为当前组件交互保护，不是持久化幂等上传协议，刷新页面或切换文件夹后状态恢复、服务进程崩溃日志和自动对账仍未完成，不能宣称重复上传全面解决。

应用TypeScript及两个组件Biome通过；文档权限、上传控制器及Nest multipart HTTP共12项/96断言通过。新交互尚未BSK验收；无真实邮箱发送、业务库迁移或部署。

腾讯BSK spkw生产上传组件隔离验收：实际文件选择、提交、取消；取消后提示上传中止，两个文件输入及上传按钮禁用，出现刷新检查入口。检查回调完成后选中文件清空、输入恢复、上传按钮仍因无文件而禁用。证据 .scratch/customer-upload-unconfirmed-spkw.txt及customer-upload-checked-spkw.txt。夹具onUploaded计数1表示检查回调执行，不表示上传事务成功；模拟HTTP服务database=none，没有真实SQL/provider。BSK stop failed=[]，服务38438停止。刷新检查失败分支、跨页面持久恢复和崩溃对账仍待验收/实现。

上传未确认状态持久化：新增customer-document-upload-pending，按userId/companyId/private-public/folderId生成localStorage键，只存客户端请求标识，不存文件内容。发送前保存拒绝覆盖既有标识；成功解析或401/403明确拒绝后按相同标识清除，异常继续保留。生产组件useSyncExternalStore订阅storage及本地事件，刷新/重挂载后未确认记录继续阻止文件选择和直接提交；检查文档成功后匹配清除，清除失败保持阻止。账号从父权限明确传入，夹具独立固定账号。存储单元1项/8断言覆盖账号、公海/私海、目录隔离、覆盖拒绝和不同请求不得清除；应用类型及五文件Biome通过。真实刷新浏览器尚未验收；本地标识不是服务端幂等请求，跨设备/多标签活跃上传与用户检查时机仍有边界，服务崩溃磁盘对账仍缺。

前轮Computer Use原生目录选择：BSK点击后Windows工具识别到隔离Chrome窗口，但get_window_state被工具停止，原因是无法足够可靠确认当前浏览器URL以执行策略。未继续控制或换工具绕过；BSK xeqx停止failed=[]，服务99938停止。原生目录选择继续未验收，不宣称folder上传完整通过。

腾讯BSK azin持久恢复验收：真实生产上传组件选择单文件、提交、取消、同源重新加载；选中文件清空但两输入/上传仍禁用、检查结果按钮出现，说明localStorage未决状态保留。检查回调后再加载，两输入恢复、未决入口消失。证据 .scratch/customer-upload-persisted-azin.txt及persisted-cleared-azin.txt。增加非上传中的未确认说明，刷新后可解释禁用原因；说明新增在验收后，静态类型/Biome通过，文字未单独BSK重验。夹具database=none，检查回调不证明真实DB结果；原生目录选择/跨标签活跃提交/崩溃对账仍未覆盖。session stop failed=[]，服务95455停止。

跨标签活跃请求保护首批：上传mutation和刷新检查使用同一pendingKey的Web Locks ifAvailable互斥，锁由浏览器在操作结束释放；锁不可用明确提示另一个标签正在处理，不执行上传/检查清除。检查错误保留未决记录并显示实际原因。无navigator.locks环境保留原持久标识保护，不宣称该环境具有原子跨标签互斥；服务端幂等与崩溃对账仍缺。应用类型/Biome通过，真实跨标签竞争与不支持环境仍待验收。

腾讯BSK shhs双标签验收：同一会话两个同源标签，第一标签选择真实单文件并提交10秒延迟夹具，第二标签收到storage事件后禁用文件选择及上传。第二标签点击检查显示“另一个标签正在处理上传，请稍后检查”，完成次数保持0，未决记录及禁用状态保留。证据.scratch/customer-upload-cross-tab-shhs.txt；上传结束后的两标签状态另存customer-upload-cross-tab-released-shhs.txt。夹具未连接数据库，不能证明实际文档事务或不支持Web Locks的环境。存储单元1项/8断言及应用类型检查通过；会话停止、隔离服务停止。

上传中断恢复基础：缓冲与流式写入统一先创建 UUID.partial 文件，完成 write/sync/close 后同目录 rename 为正式 UUID 文件。未完成流不暴露为正式存储键，便于后续区分进程中断残留；取消、超限及源异常清理 partial。新增实际磁盘分段流测试，验证写入中仅有 partial、正式读取拒绝、完成后键一致且内容摘要正确。相关存储、multipart、目录与控制器测试 15 项/77 断言通过。尚未实现崩溃残留自动清理、跨进程上传日志及服务端请求幂等；不扫描或删除现有未知文件，未重启业务服务或迁移数据库。

进程强制终止验收：新增 customer-document-upload-crash.spec.ts，独立 Bun 子进程调用生产流式存储方法；确认磁盘已有 7 字节后 SIGKILL，等待实际退出，再检查只剩 UUID.partial、字节为 partial、对应正式键读取拒绝。1 项/6 断言通过，临时目录和子进程均清理。该证据覆盖写入阶段进程崩溃，不覆盖 rename 后数据库提交阶段、掉电持久性或自动恢复；自动对账仍未完成。未接触业务文件和数据库。

崩溃残留检测：恢复服务增加独立 staging inspection，最多每小时检查一次、每轮最多读取 1000 个目录项；仅识别严格 UUIDv4.partial 普通文件，报告超过 24 小时未更新的数量及扫描截断状态，不记录文件名/内容，不删除文件。文件扫描错误单独捕获，不阻断已有删除恢复。实际磁盘测试覆盖陈旧/活跃/正式/无关文件区分、扫描边界、全部内容保留、参数拒绝和目录尚未创建；与恢复生命周期、上传崩溃共 3 项/18 断言通过，API 类型检查通过。超过 1000 项时仅报告截断，不宣称完整库存；自动删除仍需可靠上传日志/活跃归属和提交对账，正式 UUID 孤立文件仍未检查。未启动或重启业务服务。

残留检测扫描覆盖修正：新增分页 async generator，保留目录迭代游标，每个恢复 tick 至多处理1000项，跨 tick继续扫描至目录末尾后记录总 scanned/staleCount；完成后才进入一小时扫描间隔。不再每小时重复仅检查目录开头。目录原始写入/移除在扫描过程中仍有普通文件系统枚举一致性边界，不宣称数据库快照。现有单批函数继续通过 generator首批+return保证关闭；服务完成、根变化或shutdown关闭迭代器。实际磁盘测试 batch=1遍历4文件，最终累计4/陈旧1；显式中断return后再next终止，全部内容保留。相关2项/16断言通过；API类型通过。仍只检测，不自动删除，也不覆盖正式UUID孤立文件或服务端上传幂等。未重启业务服务。

正式文件引用对账首批：分页扫描同时识别UUID正式普通文件；只对超过24小时未修改的文件，每批最多1000 keys查询 customerDocument.storageKey。累积 unreferencedCount，与临时陈旧数量在扫描结束时记录；任何状态的DB引用都保留，不把DELETED/PENDING/DELETING误认为没有记录，不删除无引用文件。数据库查询失败不产出完整结论、不清理文件；扫描排除刚创建文件。新真实SQL/磁盘隔离测试创建四状态引用、一个旧无引用、一个新正式文件、一个partial，分页2验证最终7/陈旧1/无引用1、内容全部保留、数据库异常保留；1项/12断言通过，日志customer-document-reconciliation-sql.log，DB记录回滚0、磁盘临时目录删除。已有扫描/恢复2项16断言，API类型通过。初次DELETED fixture缺deletedAt被DB约束拒绝后按合法状态修正，未改约束。仍未自动删除/重新提交未知事务，没有服务端上传请求幂等；业务服务未启动或重启。

反向存储对账：CustomerDocumentsService.inspectReadyStorage 每批100 READY记录按ID游标检查UUID文件为普通文件、非symlink、canonical路径及byteSize；ENOENT归缺失，其余大小/类型异常归invalid，其他IO错误传播。计入异常前重新确认同ID/storageKey/version仍READY，避免正在删除的版本被直接计数。恢复服务分批继续，整轮结束进入小时间隔；只记录数量，无状态更新或自动删除。SQL以明确fixture ID游标检查完整/缺失/错误大小3个READY，精确结果scanned3/missing1/invalid1，并确认3条READY状态保留；此前孤立/partial/所有引用状态/数据库故障分支仍包含，整体1项14断言通过，日志customer-document-bidirectional-sql.log。存储/扫描/生命周期单元及API类型通过。只验证文件元数据，不能检测同大小内容替换（下载已有hash验证）；并发删除复查及大型反向分页尚未专门时序验收。业务运行实例未更新，自动恢复/幂等仍未完成。

2026-10-10 文件发布后进程终止对账验收：独立Bun进程调用实际writeCustomerDocumentStream，将published fixture完成写入/rename为正式UUID文件，stdout返回正式storageKey后保持进程；父测试SIGKILL并等待真实退出。隔离SQL确认该key无CustomerDocument引用，将仅本次临时文件mtime设旧后调用实际staging分页扫描及CustomerDocumentsService.countUnreferencedStorage，结果scanned1/stale0/unreferenced1，文件列表及完整内容均保留。与既有引用状态/双向检查合计2项20断言，Biome及API类型通过，finally清理文件/临时目录与子进程。此覆盖存储发布后、无文档提交的崩溃遗留识别；不证明完整HTTP上传事务中断、自动补建记录、掉电持久性或部署自动恢复。

2026-10-10 发布后未提交事务实际终止补证：加强上一用例，父进程创建隔离客户，子进程使用独立Prisma连接、真实db.$transaction及persistUploadedCustomerDocument，完成正式文件写入并在事务内插入READY文档后发出屏障信号，事务尚未返回。父进程SIGKILL并等待退出；真实SQL无该storageKey文档，对账unreferenced1且文件完整保留。两项20断言、Biome及API类型通过；finally删除隔离客户、临时文件与目录。与上一版仅存储发布相比，本次证明事务未提交时进程终止的持久化回滚与遗留文件识别。仍不是完整已认证HTTP上传中断，也没有证明提交成功但响应丢失后的浏览器恢复、掉电或业务部署。

2026-10-10 已提交后进程终止的回执恢复补证：将发布崩溃用例参数化为未提交/已提交两种屏障。已提交分支独立子进程完成真实Prisma事务及READY文档持久化后发出信号，再被SIGKILL；父进程真实SQL记录1条，实际findCommittedCustomerDocumentUpload按全部元数据核验并返回原id/name/version，重复查询同一回执。旧文件对账unreferenced0，内容完整；未提交分支回执null/记录0/unreferenced1继续通过。合计3项29断言、Biome及API类型通过，finally显式删除本次文档/客户并清理文件、目录、进程。此证明提交前后崩溃的存储/持久化分界与实际回执查找，不表示完整HTTP响应丢失、浏览器幂等重试或业务部署已验证。

2026-10-10 上传回执恢复重新授权：CustomerDocumentUploadService.receipt原先直接按元数据查记录，folderReceipt事务也未重新检查目标权限。现两者在Serializable事务内requireTarget，联合当前读取/编辑范围及目录归属；新增publicPool参数并由控制器两个恢复入口传递，公海恢复继续使用公海独立read/update授权。拒绝回执不会删除已提交文件，控制器未知结果分支仍保留存储。真实隔离SQL：有权时单文件原回执返回；仅保留update而撤回read后单文件和文件夹回执均403，READY文档保持；标签/分组隐私测试共2项17断言通过。控制器/HTTP既有恢复、未知结果保留及拒绝清理5项32断言通过，修改生产文件Biome和API类型检查通过。本次尚未证明已授权公海回执完整路径或实际已认证HTTP响应丢失；业务库未迁移或部署。

2026-10-10 公海上传回执真实SQL：新增公海客户及完整入池时间夹具，实际UploadService.commit单文件、commitFolder嵌套folder/nested目录。publicPool=true的receipt及folderReceipt返回原记录，文件夹回执重复相同；默认私有入口均404，只有私有客户权限的sales公海回执均403。最终READY文档2条、上传审计2条，回执查找不增记录或审计。新增及前述撤权/隐私合计3项26断言、API类型通过。初次fixture缺少入池时间违反已有状态约束，补齐后通过；finally清理全部本次文档、子/父目录、审计和客户。此补证上批公海参数与实际服务行为，不是完整已认证HTTP响应丢失或生产部署验收。

2026-10-10 真实密码登录HTTP提交结果不明确恢复：在既有隔离BetterAuth/Nest/SQL用例中仅代理实际UploadService.commit/commitFolder，真实提交完成后注入普通错误，保留真实authorize/receipt/folderReceipt服务及数据库事务。私有单文件和公海嵌套文件夹两次各一次故障后，实际控制器经最新重新授权回执恢复返回201，现有SQL元数据、原始磁盘内容与下载验证继续通过；未登录/撤权/跨范围等原场景仍通过。真实登录用例1项121断言、API类型检查通过，finally关闭测试HTTP应用并清理文档/目录/账户/session/角色策略及临时磁盘。此覆盖已认证HTTP请求内的提交完成后异常，不是TCP响应真正丢失或浏览器重传幂等；生产环境未部署。


