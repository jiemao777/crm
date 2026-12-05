# 工作台版式重排计划（交给 Codex 执行）

> 状态：已执行（2026-11-11），并按用户确认调整过一次（渐变加深、业绩概览四列）。证据、量测与 BUILD_ID 见 `.scratch/workbench-layout-20261111/README.md`；2026-11-14 在 r16（`AkrwBtg9uBPOIMZ-cAbQQ`）上复核仍生效。

编写日期：2026-11-11。用户同日批准两件事：恢复此前跳过的"工作台模块重排"；在 `docs/design.md` 第 7 节给工作台加一条本地规则（已写入）。

## 0. 为什么做

用户反馈工作台与原站视觉差距很大、显得简陋。对照结果：

- 原站：`.scratch/okki-parity-diff/source-stable/dashboard.png`、`source-gaps/dashboard-settled.png`（1408×590 存档截图，控件清单在同目录 `dashboard-settled-controls.txt`）。
- 本地：`.scratch/ui-polish-20261111/after-workbench-1408.png`（BUILD_ID `JktJcrqDb5fqxUcEBlQ9B`）。

差距按影响排序：

1. 原站是左宽右窄两栏；本地是单列，卡片两两对半，没有主次。
2. 本地首屏是两个"0"加五句"暂无…"；有真实数据的业绩概览、及时率、进行中询盘、最近动态都排在首屏之外。
3. 六张卡讲三件事：我的待回复 / 邮件回复提醒，我的到期跟进 / 客户跟进提醒，今日待办 / 逾期任务。
4. 背景纯灰；卡片圆角 8px，同屏混用带边框（`WorkbenchAction`、`StatGroup`、`ChartPanel` 内框）和不带边框（`Card variant="workspace"`）两种样式。
5. 问候语 18px；分区标题"优先处理"是 16px 常规字重，比下面的卡片标题（16px 600）还轻。
6. 几乎每块都带一行规格说明式的灰字。

上一轮阶段四只做了空卡片压缩，没有处理以上任何一条。

## 1. 约束

沿用 `docs/plan/ui-polish-plan-2026-11-11.md` 第 2 节和 `docs/plan/ui-polish-remaining-2026-11-11.md` 第 1 节的全部约束。本计划另加：

1. 只改展示层。不新增或修改 tRPC 接口、数据库、环境变量、能力开关。只用 `dashboard.summary`、`mailWork.summary`、`customerSettings.myFollowTaskReminders`、邮件回复提醒、日程提醒这些已有查询。
2. 不做原站有而本地没有的功能：AI 跟进任务、营销发送数、TM、汇率计算器、工作台配置、时区时钟。不放空按钮，不造数据。
3. 渐变背景和大圆角只作用于工作台，通过共享组件的明确变体提供。不改 `Card`、`PageShell` 的默认值，不影响其他页面。
4. 只做简体中文。新增固定文案沿用所在文件现有写法。
5. 不访问 crm.xiaoman.cn，只用存档截图。
6. 不写代码注释，不提交 Git。
7. 权限行为不变：`WorkbenchFollowTaskReminders` 等组件里的 `useAccess` 判断原样保留；没有权限的模块继续不显示，版式不能因此出现空洞。
8. 加载和错误状态不变：加载中不显示假零，读取失败不伪装成空。

运行环境：App 3310、API 3311，启动脚本 `F:/AIcrm/.scratch/ui-polish-20261111/dealb/dealb.mjs`。证据放 `F:/AIcrm/.scratch/workbench-layout-20261111/`。目录里的 `secret.txt`、`cookie-*.txt` 不要贴到回复或日志。

## 2. 目标版式

1408 宽度下：

