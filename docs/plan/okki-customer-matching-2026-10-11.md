# 客户匹配度配置对照与实施

2026-10-11 04:45:28 发布后健康确认：API健康、Agent就绪、登录页200，独立工作库客户、联系人、邮件和任务仍为0，外部邮件关闭，工作流历史为空。错误通知修复构建BUILD_ID为fKh-urEkt_NZ8bdECtks4，新运行Agent99060、API120616、前端112452。上一记录的04:44为发布准备时间，实际监督进程启动为04:45:03。

2026-10-11 04:44 判重错误通知修复新版.next-customer-settings-r2-20261011前端构建退出0，已更新独立运行清单，校验拥有监督进程后切换服务，新监督进程104948。实际连接组件浏览器验收及前端类型检查均通过，正式运行健康检查继续核对。另完成OKKI主动客户查重的只读差异盘点，见okki-customer-duplicate-search-2026-10-11.md；现有根域名合并弹窗不等于独立全公司多字段查重搜索，整体范围仍未完成。

2026-10-11 04:42 实际判重连接组件的浏览器验收通过：新增customer-duplicate-connected.browser.tsx及内存tRPC服务器，使用生产CustomerDuplicateRuleSettings、useAccess、查询/保存Provider及共享表单，不连接数据库。腾讯BSK拥有会话tmuq原生点击编辑、模拟外部版本变化、保存，确认冲突提示刷新后仍显示且saved=0；重新编辑保存携带新版本，saved=1/version=2；撤销管理权限并重新读取后编辑和保存入口消失，saved仍为1。证据.scratch/customer-duplicate-connected-browser-result.json。

首次脚本在异步配置刷新尚未完成时寻找编辑按钮失败；改为有界等待真实DOM按钮后重新启动拥有的内存服务完整复验通过，未改变生产逻辑。浏览器会话停止failed=[]，拥有服务器91461已中断，检查器4605退出0。此证明实际组件与接口契约交互，不能替代独立工作库已登录页面或真实角色授权（后者由36断言HTTP套件覆盖）。错误通知修复仍未发布。

2026-10-11 04:40 客户设置导航新版构建退出0，目录.next-customer-settings-20261011，BUILD_ID为5av8oHBCEJIHnDOKMFXNe，已切换运行清单并通过拥有监督进程身份校验重启服务。监督进程65748，Agent96168、API3940、前端110448；04:40:00健康检查确认API健康、Agent就绪、登录页200，独立工作数据仍为空且外部邮件关闭。真实登录后的导航渲染与配置保存仍待验收。

另外判重页面源码补充保存失败的独立toast通知：先通知错误，再重新读取配置，避免规则版本刷新导致表单按key重建后局部错误提示消失。原表单错误和事务检查保留，未增加写入或权限；该补充发生在上述构建之后，尚未发布。聚焦Biome检查通过，前端类型检查正在运行。

2026-10-11 04:39 判重HTTP补验禁用账号：保持真实登录cookie及管理授权，实际设置测试用户disabledAt后读取与保存均403，审计数保持1；恢复账号后读取200。完整HTTP套件现在36次断言通过，随机数据库清理验证通过，未改变工作库账号。客户设置导航发布构建运行于.next-customer-settings-20261011，日志.scratch/next-customer-settings-20261011-app-build.log已显示编译成功，后续类型及构建结果仍需确认；当前运行版本尚未切换。

2026-10-11 04:38 重新只读对照OKKI客户设置导航：腾讯BSK拥有会话vrud从工作台客户菜单进入客户设置，实际可见主标签依次为移入公海规则、分组设置、标签管理、客户来源、匹配度设置、客户导入，默认显示移入公海规则。仅导航和读取公开DOM显示标签，未保存、更改或复制业务记录；会话停止failed=[]。

本地CustomerSettings源码已将这六个现有入口按观察顺序排列，来源和公海标签文字对齐，具有settings读取权限时默认显示移入公海规则；其他已实现配置入口保留在后面，原权限条件和内容组件保留。本批尚未重新构建发布，真实登录页面仍待验收，不能声称完整导航或功能1:1已完成。

2026-10-11 04:36 正式索引迁移后的分组导入回归通过51次断言，临时数据库清理验证通过。首次运行暴露旧Existing fixture场景依赖全局域名唯一索引、目标默认仍为线索；已将该拒绝场景明确设置customerType=CUSTOMER，验证已建档判重规则而非废弃唯一约束，没有改变生产执行逻辑。其他跨批分组、权限变化、事务回滚、黑名单与标签场景保持原测试。证据为.scratch/customer-grouping-formal-index-regression.log及.scratch/customer-import-grouping-integration-result.json。

2026-10-11 04:35 权限映射修复已加载到本地API。经拥有的监督进程身份检查重启，监督进程65220，Agent76376、API65640、前端47348；04:35:20运行检查确认API健康、Agent就绪、登录页200、工作数据仍为空、外部邮件关闭。腾讯BSK拥有会话oaaa只读打开/okki-test/companies/settings后跳转/sign-in，快照确认登录页，未填凭据、未读取cookie；会话停止failed=[]。已请求用户在同一Chrome登录，实际页面保存继续列为待验收，不以32次HTTP断言替代。

2026-10-11 04:33 判重实际HTTP验收新增customer-duplicate-http.integration.spec.ts，在55441随机一次性数据库中使用真实Better Auth密码登录与cookie调用新Nest/tRPC路由。32次断言通过：未登录读取/保存401，只读角色读取200保存403，管理角色非法结构400、保存200、陈旧版本409、相同配置不重复审计；撤销管理权限后旧会话保存403但读取200，撤销读取后403，退出后旧会话401，临时身份、账号及会话清理验证通过，数据库由拥有的runner删除并验证不存在。

HTTP验收发现并修复AccessService.requestContext中缺少customerDuplicate到settings资源的映射，避免有settings管理权的成员被误按未知资源拒绝。最初测试沿用随机schema隔离，但判重SQL采用未限定schema的表读取，因此测试已改为整个一次性数据库的public schema，符合部署行为；未修改工作数据库中的用户或配置。该权限映射修复尚未重启到运行API。新测试和修改服务通过Biome检查，API类型检查通过。

2026-10-11 04:31 本地发布完成：前端next build --webpack退出0，构建目录.next-customer-duplicate-20261011，BUILD_ID为VRb7Do4JKXIO0JeE8zrsN。更新独立运行清单后，通过拥有的监督进程身份校验停止旧服务，再以start-ingcho-local.mjs --agent-built启动；隔离Agent编译成功，监督进程100396启动Agent90836、API117116、前端93156。04:31:45运行检查确认API健康、Agent就绪、登录页200，独立工作库客户、联系人、邮件、任务仍为0，工作流历史为空，外部邮件关闭。

实际运行新接口/api/trpc/customerDuplicate.settings的未登录请求返回401和UNAUTHORIZED，证明接口已加载并阻止未登录访问。最初误用/trpc路径得到404，随后依据TrpcModule的实际basePath更正；404不作为接口验收证据。登录后的只读/管理权限HTTP场景及真实页面保存仍待验证，不能由此推断跨角色行为全部完成。

2026-10-11 04:31 本地发布准备进行中：前端在独立目录.next-customer-duplicate-20261011运行next build --webpack，输出保存为.scratch/next-customer-duplicate-20261011-app-build.log。已执行prepare-isolated-agent.mjs --refresh刷新拥有的Agent源码副本，未复制工作流历史。运行服务仍使用旧构建，本次尚未停止或切换；构建结果须在后续继续核对实际进程和日志，不得仅凭目录存在视为通过。

2026-10-11 04:29 正式索引迁移已部署到独立OKKI Test工作数据库。专用rehearse-isolated-customer-identity-index-migration.mjs先校验根环境、运行清单、独立数据库命名和唯一待执行迁移，创建带SHA-256的自定义备份并恢复到随机拥有的临时数据库；迁移后142张原有表的行数与内容哈希保持一致、没有新增表、Prisma结构差异为0，临时数据库清理验证通过，源库在演练阶段未修改。

deploy-isolated-customer-identity-index-migration.mjs复核备份、迁移和schema摘要，以及判重回归与清理证据后应用唯一待执行迁移20261012190000_customer_duplicate_identity_indexes。部署退出码0，结构差异退出码0，142张表数据保持一致，判重设置仍为空。证据为.scratch/customer-identity-index-rehearsal-result.json及.scratch/customer-identity-index-migration-deployment.json。原业务库未写入；服务尚未重启、配置接口尚未在运行服务中启用，仍待构建发布和实际HTTP/浏览器验收。

2026-10-11 04:28 判重设置接入源码：新增CustomerDuplicateSettingsRouter并在CompaniesModule注册服务和路由，提供经过AuthMiddleware的customerDuplicate.settings/save，复用服务的当前成员权限、版本比较和审计事务。客户配置页新增判重设置Tab，连接真实查询和保存mutation；页面精确检查settings read/manage的all范围，系统owner/admin沿用现有后端规则，权限快照变化时重建页面，失败后重新读取配置。未扩大权限或修改业务数据。

生成客户端现在包含32个路由、377个过程。API和前端类型检查通过；隔离库判重服务与执行链回归通过194次断言并验证临时数据库清理，额外客户分类回归28次断言通过。上述回归不等同于新页面的真实登录浏览器验收或HTTP路由权限验收；正式索引迁移、服务构建发布及新页面端到端验收仍待执行。

2026-10-11 04:26 补充验收：Company.domain 与 Contact.email 的 Prisma 唯一约束已改为普通索引，新增正式迁移 20261012190000_customer_duplicate_identity_indexes，并重新生成客户端。迁移只替换索引；工作数据库尚未应用此迁移，运行中的服务也尚未发布本批源码。设置组件仍未接入正式菜单和路由，不能标为整体完成。

应用正式索引迁移的独立临时数据库通过判重核心194次断言、文件导入54次、公共池导入49次和编号104次断言，各数据库清理均已验证。编号回滚场景将目标明确设置为已建档客户，验证注册客户判重策略回滚，而不再依赖已移除的全局邮箱唯一约束。生成客户端后数据库包、API、前端和Agent类型检查通过。04:26独立工作环境复查确认OKKI Test工作区及独立数据库，客户、联系人、邮件、任务均为0，API健康、Agent就绪、登录页200，外部邮件关闭，独立工作流历史为空；原业务数据库未写入。

目标保持客户与邮件整体 OKKI 1:1，不将本文件中的单项基础设施作为整体完成证明。

腾讯 BSK acwi 使用已有登录，只读进入客户设置的匹配度设置。实际有国家地区、客户类型、主营产品、客户规模四个分区，各有调整匹配值入口，当前均无数据。逐一打开表单后取消，没有点击确定、清空、保存或修改源站配置。四个表单都是带搜索、分类树、已选数量的多选；未观察到数字权重、评分公式或匹配结果计算说明。客户规模公开选项为少于59人、60-149人、150-499人、500-999人、1000-4999人、5000人以上；此文字不用于推断未说明的边界规则。国家地区按洲组织，客户类型有固定分类，产品为分类树。专属会话已停止，failed=[]；没有复制客户或邮件内容。

当前源码尚无匹配度配置执行链。本批增加 CustomerMatchingSettings，按 COUNTRY、CUSTOMER_TYPE、PRODUCT、COMPANY_SIZE 独立存储选项键、版本、操作者快照和更新时间，新增 20261012120000_customer_matching_settings 迁移及关系元数据。输入严格限制选项长度、数量、重复和控制字符；这些上限属于本项目实现选择，不声称来自 OKKI。空数组表示清空该维度，未创建配置读作空数组及版本0。

CustomerMatchingService 沿用现有客户设置的企业成员、系统角色与 settings read/manage 检查，并使用 Serializable 事务、版本比较和操作审计；没有新增或迁移真实角色。相同集合保存保持原版本，选项排序不改变集合含义。源码已将CustomerMatchingRouter与服务注册到CompaniesModule，新增customerMatching.settings/catalog/save并生成客户端类型；运行中的API尚未重启，因此尚未上线这些接口。部署仍须先完成目录及迁移检查。

新增分类目录：国家复用已有国家地区数据，匹配度分类将南北美合并为AMERICAS，并将AQ单列ANTARCTICA；不改变客户列表既有洲过滤。客户类型采用只读观察的18个分类，客户规模保留源站6个显示标签及独立键，不推断人数边界。国家、客户类型、客户规模保存时拒绝目录外的键。catalog服务使用与read相同的企业成员及settings read权限检查。国家目录尚未逐项核对源站，产品目录尚未接入，不能声称完整目录一致；产品输入目前仍仅作字符串格式校验。

BSK rjnk进一步只读打开主营产品，并点击农业节点的展开箭头；确认这是农业、食品及饮料、服装等公共行业分类树。可见根中存在重复的汽车、摩托车，以及矿物和冶金、仪器仪表，禁止仅按显示名去重。农业下可见谷物、新鲜水果、坚果和果仁、豆类等子分类；没有取得完整分类树或稳定源键，不能用本项目企业产品分类替代。仅检查DOM显示文本、缩进及属性，未访问内部接口或框架状态；未选择选项，最后取消并停止会话，failed=[]。页面及接口接入仍待实施。

真实服务隔离测试通过1项、33次断言，API类型检查通过。随机独立schema内验证只读成员拒绝保存、首次保存、同集合不增版本及审计、陈旧版本冲突、两个实际数据库连接并发保存只有一个成功、清空一个维度不影响其他维度、审计约束失败同时回滚配置、撤销管理权后立即拒绝保存、撤销读取权后配置与目录立即拒绝、禁用成员后配置与目录拒绝、洲分类核对，以及三类目录非法键拒绝。结束后删除测试schema并检查不存在；没有改动业务角色或配置。对应命令为 node .scratch/customer-matching-check.mjs --service。

隔离55441数据库在随机事务schema执行真实迁移，验证四个维度、清空国家不影响另外三维度，非法维度、非正版本、空白/控制字符操作者、空选项、NULL选项及超量选项均被数据库约束拒绝；事务回滚后schema不存在。迁移测试与全模型关系元数据测试均通过，Prisma客户端已生成，新增服务通过API类型检查与格式检查。没有修改业务数据库或隔离public表。

新增CustomerMatchingSettings页面源码，使用权限包装、四个分区、调整弹窗、已选数量、清空、移除、取消、版本保存与失败后重新读取。共享CustomerMatchingTreePicker支持层级展开、搜索保留祖先路径和独立节点键，未使用useEffect或组件className覆写。页面尚未加入客户设置Tab或构建发布。产品选项尚缺时禁用调整入口；这只是实施过程，不能作为产品匹配度完成证明。

腾讯BSK nzsr在127.0.0.1:4256独立fixture实际点击两个同名根，观察到first/second两个键同时保留；搜索rice展示稻米及祖先，选择后保留second-child；锁定后搜索、展开与复选全部禁用，选择保持。没有调用业务接口。会话已停止failed=[]，fixture通过/shutdown退出并确认进程句柄完成。API、应用和共享UI类型检查通过；共享UI使用独立已有Biome格式配置，避免将根配置忽略文件误称已格式检查。

BSK wnsy使用真实CustomerMatchingSettings组件与独立mock tRPC服务做页面验收。选择CN后取消，fixture记录保存请求0、国家版本0及空值；确认保存后请求1、版本1、CN，并实际显示中国。弹窗仍持有版本1时，将独立fixture国家改成DE/版本2，再确认，页面显示409冲突，服务器保留DE/版本2，没有被旧CN覆盖。撤销管理权并刷新权限后四个调整入口均禁用；撤销读取权后整块配置与已有值从页面移除，只显示权限提示。此证据只证明页面对模拟API的行为，不替代真实Cookie、数据库及跨角色验收。

冲突错误新增明确的重新加载操作：读取最新配置后关闭旧草稿弹窗。重建fixture后再用版本0草稿对DE/版本1制造冲突，实际点击重新加载后显示德国；再次打开后清空并确认，国家变为空值/版本2，其余三个维度保持版本0。两个fixture进程均通过/shutdown退出并验证句柄完成，wnsy停止failed=[]。页面与fixture变更再次通过应用类型检查。

hdzi源站产品表单仍进行只读逐项展开，检查点位于.scratch/okki-matching-product-tree-observed.json，当前仍有未展开项，不能视为完整目录。采集脚本每十次保存DOM显示标签、层级及展开状态，不读取框架状态或内部接口；仅点击展开控件。generate-okki-matching-products.mjs要求全部节点已展开才输出目录，保留重复标签并按父级、标签与同级序号生成本地快照键；这些键不是已观察到的源站ID。完成后还须取消表单、停止会话并验证清理。

真实HTTP验收新增customer-matching-http.integration.spec.ts，通过1项、37次断言，新增测试与权限映射通过API类型检查。使用项目Better Auth实际密码登录、实际Nest/tRPC路由、AuthMiddleware、DomainErrorMiddleware、AccessService及scopedDatabase，不伪造session或认证中间件。国家配置及权限规则存储在55441随机matching_http schema；公共认证表仅建立两个本轮随机账号及凭据，登录产生的session/member/accessMember在finally逐项删除并计数验证0，schema也删除验证0。未修改既有用户、角色或全局策略。命令为node .scratch/customer-matching-check.mjs --http。

