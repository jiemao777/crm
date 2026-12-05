> 用户最新决定：暂时只在本地，Ubuntu 发布主动暂缓；Pangoo 尚无导出文件。后续以 [本地阶段交接](handoff-local-2026-10-17.md) 为入口，不自动启动发布、导入或暂缓增强。

> 2026-10-17 最近验收：[离线修复与最终本机验收](ui-b-agent-offline-2026-10-17.md)。用户已同意离线处理，第 1–3 步完成；当前 `.next-quality-local-20261017-r4`／`lFFfczAgT06q8yOEeJ1fo`。330 单元、类型检查、70 实际检查及 13 离线交互通过；完整控制台 107 条、应用错误 0。原四张业务表摘要不变，Agent 停止、四项关闭。[本地发布物与回滚方案](ui-b-release-preparation-2026-10-17.md)已备；Ubuntu 发布已由用户主动暂缓，Linux 构建、新服务器备份及正式切换未执行，未发布或导入。下方 r8／r9、R1／R2 是历史阶段。

> 2026-10-17 开始按固定顺序执行，当前依据是 [执行计划与实际状态表](execution-state-2026-10-17.md)：本机实际 r8、配置 r9，工具说明源码另有变化；Ubuntu 两套版本及进程开关只读核验与旧发布一致。先完成现状核准、本地定向对账及 UI-B 质量收尾，不自动发布或导入。下方旧阶段状态不能覆盖这次实查。

> 2026-10-16 原站重新逆向已完成：[22 页采集、接口与 REA 核对报告](okki-rea-rerun-2026-10-16.md)。自定义字段仍为 8 项、任务规则仍为 5 条，来源接口仍包含 Leads／SHOPS；未确认功能删除。本轮没有重验本地或部署环境。页面自动保存语言、工作台筛选与刷新时间，并触发一次邮件内容预取，不能称为完全无写入。证据范围、缺失正文与语义未知项见报告。

> 最新运行状态：[Ubuntu 两套正式发布交接](ubuntu-dual-verified-release-2026-10-15.md)。已验收改动现已发布 ingcho 与 pangoo；ingcho 四项开启，pangoo 与 Windows 四项关闭。原站数据未导入，以下“暂不发布/仅本机”等描述属于历史阶段。

> 当前口径已收口到 [总验收矩阵](okki-acceptance-matrix-2026-10-12.md) 和 [最新字段交接](custom-field-transfer-closeout-2026-10-15.md)。本机构建 `.next-fields-transfer-r2-20261015`；Ubuntu 最新改动未发布，Pangoo 数据未导入。下方旧“当前”条目按其发生阶段读取。

> 2026-10-15 本轮文档纠偏、自定义字段导出/导入、五页中文对账已交付本机预览；Ubuntu 未发布。本机四项关闭。当前构建、测试、清理和回滚见 [本轮交接](custom-field-transfer-closeout-2026-10-15.md)；五页差异分类见 [中文对账](five-page-reconciliation-2026-10-15.md)。以下旧构建与“待做”描述仅代表各历史阶段。

> 2026-10-15 UI-A 两批已完成并发布本机预览，Ubuntu 未发布，四项开关关闭；当前构建和完整证据见 [UI-A 完成交接](ui-a-completion-2026-10-15.md)。本轮开工及发布后 2012 Agent、API/App 健康通过，旧启动故障段落保留为历史。

# OKKI ↔ 本地 对齐：交接摘要（2026-10-15）

> 项目级剩余与完工判定：[项目剩余工作与完工判定](project-remaining-2026-10-15.md)（线 1 对齐收口 / 线 2 大件决策 / 线 3 生产与 Pangoo 数据 / 线 4 暂缓范围 / 线 5 质量运维，含 Definition of Done）。
面向下一个接手的 agent 或本人回看。**结论以本文件 + `okki-parity-ledger-2026-10-15.md` + `.scratch/okki-parity-diff/PARITY-MERGED.md` 为准。**

## 0. 一句话现状

已经建立**可复现的双端对账管道**（原站 VOM 快照 ↔ 本地 VOM 快照，同视口 + 稳定判据），跑完 11 个页面对账 + 5 个设置页对账，得到 **9 条登记差异（G1–G9）**和 **1 批已确认等价项**。G1/G2 由用户决定搁置，其余待定优先级；**没有任何代码改动**。

