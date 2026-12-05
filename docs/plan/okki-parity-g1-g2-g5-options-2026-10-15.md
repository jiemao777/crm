> 2026-10-15 本轮文档纠偏、自定义字段导出/导入、五页中文对账已交付本机预览；Ubuntu 未发布。本机四项关闭。当前构建、测试、清理和回滚见 [本轮交接](custom-field-transfer-closeout-2026-10-15.md)；五页差异分类见 [中文对账](five-page-reconciliation-2026-10-15.md)。以下旧构建与“待做”描述仅代表各历史阶段。

# G1 / G2 / G5 方案选项（2026-10-15）

三个剩余差异都是功能级投入。本文件把每项拆成**可选方案 + 工作量 + 风险**，供直接拍板；**未动任何代码**。工作量是粗略估算（含测试与页面验收），不是承诺。

## G1 客群体系 + AI 客群

**原站有**（bundle 证据）：`/CustomerSwarmRead|Write/*` —— 模板（`TemplateList`/`SwarmTemplateType`）、推荐模板（`RecommendTemplateList`）、规则（`RuleConfig`）、展示/操作配置（`OperatorConfig`）、批量创建、排序、推广位（`BannerList`），以及**独立 AI 客群** `/aiAgentRead/aiSwarmList`、`/aiAgentWrite/createAiSwarm|deleteAiSwarm`。
**本地有**：`CustomerSegment`（`userId + name + filters` JSON 快照），且已被**公海规则**当作目标选择器使用（`customer-pool-rule-target-picker`）。Agent 侧已有 `create_company`/`enrich_company`/`file_mail_thread` 等工具。

| 选项 | 内容 | 工作量 | 风险 | 价值 |
| --- | --- | --- | --- | --- |
| A（默认） | 记为差异，不做 | 0 | 无 | 无 |
| **B（要做就做这个）** | **AI 客群最小版**：`CustomerSegment` 加 `kind: manual\|ai` + 生成说明；agent 工具按现有 filters 语义生成/更新一个客群；列表页把 AI 客群单独标注 | 2–4 天 | 低（不动现有 filters 与公海规则语义） | 中（"AI 帮我圈客户"是原站卖点） |
| C | 完整模板库 + 规则编辑器 + 推荐模板 + 推广位 | 数周 | 高：规则语义只在服务端，我们只有接口名 | 低（当前业务未提出） |

**建议：A；若要做，选 B，并在实施前先出一页设计。**

## G2 工作台

**原站有**：页签 `商机跟进(0)` / `数据洞察(0)` / `审批(0)` / `跟单协同(0)`；KPI `客户及时跟进率` / `邮件及时回复率` / `TM及时回复率` / `营销发送数`；`汇率计算器`；`最近7天客户邮件未回复 (8)` 队列（可 `忽略` / `生成邮件`）；`工作台配置` / `显示设置`；时区按钮。
**本地有**：`总览` = 待回复/到期跟进队列入口 + 通知开关 + 快捷入口；已有 `sales-dashboard`、`workbench-*` 组件；跟进/回复的原始数据已存在（`customer-communication-analytics`、任务与邮件队列）。

| 选项 | 内容 | 工作量 | 风险 | 价值 |
| --- | --- | --- | --- | --- |
| A | 不做 | 0 | 无 | 无 |
| **B（推荐）** | 加 **两张 KPI 卡**（客户及时跟进率、邮件及时回复率，用现有数据算）+ 把「最近 N 天客户邮件未回复」做成**可操作队列**（忽略 / 生成邮件，复用现有邮件创作入口） | 2–3 天 | 低（只加卡片与队列动作，不动现有队列） | **高**：用户天天看，且原站工作台的核心就是这个 |
| C | B + 「商机跟进」页签（Deal + 任务汇总成跟进视图） | +1–2 天 | 低-中 | 中 |
| D | 再加「汇率计算器」 | +1 天 | 中：需要外汇数据源（`capabilities.ts` 模式，缺 key 就隐藏） | 低-中 |

**建议：B**（性价比最高）；C 作为后续；D 只在你能提供汇率来源时做。

## G5 自定义字段

