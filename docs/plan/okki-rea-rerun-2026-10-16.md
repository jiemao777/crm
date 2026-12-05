# OKKI 原站重新逆向与旧基线核对（2026-10-16）

本轮已重新采集已登录的 `https://crm.xiaoman.cn` 的 22 个列表、工作台和设置页面，保存控件文本、截图、DOM 和网络记录，再用 REA 分析所选的 6 个公开脚本。没有从这些证据确认原站发生了功能删除，也没有足够证据证明整站功能未变。已核实的主要结果是：自定义字段仍为 8 项，任务规则仍为 5 条，来源接口仍包含之前登记的系统来源；部分控件差异与动态数据、较窄视口和表格滚动有关。

本报告比较的是原站新旧证据。本轮没有重新运行本地 CRM、部署环境或原站数据导入验收，不能用它重新判定本地是否存在某项功能。2026-10-15 的 ledger 包含历史阶段的候选缺口，应结合后续交接和已完成的实施记录阅读。

## 1. 范围与产物

- 原站页面捕获时间：UTC `2026-10-16T14:28:32.562Z` 至 `14:35:58.955Z`，北京时间 22:28 至 22:35。单页网络窗口可能早于最终快照。
- 当前证据目录：[okki-rea-rerun-20261016](../../.scratch/okki-rea-rerun-20261016/)。旧基线目录：[okki-parity-diff](../../.scratch/okki-parity-diff/)。原始记录含业务数据，交付索引不复制客户清单或账号标识。
- 采集使用用户已授权的 bsk 自有 Agent Window，会话 `zdsg`，结束后已停止。没有进入客户详情，没有主动打开邮件正文、切换邮件已读状态、点击配置保存或执行导出。
- 页面加载产生了设置保存和邮件内容预取，详见第 4 节，不能将本轮称为“完全无写入”。

| 内容 | 已保存数量与范围 |
| --- | --- |
| 页面 | 22 页，每页 controls、PNG、DOM、network 四类文件 |
| 网络 | 7,784 条请求，其中 1,310 条原站 `/api/` 请求 |
| API 去重 | 94 个方法＋路径组合，93 个唯一路径；不代表 94 个独立业务功能 |
| 脚本 URL | 353 个唯一 CRM CDN JavaScript URL |
| 完整公开脚本 | 16 个，合计 1,330,642 字节 |
| REA 输入 | 6 个脚本，合计 96,890 字节 |
| 文件验证 | 120 个文件登记字节数与 SHA256；22 页文本哈希与 manifest 一致 |

[manifest.json](../../.scratch/okki-rea-rerun-20261016/manifest.json) 是逐页捕获索引。[page-comparison.json](../../.scratch/okki-rea-rerun-20261016/page-comparison.json) 保存新旧路由、视口、控件差异和基线出处。22 对 URL 的 pathname 相同；未据此断言 query、交互状态或完整页面行为等价。

## 2. 页面差异的归因

旧控件视口为 `1408×590`，新控件视口为 `988×536`，新 DOM 记录的窗口为 `994×542`。这些值来自不同采集表面，不能据行数差做像素或功能等价判断。差异算法仅去除元素编号和捕获元数据，再比较文本行多重集；没有消除时钟、业务数据和 ARIA 输出差异。`semanticIdentical=false` 只表示该算法检测到文本差异。