## 1. 权威产物索引

| 路径 | 作用 | 状态 |
| --- | --- | --- |
| `docs/plan/okki-parity-ledger-2026-10-15.md` | **主报告**：方法、逐页结论、缺口登记表 G1–G9、设置页对账、方法学教训 | 权威 |
| `docs/plan/okki-parity-handoff-2026-10-15.md` | 本文件：交接入口 | 权威 |
| `.scratch/okki-parity-diff/PARITY-MERGED.md` + `parity-merged.json` | 操作对账表（11 页，去噪候选） | 权威 |
| `.scratch/okki-parity-diff/build-merged-parity.mjs` | 合并构建器（源站并集 ↔ 本地并集） | 可重跑 |
| `.scratch/okki-parity-diff/source-stable/` | **原站 8 页稳定重拍**（dashboard、客户列表、公海、查重、客户设置、建档建议、收件箱、邮件设置） | 权威源数据 |
| `.scratch/okki-parity-diff/source-detail/` | 原站详情/弹窗：私海详情、公海详情、邮件详情、任务设置、客户导出、（写信弹窗在 `source-gaps/`） | 权威源数据 |
| `.scratch/okki-parity-diff/source-settings/` | 原站 5 个设置页 + 本地设置页 + 本地 5 个页签 | 权威源数据 |
| `.scratch/okki-parity-diff/source-gaps/` | 原站高级搜索弹窗、收件箱基线、下属邮件页、写信弹窗、工作台、渲染稳定探针 | 证据 |
| `.scratch/okki-parity-diff/local-zh/`（另一 agent）`local-zh-pages/`（本会话） | 本地中文态快照（两套，合并使用） | 权威 |
| `.scratch/okki-parity-diff/local-options/` | 本地所有 `<select>` 的完整选项 + 菜单项 | 权威 |
| `.scratch/okki-parity-diff/local-menus/` | 本地菜单展开态截图/HTML | 证据 |
| `.scratch/okki-parity-diff/missing-assets/` + manifest | 补齐的 88 个原站公开 CDN 脚本 | 历史证据 |
| `.scratch/okki-parity-diff/app-analysis.json`（另一 agent） | 对 29 个原站 bundle 的 REA 分析结果（**单条 evidence，不是 session bundle，无法 import**） | 只读 |

复跑命令：

```powershell
node F:/AIcrm/.scratch/okki-parity-diff/build-merged-parity.mjs
```

## 2. 已确认差异（G1–G9）

