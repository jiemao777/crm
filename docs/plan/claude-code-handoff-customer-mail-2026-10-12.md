# Claude Code 交接：OKKI 客户与邮件对齐

最新实现：待回复/逾期邮件 Tips 本地规则版已按用户选择实现并验收，发布 `.next-codex-customer-tips-20261013`。无需迁移，真实发信关闭，88 SQL断言/11页面/48健康请求0失败，样本已清理。C7/C14完整原站对照仍待验收，计数不变。见 [Tips 本地验收](okki-customer-tips-local-verification-2026-10-13.md)。下方旧 Tips 缺口与构建为历史快照。

2026-10-13 Tips 最新：补取 34 个公开脚本，REA 已定位非空消费字段/分页/操作；仍无本地真实 feeds 来源和生成规则，未加空 Tips，C7/C14 待验收、计数不变。见 [Tips 契约与缺口](okki-customer-tips-contract-2026-10-13.md)。真实发信继续关闭，预览构建不变。

## 2026-10-13 C6/M5/M6 最新更新

C6 列顺序、公海视图偏好和并发保护已补齐，失败快照发件人姓名遗漏已修复。14 项生产页面、六套 SQL/HTTP 376 断言、5 个单元测试/28 断言通过；已发布 `.next-codex-c6-mail-final-20261013`，真实发信继续关闭，样本已清理。计数 1/14/14 加 2 未知不变。详见 [C6/M5/M6 边界验收](okki-c6-mail-boundaries-verification-2026-10-13.md)。下方旧开发缺口与构建为历史快照，以本段和当前矩阵为准。

当前接手执行请优先阅读 [2026-10-13 剩余项交接](claude-code-handoff-remaining-2026-10-13.md)，其中包含全部 30 个未闭合编号、优先级、运行边界和可粘贴接手指令。

## 2026-10-13 续批最新状态（覆盖历史快照）

联系人 CRM 写信及 Gmail 删除/恢复已补齐；M13 设置页面、M11 队列边界和 C2 异常路径已补验收。当前 29 项：**1 已关闭、14 本地已验收但原站证据不可得、14 待验收**，另列 M2c/C1 两项未知，未完全闭合仍 30。C2 原有异常保留代码已验证，此前“未实现”为误记。新发布 `.next-codex-mail-customer-completion-v2-20261013`，真实发送继续关闭。详见 [本批完成记录](okki-customer-mail-completion-2026-10-13.md)。

交接日期：2026-10-12，America/Los_Angeles。项目目录：`F:\AIcrm`，Windows / PowerShell，Bun monorepo，Next.js + NestJS/tRPC + Prisma + eve Agent。

## 最新接手更新（覆盖下方交接时快照）

Claude 建议的四批已走完，Codex 随后按用户确认方案补齐公海资料编辑、只读编号、保存时区、写邮件入口五种组件验收，并修复 10 万条建议查询参数上限。原 29 项已逐项归档：**1 已关闭（M3）、14 本地已验收但原站证据不可得、14 待验收**；两个源行为未知 M2c/C1 另列，当前源站/本地未完全闭合 30 项。下方“29 待验收/31 未闭合”和旧运行参数均为历史快照，不作为当前任务数。

先读 [Codex 收尾记录](F:/AIcrm/docs/plan/okki-codex-closeout-2026-10-12.md)、总验收表顶部三状态清单和剩余范围。后续第 1 批 M5/M6 已补齐失败附件筛选、连字符地址匹配和最近往来成员分组/全量计数，详见 [搜索分组记录](F:/AIcrm/docs/plan/okki-mail-search-groups-verification-2026-10-12.md)，大项统计不变。本地最新构建为 `.next-codex-mail-customer-completion-v2-20261013`，生产浏览器编辑/刷新及数据库持久化已验证，临时样本/设置已恢复；预览发信开关关闭，系统通知权限未修改。C14 的编辑规则为用户确认的本地规则，Tips 等区块及原站权限仍待核。统计、产品、交易、AI 背调、计划日程继续排除本轮。

不得以本地压测通过推断源站建议算法一致，不得把暂缓的真实外部联调算作本地完整验收。

2026-10-13 第 2 批已补C2迁移/回滚、C6列交互和C10配置回执。C10本地验收完成；C2异常保留路径后续已证实存在并验收，C6原站偏好/上限仍缺证。原站排序控件自动保存导致一次意外偏好写请求，是否落库未知；后续不能直接点击原站排序/列配置。见 [客户操作验收](F:/AIcrm/docs/plan/okki-customer-operations-verification-2026-10-13.md)。本批没有改业务代码，沿用当前构建。

