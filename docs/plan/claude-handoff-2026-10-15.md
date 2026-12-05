> 当前任务入口：[项目剩余清单](project-remaining-2026-10-15.md)。已验收版本已发布 Ubuntu 两套；ingcho 四项开启，pangoo 与 Windows 四项关闭。未完成的是 pangoo 数据迁移、迁移后启用及专项整机冷启动；各自前置条件见清单。增强、外部补验及原站取证继续按既定范围暂缓，不导入原站数据、不使用 Git、不访问原站。

> 最新发布、备份、健康与回滚：[双环境发布交接](ubuntu-dual-verified-release-2026-10-15.md)。

## 历史记录（以下按发生阶段读取，不作为当前待办）

# Claude 交接（2026-10-15）

> 2026-10-15 新范围：保留 ingcho，并已在 Ubuntu 建立独立 Pangoo 环境，两边由现有管理员分别管理。原站数据只导入 pangoo；当前尚未收到导出文件，未执行原站数据导入。ingcho 四项开启；pangoo 在导入阶段四项关闭；Windows 开发环境四项继续关闭。不使用 Git、不访问原站。 当前入口、隔离/验收及待导入范围见 [Pangoo 交接](pangoo-isolated-environment-2026-10-15.md)。先前“Ubuntu 四项开启”指 ingcho，不含新建 Pangoo；先前收尾 0 项不含本次新增待提供文件的数据迁移。

> 当前收尾已重新核对：[现状与证据索引](current-closeout-status-2026-10-15.md)。Ubuntu 报价 PDF 配置遗漏已补齐；本期已确认待修/交付 0 项、新增必需资料 0 项。历史模块/邮件计数及下方资料请求仅为历史，已暂缓与范围外不记为通过。Ubuntu 四项开启，Windows 四项关闭；不使用 Git、不访问原站。

> 2026-10-15 正式环境复查通过：立即发送和定时队列邮件各一封，SMTP 接受、真实 INBOX 收件、默认定时自动同步回 CRM 均已核实，每封只提交一次；后台 73 条实际任务 outcome=ran，过期租约 0；连续 270 秒健康 402/0，进程未重启。本机四项继续关闭，无根配置或产品代码变更。 详见[真实收发复查记录](ubuntu-daily-live-check-2026-10-15.md)；下方首次启用时“未实投测试邮件”等记录保留为历史。

> 最新日常状态：2026-10-15 用户明确授权 Ubuntu 正式日常运行：发信、发送队列、邮件自动同步、后台 Agent 四项已开启。此前关于 Ubuntu 四项关闭的限制已被本次授权替代；Windows 开发环境仍全部关闭。不使用 Git、不访问原站；Google、阿里、公网追踪及此前暂缓的外部补验继续暂缓。 Ubuntu 四服务 active/enabled，API/App/Agent 实际进程四个环境开关均为 true；修复后 65 秒健康 369 次、0 失败，三个应用 NRestarts=0，局域网 HTTPS 登录、会话和 SSO 选项检查均 200 且证书校验通过。Windows 根配置哈希不变，健康 232/0，四项有效开关仍为 false。 具体启动修复、备份及回退见 [正式启用记录](ubuntu-daily-activation-2026-10-15.md)。自动收信的下一轮定时重试已完成，Zoho 返回 IDLE，最后同步 2026-10-15T08:09:04.108 UTC，错误与重试标记清空；API 修复后持续 NRestarts=0。以下旧关闭状态均为历史记录。

## 最新收尾：个人邮箱绑定与本轮范围

2026-10-15 最新决定：管理员创建/删除 CRM 本地子账号；每位使用者在自己的账号下，通过“设置 → 邮箱账号 → 添加邮箱”自行绑定 Zoho/IMAP，仍需具备邮件更新权限。邮箱归属由登录会话确定，凭据加密保存，不要求管理员集中收集应用密码。第二真实邮箱、别名、阅读回执及原站日期/批量上限/角色对照补验均按用户决定暂缓；公网追踪、Google、阿里继续不接入。本轮不再索要这些资料，也不把暂缓项算作已通过。

已复跑邮箱既有集成测试：12 通过、0 失败、114 断言，使用 IMAP/SMTP 替身和独立 PostgreSQL 数据库，覆盖多邮箱连接、凭据隐藏、跨账号及撤销授权隔离；无真实发信，测试库清理已验证。证据：`.scratch/mailbox-self-service-20261015-result.json` 和同名 `.log`。页面仅要求登录，API 使用会话用户 ID，连接/重连/断开均校验归属；无需为本次要求新增绑定功能。真实第二账号连接未在本轮验收。