| # | 类型 | 差异 | 证据 | 成本 | 当前处置 |
| --- | --- | --- | --- | --- | --- |
| G1 | 功能 | **客群体系 + AI 客群**：AI 客群最小版已上线（`CustomerSegment.kind/note` + agent 工具 `create_customer_segment` + 列表徽章/说明）；未做模板库/规则编辑器/推荐模板/推广位与自动监测 | 实施记录见 [G1/G2/G5 方案](okki-parity-g1-g2-g5-options-2026-10-15.md) | 大 | 最小版已交付；完整体系按需再议 |
| G2 | 功能 | **工作台**：✅ **两张 KPI 卡已上线**（客户及时跟进率 / 邮件及时回复率，30 天窗口，本地口径，空分母显示 —）；未回复队列的「忽略/回信」原本就有（`mailWork.change` + 阅读回信）。未做：页签体系、工作台配置/显示设置、汇率计算器、商机跟进视图 | 设计 `okki-parity-g2-workbench-kpi-design.md`（含实施记录与证据） | 小–中 | 已交付；剩余部分按需再议 |
| G3 | 结构 | 原站私海/公海详情 + 联系人 = **同一个** `/crm/customer/personal?company_id=`；本地拆成 4 页 | `source-detail/*` | 无 | 改对账映射为 1↔N，不算缺口 |
| G4 | 闭环 | 邮件详情 ✅ / 任务设置 ✅ / 客户导出 ✅ / **发件箱 ✅（真实 `user_mail_id=32100180`，1543 行，已入对账）** / 任务报表 ✅（团队数据→`任务完成情况`）；**仅剩**邮件搜索结果态与下属邮件页正常态（需账号） | 见主报告 G4 章节 | 小 | 剩两项待补（需账号） |
| G5 | 功能 | **自定义字段**：S1（定义表 + CRUD + 客户设置页签）、S2（客户/联系人详情页可读写；值按定义 id 存、必填按合并结果校验、记录级权限 + 审计）、S3a（**客户列表出现自定义字段列**，可被「列」菜单隐藏/排序）已上线；**S3b 导出列、S4 导入映射本轮已完成（仅本机预览）**；不参与判重/筛选/Agent | 实施记录见 [G1/G2/G5 方案](okki-parity-g1-g2-g5-options-2026-10-15.md) | 大 | S1–S4 窄版已交付；完整版增强暂缓 |
| G6 | 功能 | 三页签本地无：**写跟进设置**（已核实：本地本就没有可修改的跟进时间入口，行为已等价；已把 API 里客户端可传 `occurredAt` 的口子按"不可修改"关闭）、客户成交规则（属产品口径）、布局设置（本产品无对应价值） | `source-settings/*` + 代码 | 小 | **写跟进设置已处理**；其余归档 |
| G7 | 产品决策（非缺口） | **来源清单**：原站内置 8 个系统来源（OKKI获客/小满发现/小满营销邮件/系统推荐/小满助手/官网询盘(OKKI Marketing)/OKKI Leads/OKKI SHOPS）；本地为用户自定义来源。要不要内置自动来源是产品决策 | `config-origin-full-controls` | 小 | 待定优先级 |
| G8 | 功能 | 原站「无效原因」（`/crm/management/leads/cause-of-invalidity`，实拍 77 行）；**本地无"无效线索"状态与流程**，单独加原因表没有落点 | 实拍 + 代码检索 | 小 | **建议不做**（无宿主语义） |
| G9 | 已解决 | 原站有**两套设置入口**：A 面 `/crm/customer/config/*`（移入公海规则/分组设置/标签管理/客户来源/匹配度设置/客户导入）对应本地设置页；B 面 `/crm/management/customer/*`（12 页签）。本地的「匹配度设置/客户导入/标签管理」= A 面，全部存在 | 实拍 `source-settings/config-tab-*` | — | 关闭 |

## 3. 已确认等价 / 不需返工

- **判重设置高度一致**：两边都是「新建客户与已建档客户判重 / 新建线索与已建档客户判重」两页签 + 三档动作（判重且允许提交保存 / 不允许提交保存 / 不判重）+ 相近字段集（本地另有邮箱判重方式）。**这项最影响业务行为，且已经对齐。**
- 语言：原站「简体中文/繁体中文/英文」↔ 本地菜单「简体中文 / 繁體中文（客戶與郵件）/ English」。
- 阅读设置：原站「阅读下一封邮件(推荐) / 回到当前邮件列表」↔ 本地「删除后/移动后/举报后 → 打开下一封邮件 / 返回邮件列表」；原站「启用(大屏快速切换)/停用(小屏更多空间)」↔ 本地「阅读模式 → 列表与正文分栏 / 列表模式」。
- 形态差异（非缺口）：`radio 我的客户/团队客户`↔`tab`；`button 移入公海方式/国家地区（洲）/客户阶段`↔`combobox`；原站「多个回复/转发时，合并前缀」↔ 本地 checkbox「合并回复与转发的重复主题前缀」。

## 4. 覆盖矩阵（原站对照 ↔ 本地）

| 页面对 | 原站捕获 | 本地捕获 | 语言 |
| --- | --- | --- | --- |
| 工作台 / 总览 | `source-stable/dashboard` | `local-zh-pages/dashboard` | 中文↔中文 |
| 客户列表 / 公海 / 查重 / 客户设置 / 建档建议 | `source-stable/*` | `local-zh*` | 中文↔中文 |
| 收件箱 / 邮件常规设置 | `source-stable/*` | `local-zh*` | 中文↔中文 |
| 私海详情 / 公海详情 | `source-detail/customer-*-detail` | `local-five-zh-20261015/customer-*-detail` | 中文对账已完成 |
| 客户导出 | `source-detail/enterprise-customer-export` | `local-five-zh-20261015/customer-export` | 中文对账已完成 |
| 邮件详情 | `source-detail/mail-detail` | `local-five-zh-20261015/mail-detail` | 中文对账已完成 |
| 写信弹窗 | `source-gaps/mail-compose-open` | `local-five-zh-20261015/mail-compose` | 中文对账已完成 |
| 发件箱 / 已发送 | ✅ `source-detail/mail-sent-list`（需真实 `user_mail_id`，深链 `/pro/mail/sent?user_mail_id=32100180`） | `mail-sent-empty` | 仅结构 |
| 任务报表 / 跟进任务 | ✅ `source-detail/teamdata-task-report`（团队数据→`/statistic/biz/report/detail/task1`） | `customer-tasks` | 仅结构 |
| 联系人列表/详情 | 无独立页，内联在客户详情 | `contact-list`/`contact-detail` | 1↔N |
| 无权限态 | 需受限账号 | `mail-subordinate-denied` | — |

