# r53 批次 22 开发计划：客户模块收口与“最近动态”列

日期：2026-10-21。供执行 agent 使用。上一批交接：[批次 21 收尾与详情各标签对齐](customer-drawer-summary-handoff-r53-batch21c.md)；汇总：[r53 客户模块交接](customer-parity-handoff-r53-2026-10-21.md)。

## 0. 开工前

### 0.1 必读

1. `AGENTS.md` 列出的规则：`docs/design.md`、`docs/api.md`、`docs/environment.md`，以及 `docs/design-implementation-contracts.md`。读完告诉用户已读。
2. 本文件全部章节，以及上面两份交接。
3. `docs/api.md` 的「Private mailboxes and explicit sharing」：本批 D 涉及邮件主题外显，必须遵守。

### 0.2 硬性约束

- 代码中**不写注释**。
- **不提交 commit**（用户把仓库当本地使用）。
- 不改根 `.env`；不开四项开关：`MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED`。
- **访问原站（crm.xiaoman.cn）每次都要先问用户。** 原因：打开客户详情会自动写 `CreateAsyncTask`，每次整页加载会写 `USER_LANGUAGE`，点列表表头会写列设置。批次 21 的授权只对那一次有效，不延续。
- 共享视觉只在 `packages/ui` 扩展，页面不写临时颜色/尺寸覆盖。
- QA（3320/3012，合成数据）可写，**改过的值必须改回**；主预览（3200/3001）只切换与读回，不写入。
- 包管理用 `bun`，不要用 `npm`/`npx`（会报 `EBADDEVENGINES`）。

### 0.3 需要用户先决定（开工第一件事，用 AskUserQuestion 一次问完）

| 编号 | 问题 | 建议默认 | 影响 |
| --- | --- | --- | --- |
| Q1 | 操作历史时间是否改成原站格式 | 改：当年 `MM-DD HH:mm`，跨年 `YYYY-MM-DD HH:mm` | C1 |
| Q2 | 动态分组是否改成原站的“最近”分组 | 先取证再定（需访问原站，见 C2） | C2 |
| Q3 | 商机&交易是否去掉“商机 / 询盘”一节（原站只有销售订单与产品） | **不去掉**，保留本地功能，只调顺序与样式 | C3 |
| Q4 | 抽屉表头资料区（约 186px）是否改为可折叠 | 改：默认展开，可收起，记住选择 | C4 |
| Q5 | 是否清理 `apps/app` 下旧构建目录（当前 311 个 `.next-*`，合计约 26 GB） | 清理：列清单经用户确认后删除 | B |
| Q6 | 本批是否做列表“最近动态”列 | 做 | D |

用户未答复的题按“不做”处理，不得自行按默认实施。

## 1. 当前运行基线

| 环境 | 端口 | 构建目录 | BUILD_ID |
| --- | --- | --- | --- |
| 主预览 | 3200 / API 3001 | `.next-customer-edit-r53-batch21-r3` | `D4E41dp_syh6X_U1xvKP-` |
| QA | 3320 / API 3012 | `.next-customer-edit-r53-batch21-qa-r6` | `foQY0KYiZ5q1VR4PYtEkC` |

- 根 `.env` SHA256 前缀 `d346d65f36ba6efc`。
- 主库 `crm_ingcho_preview_view_86b1264bc6b281e0`（端口 55440）；QA 库 `crm_nonempty_20261019_b7a50190b4c64a2ba02fac189b510036`（端口 55441）。
- 主库业务摘要（批次 21 r3 切换时）：companies 27 / `45a8825bfafd37d12337995bedcc02fd`，contacts 25 / `e5b60ed0…`，messages 1063 / `b9892696…`，mailboxes 1 / `3f08963b…`，migrations 174。

## 2. 批次 A：主库客户数据变化来源（只读）

背景：批次 20 切换（2026-10-21 06:40 UTC 左右）时 companies 摘要为 `a2d2cb6a4b1c6418fa80c6f6679dcfd9`，批次 21 r1 切换（07:49 UTC）前已变为 `45a8825b…`，数量仍 27。我们的脚本未写主库。

步骤（全部 `BEGIN READ ONLY`）：

