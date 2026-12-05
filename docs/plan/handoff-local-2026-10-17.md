# AIcrm 本地阶段交接（2026-10-17）

> 最新本机：用户后续授权目标模式视觉修正，现已完成并切换至 `.next-ui-v5-20261017-r3`／`XZxgOxK92VMLdXIHJJK7-`。347 单元、54 页面状态／345 检查、22 交互、完整控制台及 60 健康检查通过。见 [V5 本地交付](ui-v5-local-closeout-2026-10-17.md)。下方 r4/r8 是历史；旧发布源包不含 r36 或 V5，不能直接发布。

## 先读：用户最新决定

用户明确：**“暂时还是先在本地，pangoo暂时还没有导出文件。”**

因此，Ubuntu 发布现在是主动暂缓，不是需要立即催用户确认的事项。Pangoo 迁移、迁移后启用等待文件及后续授权。用户后续授权的 r36 视觉修正也已完成；没有未完成的已授权本地编码任务。此前发布源包仅对应历史 r4，本次没有重打发布包。

本文件用于下一位接手者恢复上下文，不是启动、发布、导入或重启授权。交接仅整理文档，不重新检查远端或实际进程；下文运行信息均注明证据时点。

## 1. 工作规则

- 项目根目录：`F:/AIcrm`。先读 [AGENTS.md](../../AGENTS.md)、相关项目文档及匹配技能。
- 不使用 Git，不覆盖用户修改，不加代码注释或 coauthoring commits；未获要求不委派子代理。
- 只有仓库根 `.env`；不新建包级环境文件。缺少可选能力必须正常降级。
- React 不直接使用 `useEffect`。写 eve 代码前读安装版本随包文档和类型，不能凭记忆改 API。
- 不访问原站、Ubuntu 或外部服务来“顺手补验”。不上传、切换、停服或整机重启。
- 不启动本机 Agent，不启用本机发信、发送队列、自动同步或后台 Agent。
- 不导入或合并任何数据库，不把 Windows 库复制到 Ubuntu，不把 ingcho 数据或邮箱凭据复制到 Pangoo。
- 浏览器只用自有 Agent Window 和登记的标签，不借用户标签，不提取 Cookie/凭据。不额外发消息、发信、付费模型请求或提交业务表单。

## 2. 固定计划与当前完成度

| 步骤 | 状态 |
| --- | --- |
| 1. 核准源码、Windows/Ubuntu 版本与文档 | 已完成；此前配置/实际构建不一致及缺回执已解决 |
| 2. 七类本地定向对账 | 已完成分类及 32 项定向测试；不代表完整原站语义等价 |
| 3. UI-B 与质量收尾 | 最终 r4 本机验收通过；Agent 离线修复已获授权并完成 |
| 4. 发布准备及正式发布 | 本地源包、影响清单与备份回滚方案完成；Linux 构建、服务器新备份、正式切换未做，现主动暂缓 |
| 5. Pangoo 迁移及启用 | 尚无原站导出文件；未试导、未正式导入、未绑定邮箱或启用 |

此前客户/联系人/邮件既定修复、G1/G2 最小版、G5 S1–S4、自定义字段导入导出、UI-A 的已有交付保留，不因旧报告含“待做”而重复开发。

**四个未完成项的性质：** P1 是暂缓的 Ubuntu UI-B 发布；R1 是待文件的 Pangoo 数据迁移；R2 是迁移后的邮箱绑定及日常启用；R3 是需单独授权的 Pangoo 整机冷启动验收。它们不是当前还欠的本地编码任务。

## 3. 历史 r4 验收记录（当前版本见顶部 V5 交付）

以下来自 r4 已封存运行及验收回执，**不是本次交接重新观察的进程状态**。PID 不能长期当作操作凭证；以后任何进程操作前重核命令、创建时间和拥有关系。2026-10-17 主导航批次已把本机预览切到 r8（BUILD_ID `cz9VYhLdEiklxa3lXAr3K`，见 [主导航对齐收尾](menu-alignment-closeout-2026-10-17.md)）；本节的 r4 数字只作历史证据。