**原站有**：`/management/manage/fieldsConfig` 独立页（新增/编辑/删除字段）+ `客户设置 → 布局设置` + `字段显示`（线索/客户管理两个页签，可控 必填/可见，含「添加自定义字段」「客户判重字段设置」）。
**本地有**：`Company` / `Contact` **没有任何 JSON/meta 位**（字段是显式列，已核对 schema）；只有 `CompanyEnrichment` 等专用表。

| 选项 | 内容 | 工作量 | 风险 | 价值 |
| --- | --- | --- | --- | --- |
| **A（推荐现在）** | 不做 | 0 | 无 | 无 |
| B | **窄版**：`Company`/`Contact` 加 `customFields Json?` + 字段定义表（类型/必填/可见）+ 详情与列表展示 + 导入导出映射；**不参与判重、不参与筛选** | 1–2 周 | 中-高：会牵动客户列表列偏好、导出列、导入映射、Agent 读取范围、权限（哪些字段谁能看） | 中（取决于业务是否真要"给客户加字段"） |
| C | 完整版（筛选/布局/必填校验/权限/Agent 全打通） | 数周 | 高 | 低-中 |

**建议：A**。如果业务确实需要，先做 B 但必须**先把范围钉死**（只在哪些页面展示、是否参与导出/导入、是否影响判重），并按单独立项走。

## 如果只能选一件

**G2 的 B 方案**：复用现有数据、用户每天都会看到、风险低、2–3 天能验收。G1-B 次之；G5 建议继续搁置。


## G1 实施记录（2026-10-15，AI 客群最小版已上线隔离预览）

选了方案 B。改动：

| 层 | 文件 | 改动 |
| --- | --- | --- |
| Schema | `packages/db/prisma/schema.prisma` | `CustomerSegment` 加 `kind CustomerSegmentKind @default(MANUAL)` 与 `note String?`；新增枚举 `CustomerSegmentKind { MANUAL, AI }` |
| 迁移 | `packages/db/prisma/migrations/20261015150000_customer_segment_kind/migration.sql` | `CREATE TYPE` + 两列（kind 默认 MANUAL，note 可空）；已应用到隔离库并核验两列存在 |
| API | `apps/api/src/companies/customer-segments.service.ts` | `list()` 的 select 增补 `kind`/`note`（手动保存路径不动，编辑 AI 客群不丢标记） |
| UI | `apps/app/app/(app)/[slug]/companies/customer-segments.tsx` | AI 客群在名称旁显示 `Badge`「AI 客群」（en: AI segment），名称下显示 `note` |
| Agent 工具 | `apps/agent/agent/tools/create_customer_segment.ts`（新） | `approval: always()`；以当前 rep 的 principalId 写入；`kind: "AI"` + `note`；过滤器按契约 15 个键补全默认值后再写；同名走 upsert 并 `version++` |

### 验证

| 项目 | 结果 |
| --- | --- |
| 集成 spec（独立拥有库） | `customer-segment-kind.integration.spec.ts`：AI 行返回 `kind: "AI"` + note，手动行 `kind: "MANUAL"` + note null；`testPassed: true`、schemaDiff 0、清理核验 → `.scratch/segment-kind-result.json` |
| 类型检查 | apps/api / apps/app / apps/agent `tsc --noEmit` 全部通过 |
| Agent 装载 | 刷新隔离 agent 副本后，编译产物（`agent-summary.json`、`compiled-agent-manifest.json`）含 `create_customer_segment` |
| 前端构建 | `.next-g1-ai-segment-20261015`，BUILD_ID `QlsKqFUuH7hy_UlDx7n9K`，构建期源码零变化 |
| 页面验收 | 种 AI + 手动两个客群 → 我的客群弹窗中 AI 客群带「AI 客群」徽章与说明、手动客群无徽章；截图 `.scratch/okki-parity-diff/g1-ai-segment.png`；回执 `g1-ai-segment-acceptance.json`（`cleanedUp: true`） |

### 明确未做（不在最小版）

- 原站模板库 / 推荐模板 / `RuleConfig` 规则编辑器 / `OperatorConfig` 展示配置 / 推广位（`BannerList`）。
- AI 客群目前是"agent 生成、rep 确认保存"的静态快照（沿用 `CustomerSegment` 的 filters 快照语义），不做自动刷新与持续监测。


## G5 实施记录——S1（2026-10-15，已上线隔离预览）

按既定切片，先交付 S1：**字段定义 + 值承载 + 定义 CRUD + 客户设置新增页签**。S2（详情页渲染与编辑）未开始。

