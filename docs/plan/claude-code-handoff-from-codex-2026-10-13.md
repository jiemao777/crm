# Codex → Claude Code：客户与邮件交接

**最新交接见 [第三轮交接](codex-handoff-from-claude-2026-10-13-r3.md)，运行版本与下一步以其为准。**

更新日期：2026-10-13，America/Los_Angeles。本文件覆盖旧交接中的运行版本和下一步；旧验收记录仍保留为历史证据。

本地企业资料卡已完成、发布和验收。当前没有待部署迁移，不需要先重启或重新发布。整体目标未完成，Codex 目标状态为 blocked：剩余工作需要原站规则证据、外部联调或原生能力授权。不要把本地测试通过记成原站对齐。

## Claude 接手后进展（2026-10-13）

- 核对运行状态：构建 `.next-codex-c7-local-company-card-20261013`（BUILD_ID `TAFAfbiArep_cBUarghbH`），监督进程命令行与创建时间已核对，Agent 端口 2012，健康 40 请求 0 失败，迁移 up to date。未重启、未发布。
- C7 新增联系人、关键词推荐：按缓存完成核查，见 [证据](okki-c7-contact-keyword-tips-evidence-2026-10-13.md)。两者均为外部企业库（DX/数据供应商，按 `company_hash_id` 关联）推送；字段与界面已定位，服务端触发规则未知，本地无对应数据源，未开发。解锁需要：外部企业数据源决定，或开启后台 Agent 研究并确认为本地规则。
- M5 的 `76kis`：原站同输入为 0 已在 [M5/M6 取证](okki-m5m6-source-evidence-2026-10-13.md) 中取得；本地保留字母/数字切分是此前有意选择（便于粘贴含数字的完整地址），改与不改需用户决定。收件人显示名与 CC 命中仍需新的原站搜索。
- M5 只读取证（用户批准，5 次加载，仅 USER_LANGUAGE 自动写入）：原站强证据为不按收件人显示名匹配，抄送未证，见 [证据](okki-m5-recipient-name-cc-evidence-2026-10-13.md)。用户决定保留本地收件人姓名匹配（已知差异）；抄送待用户提供已知样本。按用户“按建议做”：C7 两类 Tips 不开发，`76kis` 与多时区国家保持现状，C6 跨客群不做。
- 帮助中心与只读核对（用户同意）：见 [记录](okki-help-center-and-readonly-evidence-2026-10-13.md)。C14 公海编辑规则三方证实一致；C6 选择阶段无 200 上限，新增“我关注的客户”排序差异（未改）；M5 收件人显示名结论更正为未证、抄送未证；C7 帮助中心无 Tips 规则。原站写入仅 USER_LANGUAGE（M5 5 次、权限页会话 1 次）。
- C6“我关注的客户”默认排序已按帮助中心规则实现并发布：`.next-claude-followed-order-20261013`（BUILD_ID `zU_lyrZ3xbXmeIsv05E3_`），健康 72/0，见 [验收](okki-c6-followed-order-verification-2026-10-13.md)。当前运行版本以此为准；选择脚本 `.scratch/select-claude-followed-order-release.mjs`。
- M5 抄送第三轮（用户要求自查，6 次加载，仅 USER_LANGUAGE）：8 封完整头字段均无抄送，抄送仍未证；收发件人条件不匹配 CRM 联系人昵称，与本地一致。见 [M5 证据](okki-m5-recipient-name-cc-evidence-2026-10-13.md)。
- 其余 P1–P3 均需新的授权：原站搜索或客群切换（整页加载即写 `USER_LANGUAGE`）、第二角色账户、外部联调、Chrome 通知、系统剪贴板或真实发送。本轮未执行任何原站操作，未创建样本，无需清理。

## 接手时先读

