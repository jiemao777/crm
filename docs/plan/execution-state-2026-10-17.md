# 执行计划与当前状态核准（2026-10-17）

> 最新本机：已按用户目标模式授权完成 [r36 视觉修正](ui-v5-local-closeout-2026-10-17.md)，运行 `.next-ui-v5-20261017-r3`／`XZxgOxK92VMLdXIHJJK7-`。347 单元、54 页面状态／345 检查、22 交互通过；完整控制台无应用错误，数据保护与安全核验通过。Ubuntu 仍暂缓，旧发布包不含本批。

> 用户最新决定：暂时只在本地，Pangoo 尚无导出文件。Ubuntu 发布主动暂缓，不继续索要当前发布目标/维护窗口，也不自动开始远端构建。当前已确认本地范围完成；[本地阶段交接](handoff-local-2026-10-17.md) 汇总状态、证据和续接边界。

本文件记录用户已确认的推进顺序，以及第 1 步的实际核准结果。第 1–3 步现已完成：用户明确授权 Agent 离线处理后，最终 [离线修复与本机验收](ui-b-agent-offline-2026-10-17.md) 通过。当时构建为 `.next-quality-local-20261017-r4`／`lFFfczAgT06q8yOEeJ1fo`；330 前端单元、类型检查、实际 9 场景／70 检查及 13 离线交互检查通过，完整控制台 107 条、应用错误 0。Agent 及四项开关仍关闭，Ubuntu 未发布，Pangoo 未导入。第 2 步见 [七类本地对账](local-directed-reconciliation-2026-10-17.md)；先前 [质量 R1](ui-b-quality-2026-10-17.md) 和 [阻塞 R2](ui-b-runtime-2026-10-17.md) 保留为历史。最新原站依据是 [22 页重新逆向报告](okki-rea-rerun-2026-10-16.md)。历史交付仍按原范围保留，不因旧清单出现“待做”就重新开发。

## 1. 执行顺序与门槛

| 步骤 | 工作 | 交付门槛 | 本批状态 |
| --- | --- | --- | --- |
| 1 | 核准源码、Windows 构建、Ubuntu 两套发布及文档 | 运行版本、源码差异、配置与证据出处明确，未知项单列 | 核准完成，结果见下文；不代表发现的问题已修复 |
| 2 | 用已有原站材料做本地定向对账 | 客户列表、公海、判重、字段、来源、任务规则、客户上限逐项分类；只把可复现且在范围内的差异立为修复 | 已完成分类及 32 项定向单元；边界见七类对账，不代表功能全等价 |
| 3 | UI-B 与质量收尾 | 核实历史失败是否已修，测试通过，源码与独立候选构建对应，实际页面验收及证据完整 | 已完成；用户授权离线修复，r4 构建与实际页面一致；330 单元／类型检查／70 实际检查／13 离线交互通过，完整控制台应用错误 0，数据保护及清理通过 |
| 4 | 准备 UI-B 发布包、影响核对、备份与回滚 | 第 3 步通过；正式发布按发布授权执行 | [本地发布准备完成](ui-b-release-preparation-2026-10-17.md)：源包 2,002 文件独立验过，影响及备份回滚方案已定；用户已决定暂缓 Ubuntu 发布；未来明确恢复并授权后再做 Linux 构建、新服务器备份与正式切换 |
| 5 | Pangoo 导出文件盘点、映射、隔离试导、关联及附件核对、正式导入 | 文件到位并完成迁移验收；邮箱绑定、运行启用遵守各自授权 | 等待导出文件 |

工作台完整版、规则客群、自定义字段高级筛选和布局、外部补验继续暂缓。不自动重启整机。范围内自主推进；需改变范围、顺序或关键门槛时，先说明原因和影响再确认。未知不算缺陷，源码有不算已交付，测试失败不算完成。

## 2. 第 1 步原始证据