1. 用 `.scratch/r53-batch21/db.mjs` 的 `query(main, sql, 55440)`，查 `company` 中 `"updatedAt"` 在 2026-10-21 06:30–07:50 UTC 的行：id、name、updatedAt、ownerId、customerStarRating、customerStageId、businessTypeId、customerType。
2. 查同时间段的客户操作历史/审计表（在 `packages/db/prisma/schema.prisma` 中找 customer history / audit 相关模型，例如记录 `COMPANY_EDIT` 的表），取操作者、字段、前后值。
3. 输出结论：哪个用户、哪个界面动作、改了什么。**不回滚、不修改**，只报告给用户。

验收：交接写明结论与查询语句；若查不到来源，写明查过的表与时间窗。

## 3. 批次 B：清理旧构建目录（需 Q5 同意）

1. 列出 `apps/app/.next-*`（注意 `ls` 要加 `-a`，否则看不到点开头目录）及各自大小。
2. 建“必须保留”清单：
   - 当前主预览与上一版：`.next-customer-edit-r53-batch21-r3`、`-r2`。
   - 当前 QA 与上一版：`-qa-r6`、`-qa-r5`。
   - 被任何运行配置引用的目录：搜索 `.scratch/ingcho-local-runtime.json`、`.scratch/customer-nonempty-20261019/profile.json`、`.scratch/customer-nonempty-20261019/processes.json`、各预览 `manifest.json`、`.pi-runtime/**` 中的 `appBuildDir` / `buildDirectory` / `APP_BUILD_DIR`。
   - 当前正在运行进程的 `APP_BUILD_DIR`（用 PowerShell `Get-CimInstance Win32_Process` 读命令行）。
3. 把待删清单（目录名、大小、最后修改时间、合计）发给用户确认。**确认后**再删；删前再次核对没有进程在用。
4. 不碰 `.next`（默认目录）和非 `.next-` 前缀的东西。

验收：删除前后清单与磁盘释放量写入交接；主预览与 QA 删除后仍健康（30 秒健康检查各 30/0）。

## 4. 批次 C：详情小结构对齐

### C1 操作历史时间格式（Q1）

- 文件：`apps/app/components/crm/customer-operation-history.tsx` 第 148 行附近 `toLocaleString(...)`。
- 规则：与当前年份相同 → `MM-DD HH:mm`；不同 → `YYYY-MM-DD HH:mm`；24 小时制；用浏览器时区（与现有行为一致）。抽成纯函数放 `apps/app/lib/`，写单元测试（同年、跨年、午夜、个位数月日补零）。
- 跨年规则是本地决定（原站只观察到同年样例），交接中标注。

### C2 动态分组“最近”（Q2，需取证）

- 原站动态列表分组标题为「最近(2)」（截图 `.scratch/r53-batch21/source/dynamic-1408.png`），但“最近”的范围与其后分组未知。
- **先问用户是否允许再访问原站**；允许时用 bsk（`C:/Users/Chen/.local/bin/bsk.exe`，参考 `.scratch/r53-batch21/src-tab.sh`、`src-eval.mjs`）打开**同一个**客户（`company_id=105012710862232`），滚动动态列表，记录全部分组标题与每组时间范围；只滚动和读取，不点任何条目。结束 `bsk session stop`。
- 拿到规则后再改：分组在 API `apps/api/src/activities/customer-timeline-page.ts`（`year` / `yearCounts`）与前端 `apps/app/components/crm/timeline/customer-timeline.tsx`（`summary.years`）。分组键改为通用 `groups: { key, label, count }`，保留分页与计数一致性；补 API 单元测试。
- 不允许访问原站或规则仍不明时：本项不做，交接写明原因。

### C3 商机&交易分节（Q3）

- 文件：`apps/app/components/crm/customer-business.tsx`（「商机 / 询盘」为 `<details>`，第 56 行）。
- 按 Q3 默认：保留该节；顺序调整为 销售订单 → 订单产品 → 商机 / 询盘，与原站“订单在前、产品其后”一致；标题样式已在批次 21 处理（`customer-record-panel.css` 业务页规则）。
- 若用户选择去掉：只在客户详情的商机&交易标签隐藏该节，不删组件、不改 API；询盘入口仍可从其他位置进入（先确认存在入口，否则不隐藏并回报用户）。