1. 仓库 AGENTS.md，以及存在时的 instruction.ctf.md；本次未找到后者，不自行创建或推测其内容。
2. docs/design.md、docs/api.md、docs/environment.md。修改对应模块前读相关技能；涉及 Agent 时另读 docs/agent.md 和安装版 eve 文档。
3. [总验收表](okki-acceptance-matrix-2026-10-12.md)中的“本轮 29 项逐项归档”，以及[目标完成审计](okki-goal-completion-audit-2026-10-13.md)。不要重复统计下方历史表中的编号。

工作区已有大量未提交与未跟踪文件。本次 git status 共1495行，仅表示状态输出行数，不表示本轮修改了1495个文件。不要 reset、clean、批量暂存、覆盖别人改动或提交；不加 coauthor，不写代码注释。

## 当前运行状态

| 项目 | 当前值 |
| --- | --- |
| 工作目录 | F:/AIcrm |
| 本地工作区 | okki-test |
| 页面 | http://127.0.0.1:3200/okki-test |
| API / Agent | 3001 / 2012 |
| 预览构建 | .next-codex-c7-local-company-card-20261013 |
| BUILD_ID | TAFAfbiArep_cBUarghbH |
| 预览 PostgreSQL | 127.0.0.1:55440，crm_ingcho_preview_isolated_c174cd8e6ee745838ace16f90eee609b |
| 最后已部署迁移 | 20261014050000_mail_party_phrase_search |
| 当前版本健康回执 | 148次请求，0失败；这是已完成的那次检查，不是本次重新测得 |
| 发信、自动同步、后台 Agent | 均关闭 |

本次已通过 Win32_Process 核对监督进程和三个服务实际存在。PID 会变，不将文档数字当作停止进程的授权。读取 `C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/supervisor.json` 后，再核对真实命令行及创建时间。

根目录只有一个 .env。本轮没有修改它，也没有新增迁移。Agent 2010 曾被其他程序占用，专用预览已改用2012；运行器、API桥接、保护条件和健康工具都按私有 profile.agentPort 读取。不要改回2010，不停止其他程序。Agent 运行目录 `.pi-runtime/agent-okki-test` 及工作流历史保留，见[端口恢复](okki-goal-agent-port-recovery-2026-10-13.md)。

## 已完成，接手后不要重新列成待开发

| 工作 | 验收范围与证据 |
| --- | --- |
| C7 本地企业资料卡 | 私海、公海 Tips 页展示已保存名称、网站、域名、行业、国家、省州、城市、地址；空值“未填写”。8测试、29断言，3项实际页面检查及2项撤权检查；[记录](okki-c7-local-company-card-verification-2026-10-13.md) |
| 公海当地时间、下属邮件时区 | 已取得公海马来西亚推算、主管上海/洛杉矶跨午夜等实际页面证据；[繁体补验](okki-goal-m13-traditional-ui-verification-2026-10-13.md) |
| M4 可可靠映射的旧 Zoho 副本 | 精确账户/文件夹 source、两次缺失删除确认、重复UID与恢复；SQL91及MIME23断言，生产同步入口用假IMAP测试；[记录](okki-goal-legacy-zoho-verification-2026-10-13.md) |
| M13 已知错误中文提示 | 31条固定错误；未知动态消息原样保留；[记录](okki-goal-m13-errors-verification-2026-10-13.md) |
| M13 报价邮件 PDF 预填 | 可用现有PDF转换器时，从真实报价生成草稿附件，权限及版本重新核对；没有发信或改变报价状态；[记录](okki-goal-m13-quotation-pdf-verification-2026-10-13.md) |
| M13 客户/邮件繁体界面 | 静态标签支持zh-Hant，业务值不转换；r2八项和r3五项页面证据分开保存，不宣称每个页面都测过；[记录](okki-goal-m13-traditional-ui-verification-2026-10-13.md) |
| 客户/邮件测试隔离 | 标准入口163文件、510单元测试、69167断言；两个标准集成共7测试、64断言；不依赖旧保留库；[标准入口](okki-goal-standard-test-runner-verification-2026-10-13.md)、[客户隔离](okki-goal-customer-test-isolation-2026-10-13.md)、[邮件隔离](okki-goal-mail-test-isolation-2026-10-13.md) |
| 原两个HTTP测试失败 | following-exit、schedules共享夹具依赖已补齐并通过，见客户隔离记录 |

