# 客户模块原站对齐：执行交接 r53

> 2026-10-20 本机最新：[批次 17 布局与横向标签导航](customer-drawer-layout-handoff-r53-batch17.md) 已完成主预览/QA 验收。新增可拖动横向滚动条和左右按钮，修正标题字级与标签间距，并修复沟通统计误报无权限。主预览 `NHuf7s4ULBXmdqeB4Gt9X`，QA `I4oPiEo0ohfhdcST9q-ZW`，两边 API 已加载修复；未提交 commit。下方构建为历史。

> 2026-10-20 本机最新：用户指定的列表详情抽屉已恢复，主预览与 QA 已切换批次 16 r2 并完成本批核心交互验收，见 [抽屉恢复交接](customer-drawer-handoff-r53-batch16.md)。主预览 `6TFWIKW5lkrIfLVN7GYH6`，QA `rHI-MdhFthEOSQvjAxZar`。保留列表筛选、背景和关闭前勾选；原站当前名称点击独立页面的差异已明确记录。仍未提交 commit，P3 未开工。

> 2026-10-21 最新状态：P1 两项（详情内下次跟进日程、邮件关联）与 P2（列设置“确定并应用到其它客群”）均已落地并验收。跨模块回归已完成并修复“下次跟进日程卡片不刷新”，最终构建与分类见 [最终回归交接](customer-parity-regression-r53-final.md)。未提交 commit。P3 收件人禁用/疑似无效仍是独立提案（[方案已定义](mail-recipient-suppression-p3.md)：先人工禁用+发送拦截，退信后自动判断），本轮回归通过不构成 P3.1/P3.2 开工授权；P3.3/P3.4 等退信样本。下方旧构建与暂停记录仅为历史。

日期：2026-10-20。工作区：`F:\AIcrm`。当前已完成批次 6，运行基线以顶部链接的批次 6 交接为准；下面原执行记录保留为历史，开工时须重新核实。

> 2026-10-20 执行更新：批次 1 的详情与批量写跟进壳 / 交互 / 单客户写入已验收，见 [批次 1 交接](customer-detail-handoff-r53-batch1.md)。批次 2 的普通筛选可支持字段、客户星级、表格设置和列设置已完成，生产构建在 3203 验证，见 [批次 2 交接](customer-list-filters-handoff-r53-batch2.md)。批次 1 剩余关联业务数据、详情快捷文本、详情内日程、批量按客户选择联系人和多客户部分失败；批次 2 剩余高级筛选和缺契约字段。下一批从批次 3 开始。

## 接手后先做什么

1. 阅读仓库 `AGENTS.md`、涉及模块的规范与技能；UI 工作先读 `docs/design.md`。涉及 API、Agent、环境时分别读对应规范。不得添加代码注释，不覆盖已有并发改动。
2. 阅读 [r53 详细计划](customer-parity-followup-r53.md) 和 [r52 验收交接](customer-detail-handoff-r52.md)。详细计划是范围和验收标准的唯一维护入口，本资料提供开工顺序与运行注意事项。
3. 检查工作区差异、运行配置、监听端口和进程归属，确认浏览器实际加载的构建；不要直接复用历史 PID 或盲跑旧切换脚本。
4. 第一阶段差异复核已完成，见 [差异复核](customer-parity-diff-review-r53-batch12.md)。下一步按用户四阶段推进：**先补 P1 的原站粒度证据（邮件关联是单封还是线程、展示位置、能否解除；编辑器内日程与客户状态的联动）**，再进入视觉与交互修正；已有成果作为基线，不整块重做。文档回收站设计稿降为候选方案，不排期。

完成接手的标志：已确认当前构建、原站可访问状态、QA 隔离环境，以及第一批差异表。没有实际打开的状态不能标为已验收。

## 后续任务顺序

批次 1、2 已执行；批次 3 起按顺序执行，批次 8 独立等待额度。既有实现和证据见详细计划。

| 顺序 | 优先级 | 项目 | 差异类型 | 主要交付 |
| --- | --- | --- | --- | --- |
| 1 | P1 | 详情与批量写跟进 | UI、交互、关联功能 | 编辑器、模板、提及、附件和关联逐项核对；保存后刷新、再编辑可还原 |
| 2 | P1 | 普通/高级筛选与表格设置 | UI、交互、功能 | 字段与操作符映射；面板、列设置和固定列联动验收 |
| 3 | P1 | 数据分析与文字密度 | UI | 字体角色表、筛选和卡片间距；空态、非空、长文本和多币种 |
| 4 | P1 | 客户操作保存闭环 | 交互 | 新建至公海操作的提交、刷新、读回、历史与失败证据 |
| 5 | P2 | 时间轴和统计口径 | 交互、功能 | 全量/已加载范围确认，跨页跨年与权限计数一致 |
| 6 | P2 | 文档、邮件草稿、合并 | 交互、待核对功能 | 上传下载、移动、草稿恢复、合并归属的真实 QA 闭环 |
| 7 | P2 | AI 助手及详情适配回归 | UI、交互 | 1408/1024/390px、长内容、错误态、三语与键盘检查 |
| 8 | 额度恢复后 P1 | 真实 AI 监控与助手结果 | 功能验收 | 原模型下取得真实结果、来源依据、覆盖、草稿、取消和定时刷新证据 |

