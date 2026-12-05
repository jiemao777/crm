# 六类收尾验收与 Ubuntu 修复发布（2026-10-15）

> 当前收尾已重新核对：[现状与证据索引](current-closeout-status-2026-10-15.md)。Ubuntu 报价 PDF 配置遗漏已补齐；本期已确认待修/交付 0 项、新增必需资料 0 项。历史模块/邮件计数及下方资料请求仅为历史，已暂缓与范围外不记为通过。Ubuntu 四项开启，Windows 四项关闭；不使用 Git、不访问原站。

> 2026-10-15 正式环境复查通过：立即发送和定时队列邮件各一封，SMTP 接受、真实 INBOX 收件、默认定时自动同步回 CRM 均已核实，每封只提交一次；后台 73 条实际任务 outcome=ran，过期租约 0；连续 270 秒健康 402/0，进程未重启。本机四项继续关闭，无根配置或产品代码变更。 详见[真实收发复查记录](ubuntu-daily-live-check-2026-10-15.md)；下方首次启用时“未实投测试邮件”等记录保留为历史。

> 最新日常状态：2026-10-15 用户明确授权 Ubuntu 正式日常运行：发信、发送队列、邮件自动同步、后台 Agent 四项已开启。此前关于 Ubuntu 四项关闭的限制已被本次授权替代；Windows 开发环境仍全部关闭。不使用 Git、不访问原站；Google、阿里、公网追踪及此前暂缓的外部补验继续暂缓。 Ubuntu 四服务 active/enabled，API/App/Agent 实际进程四个环境开关均为 true；修复后 65 秒健康 369 次、0 失败，三个应用 NRestarts=0，局域网 HTTPS 登录、会话和 SSO 选项检查均 200 且证书校验通过。Windows 根配置哈希不变，健康 232/0，四项有效开关仍为 false。 具体启动修复、备份及回退见 [正式启用记录](ubuntu-daily-activation-2026-10-15.md)。自动收信的下一轮定时重试已完成，Zoho 返回 IDLE，最后同步 2026-10-15T08:09:04.108 UTC，错误与重试标记清空；API 修复后持续 NRestarts=0。以下旧关闭状态均为历史记录。

## 最新收尾：个人邮箱绑定与本轮范围

2026-10-15 最新决定：管理员创建/删除 CRM 本地子账号；每位使用者在自己的账号下，通过“设置 → 邮箱账号 → 添加邮箱”自行绑定 Zoho/IMAP，仍需具备邮件更新权限。邮箱归属由登录会话确定，凭据加密保存，不要求管理员集中收集应用密码。第二真实邮箱、别名、阅读回执及原站日期/批量上限/角色对照补验均按用户决定暂缓；公网追踪、Google、阿里继续不接入。本轮不再索要这些资料，也不把暂缓项算作已通过。

已复跑邮箱既有集成测试：12 通过、0 失败、114 断言，使用 IMAP/SMTP 替身和独立 PostgreSQL 数据库，覆盖多邮箱连接、凭据隐藏、跨账号及撤销授权隔离；无真实发信，测试库清理已验证。证据：`.scratch/mailbox-self-service-20261015-result.json` 和同名 `.log`。页面仅要求登录，API 使用会话用户 ID，连接/重连/断开均校验归属；无需为本次要求新增绑定功能。真实第二账号连接未在本轮验收。

Windows 开发预览已更新为 `.next-codex-closeout-20261015`，BUILD_ID `F_yAbFGZGUVInJ4KWpfmr`，构建后 1367 个源文件哈希复核通过，30 秒健康 228 请求、0 失败，根 `.env` 未变；发信、队列、自动同步、后台 Agent 保持关闭。发布证据：`.scratch/codex-closeout-deploy-result.json`。Ubuntu 既有发布和已通过的整机重启验收不变。