### C4 抽屉表头资料区可折叠（Q4）

- 文件：`apps/app/components/detail-sheet.tsx`（`DetailSheetHeader` 的 `summary` 插槽，`data-slot="customer-drawer-summary"`）。
- 加一个收起/展开按钮（图标按钮，有可访问名称“收起资料”/“展开资料”，`aria-expanded`），收起时整个资料区隐藏。
- 记忆选择：`localStorage`（读写都 try/catch，失败时默认展开）。键名例如 `crm.customerDrawerSummary`。
- 完整详情页不受影响。

C 批验收：QA 上 1408×800 与 390 宽截图；C4 折叠后标签栏上移、刷新后保持；键盘可操作；无横向溢出；控制台 0 错误。

## 5. 批次 D：列表“最近动态”列（Q6）

### 5.1 原站依据

S1 客户列表截图（`.scratch/okki-parity-diff/source-20261015/customer-list.png`）与测量（`customer-list-measure-table.json` 的 `dynamic`）：列宽 160，内容为“类型图标 + 最近一条动态的主题”，如 `✉ Re: 25/36740 赖…`、`➤ Re: Mexico Marke…`，单行截断。图标：收到邮件为蓝色信封、发出邮件为绿色纸飞机（`#4FBFD3` 等，见测量 html 片段）。原站列序中位于「邮箱」之后、「客户分组」之前。

### 5.2 API

- 在 `companies.list` 的行上新增 `latestActivity: { kind: "mail-in" | "mail-out" | "note" | "meeting" | "task" | "other"; text: string; at: string } | null`。
- 来源：该公司最近的 `Activity`（按 `occurredAt ?? createdAt` 降序）。邮件类取**当前读者可见**的最新一封邮件主题（无主题时用摘要前 80 字），方向决定 `mail-in` / `mail-out`；跟进记录取正文纯文本前 80 字。
- **权限是硬要求**：邮件主题/摘要必须经 `@crm/db/mail-access` 的可见性规则过滤（`docs/api.md`：不能先授权线程再返回全部消息；管理员没有邮箱读取旁路）。读者看不见的邮件活动要跳过，取下一条可见活动；都不可见则为 `null`。同时遵守 `customerActivitySettings.nonFollowerMail`（关闭时只算负责人/跟进人持有的邮件；公海客户不显示邮件动态）。
- 性能：一次列表请求只做固定次数的查询（按当页公司 id 批量取最近若干条候选，再在内存中按可见性挑选），**不允许每行一次查询**。页大小上限内（≤100 行）验证。
- 不新增数据库迁移；如确需索引先回报用户。
- 改 router 输出后运行 `bun run --filter=api trpc:generate`，保留生成的 `src/generated/server.ts`。
- 测试（`apps/api/test/`）：
  - 单元：活动挑选与文本截断规则（纯函数）。
  - 集成（`*.integration.spec.ts`，runner 自有库）：可见邮件显示主题；他人私有邮件不泄露（返回下一条可见或 `null`）；`nonFollowerMail` 关闭时的行为；公海客户无邮件动态；无活动为 `null`。

### 5.3 前端

- `apps/app/app/(app)/[slug]/companies/companies-table.tsx`：新增列 `latestActivity`，标题“最近动态”，宽 160，单行截断，`title` 显示全文；图标用 `packages/ui` 现有图标组件（无合适的就在 `packages/ui` 增加一个小组件，颜色用 token，不在页面写颜色）。
- 默认列序：`followed, name, primaryContact, primaryContactEmail, latestActivity, groups, owner, customerStarRating, customerStage, tags, lastContactAt, createdAt`。已保存列偏好的用户不受影响（新列按现有偏好逻辑处理：未出现在保存顺序里的新列追加或隐藏，先读 `use-customer-list-preference` 的现有规则再定，交接写明）。
- 现有 `lastActivity`（相对时间）列保持默认隐藏，不删除。
- 不可排序（原站该列无排序图标）。

### 5.4 验收