核准时间为 UTC 2026-10-17 02:09 至 02:10，北京时间 10:09 至 10:10。证据目录为 [execution-20261017-state-r1](../../.scratch/execution-20261017-state-r1/)。

- [state-observation.json](../../.scratch/execution-20261017-state-r1/state-observation.json)：源码、构建、进程元数据、环境摘要及 Ubuntu 实际状态。
- [local-supplement.json](../../.scratch/execution-20261017-state-r1/local-supplement.json)：本机实际页面 BUILD_ID、API 数据库健康、TCP 及只读 SQL 核对。
- [r9-source-checks.json](../../.scratch/execution-20261017-state-r1/r9-source-checks.json)：r9 构建记录中 784 个文件的当前哈希复核。
- [source-inventory.json](../../.scratch/execution-20261017-state-r1/source-inventory.json)：apps、packages、tools 及指定根配置的 2,311 个源码／配置文件摘要。排除依赖、构建输出、工作流目录和环境文件；不是整个工作目录的全文件备份。

第 1 步仅执行只读状态与健康检查、只读 SQL、文件哈希及文档写入。未修改产品源码、根 `.env` 或运行配置，未重启服务、发布、迁移、导入、启用开关、访问原站或使用 Git。没有新建浏览器标签或验收登录会话。

## 3. 第 1 步核准时的版本表

以下为切换前历史快照；当前本机版本、四开关及恢复回执以 [V5 本地交付](ui-v5-local-closeout-2026-10-17.md) 为准。r4 离线验收和本表 r8 均是历史。

| 层面 | 本轮实际观察 | 证据强度与边界 |
| --- | --- | --- |
| Windows 当前源码 | r9 记录的 784 文件中 783 一致；`apps/app/lib/agent-transcript.ts` 有后续变化 | 本批未改源码；该变化尚不能算进当前服务构建 |
| Windows 配置选择 | `.scratch/ingcho-local-runtime.json` 选择 `.next-ui-b2-r9-20261015`；磁盘 BUILD_ID 为 `hiHA3CKofGo-zzbwmuNen` | 2026-10-16 07:00 UTC 的 r9 构建和选择回执存在；不证明服务已切换 |
| Windows 实际页面 | `GET /sign-in` 返回 r8 BUILD_ID `epN9EYyHUo-tnrheE54OM`，匹配 `.next-ui-b2-r8-20261015/BUILD_ID` | 两次 HTTP 读取一致；配置 r9 与实际 r8 不同，不能宣称 r9 已运行验收 |
| Windows API／数据库 | 3001 `/health` 返回 200，正文为 `status=ok/database=up`；55440 TCP 及只读 SQL 成功 | 数据库可用；不能凭 Windows 监听枚举没列出 Docker 转发端口就判故障 |
| Windows 工作副本 | `crm_ingcho_preview_view_86b1264bc6b281e0`，客户 27、联系人 25、邮件消息 1,063、迁移 170 | 本机历史工作副本，不是 Ubuntu 最新数据；消息数不是会话数 |
| Windows Agent | 2012 连接拒绝；运行 supervisor 的命令带 `--api-app-only` | 与已有的 API/App-only 预览方式一致；不是本批确认的新 Agent 故障 |
| Ubuntu ingcho | `/opt/aicrm/releases/verified-20261015-r1`；BUILD_ID `U5BaG0G4MbovPfaBizt4R` | 本轮 SSH 只读实查，版本与 [发布交接](ubuntu-dual-verified-release-2026-10-15.md) 一致 |
| Ubuntu pangoo | `/opt/aicrm-pangoo/releases/verified-20261015-r1`；BUILD_ID `BHcjARyCtGFYWBMCSs7qA` | 本轮 SSH 只读实查；两套均不是 UI-B 最新源码的重新发布 |

