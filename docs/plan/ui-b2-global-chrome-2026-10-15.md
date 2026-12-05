# UI-B2 全局外框与客户列表收尾（2026-10-15）

> 2026-10-17 最新：[Agent 离线修复与最终本机验收](ui-b-agent-offline-2026-10-17.md)。用户已授权离线修复，第 3 步完成；当前 r4 `lFFfczAgT06q8yOEeJ1fo`，330 单元、类型检查、9 场景／70 实际检查及 13 离线交互通过，完整控制台 107 条、应用错误 0。主 profile／manifest／实际构建一致；Agent 停止、API 四项直接读回 false，原四张业务表摘要不变。Ubuntu UI-B 未发布。原 r8／r9、R1／R2 和下方各轮验收仅代表各自历史阶段。

UI-B1 之后，用户在实际对比中仍觉得两边差距明显。复核发现，主要差距在每个页面共用的外框和字体上，UI-B1 没有覆盖。用户确认：本批一起做字体、主菜单与边距、客户列表收尾、顶部栏；字体改动影响全站，已获同意。工作台的页面结构差异属于产品功能，继续暂缓。

## 取证（2026-10-15，用户授权访问原站）

视口 1408×590，DPR 1。

- 原站：`.scratch/okki-parity-diff/source-20261015b/customer-list.png`、`dashboard.png`、`chrome-measure.json`
- 本地（UI-B1 构建 `.next-ui-b1-r2-20261015`）：`.scratch/okki-parity-diff/local-20261015b/customer-list.png`、`dashboard.png`、`chrome-measure.json`
- 客户列表的详细规格沿用 [UI-B1](ui-b1-customer-list-2026-10-15.md) 的取证：`source-20261015/` 下的截图、控件树和测量 JSON

原站写入核对：两次整页打开，各触发一次已知的同值 `USER_LANGUAGE` 保存。没有点击排序或列设置，没有打开客户详情，没有执行菜单项。

## 差异（实测）

### 全局外框

| # | 项目 | 原站 | 本地 |
| --- | --- | --- | --- |
| G1 | 字体 | 系统中文字体栈（-apple-system、Segoe UI、PingFang SC、Hiragino Sans GB、Microsoft YaHei…）；正文 14px / 行高 20px | Geist（`apps/app/app/layout.tsx` 的 next/font，`packages/ui/src/styles/globals.css` 的 `--font-sans`）；正文 16px |
| G2 | 顶部栏 | 高 56，下边框 1px；左侧标志；中间全局搜索（类别下拉 + 输入框，共 480×32，x=312）；右侧 ＋、TM、消息（带数字角标）、客服、帮助、头像 | 高 48；左侧标志 +「OKKI Test CRM」；右侧配色、语言、头像 |
| G3 | 左侧主菜单 | 宽 72；项 56×56，x=8，圆角 4；图标 20px、实心风格；标签 12px，选中 600 字重 | 宽 80；项 63×56，圆角 5；Carbon 线条图标；选中标签 400 |
| G4 | 页面边距与标题 | 内容 x=88（距主菜单 16px）；标题行 y=56–116；标题 18px / 600 / `#000` | 内容 x=104（24px）；标题 20px / 500 / `#333` |

### 客户列表

| # | 原站 | 本地 |
| --- | --- | --- |
| C1 | 左侧面板（宽 239）与表格在同一张白色卡片内（x=88–1392，y=206 起），中间以分隔线隔开 | 「客群列表」「客户分组」、表格是三块分开的卡片，彼此有间距 |
| C2 | 维度分组（分组、近7天联系客户 → 7天内移入公海客户、客户阶段、国家地区（洲））就是客群列表中可展开的行，行高 40，每行带数量 | 单独的「客户分组」区块，每个维度下有一个蓝色左边框的「全部」项 |
| C3 | 表格上方：粗体当前客群名「全部客户」（14px / 700）+「22 个客户」 | 小号「团队客户 · 0」 |
| C4 | 搜索字段下拉（124×30，默认「公司名称」）+ 输入框；漏斗、齿轮为纯图标按钮 | 单个搜索框；带文字的「筛选」按钮；带边框的齿轮按钮 |
| C5 | 表头完整 | 空列表时表头再次被截断（「进行中询盘」显示为「进行中i」），右侧列被挤压 |