HTTP验证覆盖无Cookie三个入口401、两账号登录、只读账号读设置及目录200但保存403、非法键/维度/版本/额外字段400、持久化保存200及操作者快照、旧版本409、相同集合不增加审计、撤销manage后旧Cookie保存403而读取仍200、撤销read后旧Cookie两个读入口403、实际sign-out后旧Cookie三个入口401。测试在普通成员仅有settings权限的情况下执行，因此发现并修正AccessService.requestContext的新alias映射缺口：customerMatching必须映射settings，否则未知alias的mutation会误要求company update。当前仍未部署业务运行环境；真实业务角色与源站角色映射尚未验证。登录用法同时核对[Better Auth官方说明](https://better-auth.com/docs/basic-usage)，没有修改项目认证配置。

后续必须完成产品目录、页面发布、迁移部署、运行环境完整页面与真实业务角色交集，再根据可验证的口径接入Agent。当前不能只增加菜单或把四个空配置当作匹配结果；Agent的计算规则、旧结果更新及完整OKKI行为仍未验证。本轮匹配度功能未完成，整体目标保持active。

本轮恢复确认Docker引擎及预览数据库可用，API健康检查database=up，3200登录页和工作区返回200。继续核对国家目录的完整只读展开检查点：278节点、250叶节点、28分类节点，保留洲/次区域/地区路径及源显示标签，禁止分类节点写入国家配置。新增customer-matching-countries.json与可重复生成脚本；ISO地区映射为本项目键，科索沃使用CLDR的XK而非声称正式ISO分配或源站ID。页面移除重复硬编码洲节点，直接使用完整目录。

源站zhongguo及CN搜索可见中国路径，zg未见相同结果，因此去掉未验证的拼音首字母匹配，仅保留全拼与地区别名。服务测试更新为39次断言通过，真实登录Cookie HTTP测试37次断言通过，API类型检查通过。产品检查点6479节点仍有51未展开，仍不接入部分目录或声称完成；国家父节点批量勾选行为与完整匹配计算仍未验证。业务迁移与页面发布尚未执行，整体目标保持active。
国家目录结构测试新增逐项无环、父键存在、所有叶节点可保存及分类不可保存检查，并比较基础248地区与源站250地区完整集合，差异为TW及XK，无基础地区遗漏。由此发现TW缺少代码/英文搜索词，已修复并验证TW、Taiwan别名。XK映射核对Unicode LDML官方规范：https://www.unicode.org/reports/tr35/。国家目录测试通过，不能替代源站父节点勾选或真实业务角色验证。产品hdzi已明确not_found，复用仍存活的jvtl先取消国家表单，再打开主营产品重新只读展开；原6479节点部分检查点保留，不将重采中的部分目录输出生产JSON。
BSK jcpx独立fixture验证国家层级：zhongguo展示亚洲/东亚及中国相关叶节点，TW精确展示中国台湾及祖先；选择CN后换搜索仍保留已选1，取消后保存调用0、国家版本0和值空。当前zhongguo会匹配中国台湾/香港/澳门的显示名全拼，与先前源站观察只显示中国的结果不同，搜索范围匹配仍需补证，不能声明1:1。fixture已POST /shutdown，进程58074退出0，jcpx停止failed=[]。产品jvtl重采到1826节点仍有58未展开，继续同会话展开。
追加国家搜索补证：vdqg源站逐项原生输入，zhongguo只展示亚洲/东亚/中国；taiwan展示中国台湾；xianggang展示中国香港；zhongguotaiwan及zhongguoxianggang无匹配；中国匹配四个中国前缀地区。CN/cn匹配中国，China/china、United States/united states、USA及zg均回到六洲折叠状态。无匹配时手动展开亚洲会展示五个次区域，因此保留完整树可手动浏览。全程已选0，最后取消。按已观察事实调整国家关键词为显示名、两字母代码及短地区名全拼，不再使用英文/三字母扩展关键词；TW/HK/MO全拼使用台湾/香港/澳门。共享选择器增加国家专用无匹配回完整折叠树行为。vdqg随后验证本地fixture四组搜索路径与源站相同，无匹配下展开亚洲也相同，取消后保存调用0；POST关闭fixture24640退出0，vdqg停止failed=[]。服务39次断言及目录结构测试通过，应用与共享UI类型检查通过。以上只证明本批已观察搜索样例，未证明全部地区别名与其他维度搜索规则一致。
父分类选择补证：kjjz仅操作未提交国家弹窗草稿，原生点击亚洲复选框，已选52且左侧亚洲分类及其已选地区消失；清空草稿后搜索CN并选择中国，已选1且左侧匹配节点消失。最后取消，没有点击确定或持久化源站配置，会话停止failed=[]。这补证分类连选只计叶地区及隐藏已选项行为，取代此前未验证项。
共享树新增可选的selectDescendants/hideSelected，仅国家开启；分类勾选加入完整后代叶键，选中叶及无剩余叶的祖先从树隐藏，移除后恢复，不写分类键。无匹配回完整树按原始匹配判断，避免已经选中的匹配项错误触发回退。已选列表使用共享滚动容器。首次fixture暴露旧CSS未生成max-h-48工具类，已重新构建共享样式；随后实际弹窗高度655、顶部96、已选区域max-height192px，移除按钮原生点击成功，不能将旧样式测试失败隐去。
nygi独立fixture实际连选亚洲52，移除中国后51并重新出现亚洲，搜索CN后重新勾选变52且左侧匹配项消失；测试服务确认保存1次、版本1、52地区键、分类键0。只保存独立fixture，没有业务或源站写入。POST关闭85107退出0，nygi停止failed=[]。国家批选功能仍待业务迁移/构建发布、完整角色与其他维度交互验收。
jjab追加客户类型及规模草稿观察：类型中文分销/销商/商/采购/咨询按包含文本匹配，全拼fenxiaoshang及fxs无匹配则显示全部18；选择分销商后左侧剩17、已选1，取消后四维配置仍暂无数据。规模选择少于59人后左侧剩5、已选1，取消未保存。规模少于/少/59/少于59人展示少于59人，但数字500/60/149/5000及完整60-149人、5000人以上、以上、人以上均显示全部6；暂不能解释范围名称的搜索字段，保留为未对齐差异，不编造特殊算法。
按类型补证移除全拼扩展关键词，类型/规模都开启无匹配回全部和隐藏已选；国家保持分类连选。弹窗源站测得宽656，增加共享Dialog matching尺寸及左右编辑布局，窄屏上下排列；已选列表保留滚动边界及暂无数据状态。jjab本地fixture实际宽656、两列各304，类型fenxiaoshang显示18，分销只显示1，选中后左侧消失且已选1，取消保存调用0。
独立fixture原先缺viewport meta导致手机内宽980，不能作为手机通过证据；补齐meta后iPhone14真实CSS viewport390、弹窗宽358/左16/右374、单列326、上下范围88.75至755.25，取消原生点击成功。会话退出failed=[]，两个fixture88305及90009均POST关闭并验证退出0。
产品rvro未提交草稿补证：点击服装父分类得到559叶产品，左侧服装消失、右侧559项，确定按钮未禁用；随后取消，四维配置仍暂无数据，rvro停止failed=[]。这证实原500项本地上限会错误阻止源站可用分类连选。上限改为共享20000项实现保护值，API/界面共用customer-matching-policy，未部署迁移SQL同步；20000是项目保护值，不声称OKKI限制，完整目录接入后仍需检查全部选择是否可保存。隔离DDL测试实际保存559个独立产品键并完整读回，20001项拒绝，测试schema回滚；服务39次断言通过。产品目录尚未完整时不再接受任意字符串产品键，API拒绝非空产品输入，避免接入前产生无目录关联的配置；清空仍允许。审计失败回滚测试改用有效客户类型键验证同样事务，不使用未验证产品占位值。尚未开放产品菜单或部署部分目录。
扩大上限及未就绪产品拒绝经真实HTTP测试38次断言通过，API类型检查通过。目录保护值并非源站规则，产品全集与真实发送/权限等整体剩余验收仍保留。
xiwu追加主营产品搜索只读补证：农业/nongye均展示7个路径节点，服装展示95，fuzhuang展示99，差异为束缚装备及其三层祖先，符合全拼包含匹配；衣服展示9，无匹配回54根。没有选择或保存，取消后四维暂无数据，xiwu停止failed=[]。产品生成器保留全拼并按完整前序层级标记selectable叶节点，所有维度页面准备使用后代叶连选、隐藏已选、无匹配回完整树。产品尚缺完整JSON时入口仍禁用。
采集增加每次搜索框为空及已选草稿0校验；生成要求54根、无未展开节点、无筛选/选择及有效层级，防止筛选树被当作完整目录。实际对当前6160节点且未展开39的检查点执行生成，预期拒绝且没有生产产品JSON输出。后续检查点仍在推进，不能视为完成。
源码将匹配度组件接入CustomerSettings匹配度页签，菜单沿用settings read、组件继续执行既有具体读取/管理权限，没有新增角色授权。应用类型检查通过；尚未迁移业务数据库、构建或发布，因此运行页面尚无此入口，不把菜单接入当作完整匹配功能证明。
部署预检新增只读事务检查并同时验证root环境地址、当前runtime profile与manifest一致。实际工作预览库137条迁移已应用、失败0、仅20261012120000_customer_matching_settings待应用，customerMatchingSettings不存在。没有执行部署或改工作数据。原通用部署脚本的旧演练证据不能直接证明本批新SQL，须使用当前SQL重新备份/恢复演练后再部署；产品目录仍待完成。
本批迁移专用演练已完成：新备份201702014字节，PGDMP头及SHA256验证；恢复到本轮随机crm_matching_rehearsal库，在该库使用安装的Prisma CLI应用唯一待迁移并做schema diff。原139张业务/认证/授权表逐表记录行数及对所有行JSON的排序MD5指纹，迁移前后无差异；只新增空customerMatchingSettings，schema diff为0。迁移SQL SHA256与本批演练记录关联，演练库按本轮确定名称删除并实际查pg_database确认不存在，备份保留在git忽略目录。源工作库只读预检仍137条、matching表不存在、唯一待迁移，脚本没有迁移工作数据。证据customer-matching-rehearsal-result.json及其唯一evidencePath，不能用本演练代替产品全集、当前构建、真实角色或上线页面验收。
匹配度保存拒绝新增即时权限刷新：UNAUTHORIZED/FORBIDDEN/NOT_FOUND同时失效access.me及匹配查询；409仍只刷新匹配查询、保留冲突草稿。只读时页面显示明确只读说明。BSK qblb独立fixture先读取manage=true，再选择CN；直接通过fixture服务器撤销manage，不调用前端撤权按钮或事先刷新缓存，随即点击旧页面确定。请求轨迹确认customerMatching.save在manage=false时实际发生，随后settings/catalog/access.me均重新读取false；页面旧弹窗退出，四个调整入口禁用并出现只读说明，成功保存调用0、版本0、值0。原服务测试继续提供真实数据库撤权依据，fixture不替代真实HTTP。qblb停止failed=[]，fixture12810 POST关闭且退出0，应用类型检查通过。
xqef补验读取权撤销：独立fixture先设置DE/版本1并由实际组件显示德国；在类型草稿选择分销商后通过服务器直接撤销read，旧页面实际save请求被拒绝，然后settings/catalog/access.me均在read=false重新查询。页面不再显示德国、四维配置卡片或调整入口，只显示权限提示；成功保存0、DE/版本1保持，类型未写入。没有使用前端撤权按钮提前清除缓存。xqef停止failed=[]，fixture68203 POST关闭且退出0，轨迹保存在customer-matching-read-revocation-browser.json。本证据覆盖页面与模拟API拒绝后的缓存隐藏，仍不声明已证明源站跨角色行为。
真实本地页面就绪检查：BSK qlat实际导航localhost:3200/ingcho/companies/settings，最终URL为/sign-in且有密码输入框；没有读取Cookie、会话存储或凭据，也没有用隔离账号代替真实业务成员。qlat已停止failed=[]。已请求用户在同一Chrome登录供后续真实页面验收；目录和代码工作仍可继续，因此整体保持active，不能将独立fixture通过当作业务页面已验收。
继续采集主营产品：原36839句柄终止成功，8299节点/31未展开，搜索空/选择0；接续同一jvtl会话23195，未重置表单。生成脚本新增存储总叶节点容量、父节点存在和已观察服装559叶节点一致性校验；不完整检查点执行生成仍被拒绝，未输出正式产品目录。Docker/数据库及本地登录页已重新验证正常，不能据此声明全部对照完成。
BSK ltxz 另窗补查客户规模搜索，逐项填写后等2秒再读可见树，排除即时响应时序：60/以上/500-999人/999/1000均六项；59/少于/少于59人/5/于仅第一项；人六项；9显示前五项、隐藏5000人以上。这证明普通显示标签包含查询并不等价，也推翻只允许第一项参与搜索的简单猜测。保存 settled/numeric 原生可见证据，不用猜测规则修改生产逻辑。全程选择0，原生取消后四维暂无数据，会话停止failed=[]。树组件构建同层节点改为局部数组追加，避免大目录反复复制同层数组，保持顺序和选择行为；UI类型检查通过。
产品采集23195已成功结束：8962节点/25未展开，80次原生展开；接续同一jvtl会话继续，未重新打开或覆盖完整目录。共享树格式检查通过。客户规模搜索差异仍保留，新增稳定等待后的观察不据此臆造服务器算法。
实际浏览器组件夹具修正CAS统计：冲突请求不计成功写入；已存在且集合无变化不增加版本。隔离4256接口连续初次CN保存、相同版本/集合保存、旧版本DE保存验证成功写入1、版本1、值CN、CONFLICT和请求3，未连接数据库；POST shutdown后73602退出0。App类型及夹具格式检查通过。此为验收工具准确性修复，不代替真实服务或源站行为证明。
9436节点检查点保留54根分类，其中矿物和冶金/汽车、摩托车/仪器仪表各重复两次，不能按标签去重。对已展开节点逐项比较原生可见叶控制与深度推导叶类型，差异0；生成器新增叶语义一致性门槛，避免把无子项分类误作为可保存产品。产品来源链接更新为实际匹配度设置页而非dashboard泛入口。仍不生成部分生产目录。
新增专用 deploy-customer-matching-migration.mjs，默认仅只读预检，--apply才可应用唯一matching迁移；不用旧通用演练记录。核对预览profile/manifest、源库标识、SQL/schema指纹、原始演练证据一致性、备份SHA256/PGDMP与1小时新鲜度、恢复/139表完整性/cleanup证据、完整产品观察及目录层级/叶语义/容量。旧记录缺少源库/schema字段，不误报实际源库已变更。补做带字段的恢复演练15924退出0：restore/migrate/schema/cleanup均true，139原表差异0，sourceModified=false，唯一新备份保留。随后专用dry-run仅报Complete product catalog missing；工作库只读预检仍137已应用、matching表不存在、唯一待迁移。脚本证明迁移准备，不替代当前应用构建、真实HTTP/浏览器角色与全范围验收。
客户设置容器新增当前所选标签权限派生：settings读取失效或company读取/创建失效时，选择仍允许的默认标签，不用useEffect保留隐藏旧标签。新增--customer-settings实际容器夹具与LanguageProvider，仅夹具保留company/read，未改变业务授权。BSK ulge实际选择匹配度/CN草稿，然后服务器撤销settings读取、点击旧确定；请求轨迹证明save/read=false实际拒绝、settings/catalog/access重新读取，随后customerSettings.tags读取。页面匹配标签消失、dialog0/国家内容隐藏，标签管理及公司标签激活。成功写入0，四维版本0和值空。证据customer-settings-tab-revocation-{state,browser}.json。ulge停止failed=[]，fixture70078 POST关闭退出0，App类型及相关格式通过。仍不代替真实成员或OKKI跨角色验收。
大目录HTTP验收发现测试启动与生产不同：旧测试默认Nest bodyParser，而create-app.ts明确bodyParser:false。Express默认JSON100KB参考 https://expressjs.com/en/5x/api/express/#express-json ，但不能据默认值声称生产tRPC同样受限。尝试专用解析器时暴露运行时express非直接依赖和未知路由不解析的实际行为；已完整撤回解析器、create-app改动及临时字节限制，不扩大或缩小业务接口容量。保留测试bodyParser:false与生产一致，并用真实登录Cookie发送3000个未知产品键（>100KB）的单次及batch=1请求，均进入正式输入校验返回400而非容量413，审计/配置不产生写入。HTTP完整回归41断言通过，finally核对本次测试用户/会话/账号/成员/accessMember/schema均0，API类型与格式通过。此仅证明生产方式的大请求输送与拒绝路径，完整真实产品集合成功保存仍待全集接入后验证。
BSK dadd独立只读核对四个匹配弹窗搜索提示：均为中文/英文/拼音/简称，选择均0且原生取消未确认保存；初次即时读取遇到退出/打开动画的旧标题，重新等待700ms后逐个稳定验证，不把旧标题当成新弹窗事实。证据okki-matching-search-labels-observed.json，会话停止failed=[]。本地实际匹配组件同步搜索提示及可访问名称；仅同步已观察文字，不宣称所有四类已支持提示中的全部搜索语义，已观察的类型/规模和英文差异仍保留。相关格式检查通过。产品28584当前11013节点/8未展开，采集继续。

2026-10-11 本批部署完成：完整主营产品目录11305节点、54根、10048可选叶已接入；产品中文/拼音搜索与分类无叶匹配行为通过原生BSK对照，服装父项选中559叶后本地保存成功。真实隔离HTTP回归51断言通过，含全10048叶批量保存、版本冲突、即时撤权与审计，清理结果为0；目录测试64081断言及API/App/UI类型检查通过。独立构建.next-matching-catalog-20261011成功，构建前后972源文件无变化。专用演练及构建指纹校验后仅应用客户匹配设置迁移，现138条迁移已应用、无待执行或失败项，schema diff为0。已切换本地受监督服务，新构建目录由pids.json确认；后端health显示ok/database up，登录页面HTTP200。产品全集证据、构建及迁移结果分别见.scratch/customer-matching-products-save-browser.json、customer-matching-build-result.json、customer-matching-migration-deployment.json。真实登录成员页面验收仍等待Chrome登录，不据夹具或匿名健康检查宣称完成。规模搜索、匹配分数算法、跨角色权限及整体OKKI复刻仍未完成。

2026-10-11 客户规模搜索对照及部署：腾讯BSK原生读取OKKI规模弹窗，对六条显示标签的全部子串及额外拼音/英文/空格/全角输入共147个不同关键词记录稳定结果，选择始终0；新开弹窗并延长等待仍复现5仅第一项、9前五项、60全部。未保存源站配置。源观察版本化保存于apps/api/test/fixtures/okki-customer-matching-size-search.json；规范化JSON的SHA256、观察时间、覆盖数及14个过滤关键词索引保存在customer-matching-size-search.json。共享选择器新增可选的精确searchTerms，只有规模目录提供该字段；国家/类型/产品仍沿用已有关键词规则。大小写/去空格/NFKC不用于精确字段，从而保持已观察的空格59与全角59回退全部行为。此为观测覆盖内的兼容实现，不声称已获悉源站内部算法或所有任意输入。
实际匹配设置组件BSK azze全部147查询与源观察逐项一致，证据.scratch/customer-matching-size-search-browser.json；选择后取消成功写入0/版本0；再次搜索60、选择60-149后确定保存，成功写入1/版本1/唯一值60-149，均只用独立夹具，无业务数据修改。三个目录测试64599断言通过，真实登录HTTP回归51断言通过及隔离清理；API/App/UI类型检查和聚焦格式通过。API类型检查曾发现JSON空数组推断never及测试label字面量联合，已增加明确Record<string-key,string[]>类型及测试标签数组类型后复查通过，没有类型断言绕过。源会话ayio与本地azze停止failed=[]，fixture50886 POST关闭并退出0，session list实际为空。
独立.next-matching-size-20261011构建通过，前后973源文件一致，切换前再次逐文件校验指纹和BUILD_ID。仅切换已验证本地受监督服务树，旧构建保留，未新增迁移；receipt确认新目录。health=ok/database up、登录HTTP200、未认证catalog401。证据.scratch/next-matching-size-20261011-build-result.json和customer-matching-size-runtime.json。真实登录成员页面、匹配度算法/实际客户字段关联、跨角色权限及全项目剩余邮件/客户能力仍未完成，目标保持完整。

2026-10-11 评分与资料目录补证：BSK uezq只读检查客户列表字段和客户详情。显示字段存在独立客户星级与评分，本地Company尚无对应评分字段；源码中的score主要属于事实置信度和Inquiry健康，不能替代此客户评分。客户详情评分图标悬停显示五维SVG雷达图，轴名依次紧密度、活跃度、星级、数据完整度、匹配度。当前资料视图评分readpretty=true，未出现编辑输入；此不证明所有角色均不可编辑或任何计算权重。没有读取浏览器存储、内部图表数据或供应商接口，没有修改客户字段。五维数值、窗口、权重、刷新触发及匹配设置如何作用仍需取证，不能凭一张图按平均数编造计算。
资料主营产品编辑入口打开级联多选菜单，55根，有复选标记，没有观察到独立确认按钮；因此仅点击农业的展开箭头读取21个子分类，没有点击复选框。所有可见选中计数始终0，随后Escape并导航离开。按位置比较时曾误称新增整车及交通，实际逐项集合比较确认双方均有整车及交通，客户资料额外包含过剩库存。这一区别与匹配设置的54根同轮重新核对成立，生产匹配目录54根与重新观察的顺序/名称一致，没有变更。不能直接将已有11305节点匹配目录当作客户资料完整目录，也不能把productInterest自由文本自动转换为taxonomy路径。需独立核对资料目录全树、分组连选及保存/取消触发后，再设计字段、授权、审计、导入导出和Agent映射。
本轮原生点击资料页签未改变选中状态，改为focus及Enter后实际aria-selected=true才采信资料内容；不把点击成功回执当作页面成功。匹配目录弹窗原生取消，uezq停止failed=[]，session list为空。证据.scratch/okki-customer-main-products-field-observed.json、okki-customer-main-products-expanded-observed.json、okki-matching-product-roots-reconfirmed.json和okki-customer-score-and-product-comparison.json。此轮推进了实施依据而未新增业务代码、评分算法或源站数据，完整目标继续未完成。

2026-10-11 主营产品选择及身份补证：在空白新建客户草稿展开选填字段后观察级联选择，没有提交客户。选择过剩库存及农业时分别显示一个标签，农业的21个直接子项均显示已选；不能据此把所有选择强制展开为叶键。食品及饮料下两条同名豆制品叶项可分别勾选，单选第一条时第二条仍未选，选择两条后出现两个同名标签；标签显示末级名称。公开DOM的data-path-key分别提供完整数值路径，同名显示文本不能作为身份。证据为.scratch/okki-customer-main-products-draft-selection.json、okki-customer-product-duplicate-selection.json及okki-customer-product-duplicate-both-selected.json。所有操作仅限未提交草稿，随后清空选择后进行目录展开采集。

新增packages/db/src/customer-product-catalog.ts纯目录校验及公开路径规范化：完整数值路径转为斜杠键，验证唯一身份、直接父路径、父节点存在、叶标记与实际子项一致；允许不同身份的重复标签及过剩库存这样的根叶节点。四项隔离测试16断言通过，数据库包类型检查及聚焦格式检查通过。该模块尚未接入Company字段、API或客户界面，没有数据库迁移，不能作为主营产品功能完成证据。

腾讯BSK howk持续采集客户资料目录，按每40次展开保存检查点并复核选择数为0。生成脚本仅接受55根、全部展开且每项公开路径身份完整的检查点，部分数据已验证会拒绝生成生产目录。当前已确认的差异包括额外过剩库存、重复醋、方便食品下冷冻食品及额外豆制品；同轮匹配设置食品目录补证确认并非仅旧快照差异。比较器只对显示标签末尾空白做规范化，保留原始标签与独立身份，不将矿石等尾空白误判为整棵分类新增。完整采集、草稿取消及会话关闭仍以运行回执和实际状态为准；下一步需依据完整目录补齐字段持久化、编辑权限、审计、导入导出及检索，不能将自由文本productInterest直接转换为分类键，也不能据目录重合推断评分算法。

数据接入准备：Company新增mainProductCategoryIds字符串数组，默认空数组，不从productInterest推断或迁移分类。迁移20261012130000_customer_main_product_categories仅新增列，尚未应用到任何运行数据库。Prisma客户端已按现有7.9.1重新生成，数据库包及API类型检查通过；服务仍沿用已验证旧构建，不在完整目录/API/权限/迁移演练准备齐全前重启。选择解析新增完整标签路径用于展示或审计，保留输入顺序与父分类，不自动展开、合并或压缩选择，拒绝未知和重复身份；5项测试21断言以及聚焦Biome检查通过。该解析不声称获知OKKI内部持久化格式，后续UI操作仍须按已观察父项压缩标签及独立同名项行为实现。

迁移SQL临时表验证：.scratch/check-customer-main-product-migration.mjs在事务内显式设置search_path=pg_temp并创建同名临时company表，仅对临时表执行实际迁移文件。验证旧记录name/productInterest未变、旧记录及新插入记录默认空数组、父分类及两条同名叶键顺序完整、NULL被拒绝、清空分类不改自由文本。事务回滚后检查临时表消失且public.company无新增列，全部通过。回执.scratch/customer-main-product-migration-check.json绑定迁移SHA256；该验证不替代完整客户表备份恢复、触发器与所有原表数据保留演练，deploymentRehearsalComplete明确为false。

后续接入验收范围：客户新增/编辑接口对省略字段保持原值，对空数组清空，必须以完整资料目录核验每个身份；父项和同名项不能按显示标签归并。客户详情、公海详情、列表、回收箱与导出明确区分分类及原自由文本；导入仅在分类身份或完整路径可唯一确定时接受，同名歧义应报行错误而非任选第一条。新增、编辑及导入沿用现有即时客户权限，更新在当前事务中重新校验客户仍活动、范围与权限，并将分类前后身份和可读路径纳入审计。组合搜索及任务规则若引用主营产品必须使用结构化分类而非原文本，父分类包含后代的查询语义仍需源站取证；匹配计算与五维评分继续留在Agent且不能猜测权重。完整目录发布、全部上述接口/展示/权限场景和迁移恢复演练通过前不声称本功能完成。

完整副本迁移演练已补证：从当前本地工作数据库生成独立PGDMP备份并恢复至唯一自有crm_main_products_rehearsal副本，仅在副本执行新增分类列迁移。逐表比较140张原表的行数及排序行JSON摘要；company只排除本轮新增列，其他原字段仍完整参与，全部一致。验证副本全部旧客户分类值为非NULL空数组、无新增表，以及迁移后schema diff退出0。备份、迁移及schema SHA256与独立证据关联，副本经身份校验后删除并查证不再存在。回执.scratch/customer-main-products-rehearsal-result.json及其evidencePath，restored/migrated/schemaMatches/cleanupVerified均true，dataMismatches空。随后独立只读查询确认运行中的public.company仍无mainProductCategoryIds列。演练通过不等于业务迁移已部署，也不等于接口/UI/权限验收完成。

导入身份解析准备：createCustomerProductCatalog在目录初始化时校验并建立身份及完整标签路径索引，后续批量解析不用每条客户重复遍历整个目录。resolvePaths只接受唯一完整路径，对已观察食品及饮料/豆制品两条同名叶项明确拒绝歧义；使用各自完整分类键则保留两项及输入顺序。返回路径拷贝，调用方不能通过修改显示数组污染共享索引。六项测试27断言、数据库包类型及聚焦Biome检查通过。该模块尚未接入CSV预览/导入写入和导出入口；不能据纯解析测试声称导入已完成。原生目录任务49649仍存活，采集已超过6000节点，完整展开和清理仍待其实际终态确认。

共享界面准备：packages/ui/src/components/customer-product-cascader-menus.tsx新增受控级联列，复用共享Checkbox/Label/Button，公开身份作React键和独立复选框ID，展开箭头不触发选择。checked及父路径由调用方提供，组件不自行推断分组压缩/持久化规则；失效或非直接后代路径不会展示无关列，禁用同时覆盖展开及勾选。没有直接useEffect、没有调用端样式覆盖。三个React实际服务端渲染测试20断言通过，验证同名控件分别保留true/false、父项indeterminate、根叶无展开、失效路径及全控件disabled；共享UI类型检查通过。此为基础菜单组件，搜索、标签/清空、父项压缩选择逻辑、Popover整合和真实浏览器交互仍待补齐；不声明完整UI或源站像素一致。

基础菜单原生浏览器验收：重新生成共享CSS后启动独立4357夹具，腾讯BSK依次点击食品及饮料展开、第一条豆制品、第二条豆制品、切换禁用。展开后选择事件0，第一条勾选后第二条仍未选，两条选择分别产生2/190001524及2/190001525事件；禁用后四个复选框及展开按钮全部disabled，已有两条选择保持，各行实际高度36。首次记录脚本用对象JSON字段顺序比较误报，未计入通过；改为逐字段语义核验后重新开夹具并重复原生点击，成功回执.scratch/customer-product-cascader-browser.json。两次测试会话gfut/budv均停止failed空，两个夹具均POST关闭并退出0。夹具只验证受控菜单回调及状态，未实现或证明父分类压缩/真实客户写入，sourceWrites及businessWrites均0。源站目录采集任务49649继续到7968节点，未据节点数量宣称全树完成。

目录发布条件补强：采集每次公开DOM读取加入https://crm.xiaoman.cn origin核验；生成器核验确切源页面、有效观察时间、V2身份及完整子树，输出completeExpansion、captureVersion、rootCount、nodeCount、leafCount及整个观察JSON的SHA256。脚本语法检查通过，当前部分检查点实际生成被拒绝，生产customer-main-products.json仍不存在，未发布部分树。父进程58264和原句柄49649继续存活，比较时8449节点、899已展开分支，剩余未展开分支不是最终总量或时间估计，继续同一任务而未重复启动。

发布校验模块：validateCustomerProductCatalogSnapshot加入公共目录模块，校验来源/草稿表面/V2/完成标记、时间、SHA256形状及55根/节点/叶数量，并调用完整身份层级校验；生成器实际调用该校验后才写生产文件。七项测试37断言、数据库包类型及Biome通过，其中55根测试数据明确为合成元数据夹具，不作为全量源目录证据。哈希形状校验本身不证明来源，最终仍需将生产快照与完整观察JSON逐项和SHA256比对。

主营产品搜索补证：独立BSK zrxg空白新建客户草稿中仅展开选填主营产品并原生输入9组查询，始终选中0且未提交。过剩库存1项、库存21项、豆制品7条叶路径、农业50条叶路径、大麦1条叶路径；nongye/grain/zzzz_nomatch均显示暂无数据，清空恢复55根。结果显示完整文字路径，搜索农业返回其后代叶项，两个同路径豆制品仍有独立源身份。不能沿用匹配设置无匹配回完整树的行为，也不能据此声明所有输入的大小写/空白或50条规则已全面验证。源证据.scratch/okki-customer-product-search-observed.json。首次脚本因源站自动添加列表query而拒绝完整URL比较，改为确切origin+pathname核验后重跑，未读取或保存列表query。最后Escape、原生取 消已调用；立即DOM读取仍显示编辑器，未声称取消完成，随后自有会话stop成功failed空，草稿窗口随会话关闭。后续清理观察须等待过渡稳定后再核验，而不把native点击回执当作取消完成。

搜索实现准备：公共目录索引新增searchLeaves，按目录顺序匹配任一祖先/末级显示标签并最多返回前50条叶路径，未匹配返回空，不扩展拼音或英文别名；空查询由调用端使用根级级联菜单，搜索方法自身不返回搜索结果。共享CustomerProductSearchResults显示完整路径及独立复选框，空结果为status状态，不引入展开按钮。13项目录/React渲染测试76断言及共享UI类型检查通过；50条容量测试明确为合成数据，实际源九查询的顺序/键/标签逐项比对仍需完整目录后进行，不能据单元测试声称全部源搜索已一致。大小写、空格、特殊符号和选中项过滤仍未取证。现10168节点目录任务仍运行，未部署部分树或新字段迁移。

完整资料目录已采集及验证：原任务49649最终1257次展开及140次身份补读，55根、11338节点、10081叶，无待展开或身份缺失。生成customer-main-products.json通过公共快照校验，sourceSha256=22c3d158554fe23358d55e8a3003f909af3d6847de31e1b095703045eb8c8eb6。独立.scratch/verify-customer-main-product-catalog.mjs逐节点核对完整原始观察的身份/标签/父键/叶标记及整个JSON哈希，全部一致；9组搜索的完整顺序、路径键及显示标签也全部一致，回执.scratch/customer-main-product-catalog-verification.json。源搜索135条结果另存版本化夹具apps/api/test/fixtures/okki-customer-main-product-search.json。API新增受校验的静态目录/索引模块及选择验证函数，两个目录测试19断言通过，包含九查询及全部11338身份可解析、重复/未知/显示名/未规范化源键拒绝，API类型检查通过。尚未接入客户CRUD接口、审计、导入导出或业务界面。

完整资料目录与原匹配设置快照按标签/同胞出现次序比较，原11305节点全部可对应，额外33项，包括之前已同轮核对的食品/库存差异，以及家纺坐垫、五金工具手动工具重复项和锯片。后29项仅证明相对既有快照的差异，尚未同轮重新打开匹配设置对应分支，不将其全称为当前两入口差异，也不根据标签匹配推断底层同一身份。目录比较证据.scratch/customer-main-products-matching-comparison.json。

清理保留项：父任务退出1，状态CAPTURED_CLEANUP_PENDING，原因cancelInvoked=true但editorClosed=false；sessionStopped=true。实际session list随后为空，父进程已不存在，但没有把原生取消回执或停止会话改写为“取消编辑器已验证”。目录内容及生成验证已完成，源站草稿取消的独立DOM核验未完成；会话已停止，不盲目重启采集或重复全部展开。完整项目目标仍active，业务迁移尚未部署。

客户API接入代码：companyCreateInput/companyUpdateArgs新增可选mainProductCategoryIds，省略保持旧更新语义，空数组明确清空；完整分类身份校验拒绝未知、显示名称、重复、NULL及未规范化源键。20000为本项目保护上限，不宣称OKKI上限。CompaniesService新增目录读取并重查工作区角色及客户read；新增分类写入在事务中重查角色/create权限，编辑沿用事务内requireCustomerAssignmentAccess即时read/update及活动/私海范围。列表/详情返回独立分类键，创建与编辑保存原有选择顺序，不修改自由文本productInterest。新增Query mainProductCatalog归属现有companies权限资源，没有新增角色或扩大客户范围。

分类审计在同一创建/编辑事务中保存前后键数组及beforeProductPaths/afterProductPaths文字快照；历史校验要求该字段的键/路径数量一致，并拒绝其他字段冒用路径快照。私海操作历史和公海编辑记录按当时路径快照显示主营产品，不在界面直接显示内部键，也不使用后来的目录名称替换旧快照。新增输入及审计测试并运行相关历史回归，共11项153断言通过，API及App类型检查通过，聚焦格式通过。历史回归最初发现旧夹具未实现现有回收生命周期的SQL/锁能力，已补上明确自有客户/跟进人锁名单及非回收状态查询，未删除或放宽生产生命周期检查；随后全部通过。此批仅代码和单位/契约回归完成，真实隔离数据库CRUD、即时撤权及审计原子性/失败回滚仍须补证。业务数据库新增列尚未部署，当前监督运行目录仍.next-matching-size-20261011，未重启旧服务读取新字段。客户选择界面、导入导出、组合检索及后续全项目功能仍未完成。

2026-10-11 本轮补证与本地部署：主营产品真实数据库测试改用55441上的一次性自有空数据库，完整恢复schema-only，保留枚举、外键、索引和检查约束。旧LIKE/domain隔离方式存在类型不匹配，已移除，未删除生产约束。创建自有用户/组织/权限角色后验证分类身份及顺序、自由文本独立、审计文字快照、省略保持、空数组清空、审计失败回滚、撤销create/update/read后拒绝后续操作；1测试16断言通过。finally删除自有数据库并查询验证不存在，证据.scratch/customer-main-products-integration-result.json；测试没有真实发送邮件或写入工作库客户。

本轮恢复演练再次通过：140原表差异0、原客户新增分类字段默认空数组、迁移及schema diff成功、演练库删除验证成功；保留新备份及原始证据。专用deploy-customer-main-products-migration.mjs检查单一待迁移、profile/manifest工作库身份、备份与schema/迁移指纹、恢复证据、新鲜度、构建身份/源文件及隔离CRUD通过后，应用20261012130000_customer_main_product_categories到本地工作库。schema diff0，无待迁移及失败迁移。没有迁移其他数据库。

用户反馈登录成功后直接刷新回登录页。源码确认API NODE_ENV=test与Next生产运行的useSecureCookies=env.isProduction产生不同会话名称，实际Better Auth getCookies回归重现普通crm.session_token与__Secure-crm.session_token差异。修复本地HTTP loopback cookie策略在两种模式一致，HTTPS及生产非loopback继续secure。认证3测试17断言通过，API/auth类型检查通过。独立构建.next-login-main-products-20261011成功，977源文件无变化；验证自有监督进程身份后切换运行目录并重启，API health和sign-in HTTP200。用户真实浏览器重新登录仍待回复，不将健康探测视为登录闭环通过。

客户分类选择界面、搜索选择完整交互、导入导出、组合检索、评分规则及全项目剩余验收仍未完成，目标保持active。

2026-10-11 腾讯BSK dkuh新一轮只读草稿观察完成：重新打开新建客户、展开公司其它信息后的category_ids字段，原生展开农业/畜禽产品，依次选择蛋、家禽和牲畜、取消家禽和牲畜、选择独立过剩库存、重新选择畜禽产品、取消畜禽产品。证据明确父项合并、子项拆分、祖先半选及展示顺序；不使用DOM中的无删除控制“+ 0”作为真实选中项。原始.scratch/okki-customer-product-selection-observed.json，版本化oracle apps/api/test/fixtures/okki-customer-product-selection.json。移除库存标签后原生取消出现“表单中有信息未保存，是否关闭？”确认，点击关 闭，随后独立DOM读取draft/discard均false；session stop failed/return_failures为空。此次草稿未保存，sourceWrites0。此前采集会话的取消未验证记录仍保留，不倒推旧会话清理结论。

共享目录新增有序全选状态/变化函数，保留独立ID、级联勾选、完整父项压缩及半选；以完整11338节点目录回放上述原生观察，603断言包含既有目录测试通过。共享CustomerProductPicker新增可搜索多级菜单、分类标签独立移除、清空和禁用，使用共享Popover/InputGroup/Badge/Checkbox；没有useEffect。新建客户表单增加独立mainProductCategoryIds草稿及提交字段，保存成功后重置；productInterest自由文本保留。刷新nestjs-trpc生成类型，31router/375procedure，避免运行时存在而客户端接口缺失。

实际共享组件浏览器夹具4358/tjvi验收通过6个源站操作状态、7条豆制品路径搜索、两个同名身份独立选择、搜索无结果、清空及禁用关闭弹层；9次夹具选择事件，业务/源站写入0。初次比较将ARIA mixed与内部indeterminate误当差异，核对后按语义规范化，未修改生产半选逻辑。证据.scratch/customer-product-picker-browser.json。会话停止失败列表为空，POST shutdown后夹具20130退出0。App类型检查通过，API/db/ui检查和新构建运行中；该界面尚未发布时不视为真实新建客户页面验收完成。客户详情编辑、导入导出、检索和全项目剩余项仍保留。

用户明确回复本地登录“已进入”，记录实际使用闭环成功，与前一轮Cookie修复/健康证据对应。仍不等同所有浏览器或线上站点已验收。

本轮后续类型门槛：版本化JSON推断的checked类型导致API测试的toBe泛型不匹配，已增加目录键存在的显式检查后比较原始boolean/indeterminate，不使用类型强转；API tsc再次通过，DB/UI tsc已通过，App类型和完整Next构建通过。构建快照工具原先遗漏apps/app/components及packages/auth/src，本轮扩大覆盖同时纳入packages/env/src，重新构建后1124源文件前后差异0、BUILD_ID匹配、发布前逐文件SHA256再次核对，才切换.next-customer-product-picker-20261011并重启已验证自有监督进程。无额外数据库迁移。

BSK qlrc实际已认证客户页面验证：首次权限加载的新建按钮暂时disabled，等待实际授权数据加载后native DOM确认enabled；原生打开新建表单，mainProductCatalog实际返回并显示55根、豆制品搜索7路径、两独立同名键均可勾选、旧productInterest保持空。最后原生取消，DOM验证create-company草稿不存在，submitted=false。真实页面证据.scratch/customer-main-product-create-browser.json，不把无提交浏览器测试当成业务创建成功。隔离数据库CRUD已另有证据。qlrc停止failed/return_failures为空。完整目标仍active，客户详情分类编辑/展示、导入导出及检索和评分等后续范围未完成。

2026-10-11 客户详情接入：CompaniesService.byId增加mainProducts可读分类及完整路径，保持独立同名身份与选择顺序。详情摘要和概览属性新增主营产品，保留独立productInterest自由文本。CustomerMainProductsField同时检查全局及记录read/update；只读显示分类文字及路径，编辑沿用项目即时保存约定，提交中禁用，成功刷新记录，失败刷新权限、详情及目录。没有新角色、新授权范围或数据库迁移。OKKI vytd只读观察通过原生悬停/点击打开category_ids编辑器，55根、空值、无独立保存按钮；未选择、未保存，Esc后独立DOM确认编辑器消失，session stop失败列表为空。证据.scratch/okki-customer-detail-product-editor-observed.json中的persistenceTriggerVerified=false仍保留，不能据编辑器外观确认源站实际保存时机。

本批API/App类型检查通过，真实自有隔离数据库测试1项19断言通过，新增详情路径及同名解析断言；撤权拒绝和审计失败回滚仍由实际服务/数据库测试证明，测试库删除并验证不存在。独立构建.next-customer-product-detail-20261011成功，1125源文件前后差异0，发布前再次核对全部SHA及BUILD_ID VsxO_aVGRPpClWqu49ERp，验证监督进程身份后切换并重启。API健康数据库up。BSK ncip真实已登录客户详情验证摘要主营产品、原生进入概览、打开可编辑目录55根、Esc后菜单消失及aria-expanded=false；实际客户写入0，证据.scratch/customer-main-product-detail-browser.json。浏览器成功保存及旧缓存撤权联动尚未验证，不能将数据库测试替代该项。导入导出、分类检索、评分规则及全项目其他保留项仍未完成，目标保持active。

2026-10-11 后续浏览器写入补证：新增customer-main-products.browser-server.ts使用55441上的自有空数据库，恢复完整schema-only，在自有副本补分类列，创建member级测试成员及实际AccessRole，不用owner/admin绕过撤权。浏览器使用实际CustomerMainProductsField、TRPCReactProvider、查询缓存；夹具tRPC端调用实际CompaniesService、AccessService和Prisma。读取路由明确校验实际记录read；此夹具不证明正式认证或Nest生产中间件。修改仅发生在自有一次性数据库。BSK zqly原生选中第二个同名豆制品后，真实数据库保存三独立身份，界面刷新三标签且新增一次分类审计；750ms提交期间禁用输入并关闭弹层。原生撤销update保留旧缓存后，清空提交真实触发第二次update请求并被服务拒绝，successes仍1、审计仍1、原分类及自由文本未变，错误刷新后只读文字正确。原生撤销read后界面隐藏全部分类及编辑器。证据.scratch/customer-main-products-live-browser.json保留逐步DOM及实际数据库probe。首次检查误要求查询重试结束后的特定拒绝文字在1秒内出现，实际分类已隐藏；改为验收真实内容与控件隐藏，再在全新一次性数据库完整重放通过，未改生产权限代码或查询重试策略。API/App类型检查通过。两个夹具库各自关闭服务、删除并查询验证不存在；最新清理回执.scratch/customer-main-products-browser-cleanup.json serverExitCode0、cleanupVerified=true，BSK停止失败列表为空。源站详情保存触发时机仍未验证，不能称其即时保存与OKKI完全一致。

OKKI导入格式新证据：dflb原生悬停新建右侧菜单、选择导入客户，只读观察上传/字段匹配/结果三步流程；页面支持xls/xlsx/csv、一个文件、5MB、10000行，可选择客户列表/公海及重复更新/不更新，默认不更新。通过页面公开下载模板链接读取22884字节XLSX，记录哈希与表头；客户导入模板21列，包括公司/联系人邮箱、简称、国家、标签、阶段、来源、网址、座机、地址、备注、编号、公海分组、联系人电话及社交/职位/性别，公开模板没有主营产品或产品兴趣列。国家规范另有251行。证据.scratch/okki-customer-import-format-observed.json及okki-customer-import-template-observed.json。未上传、未启动导入，原生取 消后独立DOM确认无上传input及下一步，停止会话无失败。模板缺列不证明字段匹配阶段不支持主营产品，后者仍未验证。当前本项目导入仅CSV、2MB、1000行及11映射字段，与本轮源证据不一致；导出productInterest误标主营产品且缺结构化分类列，后续需修正独立语义并补端到端验收。此次只完成格式取证，不将导入导出标为完成。

2026-10-11 导入文件格式和容量实施：customerImport inspect/preview/start保留旧CSV调用并支持独立file{name,base64}，必须且只能提交一种来源，原文件字节上限5000000，行上限10000，确认记录集合也支持10000。API引入SheetJS官方固定0.20.3发行包（https://docs.sheetjs.com/docs/getting-started/installation/nodejs/，来源https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz），服务端解析真实OLE XLS及XLSX，保持零前缀格式化文本、引号、换行、独立重复显示名称和原记录号；CSV采用严格UTF-8，Excel首工作表，50列保护。XLSX解压内容上限64MiB并检查包内工作表；头部合并、重复/空表头、公式需转值后导入、密文及伪造类型被拒绝。首表选择、严格UTF-8、公式处理和64MiB是本项目当前策略，未观察OKKI对应行为，不宣称这些细节已1:1。Excel没有先转换成受原CSV5MB限制的中间文件，避免压缩后合法文件因展开CSV体积而错误拒绝。幂等哈希绑定原文件、映射及确认记录集合；任务保存原单元格和已校验数据快照，继续沿用实际AccessService、写入器、取消及租约机制。UI以文件原始字节上传三种格式，容量文字和accept一致，预览每页50行但任务确认仍包含全部有效记录。

新增文件测试与原CSV/预览/幂等/黑名单/进度/错误报告回归共16项67断言通过，包含三格式10000行及10001拒绝、精确5000000字节接受、UTF-8字节超限、独立同名、零前缀、合并头/公式、伪造类型和双来源拒绝。真实自有空数据库测试1项20断言通过：XLS与XLSX各读取/预览/创建幂等任务/实际执行并产生独立公司与自由文本，Agent触发使用隔离计数替身；10000行任务全量落表，实际运行25条后取消阻止继续，撤销create后inspect和start均拒绝且客户数未变。没有测试真实Agent研究或10000条全部执行。初次10000行创建触发实际默认5秒事务超时；改为同一Serializable事务内每500行createMany及30秒超时，保留完整原子性，新的自有数据库复测通过。测试库finally删除且查询不存在，回执.scratch/customer-import-file-integration-result.json。无业务数据库迁移。

API/App类型检查、格式及Next独立构建通过，.next-customer-import-files-20261011，BUILD_ID tmOwEl5Cg3nS2qgZ18aSY，1126源文件前后差异0并在切换前逐文件SHA复核；监督进程身份验证后本地发布，API健康database up。BSK fjmd实际已登录页面：原生上传OKKI公开模板XLSX并预览2条有效记录；原生上传自有5000000字节CSV，读取完成、名称映射显示1.Name且无错误，证明前端编码/Next代理/API传输边界可用，此大单元格仅inspect未preview。两份自有合成XLS和XLSX分别原生上传、预览2条均有效。没有提交本地实际客户导入任务；已原生返回客户列表并停止会话，失败列表为空。证据.scratch/customer-import-release-template-preview.json、customer-import-release-boundary-inspected.json及customer-import-release-excel-previews.json。

全项目目标仍active。导入21字段映射、国家规范、标签/多人联系人、重复更新、不覆盖/公海目标及源码行为对照、结构化主营产品导入能力取证、导出分类语义、检索、评分及其他已有保留项继续未完成；本轮不能作为整个导入导出或客户模块1:1完成证据。

2026-10-11 主营产品导出语义实施：导出契约新增mainProducts分类列，中文主营产品/英文Main products；原productInterest改为产品兴趣/Product interest，并在导出选择器呈现为独立选项。实际CustomerExportService读取mainProductCategoryIds，只在选择分类列时依照完整资料目录解析为完整路径并以换行分隔，保留原选择顺序、父分类及两条同名/同路径的独立选择次数，不自动合并，也不输出内部分类编号。空数组导出空单元格；非法/未知身份拒绝且不写成功审计。没有从自由文本推断或迁移分类，没有角色变更、访问范围扩大或数据库迁移。原CSV编码/转义/公式防护、选择顺序、读取与独立export范围交集、联系人额外read/export检查和审计原子性保持。完整路径换行格式为本项目明确实现，尚未观察到OKKI实际分类导出格式，不能称已验证1:1，也不能把分类文字CSV当作可无歧义回导的身份文件。

源站lvgr只读核查：初次列表尚未加载没有可选行，等待新的实际快照后原生选择一行、悬停更多，当前菜单显示设置标签、编辑字段、跟进/日程、分组、合并、转移/共享、移入公海等，没有导出项。仅证明此账号/此界面入口没有可见导出，不推断OKKI完全不支持导出或其他角色。观察证据.scratch/okki-customer-export-menu-observed.json；Esc后重新读取当前checkbox，原生取消所选行，独立DOM选中0并停止会话无失败，sourceWrites0。没有真实导出、读取私有API或变更客户。

测试11项71断言通过，包含分类/自由文本独立CSV中英文、父类/重复顺序、空值及未知拒绝，及已有导出范围、组路径、队列和存储回归。真实SQL导出测试改为唯一自有schema-only一次性数据库，明确要求55441/自有名称，不迁移或修改原隔离基库；仅在自有副本补新增分类列。1项47断言通过，涵盖上述分类、原有1000条顺序/审计、范围交集、撤销export拒绝、联系人隔离及审计失败无结果。外层回滚原夹具，随后自有库删除并查询不存在，回执.scratch/customer-export-products-integration-result.json。队列执行器复用render且配置枚举同源，但尚未追加新分类列的真实后台文件发布/历史下载验收，不以一般队列单位测试替代它。

API/App类型检查、聚焦格式及独立构建通过，.next-customer-export-products-20261011，BUILD_ID 4inoIv5azMw0cKvxcODup，1126源文件前后无差异，发布前再次核对每文件SHA与构建ID后切换并重启已验证监督进程。API健康database up。BSK htir真实已登录页面：选一行打开直接CSV字段对话框，实际标签主营产品与产品兴趣对应mainProducts/productInterest，原生分别勾选并取消分类项，DOM证明分类false、自由文本true，互不影响。原生取消对话框和取消选择，DOM弹窗0/选择0，停止无失败；没有提交实际客户导出或新增业务审计。证据.scratch/customer-export-products-browser-initial.json及customer-export-products-browser-verified.json。

导出分类语义本批已实现；后台分类文件发布与下载、OKKI导出格式来源验证，以及21字段导入映射、国家/标签/多人联系人、重复更新、公海目标、分类检索、评分等仍未完成，全目标保持active。

2026-10-11 后台分类文件发布与下载补证：新增customer-export-products-artifact.integration.spec.ts在唯一自有空数据库中恢复完整schema并补分类列，以真实member/read/export角色及1001条自有公司运行实际JobsService、LeaseService、ExportService、RunnerService、ArtifactService和文件存储，没有事务代理或文件/权限替身。1001条反序选择分两次render，完成状态及两条batch/一条completed审计真实持久化；实际下载流与大小一致，文件仅一个中文表头，1001行完整分类路径/同名次数/自由文本及首尾顺序正确，无分类内部编号。重复请求返回原job。其他成员不能下载；真实篡改文件后校验拒绝且消费回调未执行；恢复原字节后撤销export，历史下载被拒绝，原待执行任务运行FAILED/ACCESS_DENIED且无resultStorageKey，未发布第二个文件。1测试21断言通过。该验收调用实际下载服务与文件流，不替代生产HTTP登录/下载控制器或浏览器真实下载验收，后者仍列保留项。finally逐个验证UUID文件路径后删除自有临时文件、非递归rmdir并验证目录不存在；外层运行器删除自有数据库并查询确认不存在，回执.scratch/customer-export-products-artifact-result.json。API类型及格式通过，没有修改生产导出逻辑。

本地后台能力恢复：实际只读查询确认工作库customerExportJob为0，root.env未配置CUSTOMER_EXPORT_STORAGE_DIR且无显式queue=false，解释此前真实页面后台按钮disabled。在根.env配置F:/AIcrm/.pi-runtime/customer-exports，创建Git已忽略的非公开私有目录，不增加新变量、迁移或待执行任务；保留其他环境设置及已有应用构建.next-customer-export-products-20261011。验证自有监督进程后重启，API健康database up。BSK kyrr最初页面权限/数据尚在加载时按钮仍不可用，随后重新读取实际快照确认后台筛选导出enabled，原生打开字段窗口见主营产品/产品兴趣，然后原生取消并DOM窗口0，停止会话无失败。没有提交实际客户导出，事后只读查询任务仍0且私有导出目录文件0。证据.scratch/customer-export-capability-browser.json；环境文档说明本地路径、可选能力以及queue=false暂停语义。全项目目标保持active；OKKI导出格式、正式HTTP下载、新分类导入取证、21字段映射、重复更新、公海、检索、评分等后续项未完成。

2026-10-11 客户导入首批字段映射实施：新增公司网址、国家地区、座机、公司备注、联系人职位、LinkedIn、Twitter，共18个映射字段。独立customerImportRecordInput用于预览与持久化快照解析，避免普通建档schema剥离新字段；实际writer保存既有company/contact列，无数据库迁移。公司网址允许无协议输入并补HTTPS，保留路径，从网址推导域名用于已有重复检查；显式域名与网址不一致、非HTTP协议和带凭据网址拒绝。国家本批原样保存，尚未实现OKKI规范表的250项标准化。座机保留前导零，备注保留换行，联系人仍独立校验创建权限。
预览及文件测试8项42断言通过，API/App类型检查通过。唯一自有空数据库中真实XLS/XLSX文件导入并核对七个字段及关联联系人持久化，撤回contact创建权限后带联系人预览被拒绝，万行任务持久化/实际25行运行/取消/公司创建撤权仍通过，1项25断言；自有数据库删除并查询确认不存在，回执customer-import-file-integration-result.json。测试补齐contactCreated事件替身，仅Agent触发替身，数据库和权限使用真实服务。
构建.next-customer-import-fields-20261011，BUILD_ID u09KWf4tgC2fFV_JciSmi，1127源码文件哈希无变化，发布前再次核对后切换并重启已验证本地监督进程52376，API健康database up。BSK fzys在真实已登录3200客户设置，上传自有CSV并原生设置8个映射，预览1条可导入、0错误。首轮底部Twitter选项因可见位置误点成LinkedIn，服务端重复映射校验正确拒绝；改用原生End/Enter选中Twitter后预览通过，不修改校验规则。未提交实际导入任务，返回客户列表，停止会话失败列表为空；证据customer-import-rich-browser-result.json。源OKKI未写入。
本批不是21字段导入整体完成：公司简称、编号、地址、Facebook、性别、联系人备注，国家规范、标签/阶段/来源关联、多联系人合并、重复更新、公海目标及源站字段匹配实际行为仍需补齐。整体目标保持active。

2026-10-11 国家地区导入规范实施：读取此前只读下载的OKKI公开模板全部国家规范250行，并验证XLSX SHA与原取证一致，完整保存四列原值及URL/SHA/sheet lineage到packages/db/src/customer-import-countries.json。独立从原工作簿逐字段重读对比已安装数据1000字段一致，证据okki-import-country-table-verification.json。与现有地区数据相比存在XK/XKS及TW/TWN差异，本批使用模板规范，不改已有大洲归属或推测新归属。
新增resolveCustomerImportCountry按NFKC、trim、大小写解析中文/英文/两位/三位代码，空值允许，未知或歧义拒绝。原模板CD和CG英文均为Congo，初始化首轮发现歧义后保留原表，将该别名标为不可唯一解析；两国家自身中文/代码仍有效。预览规范化到源中文，writer重新验证并同时持久化country和countryCode，不依赖任意原始输入。无法识别预览提示使用模板规范；OKKI服务端如何处理模糊英文名尚未实测，此拒绝策略属于本地确定性处理，不能称原站行为已验证。
国家表/预览/Excel文件10测试2050断言通过；实际唯一自有数据库XLS chn保存中国/CN，XLSX XKS保存科索沃/XK，关联联系人及七字段保存、权限撤回、万行任务与取消回归1项25断言通过，清理独立查询确认数据库不存在。API/App类型检查通过。构建.next-customer-import-countries-20261011，BUILD_ID -L2dA2j8OWrDV0lBW3OLi，1129源码哈希无变化，发布前再次核对后切换，仅重启已验证自有进程，监督PID11516，健康database up。
BSK ejtk真实已登录3200页面上传自有三行CSV，原生选择国家映射并预览chn/XKS/Congo，共3条可导入2条错误1条，歧义地区错误提示存在。未提交任务、未导入实际客户，返回客户列表并停止会话无失败；证据customer-import-countries-browser-result.json。源站没有写入。规范解析本批已实现，其余缺失模板字段、关联值解析、多联系人、重复更新、公海导入、源行为差异及整个目标仍未完成，保持active。

2026-10-11 客户阶段导入实施：公开OKKI模板客户阶段列接入独立customerStageName映射，当前19项。customerImportStageResolver索引实际配置，NFKC/trim/大小写匹配唯一名称，未知或同名歧义拒绝，不自动创建阶段。预览查询当前配置一次，保存标准名称、stage ID及version进导入行快照；writer同一Serializable事务读取该ID并检查名称及version，配置删除/改名/更新会使该行失败，避免映射到新同名身份。空白不设阶段，旧无阶段任务兼容；既有公司创建权限与联系人独立权限保持，无迁移或角色扩权。原站字段匹配界面与阶段变更处理未实际上传验证，名称解析及版本绑定属于本项目已实施行为，不能称全部源行为一致。
阶段/预览6项19断言及CSV/黑名单/hash/报告/进度9项30断言通过。实际唯一自有数据库XLS/XLSX关联配置阶段，待执行任务创建后真实改名并递增version，运行记录阶段变更错误且公司仍2；原名预览0有效，新增同名配置后预览也0有效，原七字段/国家/联系人/万行任务/取消/撤权回归1项29断言通过。自有数据库删后查询确认不存在，回执customer-import-file-integration-result.json。API/App类型及tRPC生成通过。
构建.next-customer-import-stages-20261011，BUILD_ID aagjYIgSU9ymyFgCt0lB2，1130源码哈希无差异，发布前核验后切换并仅重启已验证自有进程，监督PID84300，API健康database up。BSK ngrq真实已登录客户设置上传自有两行CSV，原生选择阶段字段并校验，空白有效、未知名称错误，共2可导入1错误1，阶段错误存在。没有提交任务或导入实际客户，返回列表，停止无失败；证据customer-import-stage-browser-result.json。简称/编号/地址/Facebook/性别/联系人备注没有实际字段，本批未通过自定义备注代替；这些需连同模型/详情实现，另外标签/分组关联、多联系人、重复更新、公海及其他完整目标继续active。

2026-10-11 联系人导入详情实施：Contact新增可空facebookUrl/gender/notes三列，迁移20261012140000_contact_import_details仅ALTER ADD COLUMN，不改变原列、角色或关系。联系人create/update契约支持三字段，Facebook拒绝非HTTP/S、凭据和非法URL，空值允许清空；性别暂保留模板原字符串（示例男），32字符上限，不推断源站完整枚举；备注10000字符且保留内部换行。这些长度/网址校验是本地输入策略，源具体边界未验证。byId返回三列，普通联系人写入/更新及导入writer真实保存；独立导入schema和22项映射避免丢字段。详情复用现有InlineField展示Facebook及性别，Facebook社交链接可显示；新增ContactNotesField多行输入，显式保存/取消，沿用联系人update权限，无useEffect，query更新后按记录/备注key复位。只读使用readonly textarea。未改Agent推断逻辑。
独立输入/预览1项8断言通过，真实唯一自有数据库XLS/XLSX写入新三字段并逐列核对；使用实际ContactsService.update和实际AccessService requestContext修改多行备注/性别/网址并清空为NULL，撤销联系人权限后新contacts.update上下文拒绝。含既有国家/阶段/七字段/联系人/万行任务/取消回归1项34断言通过，自有数据库删除并查询确认不存在。该测试保留Agent触发替身，普通Contact更新未调用其他外部依赖；不替代生产HTTP认证或陈旧请求并发撤权证明。
迁移演练使用工作库私有PGDMP备份恢复独立随机克隆，原140表行数和除新列外逐行摘要一致，新联系人列默认NULL，实际Prisma migrate deploy/diff无差异，克隆删除并查询确认不存在。回执contact-import-details-rehearsal-result.json保留备份SHA及数据/源schema/migration lineage。部署工具再次核验最新构建每文件SHA、备份与演练SHA、成功隔离测试及仅一个待应用迁移，部署工作库后schema diff0、待应用0、失败0。根.env保持不变，未操作远程库。
API/App类型、Prisma生成及tRPC生成通过；构建.next-contact-import-details-20261011，BUILD_ID Id0_u2yOTp-YFutVvlgn1，1132源码哈希无变化，部署核验后仅重启自有监督进程90776，健康database up。BSK lppy真实已登录3200上传自有CSV原生选择联系人/Facebook/性别/备注，普通网址有效、javascript无效，共2可导入1错误1；首轮联系人列原生误选Name触发重复映射拒绝，重新读取快照并选Contact后通过，没有弱化规则。未提交导入任务。
真实联系人列表原生打开首行及概览，独立DOM验证Facebook、性别、联系人备注三个字段，多行textarea与权限状态可见；原生填入自有两行未保存草稿，保存按钮出现，原生取消后textarea回到空且保存按钮消失，未调用保存或修改实际联系人。回执contact-details-editor-browser-result.json明确saved=false，contact-import-details-browser-result.json submitted=false；关闭详情返回列表、停止会话无失败。此证据证明当前登录角色页面显示、草稿及取消，不证明完整跨角色或浏览器实际保存；实际保存由隔离数据库服务测试补证。源OKKI未写入。简称/客户编号/详细地址、标签/分组关联、多联系人合并、重复更新、公海及原始目标其他项仍未完成，保持active。

2026-10-11 公司导入详情实施：Company新增可空shortName/customerNumber/address列，迁移20261012150000_customer_company_import_details仅新增列。create/update契约及真实CompaniesService保存三字段，byId返回，update snapshot及三个审计白名单精确包含新字段，并在同一事务追加前后值。简称200、手动编号100、地址2000字符为本地边界，原站边界未实测；编号用文本保留前导零，不新增唯一约束，不猜测源站重复编号策略。公开模板所述开启配置后的自动编号仍没有配置/并发/迁移规则证据，保持未完成，未用手动编号替代自动编号要求。
导入映射25项，快照经既有create扩展schema保留新字段，writer保存独立三列。详情显示简称/编号InlineField以及多行CompanyAddressField，地址显式保存/取消，沿用company update权限，无useEffect；操作历史及公海变更历史补齐三个中文/英文标签。初次实际更新测试暴露审计第三层白名单遗漏导致Zod拒绝，补齐精确字段后重跑；首次App类型/构建因公海历史标签缺失失败，补标签后新独立r2构建通过，失败构建没有部署。
纯输入/预览1项4断言通过。唯一自有完整schema数据库中XLS/XLSX实际导入三字段，编号单元格真实数值123配Excel格式000000，保存000123；两行地址保持换行，既有国家/阶段/联系人/万行任务/取消/撤权回归1项34断言通过。实际CompaniesService create/byId/update及审计1项27断言：创建读取三字段，更新前后快照真实记录；故意拒绝历史写入后分类及三字段一起回滚；清空为NULL；撤回update后三字段更新请求拒绝且仍NULL。三组原审计回归6项110断言通过。运行器仅在自己的随机空数据库加载三个明确新增列迁移，源55441基库未修改；测试结束独立查询确认自有库不存在。
工作库备份恢复随机克隆演练140表原字段逐行摘要及行数一致；新三列只在company摘要中排除，其他表完整校验，新三列默认NULL。实际Prisma迁移/schema diff0、克隆删除并确认不存在，回执company-import-details-rehearsal-result.json含备份SHA/源schema/migration lineage。部署前再次核验新构建每文件SHA、演练/备份、成功隔离测试及仅一待应用迁移，部署后pending0/failed0/schema diff0。根.env不变，未碰远程库。API/App类型、Prisma及tRPC生成通过。
新构建.next-company-import-details-r2-20261011，BUILD_ID X9aE9fACmY5WBYDTABjQq，1133源码哈希无变化，发布前校验后切换，重启仅已验证自有监督进程108424，API健康database up。BSK btrt真实已登录3200客户设置上传自有CSV，原生映射简称/编号/地址，预览1有效0错，未提交实际任务。列表首次定位误选一行复选框，独立DOM确认选中并原生取消，selected0；重新读取稳定页面并点击公司名称打开详情及概览，显示三个字段。原生填入两行未保存地址草稿，保存按钮出现，取消后恢复空且无保存按钮，没有保存实际公司。证据company-import-details-browser-result.json与company-address-editor-browser-result.json明确submitted/saved=false；关闭详情返回列表并停止会话无失败。原站OKKI未写入。
当前21列模板还有标签及公海分组关联未接入；多人联系人合并、重复更新、公海目标、自动编号、列展示/导出以及跨角色源行为等完整要求仍未完成，目标保持active。

2026-10-11 标签导入实施：公开模板分号列接入tagNames，26项映射。customerImportTagResolver按已有可见配置索引，NFKC/trim/大小写匹配，英文/中文分号分隔、按ID去重且保留首出现顺序。单次最多100个输入标签及单名称100字符，属于本地与现有标签编辑边界一致的策略。只加载customerTagReadScope当前用户的企业标签及本人个人标签，不读取他人的个人标签；未知/不可访问/同名歧义统一提示，不自动创建标签、不任意优先选择企业或个人标签。配置名称自身含分号时无法用当前分隔列无歧义表达，原站是否支持转义尚未验证，保持差异记录。
带标签预览额外要求company read/update，沿用现有标签assign编辑权限而不扩大create权限；空白标签不新增编辑要求。预览保存规范名称和ID/version/scope/ownerId快照，writer同一Serializable事务重新请求update上下文、核对当前可见配置全部快照，再用现有requireCustomerAssignmentAccess检查新客户实际read/update范围，在update上下文实际createMany关联，createdById记录操作者。任何配置变化、不可见或失败都不会留下客户/联系人半条数据。无需迁移。原站字段匹配后的标签创建、同名选择与版本变化行为未上传验证，本批是已实施本地行为，不能声称全部源行为已验证。
解析器1项6断言、既有预览/黑名单/hash/阶段回归9项33断言通过。实际唯一自有数据库XLS/XLSX导入同时保存企业及本人私人标签，重复标签只写两项且actor正确；隐私/未知/同名三种预览拒绝；真实改名增version、转移个人标签owner后待执行行失败且company仍2；撤回update后预览/执行均拒绝，关联仍4；故意给关联表加拒绝约束时实际runner失败，company及关联均不增加，事务回滚；还验证已有公司/联系人字段、国家、阶段、万行任务/取消/撤权，1项50断言通过。失败约束随后删除，自有数据库最终删除并独立查询确认不存在，回执customer-import-file-integration-result.json。编辑权限撤回后的任务本批证明执行拒绝，不宣称终态自动FAILED或取消，原import恢复行为保留。
API/App类型和tRPC生成通过；构建.next-customer-import-tags-20261011，BUILD_ID 0QRwNzts8lcdiWj7PD6pS，1134源码SHA无差异，发布前复核后切换并重启仅自有监督进程80812，健康database up。BSK wsfd真实已登录3200上传自有两行CSV并原生映射标签，空白有效、未知标签错误，共2可导入1错误1，统一标签错误存在。未提交任务或修改实际客户，返回列表并停止会话无失败；证据customer-import-tags-browser-result.json。真实有效标签关联由隔离SQL测试补证，浏览器本批未验证实际成功提交。源OKKI没有写入。
21列模板还缺公海分组及公海目标；多人联系人合并、重复更新、自动编号、检索/评分/源跨角色行为，以及邮件等完整目标其他项仍未完成，保持active。

2026-10-11 同公司多联系人导入实施：公开OKKI模板明确“同一公司有多个联系人时，请分多行录入，保持公司信息一致”。新增customer-import-grouping按规范化公司名关联本次文件中的有效行，保持首有效行recordNumber作为内部groupRootRecordNumber快照；公司字段不一致、后续无联系人、重复联系人邮箱、不同名重复域名逐行报错。名称NFKC/trim/大小写处理、冲突错误方式和无联系人重复行策略是本地实施策略，源站完整身份匹配及边界未上传验证，不宣称全部行为1:1。服务先完成国家/来源/阶段/标签规范化与黑名单检查，再分组；首行无效时后续有效行可成为新的根行，清除旧关联号，避免引用失败预览行。

writer只有根行创建Company、检查一次新增客户容量及写入标签；后续行只能引用同一actor同一job已IMPORTED且更早的根行，重新校验公司快照、真实importRowId关系、当前公司read范围、owner仍为操作者、PRIVATE状态和回收生命周期锁，不根据库中同名/域名关联。联系人仍独立申请contacts.create并在同一Serializable事务创建、关联、更新导入状态；primaryContactId为空才设置，首个联系人保持。根行失败、客户转移/移公海时后续行不写入；权限撤回拒绝执行并保留现有可恢复待处理状态。只有根行投递companyCreated，所有新联系人分别投递contactCreated，保持既有租约与事件恢复机制。无需数据库迁移。job结果追加shared companyId，导入预览增加联系人列、根行关联提示、预计客户数及联系人数，确认框使用有效记录及实体数量，不把联系人行数称为客户数。

分组/预览/黑名单纯测试8项33断言通过。新的唯一自有真实数据库集成1项51断言：XLS及XLSX两联系人共一个Company，在数量上限仅能再创建一个客户时仍能完成两个联系人；主联系人不替换、同请求/重复run无重复记录或事件；26联系人跨两批只创建一个Company、一个companyCreated及26contactCreated；联系人create和company read各自撤回后第26行拒绝且仍PENDING，恢复权限后可继续；转移给他人或移入公海后剩余行FAILED且联系人仍25；故意让第二联系人插入违反CHECK时首客户/首联系人保留、第二行事务回滚且PENDING，移除故障约束后重试完成且公司事件只一次；与已有客户域名冲突时两行均FAILED，已有客户无新增联系人；首行黑名单拒绝后有效行重建分组并创建一个客户两联系人；根行无联系人、后两行各有联系人且同一标签时只写一个标签关联，首个实际联系人为主联系人。首次公海测试遗漏poolEnteredAt被数据库原有约束拒绝，补齐测试状态后通过，没有弱化数据库约束。事件触发使用计数替身，此证据不代表外部Agent已完成研究或跨进程严格一次投递。回执customer-import-grouping-integration-result.json证明测试库已删除并查询不存在。

既有文件/国家/公司字段/联系人字段/标签/阶段/万行任务/取消/撤权真实数据库回归1项50断言通过，自有库清理确认。初次API类型检查发现新测试Prisma日志泛型推断不一致，补显式Prisma.LogDefinition[]后API及App类型检查通过，tRPC生成31 routers/375 procedures。新构建.next-customer-import-grouping-20261011，BUILD_ID JWIAs7v8I_9HrfIXfhofV，1135源码SHA无变化；发布前逐文件复核后切换，仅停止已验证自有监督进程80812及其后代并启动新监督进程28444，API健康database up。根.env未修改，无数据库迁移。

BSK svyv真实已登录3200原生上传自有三行CSV，原生映射联系人名/邮箱/详细地址并预览，DOM独立确认共3条可导入2条错误1条、预计1个客户2个联系人、两联系人姓名及关联第2条客户提示，公司地址冲突错误存在。没有提交任务或修改真实客户，返回客户列表并停止BSK会话；证据customer-import-grouping-browser-result.json明确submitted=false/sourceWrites=0。真实创建由隔离数据库服务测试证明，浏览器成功提交和跨角色源站行为仍未补证。源OKKI没有写入。

多联系人基本创建本批已实现，但重复更新、公海目标/分组、自动编号、完整搜索/评分/列展示/导出及跨角色对照、邮件等原目标剩余要求仍未完成，目标继续active。

2026-10-11 公海导入目标与分组实施：既有只读OKKI导入页面证据包含客户列表/公海目标，公开模板包含公海分组列。新增可选target PRIVATE/PUBLIC，默认与旧任务保持PRIVATE；快照importTarget单独保存目标，poolGroupName/poolGroupSelection保存实际已有分组ID/name/parentId/version，映射现27项，21项公开模板字段均已有对应输入。此为字段覆盖，不能证明源站所有解析/权限/布局一致。已有CustomerGroup是私海/公海共用配置，空白导入分组不新增membership；唯一名称解析使用NFKC/trim/大小写，未知/歧义拒绝、不自动创建分组。共享配置、名称边界50、默认未分组、公海MANUAL入海方式均沿用本项目模型或本地策略，源实际导入后的默认分组/入海方式与转义未验证，仍是对照保留项。

沿用customer_pool read/create/update独立授权，无新角色或授权迁移。中间件customerImport八个已知入口允许普通company create或customer_pool create(all)，只提供当前actor的任务/行scope，Company/Contact默认不可读写；实际preview/runner/writer再按文件快照目标请求新权限上下文。公海要求read/create均all，禁用精细权限时要求现有owner/admin；目标上下文只读写本操作者导入行所属且仍PUBLIC未回收的Company及其Contact/标签/分组，不覆盖其他公海客户。公海标签/分组额外要求既有公海update(all)，联系人仍独立要求contacts.create。没有company create的专用公海角色可导入PUBLIC，不能导入PRIVATE。所有任务读写均绑定createdById，其他成员不能读取任务。history/job/errors保留上传者自己的快照数据，实际客户关联受scope过滤。

根行直接创建PUBLIC、ownerId=NULL、poolEnteredAt当前时间、poolEntryMethod=MANUAL、source=IMPORT，不经过虚构私海释放，不计算成员私海持有数量。同一Serializable事务保存分组/标签/首联系人及customer.import.public_create审计，记录actor/job/record/group；失败回滚客户/联系人/关联/审计。关联行仍只能引用同job根行且当前目标PUBLIC/ownerNULL，客户被领取或回收后不再添加联系人；各联系人owner沿用当前导入操作者，不引入新的归属迁移规则。私海沿用已有权限、持有上限和写入方式。事件按目标重新核对客户/联系人且独立核对contacts.create，避免私海assert错误拒绝正常公海记录。目标加入幂等hash，但PRIVATE省略额外键，保持旧请求hash兼容；同requestID改PUBLIC/PRIVATE拒绝。目标不存在或非法时仍拒绝，不自动猜测公海权限。首次完整快照解析会令其他字段损坏在任务目标读取阶段终止，已用实际坏数据测试复现并改为只校验importTarget字段，字段损坏仍由writer逐行Zod校验后记FAILED。

界面沿用共享Select，增加导入到客户列表/公海，权限隐藏或禁用不可用选项；仅公海角色可进入客户设置的导入页，不额外开放其他配置。切换目标清空预览/错误/请求ID，预览时固定已选目标；提交和创建按钮检查预览目标与当前目标一致，撤权时不自动转移旧预览到另一目标。公海分组字段仅在PUBLIC时可实际使用，私人目标遇有值逐行提示。确认框显示目标及客户/联系人数量。无需生产数据库迁移或环境变量修改。

唯一自有数据库真实集成1项49断言，通过实际accessDatabase生产代理和实际AccessService，包括外层中间件权限上下文：专用公海角色无company create时真实落库一个PUBLIC客户、两联系人、一个分组/标签和一个审计，持有上限0仍可创建公海；主联系人/共享companyId正确，重试不重复公司/联系人。用真实AgentTriggerService和请求用户上下文保存四个AgentTask（brand/company-profile及两identify），重复run仍四个；隔离测试显式AGENT_BRIDGE_SECRET为空，不调用真实Agent网络或发送邮件。其他公海记录在目标上下文查不到、其他actor任务读不到；改目标同请求拒绝、无私海创建授权的PRIVATE预览拒绝。未知/同名分组预览错误，版本/名称真实变更后待执行行FAILED且不建客户；公海create/update/read与contact create分别撤回后执行拒绝且无新增，恢复可继续；分组关联故意CHECK拒绝时客户/审计回滚，解除约束后重试成功。26联系人跨两批仍只一个公司及两公司AgentTask/26identify；批次间被领取后第26行FAILED，联系人仍25。坏非目标字段保留合法PUBLIC目标后逐行FAILED，不终止任务恢复。测试基库缺回收箱表的初次失败已补对应原迁移，仅在随机测试库加载；故障CHECK使用NOT VALID避免验证旧关联行，解除后正常；错误使用不存在AgentTask.contact关系已改用真实contactId集合计数。没有弱化生产约束。

自有测试数据库删除并独立查询不存在，回执customer-import-pool-integration-result.json；原私海多联系人1项51断言和文件/国家/阶段/标签/公司/联系人/万行/取消/撤权1项50断言回归通过，所有自有库清理确认。纯目标hash/分组/预览/黑名单/分组回归11项46断言通过，API/App类型及tRPC生成31 routers/375 procedures通过。生产结构没有变更，原55441基库也未修改。第一构建未部署；坏快照恢复修复后独立r2构建.next-customer-import-pool-r2-20261011，BUILD_ID q8VWjU2ItrP3Q4gHTIdUn，1138源码SHA无变化，发布前逐文件复核后切换，仅重启验证的自有监督进程28444及后代，新监督25048，API健康database up。

BSK flmi真实已登录3200原生上传自有两行CSV并映射公海分组，PRIVATE预览空白行有效、非空分组行提示目标错误；原生切换PUBLIC独立DOM确认清掉旧预览，重新预览空白有效/未知分组错误，共2可导入1错误1、预计1客户0联系人。原生打开提交确认框验证明确导入到公海及实体数量，原生返回，没有点击创建任务。返回客户列表并停止会话无失败；回执customer-import-pool-browser-result.json明确submitted=false/sourceWrites=0。实际创建由隔离数据库/访问代理/AgentTask测试补证，浏览器未提交真实数据。OKKI源站没有写入。

公海基本创建/分组本批已实现；仍需补证源默认组/入海方式/真实匹配行为、各目标已有客户更新策略、领取后的联系人归属和跨角色规则。重复更新、自动编号、完整搜索/评分/列展示/导出，以及邮件等整体剩余要求继续active，不以21列输入覆盖或局部测试作为1:1全部完成证据。

2026-10-11 客户数字自增编号实施：BSK只读打开企业管理的判重设置和字段显示→客户管理→客户编号编辑窗口，记录实际可见设置，不修改字段或点击确定。客户编号当前判重/阻止保存，编号规则实际选择自增数字，另有自定义规则；原生取消并停止自有plfl会话无失败。判重矩阵提供客户编号/公司名称/简称/公司网址/传真/邮箱/座机/详细地址/联系电话九字段，允许保存/禁止保存/不判重；本账号编号/名称/网址/邮箱/座机/联系电话为禁止保存，简称/传真/地址不判重，邮箱全称模式。证据okki-duplicate-settings-current.json及okki-customer-number-settings-current.json。只读UI可证明当前配置，不能证明真实重复导入、空值覆盖、号码自定义规则或跨角色判重行为。

现有Company.domain及Contact.email数据库唯一约束使允许重复保存与更新关联需要完整迁移，尚未通过菜单伪装为已实现。本批先接通源账号已选的数字自增路径。新增customerNumberSequence单行数字序列，Decimal(101,0)仅作精确高水位存储，实际编号最多100位与本项目已有输入上限一致；新增迁移20261012160000_customer_number_sequence只创建空表，不改原客户/编号，不添加新角色。共享reserveCustomerNumber位于packages/db，手工CompaniesService.create、私海/公海导入根行、Agent create_company和邮件建档共同调用，仍处原有Serializable事务及权限/容量/黑名单检查之后；联系人分组后续行沿用客户号，不分配第二号。显式提供的编号保留文本和前导零；仅纯ASCII十进制整数参与最大值，文本编号保留且不参与自增；首次从已有公司最大数+1，后续原子INSERT ON CONFLICT按max(序列高水位,已有最大数)+1。显式数字创建或编辑也推进高水位，空值编辑保持现有清空行为。采用字符串/BigInt/PG numeric，超过JS安全整数仍精确；超过100位拒绝并整体回滚。

最大值聚合仅返回数字值/超长标志，不读取客户身份/备注等，也不会把隐藏客户记录开放给操作者；普通数据库scope继续限制实际Company/Contact。未自动改写历史号码或删除号码。首次并发测试实际遇到PG 40001被Prisma7.9原始查询包装成P2010，读取安装的adapter-pg源码确认driverAdapterError.cause.kind=TransactionWriteConflict后仅将此明确结构映射到既有P2034事务冲突，避免错误当成成功或弱化序列保护；普通API沿用冲突提示，导入保留租约释放/剩余行恢复语义。新自动数字不重复由序列串行更新及Serializable验证，显式人为重复编号仍未实现完整判重配置，不能把本批称为所有编号唯一策略完成。高水位不回退、初始1、ASCII纯数字及100位边界属于本项目实施策略，源端永久删除最大客户后的重用/混合文本/长度边界尚未实测。

唯一自有空数据库真实集成1项38断言：实际生产accessDatabase代理及实际AccessService、CompaniesService、导入服务、Agent create_company.execute、fileMailThread函数。隐藏归属客户的0009007199254740993原值保持，普通用户新建获得精确下一值；文本和显式带零数字保存且推进高水位；私海两个联系人共一个编号且重复run无额外编号，公海owner NULL也共享递增；导入第二联系人邮箱冲突时客户/编号一并回滚；显式编辑大数字推进序列且清空保持NULL。12个真实并发事务经明确P2034重试获得连续12个不同数字，故意抛错回滚不消耗编号；Agent直接建档及真实邮件归档函数创建获得紧接的两个编号，重复归档只一个客户；撤回create前申请新上下文被拒绝且序列/客户不变；100位最大数字再分配及101位历史数字均失败且序列回滚。没有发真实邮件或启动模型推理，Agent工具直调证据不代替eve审批UI/跨进程投递证明。回执customer-number-integration-result.json证明测试库删除并独立查询不存在。

原XLS/XLSX/万行导入/字段/取消/撤权1项50断言、公海范围与AgentTask1项49断言、多联系人跨批/故障回滚1项51断言、普通客户分类/编号编辑/清空/audit1项27断言全部回归通过。Agent邮件归档单元4项13断言通过，原fixture缺既有容量锁executeRaw及新增编号queryRaw的替身已补齐；真实编号正确性由上述真实数据库测试证明，不使用单元替身作为SQL序列证据。API/App/Agent类型及涉及文件格式检查通过。

迁移演练：当前工作库私有PGDMP备份约201.7MB恢复随机自有克隆，140张原表行数及完整逐行摘要一致，无字段剔除，新增序列表为空；真实Prisma migrate deploy及schema diff通过，克隆删除并查询不存在。回执customer-number-rehearsal-result.json保留备份/migration/schema SHA和完整证据链。工作库尚待经过独立新构建SHA复核后正式部署。

整体目标继续active：编号自定义规则和可配置判重及真实重复更新尚未完成；源站精确匹配/覆盖/角色范围，以及原客户与邮件功能所有保留项仍需补齐，不以本批数字路径通过为1:1整体完成。

正式本地部署补证：新构建.next-customer-number-20261011，BUILD_ID w55klc4f4TaeyWBB04xE9，1209份源码SHA无变化，本批构建快照额外覆盖apps/agent/agent以绑定新增共享调用路径。部署检查再次逐文件核对源码/BUILD_ID、备份SHA及演练SHA、独立编号集成通过/数据库清理、唯一待应用迁移；预检ready=true后真实部署编号迁移，schema diff0、待应用0、失败0。切换构建并仅停止已验证自有监督进程25048及5个后代，启动新监督17384，API健康status ok/database up。根.env及角色没有修改，原客户没有批量改号。

BSK lnvt真实已登录3200客户设置原生上传自有三行CSV并映射编号/联系人名/邮箱，预览3条可导入3条错误0条，预计2客户2联系人；独立只读DOM验证自动生成提示、手填编号保留、多联系人共用及关联第2条客户均存在。首轮浏览器验收脚本误把预期提示写成“同第2条客户”，DOM证明实际为“关联第2条客户”，仅修正测试文本并完整重新预览后通过，没有改生产逻辑。没有提交任务/实际客户导入，返回客户列表并停止自有会话failed=[]。回执customer-number-browser-result.json明确submitted=false/sourceWrites=0。真实保存/并发/回滚由隔离数据库38断言证明，浏览器本批未提交真实数据。OKKI源站没有写入。

数字自增路径已部署，但自定义编号规则、可配置判重允许重复涉及的唯一约束/调用方迁移、重复导入的既有记录更新及权限范围、评分/搜索/导出/完整布局和邮件保留项继续未完成。目标保持active。

2026-10-11 补齐编号创建入口：CompanyDirectoryService 的联系人/Google 自动公司创建只在 createMany 实际新增一条时，在同一事务内分配编号；跳过已有域名不消耗编号。API MailLeadIntakeService 的实际邮件建档也在创建 Company 的事务内分配，已关联线程不重复分配。Contacts 和邮件入口将编号超限转换为现有 HTTP 业务错误。没有新增接口、角色或数据库迁移。

真实数据库测试扩展至 53 个断言，覆盖实际 ContactsService 创建公司、同域名第二联系人复用、API 手动邮件建档与同线程重试，以及两个入口在联系人数据库 CHECK 故意失败后的公司/编号回滚；失败邮件的线程未关联。测试运行于随机自有独立数据库，删除后查询确认不存在。邮件建档单元测试 5 项、20 个断言通过；两个成功 fixture 补齐事务锁及编号查询替身，SQL 正确性仍由真实数据库证明。API 类型检查及五个相关文件格式检查通过。新增 API 生产逻辑已随独立工作区服务重启加载；前端未修改，无需新界面构建。

用户明确要求独立公司工作区和数据库：创建 OKKI Test（slug okki-test）及 crm_ingcho_preview_isolated_c174cd8e6ee745838ace16f90eee609b。仅从原库复制空结构、迁移历史及 Eric 本地登录身份和 credential 账户，未复制 OAuth 令牌、会话、客户、联系人、邮箱、邮件或任务。原工作库保留。根 DATABASE_URL、监督进程的 API/App/Agent 均切到独立库；根配置和运行配置均关闭真实发送、自动同步和后台 Agent 任务。新增启动保护拒绝独立工作区配置开启外部邮件。运行验证 isolated-runtime-verification.json 证明独立组织、客户/联系人/邮件/任务各零条、API database up、登录页 HTTP 200；该证据不代替用户重新登录或完整浏览器验收。

后续判重迁移不能只删除 Company.domain 和 Contact.email 唯一约束。当前依赖唯一域名/邮箱的目录推断、Google 匹配与联系人 upsert、Google 会话及日历映射、抑制域名清理、API/Agent 邮件建档和 Agent 创建工具均需迁移；多条命中必须停止自动绑定，不能改成任取 findFirst 或由 Map 最后一条覆盖。设置需有持久化版本、审计、执行时重新校验权限，阻止保存/允许确认保存/不判重必须贯通手动新建和导入，隐藏客户只能返回不泄露身份的冲突提示。此完整功能仍未完成，不以入口清单或测试通过替代实现。

2026-10-11 判重迁移开始改造自动关联：Agent mail-intake 新客户路径将邮箱/域名唯一查询改为最多读取两条候选。任一身份命中多条时返回未归档和明确选择客户/联系人的提示，不回传候选记录身份，不创建客户/联系人或消耗编号。单条和未命中仍沿用既有逻辑，按 ID 指定的关联和审批策略未改。此实现是自动绑定的本地安全策略，未以源站实际重复记录验证，不称为 OKKI 跨角色行为已一致。

Agent 单元 4 项、21 个断言覆盖两类歧义及无写入；真实随机独立数据库测试临时移除对应唯一索引并创建同邮箱两联系人、同域名两公司，实际 fileMailThread 均拒绝关联，原线程 contactId 和序列不变。随后删除自有重复 fixture 并恢复索引；完整编号/权限/导入回归 59 断言通过，测试库删除且查询不存在。API/Agent 类型检查通过。实际本地工作库和保留原库的唯一约束均未移除；其余调用方迁移、持久化判重配置、允许重复提交及重复更新仍待实现。

部署时发现 PowerShell 后台启动包装未传递 --agent-built，实际旧进程使用 development。修正为显式 JSON 参数传递及参数校验，新监督进程命令行确认 --supervise --agent-built；重新构建 Agent 后再确认运行模式和健康，不能以请求了 built 参数作为部署成功证据。

构建启动后额外发现 eve 的 filesystem world 与 PostgreSQL 独立，旧目录恢复了 404 个历史运行。立即停止自有 Agent 并暂用前后端模式，原目录没有删除。读取安装版本 world-local 的 WORKFLOW_LOCAL_DATA_DIR 设置后，为独立测试工作区固定单独目录 .pi-runtime/workflow-okki-test，重新构建启动；必须同时核验数据库和文件运行历史的隔离，不能只用空 AgentTask 表证明没有旧框架任务。

进一步实测上述环境变量没有生效：安装版本 application compiler 明确生成 dataDir=resolveLocalWorkflowWorldDataDirectory(process.cwd())，固定 .eve/.workflow-data。再次暂停旧目录 Agent，改为从全新 .pi-runtime/agent-okki-test 复制源码、共享只读依赖 junction、独立构建和启动；没有复制 .eve/.output 或任何工作流历史。最终 BUILD 输出位于独立目录，eve/v1/health 返回 ready，新历史目录只有 version.txt、无运行记录，客户/联系人/邮件/AgentTask 仍各零条，API database up、登录页 200。isolated-runtime-verification.json 已增加 Agent ready 与独立工作流历史为空的检查。旧目录及其历史保留。后续 Agent 部署必须同步独立目录源码，不能只修改原目录后声称新运行已加载。

2026-10-11 继续判重调用方迁移：API MailLeadIntakeService 邮件建档改为邮箱/域名至多查询两条，歧义时返回通用 ConflictException，不选择任一客户，也不回传候选身份。保留未命中为 null，避免 existingCompany===null 的创建事件及结果状态被 undefined 误判；首次回归捕获此问题后修正并重跑通过。Agent create_company 同样对多条域名/邮箱命中返回 created=false 和明确选择提示，无候选 ID；单条仍保留原重复提示、审批及权限规则。此步骤不开放重复保存，也没有移除实际业务库唯一索引。

真实隔离库两类重复 fixture 同时调用 API 邮件入口、Agent 邮件归档及实际创建工具，均拒绝自动关联；线程与编号不变。完整真实编号/权限/导入回归 65 断言通过，测试库删除确认；API 邮件单元 5 项20断言、Agent 邮件单元4项21断言通过，API/Agent类型和四文件格式检查通过。没有真实发信或模型调用；直接调用工具不替代 eve 审批端到端证明。新增独立 Agent 源码复制 SHA-256 一致性校验，支持 --refresh 保留工作流历史；部署前停止自有监督进程、同步新源码并独立构建启动。完整判重配置、目录/Google 其余调用方、唯一约束迁移、重复更新及原客户/邮件保留项仍未完成，目标保持 active。

2026-10-11 目录与普通客户创建迁移：CompanyDirectoryService 域名查找改为最多两条，多条返回不含候选身份的 ConflictException，要求明确客户。推断写入前按域名获取事务 advisory lock；新建预分配实际 ID，createMany 成功后按 ID 查询与分配编号，skipDuplicates 时才重新查询至多两条候选并要求恰好一条。避免今后允许重复域名后，写入成功又按域名任取其他公司。普通 CompaniesService 新建的邮箱联系人复用及域名重复检查也改为多候选歧义拒绝，保留单条旧行为。本批尚未开放允许重复提交，也未改变真实业务库唯一索引。

真实随机独立库回归扩展至70断言，重复域名时实际 ContactsService 自动推断拒绝；同邮箱/域名重复时普通 CompaniesService 拒绝；显式传入所选重复客户 ID 后联系人保存到指定客户、序列未增长。失败 fixture 首次变量与旧测试同名导致编译错误，改名后完整重跑通过；独立测试库删除确认。额外两项联系人黑名单/公海事务权限单元13断言通过，公海测试替身补齐既有回收生命周期查询与锁，不修改生产权限；真实 SQL 行为仍由独立数据库测试提供证据。API 类型和四文件格式检查通过。原库数据及约束未改，OKKI未写入。判重持久化配置、Google匹配/映射及联系人 upsert、唯一约束迁移、重复导入更新等仍未完成，目标继续active。

2026-10-11 Google 身份调用方迁移：新增 uniqueIdentityIndex，按规范化邮箱保留唯一记录并记录歧义，不再由 Map 最后一条覆盖。GoogleMatch 的已知联系人及回退查找、选定域名公司列表、Conversation 发件关联/未匹配邮件重新关联/头像、CalendarAttendee 映射均处理重复候选；日历参会人重复时 contactId 保存为空，其他唯一参会人仍正确关联。确定性邮箱比较统一大小写不敏感；此匹配及歧义处理是本地实施规则，没有以 OKKI 的真实重复客户或跨角色源账号补证。

Google 联系人持久化移除依赖邮箱唯一键的 upsert，改为邮箱事务锁、至多两条实时查询、唯一既有联系人复用或新增。多条或既有联系人已属于其他目标客户时抛专用 CustomerIdentityAmbiguousException，同步入口处理为未自动关联，不吞掉其他错误。目录重复异常同属该类型，便于同步识别。与未遵循同一事务锁的写入竞争触发 P2002 时，联系人事务回滚后重新查询，只有唯一且客户关系一致时返回现有 ID；根客户创建发生唯一冲突则重新执行禁止新建的匹配，避免循环创建和重复编号。根创建这一恢复分支未单独制造冲突验证，不能以已测试的联系人分支替代它。

管理员显式按域名清理改为查找全部该域名客户 ID，删除其邮件线程/日历记录，不任取一家公司；角色检查、其他域名记录与原 API 结果形状保留。没有在现有业务库或独立本地工作区执行清理，此行为仅在随机自有测试库验收。

真实数据库回归现为96断言：Google 多联系人/多客户拒绝匹配；唯一客户正常新建联系人且重复调用只一条；实际SQL读取后插入两条候选，保存查询拒绝任取联系人的竞争场景；另用临时部分唯一索引，在事务内读取后由另一连接抢先写入，引发真实 P2002，回滚后恢复唯一已有联系人且只一条。临时索引随后删除。Conversation recordOutbound 仅记录自有假邮件、未调用 SMTP，重复收件人线程无关联；relinkUnmatched 保留歧义线程；两个联系人不同头像时 thread 返回空头像。CalendarSync 使用假的令牌/客户端响应和真实匹配/数据库，写入一个事件、重复参会人无 contactId、唯一参会人关联正确；未调用 Google 或任何外部服务。域名清理先验证普通成员被拒绝，再仅在测试中临时设 owner，删除同域名两公司共4条线程/事件，保留其他域名线程/事件，随后恢复 member。测试库删除确认，原业务库唯一索引未改。额外API单元8项45断言、API类型与9文件格式检查通过；App类型及运行健康另行复核。没有新增 API 输入/输出字段或界面，无数据库迁移。

生产 apps/api 与 apps/agent 域名/邮箱 findUnique/upsert 的本轮扫描已无剩余命中，但此搜索不证明完整判重已实现，也不覆盖所有脚本、显式 SQL、旧测试、权限/策略版本和并发入口。移除唯一约束仍必须与完整持久化判重策略、确认允许重复保存、隐藏记录不泄漏及导入更新贯通后实施。原整体客户/邮件目标保持active。

本批部署补证：API/App类型检查均通过。仅停止自有监督进程46960及5个后代，启动106536，Agent从独立目录完成build并运行built模式；运行验证确认API database up、Agent ready、登录页200，客户/联系人/邮件/AgentTask各零条，独立工作流历史仍无运行记录，外部邮件关闭。没有前端源码修改，沿用既有前端构建。完整浏览器登录、真实 Google/SMTP 和 OKKI 源站重复行为仍未补证。

2026-10-11 演示数据及旧邮件回归调用方迁移：seedCompanies/seedContacts 不再依赖域名或邮箱唯一键进行 upsert，使用事务锁、至多两条候选查询和明确 ID 写入。新演示记录采用确定性 ID，已有唯一记录保留原 ID；重复候选及联系人属于不同目标客户时拒绝，不任取记录。新公司使用共享客户编号分配器，重复运行不分配新编号。仅客户和联系人验证了重复执行幂等，其他演示数据仍沿用原脚本逻辑，不能据此声称全 seed 幂等。脚本没有在现有业务库或 OKKI Test 工作数据库运行。

独立随机库真实 seed 测试 19 断言通过：首次生成公司/联系人及唯一数字编号，第二次保持 ID、所属客户和编号高水位；仅在自有测试库移除域名/邮箱唯一索引并创建重复候选后，脚本明确拒绝且无额外编号，随后恢复索引。测试子进程用 404 fetch 替身和空 Blob 配置，未访问或上传外部图标。测试库删除并独立查询不存在，回执 customer-seed-integration-result.json。

旧邮件集成测试改为按实际联系人 ID 查询结果，清理操作限定到本测试用户和其客户；增加数据库主机、端口及随机名称验证，验证未通过时 beforeAll/afterAll 均不写库。运行器增加独立 mail-center 模式，7 项 43 断言通过，覆盖转发建档、发件关联、列表筛选、批量状态、草稿附件、大小限制及拒收后重试去重。SMTP 使用替身，没有发送真实邮件；自有测试库删除确认，回执 mail-center-integration-result.json。

补齐前批 Google 根客户创建 P2002 恢复分支的真实数据库证明：事务已经新建客户并分配编号后，另一连接抢先写入相同邮箱且未关联客户的联系人；临时部分唯一索引产生真实唯一冲突，整个新客户事务回滚，重新执行禁止新建的匹配返回抢先写入联系人 ID、companyId 为 null。客户记录数量为零且编号高水位未增长。代理保留事务 isolationLevel 参数，没有以替身异常代替 SQL 唯一冲突。完整编号/身份回归现为 102 断言通过，自有测试库删除确认。API 与数据库包类型检查通过。

本批不涉及生产 API、Agent 或前端运行代码变更，无需重启服务；没有数据库迁移，也没有移除工作数据库唯一约束。完整判重持久化配置、九字段 CRUD、允许重复确认、导入更新及全入口规则执行仍需实施；客户和邮件整体 1:1 目标继续 active。

2026-10-11 传真字段贯通：新增 Company.fax 可空 VARCHAR(200)，创建/编辑输入执行 trim 和 200 字上限，空串或 null 清空，不将传真写入座机或联系人电话。CompaniesService 创建、详情选择、编辑快照、事务保存、操作历史及空字段合并采用实际 fax 字段。详情编辑沿用客户 update 权限，创建表单增加独立传真输入，历史及公海变更摘要增加中英文传真标签。此字段是源判重矩阵已经观察到的字段，不代表源端传真格式或所有字段显示规则已经验证。

Excel/CSV 导入映射及持久化快照、导入 writer 接通传真，允许映射项上限随实际字段增加至 28；同一客户多行的公司信息签名包含传真。即时/后台导出共用列契约，新增可选传真列、数据库选择及中英文标签，保留现有默认五列。以加号开头的传真仍执行既有 CSV 防公式前缀，不将号码转换成数字。未在独立工作区创建客户或提交导入任务。

真实独立数据库 CRUD 回归 28 断言通过，验证创建详情读回、修改历史、清空、撤权拒绝和历史失败回滚的传真保留。Excel 两种格式导入及任务回归通过，包括前后空格处理和超长传真预览拒绝；导出权限及 CSV 回归 47 断言通过，实际结果包含传真列和防公式前缀。各随机测试库删除并查询不存在。API/App/数据库包类型检查、15 文件格式检查及 tRPC 生成 31 routers/375 procedures 通过；具体回执仍保存于 .scratch。

迁移 20261012170000_customer_fax 仅在用户授权的独立工作数据库实施：先校验 root 配置/当前 profile/manifest 的同一隔离库身份和唯一待执行迁移，确认客户为空，制作 PGDMP 备份并保留 SHA-256；恢复到随机自有 clone，执行新增列，141 张原有业务表在排除新增列后行数与内容摘要一致，clone 删除确认。随后 Prisma deploy 及 schema diff 通过，实际隔离库原有数据摘要一致。原公司工作数据库未连接写入。

独立前端构建 .next-customer-fax-20261011，BUILD_ID sxL2NGA-rvHev8JxBCcEU，1211 源码文件摘要无变化；发布前逐文件校验并仅停止原自有监督进程及其后代，新监督进程 103732，API 86392、Agent 80084、App 48600。Agent 起动初期一次端口未监听，确认同一进程仍在运行后再次检查 ready，未重复启动。当前 API healthy、Agent ready、sign-in 200，客户/联系人/邮件/AgentTask 均零条，独立工作流无运行，外部邮件关闭。

BSK 自有 pjar 会话原生访问 /okki-test/companies 实际跳到 sign-in；只读取登录页 DOM，未尝试读取密码/会话或绕过登录，随后停止自有会话无失败。当前浏览器传真输入和交互验收仍缺已登录页面证据，不能以构建或数据库测试替代。完整查重策略配置、允许重复保存、唯一约束迁移、导入更新及客户/邮件其余范围继续 active。

2026-10-11 判重场景补证及共享执行核心：BSK 自有 bjvh 会话原生进入 OKKI 工作台、企业管理、判重设置，只读取两个标签，没有点击编辑或保存。客户标签仍为九字段，当前编号/名称/网址/邮箱/座机/联系电话 BLOCK，简称/传真/地址 IGNORE、邮箱 FULL；线索标签实际仅六字段：公司名称、公司网址、座机、邮箱、联系电话、社交平台，全部 BLOCK、邮箱 FULL。这修正了此前将九字段统一套入线索的潜在设计错误。完整只读 DOM 分别保存于 okki-duplicate-customer-readonly-20261011.json 和 okki-duplicate-lead-readonly-20261011.json；自有会话停止无失败，源站没有写入。

新增共享 customer-duplicate-policy 与 customer-duplicate-check，采用两个独立严格规则结构，拒绝在线索配置塞入传真等客户专用字段。默认矩阵采用本源账号已经观察到的配置，不能视为所有 OKKI 公司通用默认值。规则支持 BLOCK/WARN/IGNORE 和 FULL/SUFFIX，空值不参与比较；确认记录包含设置版本与输入、场景、排除客户和警告字段的 SHA-256 指纹，旧版本确认不能确认新规则，BLOCK 永远不会因确认而放行。返回结果仅含字段、状态及输入确认指纹，不返回匹配客户 ID、姓名、归属、数量或邮箱。

数据库比较通过参数化 EXISTS 聚合跨权限范围查重，联系人只检查其所属的已建档客户；目前本地将非 LEAD 类型视为已建档、包含私海/公海、排除回收箱，并支持排除明确的当前客户。文本比较采取 trim 后大小写不敏感的完整字符串匹配；网址同时检查已有 website 与明确域名值，未把不同路径自动合并；邮箱后缀使用完整 @域名、不同子域名不合并。社交平台当前比较本项目已存的公司 LinkedIn/Twitter 和联系人 LinkedIn/Twitter/Facebook。上述范围、格式、社交平台覆盖和排除规则属于本地明确实施策略，源端真实行为及更多社交字段仍未通过测试账号补证，不能称为已证明 1:1。

执行核心对设置取得事务共享 advisory lock 与行共享锁，对输入值按统一排序加事务锁，包括被 IGNORE 的实际写入值，邮箱同时锁完整地址和后缀，以便不同场景及模式的未来写入协作。写入应在同一事务调用 assertCustomerDuplicateAllowed；确认只允许 WARN，未确认时抛携带泛化判断结果的错误。该核心不代替调用入口的新鲜创建/编辑/导入权限检查，排除客户 ID 也必须由入口先验证其访问和编辑权限，不应直接开放为任意客户排除参数。

新增 CustomerDuplicateSettings 数据模型和 20261012180000_customer_duplicate_settings 迁移，仅在随机自有测试数据库加载，当前 OKKI Test 工作数据库未部署该迁移。配置服务已实现 owner/admin 或 settings read/manage all 权限、停用账号拒绝、严格验证、序列化版本比较、相同已保存配置幂等和审计原子保存；设置保存使用同一场景独占事务锁。并发原始 SQL 40001 被 Prisma 包装成 P2010 时，仅明确 TransactionWriteConflict 原因转换为配置冲突，其余错误保留。

真实独立数据库集成覆盖隐藏客户读不到但查重只返回重复字段、九/六字段矩阵、公海及本地回收/线索范围、确认后实际写入重复名称、未确认拒绝、旧确认失效、BLOCK 不可绕过、邮箱全称/后缀及子域名、损坏配置拒绝、共享设置锁、两连接并发创建只有一条、重试明确 BLOCK。配置服务另验证普通成员拒绝、只读设置权限不能保存、管理授权保存、幂等无额外审计、旧版本拒绝、撤权即时拒绝、审计 CHECK 失败回滚规则和版本、同版本并发配置只有一次保存/审计，以及 owner 权限和停用 owner 仍拒绝。所有测试只写随机自有库并删除确认，回执 customer-duplicate-integration-result.json；初次公海 fixture 因缺入海时间被真实约束拒绝，补齐 fixture 而未放宽生产约束。API/App/数据库包类型检查通过。

本批是完整判重功能的后端准备阶段，尚未注册配置路由或页面，也尚未接入所有生产写入入口。没有移除域名/邮箱唯一约束，没有发布“允许重复保存”菜单，没有改变当前运行预览的保存行为。下一阶段必须贯通普通创建/编辑、联系人、Agent、邮件/Google、私海/公海导入及配置界面，完成唯一约束迁移和隔离验收后再一起发布；原客户/邮件整体目标仍 active。

2026-10-11 03:24 补充：普通 CompaniesService 创建和编辑已在源码接入同一事务内的存储值判重，并在写入前重新检查实际创建/编辑权限。创建拒绝会回滚公司、联系人、编号及历史，不通知 Agent；编辑先校验目标客户授权，再读取其存储身份值。创建确认指纹不再包含每次重试不同的临时公司 ID，实际 WARN 确认重试已成功。编辑仅对本次提交的身份字段查重，客户类型改变时检查全套字段；此编辑范围是本地选择，源站行为未验证。旧邮箱/域名预检查及唯一约束仍保留，完整 WARN/IGNORE、其他写入入口和确认界面尚未完成。

共享查询改用参数化 PostgreSQL ANY 数组，值锁采用按桶排序的 1024 个事务锁，避免大量联系人耗尽绑定参数或锁内存。同一规范化值映射同一桶，桶碰撞只增加串行等待。实际独立数据库测试累计 78 个断言通过，包括含 10000 个联系人的客户由真实服务更新邮箱；测试数据库已删除确认。编号回归 102 个断言、普通 CRUD 回归 28 个断言通过。上述代码尚未重启加载到当前 API 进程。

判重设置新增表现已部署到授权的独立 OKKI Test 数据库：先备份并在随机克隆库演练、核对原有 141 张业务表内容摘要及清理结果，再执行唯一待部署迁移和 schema diff。实际部署回执证明原数据摘要保留、设置表初始为空，配置路由仍未开放。此前“工作数据库未部署”记录描述上一阶段状态。03:24 再次核验 OKKI Test 的客户、联系人、邮件、AgentTask 均为零，API 健康、Agent ready、独立工作流历史为空、外部邮件关闭；现有公司原库未写入。登录页可访问不代表已经完成登录后的浏览器验收。

随后修复判重拒绝结果的 HTTP 传递链：DomainErrorMiddleware 转换 HttpException 时保留 cause；formatter 仅接受 CONFLICT 与真实 ConflictException，并使用共享严格 schema 验证允许的字段、拒绝状态和确认指纹，放入 data.duplicate。包含额外客户身份、非法字段、非法指纹或 BLOCKED 携带确认的结果不透传；其他异常响应体也不透传。使用真实 fetchRequestHandler 和实际领域中间件验证 HTTP 409、WARN 确认、BLOCK 字段及隐私拒绝，8 项测试、27 个断言通过，API/App/数据库包类型检查通过。此前发现中间件丢弃 cause，单独修改 formatter 并不足以修复，现已一起处理。配置路由、页面交互及全写入入口仍待补齐，本次源码未部署到运行进程。

继续接入创建客户、详情身份字段编辑以及独立地址编辑的共享确认弹窗。仅严格解析通过的拒绝结果进入交互；BLOCK 显示本次重复字段，WARN 允许取消或确认重试。保存失败时深复制实际提交变量，确认使用该快照和对应版本指纹，不把后续表单修改夹入已确认请求；取消及关闭清除快照，同步消费引用避免双击重复发送。新鲜权限、规则版本和输入核对仍由事务内服务执行，前端确认不授予额外权限。所有组件复用共享 UI，未新增 useEffect 或样式覆盖。

BSK 自有 oddk 首次观察后清理；最终 advp 在独立无数据库页面使用实际确认 hook 和共享 Dialog 验证中英文：取消不调用保存、嵌套输入后续修改不改变确认快照、原生双击仅一次重试、BLOCK 显示字段且不调用保存。customer-duplicate-confirmation-browser-result.json 保存最终全部通过结果；仅自有两个浏览器会话和两个 fixture 服务停止，现有 lcdd 会话未动。App 类型检查通过。此证明限于共享交互组件，真实登录客户创建/详情与接口贯通仍未验收，也未构建部署。本次没有连接写入任何数据库或修改 OKKI 源站，完整判重配置、其余写入入口和唯一约束迁移仍未完成。

2026-10-11 03:35 联系人普通创建/编辑接入判重：增加可选确认输入，事务内重新验证工作区成员、联系人创建/具体记录编辑和负责人分配权限，邮箱修改也检查现有建档黑名单，失败回滚。关联既有客户时只检查当前提交联系人实际存储的邮箱、联系电话及社交字段；排除本客户，按所属客户或线索的规则执行，避免同公司其他已确认的重复号码影响无关联系人修改。新推断客户仍检查完整客户身份。独立无所属客户联系人不进入已建档客户判重，原邮箱唯一约束仍生效；源站这些具体范围尚待测试账号补证。联系人旧邮箱重复提示改为通用文字，不拼接已有联系人姓名。编辑响应保留原有 id/firstName/lastName，不返回查询所需的邮箱、号码或社交资料。

新增真实服务集成验证隐藏客户号码 BLOCK、联系人创建和历史回滚、编辑号码回滚、WARN 无确认拒绝及确认后保存、同公司无关已确认重复不影响当前号码编辑、旧请求上下文在创建或编辑撤权后仍拒绝。92 个断言通过，随机测试库删除确认。编号及目录/Google/邮件相关回归 102 个断言通过，建档黑名单和 HTTP 错误处理 9 项35个断言通过。创建联系人页面、客户内快速新增和联系人详情编辑使用共享确认弹窗；tRPC 生成仍为31路由375过程。03:35 隔离运行环境再次核验健康、业务表为空、工作流历史为空及外部邮件关闭；源码尚未构建部署。配置路由/界面、Agent/邮件/Google/导入等完整写入路径和唯一约束迁移仍待继续，不视为整体完成。

2026-10-11 03:36 统一事务冲突识别：共享 isTransactionWriteConflict 只接受真实 Prisma 已知错误中的 P2034，或 P2010 且 driverAdapterError.cause.kind 精确等于 TransactionWriteConflict。普通客户、联系人和设置保存均使用该判断返回可重试 ConflictException，避免判重原始 SQL 的序列化冲突落成服务器错误；不把缺表、其他 SQL 错误或伪造的普通对象归类为可重试。识别测试9断言通过，包含错误类型与非冲突排除；92断言真实数据库回归再次通过，随机测试库已删除。数据库包类型检查通过；源码仍未部署，下一步继续邮件等建档入口。

2026-10-11 03:39 API 邮件建档新客户路径接入完整存储判重，发生在同一事务且早于邮件关联和活动写入；事务内再次检查成员与公司/联系人创建权限。手工邮件建档输入接受可选版本指纹确认，拒绝返回同一泛化判重结构，原始 SQL 并发冲突使用共享识别。实际独立库验证隐藏客户名称 BLOCK 时客户/联系人/编号不变、线程未关联、活动零条，切换线索名称 WARN 后无确认回滚，确认重试新 ID 成功且线程关联、活动仅一条。完整集成100断言通过、随机测试库删除确认；编号相关回归102断言通过。邮件单元替身补齐存储判重查询和 Prisma.Sql 参数形态，不修改生产核心以绕开校验，5项20断言通过。tRPC生成31路由375过程。本批仅覆盖创建新客户，复用既有公司时新增联系人、自动提取警告转手工流程、邮件界面确认以及 Agent/Google/导入等入口仍待补齐；源码未部署，未真实发信或调用模型。

2026-10-11 03:40 手工邮件建档对话框接入共享确认交互，失败时保留实际提交快照，确认附对应版本指纹重试。自动提取路径仅在 ConflictException 中严格验证的 CONFIRMATION_REQUIRED 返回 needs-review，沿用邮箱界面已有的手工审核入口；BLOCK 和其他异常继续抛出，不自动确认、不重复调用提取来确认不同内容。真实独立库明确配置有效 Email 线索来源，验证重复名称 WARN 的实际自动提取结果进入手工审核、公司/联系人/编号不变且线程未关联；随后原手工确认保存测试仍通过。完整集成103断言通过、测试库删除确认。自动提取数据在手工表单中的进一步预填、复用既有客户的联系人建档、完整邮件界面和接口浏览器贯通仍待补齐，本批源码未部署。

2026-10-11 03:42 邮件复用既有公司并新增/挂接联系人时，写入关联前也执行联系人存储判重，使用所属公司客户/线索场景并排除该公司。联系人存储值读取和检查提取为共享 assertStoredContactDuplicateAllowed，普通联系人保存委托同一实现；入口仍负责授权具体联系人及公司，函数未开放为公共排除 ID 接口。邮件事务重查既有公司及联系人访问，拒绝仍回滚联系人、编号和关联等写入。已明确关联的既有联系人匹配不新增身份，本批未改变该路径的匹配规则。

真实独立库设置已有私海客户域名，邮件匹配该客户后新增不同邮箱但号码重复的联系人；WARN 未确认返回确认结果、公司/联系人/历史/编号计数不变、线程未关联，确认重试返回 matched、关联原客户且公司总数不增加。完整108断言通过，随机测试库删除确认；编号等回归102断言及数据库包类型检查通过。源码仍未部署，源站跨角色与真实重复记录行为尚未补证，Agent/Google/导入完整写入入口及配置发布仍未完成。

2026-10-11 03:45 Google 邮件/日历建档接入共享判重：新公司连同联系人在同一事务执行完整客户身份检查；已有公司新增联系人则执行该联系人身份检查。新公司路径只执行一次完整检查，避免先锁联系人子集再锁完整集合造成相反顺序等待。BLOCK 或未确认 WARN 返回未自动建档，不发送任务或日志；既有公司合法匹配仍保留 companyId，联系人判重不通过则 contactId 为空。自动同步没有确认按钮，不自动确认 WARN；人工创建/确认仍由已实现的手工入口处理。

真实独立库验证重复名称导致实际推断创建后完整回滚；用实际目录服务包装计数证明曾进入创建，而不是提前过滤。已有客户的邮箱 SUFFIX WARN 也拒绝新日历联系人，原公司匹配保留，联系人和序列不增加，无后续通知。最初测试使用 .invalid 地址被机器域名过滤，发现后改为有效 .example.test 并重新验证；旧112断言结果不能独自支持 Google 建档判重证明，最终117断言回执才包含上述路径。测试库删除确认，编号等回归102断言通过，Google黑名单测试12断言通过。源码尚未部署，也没有真实 Google 网络请求；Agent/导入完整写入入口、重复约束迁移、配置页面及整体浏览器验收仍待完成。

2026-10-11 03:49 Agent 邮件建档及 create_company 工具接入判重。新客户连同联系人在事务内完成完整身份检查；邮件复用原客户但新增或挂接联系人时使用共享联系人检查，已关联且身份未变的联系人不重复检查。拒绝或未确认 WARN 返回未归档/未创建和通用原因，回滚公司、联系人、编号、邮件关联及活动。create_company 的 always 审批保留，普通工具审批不被当作具体重复信息的确认；本批没有新增 Agent 可自行确认的输入，仍需要已有手工界面完成警告确认。邮件并发冲突使用共享精确识别。

真实独立库实际调用 fileMailThread 和创建工具，验证拒绝原因确为重复信息，而非权限或策略提前拒绝；客户/联系人/历史/编号计数不变，线程未关联、活动零条。完整125断言通过，随机测试库删除确认；编号与既有 Agent 权限路径回归102断言通过，Agent邮件4项21断言通过。单元替身补齐实际存储查询与 Prisma.Sql，不放宽生产校验。Agent类型检查通过。源码尚未同步、构建或加载至独立 Agent 运行副本，之后部署须刷新该副本并保持工作流历史隔离；审批端到端、导入等其余写入、唯一约束迁移和配置发布仍待完成。
2026-10-11 03:54 导入执行入口接入事务内最新判重规则：新公司检查完整实际存储值，分组后续联系人检查本次获准写入的邮箱、电话和社交值。公海创建权限不隐含读取权限，因此后续联系人检查使用授权创建值及已验证父公司类型，不扩大公海读取范围。BLOCK 使用专用冲突类型标记当前导入行失败并继续；WARN 仍拒绝提交、保留待处理行，不自动确认，完整导入警告确认及恢复流程尚未完成。

真实导入测试在预览及任务创建后将规则改为 BLOCK，执行时拒绝重复并回滚公司、联系人、历史及编号，证明规则在执行时重查。完整集成测试130断言通过，随机测试库删除已核验；分组51、文件导入54、公海导入49断言通过，最终API类型检查通过。本批源码仍未构建或部署。再次只读核验独立 OKKI Test 工作区及数据库：公司、联系人、邮件、AgentTask均零，API健康、Agent ready、登录页200，独立工作流历史为空，外部邮件关闭；原业务数据库保留。

2026-10-11 03:57 导入运行接口增加可选、严格校验的单行确认输入（rowId 和规则版本指纹），仅传给同一任务当前批次中指定的待处理行。Writer 不再信任持久导入快照携带的确认值，重试时仍重新检查成员、写入权限、租约、实际数据和当前规则。确认不持久化、不批量授权其他行。真实集成测试覆盖 WARN 未确认回滚且行仍 PENDING、错误行 ID 的确认不能放行、正确确认重试后 IMPORTED，以及规则变化后 BLOCK 行失败，最终136断言通过，随机测试数据库删除核验通过。重新生成31个路由375个过程的客户端类型。导入页面尚未接上单行确认交互，HTTP中待确认行的准确标识及相关浏览器验收仍需补齐；本批未部署至运行服务。

2026-10-11 03:59 导入任务页面接入共享重复确认弹窗。Writer 专用冲突携带实际待确认导入行 ID，HTTP formatter 仅对该异常实例透传格式有效的 importRowId，普通异常体伪造该字段不被接受。页面以该准确行 ID 和规则指纹确认重试，仅首批使用一次确认；取消后续任务清除确认弹窗，关闭弹窗不写入。失败后刷新任务进度，保留此前已完成记录。继续沿用共享组件及事件处理，没有引入 useEffect 或自定义样式。

真实HTTP边界9测试31断言通过，覆盖专用行号、普通异常伪造和非法行号拒绝；真实隔离数据库集成最终139断言通过，新增规则版本变化后旧导入确认失效、重新确认后才可完成，以及错误行确认无效、WARN回滚和BLOCK失败。随机测试库删除核验通过。API和App类型检查通过（最终增加的版本测试另行复查API类型）。当前交互源码尚未构建部署，真实登录导入任务页面的浏览器交互仍未验收；旧邮箱/域名唯一约束、完整配置发布及其余写入入口等整体剩余工作不因本批通过而视为完成。

2026-10-11 04:01 使用真实 CustomerImportTasks 组件、共享确认弹窗、实际 tRPC HTTP 客户端和生产错误 formatter 完成中文浏览器隔离验收。本机随机端口内存服务不连接数据库或邮件；BSK 自有 xevu 会话依次验证首次警告取消后零条导入、第一行确认仅导入第一条并要求第二条独立确认、第二行确认完成两条导入、页面显示已导入2待处理0。服务请求记录证明两次确认分别携带 fixture-row-1 与 fixture-row-2，未把第一行确认传给后续批次。回执为 .scratch/customer-import-confirmation-browser-result.json。App类型检查通过，自有浏览器会话停止回执 failed 为空，fixture进程通过原工具会话停止。该证明覆盖实际任务组件与HTTP交互的内存测试，不替代登录后的实际数据库浏览器验收；源码仍未部署。

2026-10-11 04:04 盘点 Agent 写入入口后，确认没有独立 create_contact 工具；联系人社交资料通过 recordFact 写入。recordFact 对实际应用的 LinkedIn/X 字段，在同一 Serializable 事务中使用共享联系人 socialPlatform 判重，WARN 不自行确认，拒绝时回滚新事实、原事实替换状态及联系人字段，返回通用未存储原因。未改变工具审批策略、证据评分、GitHub字段或非身份事实行为。已阅读 Eve 技能、项目 Agent 规则和已安装 tools/overview.mdx。

真实隔离数据库最终148断言通过，覆盖隐藏已建档客户社交值重复导致WARN拒绝、无新增事实、原URL保留、原事实仍APPLIED且supersededAt为空；不重复的新值可正常应用并将原事实标为SUPERSEDED，拒绝结果不包含隐藏联系人姓名。首个测试误用线索作为对照，而当前共享判重范围排除线索，发现后将对照改为已建档客户重新验证；没有借测试改动生产范围。测试数据库删除核验通过，Agent类型检查通过，最终API类型另行复查。源码未刷新、构建或加载至隔离 Agent 运行目录。record_job_change等剩余写入入口、唯一约束与配置发布、部署及整体真实浏览器验收仍需完成。

2026-10-11 04:05 Agent record_job_change 对实际变更公司归属的联系人，在同一 Serializable 事务内按目标公司的客户/线索规则检查联系人身份；没有实际归属变更则不新增判重。保留原工具 sensitiveWrite 审批及事务内新鲜权限检查。禁止重复或未确认 WARN 返回 raised=false 和通用原因，联系人归属与先写入的时间线记录一起回滚；不自动确认警告。

真实隔离数据库154断言通过：隐藏已建档客户存在同号联系人时转移被 BLOCK，原公司ID不变、活动计数不增；改成不重复电话后转移成功、目标公司ID正确且仅新增一条时间线记录。随机测试库删除已核验，API和Agent类型检查通过。源码仍未刷新或构建到独立 Agent 运行副本；未证明 Eve审批端到端或源站相同转移行为。下一盘点发现 CompanyDirectoryService.companyForEmail 独立事务包装尚未检查新推断客户，内部事务调用路径由普通联系人/Google调用方执行完整判重；应分别处理，避免重复锁集合顺序问题。整体配置发布、唯一约束迁移、其余入口和部署验收仍未完成。

补充盘点：在 apps/api/src 搜索 .companyForEmail( 没有生产调用命中；因此独立包装目前不能视为已确认的活跃漏检入口，继续核实调用图后决定处理。上述源码方法未检查的观察仍成立，但不以未使用包装替代真实写入入口验收。

2026-10-11 04:08 合并入口新增事务内保留客户最新编辑权限及实际记录范围检查，保留原被合并客户删除权限与生命周期检查。旧请求 writeScopes 不替代新鲜公司 update 授权。尚未根据未验证的源站行为增加合并或回收恢复判重规则，尤其批量恢复的WARN确认与回执重放需要确定行为后一起实现，不能只阻断后不给恢复途径。

真实隔离数据库最终164断言通过：已有合并请求上下文在编辑权限撤销后被拒绝，公司计数、保留字段与联系人归属不变；恢复授权后正常合并，联系人迁移且源公司删除；将最新编辑范围由all缩为own但保留all读取时，旧all请求不能合并他人客户，记录保留。测试使用实际 companies.merge 路由权限上下文。最初范围测试还限制了读取，提前NotFound无法支持编辑范围证明，已补足all读取重测；类型检查发现上下文测试参数错误后也已改成实际路由及布尔mutation参数重新运行。最终API类型检查通过，测试数据库删除核验通过。源码尚未部署，整体剩余功能及OKKI跨角色行为未视为完成。

2026-10-11 04:11 根据已有 OKKI 两个判重设置只读快照，实现共享 CustomerDuplicateSettings 表单：客户9字段、线索6字段，WARN/BLOCK/IGNORE和FULL/SUFFIX，查看/编辑/取消，读取与管理状态分别控制，提交严格共享schema及当前版本，保存中同步引用阻止重复提交。按scenario/version重新挂载，保存结果作为后续取消恢复基线，保留冲突错误供重新加载处理。使用共享RadioGroup/Label/Button，无useEffect、样式覆盖或代码注释。该表单仍未挂到菜单或公开保存路由；旧邮箱/域名唯一约束和全部写入语义尚未处理，不能宣称配置已可正式使用或界面完全一致。

实际表单无数据库浏览器测试通过：取消零提交、修改名称WARN及邮箱SUFFIX按version0保存一次、取消后保存基线不丢失、下一次提交version1；双击仅产生一次保存调用。快速内存保存后第二击可能点击替换的编辑按钮重新进入编辑，测试核对实际提交次数并继续验证基线，没有把按钮位置变化误判为重复保存。BSK自有crzk会话停止回执failed为空，fixture服务通过原工具会话停止。最终App类型检查通过。回执.scratch/customer-duplicate-settings-browser-result.json；本次没有配置数据库写入或源站修改。整体目标仍未完成，正式配置接口/页面、唯一约束迁移、剩余功能及部署验收待继续。

2026-10-11 04:13 唯一索引替换先作为 .scratch/customer-duplicate-identity-indexes.sql 演练草案：建立普通company.domain/contact.email索引，再移除两个旧唯一索引，只在受控随机测试数据库的duplicate-test模式执行。没有放入正式Prisma迁移目录，避免全部写入语义尚未改完时被部署命令误应用；曾创建的空草案迁移目录已移除。正式模型及独立工作库的唯一约束保持原状，其他集成测试模式不应用此草案。

在实际移除唯一索引的临时库中，完整170断言通过：插入两家公司同域名、两个联系人同邮箱确实成功，实际目录匹配报多个候选，实际Google resolve返回companyId/contactId为空，不选第一条、不新增记录。共享判重事务、导入确认、Agent事实和转移、合并授权及既有测试一同通过。测试库删除核验、API类型检查通过；再次核验工作库OKKI Test无客户/联系人/邮件/AgentTask、健康与隔离工作流正常。该演练不是原业务数据迁移或正式schema更新证明；手工创建旧拦截、候选复用语义、并发及完整约束迁移仍需继续，配置入口未开放，整体目标未完成。

2026-10-11 04:17 手工公司/联系人创建移除旧的邮箱与域名单记录提前拒绝。显式新建公司时始终新建提交联系人，不再仅凭相同邮箱将未关联联系人迁入新公司；保留新鲜创建权限、负责人分配、邮箱黑名单、容量、编号、历史和事务内实际存储判重。WARN需版本指纹确认，IGNORE可保存，由共享规则而非旧匹配选择决定。自动匹配及需要明确选择现有身份的邮件/Google/Agent入口歧义规则未改。

在受控移除唯一索引的临时库，最终182断言通过：真实隐藏客户同域名/同邮箱导致WARN无确认回滚，确认后新公司与新联系人ID独立、原联系归属不变；IGNORE创建及既有公司新增同邮箱联系人可保存；联系人邮箱WARN也需确认且失败回滚，确认后独立记录归属正确。编号及邮件/Google/Agent匹配回归104断言通过。原编号回归假定手工创建多候选必须拒绝，已改为显式新建成功、编号恰增加1，并清理仅该新增fixture以避免影响后续自动匹配用例；基线只在该明确成功后前移，后续自动拒绝仍断言不增加编号。最终API类型检查通过，两次受控测试库删除核验通过。

本批源码未部署，正式Prisma模型及独立工作库仍有原唯一约束，所以不能把临时库WARN/IGNORE结果宣称为当前页面已可用。Agent手工建档等剩余复用语义、完整索引和schema发布、配置路由/菜单、部署及真实登录验收仍待完成。整体目标保持原范围。

2026-10-11 04:20 Agent显式create_company工具移除按域名/邮箱提前匹配拒绝及未关联联系人隐式转移，改为新建公司和提交联系人后执行完整共享判重。保持always审批、事务内assertAgentWrite、容量、黑名单、编号与Serializable事务；工具不接收具体判重确认，所以WARN仍返回通用拒绝并回滚，IGNORE允许新建。自动归档、Google及邮件显式身份关联入口的多候选拒绝保持。

受控无唯一索引库最终188断言通过：Agent IGNORE同域名/邮箱新建独立客户及联系人、原隐藏联系人保留，WARN不返回身份且公司/联系人/历史/编号计数不变。编号与实际邮件/Google/Agent自动路径回归104断言通过；旧工具新建歧义拒绝预期改为显式新建成功、编号恰加1，并仅清理该新增fixture，之后自动匹配拒绝仍断言编号不再增加。API及Agent类型检查通过，两份测试数据库删除核验通过。源码未刷新至独立Agent副本，正式schema和工作数据库唯一索引未改，配置入口未开放。

继续盘点发现导入预览 customer-import-grouping.ts 仍包含文件内重复域名和联系人邮箱校验。文件内分组与“新建对已建档”判重不是同一行为，须核对实际分组及源站证据后处理，不能单凭移除数据库索引就把预览校验删除。整体剩余部分及部署、跨角色和实际登录验收仍待完成。

2026-10-11 04:22 导入分组预览移除全文件域名/邮箱相同即无效的旧拦截，身份重复交给实际执行时的最新判重配置。同名公司信息必须一致、后续分组需要联系人等原校验保留；增加公司规范签名与完整联系人快照组成的完全重复记录保护，避免相同行重复导入。不同联系人同邮箱及不同客户同域名不由预览硬编码禁止，未改同名客户分组行为。此为本地配置执行一致性实现，源站同文件边界行为仍未用专用账号验证，不能宣称1:1证据齐全。

真实受控无唯一索引数据库最终194断言通过：两个不同客户共享域名及联系人邮箱，预览两条有效，IGNORE执行导入两公司两联系人；切换BLOCK后同文件任务仍可建立但执行两行失败、业务计数和编号完全回滚。既有WARN逐行确认及版本失效集成仍一同通过。真实分组跨批次、文件、公海、撤权等回归51断言通过；预览及分组8单元测试30断言通过，涵盖完全重复行保护、不同联系人分组及不同名称独立客户，API类型检查通过。两份随机测试库删除核验通过。正式唯一约束仍在、配置入口及运行源码尚未发布，整体迁移与部署验收仍需继续。