| 项目 | 最近验收记录 |
| --- | --- |
| 页面 | `http://localhost:3200/ingcho` |
| App 构建目录 | `apps/app/.next-quality-local-20261017-r4` |
| BUILD_ID | `lFFfczAgT06q8yOEeJ1fo` |
| supervisor / API / App PID | 43256 / 79244 / 15080 |
| 启动模式 | `--api-app-only`；Agent 2012 无监听 |
| 数据库 | `crm_ingcho_preview_view_86b1264bc6b281e0`，127.0.0.1:55440，170 迁移 |
| 主 profile | `.scratch/ingcho-local-runtime.json` |
| 运行回执 | `C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/` 下 manifest、supervisor、pids、runtime-safety JSON |
| 根 `.env` SHA256 | `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397` |

API 启动 guard 直接读回以下四项均为字符串 `false`：`MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED`。App 继承启动器关闭配置，未另作进程内读回，不夸大证明范围。

本机使用的是历史工作副本，不是 Ubuntu ingcho 的最新业务库。最近保护核对为 27 公司、25 联系人、1,063 邮件消息、1 邮箱，四表数量和有序全行摘要不变；不代表整个数据库没有任何写入。

若未来另获授权需要恢复本地服务，先检查主 profile、实际 BUILD_ID、监听和现有进程，不按端口盲杀，不先启动第二套服务。既有入口是 `.scratch/start-ingcho-local.mjs`、`.scratch/start-ingcho-background.ps1` 和 `tools/local-runtime/local-service-supervisor.mjs`；必须保留 `--api-app-only`。不要使用可能启动 Agent 的旧同名脚本或 `--verify-receive`。App 构建回退不等于 API 源码回退。

## 4. 本轮产品改动和验收

### Agent 离线处理

一次 `loadThread` 在最小复现中 1.5 秒内产生 12 次失败流请求，确认安装版 SDK 默认重连是该突发请求的直接来源。修复使用 SDK 公开 API，不修补依赖、不手写协议：

- 新增 App 登录鉴权的 `GET /api/agent/health`，服务端固定地址探测、2 秒超时、no-store、不跟随重定向；只返回可用性，不向浏览器泄露地址或令牌。匿名 401，配置缺失或不可用返回正常离线能力状态。
- 已知离线的历史读取直接使用原权限过滤归档，不发流请求；在线读取用 `stream({follow:false, streamReconnectPolicy:{reconnect:false}})` 及 SDK cursor。
- 提示离线并提供显式重连；禁用发送、建议和待答操作，保留可编辑草稿及归档。失败重连不清草稿，不自动轮询。
- 发送流同样禁用自动重连；不改变原 `/eve/v1/*` 代理的 401/502 语义，不过滤应用错误来凑验收通过。
- 新文案已补齐简体、精确繁体映射及英文。另修复邮件文件夹重复 CRM 标签。新增客群工具说明此前已存在，未重复实现。

主要文件：

- `apps/app/lib/agent-session.ts`
- `apps/app/lib/agent-health.ts`
- `apps/app/app/api/agent/health/route.ts`
- `apps/app/components/crm/agent-thread.tsx`
- `apps/app/lib/i18n-core.ts`
- `apps/app/lib/traditional-ui-text.ts`
- `apps/app/test/agent-offline.spec.ts`
- `apps/app/lib/mail-folder-label.ts`
- `apps/app/app/(app)/[slug]/mail/mailbox.tsx`
- `apps/app/test/mail-folder-label.spec.ts`

这些收尾不修改 Nest API、Agent 运行时、schema 或环境变量。整体 UI-B 相对旧发布源的差异更广，完整路径以发布准备的 impact 清单为准，不把上述文件列表当作全部发布差异。

### 最终 r4 结果