```text
问候语（大）                                         我 / 所有人
┌ 左栏（约 2fr）──────────────────────┬ 右栏（约 1fr，最小 320px）──┐
│ 待处理（一张卡，页签切换）          │ 业绩概览（四个数字，2×2）    │
│  邮件回复 n | 客户跟进 n | 任务 n    │                              │
│  | 日程 n                            │ 及时率（跟进 / 邮件回复）    │
│ 重点客户                             │                              │
│ 订单与询盘趋势图                     │ 进行中询盘按阶段（环形图）   │
│ 金额最大的进行中询盘                 │                              │
│ 最近动态                             │                              │
└──────────────────────────────────────┴──────────────────────────────┘
```

- 两栏断点用容器查询，右栏放不下 320px 时回到单列，顺序为：待处理、业绩概览、及时率、重点客户、趋势图、按阶段、进行中询盘、最近动态。
- 内容最大宽度保持 1280px。
- 1408×800 首屏必须同时看到：待处理卡、重点客户的至少两行、业绩概览四个数字、及时率。

## 3. 分步实施

### 步骤一：共享变体

文件：`packages/ui/src/components/card.tsx`、`packages/ui/src/components/dashboard.tsx`、`apps/app/components/page-shell.tsx`、`packages/ui/src/styles/globals.css`。

1. `Card` 增加 `variant="workbench"`：白底、无边框、圆角 16px、内边距 20px（窄屏 16px），标题 16px/600。内部 `CardPanel` 去边框。保留现有 `default` 和 `workspace` 不动。圆角用新 token（例如 `--radius-workbench`），不要在调用点写数值。
2. `dashboard.tsx` 增加 `WorkbenchColumns`：容器查询两栏 `minmax(0,2fr) minmax(320px,1fr)`，间距 16px，子项各自纵向排列。
3. `PageShell` 增加可选 `surface="workbench"`：给滚动容器加浅色渐变背景。颜色放进 `globals.css` 的 token，浅色主题从工作区灰向很浅的蓝紫过渡，饱和度要低；暗色主题给出对应值，不能在暗色下出现亮色块。其他配色主题沿用各自变量，至少保证可读。
4. `PageShellTitle` 不改默认值。工作台问候语在 `overview-greeting.tsx` 通过已有 `className` 入口放大到 24px/600；副标题保留一行。

### 步骤二：合并提醒为"待处理"卡

文件：`apps/app/app/(app)/[slug]/workbench-priorities.tsx`、`workbench-follow-task-reminders.tsx`、`workbench-mail-reply-task-reminders.tsx`、`workbench-schedule-reminders.tsx`、`dashboard-summary.tsx`、`packages/ui/src/components/workbench-action.tsx`。

1. 新的"待处理"卡使用现有 `Tabs` 组件，页签为：邮件回复、客户跟进、任务、日程。每个页签标题带数量。
2. 数量来源：
   - 邮件回复：`mailWork.summary.needsReply`；页签内容是原"邮件回复提醒"列表，底部保留进入 `/mail?queue=reply` 的链接。
   - 客户跟进：`myFollowTaskReminders.total`；页签内容是原"客户跟进提醒"列表，保留"查看全部"。`mailWork.summary.due` 的到期跟进数量和 `/mail?queue=due` 入口放在这个页签顶部一行。
   - 任务：`todayTaskCount + overdueTaskCount`；页签内分"逾期"和"今日"两组，逾期在前，保留勾选完成。
   - 日程：原"日程提醒"内容，保留"通知设置"按钮和多页时的翻页。
3. 默认选中第一个数量大于零的页签；全部为零时选第一个，并在卡片内显示一处空状态（图标加一句话），不要每个页签各写一句。
4. 加载中的数量显示"…"，读取失败显示"—"，沿用现有写法，不显示 0。
5. 某个模块因权限不显示时，对应页签不出现；四个都不出现时整张卡不渲染。
6. 原来独立的两张 `WorkbenchAction` 数字卡、四张提醒卡、"优先处理"分区标题和说明全部移除。`WorkbenchAction` 组件如果再无引用就删除，同时清理导出。
7. 三个提醒组件各自的轮询间隔（15 秒等）保持不变。注意：改成页签后未选中的页签仍需取数才能显示数量，查询要提到父层或保持组件挂载，不能因为页签未激活而没有数量。