## 接手任务

继续用已登录浏览器 BSK 取证、REA 分析原站客户和邮件前端/接口，对照本地实现，补齐明确差异并更新验收表。用户只要客户和邮件，统计、产品、交易模块不在本轮范围。

原来 11 个开发大项已完成本地实现与验证，包括邮件高级搜索；后续核验又发现并修复建档建议的日期筛选、跟进人筛选和默认排序遗漏。**当前 29 个已实现大项仍待完整验收，2 个大项源行为未知，共 31 个未闭合大项。** “已确认开发缺口 0”只说明已记录的缺口已修复，不证明全站没有其他差异。

先推进能只读补证和本地验证的内容。真实外部邮件联调此前由用户暂缓，保持暂缓；不能因为接手而自动开启。

## 接手第一步

1. 阅读 `CLAUDE.md`、`AGENTS.md`，以及 `docs/design.md`、`docs/api.md`、`docs/environment.md`；改 Agent 时再读 `docs/agent.md` 和已安装 eve 对应文档。`CLAUDE.md` 目前只引用 `@AGENTS.md`。交接时未发现根目录 `instruction.ctf.md`，若后来出现则重新核对仓库规则。
2. 运行 `git status --short` 和 `git branch --show-current`，保留现有工作区。交接时在 `main`，有大量历史未提交及未跟踪文件，不能把它们当作本次新改动或临时垃圾。部分新业务代码、测试及文档仍未跟踪。
3. 阅读下方“文档真源”和“运行环境”，检查当前 runtime profile、健康状态及测试证据。历史 PID、浏览器会话 ID 和 green receipt 都是快照，接手后重新核验。
4. 从“建议执行顺序”选一个问题，写清源站证据、本地行为、待验证假设和验证条件，再取证或修改。发现差异时更新对应编号，不另造重复的大项。

完成接手核验的条件：确认当前构建/数据库指向、保留所有原有数据与未提交改动、明确下一项问题的证据和验证方法。

## 文档真源

按以下顺序读取，避免被旧批次日志误导：

| 文件 | 用途 |
| --- | --- |
| [总验收表](F:/AIcrm/docs/plan/okki-acceptance-matrix-2026-10-12.md) | 最新行状态和最后更新节覆盖旧日志；每项编号只计一次 |
| [剩余范围](F:/AIcrm/docs/plan/okki-remaining-scope-2026-10-12.md) | 29 待验收、2 未知、范围外与暂缓项 |
| [最新 REA 后续核验](F:/AIcrm/docs/plan/okki-rea-followup-verification-2026-10-12.md) | 建档建议最新修正、邮件条件取证、权限与网络覆盖边界 |
| [剩余 10 项完成记录](F:/AIcrm/docs/plan/okki-remaining-completion-2026-10-12.md) | 逐项实现、17 页面清单、迁移、测试与清理 |
| [第一优先批](F:/AIcrm/docs/plan/okki-priority-implementation-2026-10-12.md) | 已知公海失败修复、M5 高级搜索及早期 M6 实现 |
| [深度审计](F:/AIcrm/docs/plan/okki-customer-mail-deep-audit-2026-10-12.md) | 源站脚本/接口、静态偏移、早期差异；实施前“未实现”描述需看最新更新覆盖 |

不要把历史正文中的“2 个测试失败”“M6 未归档失败没做”“联系人只记昵称”“C15 无页面”等描述重新当作当前缺口。

## 工作边界

- 代码不添加注释，不加 coauthor 提交。此次交接没有提交、暂存或清理 Git 工作区。
- 共用 UI 来自 `packages/ui`；新增样式/变体在该包实现。React 遵循 no-use-effect，使用现有查询和事件处理方式。
- 智能提取、建议与评分在 `apps/agent`，API 负责授权、数据和事件。不要把模型逻辑移入 API。外部能力缺失时功能不可用，应用仍可运行。
- 只有根目录一份 `.env`，不得输出凭据、建包级 `.env` 或随意启用真实外部能力。新增变量同步 `.env.example`，API 使用的变量也进入 env validation。
- 原站目前只读取证：导航、展开弹窗、查询与筛选。没有授权在原站建客户、改联系人/角色/设置、提交建议、合并/转移客户或发送邮件。打开真实邮件可能改变已读状态，取证时优先保留列表与只读接口。
- 3 条原有无主联系人保留；来源未确认，没有删除授权。55441 服务和保留数据库也保持运行。
- 私有网络导出、截图、请求正文可能含客户和邮件数据，留本机 `.scratch`，不要公开提交或复制到交接正文；不读浏览器 cookie、密码或会话存储。