| 层 | 文件 | 改动 |
| --- | --- | --- |
| Schema | `packages/db/prisma/schema.prisma` | 新模型 `CustomerFieldDefinition`（name / normalizedName @unique / type / required / visible / position / version / createdById）；新枚举 `CustomerFieldType { TEXT, NUMBER, DATE }`；`Company`、`Contact` 各加 `customFields Json?` |
| 迁移 | `packages/db/prisma/migrations/20261015160000_customer_field_definitions/migration.sql` | 建表 + 唯一/组合索引 + 两列 JSONB；已应用到隔离库并核验 |
| API 契约 | `apps/api/src/companies/customer-fields.contracts.ts`（新） | list / save / delete 输入；save 用 `id`+`version` 成对校验 |
| API 服务 | `apps/api/src/companies/customer-fields.service.ts`（新） | 权限沿用客户设置（owner/admin 或 `settings.manage_customer` 授权）；串行化事务 + 版本冲突（P2002/P2025/P2034 → 「自定义字段已变更，请重新加载」）+ `accessAudit` 记录 create/update/delete |
| 路由 | `apps/api/src/companies/customer-fields.router.ts`（新，alias `customerFields`）+ `companies.module.ts` 注册 | `list` / `save` / `delete`；重新生成 `src/generated/server.ts`（生成器需显式 `-e src/main.ts -r "**/*.router.ts" -o src/generated`，否则发现不到入口） |
| UI | `apps/app/app/(app)/[slug]/companies/settings/customer-field-settings.tsx`（新）+ `customer-settings.tsx` 加页签 | 权限门（read/manage，与动态设置一致）、表单（名称/类型 ToggleGroup/排序/必填/可见 + 新增或保存）、已定义字段列表（类型与必填徽章、隐藏标记、编辑、删除确认弹窗）；文案 zh/en，zh-Hant 走 `traditional-ui-text.ts` |
| 值承载 | `Company.customFields` / `Contact.customFields` | S1 只建列；**S2 才会在详情页读写**。删除字段定义时**不清洗**已写入的值（见下） |

### 验证

| 项目 | 结果 |
| --- | --- |
| 集成 spec（独立拥有库） | `testPassed: true`、schemaDiff 0、清理核验 → `.scratch/customer-fields-result.json`。覆盖：空列表、无权限成员被拒、创建、重名冲突、正确版本更新、过期版本更新被拒、过期版本删除被拒、`Company`/`Contact` 可写入并读回 `customFields`、删除后归零 |
| tRPC 生成 | `customerFields` 三个过程进入 `src/generated/server.ts`（diff 仅 13 行） |
| 类型检查 | apps/api、apps/app `tsc --noEmit` 通过；apps/app i18n 测试 5 pass |
| 前端构建 | `.next-g5-custom-fields-20261015`，BUILD_ID `YMrW1en89fxIS5DrGQvdb`，构建期源码零变化 |
| 页面验收 | 在「客户设置 → 自定义字段」用界面真实新建字段：填名 `Owned SLA tier`、类型选`数字`、打开`必填`、点「新增字段」→ 库中出现 `Owned SLA tier|NUMBER|true|true|1`，列表显示该字段与「数字」「必填」徽章；截图 `.scratch/okki-parity-diff/g5-custom-field.png`；回执 `g5-custom-field-acceptance.json`（`cleanedUp: true`） |

### 这一版明确不做（沿用既定边界）

- 不参与**判重匹配**、不参与**筛选条件**、不进入 **Agent 读取范围**（除非单独决定）。
- 删除字段定义**不清洗**记录里的历史值（值保留在 JSON 里，页面不再展示）。这是刻意的：清洗属于数据变更，需要单独确认。
- S2（详情页展示与编辑）、S3（列表可选列/导出列）、S4（导入映射）按序推进。

### 上线状态与回滚

预览已切到 `.next-g5-custom-fields-20261015`（`appBuildDir`），整栈重启后 3200/3001/2012 健康；迁移已应用到隔离库。回滚=改回上一构建目录并重启整栈（列与定义表可保留，不影响旧代码运行）。


## G5 实施记录——S2（2026-10-15，已上线隔离预览）

S2 = **详情页渲染与编辑**：客户资料与联系人资料各新增「自定义字段」页签。