此前正文中的“待补资料/待验”保留为历史记录，当前处理状态以上述用户决定为准。最新有界阅读回执探测未取得回执，IMAP 返回 Socket timeout；不得记作通过。该次探测无 SMTP 调用，独立容器、端口和目录已清理，日常配置未变。

本轮接续 [账号、Ubuntu 与 Zoho 收尾](codex-closeout-ubuntu-zoho-2026-10-15.md)。用户所说的“6 个故障”沿用六类验收范围；目前确认并修复的是下述四个具体问题，不能把六类验收都写成六个已修复缺陷。

## 约束与环境

用户最新决定：暂不使用公网邮件打开/点击追踪，当前不配置公网追踪入口，也不再索要相关域名或 HTTPS 地址。阅读回执独立保留待验。

- 不使用 Git、不访问原站、不接阿里、不接 Google；本轮未改变这些约束。
- Ubuntu `https://192.168.0.111:3200` 为日常入口，Windows 为开发。日常 `MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED` 均为 `false`。
- 用户授权独立环境使用现有模型/研究配置，以及仅向 `eric@ingcho.com`、`paul@ingcho.com` 发送测试邮件。单独进程手动执行指定任务，未开启日常队列或调度。
- 独立 PostgreSQL 容器 `aicrm-six-e30bdfb0a1fe`，仅绑定 `127.0.0.1:55451`，数据库 `crm_main_products_test_e30bdfb0a1fe46f0b8a445c8a92a8aff`；复制架构和所需加密配置，未复制业务数据。API 3311、App 3330、Agent 2014，独立工作流目录。
- 当前无可调用的浏览器插件，使用独立 Playwright Chrome 配置验证隔离页面；未接触用户标签页。密码、密钥、浏览器会话不写入文档或公共回执。

## 四项修复

1. 密码登录返回 200 且会话有效，但页面仍循环回登录页。原客户端先替换路由、再刷新旧的未认证路由产生竞争。成功后改为 `window.location.replace("/")`，由新的完整请求解析会话与工作区。隔离浏览器先复现失败，再验证正常进入工作区。
2. 普通成员已分配 `customer_pool/read/all`，但细化权限开关关闭时 API 和页面仍拒绝读取公海。新增共享只读判定：显式全部公海读取授权生效；兼容开关关闭时保留 owner/admin 原有读取权限；没有该授权的成员仍拒绝。API 重新获取当前有效权限，页面列表和七个详情区域采用同一判定。编辑、领取、联系人/邮件可见性规则保持原有约束。
3. Ubuntu Node 24 请求现有模型供应商时偶发 `ETIMEDOUT`/`ENETUNREACH`，约 0.55 秒失败；同机 curl IPv4 可用、IPv6 不可达。单纯调整 DNS 顺序仍失败；将 Node 网络地址族单次连接尝试窗口调整为 2000ms 后，无密钥连接探针 3/3 通过，真实模型会话及重启后继续对话也通过。Ubuntu 根配置增加 `NODE_OPTIONS="--network-family-autoselection-attempt-timeout=2000"`，已在 Agent 实际进程环境核实；不是修改模型或打开后台任务。短时成功不代表对供应商长期可用性作保证。

4. 整机启动时数据库仍在恢复，API/Agent 已经启动。Agent 留下 PostgreSQL `57P03`（database system is starting up），API 的 systemd 状态虽 active，但 3001 尚未监听；前端随之返回上游错误。数据库真正通过 `SELECT 1` 后重启应用，三个健康接口恢复。新增 `tools/local-runtime/wait-for-database.mjs`，通过既有 PostgreSQL 驱动执行只读 `SELECT 1`；临时不可用有界重试，数据库/凭据配置错误立即失败，输出只含状态码。三个应用服务均增加 ExecStartPre，最长等待 600 秒、systemd 启动上限 660 秒。只等待 Docker 或 TCP 端口不能证明 PostgreSQL 完成恢复。

## 六类验收结果