Windows 开发预览已更新为 `.next-codex-closeout-20261015`，BUILD_ID `F_yAbFGZGUVInJ4KWpfmr`，构建后 1367 个源文件哈希复核通过，30 秒健康 228 请求、0 失败，根 `.env` 未变；发信、队列、自动同步、后台 Agent 保持关闭。发布证据：`.scratch/codex-closeout-deploy-result.json`。Ubuntu 既有发布和已通过的整机重启验收不变。

此前正文中的“待补资料/待验”保留为历史记录，当前处理状态以上述用户决定为准。最新有界阅读回执探测未取得回执，IMAP 返回 Socket timeout；不得记作通过。该次探测无 SMTP 调用，独立容器、端口和目录已清理，日常配置未变。

本文件是 2026-10-15 的工作入口，接在 [codex-handoff-current-2026-10-14.md](codex-handoff-current-2026-10-14.md) 之后阅读。最新收尾见 [六类验收与 Ubuntu 修复发布](codex-six-category-acceptance-2026-10-15.md)，更早基线见 [本地账号、Ubuntu 与 Zoho 发布记录](codex-closeout-ubuntu-zoho-2026-10-15.md)。用户已确定 Ubuntu 为日常入口、Windows 为开发环境。继续不使用 Git、不访问原站、不接阿里，日常服务发信/自动同步/后台 Agent 保持关闭；用户授权的独立 Zoho 测试范围为 `eric@ingcho.com` 和 `paul@ingcho.com`；Paul 已确认收到批量和自动回复。日常开关继续关闭。

## 一、运行状态

| 项 | 当前值 |
| --- | --- |
| 预览 | `http://localhost:3200`，工作区 `okki-test` |
| 日常入口 | `https://192.168.0.111:3200`，Ubuntu 工作区 `ingcho`；BUILD_ID `PbP0tgaFafHP9XCnrCSym`，构建 `.next-codex-public-read-fix-20261015`；追加授权冷启动复验通过：四服务自动恢复、三个 SQL 前置成功、健康 171/0；无需人工重启服务，见最新记录 |
| 构建 | `.next-codex-closeout-20261015`，BUILD_ID `F_yAbFGZGUVInJ4KWpfmr`，30 秒健康 228 请求 0 失败；前版 `.next-codex-admin-delete-20261015` 保留 |
| 前端历史构建 | `.next-claude-p1-checks-20261015`（`8J_6VtCf_IemYO91ZhsaR`）、`.next-claude-admin-accounts-20261015`（`Mu3eRw-c2TB5MNkFTKLXI`）、`.next-claude-verification-fixes-20261015`（`9f7lQ7vkQFYBhfqzXYW0w`）、`.next-claude-contacts-fix-20261014`、`.next-codex-m4-identity-20261014` |
| 服务 | API 3001、Agent 2012（`--agent-built` 启动时重建）、监督进程见 `%LOCALAPPDATA%\Temp\aicrm-ingcho-preview\supervisor.json` |
| 预览库 | Docker 容器 `aicrm-restored-postgres`，`127.0.0.1:55440` |
| 测试库 | `C:\temp\AIcrm-preserved-test-environments\postgres-isolated-20261010`，`127.0.0.1:55441` |
| 账号 | 所有者 1 名；普通成员“张三” `zhangsan@ingcho.com`（示例账号，用户已在浏览器登录；初始密码只在对话中给出，未写入文件） |
| 权限管理 | 1 条策略，enabled=false；张三增加 `access-public-reader`，仅 `customer_pool/read/all`，其他权限保留 |

Windows 无数据库迁移，根 `.env` 未改。Ubuntu 已在独立库恢复演练后迁移现有数据库，50 → 168 项，未覆盖为 Windows 数据；三个后台开关及发送队列在 Ubuntu 根配置显式为 false。详见最新收尾记录。

最新发布回执：`.scratch/codex-admin-delete-deploy-result.json`。监督进程 PID 31816；API 34576、App 31952、Agent 22752，PID 仅作本次记录，操作前仍需重新核对身份。API 从工作区源码启动，切换历史前端构建不能回退 API 修复。前一版 `.next-codex-agent-recovery-20261015`（`sMgvCYQjpcr0FE2acMS0J`）及联系人修复版均保留。

## 二、Windows 重启后的恢复步骤（今天实际发生过一次）