本地仍未在原站找到对照的：`contact-list`、`contact-detail`、`customer-tasks`、`mail-sent-empty`、`mail-subordinate-denied`（后两项原因见上）。

## 5. 方法学教训（照做，能省掉今天踩的坑）

1. **渲染稳定判据**：原站页面要 5–9 秒才稳定；**必须**用"连续两次采样行数 / 交互数不变"判定，不能用"行数 ≥ N"。10-12 那批原站捕获全是加载中拍的，导致整轮对账数字失真。
2. **稳固定视口**：`bsk window resize --width 1424 --height 775`（内视口 1408×590）。视口不同 → 断点/可见行不同 → 假差异。
3. **判"打开没打开"不要只看列表计数**：OKKI 邮件阅读态是三分栏，列表仍在。要结合截图或明确的控件标记（我曾因此误判邮件详情"没打开"）。
4. **下拉选项先对齐再判缺口**：原站快照常拍到展开态，选项以 radio/button 出现；本地下拉是 Radix `<select>`，**完整选项就在 DOM 的隐藏原生 `<select>` 里**，用 `evaluate` 抽取即可。不先做这一步，会满屏假缺口。
5. **1↔N 页面映射**：原站把详情+联系人放一页，本地拆成多页；逐页找对应会一直误报。
6. **两端语义差异要排除**：原站页面不暴露 `table/cell/row/radiogroup/status/region`（自定义控件），本地用语义元素 → 这些角色差异不是功能差异，比较时剔除。
7. **交互**：带 `[has-submenu]` 的原站导航按钮要**先 hover 再 click**；企业管理面板里的项是 `<a href>`，**直接读路由**比逐页点省事。

## 6. 纪律与边界（本项目用户明确要求）

- **原站只读**：本轮所有原站操作都是 GET 导航 / 打开弹窗，未提交表单、未发送、未保存、未导出。已知原站整页加载会幂等写 `USER_LANGUAGE`。
- **浏览器**：只用 bsk **自有会话**（本机 `C:/Users/Chen/.local/bin/bsk.exe`），不借用用户标签页；用完 `session stop <id>`。本轮会话 dfee/axcu/ltmf/qfbq/ohvp/kumq/jxyn/xmdr 均已停。
- **本地**：`POST /api/dev-session` 会在**隔离库**（`crm_ingcho_preview_isolated_*`）里 upsert 一个 `dev-*` 用户 + 成员关系 + 7 天 session；本轮没删（可能与既有调试共用）。本地脚本捕获除此外无写入。
- **不要**在被问"已完成什么"时把捕获数量当完成度；差异登记表只登记有证据的项。

## 7. 历史下一步清单（已由本轮交接与五页对账覆盖）

1. **剩余需账号/参数的两项**：发件箱带真实 `user_mail_id` 重拍；任务对照改用 `团队数据 → 任务完成情况` 报表（本地 `customer-tasks` 的候选对照）。「匹配度设置/标签管理」需要用户指路原站入口。
2. **把两对已捕获页加入对账**：邮件详情、写信弹窗 ↔ 本地对应页（结构可比）。
3. **用权威差异表重跑候选清单**：把 11+ 页的"原站独有/本地独有"重新过一遍（注意第 5 节第 1、4 条），旧的英文态结论只保留代码级两条（客群、工作台）。
4. **等用户定 G1/G2/G5–G8 优先级**；未定之前不动代码。若要动，先出设计再实施（本地有新测试与隔离运行器规范，见 `HANDOFF-OKKI-2026-10-12.md`）。

## 8. 相关历史文档

- `docs/plan/HANDOFF-OKKI-2026-10-12.md`：上一轮交接（客户/邮件对齐历史、运行环境、隔离工作区、测试入口）。
- `docs/plan/okki-acceptance-matrix-2026-10-12.md`：总验收表（顶部已加本次对账入口指引）。
- `docs/plan/current-closeout-status-2026-10-15.md`：当前收尾清单（31 模块归位）。