| 范围 | 本轮结果 | 尚缺内容 |
| --- | --- | --- |
| 1. Ubuntu 登录、账号、公海、联系人与重启 | 浏览器 7 项通过：成员密码登录、公海读取、无管理入口、接受真实 Agent 建议、客户移交后可删号、旧会话撤销、同邮箱可重新建号。数据库确认事实 APPLIED、联系人 title 更新、客户已移交、旧账号禁用且会话为 0。追加授权后的整机冷启动复验通过：四服务自动恢复、三个 SQL 前置成功、171/0 健康、数据与配置核对通过，见后节 | 本类已通过；机械盘冷启动约 7 分 20 秒 |
| 2. 真实模型、研究与恢复 | 使用现有 deepseek 自定义供应商：真实回复、同会话重启保留、重启后继续回复、此前事实保留、后台哨兵领取 0，5 项通过。真实工具经人工批准写入 PROPOSED，再由联系人页面接受为 APPLIED。Tavily 获取 IANA 官方来源，现有模型提取并写入合成客户研究活动通过 | 无本轮已确认未修复的应用缺陷；保留此前供应商网络失败证据 |
| 3. Zoho 同步及多邮箱/别名 | Eric 专用临时文件夹内实际接入、重复同步幂等、移动两端对账、删除确认、同 Message-ID 恢复复用身份，5 项通过；临时文件夹与消息清除。Paul 作为第二收件地址实投，用户已确认收到 | 第二账号自身 IMAP/SMTP 配置未提供，不能当作两个邮箱账号连接验收；真实别名未提供 |
| 4. 定时、批量、自动回复与公海提醒 | 定时发送、取消不发信、两收件人至少 30 秒批量间隔、重复轮询不重发通过；Eric 两封进入收件箱。合成入站触发真实自动回复至 Paul，一次发送且去重。公海提醒真实发送并在 Eric 收件箱确认，重复调用不重发。Paul 用户确认收到批量及自动回复两封 | 自动回复触发入站是隔离合成夹具，不冒充 Paul 实际入站同步 |
| 5. 阅读回执与外网追踪 | 已实投带 `Disposition-Notification-To` 的批量测试邮件；用户确认收件。首次定向 IMAP 检查未发现相应 MDN，第二次连接收到 greeting 超时；用户截图为未请求回执的自动回复邮件，已请改查批量邮件 | 实际客户端 MDN 返回与入库仍待验；用户已决定暂不使用公网打开/点击追踪，该功能暂缓，从本轮待验收与资料需求中移出，状态不是验收通过 |
| 6. 原站差异材料 | 沿用本地已有日期、上限和角色对照记录，未访问原站 | 原始邮件头/筛选时区与精确午夜、原站批量上限、第二角色对照的新增材料未提供；不能凭本地结果宣称原站一致 |

提醒清理时禁用测试规则，会把已发提醒改为 CANCELLED，保留 deliveredAt。这是现有规格明确定义的行为，本轮未改产品代码；最终确认以 SMTP 提交、deliveredAt 及真实收件为证，不通过重发制造“绿色结果”。

## 测试与证据