## 已实现内容与代码入口

| 内容 | 主要入口与当前语义 |
| --- | --- |
| 公海回收失败 | 指定成员容量豁免不被 Agent 再次校验破坏；测试模块依赖/读取授权已修复，32 测试、1021 断言通过 |
| M5 高级搜索 | 持久化邮件回复关系，多邮箱、统一地址任一/全部及完整 HTTP 输入；缺可靠历史引用时不猜回复关系 |
| M6 下属邮件 | `apps/api/src/google/mail-subordinates.service.ts`、`apps/api/src/mail/mail-failed-attempts.ts`；全部下属/部门/成员、高级搜索、未归档失败快照只读列表/详情/附件。详情和附件实时复验权限，保持不代发 |
| M12 邮件动态 | `apps/api/src/companies/customer-mail-trail.service.ts`、对应 router、`apps/app/components/crm/customer-mail-trail.tsx`；逐客户/用户状态与并发令牌、失败重试、公海权限、商机邮件动态去重 |
| M14 撞单 | `apps/api/src/google/mail-collision.ts`；使用现有判重模式及公司/公海组范围，显示真实可读客户与跟进人 |
| M15 往来身份 | `apps/api/src/mail/mail-correspondence.ts`；收件取发件人，发件取 To/CC/BCC，本地优先级 CUSTOMER > COLLEAGUE > ADDRESS_BOOK > OTHER；此优先级未证实等同原站 |
| M17 邮件偏好 | `packages/db/src/mail-preferences.ts` 与 mail settings/compose/mailbox；附件遗漏提醒、新窗口已保存草稿及阻止弹窗回退、原生拼写、AI 能力门控、群发任务/邮件展示 |
| C2b 合并异常 | `packages/db/src/customer-duplicate-scope.ts` 与 companies merge；取消入组仍保留跟进人和准确待审核异常，资源权限不并集 |
| C11 联系人历史 | contacts 修改与历史同事务；12 普通字段前后值、作者快照；没有可靠事件的旧历史不回填 |
| C13 批量跟进 | `apps/api/src/companies/customer-bulk-follow-up.service.ts`、对应 contracts、`apps/app/components/crm/customer-bulk-follow-up.tsx`、`customer-follow-up-mentions.tsx`；富文本、附件/图片、快捷文本、持久化 @、时间日程及细分授权 |
| C15 建档建议 | `apps/api/src/mail/customer-filing-advice.{contracts,service,router}.ts`、`apps/app/components/crm/customer-filing-advice.tsx`、`apps/agent/agent/lib/customer-filing-advice.ts`；证据建议、筛选/列偏好、原子接受和不采纳。最新加 ownerIds、contactFrom/contactTo、updatedAt 排序 |
| C12 页面 | 已检查 17 个生产页面/状态，修复客户详情头部过高和建议表长邮箱挤出操作；只在列举页面范围闭合，没有穷尽角色、弹窗、空态或逐像素一致 |

C15 的重要边界：默认本人建议，可读下属通过 `AccessService.subordinateMailOwners` 每次重新计算；下属建议只读，来源链接走 `/mail/subordinates?subordinate=...&detailOwner=...&thread=...`。`canReview` 只对本人为 true，后端 accept/reject 也限定本人。不要传下属 userId 代替操作者绕过建档授权。API 日期 `[from,to)`，界面结束日期包含整日，原站时区转换还未证实。保留用户明确保存的旧排序偏好。

C15 为检查来源 thread 一致性，会先扫描匹配建议的 id/thread 元数据，再分页；超大列表的内存与参数成本未做负载验收。

## 剩余完整清单

邮件 16 项已实现待完整验收：