| 页面证据名 | 旧→新文本行数 | 本轮判断 |
| --- | ---: | --- |
| dashboard | 317→324 | 时间、未读计数及工作台业务数字变化，例如客户跟进 14→15、重点客户查看全部 10→11；不据此认定功能变化 |
| customer-list | 364→220 | 列表与筛选控件的可见范围变化；较窄视口、布局及数据均可能影响，未确认控件删除 |
| customer-public | 264→210 | 与客户列表同类限制，接口及列表区域已保存，未确认功能删除 |
| customer-duplicates | 77→73 | 快照少显示“客户电话／客户来源”组；未做同视口展开验证，不能推断查重能力被移除 |
| customer-settings | 84→84 | 去除未读徽标等差异后，已比较文本没有实质增删 |
| customer-advice | 345→343 | 建档建议列表与数据快照变化，未进入客户详情验证后续行为 |
| mail-inbox | 1524→1525 | 未读数及内容列表快照变化；触发自动预取，后续未再进入 |
| mail-settings | 390→390 | 页面文本已对照，未提交设置；不推断后台配置或邮件搜索语义等价 |
| customer-settings-hub | 101→102 | 差异为徽标／采集几何提示，页面入口文本保留 |
| duplicate-rules | 113→106 | 当前快照未显示底部“邮箱”行；截图有表格滚动，接口正文省略，不能判定规则删除 |
| origin-settings | 86→82 | 快照少显示 OKKI Leads 行，但来源接口明确仍含该项 |
| lead-settings | 77→77 | 已比较文本除徽标无实质增删 |
| custom-fields | 115→115 | 仍为 8 个文本字段，字段名、可见范围、归属与编辑／删除入口保留 |
| tag-management | 72→72 | 已比较文本除徽标无实质增删 |
| customer-score | 60→60 | 已比较文本除徽标无实质增删 |
| lead-score | 60→60 | 已比较文本除徽标无实质增删 |
| follow-text | 90→91 | 差异为徽标／采集几何提示，已比较设置文本保留 |
| lead-invalid-reason | 77→77 | 已比较文本除徽标无实质增删 |
| b-customer-limit | 179→159 | 某成员占用数 1800→1801；窄视口未显示操作列与编辑按钮，未确认编辑能力变化 |
| b-customer-dynamic-2 | 60→61 | 开关及提示文本保留；旧精确快照缺失，使用较早同标题快照作替代 |
| task-setting | 154→154 | 5 条任务规则及开关状态一致，接口进一步支持该列表 |
| config-origin-full | 79→76 | 快照少显示 OKKI SHOPS 行，接口中该来源仍存在 |

动态设置的旧 `source-settings/b-customer-dynamic-2-controls.txt` 不存在，使用 `source-settings/b-customer-dynamic-controls.txt`。替代文件为 60 行，SHA256 为 `6f7062bc444da455b5eb95b986e843024504118208ac4cb20eef14fec4d2f1bb`。该例外已在 comparison 的 `baselineNote` 登记，不能称为原 `manifest-rest` 精确状态的复验。

### 2.1 自定义字段

控件树仍列出 `WhatsApp`、`Mobile phone`、`Skype`、`Facebook`、`LinkedIn`、`产品范围`、`录入日期`、`创建人`，共 8 项，均显示类型“文本”、可见于“客户管理”、归属“公司信息”，各有编辑／删除入口。

`GET /api/fieldSettingRead/externalFieldList` 请求 `d52fa285069da:n238` 返回 HTTP 200，但正文为 `omitted`。因此“8 项”由页面证据支持，不能称为该接口正文已完整复核。没有点击新增、编辑、删除、导入或导出，也没有重开已完成的本地字段功能缺口。

### 2.2 来源与滚动表格

`origin-settings-network.json` 中请求 `dd15378ee073e:n213`：

```text
GET /api/fieldSettingRead/fieldItemFullList?item_type=2
HTTP 200，业务 code=0，正文 available
```

`config-origin-full-network.json` 中请求 `d9ff3f626877f:n211`、`:n319`：

```text
GET /api/customerRead/originList?show_all=0
HTTP 200，业务 code=0，正文 available
```

两类来源数据均有 16 个顶层项，递归展开共 45 个节点。`OKKI获客` 有 8 个子节点；返回结构仍含 `小满发现`、`小满营销邮件`、`系统推荐`、`小满助手`、`官网询盘 (OKKI Marketing)`、`OKKI Leads`、`OKKI SHOPS`。其中页面未显示的 Leads／SHOPS 不能认定为已删除。另一个 `item_type=102&page=1&page_size=200` 响应为 18 个条目，应与来源树分别理解。

旧文档关于“本地是否要内置原站系统来源”的结论仍属产品取舍。本轮只确认原站数据，没有重验本地来源清单或更改默认值。

### 2.3 任务规则与启用状态

`task-setting-network.json` 请求 `d3d97eecc7869:n250`：

```text
GET /api/workflowRuleRead/list?rule_type=2&pageSize=20&curPage=1
HTTP 200，业务 code=0，data.total=5
```