### 步骤三：两栏编排和右栏

文件：`dashboard-summary.tsx`、`sales-dashboard.tsx`。

1. `DashboardSummary` 改用 `WorkbenchColumns`。左栏：待处理、重点客户、趋势图、金额最大的进行中询盘、最近动态。右栏：业绩概览、及时率、按阶段。
2. `SalesDashboard` 拆成可分别放置的三块：四个数字、趋势图、按阶段环形图。币种切换跟着趋势图和环形图，状态仍共用一份（多币种时两处要同步）。
3. 右栏"业绩概览"卡：四个数字 2×2 排列，数字 20px/600，大于零用主色，为零用次要色；每个数字下保留一行已有的说明。去掉 `StatGroup` 的外边框和格线，改用间距分隔。
4. 右栏"及时率"卡：两项上下或左右排列，保留"按时 / 迟 / 逾期"计数那一行。
5. 所有卡片统一用 `variant="workbench"`。去掉 `ChartPanel` 内层的 `border` 框和进行中询盘表格外的边框，卡片内只用行分隔线。
6. 分区标题（"业绩概览""及时率"）改为各卡片自己的标题，删除 `DashboardSection` 这一层。

### 步骤四：文案和空状态

1. 删除规格说明式的描述，只保留对使用者有用的：
   - 删除："先回复客户，再推进到期事项。邮件数量仅统计分配给你的处理任务。"
   - 删除：重点客户卡的"先按我的待办截止时间，再按…排列，最多显示 6 位客户。"改为把同样内容放进标题旁的信息图标提示（已有 Tooltip 组件），键盘可聚焦。
   - 任务、提醒卡的排序说明同样移入提示或删除。
2. 空状态统一用 `Empty` 组件的带图标形式（lucide 图标，不引入插画资源）：一处图标、一句话。
3. 重点客户行右侧的"成交日期未填写"弱化为次要色小字，有日期时正常显示。

### 步骤五：验收

用 info@ 账号（`.scratch/ui-polish-20261111/dealb/` 已有的登录方式），不要只用临时账号。

1. `bun run --filter=app check-types`、`bun run --filter=app test`、共享 UI 类型检查、本轮文件的 Biome 检查。贴通过数和失败数。
2. 生产构建并用 `dealb.mjs` 重启 App，记录新的 BUILD_ID。
3. 浏览器检查 1408×800、1024×800、390×844、1920 以上各一次：
   - 文档无横向溢出。
   - 1408 首屏满足第 2 节的要求。
   - 1024 和 390 回到单列，顺序正确。
4. 交互：切换四个页签、键盘左右键切换、勾选完成一条任务前先确认是否有任务（没有就不造数据，写明未测）、"我 / 所有人"切换后数字和列表跟着变、多币种切换两处同步、点重点客户打开客户抽屉、点进行中询盘打开询盘抽屉。
5. 改前改后可见数字逐项对比：业绩四个数字、及时率、重点客户名单、进行中询盘、最近动态条数必须一致。
6. 暗色主题看一次工作台，确认渐变和卡片没有刺眼色块。
7. 确认客户列表、邮件、设置任取一页的背景和卡片圆角没有变化。
8. 控制台无新增报错。
9. 截图：四个宽度的改后图，加 1408 的改前图并排。

## 4. 交付说明要写清

1. 改了哪些文件，新增了哪些共享变体和 token。
2. 检查和构建结果，失败贴输出。
3. 用哪个账号、哪些宽度看了什么；没看的明确写没看。
4. 数字对比结果。
5. 哪些原站元素按约束没有做。
6. 需要用户决定的问题，例如渐变颜色深浅、页签默认项。

## 5. 与其他计划的关系

- `ui-polish-remaining-2026-11-11.md` 的 A 项（原有成员打不开产品页）优先级更高，是功能回退。两份计划改的文件不重叠，可以先做 A 再做本计划，也可以分开交付，但不要合并成一次验收。
- 本计划不包含订单新增字段（`order-fields-followup-2026-11-11.md`）。