### 工作台（暂缓，仅记录）

原站：问候语、时区时钟、汇率计算器、工作台配置；日程（周/月/列表）、团队工作报告、带 AI 分类页签的跟进任务、任务完成情况；渐变背景、大圆角卡片。本地：欢迎语、「我的待回复」「我的到期跟进」两个数字卡片、跟进提醒列表。属于「工作台完整页签」增强，本批不做。

## 决定

1. **G1 字体**：全站改用系统中文字体栈，正文 14px，删除 Geist 字体加载；等宽字体保持不变。同步修改 `docs/design.md`，加入字体与字号规则。
2. **G3、G4**：主菜单宽 72、项 56×56、圆角 4（`rounded-sm`）；选中标签 600 字重；图标改为实心风格（优先使用现有图标库的实心或填充变体，不引入新的图标依赖）；内容区左右边距 16px；页面标题 18px / 600。
3. **G2 顶部栏**：高 56。中间放全局搜索框，复用现有 `search.quick` 与快速切换（Ctrl+K），点击或输入即打开现有搜索结果；类别下拉只列本地搜索实际支持的类别。右侧依次放：
   - ＋ 快速新建菜单，只列已有的新建入口；
   - 消息：现有邮件通知或 `mailWork.summary`，有数量才显示角标；加载中或失败时不显示假的 0；
   - 现有的配色、语言、头像菜单。

   TM、客服、帮助在本地没有对应功能，不放，也不放空按钮。标志区按原站布局：保留本地标志与工作区名，属于有意不同。
4. **C1–C4**：
   - 客户列表左侧面板与表格合成一张卡片，中间一条分隔线。
   - 维度分组改为客群列表里可展开的行，带数量，沿用现有分面数据与 URL 参数；去掉每个维度下单独的「全部」项，改为再点一次已选项即取消。
   - 表格上方显示粗体当前客群名 +「N 个客户」。
   - 搜索框前加搜索字段下拉，只列现有接口支持的字段；接口只支持一种搜索时，下拉只放这一项并保持只读。
   - 筛选、列设置改为纯图标按钮，带三语 aria-label 和提示文字。
   - 联系人、询盘列表沿用同一卡片结构。
5. **C5**：修复空列表与有数据两种状态下的表头截断，并加回归测试。

**不做**：工作台结构；AI 客群页签与横幅；TM、客服、帮助；任何 API、迁移、环境变量改动。

## 任务说明（可直接粘贴给 agent）