| 规则 | 页面开关 | 响应 disable_flag |
| --- | --- | ---: |
| 客户邮件在24小时内回复 | 关闭 | 1 |
| 24小时内回复阿里询盘 | 开启 | 0 |
| 5星客户的邮件12小时内回复 | 关闭 | 1 |
| 1星客户60天至少跟进1次 | 开启 | 0 |
| 5星客户30天至少跟进1次 | 开启 | 0 |

这 5 条响应的 `enable_flag` 都为 1，不能单独将它解释为页面开关。当前 UI 状态与 `disable_flag` 对应；此对应关系只由当前观测支持。工作台请求同一路径时使用 `page=1&page_size=9999`，也返回这 5 条。参数风格不同，不应仅按 query 字段名拆成两个功能。

### 2.4 其他可复用接口事实

- 客户列表和公海加载均观察到 `POST /api/fieldRead/searchFieldListV2`，均为 `object_name=objCompany&search_type=2`、HTTP 200、正文可用，但场景键不同：客户列表 `d0a784098207e:n330` 使用 `show_field_key=customer.common.search.filter`，公海 `da5dd7f0c1834:n307` 使用 `show_field_key=customer.public.common.search.filter`。两份响应分别为 10 和 9 个顶层筛选字段，不能混为同一字段集。2026-10-17 本地定向对账复核原始正文后更正此处，详见 [七类定向对账](local-directed-reconciliation-2026-10-17.md)。
- 判重设置调用 `POST /api/fieldSettingRead/getDuplicateField`，请求体 `type=4`，HTTP 200，但正文省略；POST 不能直接归类为写入，也无法借此补证截图中未显示的“邮箱”规则。
- 动态设置调用 `GET /api/customerSettingRead/DynamicTrailCheck`，HTTP 200，正文省略。控件显示关闭，保留“非客户跟进人与客户联系人的往来邮件生成客户动态”及两条提示；未触发切换。
- 客户上限调用 `GET /api/customerRead/getClientCustomerLimitConfig`，响应 `code=0`，可见 `no_occupied_scene` 和 `auto_create_scene` 配置。未显示的操作列仍需同视口或横向滚动证据才能判定。

## 3. 网络响应与错误

[network-summary.json](../../.scratch/okki-rea-rerun-20261016/network-summary.json) 保留方法、路径、次数、页面、HTTP 状态、正文状态、参数键及样本定位。[reviewed-findings.json](../../.scratch/okki-rea-rerun-20261016/reviewed-findings.json) 补充业务码和自动请求的复核。

| 原站 API 正文状态 | 条数 | 含义 |
| --- | ---: | --- |
| available | 737 | 保存了完整可用文本，本轮均成功解析为 JSON |
| omitted | 566 | 采集器未保存正文，HTTP 状态不能替代业务内容 |
| truncated | 5 | 正文被截断，不能按完整 JSON 或完整条目集解释 |
| unavailable | 2 | 请求失败，没有可用正文 |

737 个完整 JSON 中，715 个 `code=0`，22 个非零。非零均为 `GET /api/AiAgentRead/getUnReadMonitorCount`：HTTP 200、业务 `code=403`、消息“没有AI数据监测相关权限”。这是当前账号／能力的权限证据，不能写成 HTTP 403、整页故障或原站不具备 AI 数据监测。

两条传输失败均在工作台：`GET /api/taskRead/DashboardTaskList`，请求 ID `d70f02f001d07:n377`、`:n868`，错误为 `net::ERR_ABORTED`，无 HTTP 状态。相同方法和 URL 的 `:n378`、`:n869` 均完成并返回 HTTP 200、业务 `code=0`、空任务数组。可确认发生取消及成功响应，不能证明取消的具体原因，也不能把它们计为已确认服务端错误。

网络覆盖标签包括 `text_bodies_bounded`、`time_window_not_causality`、`page_main_frame`、`worker_targets_not_captured`、`manual_main_frame_only`、`initial_load_not_recorded`。工作台有 55 条 dropped requests，其余捕获没有报告 dropped。合计请求是各采集窗口的记录数，可能包含重复加载或重试，不是独立用户动作次数。未保存或未捕获的请求与正文，均不在业务码检查覆盖内。

## 4. 自动请求与操作边界