1. 打开 Docker Desktop，等 `aicrm-restored-postgres` 起来（55440）。Docker 会顺带拉起其他项目容器（supabase、`crm-postgres` 等），不属于本项目，不要动。
2. 启动测试库，**必须带端口参数**，否则会落到 5432：
   `pg_ctl.exe -D "<目录>\data" -l "<目录>\server.log" -o "-p 55441 -c listen_addresses=127.0.0.1" start`
   用 PowerShell `Start-Process` 启动，避免挂住调用方。
3. 启动预览：`.scratch\start-ingcho-background.ps1 -ServiceArgumentsJson '["--agent-built"]'`，然后 `node .scratch/runtime-health-probe.mjs 30`。
4. 若 3200 报 `EACCES`：端口落入 Hyper-V 保留段（今天是 3117–3216）。需用户以管理员运行 `net stop winnat` 后 `net start winnat`。3200 的永久保留（`netsh int ipv4 add excludedportrange ... startport=3200`）今天未登记成功，需在预览未启动、winnat 已停止时执行。
5. 停止服务前先核对 `supervisor.json` 中 PID 的命令行与创建时间，再 `taskkill /T /F`。

## 三、今天完成并已上线

| 内容 | 证据 |
| --- | --- |
| Codex 联系人删除撤权/缓存修复上线 | 发布回执 `.scratch/claude-contacts-fix-deploy-result.json` |
| 写信冲突提示三语、公海隐藏联系人 Tips 显示原因 | 单元测试 + 独立环境浏览器（繁体）验证 |
| 日历同步：超过 5 页永不完成、状态反转、游标无 CAS | `calendar-sync-paging.spec.ts` 6 项、`calendar-sync-accounts.integration.spec.ts` 4 项 |
| 全天会议：显示日期、时间线分组日期（美洲时区差一天） | `meeting-range.spec.ts` 5 项 + 浏览器（America/Los_Angeles） |
| Agent `recordFact` 并发取消返回原始 40001 → 有界重试 | Agent 全套 235/0 |
| SSO 注册/读回/删除/失败映射 | `sso-providers.integration.spec.ts` 7 项 |
| 管理员管理子账号：新建账号（不受白名单）、重置密码、名下私海客户全部移交、本人修改密码 | `access-accounts.integration.spec.ts` 6 项 + 浏览器全流程 |
| 普通成员不显示“权限管理/组织架构”入口；直接访问显示本地化提示 | 浏览器（成员账号） |
| 客户摘要栏“计划日程/AI 摘要”三语 | 浏览器（繁体） |
| 2 个过时 API 单元测试修正（Gmail historyTypes、黑名单模拟） | API 单元 848/0 |
| 联系人接受/拒绝 Agent 建议：并发状态、同字段替代、私密邮件边界、请求中撤权 | 建议决策集成 5/0，联系人权限集成 6/0；API 类型与修改文件 Biome 检查通过；发布回执 `.scratch/codex-fact-decision-deploy-result.json` |
| 管理员删除本地子账号 | `access-accounts.integration.spec.ts` 9/0，55441 拥有库结束后清理；须先移交私海客户，撤销凭据及会话，保留业务历史，邮箱可重新建号；`.scratch/codex-account-delete-20261015-result.json` |
| 普通成员读取全部公海 | 用户已确认；预览仅增加只读角色，不启用细化权限或增加编辑/领取权限；`.scratch/codex-public-member-read-20261015-result.json` |
| Agent 执行中任务重启恢复 | 完整隔离模拟流程通过，Agent 238/0；已重建并发布预览 Agent，`.scratch/codex-agent-recovery-deploy-result.json` |

回归：API 单元 217 文件 848/0（不含需独占库的 `customer-recycle-http.spec.ts`）、App 296/0、API/App/Agent 类型检查通过。

## 四、已修复并发布：联系人“接受/拒绝 Agent 建议”

`apps/api/test/contacts-fact-decision.integration.spec.ts` 修复前复跑为 1 通过 / 4 失败（`.scratch/codex-fact-decision-red-20261015.log`），以下问题现均已修复：

1. 同一条建议同时接受和拒绝，两边都成功（状态与字段可能不一致）。
2. 同一字段两条建议同时接受，留下两条 APPLIED。
3. 记录含读者无权查看的邮件时，读取会隐藏建议，但 `decideFact` 仍可接受，把私密邮件推导内容写入共享字段。
4. 请求开始后撤销编辑权限，接受仍生效。

实现（`apps/api/src/contacts/contacts.service.ts` 的 `decideFact`）：事务内先锁联系人行 `FOR UPDATE`，再以 `requireWorkspaceRole` 和 `recordActionAllowed(..., "contact", contactId, "update")` 检查当前权限，避免等待锁时沿用旧权限。沿用读取侧 `hasPrivateMail` 规则，命中时接受和拒绝均返回 404。用 `updateMany where { id, status: PROPOSED }` 条件更新，计数不为 1 返回 409；替代旧 APPLIED 与采纳、字段写入在同一事务和行锁内完成。