```
任务：按 docs/plan/ui-b2-global-chrome-2026-10-15.md 的「决定」1–5，完成 UI-B2：全站字体、主菜单与页面边距、
顶部栏、客户列表收尾。本地预览 http://127.0.0.1:3200/okki-test。

开工前先读：AGENTS.md、docs/design.md、docs/plan/ui-b2-global-chrome-2026-10-15.md（差异与决定）、
docs/plan/ui-b1-customer-list-2026-10-15.md（上一批的做法、完成记录、独立测试库与证据脚本）。
原站对照只用 .scratch/okki-parity-diff/source-20261015b/ 与 source-20261015/ 下的截图和测量 JSON。

一、范围
1. 字体（全站）：apps/app/app/layout.tsx 去掉 Geist 加载；packages/ui/src/styles/globals.css 的 --font-sans 改为系统
   中文字体栈（-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB",
   "Microsoft YaHei", "Helvetica Neue", Helvetica, Arial, sans-serif），正文 14px。检查并修正因基准字号变化导致的
   明显布局问题（按钮、输入框、表格、对话框、邮件页）。更新 docs/design.md，加入字体与字号规则。
2. 主菜单（apps/app/components/app-icon-rail.tsx 及 packages/ui 对应组件）：宽 72、项 56×56、圆角 rounded-sm、
   图标 20px 实心风格（用现有图标库的实心或填充变体，不加新依赖）、标签 12px、选中 600 字重。保留 UI-B1 的「客户」子菜单。
3. 页面边距与标题：内容区距主菜单 16px；页面标题 18px / 600 / 前景色。用 packages/ui 的共享页面头部组件统一，
   不逐页写样式。
4. 顶部栏（apps/app/components/app-header.tsx 及 packages/ui）：高 56。
   - 中间全局搜索框：复用现有 search.quick 与 QuickSwitcher；点击或输入打开现有结果；保留 Ctrl+K。
     类别下拉只列本地实际支持的类别。
   - 右侧：＋ 快速新建菜单（只列已有的新建入口，沿用权限）；消息（复用现有邮件通知或 mailWork.summary，
     有数量才显示角标，加载中或失败不显示 0）；配色、语言、头像菜单。
   - 不放 TM、客服、帮助。移动端顶部栏不能挤坏：窄屏时搜索收为图标。
5. 客户列表收尾（companies-table.tsx、customer-workspace 相关组件、packages/ui）：
   - 左侧面板与表格合成一张卡片，中间分隔线；联系人、询盘列表同样处理。
   - 维度分组改为客群列表里可展开的行，行高 40，带数量；沿用现有分面数据与 URL 参数；去掉每个维度下单独的
     「全部」项，再点一次已选项即取消。
   - 表格上方：粗体当前客群名 +「N 个客户」（三语）。
   - 搜索字段下拉 + 输入框；只列现有接口支持的字段。
   - 筛选、列设置改为纯图标按钮，带 aria-label 与提示文字。
   - 修复表头截断：空列表与有数据两种状态下，1408px 视口内所有可见表头无截断、无重叠。

二、不做
工作台页面结构；AI 客群页签与横幅；TM、客服、帮助；任何 API、数据库迁移、环境变量改动。

三、约束（必须遵守）
- 不加代码注释；不做 git commit。
- 样式只在 packages/ui 改；不用 className 覆盖组件样式；圆角、颜色、间距只用现有刻度和 token，
  需要新 token 或变体就在 packages/ui 加，并同步 docs/design.md。
- 文案覆盖 zh / zh-Hant / en；繁体用 apps/app/lib/traditional-ui-text.ts；不转换业务数据。
- 不访问 crm.xiaoman.cn；只用上面列出的原站证据。
- 不改根 .env；Windows 预览的发信、发送队列、自动同步、后台 Agent 保持关闭。只发布 Windows 本机预览，
  不发布 Ubuntu ingcho / pangoo。
- 新构建放到新的 APP_BUILD_DIR（.next-<名称>），当前构建 .next-ui-b1-r2-20261015 保留作为回滚点。
- 证据只新增不覆盖，存到 .scratch/okki-parity-diff/ui-b2/<运行标识>/。

四、验收（缺一项不算完成）
1. 单元/组件测试通过，新增测试覆盖：顶部栏搜索打开快速切换；消息角标在加载中、失败、0、有数量四种状态下的显示；
   ＋ 菜单按权限显示；维度分组行的选择、取消与 URL 同步；表头在空列表与有数据时无截断。
2. bunx tsc --noEmit --project apps/app/tsconfig.json 通过；新 APP_BUILD_DIR 独立构建并切换预览，写明新旧构建目录名。
3. 1408×590 下测量并与原站对照，记录到 JSON：
   - 顶部栏高度（目标 56±1）、全局搜索框位置与尺寸
   - 主菜单宽（72）、项尺寸（56×56）
   - 内容区起点 x（目标 88±2）、页面标题字号与字重（18 / 600）
   - body 计算字体族与字号（14px）
   - 客户列表卡片位置、左侧面板宽、维度分组行高（40±2）、每个表头的 clientWidth 与 scrollWidth（无溢出）
4. 有数据验收：按 UI-B1 的做法另建独立测试库和虚构样本（不进预览库），记录建立与清理证据；
   客户列表与原站 source-20261015b/customer-list.png 并排截图。
5. 全站回归截图（1408×590，简体）：工作台、邮件、客户列表、公海客户、联系人、询盘、产品、设置各一张；
   繁体、英文各截客户列表；宽 1024、390 各截客户列表与邮件页；确认字体改动没有造成截断或溢出。
6. 更新本文件，在末尾追加「完成记录」：状态、实测数值、证据路径、构建目录、未接入的原站顶部栏项。

交回时列出：改了哪些文件、测试命令和结果、构建目录名、全部证据文件路径、实测数值。
```