| 检查 | 结果 |
| --- | --- |
| 全量前端单元 | 330 pass / 0 fail，10,539 断言，64 文件；使用无可用数据库端口和关闭开关，不是真实集成 |
| TypeScript | 退出 0 |
| 源码/构建对应 | 805 个冻结输入匹配；独立构建，`next-env.d.ts` 已恢复原字节 |
| 实际页面 | 9 场景 / 70 检查通过 |
| 离线交互 | 13 检查通过，含重连失败保留草稿、15 秒观察、390px 提示可见及无文档横溢出 |
| 助手历史 | 4 条已有归档消息可读 |
| 完整控制台 | 107 条，未截断，应用错误 0；仅沿用浏览器扩展来源排除规则 |
| 独立定向网络 | 91 请求、0 丢弃、2 次能力请求均 200、0 会话流请求 |
| 健康 | API/App 共 60 次，0 失败，每次核对 App BUILD_ID |
| 清理 | 自有主会话和定向会话均已停止，无失败标签；用户登录未登出 |

**不能外推的范围：** r4 全页面网络捕获达到上限并丢弃 383 请求，不能声称全网络完整；91 请求证据只覆盖其定向窗口。早期完整三语多路由 QA 属于另一个 BUILD_ID，r4 新文案有三语单元与直接调用证据，不冒充重新跑过完整三语浏览器。真实 Agent 启动、恢复后发送、真实在线模型响应未测；在线 cursor 只有 SDK mock 回归证据。

## 5. 已备的本地发布源包

| 项目 | 值 |
| --- | --- |
| 包 | `.scratch/ui-b-release-20261017-r1/ui-b-20261017-r1.tar.gz` |
| 大小 | 7,828,826 bytes |
| SHA256 | `c4569c61da7c0173e2217a34321d162704f9138bd1ee18bc9538e13b07ce6550` |
| 内容 | 2,002 普通文件，含 release-input 和来源清单 |
| 来源 | 已发布 1,810 文件基线 + r4 冻结输入与已恢复的 Next 类型引用 |
| 差异 | 246 项：56 修改、190 新增；69 非测试 App/UI、176 测试及 1 Next 类型引用 |
| 独立验证 | Python 逐文件哈希及精确集合、路径/链接检查通过；3 个测试方法含 8 个非法子场景、5 个脚本语法、80 Markdown 链接通过；2,017 个证据文件哈希封存 |

API、Agent 已发布输入、auth/db、迁移、schema、锁文件、部署/运行支持及配置模板不变。原基线未收录 5 个本地 Agent Markdown，已在 `impact.json.omittedLocalAssets` 披露，本次不擅自补入。包内 docs 是旧基线历史快照；当前状态以本交接和现行计划为准。

包不含根配置、业务证据、Cookie、运行 profile、数据库、工作流、依赖或 Windows 构建。**这是源码候选，不是可直接切换的 Linux 成品。** Linux 构建、新服务器备份还原、新发布控制器和正式验收均未执行。当前暂缓发布，不自动开始这些工作。

将来恢复发布时需重新核准服务器，并分别构建，保留各自环境。旧 `.scratch/dual-release/release.py` 固定旧包哈希、tag 和旧回滚目标，不能原样复用。新发布的回滚目标应是切换前实际核准的 `verified-20261015-r1`，不是更早的 closeout/initial；保留旧工作流目录，不自动还原数据库覆盖新增邮件。

## 6. Ubuntu 只保留历史基线

本交接不连接 Ubuntu。最后只读核准见执行状态表；不是新实查。

| 环境 | 最近核准 release / BUILD_ID | 四项开关 |
| --- | --- | --- |
| ingcho | `/opt/aicrm/releases/verified-20261015-r1` / `U5BaG0G4MbovPfaBizt4R` | true |
| pangoo | `/opt/aicrm-pangoo/releases/verified-20261015-r1` / `BHcjARyCtGFYWBMCSs7qA` | false |