Ubuntu 两套 API/App/Agent 的 cwd 均属于各自 release，八个服务均 active，NRestarts 均为 0。六个直接健康端点均返回 200，两套登录页均包含各自正确的 BUILD_ID。这是单轮检查，不复用历史 1,476 次健康检查数充当本批结果，也不代替真实鉴权页面回归。

## 4. 第 1 步的开关、隔离与数据

| 环境 | 发信／发送队列／自动同步／后台 Agent | 本轮确认方式 |
| --- | --- | --- |
| Ubuntu ingcho | 四项均 true | 根配置与 API/App/Agent 实际进程环境均读回；与旧发布回执一致 |
| Ubuntu pangoo | 四项均 false | 同上 |
| Windows | 根配置、profile 与启动器的关闭约束保留；进程四项未直接复验 | 根 `.env` 哈希与 r9 构建记录一致；缺少临时运行回执，不能把配置证据写成进程证据 |

Ubuntu 两套根配置哈希分别与上一发布回执一致；数据库连接、三类密钥及 Cookie 命名空间仍彼此不同，只保存比较布尔值，不输出凭据。Pangoo 仍为用户 1、客户 0、联系人 0、邮箱 0、邮件消息 0，迁移 170。ingcho 为客户 27、联系人 25、邮箱 1、邮件消息 1,123，迁移 170；运行中的同步可以自然增加邮件，不据此宣称有原站导入。

Windows 根 `.env` SHA256 为 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`，未修改。临时目录 `C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/` 下的 `supervisor.json`、`manifest.json`、`pids.json` 在第 1 步核准时不存在；当时 API/App 进程仍在运行。不知道这些文件何时或为何消失，没有自行重建或重启。恢复这类运行回执前应核对进程身份、数据库和四个开关，不能直接照抄旧回执。

## 5. 第 1 步源码与历史交付的关系

r8 到 r9 的构建记录显示六个已记录文件改变：全局样式、复选框、客户工作区、分页、跟进人显示及客户详情。没有找到 r9 专属页面回归回执，不把 r8 的 `reg-r8-result.json` 外推为 r9 验收。

r9 构建后，当前 `agent-transcript.ts` 又有变化，现含 `create_customer_segment` 工具说明。B2 文档中的历史 311/312 测试结果仍保留；需要在第 3 步重跑对应测试，不能先写“仍失败”，也不能仅凭源码条目写“已修复验收”。

与 Ubuntu 发布包的本地展开副本比较，1,621 个包内既有文件中 1,569 个哈希一致、52 个改变、0 个缺失。改变集中在 app 和共享 UI，完整路径见 `state-observation.json` 的 `releaseSourceComparison`。该比较不包括所有新增文件，也不是服务器源码逐文件复验；源码冻结与正式发布包完整性门槛仍在第 3、4 步。

本期已有交付：客户／邮件限定范围、G1/G2 最小版、G5 S1–S4、UI-A。UI-B1 与 B2 各轮本机历史验收继续按对应构建引用。Pangoo 迁移、迁移后邮箱绑定／启用、专项整机冷启动不写为完成。

## 6. 第 2、3 步的原始安排

完成状态和当前阻塞以第 1 节为准；以下保留开始执行时的安排。

1. 第 2 步只使用已有原站材料和当前本地证据，形成七类定向对账表；本机 UI 页面按实际 r8 记录。对原站省略正文、隐藏控件及后台算法继续标未知，不借新报告重开已交付功能。
2. 第 3 步收清配置与实际构建不一致，保留旧构建及当前数据；如切换本机候选版本，先重建源码对应的独立构建并核对运行前提，不直接把磁盘 r9 当作候选通过。
3. 核实工具说明历史失败、邮件侧栏重复 CRM 文案及 UI-B 后续调整；按实际复现结果决定修复，不为消除旧记录而改已正确代码。
4. 补齐测试、必要的隔离有数据页面验收和运行开关证据后，才交付可发布候选版本。未通过前不进入 Ubuntu 发布或 Pangoo 导入。