## 完成记录（2026-10-15）

状态：决定 1–5 已实现并交付 Windows 本机预览。独立测试库已删除，测试服务已停止。未发布 Ubuntu，未访问原站，未创建 Git 提交，未改 API、数据库迁移、环境变量或根 `.env`。

### 预览与回退

- 入口：http://127.0.0.1:3200/okki-test/companies
- 发布构建：`.next-ui-b2-r2-20261015`，BUILD_ID `h6hflaStZ--MHdL6X2spY`
- 回退点：`.next-ui-b1-r2-20261015`（UI-B1 发布构建）；两份运行配置的原值记录在 `release-selection.json`
- 发布后 30 秒健康检查 213 次请求、0 失败；页面 BUILD_ID 匹配；782 个源文件摘要与构建时一致；根 `.env` 未变；发信、发送队列、自动同步、后台 Agent 四项关闭
- 首个构建 `.next-ui-b2-r1-20261015` 在验收中发现窄屏顶部栏溢出与筛选后维度行消失两处问题，修复后重建为 r2；r1 保留但不使用

### 实测（1408×590，DPR 1，独立测试库 42 条虚构客户）

| 项目 | 原站 | 本地 UI-B2 |
| --- | --- | --- |
| 正文字体 / 字号 | 系统中文字体栈 / 14px | 系统中文字体栈 / 14px |
| 顶部栏高度 | 56 | 56 |
| 全局搜索框 | 480×32 | 480×32（x=176，原站 x=312，因左侧标志区更窄） |
| 主菜单宽 / 项尺寸 / 选中字重 | 72 / 56×56 / 600 | 72 / 56×56 / 600 |
| 内容起点 x / 标题 | 88 / 18px 600 | 88 / 18px 600 |
| 列表卡片 | 左面板与表格同一卡片 | 同一卡片（x=88，宽 1304），左面板 240 |
| 客群项 / 维度行 / 数据行高度 | 40 / 40 / 40 | 40 / 40 / 40 |
| 表头 y / 高度 | 258 / 50 | 189 / 50（本地无 AI 横幅） |

### 实现

- 字体：`--font-sans` 改为系统中文字体栈，body `text-sm`；删除 Geist 正文字体加载，保留 Geist Mono。
- 主菜单：`WorkspaceRail` 72px，项 56×56、`rounded-sm`、选中 600；新增 `packages/ui/src/components/rail-icons.tsx` 七个实心图标（未引入新依赖）。
- 页面：`PageShell` 改为全宽、16px 边距、`gap-4`；标题 18px/600；客户列表与建档建议标题同步。
- 顶部栏：`WorkspaceHeader` 56px；新增 `packages/ui/src/components/app-top-bar.tsx`（`GlobalSearchBar`、`TopBarAction`）。搜索框按类别（全部/客户/联系人/询盘）把输入交给现有快速切换（`apps/app/lib/quick-search.ts`），支持中文输入法组字；「＋」列出有权限的新建客户、新建联系人和新建询盘（询盘页本身无新建权限判断，沿用）；消息使用 `mailWork.summary` 的待回复+到期数量，链接到 `/mail?queue=all`，加载中、失败或为 0 时不显示角标；窄屏搜索收为图标。
- 客户列表：`CustomerWorkspace` 改为单卡片，维度分组改为可展开行（所有维度始终可见，右侧显示当前值，再点已选项取消）；DataTable 新增 `surface="plain"` 与 `totalSummary` 标签；工具行为粗体当前视图名 +「N 个客户」；筛选、列设置为纯图标按钮（带提示与数量角标）；客户搜索框前显示「公司名称/域名」。联系人、询盘列表使用同一卡片。
- C5 复核：表头没有被截断。「进行中询盘」等列位于横向滚动区之外，实测列宽足够（`qa-r4-result.json` 中所有可见文字表头 scrollWidth ≤ clientWidth）。
- 繁体映射新增：请输入搜索关键字、搜索类别、新建、消息、消息提示、公司名称/域名。`docs/design.md` 新增「Type and frame」规则。