- QA：至少覆盖收到邮件、发出邮件、跟进记录、无动态四种行；客户「R53-B5 时间轴验收」（id `r53-b5-timeline`）有 16 封邮件与 79 条跟进，可用。
- 权限：在 QA 用第二个成员（若无则在 QA 合成库建一个临时成员，结束后删除）验证看不到他人私有邮件主题。
- 1408×590 下与 S1 对照截图：列位置、宽度、图标、截断。
- 列表请求耗时与改动前对比（同页大小），记录在交接。

## 6. 通用流程与已知坑

### 6.1 构建与切换

脚本都在 `.scratch/r53-batch21/`，复制到 `.scratch/r53-batch22/` 后改名：

- QA 构建：复制 `build-qa6.mjs`，改构建目录为 `.next-customer-r53-batch22-qa-r1`（递增）、输出目录 `aicrm-r53-batch22`。
- QA 切换：`node prepare-qa.mjs <构建目录>`，再 `node start-qa.mjs > 日志 2>&1 < /dev/null`（**必须重定向并断开 stdin**，否则会挂住），然后轮询 `3012/health` 与 `3320/sign-in` 均 200。
- 主预览构建：复制 `build-main3.mjs`，改构建目录 `.next-customer-r53-batch22-r1`。
- 主预览切换：复制 `switch-main3.mjs`，把断言的旧目录改为当时实际运行的目录（开工时为 `.next-customer-edit-r53-batch21-r3`），把 `main-r3` 改为新输出子目录，**先 `mkdir -p` 该输出子目录**（缺目录会在停进程前失败）。切换脚本会同时重启 API（改了 API 必须走这一步）。
- 构建结果以 receipt JSON 为准；**不要用 `| tail`/`| grep` 判断成败**，管道会吞掉失败（批次 21 r5 曾因此误判成功）。

### 6.2 浏览器验证

- 会话库：`.scratch/r53-batch7/lib.mjs`（QA cookie 见 `.scratch/r53-batch21/verify-*.mjs`）；截图落在 `.scratch/r53-batch7/local/`。
- 点表格行打开抽屉时用 `locator.dispatchEvent("click")`：窄屏下吸顶表头会拦截普通点击。
- 主预览没有现成登录会话，只做健康检查、页面 BUILD_ID 与业务摘要读回。

### 6.3 检查

- `packages/ui`：`bun run check-types`；`apps/app`：`bun run check-types`；`apps/api`：`bunx tsc --noEmit`。
- 改动文件跑 `bunx biome check`。`detail-sheet.tsx`、`record-parts.tsx` 原本就有格式不合规的长行，不要整体重排，只保证新代码合规。
- 相关测试：`apps/app` 用 `bun test <文件>`；`apps/api` 按 `docs/api.md` 的单元/集成命名规则。

## 7. 交付

- 每批写交接：`docs/plan/customer-...-handoff-r53-batch22{a,b,c,d}.md`，在 `docs/plan/customer-detail-parity-current.md` 顶部加指针行。
- 交接内容：用户决定、原站依据（是否新访问、访问范围）、修改文件、测试命令与结果（通过/失败数）、QA 与主预览构建目录和 BUILD_ID、验收表、主预览四项开关/业务摘要/`.env` 哈希、未做项与原因。
- 向用户汇报时用中文，说清楚做了什么、怎么验证的、还剩什么。

## 8. 本批不做（留作后续，需单独计划）

| 项 | 原因 |
| --- | --- |
| 评分（原站数字评分） | 无数据来源，需先定评分规则 |
| 高级筛选、缺契约字段 | 接口与字段规则未定 |
| 关联业务数据、详情内日程与快捷文本 | 范围大，单独一批 |
| 跟进人多人编辑权限与原站核对 | 需原站取证 |
| 动态的「AI 聊天旅程 / AI 谈单卡点」 | 依赖暂缓的 AI 功能 |
| 真实 AI 生成验收 | 等模型额度 |
| 真实发信、退信、打开、回复、第二邮箱全链路 | 四项开关保持关闭，需用户单独授权 |
| Ubuntu 发布 | 用户决定暂时只在本地 |
