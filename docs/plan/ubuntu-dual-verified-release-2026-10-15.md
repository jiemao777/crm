# Ubuntu ingcho / pangoo 已验收版本发布交接（2026-10-15）

用户已授权本轮发布；此前“暂不发布 Ubuntu”仅代表历史阶段。本轮依次完成 pangoo、ingcho 的独立构建、备份还原演练、迁移、切换、健康与页面验收。pangoo 根配置逐字节保持不变，ingcho 仅补齐后台客户导出目录，其余配置逐键保持：ingcho 发信/队列/自动同步/后台 Agent 四项 true；pangoo 与 Windows 四项 false。没有使用 Git，没有访问原站，没有导入原站数据。

## 当前版本与范围

| 环境 | 当前实际发布目录 | BUILD_ID | 四项开关 | 已应用迁移 |
| --- | --- | --- | --- | --- |
| ingcho | /opt/aicrm/releases/verified-20261015-r1 | U5BaG0G4MbovPfaBizt4R | 全开启 | 170 |
| pangoo | /opt/aicrm-pangoo/releases/verified-20261015-r1 | BHcjARyCtGFYWBMCSs7qA | 全关闭 | 170 |

- 日常入口：[ingcho](https://192.168.0.111:3200/ingcho)；独立待迁移入口：[pangoo](https://192.168.0.111:3300/pangoo)。数据库仍分别是 55450/crm_ingcho、55460/crm_pangoo，账号、签名/加密/桥接密钥和 Cookie 命名空间独立。
- 本机预览仍为 .next-fields-transfer-r2-20261015 / xCHN2NNDDFd6ge4l0bu0J，没有切换或重启。根环境 SHA256 仍为 d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397。
- 发布内容为已验收的 G1/G2 最小版、G5 S1–S4、自定义字段导入导出、UI-A 两批及此前已验收修复。增强项没有恢复实施。原有模型和邮箱配置保留，没有为验收发信、提交模型任务或运行原站导入。
- 源包 .scratch/dual-release/verified-20261015-r1.tar.gz，SHA256 2ca394183c7050e942d04d237ecb08499612180c13a89f403e301946f77147c5，1810 文件；来源为经过恢复演练的 1599 文件包，加部署/运行支持脚本及文档。两套均冻结依赖安装、重建 Prisma client、检查 eve 恢复补丁并独立生成 Linux 前端与 Agent。两套工作区包实际解析到各自 release，未复用另一套业务源码。
- 两套分别核验 1810 份来源文件，仅 Next 自动更新 next-env.d.ts 的类型路径；产品代码没有在发布时临时修改。发布包内旧计划文档是打包时快照，最新运行状态以本交接及备份中的回执为准。

## 备份与迁移

两套分别在各自 backups/before-verified-20261015-r1 保存私有备份，目录 0700，配置及数据备份 0600；没有把服务器根环境、数据库备份、邮箱或模型密钥复制到 Windows。

| 文件 | 用途 |
| --- | --- |
| root.env | 各自原根配置，密钥、端口和开关均保持 |
| previous-code.tar.gz | 旧源码；原完整 release、依赖和构建目录同时保留 |
| units-backup.log | 原 systemd 单元与覆盖配置 |
| database.dump | 发布准备阶段逻辑备份；实际还原到临时验证库，完成新迁移与 schemaDiff=0 后删除临时库 |
| final-database.dump | 本套应用停服后再次逻辑备份；SHA256 与 pg_restore 目录可读性核验通过 |
| persistent-data.tar.gz | 本套配置、证书、附件/导入导出及持久化目录；排除运行中的物理 postgres 目录，数据库以逻辑备份为准 |
| agent-eve.tar.gz | 停服后的 Agent 工作流与历史构建元数据 |
| release-control.py | 已持久保存的发布/回滚控制器，不依赖 /tmp 文件存活 |

两项新迁移为 20261015150000_customer_segment_kind 与 20261015160000_customer_field_definitions，均新增类型/表/列，从 168 到 170，不删除业务数据。正式迁移前后逐项核对用户、客户、联系人、邮箱和邮件数量一致；ingcho 后续正常同步可能自然增加邮件，不能把它误当作本轮导入。

pangoo 迁移后仍为用户 1、客户 0、联系人 0、邮箱 0、邮件 0；没有从 ingcho 复制业务记录或凭据。ingcho 另新增 CUSTOMER_EXPORT_STORAGE_DIR=/opt/aicrm/data/customer-exports，目录 0700；其余变量及四项开关经逐键比较不变。新增前后根配置分别备份为 root.env.before-export-storage 与 root.env.after-export-storage（0600）。只为此额外重启 ingcho API，未改 App/Agent 配置。

两套生产数据库没有重启，代理进程也未重启，应用仅在各自切换时短暂停服。

工作流沿用本套已有路径：ingcho 为 /opt/aicrm/releases/closeout-20261015/apps/agent/.eve/.workflow-data；pangoo 为 /opt/aicrm-pangoo/data/workflows。ingcho 还将旧 .eve/builds 以不覆盖新构建的方式保留到新目录。ingcho 的旧 release 当前仍承载工作流持久化路径，不能作为“旧代码清理”对象删除。

## 验收与清理

- 单套持续健康：ingcho 210 次、pangoo 201 次，均零失败；最终双套六端点并发检查 426 次、零失败，总计 837 次。八个服务 active，应用 NRestarts=0，检查期间 PID 稳定，实际页面 BUILD_ID 匹配。
- API/App/Agent 实际进程四项开关核验通过，进程 cwd 属于各自新 release；pangoo 根配置哈希不变，ingcho 配置变化严格限于上述导出目录。数据库、三类密钥、Cookie 名称仍不同。
- 两套 HTTPS 按原 LAN 根 CA 严格验证：登录页、会话、SSO 选项通过，/internal/sync/google 仍 403。Playwright 使用隔离 Chrome 上下文，Browser 插件不可用；浏览器外部请求受拦截，TLS 信任另行严格校验。
- 两套真实鉴权页面均核对新客户工具栏/菜单、自定义字段设置、只读导入检查、新 customFields 契约、两张工作台及时率 KPI、繁体和英文页面；没有提交导入任务，也没有创建字段或客户。
- 同一浏览器上下文同时携带两套管理员验收 Cookie，各自返回正确工作区；外国 Cookie 及改名冒充本套签名均 401。没有读取、修改或重置管理员密码。
- 每套只为现有 owner 建立短时验收 session；最终已按唯一 id/userAgent 删除，不影响用户自己的会话。服务器与本机临时 Cookie 文件均已删除，两套迁移验证数据库也已确认删除。
- 发信、同步和后台 Agent 的本轮证据是原配置及实际运行进程/能力读回、被动状态检查；没有额外发送测试邮件或执行付费模型验收，历史真实收发和模型闭环证据仍按其原范围引用。

源包与安全 JSON 回执在 .scratch/dual-release/：preflight、package、两套 staging/publication/health/rollback-ready/verification-db/browser-cleanup/browser、isolation-browser、final-server 及 local-final-proof。服务器相应私有目录保留详细构建、迁移、备份与回滚日志；正式库快照和根配置不出服务器。

构建期间出现过短时 SSH 握手超时，随后恢复；内核未见对应 OOM 记录，进程检查观察到磁盘 I/O 等待。验收脚本曾修正 Node HTTPS 的 statusCode 属性和带必填标记的字段标签定位。ingcho 设置页首次加载曾两轮停在读取权限，直接 API 返回 200，随后同一完整流程通过；未修改业务权限或产品代码。已有客户图片的 cdn.domainmarket.com 请求被浏览器拦截并单独记录，不将被禁止的外部图片请求当作核心页面失败。失败截图与诊断保留。Linux 构建成功后才切换，未将构建中的目录直接用于正式运行。

## 后台客户导出部署补齐

最终能力核对发现 ingcho 缺少后台客户导出目录，接口初次返回 storageConfigured=false、processingEnabled=false；即时导出不受影响。本轮补齐本套独立存储目录并重启 API 后，两套真实鉴权接口均返回 storageConfigured=true、processingEnabled=true，并在各自目录完成实际写入、读回与删除探针。没有向另一套目录写文件，没有创建客户或导出任务；短时能力检查 session 已删除。

证据：ingcho-export-storage-config.json、ingcho-export-capabilities.json、pangoo-export-capabilities.json；服务器私有目录同步保存原配置及新增后的配置。ingcho 原旧版本配置未改，回滚仍会回到原能力状态，现有导出数据目录保留。

初轮 837 次健康零失败；补齐配置后再做 ingcho 三端 213 次和双套六端 426 次，均零失败。本轮合计 **1476 次、0 失败**。最新运行状态以 final-server.json 与 local-final-proof-after-export-config.json 为准，初轮回执保留为 *-before-export-config.json。ingcho 邮箱最终为 IDLE、无错误，发送与 Agent 过期未完成租约均为 0；具体同步时间见 final-server.json。

## 回滚准备与剩余

| 环境 | 旧完整版本 | 旧 BUILD_ID | 回滚命令（服务器 cs 账号） |
| --- | --- | --- | --- |
| ingcho | /opt/aicrm/releases/closeout-20261015 | PbP0tgaFafHP9XCnrCSym | python3 /opt/aicrm/backups/before-verified-20261015-r1/release-control.py ingcho rollback |
| pangoo | /opt/aicrm-pangoo/releases/initial-20261015 | WM7HgDqH2xElQuij-Lv89 | python3 /opt/aicrm-pangoo/backups/before-verified-20261015-r1/release-control.py pangoo rollback |

启动或就绪检查失败会自动切回本套旧应用；人工回滚命令会校验当前目标、旧配置与本机端口后停止本套三个应用、原子切换 current、重启并核验旧 BUILD_ID/健康/四开关。不会停止另一套、Docker 或代理，也不自动恢复数据库。两项迁移为兼容增加项，回滚应用时保留迁移及发布后的业务数据；数据库恢复另行按事故范围决定，不能拿旧快照覆盖正常新增邮件和任务。本轮准备并检查回滚条件，未额外制造一次正式回滚演练中断。

当前仍未完成的是 Pangoo 原站数据迁移及迁移后验收/启用，继续等待导出文件；Pangoo 四项保持关闭。Pangoo 专项整机冷启动没有在本轮执行，不把应用重启当作整机验证。所有已决定暂缓的增强、Google/SSO/阿里、公网追踪、第二邮箱/别名/阅读回执及原站新取证继续暂缓。没有新增必须提供的资料或必须立即决定的事项。