| 层 | 文件 | 改动 |
| --- | --- | --- |
| API 契约 | `customer-fields.contracts.ts` | 新增 `customerFieldValuesInput`（target/id/values）与 `customerFieldValuesLookupInput`（target/id） |
| 值校验 | `customer-field-values.ts`（新，纯函数） | `validateCustomFieldValues`：只接受已定义字段 id、按类型转换（TEXT 去空格 ≤500 / NUMBER 有限数字 / DATE `YYYY-MM-DD`）、未知键报错；`assertRequiredCustomFieldValues`：必填按**合并后的结果**校验（部分更新不会误判） |
| API 服务 | `customer-fields.service.ts` | 新增 `values()` 读接口与 `setValues()` 写接口：写路径用**记录级权限**（`assertCompanyAccess` / `assertContactAccess`，而非客户设置权限）、值与既有 JSON **合并**（隐藏字段的值保留）、写 `accessAudit(action=customer_field.values)` |
| 路由 | `customer-fields.router.ts` | 新增 `values` 查询与 `setValues` 变更；重新生成 `src/generated/server.ts` |
| UI | `apps/app/components/crm/custom-fields-panel.tsx`（新） | 面板：拉定义（只显示 visible）+ 拉当前值；按类型渲染输入（DATE 带 `YYYY-MM-DD` 占位）；保存后刷新记录缓存 + toast「已保存自定义字段」；没有可见定义时**整块不渲染** |
| UI 接线 | `company-sheet.tsx`、`contact-sheet.tsx` | 各加一个「自定义字段」页签，内容为 `<CustomFieldsPanel target="COMPANY|CONTACT" id=… />` |

**设计取舍（重要）**：值**按字段定义 id 存**（`{ [definitionId]: value }`），不按名称——这样重命名定义不会丢值。S1 里那条按名称手工插入的 JSON 只是当时验证列可用，不是契约。

### 验证

| 项目 | 结果 |
| --- | --- |
| 单元 spec | `customer-field-values.spec.ts`：类型转换、未知字段、必填（含 `null`）、部分更新、空载荷 → 1 pass（10 断言） |
| 集成 spec（独立拥有库） | `customer_fields` 扩测：`setValues` 写入与合并（部分更新保留其它值）、必填拒绝、未知字段拒绝、成员写他人记录被拒、`accessAudit` 计数、`values()` 读回；`testPassed: true`、schemaDiff 0、清理核验 → `.scratch/customer-fields-s2b-result.json` |
| 类型检查 | apps/api、apps/app `tsc --noEmit` 通过 |
| 前端构建 | `.next-g5-custom-fields-s2-20261015`，BUILD_ID `-Jy5htkyE659SENBK1P20`，构建期源码零变化 |
| 页面验收 | 客户资料详情 →「自定义字段」页签：`SLA tier` 填 `gold`、`Seats` 填 `42` → 点「保存自定义字段」→ 库中 `{"g5s2-tier": "gold", "g5s2-seats": 42}`（**按定义 id 存、数字已转成 42**）、audit 1 行、界面 toast「已保存自定义字段」；截图 `.scratch/okki-parity-diff/g5-s2-detail.png`；回执 `g5-s2-acceptance.json`（`cleanedUp: true`） |

### 一处实现过程中的返工（记下来）

最初把 `customFields` 塞进 `companies.byId` / `contacts.byId` 的 select，导致 app 侧一个测试夹具触发 **TS2589 过度实例化**。改成**独立 `customerFields.values` 查询**后：详情契约不动、夹具不动、面板自包含。后续再要暴露记录字段时，优先考虑独立查询而不是扩张大契约。

### 未做（S3/S4 与既定边界）

- S3：列表可选列 / 导出列；S4：导入映射。
- 仍**不参与判重、不参与筛选、不进 Agent 读取范围**。
- 删除字段定义依旧不清洗历史值。


## G5 实施记录——S3（2026-10-15，客户列表可选列已上线）

S3 的第一半：**客户列表出现自定义字段列**（可被现有「列」菜单隐藏/排序，沿用列偏好机制）。