### 与决定的差异

- 搜索字段：客户搜索接口只有一种方式（名称或域名同时匹配），所以搜索框前放静态标签「公司名称/域名」，没有做只有一个选项的下拉框。
- 维度行右侧显示当前值（「全部」或已选项），不显示原站那种合计数量；本地分面数据没有维度总数。

### 测试与证据

- 单元测试：`bun test`（在 `apps/app`）312 项，311 通过、1 失败。失败项为既有问题：`agent-transcript.spec.ts` 要求每个 Agent 工具都有说明文案，`create_customer_segment` 缺少 `TOOL_VERBS` 条目，与本批无关，未处理。新增 `apps/app/test/ui-b2-frame.spec.tsx` 8 项全部通过。日志：`unit-all.log`。
- `bunx tsc --noEmit --project apps/app/tsconfig.json` 通过；两次 Next 独立构建（含类型检查）通过。
- 浏览器验收：`node .scratch/ui-b2-browser.mjs qa-r4`（独立环境，有数据）11 项全部通过；`preview-r1`（本机预览 3200，空数据）11 项全部通过。覆盖外框尺寸与字体、单卡片与维度行、维度选择与取消、筛选图标、顶部搜索按类别打开快速切换、「＋」打开既有新建表单、消息无虚假角标、工作台/邮件/公海/联系人/询盘/产品/设置无横向溢出、繁体与英文、1024 与 390、控制台无错误。qa-r1 至 qa-r3 为调试轮，失败记录保留。
- 独立环境：数据库 `crm_ui_b2_test_0f2e577ea1d2480d89f39fcc4f37f54b`（端口 55441），42 条虚构客户、42 条联系人、0 个邮箱，地址均为 example.invalid；已删除并确认不存在。证据 `isolated-seed.json`、`isolated-stop-proof.json`、`isolated-cleanup.json`。
- 证据目录：`.scratch/okki-parity-diff/ui-b2/run-20261015-r1/`。关键文件：`qa-r4-result.json`、`preview-r1-result.json`、`comparison-customer-list.png`、`final-health.json`、`release-selection.json`、`next-ui-b2-r2-20261015-build.json`、`unit-all.log`；截图以 `qa-r4-` 和 `preview-r1-` 为前缀；脚本在 `scripts/`。

### 未接入的原站顶部栏项

TM、客服、帮助（本地无对应功能）；原站消息中心的完整通知列表（本地只有邮件待处理数量）。

### 顺带发现、未处理

- 邮件页侧栏显示「CRM CRM 归档」「CRM CRM 回收站」：`apps/app/app/(app)/[slug]/mail/mailbox.tsx:159-160` 在已含「CRM」的文案前又拼接了「CRM」。既有问题，不在本批范围。

### 变更文件

- `packages/ui/src/styles/globals.css`
- `packages/ui/src/components/rail-icons.tsx`（新增）
- `packages/ui/src/components/app-top-bar.tsx`（新增）
- `packages/ui/src/components/customer-workspace.tsx`
- `packages/ui/src/components/workspace-rail-menu.tsx`
- `packages/ui/src/components/customer-segment-list.tsx`
- `packages/ui/src/components/customer-list-toolbar.tsx`
- `packages/ui/src/components/data-table.tsx`
- `apps/app/app/layout.tsx`
- `apps/app/components/app-header.tsx`
- `apps/app/components/app-icon-rail.tsx`
- `apps/app/components/page-shell.tsx`
- `apps/app/components/crm/quick-switcher.tsx`
- `apps/app/components/crm/customer-filing-advice.tsx`
- `apps/app/components/data-table/list-search.tsx`
- `apps/app/lib/quick-search.ts`（新增）
- `apps/app/lib/traditional-ui-text.ts`
- `apps/app/app/(app)/[slug]/companies/companies-table.tsx`
- `apps/app/app/(app)/[slug]/contacts/contacts-table.tsx`
- `apps/app/app/(app)/[slug]/deals/deals-table.tsx`
- `apps/app/test/ui-b2-frame.spec.tsx`（新增）
- `docs/design.md`

### 追加调整：主菜单「客户」点击直达（2026-10-15）