执行顺序为 1 → 2 → 3 → 4 → 5 → 6 → 7。批次 8 独立等待额度恢复，不阻塞其他批次，不自动反复探测额度。

## 第一批：详情写跟进

代码入口（从仓库根目录定位）：

- `apps/app/components/crm/timeline/activity-composer.tsx`：详情输入、模板、提及。
- `apps/app/components/crm/timeline/timeline.tsx`：保存后的动态展示及搜索范围。
- `apps/app/app/(app)/[slug]/companies/companies-table.tsx`：列表与批量入口；由实际引用追踪批量跟进组件。

执行步骤与完成条件：

1. 原站与本地分别检查空草稿、非空草稿、跟进类型、模板、@成员、附件、关联选择和底部动作。每项记录截图及实际行为，不凭入口名称推断功能。
2. 建立差异表，记录字号、字重、行高、编辑区域尺寸、工具栏和字段间距。分为已确认差异、待核对、本地适配，确认后才实施。
3. 复用合适的编辑器和草稿逻辑；关联功能先确认数据合同与权限。没有数据支持的能力单列，不用装饰性控件冒充实现。
4. 在独立 QA 的合成客户上验证保存→刷新→重新编辑；同时验证类型切换、失败重试不丢草稿，取消不写入，权限不足和重复提交处理正确。
5. 运行与改动相关的测试、类型检查及构建；切换到对应构建后实际打开页面，以相同视口和状态对照。截图、构建号与测试回执必须对应同一版本。
6. 更新详细计划、当前入口和新一轮交接。仍无证据的项保留待验，不能用 harness 通过替代真实页面验收。

## 第二批：普通筛选与表格设置

代码入口：

- `apps/app/app/(app)/[slug]/companies/companies-table.tsx`：普通筛选项、星级选项、显示状态。
- `apps/app/app/(app)/[slug]/companies/companies-search-params.ts`：`rating` URL 参数。
- `apps/api/src/companies/companies.contracts.ts`、`customer-list-filter.ts`、`companies.service.ts`：星级契约、where 与 facet 计数。
- `packages/ui/src/components/customer-table-settings.tsx`、`customer-column-settings.tsx`、`customer-list-toolbar.tsx`、`data-table.tsx`、`customer-form.css`：设置面板、列设置弹窗、显示开关与密度样式。

本批已补：星级 facet；设置面板真实链接；行高/列宽/斑马纹/竖线并持久化；列设置标题随视图变化、尺寸 688×425、打开时关闭设置浮层；普通筛选标签在上布局。

验证回执：API 星级与列表范围测试 5 项通过；`@crm/ui`、`app`、`api` 类型检查和生产构建 TypeScript 通过；生产构建在 3203 实际打开验证。字段映射、尺寸、证据和剩余缺口见 [批次 2 交接](customer-list-filters-handoff-r53-batch2.md)。

未完成：高级筛选操作符/AND-OR/分词、公司名称与邮箱独立文本字段、标签任一/全部、更多最近联系窗口、下次移入公海日期、是否关注独立 facet、列设置“应用到其它客群”。这些需要查询或写入契约，不要添加空页签或装饰控件。

## 运行与模型基线

| 环境 | 地址 / 配置 | 最近回执 / 当前基线 |
| --- | --- | --- |
| 主预览 | `http://localhost:3200/ingcho/companies`；`.scratch/ingcho-local-runtime.json` | `.next-customer-followup-r53-batch1-r4`；BUILD_ID `bUVH6qqMKrW6mqdJksqeu`；API 3001。批次 2 构建 `.next-customer-followup-r53-batch2-r1` / `F3nZrfwux-qjNIW9a8_UW` 仅在 3203 验证，未切换 |
| 独立 QA | `http://127.0.0.1:3320/quality-test/companies`；`.scratch/customer-nonempty-20261019/profile.json` | `.next-customer-followup-r53-batch1-qa-r5`；BUILD_ID `32ubYY5P8joUjHGSBSayv`；API 3012，数据库端口 55441 |
| 独立 Agent | `.pi-runtime/customer-monitor-r51-reviewed`；`.scratch/customer-sidebar-r51/agent-reviewed.mjs` | 监听 2012；由独立进程管理，不属于 API/App supervisor |