- `tools/local-runtime/wait-for-database.spec.mjs`：3/0；真实 pg 客户端接收 57P03 时即使 TCP 已连接也必须等待，切换代理后在 55441 拥有库完成真实 SQL；持续恢复超时、不泄露连接秘密、凭据错误不重试。拥有库 schemaDiff=0、结束删除验证通过，证据 `.scratch/codex-database-startup-ready-result.json`。两个脚本 Node 语法检查通过；Biome 无错误，测试专用 OWNED_TEST_DATABASE 标记有 1 条 Turbo 环境缓存提示，本规格直接运行、不经 Turbo 缓存。
- `packages/db/test/customer-pool-read-policy.spec.ts`：1 通过、13 断言。
- `apps/api/test/customer-pool-read-compatibility.integration.spec.ts`：修复前 0/1，修复后 1/0、5 断言；撤销角色立即拒绝，读取授权不能领取。使用 55441 拥有库，结束清理验证通过。
- `customer-pool-profile-edit.integration.spec.ts`：2/0、56 断言，编辑与可见性回归；拥有库清理通过。
- App onboarding 与公海 URL 参数测试：31/0、80 断言；API/App 类型检查通过。
- 浏览器登录红/绿：`.scratch/six-ui-login-red-result.json`、`.scratch/six-ui-login-result.json`。账号及联系人完整流程：`.scratch/six-browser-flows-result.json`，7 项、页面错误 0。
- SQL 公海红/绿与回归：`.scratch/codex-pool-read-compat-red-valid-result.json`、`.scratch/codex-pool-read-compat-green-result.json`、`.scratch/codex-pool-read-profile-regression-result.json`。
- Ubuntu 独立回执归档到 `/opt/aicrm/backups/six-acceptance-20261015`，本地副本 `.scratch/six-acceptance-evidence/`：`real-agent-followup-result.json`、`research-result.json`、`node-network-result.json`、`zoho-sync-result.json`、`mail-delivery-result.json`、`replies-reminders-result.json`、`ui-postconditions-result.json`、`paul-confirmation-result.json`。原始模型失败另保留，不覆盖为成功。
- 真实研究只访问 `https://www.iana.org/domains/reserved` 及 IANA 官方来源，不涉及业务联系人或原站。模型/研究调用沿用已有配置，未索要或新增账号。

## 发布、回退与重启

Ubuntu 当前前端 `.next-codex-public-read-fix-20261015`，BUILD_ID `PbP0tgaFafHP9XCnrCSym`。当前四服务 active/enabled，30 秒健康 171 请求 / 0 失败。API、App、Agent 实际进程中的发信/发送队列/自动同步/后台 Agent 均为 false。12 项公海源码摘要匹配；根配置摘要与重启前一致。联系人 25、用户 2、邮件 1026、线程 839、AgentTask 357、已应用迁移 168，重启前后数量一致。

局域网 HTTPS 使用私有根 CA 严格验证，登录、会话、SSO 选项均 200、证书可信，页面包含新 BUILD_ID。最新回执 `.scratch/six-final-lan-result.json`；早前失败与重启前成功另外保留，不能互相替代。

备份分别位于 `login-fix-20261015`、`public-read-fix-20261015`、`public-read-release-20261015`、`node-network-fix-20261015`、`database-startup-fix-20261015`。前一前端 `.next-codex-login-fix-20261015` / `58-fK7jyvO7iXCL0fgiXL` 及原 `.next` 保留。回退公海/API 修复须配套恢复源码备份并重启 API，只切前端构建不能回退 API。数据库启动修复保留原 systemd 单元，新增文件仅为三个 `aicrm-*.service.d/20-database-ready.conf`；回退这项可移除对应新增 drop-in、daemon-reload，再重启相关应用。根配置备份与夹具 dump 含秘密，仅服务器私有目录保留。

Windows 工作区代码已同步，运行中的开发预览未重新发布，根 `.env` 未改。无新增迁移，未清理旧业务数据，未合并两端数据库。

### 清理

核对进程环境标记后停止 2 个测试网页服务，测试 Agent 由驱动关闭；核对 SSH 命令行后停止本机隧道。核对容器完整 ID 和专属标签后删除拥有容器及匿名卷，确认 55451/2014/3311/3330 无监听。11 个临时测试驱动、3 个隔离前端构建、工作流目录已移除，本机测试密码与浏览器会话文件已删。公共回执归档并记录 SHA-256，为 MDN 补验保留私有夹具 dump（498284 字节、0600），未将测试数据合并至日常库。见 `cleanup-result.json`、`local-cleanup-result.json`。

### 首次整机启动及人工恢复（历史）