用户要求点击主菜单「客户」直接进入客户列表，子菜单只在悬停时出现。`WorkspaceRailMenu` 改为把应用传入的链接作为菜单项本身（`link` 属性），子菜单改用 `PopoverAnchor` 定位：鼠标悬停打开，点击按链接跳转并关闭子菜单，键盘方向键右/下打开子菜单并聚焦第一项，Enter 按链接跳转。构建 `.next-ui-b2-r3-20261015`（BUILD_ID `bgMnKXRlD6dWnTd6yqDSu`），已切换本机预览（仍连接 ingcho 工作副本，`--api-app-only`）。浏览器检查 `rail-r3-result.json` 5 项通过：悬停出现 7 项子菜单、点击进入 `/ingcho/companies`、移开后子菜单关闭、方向键打开并聚焦首项、子菜单链接可跳转。回退点 `.next-ui-b2-r2-20261015`。

### 追加调整：配色与视觉细节（2026-10-15）

用户要求继续对齐配色与视觉效果。在用户授权下再次只读打开原站客户列表（等表格加载完成后采样；两次整页打开各触发一次已知同值 `USER_LANGUAGE` 保存，其余非 GET 仅埋点），与本地 ingcho 工作副本在 1408×590 下按对应元素读取计算样式。证据：`.scratch/okki-parity-diff/colors-20261015/`（`source.json`、`local.json`、`summary.txt`、`stacked.png`）。

已一致、未改：画布 `#EFF0F3`、顶部栏白底、主菜单 `#0C163D` / 选中 `#004FD9` / 文字 `#B4B8CC`、客群选中 `#F0F8FF` + `#0A6AFF`、表头 `#FAFAFA` 粗体、行高 40、分段切换选中 `#004FD9`。

已调整：
- 基础控件字号：共享组件库原为 12px 中等字重，改为与原站一致的 14px 常规字重（按钮、输入框、文本框、下拉、页签、下拉菜单、命令菜单、弹层；`xs` 尺寸保持 12px）。
- 列表卡片去掉描边；顶部搜索框改为白底。
- 表格正文在 OKKI 蓝主题下使用 `#1E2126`（新 token `--customer-table-foreground`，其他配色与暗色沿用前景色）。
- 分页页码改为深色字，当前页仅浅蓝底；共 N 条保持弱化色。
- 客户列表名称列去掉公司小徽标（原站无）；详情抽屉仍显示。
- 消息角标上移并加白色描边，减少压住文字。

仍有差异（未改）：原站品牌标志与「AI」角标；「新建客户」胶囊圆角（按设计规范保留 `rounded-md`）；复选框圆角 2px 与边框 `#D9D9D9`（本地 4px、`#DFE1E5`）；页码圆角 2px（本地 4px）。

构建 `.next-ui-b2-r4-20261015`（BUILD_ID `gZO1yipLwKeK41yX2ZmVz`），已切换本机预览（ingcho 工作副本，`--api-app-only`）。复测 `reg-r4-result.json`：15 个页面在 1408 与 1024 下均无横向溢出、无截断控件、无页面错误；详情抽屉截图正常。单元测试 312 项中 311 通过，唯一失败仍为既有 `create_customer_segment` 说明文案缺失。回退点 `.next-ui-b2-r3-20261015`。

### 追加调整：客户详情与组件形态（2026-10-15）

用户认为详情页及全站观感仍明显不如原站，并确认：按钮改胶囊形、列表点击直接进整页详情、允许打开一次原站客户详情取证。

取证：只读打开原站一个客户详情（触发已知的 `aiAgentWrite/CreateAsyncTask` 一次，属用户本次授权）；切换「资料」页签，网络核对无写入。证据 `.scratch/okki-parity-diff/detail-20261015/`（`source-detail*.png`、`source-measure.json`）。原站规格：页面标题 20px/600；白卡片 8px 圆角无描边无阴影、内边距 16；左栏 424、右栏 856、间距 16；名称 18px/600；头像 56；字段名 `#686C73` 14px；区块标题 16px/600；页签选中蓝字蓝下划线；时间线 24px 浅蓝圆标、内容块 `#F6F8F9` 8px 圆角；页头胶囊按钮 + ⋮。