| 层 | 文件 | 改动 |
| --- | --- | --- |
| API 契约 | `customer-fields.contracts.ts` | 新增 `customerFieldGridInput`（target + `ids` ≤200，自动去重） |
| API 服务 | `customer-fields.service.ts` | 新增 `grid()`：一次查询返回 `{ values: { [记录id]: { [字段id]: 值 } } }`，按 `currentAccess()` 的记录读范围过滤，未命中的 id 不返回 |
| 路由 | `customer-fields.router.ts` | 新增 `grid` 查询（并重新生成 `src/generated/server.ts`） |
| UI | `companies-table.tsx` | 定义查询（只取 `visible`）+ `grid` 查询（键为当前页 `pageIds`，无可见定义或空页时不发请求）；在基础列之后追加 `custom_<definitionId>` 列，表头为字段名，单元格显示值（空值用 `EmptyCellValue`） |

**两个实现坑（都已修并记录）**：
1. 列定义原本放在 `pageIds` 之前 → 引用未声明变量；改为把 `tableColumns` 留在原位（`listHidden` 依赖它），新增的 `visibleColumns` 放在 `pageIds` 之后。
2. 自定义列最初没有宽度，在 `table-fixed` 布局下被压成 **0 宽**（DOM 有、屏幕上看不见）。给列加 `width: "w-[140px]"` 后正常显示。

### 验证

| 项目 | 结果 |
| --- | --- |
| 集成 spec（独立拥有库） | `customer_fields` 增测 `grid`：按 id 返回、重复 id 去重、未知 id 返回空；`testPassed: true`、schemaDiff 0、清理核验 → `.scratch/customer-fields-s3-result.json` |
| 类型检查 | apps/api、apps/app `tsc --noEmit` 通过 |
| 前端构建 | `.next-g5-custom-fields-s3b-20261015`，BUILD_ID `s1L6Qv67oAHQN1IeETWt_`，构建期源码零变化 |
| 页面验收 | 种一个可见字段 `SLA tier` + 一条带值 `gold` 的客户 → 客户列表出现「SLA tier」列（表头顺序：…最近联系、SLA tier），该行显示 `gold`；滚动到该列可见（宽 140px）；截图 `.scratch/okki-parity-diff/g5-s3-list.png`；回执 `g5-s3-acceptance.json`（`cleanedUp: true`） |

### 未做（S3 的第二半与后续）

- **导出列**：导出选项里暂未包含自定义字段（导出走 `CustomerExportJob` 的固定列集，需要单独一批：定义 → 导出列映射 + 建列 + 取值）。
- S4 导入映射；仍不参与判重与筛选；不进 Agent 读取范围。

## 历史环境事件：隔离 Agent（2012）曾于 2026-10-15 14:55 起无法启动（现已恢复）

与本轮 S3 交付无关（S3 只改 API 契约/服务与列表组件），但必须记录：

- **现象**：监督进程每约 73 秒重启 agent 一次；启动器报 `Built server did not become healthy within 60s at http://127.0.0.1:2012/eve/v1/health.`；日志里出现过一次 `FATAL ERROR: Reached heap limit`（3GB 上限）。轮询 84 秒期间 **2012 端口从未监听**。
- **已排除**：
  - 构建正常：`eve build` 退出码 0，产出 17.1MB（`[BUILD] built output at .pi-runtime/agent-okki-test/.output`）。
  - 构建产物本身正常：直接运行 `node .output/server/index.mjs`（带 .env 环境）后 `/eve/v1/health` → **200**、`/` → 200，进程持续运行。
  - Docker 正常：`docker ps` 里 postgres/supabase 容器健康，server 29.6.2。
  - 与本轮代码无关：唯一 agent 侧改动是 G1 的 `create_customer_segment.ts`，且 G1 之后的多次启动（13:54–14:40）均正常；把它临时移走时构建反而报 `UNRESOLVED_ENTRY`（清单引用它），说明工具本身是被期望存在的。
- **剩余范围**：`eve start` 自身的 server 拉起/sandbox 步骤（日志有 `eve: initializing 1 sandbox template... (1 reused, 0 built)`），在它下面端口始终不监听。
- **可选处置**（需用户选择，因为影响共享环境）：① 重启 Docker Desktop 后重试；② 清理 8 个 4 天前的 `eve-sbx-*` exited 容器后重试；③ 隔离环境改用直接运行构建产物的启动方式（需改 `.scratch/start-ingcho-local.mjs` 的 agent 分支）；④ 暂时不管（app 3200 与 API 3001 均健康，Agent 相关功能不可用）。