用户授权测试清理后整机重启。执行前健康 174/0，日常库新备份 `crm_ingcho-before-reboot.dump` 为 201461374 字节，SHA-256 `d1f8150cc6844f78c271a99a8c210d56eee264aa14469596658eb18f079f2f78`，权限 0600。该轮本任务只发出一次 reboot，后续另获批准追加一次，合计由本任务发出两次。

原启动标识 `cd5faee3-0f70-430c-b371-7bbc883f5de8`；随后先后观察 `125c3583-5627-46c7-9ff6-eb5c4d80acf0`、`56782828-3c45-4aaa-b498-4c4f8402941f`、当轮最后为 `814f21f0-12e8-4f49-89a9-730d35569241`。前几次短暂联网后断开，额外启动的触发原因尚未确认。用户曾见 Samba 提示与停留 logo；当前已明确反馈进入桌面。只读检查见 Samba 为条件不满足而跳过、无待执行 systemd 启动任务。新内核 7.0.0-38 有缺 NVIDIA 模块日志，但旧内核模块索引也无该模块，不能据此认定新内核或 Samba 为根因；未修改 GRUB、内核或显卡配置。

可重复确认的 CRM 故障是 PostgreSQL 恢复时的启动竞争。手工确认 SQL 就绪后重启 API/Agent，恢复健康；随后部署上述启动等待修复，再重启三个应用服务，SQL 前置检查及最终健康通过。该轮恢复依赖人工重启服务，其健康回执不能作为修复后冷启动自动恢复的证明；追加复验结果如下。

### 修复后的追加冷启动复验（已通过）

用户明确批准新增一次整机重启后，已另行备份并完成修复后的冷启动复验。执行前健康 168/0；当前启动标识 `609aafba-c579-4e14-bcf7-88454d71a81b`，不同于基线 `814f21f0-12e8-4f49-89a9-730d35569241`。四个服务 active/enabled，API/App/Agent 的 ExecStartPre 均成功，当前启动各只记录一次成功前置检查，主进程 NRestarts 均为 0，**本轮没有人工重启应用服务**。30 秒最终健康 171/0；严格 HTTPS 三项通过，页面 BUILD_ID 正确；各进程四开关仍为 false。业务数量与根配置摘要均未变，12 项公海源码与数据库前置脚本摘要核验通过。

本轮系统盘确认是旋转机械盘 `/dev/sda2`，冷启动观察到较高 I/O 等待、内存充足且无交换；筛查的内核日志未见磁盘 I/O 错误。首次观察三个健康接口全部返回 200 时 uptime 439.96 秒，约 7 分 20 秒，超过原估计的 3–5 分钟。此为实际启动耗时限制，不把 systemd 的 active 状态提前算成业务就绪；也不据此宣称已完成硬盘健康诊断。

独立复验目录 `/opt/aicrm/backups/six-acceptance-reboot-retest-20261015`，包含授权、前后状态、私有数据库备份、启动诊断与最终汇总。本地副本 `.scratch/six-reboot-retest-evidence/`，入口 `final-result.json`；各回执附 SHA-256。重启前新 dump 为 201461374 字节，SHA-256 `8402022221928bc921a24d5818e2633d494c622804ff492402f6f3f554a21ef8`。复验脚本 `.scratch/six-reboot-retest-audit.py`，与首次失败/人工恢复证据分开保存。

远端回执：`reboot-before-result.json`、`reboot-after-result.json`（人工恢复后的核对）、`crm-boot-diagnostic-result.json`、`boot-kernel-diagnostic-result.json`、`reboot-cause-result.json`；数据库等待修复部署回执在 `/opt/aicrm/backups/database-startup-fix-20261015/deployment-result.json`。本地历史 `reboot-pending-result.json` 与首次启动诊断属于中间失败/人工恢复记录，以本节及 `.scratch/six-reboot-retest-evidence/final-result.json` 为最新结果。首次 API 未监听回执另存 `crm-boot-diagnostic-first-result.json`，后续冷启动观察单独放在复验目录。