| 编号 | 剩余问题 |
| --- | --- |
| M2b | 新邮件 30 秒轮询及原生浏览器提醒 |
| M3 | 已发送收件人展示的逐场景正式回执 |
| M3b | 已发送无未读标记/计数；同用户多邮箱共享已读口径 |
| M4 | 文件夹/标签删除事件、同步持久状态、搜索范围 |
| M5 | 原站命中结果、地址片段/域名匹配、日期转换；附件扩展名/归档字段仍只是静态候选 |
| M6 | 自动标签算法、最近往来日期基准/方向及结果；代发不纳入 |
| M7 | 第二邮箱/别名、Google OAuth 真实联调，暂缓 |
| M8 | 定时到点投递、群发间隔、追踪外链，暂缓 |
| M9 | 供应商自动回复和阅读回执，暂缓 |
| M10 | OS 通知、隐藏页、撤权和重复提示 |
| M11 | 公海提醒端到端实际投递 |
| M12 | 源站重建完整写入行为及多角色结果 |
| M13 | 模板、快捷文本、粘贴及邮件相关入口逐项对照，不扩展产品/订单 |
| M14 | 撞单匹配的原站精确优先级 |
| M15 | 冲突身份优先级、匹配方向及 CC/BCC 原站规则 |
| M17 | 原站提醒关键词、真实外部 AI 行为与完整组合 |

客户 13 项已实现待完整验收：

| 编号 | 剩余问题 |
| --- | --- |
| C2 | 合并字段来源选择、关联迁移的完整对照 |
| C2b | 未入组跟进人异常的源站多角色结果 |
| C3 | 转移/重新分配的源站结果及跨角色执行 |
| C5 | 编辑时分组记忆及并发选择端到端 |
| C6 | 跨页全选在条件/权限变化后的行为、批量上限及列交互 |
| C7 | 私海详情各区块、空态及权限 |
| C8 | 公海周期、冷却、例外的真实执行口径 |
| C9 | 本部门/下级/主管部门的源站实际执行范围 |
| C10 | 配置默认值、在用删除及排序 |
| C11 | 历史姓名/作者快照口径、旧事件可靠来源 |
| C13 | 批量跟进与细分权限全部角色/弹窗组合 |
| C14 | 公海详情逐区块及邮件入口 |
| C15 | 源站算法、评分、接受写 payload、跨人写权限、日期时区及大列表负载 |

两个独立源行为未知项：C1 多联系人查重的精确边界；M2c 同事来信是否触发外出自动回复。M3b 等项内的未知分支已包含在该大项内，不另计编号。

另外 C4 阿里店铺自动建档尚未接入，用户暂缓，不计入上述 31 项。M11b 云空间/日报/周报/月报/报告通知和 M16 发件对象限制按既定决定不做。C12 虽在列举页面范围闭合，C7/C14 的区块与权限验收仍保留。

## 建议执行顺序

1. **邮件搜索、分类与最近往来，M5/M6/M15。** 捕获真正已提交的条件及完整响应，用已有源站数据核对。原站标签任一/全部已确认 0/1；本轮输入地址后保存请求未出现地址条件，不能把填入文本当作地址 token 已提交。最近往来 endpoint 已返回 200，但正文 omitted，自然日/滚动小时与方向都未证明。没有证据时记录未知，不改变现有算法。
2. **权限执行，C9/C2b/C3/C13/C15。** 既有原站普通用户“本人”、部门管理员“主管部门及下级部门”的配置只是配置证据；补运行结果与本地撤权/停用/迁组/跨部门场景。原站跨人写权限没有授权证据，本地保留当前边界。
3. **通知、同步与公海规则，M2b/M4/M10/C5/C6/C8/C10。** 先做隔离本地行为验收，再对照只读源站配置/结果，暂缓真实外部发送路径。
4. **建议规则及剩余区块，C15/M14/M17/C7/C11/C14。** 现有原站客户端与列表响应不能证明后台算法；将可证明的前端契约与未知算法分开处理。历史回填先查可靠来源。

每个问题的完成条件：源站行为有可定位证据、本地实际行为与契约已核对、必要测试/浏览器状态通过、临时资源清理验证、验收行及剩余数量同步。静态注册名、菜单、空搜索结果、模拟发送或窄测试不能证明整个大项完成。

## 运行环境与数据保留