| 自动加载观察 | 次数 | 状态与解释 |
| --- | ---: | --- |
| `POST /api/UserWrite/saveUserSetting` | 23 | HTTP 200，设置 `USER_LANGUAGE=zh-CN` |
| `POST /api/userWrite/saveUserSetting` | 2 | HTTP 200，设置 `dashboard.task.setting`，包含成员筛选与 `time_type=thisWeek` |
| `GET /api/todoFeedWrite/SaveLastRefreshTime` | 2 | HTTP 200，更新最后刷新时间的端点请求 |
| `GET /api/mailRead/mailContentList?scene=prefetch` | 1 | HTTP 200，收件箱自动内容预取，正文 omitted，已读状态影响未验证 |

这些是捕获到的页面自动请求，未作为主动接口探测发起。尤其不能用“未点击正文”推导“没有请求邮件内容”。`mailRead/list` 正文截断，多项邮件相关正文省略，邮件搜索、正文、已读变化和导出语义仍没有完整结论。发现预取后未继续进入收件箱。

静态脚本中的动态设置和任务规则写入路径仅作为声明记录，未执行这些操作。接口分类使用具体用途；`GET /api/userRead/setting` 是读取设置，不能因名称含 setting 就归为写入。原始路径大小写已保留，报告未证明服务端对大小写等价。

## 5. REA 与公开脚本证据

REA 浏览器 discovery 此前失败，`list_browser_targets` 返回 `unreadable_output`／`invalid_endpoint_response`，doctor 曾返回 exit 126、healthy false。临时 discovery 适配器的 `/json/version` 未满足引擎所需的完整 schema，不能从该失败推断原站不可访问。没有修改 REA 安装；运行时证据由 bsk 获取，本地静态分析独立成功。

16 个脚本使用运行时实际观察到的精确公开 CDN URL 匿名下载，拒绝重定向，不携带登录凭据。它们来自直接 GET，不能描述为从有界网络正文恢复。文件长度均与捕获记录的 decoded length 一致；下载 manifest 另存 SHA256，长度一致不替代身份校验。

从中选取 `pjr`、`5dn`、`qbn`、`i1g`、`pl`、`2o6` 六个脚本输入 REA，`detail=summary`，单次分析超时 30 秒、heap 1024 MiB。完整结果见 [rea-evidence-bundle.json](../../.scratch/okki-rea-rerun-20261016/rea-evidence-bundle.json)，提炼结果见 [rea-reviewed-summary.json](../../.scratch/okki-rea-rerun-20261016/rea-reviewed-summary.json)。

| REA 观测 | 值／范围 |
| --- | --- |
| parent Evidence | `ev_491747e35789bb5d4bd25e965fe2fda1d2691c89c3926ff51e1df19cc85bb3ad` |
| summary Evidence | `ev_c61e79ead90d220b3e6e69ed316f95788fbcc75eb6349833ba0480f3d4576c8b` |
| root artifact SHA256 | `d86b1ade6d65a2de1e81e48d38290da19bab24d4b712d44283e7417cfb3d7183` |
| 解析 | 6/6 JavaScript、27,906 AST 节点、0 parse failures |
| findings | 279 条分析发现，不是 279 个缺陷或漏洞 |
| 模块 | 恢复 54 个 Rspack factory，runtime 为 `rspackChunk_galio_shell` |
| application coverage | complete、未截断，仅针对上述 6 文件 |
| semantic coverage | unknown，12 类关系的覆盖均为 partial |
| semantic unknowns | 6,481：ambiguous-target 2,702、unknown-value 1,815、dynamic-call 1,850、dynamic-property 114 |

bundle 顶层 `unknowns` 为空，不代表语义无未知项；语义未知项在 parent 的 `normalized_result.semantic_graph.unknowns`。图里的 178 个 unresolved-reference 模块节点也不是成功恢复的 factory，不能与 54 个模块直接相加当作实现规模。

REA 将 JavaScript／HTML 作为静态文本解析，没有执行 bundle bootstrap 或 push handlers。绑定只在输入容器内解析，动态表达式与外部模块可能未解决。`request` family 保留关系为 0 不能推断脚本没有请求能力，实际运行时已有 API 记录。导出的 bundle 为初始两条 records；随后 modules view `ev_dab95c3984b546edf300fa956f8f09225ebfaa96b5ce12f069ce2bde51b98140` 不在该导出中，本报告的可复核提取使用已导出的完整 parent。