这些证据有不同版本和基线，不相加冒充同一次全量验收。以前73脚本搜索、2万/10万压测等记录继续保留，不需要无故重跑。

## 剩余工作与优先级

先取得下面P1项目需要的证据或明确范围，再开发。当前授权不足时，不反复重跑本地测试代替缺失的源行为。

| 优先级 | 编号 | 剩余部分 | 下一步及前置条件 |
| --- | --- | --- | --- |
| P1 | C7 | 新增联系人、关键词推荐未实现；企业卡的外部身份、sales、成立年份、员工规模没有可靠来源 | 先核对已有缓存中的字段、触发条件、推荐来源。不能还原时，向用户提交具体缺口与取证范围。企业卡本地范围已明确且完成，不再问同一个范围问题 |
| P1 | M5 | 收件人显示名、CC在原站的命中未证；76kis本地命中而原站为0 | 取得同输入原站响应后决定是否修复。当前本地To/CC地址及姓名有索引，Bcc不参与；不要误写成未开发姓名搜索 |
| P1 | C6 | 原站200上限只有22客户样本；跨客群及跨角色偏好范围缺证 | 本地列顺序、排序和按视图保存已做。原站切客群可能写入，先确认对应授权 |
| P1 | C14 | 多时区国家与原站不一致，原站公海动态差异保留；其他角色编辑权限未证 | 本地不猜多时区国家；保留公海动态是用户决定。编辑、编号、当地时间及本地资料卡已做，不重复开发 |
| P2 | M13 | 原生剪贴板、原站导航/保存执行、原站繁体和PDF契约未证；导出固定列名仍简体 | 原生剪贴板需明确许可，原站写操作需具体授权；组件模拟不能关闭原生验收 |
| P2 | M2b、M10 | 系统通知未实际弹窗验收 | 用户允许本站Chrome通知后再做，不自行修改浏览器权限 |
| P3 | M3b、M4、M7 | 多邮箱已读、真实Zoho/Gmail、第二邮箱/别名/OAuth联调 | 用户当前暂缓外部联调；M4模糊历史副本无可靠身份，不能猜或回填 |
| P3 | M8、M9、M11 | 到点投递、群发间隔、自动回复/回执、提醒交付与追踪 | 真实发送继续关闭，必须等明确授权和只发给自己的具体测试方案；模拟成功不算真实交付 |

第一步建议：读[企业卡缓存契约](okki-c7-enterprise-card-contract-2026-10-13.md)及既有Tips缓存，列出“新增联系人/关键词推荐”仍缺的触发条件、字段与响应。新源站页面加载也有自动写副作用，不能用“只读浏览”绕过原站授权。未取得证据前不编造新增联系人或关键词建议。

本地已验收但原站证据不可得的14项：C2、C2b、C3、C5、C8、C9、C10、C11、C13、C15、M12、M14、M15、M17。各自原因见总验收表；其中M14冲突优先级、M17附件遗漏关键词、C11旧历史均不得猜测。M2c/C1另列为2项源行为未知。

29项当前计数：1已关闭（M3），14本地已验收但原站证据不可得，14待验收。另2项未知不加进29项。未关闭不等于未开发；本地企业资料卡完成没有让C7整项关闭。

## 本轮代码与验证入口

本地企业资料卡新增 `apps/app/components/crm/customer-company-card.tsx` 和 `apps/app/test/customer-company-card.spec.tsx`；私海 `components/crm/record-sheet/company-sheet.tsx`、公海 `app/(app)/[slug]/companies/public/[companyId]/customer-pool-detail.tsx` 的Tips页接入，`lib/traditional-ui-text.ts`增加固定文案。