| 项目 | 交接时状态 |
| --- | --- |
| 本地入口 | `http://127.0.0.1:3200/okki-test`，独立 OKKI Test 工作区 |
| 服务 | App 3200，API 3001，Agent 2010；交接时追加健康检查 40 请求、失败 0 |
| 预览数据库 | 127.0.0.1:55440 / `crm_ingcho_preview_isolated_c174cd8e6ee745838ace16f90eee609b` |
| 测试数据库 | 55441，仅自有 `crm_main_products_test_<32位hex UUID>`；保留库不运行测试、不删除 |
| 当前 App 构建 | `.next-codex-customer-closeout-b-20261012`，BUILD_ID `yyvrZ-TT_InPuaGELPFgx`；以当前 runtime profile 再核验 |
| 隔离 Agent 运行副本 | `.pi-runtime/agent-okki-test`；其 workflow history 与原 Agent 分开 |
| Runtime profiles | `.scratch/ingcho-local-runtime.json`、`.scratch/isolated-workspace-runtime.json` |
| Supervisor 状态 | `C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/supervisor.json`；交接快照 PID 43380，操作前重新验证身份和创建时间 |
| 外部行为 | 真实发送、自动同步、后台 Agent 关闭，接手保持关闭 |

`.scratch`、构建目录和 `.pi-runtime` 含本机私有/忽略文件，**Git clone 或只复制已提交文件不能完整接手当前工作**。若换机器，另行保存所需私有证据与未提交代码，凭据用安全方式配置，调整硬编码 Windows 路径。

修改 Agent 源码后按 `docs/environment.md` 刷新隔离副本，再构建/启动；启动器会核对源码摘要，原有 workflow history 保留。

构建可以复用 `.scratch/build-customer-matching-release.mjs`，传一个新的、未在运行的 `.next-...` 名称。该脚本检查预览库、记录源码摘要与构建结果，不自动重启。再参考 `.scratch/select-rea-advice-filters-release.mjs` 选择已验证构建；脚本目前绑定本次构建，下一版先修改副本中的明确名称。不要直接重跑旧脚本发布旧构建。

已有 `.scratch/restart-ui-plan-preview.ps1` 会全量 WMI 枚举，曾发生卡住。重启前验证当前 supervisor 是本项目 `start-ingcho-local.mjs --supervise`，仅操作其自有进程树；不能沿用文档 PID 或因观察超时就重复启动。数据库服务不随 UI 重启清理。

## 验证命令与证据

在仓库根目录运行适合改动的检查：

```powershell
Set-Location F:\AIcrm
bun run check-types --filter=app --filter=api
node .scratch/runtime-health-probe.mjs 5
```

修改 router/输入后，通过 API 包的 `bun run trpc:generate` 更新生成类型，或者使用已配置的 Turbo 依赖任务；不要手写 `apps/api/src/generated/server.ts`。

真实 SQL 验证应先阅读已有自有测试库 runner，再运行。最新两个 runner 为：

```powershell
node .scratch/check-rea-filing-owner-filters-20261012-owned.mjs
node .scratch/check-rea-filing-owner-filters-regression-20261012-owned.mjs
```

它们从预览库只读导出 schema，在 55441 创建随机库，执行测试后删除并验证。会覆盖同名日志/receipt；如需保留历史，先复制 runner 并修改输出名称。确认 helper、本地 PostgreSQL 分发路径、数据库 guard 与测试 guard 均存在后再执行。不要把 root `.env` 指向的预览库直接交给集成测试。

| 验证 | 最近已通过证据 |
| --- | --- |
| 新建档建议跟进人/日期/权限 | 32 断言；`.scratch/rea-filing-owner-filters-20261012-result.json` / 同名 log；测试 `apps/api/test/customer-filing-advice-owner-filters.integration.spec.ts` |
| 原建档/邮件动态 | 63 断言回归；`.scratch/rea-filing-owner-filters-regression-20261012-result.json`；测试 `customer-filing-mail-trail.integration.spec.ts` |
| 新生产页面交互 | 7 项；`.scratch/rea-advice-date-browser-result.json`，日期原生键盘输入，不以脚本设 DOM 值代替交互 |
| 最新代码/构建/清理审计 | `.scratch/rea-next-final-audit.json`；源码摘要匹配、样本清理、测试库清理、BSK 关闭均为 true |
| 构建与类型 | `.scratch/next-rea-advice-filters-20261012-build-result.json`、对应 build log、`.scratch/rea-next-types.log` |
| HTTP 预览与权限 | `.scratch/rea-next-http-result.json`；页面/普通查询 200，未授权下属 403，不可用邮箱 404 |
| 第一批及后续重点回归 | 公海 32 测试/1021 断言、高级搜索 25/118、邮件中心 8/57；前批新增重点场景 235 断言，具体 receipt 见剩余 10 项完成记录 |