修复后建议决策集成 5/0（两种并发场景各跑 5 轮），联系人权限回归 6/0；均使用 55441 随机拥有库，schemaDiff=0，结束后删除并验证不存在。证据为 `.scratch/codex-fact-decision-green-20261015.log`、`.scratch/codex-fact-decision-green-20261015-result.json`、`.scratch/codex-contact-independent-20261015.log`、`.scratch/codex-contact-independent-20261015-result.json`。修正既有测试断言的可空类型问题，API 类型检查及两个修改文件的 Biome 检查通过。`docs/api.md` 已同步。

本地预览发布完成：构建期间及重启后核验 1367 个源码文件摘要一致；停止旧监督进程 37472 前核对命令行与创建时间；使用 `--agent-built` 重建隔离 Agent 并启动监督进程 38676。第 20 轮三个服务就绪，之后 30 秒健康检查 232 请求 / 0 失败；页面实际 BUILD_ID 与新构建一致。原前端构建目录保留，根 `.env` 摘要不变，无迁移；发信、自动同步、后台 Agent 继续关闭。证据：`.scratch/codex-fact-decision-deploy-result.json`、`.scratch/codex-fact-decision-readiness.json`、`.scratch/codex-fact-decision-health.json`、`.scratch/next-codex-fact-decision-20261015-build-result.json`。

需要复跑时：`node .scratch/run-owned-suite.mjs apps/api <名称> test test/contacts-fact-decision.integration.spec.ts`。预览库未写入测试夹具，后台 Agent 保持关闭。

`contacts.enrich` 只读审查无新问题（写操作按联系人 update 权限）；后台关闭时会把状态标为 PENDING 并长期停留，属设计行为。

## 五、需要用户决定

| 事项 | 说明 |
| --- | --- |
| SSO 受信任地址 | 真实公网 IdP 的发现地址不在 `APP_URL` 内会被拒（400）。可放行管理员登记的 IdP 源，或在文档中要求加入 `APP_URL`。用户目前用账号密码登录，不急 |
| 公海权限 | 已决定普通成员可读全部公海，已在预览落地只读角色；新建账号表单存在该角色时默认勾选，管理员仍可调整 |
| 3200 端口永久保留 | 用户确认暂不处理 |
| Ubuntu 局域网环境 | 已完成最新构建、迁移、恢复演练、发布和健康检查；日常业务使用 Ubuntu，Windows 用于开发，两个数据库不合并或自动同步 |
| 旧数据清理 | 3 条无主联系人、约 28 条旧孤立 AgentTask 保留，未删除 |
| Google 与真实研究 | 用户明确不接 Google；模型沿用现有配置，真实对话、重启后续聊、现有 Tavily/模型研究与事实建议接受闭环已验；Ubuntu Node 双栈连接超时已调整并复测，不再索要模型账号 |

## 六、Agent 对话与恢复隔离验收及剩余工作

- 第四节修复、复验与本地发布均完成；无需重复处理。
- Agent 会话状态、断流重连、取消当前轮次后继续、等待中会话重启恢复已用独立运行时和本地模拟模型验证。支持性回归：API 11/0、Agent 23/0、App 49/0。详见 [Agent 对话与恢复隔离验收](codex-agent-recovery-verification-2026-10-15.md)。
- **执行中任务崩溃恢复已修复、隔离验收并发布到预览**：根因是 eve 0.29.4 的 inline ownership 默认租约 860 秒，重启后的本地队列仍把旧进程 owner 视为存活，延迟重新派发。兼容修复让本地队列查询真实存活消息，旧 owner 消失即可恢复；其他 world 保留原有租约行为。原完整模拟流程已通过：同一任务/session 恢复，模型请求共 2 次、任务 outcome=ran、领取次数仍为 1，后台哨兵领取次数仍为 0。Agent 全套 238/0，类型检查及修改文件 Biome 检查通过。
- 修复保存于 `apps/agent/scripts/patch-eve-local-recovery.mjs`，由 Agent postinstall 应用，eve 版本固定为 0.29.4 并同步 `bun.lock`；补丁有版本/源码布局校验，重复执行不修改文件。此修复无新增环境变量、无迁移。原失败证据移存 `.scratch/codex-agent-recovery-red-before-fix/`；隔离成功与清理汇总 `.scratch/codex-agent-recovery-fix-20261015-result.json`，后续发布证据为 `.scratch/codex-agent-recovery-deploy-result.json`。测试进程、端口、临时工作流目录和拥有库均已清理。
- 已确认补丁应用、重新构建隔离 Agent 并重启；最新健康检查 232/0。继续保持发信、自动同步和后台 Agent 关闭。
- 约 60 处 `language === "zh"`：今天已修客户摘要栏两处；范围外模块其余未动。
- 分类计数不变：14 已实现 / 1 未实现 / 10 未验收 / 6 范围外；客户邮件 1/19/9。外部账号类事项见 [授权清单](okki-authorization-checklist-2026-10-14.md)。