- r52 最近全量前端测试：452 通过、0 失败，类型检查及构建通过。这不是本轮重新运行的结果。
- 模型保持 `custom/openai-chat`、`deepseek/deepseek-v4-flash`，服务 `api.commandcode.ai`。真实生成按用户决定等额度恢复后再测，不更换模型、不伪造成功。
- `MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED` 保持 false。仅独立监控 Agent 的 `CUSTOMER_MONITOR_ENABLED` 为 true。
- QA bridge 保持离线隔离（`127.0.0.1:1`）；不要把 QA 接到主 Agent。合成监控、历史和附件样例不算真实模型结果。
- 根 `.env` 是唯一环境文件；本资料不要求修改环境变量。实际业务写入测试使用独立 QA 合成数据。

## 已完成范围与容易误判的地方

- r49–r52 已补左侧栏、客群计数、未来七天公海预警、监控依据、字段覆盖审阅、邮件草稿入口及 AI 助手桌面侧栏。先查既有证据，避免整块重做。
- 助手任务入口已存在，不等于原站专有业务集成全部完成。外部企业资料、社交渠道、邮件追踪和结构化调查等扩展范围见 r53 的 P3 项。
- “未来七天公海预警”和“过去七天移入公海历史”是两个口径，必须按原站实际定义确认。
- 主运行配置中的 `agentRuntimeRoot` 可能仍是历史值；独立 Agent 应按上表及实时进程核实。切换回执的 `agentStarted:false` 不能单独证明 Agent 离线。
- 主预览和 QA 的 Next 构建须顺序执行，避免共同修改 `apps/app/next-env.d.ts`。旧构建/切换脚本带预期旧版本和防覆盖断言，新批次须核实并更新路径，不能关闭保护强行复用。
- 原站部分 AI 入口会直接启动任务；已知“智能配置”会自动提交。取证时不要为了截图重复触发生成。相关事实见 r52。
- 详情导出、行删除、复制链接此前只是疑似缺口，原站当前账号未显示，不直接补造。

## 每批交付记录

每项使用以下字段，附可定位的文件路径：

| 字段 | 要求 |
| --- | --- |
| 项目与类型 | 对应批次；UI / 交互 / 缺失功能 |
| 对照事实 | 原站行为、本地行为、视口、数据状态；明确推测与事实 |
| 修改 | 文件入口、行为变化、数据合同或权限影响 |
| 验证 | 测试/类型/构建回执；实际页面成对截图；保存操作的读回和历史证据 |
| 版本 | 实际加载的构建目录与 BUILD_ID |
| 结果 | 已验收 / 已修待验 / 待核对 / 本地适配；剩余条件和下一步 |

更新顺序：先写本批验收交接，再更新 [r53 计划](customer-parity-followup-r53.md) 的状态，最后更新 [当前交接入口](customer-detail-parity-current.md)。保留历史证据，不把历史未完成项覆盖为未经核验的完成状态。

## 接手任务文本

> 请先阅读 `docs/plan/customer-parity-execution-handoff-r53.md`、r53 详细计划和批次 2 交接，核实当前工作区与运行版本。从批次 3「数据分析与文字密度」开始，按原站逐项核对字体、间距、布局和交互，修复已确认差异。涉及保存闭环时在独立 QA 验证，完成相关测试与构建后实际打开页面对照，更新本批交接、详细计划和当前入口。模型保持不变，真实生成等额度恢复后再测，不启用邮件发送或其他已关闭后台任务。

## 证据入口

- [r53 详细计划](customer-parity-followup-r53.md)：全部范围、逐项标准及 P3 边界。
- [批次 1 交接](customer-detail-handoff-r53-batch1.md)：详情与批量写跟进的范围、证据和剩余项。
- [批次 2 交接](customer-list-filters-handoff-r53-batch2.md)：普通筛选字段映射、表格设置差异、构建与剩余缺口。
- [r52 AI 助手交接](customer-detail-handoff-r52.md)：当前基线、截图、构建和测试记录。
- [r51 字段覆盖与邮件交接](customer-detail-handoff-r51.md)：动作与独立 Agent 说明。
- [r50 AI 监控交接](customer-detail-handoff-r50.md)：分类、依据与定时监控边界。
- r52 原始回执目录：`.scratch/customer-sidebar-r52/`，包含 `main-build.json`、`main-switch.json`、`ui-checks.json`、`app-tests-final.log` 与页面截图。