Ubuntu 已部署的是此前版本，**不是本次 UI-B**。不能把 Windows 的 false 配置复制给 ingcho；后台开关 false 也不等于 Agent 进程停止。各套数据库、密钥、Cookie、邮箱和持久文件保持独立。

## 7. 证据入口和保留失败

优先阅读：

1. [最终本机离线修复与验收](ui-b-agent-offline-2026-10-17.md)
2. [发布物、影响及备份回滚方案](ui-b-release-preparation-2026-10-17.md)
3. [执行状态与固定顺序](execution-state-2026-10-17.md)
4. [项目剩余工作](project-remaining-2026-10-15.md)
5. [七类本地对账](local-directed-reconciliation-2026-10-17.md)
6. [原站 22 页 REA/bsk 取证报告](okki-rea-rerun-2026-10-16.md)

原始证据：

- [r4 质量汇总](../../.scratch/execution-20261017-offline-r4/quality-verification.json)
- [r4 封存清单](../../.scratch/execution-20261017-offline-r4/artifact-integrity.json)
- [发布准备汇总](../../.scratch/ui-b-release-20261017-r1/verification.json)
- [发布源包影响清单](../../.scratch/ui-b-release-20261017-r1/impact.json)
- [发布准备封存清单](../../.scratch/ui-b-release-20261017-r1/artifact-integrity.json)
- [R1 历史](ui-b-quality-2026-10-17.md)、[R2 历史阻塞](ui-b-runtime-2026-10-17.md)

R1 259、R2 108、中间 r3 107、最终 r4 93 个证据文件原哈希均复核保持。不要覆盖封存目录；脚本多用 `flag:'wx'`，重验应新建编号目录。

历史失败没有改写成通过：R2 反复 502；r3 繁体映射遗漏后重建 r4；r3 跨盘 rename 的 EXDEV、Next 类型回执比较错误、空控制台字段处理、首次未展开聊天的脚本失败均保留。打包时第一次拒绝未核准 Agent Markdown，第二次 tar 绝对盘符被当远端失败，随后相对路径打包和独立核验通过。详情在各权威报告。

不要继续沿用“待用户授权离线修复”“r1 当前运行”或“本机回执仍缺失”的旧结论；也不要把已修好的历史错误重新立项。

## 8. 接手后如何继续

- 当前无需自动运行命令或继续开发。可按此文件查阅本地结果；任何新问题先明确可复现现象、范围和验收条件。
- 2026-10-17 另有一份可执行的新批次：[主导航对齐计划](menu-alignment-plan-2026-10-17.md)。只改本地 Windows 前端导航，不发布 Ubuntu、不启动 Agent、不改 API/schema；浏览器验收要重启本机预览，须先征得用户同意。执行前读该计划的第 3 节（交易子菜单证据已补齐）。该批次已完成，接手请看 [主菜单对齐交接](handoff-menu-alignment-2026-10-17.md)。
- 不反复催 Ubuntu 发布授权。用户将来明确恢复发布，再确认目标、维护窗口并执行发布方案。
- 用户提供 Pangoo 导出文件后，先盘点文件/附件/来源，制定映射和隔离试导方案；不直接正式导入，不假定附件已齐或两站字段完全等价。
- 工作台完整版、规则客群/AI 自动监测、自定义字段高级筛选/布局、收藏组、逐像素克隆和既定外部补验继续暂缓。Google、阿里暂不接入。整机重启单独授权。
- 交接前任务状态：#1–#8 中既有范围任务已完成；#9 为用户主动暂缓的 Ubuntu 发布目标/维护事项，pending，不是编码阻塞。#10 是本交接文档任务，完成后单独记账。

可用于续接的一句话：**“只在 F:/AIcrm 本地，先读 handoff-local-2026-10-17.md；已确认本地范围完成，不发布 Ubuntu，不启动 Agent、不启用开关，Pangoo 等文件，暂缓项不恢复。”**