资料卡直接复用详情页已经过权限过滤的数据，不新增API、AI调用或企业查询。只需客户读取权限；无邮件权限时卡片仍可显示，邮件Tips继续按原权限拦截。网站显示为文本，卡片不创建外链。业务字段不转换简繁体，不用采购额、创建年份、联系人数量代替工商字段。

应用检查在 `apps/app` 运行：

```powershell
bun run check-types
bun test test/customer-company-card.spec.tsx lib/ui-text.test.ts
```

API单元检查在 `apps/api` 运行：

```powershell
bun scripts/test-runner.ts unit customer-mail
```

集成测试用根目录 `.scratch/run-owned-spec.mjs` 创建55441随机库，具体参数先读脚本和标准入口记录。`--standard-runner`调用受拥有库保护的入口；需要西里尔大小写时使用OWNED_ICU。不要直接把DATABASE_URL指向预览或旧保留库运行SQL测试。

当前发布回执 `.scratch/codex-c7-card-final-audit.json`；构建回执 `.scratch/next-codex-c7-local-company-card-20261013-build-result.json`；实际页面 `.scratch/codex-c7-card-browser/`；清理摘要 `.scratch/codex-c7-card-digest-before.json` 和 `-after.json`。私有证据不公开，不复制登录凭据到交接。

有新生产代码后，用 `.scratch/build-customer-matching-release.mjs .next-<新名>` 建独立目录，核对构建结果和源文件哈希，再更新两个私有runtime profile。`.scratch/select-codex-c7-card-release.mjs`只针对当前已验证构建，不能盲目复用发布别的版本。重启前核对监督进程命令行和创建时间；`.scratch/codex-tips-restart.ps1`包含这一保护。健康工具 `.scratch/runtime-health-probe.mjs`按profile读取Agent端口。观察超时不等于服务失败，不只因超时重启。

## 清理与不可触碰范围

- 本轮临时用户、角色、私海/公海样本、凭据已清理；自有任务数0。158张表对比只变rateLimit，原有AgentTask和3条无主联系人未改。
- 旧32条AgentTask含28条孤立任务，缺确切拥有证据，保留。递归搜索没有找到来源，不等于可以删除。
- 55441服务保留，已有运行器命名范围临时库0的回执；本交接未再执行数据库枚举，不把历史清理证明写成刚刚重测。
- 本轮自有BSK会话giuu已停止。交接时看到非本轮会话vvqa，不操作、不关闭；后续会话ID可能变化，禁止 `session stop --all`。授权浏览器为fe72f546，每轮创建并清理自己的会话。
- 独立Agent诊断构建 `.pi-runtime/agent-bootstrap-audit-2ae0582957e444fd9a4f8b25392bf6bd`保留为证据，受控诊断服务已停止。其node_modules为指向原依赖的junction，不能直接递归删除。
- 不碰旧保留库crm_ingcho_preview_20261005_db2925或crm_access_control_20261006，不删除原Agent工作流历史。
- 只做客户和邮件，不扩统计、产品、交易、AI背调、计划日程模块。UI复用packages/ui，不添加样式覆盖；不用useEffect。
- 原站客户详情自动写CreateAsyncTask，整页加载自动写USER_LANGUAGE，列配置/表头会写SetFieldList；旧两次详情授权已用完。新取证先明确具体动作及副作用，不在原站做未授权写操作，也不打开邮件正文。

## 每项如何结案

“已关闭”需要可定位原站证据、本地行为对照和通过的测试/页面验收；“本地已验收，原站证据不可得”必须写明缺证原因和解锁条件；“待验收”必须写清本地还缺什么或哪些实际结果未验证。开发完成不自动关闭。

每完成一项，更新该项验收记录、总验收表、剩余范围及交接；涉及契约或运行变化时更新api/design/environment。没有新改动、失败或未解决风险时不重复跑已通过的全量检查。整体原请求未全部达到，不标记目标complete。