新 refined Zod schema 不能继续调用 `adviceListInput.omit(...)`。旧测试已改用 `advicePreferenceInput.shape.filters.parse(...)`，保留原 63 个断言；此测试装配问题已解决，不再当作业务失败。

前批已部署回复关系、建档建议/邮件动态、跟进通知等迁移。最新筛选修正没有改 schema，无新迁移需要补跑。迁移备份/摘要与 153 张原有表数据保留证明见 `.scratch/customer-mail-completion-migration-deployment.json`；不要对已部署迁移做破坏式重建。

## BSK / REA 接续方式

本机 BSK CLI：`C:/Users/Chen/.local/bin/bsk.exe`。先用 `bsk browsers --json` 和 `bsk session list --json` 查当前状态，再为任务创建自有后台会话。Chrome 历史实例 ID fe72f546 仅供定位，重新发现后使用。旧 alyj/nily 等会话已停止，不复用旧 handle，不关闭用户已有标签，不用 `session stop --all`。

源站已观察入口：

- 建档建议：`https://crm.xiaoman.cn/customer/archive-advice`
- 下属邮件：`https://crm.xiaoman.cn/pro/mail/subordinate`
- 收件箱：`https://crm.xiaoman.cn/pro/mail/inbox?user_mail_id=0`
- 邮箱常规设置：`https://crm.xiaoman.cn/pro/mail/config/conventional`
- 客户列表/公海/查重：`/crm/customer/list`、`/crm/customer/public`、`/crm/customer/query`

BSK 已登录 Chrome 与内置浏览器/另一 CDP 浏览器不是同一登录环境。此前 REA 直接连接页面曾跳登录，不能因为那个失败就让用户重新登录，也不能声称 REA 直接操作了 BSK Chrome。本项目使用 BSK 承担 UI/请求取证，REA 承担保留脚本、模块及网络元数据分析。

REA 技能路径：`C:/Users/Chen/.agents/skills/reverse-engineer-anything/SKILL.md`。Claude 接手时先确认工具或 CLI 是否可用；历史 Evidence ID 可能仅在原工具会话存在，优先使用本机已保存完整结果并核对摘要与来源。没有匹配 seed、没有响应正文或工具不可用都不证明功能不存在。

主要证据目录：

- `.scratch/okki-source-audit-20261012`：294 个已加载 URL 对应资产、8 个重点 REA 解析、原接口与控件证据；全网络不完整，部分正文遮盖/截断。
- `.scratch/okki-next-audit`：本轮 138 资产清单、私有 network export、三个请求元数据投影、REA 模块/trace/网络结果。复用相同文件名不等于证明本轮字节一致。
- `.scratch/okki-completion-pages`：8 个源站页面清单；额外详情/高级搜索证据见完成记录。
- `.scratch/okki-completion-local-pages`：17 个生产页面/状态的截图、导航、尺寸与 manifest。

最新元数据投影 REA Evidence：`ev_b27f60e456bea89d519459bec73cea49af44da0c58e70744b5995e9c4af6cd76`。HAR SHA-256 为 `644fbc63b3554339006781af420bde3d0e8e52be82c7024a6ba25f4d7b1e44ef`，只含脱敏元数据，没有原始头、cookie、请求/响应正文；HTTP 版本与阶段计时为 HAR 必填占位。不能把它称为浏览器原生 HAR 或完整接口追踪。

本轮网络导出保留 624 请求，导出时 dropped_requests=546，最近往来正文 omitted。分类优先级、时间规则和建议后台算法仍不能由这些材料证明。REA saveByAdvice API/literal trace 返回 no-match，但原文确有接口注册；未知继续保留。

## 收尾要求

每批只清理自己创建的临时资源，用确切记录 ID/UUID 前缀和清理回执。最近浏览器样本 `rea-advice-qa-13c7e5e94b5c4008b2de16eb38895b65` 已清理；157 张业务表原有数据摘要一致，认证 session 表排除。`.scratch/rea-advice-date-browser-data.json` 已 cleaned=true，不能直接重跑其 seed/cleanup 流程；新样本使用新 receipt 和 UUID，并保留前后数据证明。

结束时更新总验收表、剩余范围及当批证据报告。清楚说明已修复、已验证、未验证和范围外；只对证据覆盖的分支提升状态。不要重新承诺“全部 CRM 已完成”，也不要为了得到通过结果删断言、缩小既定需求或修改原站数据。