### 设置区结论（2026-10-15，已收尾）

用**正确的两面映射**逐项对照并把 5 项待办全部闭合后：**本地 15 个设置页签全部有对应**，其中 11 项高度/逐字一致（移入公海规则、分组设置、匹配度设置、建档黑名单、客户阶段、客户类型、判重设置、动态设置、客户上限、任务规则、跟进规则），3 项为同类实现（标签管理、客户导入、客户来源）。**设置区没有功能缺口**；唯一实质差异是原站内置 8 个系统来源 vs 本地用户自定义来源（产品决策）。
原站 B 面另有 4 个页签本地没有：客户成交规则、写跟进设置、布局设置、自定义字段（仍属 G5/G6）。

### 决策文档

G5/G6/G8 的处理建议与「写跟进设置」设计草案：[okki-parity-gap-decisions-2026-10-15.md](okki-parity-gap-decisions-2026-10-15.md)。

### 写跟进设置（2026-10-15 已实施）

`activityCreateInput` 移除 `occurredAt`，服务端固定 `new Date()`；新增集成 spec 证明"调用方带时间也以服务端为准"。无迁移（schemaDiff 0）。证据 `.scratch/activity-followup-time-result.json`。详见 [决策文档](okki-parity-gap-decisions-2026-10-15.md) 的实施记录。

### 环境运维：预览 manifest 与 dev-session 身份（2026-10-15 补）

- `C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/manifest.json` 丢失会让被监督的 API **启动即崩并按退避重试**；该文件只在整栈启动时写入（`start-ingcho-local.mjs` 仅当缺失才写），**子进程重启不补**。修法：把 `.scratch/ingcho-local-runtime.json` 原样复制过去，等监督下一轮重试即可拉起（本次实测：新 PID → `/health` 200）。
- `POST /api/dev-session` 签发的**不是**新建 `dev@` 用户，而是 `.env` `ALLOWED_SIGN_IN` 首项对应账号（当前是 `eric@ingcho.com`，owner）。此前的中文态截图是以 **owner** 身份拍的。
- 隔离库当前是空的（0 客户 0 活动）；验收脚本自建临时数据并已清理，残留 0。

### 方案文档

- G5/G6/G8 处理建议 + 实施记录：[okki-parity-gap-decisions-2026-10-15.md](okki-parity-gap-decisions-2026-10-15.md)
- G1/G2/G5 选项与工作量：[okki-parity-g1-g2-g5-options-2026-10-15.md](okki-parity-g1-g2-g5-options-2026-10-15.md)

### G2 工作台 KPI（2026-10-15 已实施上线）

总览新增「关键指标」卡：客户及时跟进率 / 邮件及时回复率（30 天窗口，本地口径，仅本人；空分母显示 —）。API 新增 `dashboard.summary.timeliness`，纯函数 `workbench-timeliness.ts` 有单元测试，集成测试按任务截止时间断言计数。预览已切到构建 `.next-g2-workbench-kpi-r2-20261015`（回滚见设计文档）。详见 [设计文档](okki-parity-g2-workbench-kpi-design.md)。

### G1 AI 客群（2026-10-15 已实施上线）

`CustomerSegment` 加 `kind`（MANUAL/AI）与 `note`；agent 新工具 `create_customer_segment`（rep 确认后写入，按契约补全 15 个过滤器键的默认值，同名走 upsert）；我的客群列表给 AI 客群显示「AI 客群」徽章与说明。集成测试与页面验收已过，预览已切到构建 `.next-g1-ai-segment-20261015`。

### 环境事件：隔离 Agent（2012）无法启动（2026-10-15 14:55 起）

监督每 ~73s 重启 agent；启动器报 `Built server did not become healthy within 60s`；轮询 84s 端口从未监听。已排除：`eve build` 正常（退出码 0）、构建产物直接运行后 `/eve/v1/health` 返回 200、Docker 正常、与本轮代码无关（G1 工具在 13:54–14:40 之间多次正常启动）。剩余范围指向 `eve start` 的 server 拉起/sandbox 步骤。可选处置见 [G1/G2/G5 方案](okki-parity-g1-g2-g5-options-2026-10-15.md) 末尾章节。**app 3200 与 API 3001 健康。**