## 七、工具与测试说明

- `.scratch/run-owned-suite.mjs <workspace> <名称> <命令...>`：从预览库复制空架构到 55441 随机拥有库，跑整套或多文件测试后删库并核实；已把 `AGENT_URL` 指向关闭端口，测试碰不到预览 Agent。
- `tools/local-runtime/owned-verification.mjs`：需设置 `OWNED_PG_PORT=55441`、`OWNED_PG_BIN`、`BUN_PATH`（否则 API 起不来）、`BSK_PATH`。今天的种子示例在 `.scratch/claude-p1-seed/seed.mjs`。
- `access-department-execution.integration.spec.ts` 假设独占空库，与其他规格同库运行会冲突，按单规格运行即可。
- API `scripts/test-runner.ts unit` 在 Windows 上会因命令行过长失败，需分批运行。
- 预览构建偶发 Next 工作进程内存不足或崩溃（今天 2 次），重试即可；构建脚本会校验源码未变。
- bsk 浏览器会话使用用户真实 Chrome，只在自己的 Agent 窗口操作，不碰用户标签页。
- Agent 恢复复跑：`node .scratch/run-owned-suite.mjs apps/agent codex-agent-recovery-owned-20261015 run scripts/verify-recovery-owned.ts`。使用 55441 随机拥有库、随机 Agent/模拟模型端口和独立 `.eve/.workflow-data`；测试副本增加一个手动任务入口，后台派发仍为 false。eve 在 NODE_ENV=test 下会自动模拟模型，独立运行时需用 production 模式连接本地可控模拟服务；发信、自动同步和后台 Agent 三个开关仍必须显式关闭。详细结果、失败范围和清理回执见上述验收记录。Windows 预览及 Ubuntu 现均已重建包含修复的 Agent。
- 如果依赖重装跳过了生命周期脚本，构建前先运行 `node apps/agent/scripts/patch-eve-local-recovery.mjs`；升级 eve 必须重新检查兼容补丁并复跑崩溃恢复，不可直接移除版本/布局校验。补丁针对一个本地 Agent 实例独占一个工作流目录的运行方式，未验收多进程共享目录。

## 八、本轮六类收尾（最新）

已修复登录跳转循环、公海只读授权在兼容开关关闭时不生效、Ubuntu Node 连接模型供应商提前超时，以及数据库恢复时应用提前启动四项。普通成员只读公海不增加编辑/领取权限。真实 SMTP/IMAP、模型及浏览器证据和仍缺的多账号/别名、MDN、原站材料分开列在 [最新验收记录](codex-six-category-acceptance-2026-10-15.md)。`docs/api.md`、`docs/environment.md`、`.env.example` 已同步；根运行配置仅 Ubuntu 新增 Node 连接尝试参数与选择本次前端构建，四个日常开关仍为 false。用户已授权测试完成后整机重启，执行结果以最新回执为准。

重启恢复最新状态：用户已进入桌面；数据库恢复期间 API/Agent 提前启动的问题已修复，三个应用服务增加真实 SELECT 1 前置检查，独立测试 3/0。当前健康 171/0、严格 HTTPS 通过，业务数量和配置摘要与重启前一致。用户已批准并完成额外一次整机重启复验：四服务自动恢复、三个 SQL 前置成功且各只启动一次、NRestarts=0，本轮无人工重启服务。最终 171/0、HTTPS 通过、业务数量和根配置摘要未变。系统盘为机械盘，冷启动约 7 分 20 秒才全部健康。完整汇总 `.scratch/six-reboot-retest-evidence/final-result.json`；此前人工恢复仅作历史失败证据。最新详细交接为 [六类验收与四项修复](codex-six-category-acceptance-2026-10-15.md)。

用户最新决定：公网邮件打开/点击追踪暂缓使用，移出本轮待验收和资料需求，不配置公网入口。该项记为暂缓而非通过；真实阅读回执（MDN）仍单独待验。日常四个后台开关继续关闭。