实现：
- 按钮：文字按钮全站改为胶囊形（`rounded-full`，内边距加大），仅图标按钮保持原圆角；`docs/design.md` 圆角规则同步修改。
- 线型页签：选中项改为主色文字与主色下划线。
- 整页详情：`RecordSheetFrame` 整页模式改为标题行「客户详情」+ 操作按钮；`CustomerDetailLayout` 整页模式改为左 424 / 右自适应的白卡片两栏（公海详情共用）；新增 `CustomerRecordProfileCard`、`CustomerRecordFacts`（阶段、分组、星级、负责人两列）。
- 操作收拢：露出「写邮件」（主按钮）、「跟进人」、「移入公海」；「共享客户」「重新完善/调研」「移入回收箱」收入 ⋮（`CustomerListMore` 新增图标触发）；整页的关注改为名称旁常显心形（`CustomerFollowToggle` 新增 `persistent`）。抽屉保留原有入口。
- 区块标题 16px/600，字段改为左右对齐的「标签 + 值」，空值不显示。
- 动态时间线类型图标改为 `TimelineMarker`（浅色圆底 + 主色图标）；「邮件动态重建」补内边距。
- 客户列表点击行改为进入整页详情 `/companies/{id}`（悬停预取页面）。

构建 `.next-ui-b2-r6-20261015`（BUILD_ID `oZ2pJNjsxsPOzjWedcqR5`），已切换本机预览（ingcho 工作副本，`--api-app-only`）。验证：列表点击进入 `/ingcho/companies/{id}`，页头三个胶囊按钮 + ⋮，左栏五张卡片、右栏统计卡与页签卡，页面无横向溢出、无页面错误（`r6-detail.png`）；`reg-r6-result.json` 15 个页面在 1408 与 1024 下均无溢出、无截断控件、无错误。单元测试 312 项中 311 通过，唯一失败仍为既有问题。回退点 `.next-ui-b2-r4-20261015`（视觉调整版）。

仍有差异：原站资料卡含编号、国旗与当地时间、标签行，本地未在资料卡展示；原站右栏「计划日程」为独立卡片，本地在左栏；「AI 客户分析」本地为「AI 摘要与建议」卡片且内含描边；部分整宽按钮（打开 AI 助手、日程记录）为整宽胶囊。

## 详情页第二轮对齐（r8，2026-10-15）

- 资料卡：名称下增加信息行（编号、国旗+国家、本地时间+UTC 偏移（按国家推算时标注）、域名），无值项不显示；新增「标签」行（`Badge` 新增 `tag` 变体 + 加号编辑按钮，沿用 `CustomerTagEditor` 对话框，`display="chips"`）；事实区去掉分隔线。共享组件：`CustomerRecordProfileCard.meta`、`CustomerRecordProfileRow`。
- 计划日程从左栏移到右栏顶部（仅整页；抽屉仍在侧栏）。「日程记录」「添加日程」改为标题行右侧的 link 按钮（`CustomerSummary.action`；`CustomerScheduleCreate` 支持受控 `open/onOpenChange`）；原生日程的时间范围可点击查看详情（替代整行「查看日程：…」按钮），翻页、重试按钮不再撑满整行。
- AI 摘要卡：标题 16px 加粗、主色图标，「打开 AI 助手」移到标题行右侧 link；整页左栏内的 `record-insight` 去掉内描边。
- 联系人卡：写邮件改为图标按钮（`CustomerComposeButton icon`）。
- 构建 r7 `RokN09cOV4voJjmmHcdOL`、r8 `epN9EYyHUo-tnrheE54OM`（当前，ingcho 副本）；`reg-r8` 15 页 × 1408/1024 无溢出、无报错；单元测试 311/312（唯一失败为既有 `create_customer_segment` TOOL_VERBS）。回退点 `.next-ui-b2-r6-20261015`。
- 仍未对齐：资料卡「跟进人」行与「评分」、头像「私海客户」角标、联系人卡的发信统计与逐人卡片样式、原站无统计卡（本地保留）、复选框/页码圆角、品牌 Logo、工作台结构、TM/客服/帮助。