### 5.1 静态与运行时对应

[static-runtime-links.json](../../.scratch/okki-rea-rerun-20261016/static-runtime-links.json) 保存精确路径字面量、脚本 SHA256、UTF-16 offset、短上下文及运行时端点对应。以下是代表性对应：

| 功能 | 脚本声明 | 运行时证据 |
| --- | --- | --- |
| 刷新时间 | `pjr.5058e5163b.js` offset 460 | 工作台 `SaveLastRefreshTime` 两次 GET |
| 设置读写 | `5dn.90bbe1d33a.js` offset 324／355 | `userRead/setting` 与 `saveUserSetting` 请求 |
| 来源 | 同文件 offset 8704／10021 | `customerRead/originList`，完整来源树正文 |
| 动态设置 | 同文件 offset 7571／7516 | 观察到 `DynamicTrailCheck`，未观察到 `DynamicTrailSwitch` 执行 |
| 任务规则 | `pjr` offset 132、`5dn` offset 10769 | 工作台和任务设置均调用 `workflowRuleRead/list` |
| 判重／自定义字段 | `ma.4a30b133a1.js` offset 990088／71783 | `getDuplicateField`／`externalFieldList`；正文均省略 |
| 邮件预取 | `ma.4a30b133a1.js` offset 59912 | `mailRead/mailContentList?scene=prefetch` |

`ma`、`faa` 等其余下载脚本仅做本地定点文本检索，没有计入这次六文件 REA 分析。路径关联为忽略大小写的候选对应，原始字面量和运行时路径各自保留，不据此证明路由大小写语义。静态声明也不能证明调用发生；例如任务规则 `create/edit/remove/switch` 只找到声明，没有运行时执行证据。`searchFieldListV2` 在所选 16 文件中未检出精确字面量，但运行时已调用，说明脚本选择并不覆盖整站。

旧 `app-analysis/5dn.90bbe1d33a.js` 与本轮下载文件均为 18,130 字节，SHA256 同为 `fe1ae8aefeb0aa68094611dd03c219d68b821fbbec1e89e254c0e5948387daa7`，逐字节一致。这个单文件交集能支持其内容未变，不能推广为整站版本未变；本轮未完成全量旧／新包映射。

## 6. 复核方式与交接

本轮证据收尾检查可离线重跑，不连接原站：

```sh
node .scratch/okki-rea-rerun-20261016/finalize-evidence.mjs
```

脚本校验 22 页文本与 manifest、PNG 签名、DOM／network JSON、16 个脚本的长度与 SHA256、六份 REA 输入与下载文件一致性，并验证正文状态总数、完整 JSON 业务码和模块统计。已运行成功，退出码 0。[evidence-integrity.json](../../.scratch/okki-rea-rerun-20261016/evidence-integrity.json) 包含 120 个文件的字节数与 SHA256。这是产物完整性和统计检查，不替代交互验收。

bsk 停止结果见 [bsk-stop.json](../../.scratch/okki-rea-rerun-20261016/bsk-stop.json)：`stopped=[zdsg]`，`failed=[]`、`return_failures=[]`。收尾时按记录的 PID 52268 查询临时适配器，进程已不存在，无需停止其他进程。

尚需新证据才能回答的事项：判重底部邮箱规则、客户上限操作列的同视口／滚动交互；字段和判重被省略的响应正文；邮件搜索与已读行为；全站脚本或版本差异；本地及两套部署环境的当前功能等价性。这些限制不影响本轮采集、有限静态分析和报告交付完成，也不应被登记为已经确认的功能缺失。

相关历史材料：[旧 ledger](okki-parity-ledger-2026-10-15.md)、[旧 handoff](okki-parity-handoff-2026-10-15.md)、[自定义字段收尾](custom-field-transfer-closeout-2026-10-15.md)、[五页对账](five-page-reconciliation-2026-10-15.md)。其中后两份记录已完成的本地工作，不应仅因旧 ledger 的早期条目仍出现“待做”而重复立项。
