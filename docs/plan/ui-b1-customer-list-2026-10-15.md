# UI-B1 客户列表对齐原站（2026-10-15）

UI-A 之后，用户确认按建议继续缩小客户列表页与原站的差距：左侧面板内容、表格、标题行样式、分页（原差异编号 1、2、5、6）。顶部栏、收藏菜单、补缺模块、AI 客群横幅仍暂缓。

## 原站取证（2026-10-15，用户授权访问）

用户在本轮明确授权访问原站。浏览器窗口 1424×775，CSS 视口 1408×590，DPR 1，与 UI-A 基线一致。证据目录 `.scratch/okki-parity-diff/source-20261015/`：

| 文件 | 内容 |
| --- | --- |
| `customer-list.png`、`customer-list-observe.json` | 客户列表首屏与控件树 |
| `customer-list-measure.json`、`customer-list-measure-table.json` | 尺寸与计算样式（只读 DOM） |
| `customer-list-scrolled.png` | 本地横向滚动后的右侧列（客户星级、阶段、标签、评分、最近联系时间） |
| `row-actions-menu.png` | 行操作 ⋮ 菜单 |
| `rail-customer-hover.png`、`rail-customer-hover-observe.json` | 主菜单「客户」悬停子菜单 |

写入核对：两次整页打开各触发一次已知的 `USER_LANGUAGE` 同值保存（见记忆 okki-source-hidden-writes）；其余非 GET 请求只有 sensorsdata 与阿里云日志埋点。没有点击排序、列设置，没有打开客户详情，没有执行任何菜单项。页面与 `source-stable/customer-list.png` 相比无变化。

## 原站规格（实测）

**主菜单「客户」**：悬停弹出深色子菜单，项为 客户列表 / 公海客户 / 建档建议（带数量）/ 客户查重 / 客户设置。约 160px 宽，每项约 40px。

**标题行**（y=70）：「客户列表」→「我的客户 / 团队客户」分段切换，高 32、左右内边距 15、圆角 4；选中项底色 `#004FD9`、白字，未选中项白底、灰边、深字 → 右侧图标按钮 →「新建客户」主按钮带下拉（主色 `#0A6AFF`）。

**左侧面板**（x=88，宽约 239）：

- 页签「客群 / AI 客群」（AI 客群不做）
- 「客群列表 ?」标题行，右侧齿轮
- 列表项高 40、字号 14、左内边距 28、圆角 4；选中项底色 `#F0F8FF`、字色 `#0A6AFF`；数量右对齐、弱化色
- 实际项：全部客户 22、我的关注 4、若干保存的客群、按人员的客群，以及维度分组（分组、近7天联系客户 → 7天内移入公海客户、客户阶段、国家地区（洲）），均带数量

**表格工具行**（y=222）：「全部客户」（粗体）+「22 个客户」→ 搜索字段下拉（124×30，默认「公司名称」）+ 搜索框 → 漏斗 → 齿轮。

**表格**：

- 表头行 y=258、高 50、底色 `#FAFAFA`，字号 14、粗体、字色 `#2A2A2A`
- 数据行高 40，字号 14，字色 `#1E2126`；公司名称粗体
- 默认列（各约 160px，横向滚动）：勾选 → 关注 → 公司名称 → 主要联系人 → 邮箱 → 最近动态 → 客户分组 → 跟进人 → 客户星级 → 客户阶段 → 客户标签 → 评分 → 最近联系时间 → 创建时间；**操作列固定在最右**
- 关注列无表头文字；只有已关注的行显示红色实心心形，未关注的行为空
- 客户星级：5 颗 16px 星，整组 96px 宽；未评为灰色，已评为橙色
- 最近动态：邮件图标 + 最近一封邮件主题

**行操作 ⋮ 菜单**（13 项，3 组）：写邮件 / 写跟进 / 写营销邮件 / 新建日程 | 移动至分组 / 合并客户 / 转移给 / 共享客户 / 重新分配 / 取消跟进 / 移除跟进人 | 变更公海分组 / 移入公海。

**分页**（右对齐，y≈532）：「共22条」（字色 `#666`）→ 上一页 → 页码（28×32，当前页底色 `#F0F8FF`、圆角 2）→ 下一页 →「20 条/页」下拉（70×30）→「跳至 [ ] 页」。

## 本地现状（UI-A 之后）

依据 `.scratch/okki-parity-diff/local-1424/batch2-owned-r11-customer-list.png`：

- 左侧面板上方是 8 个模块入口（客户/联系人/询盘/客户查重/建档建议/跟进任务/客户导出/客户设置），由 `apps/app/components/crm/customer-workspace.tsx` 的 `CustomerModuleNav` 渲染，客户、联系人、询盘三个列表共用；下方是维度分面。
- 标题行：「我的客户 / 团队客户 / 我的关注」灰色分段；右侧「更多 / 公海客户 / 查重 / 新建客户」。
- 保存的客群只能在「更多 → 我的客群」对话框里选（`customer-segments.tsx`，URL 参数 `segment`）。
- 表格：数据行约 49px；关注列每行显示文字按钮「关注」；星级列是 5 个大星形按钮；没有操作列；列顺序为 关注/名称/客户星级/主要联系人/邮箱/客户分组/客户分类/进行中阶段/负责人/联系人/进行中询盘/最近联系。
- 分页：`packages/ui` 的 `TablePagination` 只有「显示 1–12，共 12 条」和上一页/下一页。API `listInput` 的 `pageSize` 上限 100，默认 25。

## 决定

1. **模块入口移到主菜单「客户」的子菜单**，与原站一致。子菜单项依次为：客户列表、公海客户、建档建议、客户查重、客户设置，后面再加本地独有的跟进任务、客户导出；每项沿用当前权限判断。左侧面板不再显示模块入口（客户、联系人、询盘三页都去掉，联系人和询盘本来就有自己的主菜单项）。标题行的「公海客户」「查重」按钮移除，因为子菜单里已有。
2. **客户列表左侧面板改为「客群列表 + 维度分面」**：上方是全部客户、我的关注、用户保存的客群；标题行齿轮打开现有的客群管理对话框；下方保留现有分面，行为不变。「我的关注」从标题行分段切换移到左侧列表，标题行分段只剩「我的客户 / 团队客户」。联系人和询盘页只保留分面。
3. **表格**：表头 50px、底色和粗体按原站；数据行 40px；名称粗体；默认列顺序改为 关注 → 名称 → 主要联系人 → 邮箱 → 最近联系 → 客户分组 → 负责人 → 客户星级，其余保持现有默认显隐；操作列固定最右。关注列改为心形图标；星级改成紧凑尺寸。
4. **行操作 ⋮**：只放本地已有的操作，并沿用其权限与确认对话框，按原站分组和顺序排列。本地没有的项不做、不放占位。
5. **标题行样式**：分段切换选中项用主色深色填充、白字；在 `packages/ui` 加变体。
6. **分页**：在 `packages/ui` 给 `TablePagination` 加「页码」变体（总数、上一页/下一页、页码含省略、每页条数 20/50/100、跳至）；客户列表默认每页 20 条，页码和每页条数走现有 URL 参数。

**有意不同**（记录即可）：

- 「新建客户」不做胶囊圆角，按 `docs/design.md` 的圆角刻度。
- 「最近动态」需要列表接口返回最近邮件主题，本轮不改 API，继续用「最近联系」相对时间代替。
- 保存的客群如果没有现成的数量，就不显示数量。
- 用户已保存过列顺序的，以其保存为准，新默认顺序只对没有保存的视图生效。

## 任务说明（可直接粘贴给 agent）

```
任务：按 docs/plan/ui-b1-customer-list-2026-10-15.md 的「决定」1–6，完成客户列表 UI-B1 对齐。
本地预览 http://127.0.0.1:3200/okki-test。

开工前先读：AGENTS.md、docs/design.md、docs/plan/ui-b1-customer-list-2026-10-15.md（原站规格与决定）、
docs/plan/ui-a-completion-2026-10-15.md（上一批做法、独立测试库与证据脚本）。
原站对照只用 .scratch/okki-parity-diff/source-20261015/ 下的截图、控件树和测量 JSON。

一、范围
1. 主菜单「客户」子菜单（apps/app/components/app-icon-rail.tsx）
   - 悬停、点击、键盘都能打开；项为 客户列表、公海客户、建档建议、客户查重、客户设置、跟进任务、客户导出，
     每项沿用 apps/app/components/crm/customer-workspace.tsx 里现有的权限判断。
   - 移动端侧栏抽屉里同样能到达这些入口（可用嵌套列表）。
   - 从 CustomerWorkspace 去掉 CustomerModuleNav（客户、联系人、询盘三页）；去掉客户列表标题行的
     「公海客户」「查重」按钮。packages/ui 里不再使用的组件一并删除。
2. 客户列表左侧面板
   - 上方新增「客群列表」：全部客户、我的关注、用户保存的客群（companies.segments）；选中样式按原站
     （项高 40、选中浅蓝底、主色字）；点击写现有 URL 参数（scope / segment），与表格同步。
   - 「客群列表」标题行右侧齿轮打开现有客群管理对话框（customer-segments.tsx 的保存/编辑/删除逻辑原样复用）；
     「更多」菜单里的「我的客群」随之移除。
   - 下方保留现有分面，行为不变。联系人、询盘页只保留分面。
   - 标题行分段切换只剩「我的客户 / 团队客户」；处于「我的关注」时点分段切换会切到对应范围。
3. 客户列表表格（apps/app/app/(app)/[slug]/companies/companies-table.tsx 与 packages/ui 的 data-table）
   - 表头行 50px、底色与粗体按原站；数据行 40px（有数据时实测）；名称粗体。
   - 默认列顺序：关注 → 名称 → 主要联系人 → 邮箱 → 最近联系 → 客户分组 → 负责人 → 客户星级，其余列默认显隐不变。
     已保存的列偏好不迁移、不覆盖。
   - 关注列：无表头文字；已关注显示实心心形；未关注不显示文字，只在行悬停或键盘聚焦时显示可点的空心心形；
     aria-label 三语。点击行为与现在的 CustomerFollowButton 相同。
   - 客户星级：紧凑尺寸，接近原站 16px 一颗、整组约 96px；编辑行为与现在的 CustomerStarEditor 相同。
   - 操作列：固定在最右，每行一个 ⋮。菜单只放本地已有的操作，按原站分组和顺序：
     写邮件、写跟进 | 移动至分组、转移给、关注/取消关注 | 移入公海 等。
     每项沿用现有组件的权限判断、确认对话框和缓存刷新（customer-compose-button、customer-bulk-follow-up、
     customer-group-move、customer-owner-transfer、customer-pool-release 等，以实际存在为准）。
     不新增后端操作；原站有而本地没有的项不放，在交接里列出。
4. 标题行样式：在 packages/ui 给分段切换加变体，选中项主色深色填充、白字，未选中白底边框。
5. 分页：在 packages/ui 的 TablePagination 加「页码」变体，含 共 N 条、上一页、页码（含省略）、下一页、
   每页 20/50/100、跳至第几页；三语文案。客户列表使用该变体，默认每页 20 条；page / pageSize 走现有 URL 参数；
   改每页条数回到第 1 页。

二、不做
顶部栏；收藏菜单与补缺模块；AI 客群页签与横幅；「最近动态」邮件主题列（需要改 API）；客群数量的新接口；
任何 API、数据库迁移、环境变量改动。

三、约束（必须遵守）
- 不加代码注释；不做 git commit。
- 样式只在 packages/ui 改；不用 className 覆盖组件样式；圆角、颜色、间距只用现有刻度和 token，
  需要新 token 或变体就在 packages/ui 加。
- 文案覆盖 zh / zh-Hant / en；繁体用 apps/app/lib/traditional-ui-text.ts；不转换业务数据。
- 不访问 crm.xiaoman.cn；只用上面列出的原站证据。
- 不改根 .env；Windows 预览的发信、发送队列、自动同步、后台 Agent 保持关闭。只发布 Windows 本机预览，
  不发布 Ubuntu ingcho / pangoo。
- 新构建放到新的 APP_BUILD_DIR（.next-<名称>），当前构建保留作为回滚点。
- 证据只新增不覆盖，存到 .scratch/okki-parity-diff/ui-b1/<运行标识>/。

四、验收（缺一项不算完成）
1. 单元/组件测试通过，新增测试覆盖：子菜单各项的权限显示；客群列表点击后 URL 与表格同步、齿轮对话框可用；
   行操作菜单各项的权限显示与原来一致；分页的页码、每页条数、跳至与 URL 同步。
2. 新 APP_BUILD_DIR 独立构建并切换预览，写明新旧构建目录名。
3. 有数据验收：按 UI-A 的做法另建独立测试库和虚构样本（不进预览库），记录建立与清理证据。
   在 1408×590 下截客户列表，与 source-20261015/customer-list.png 并排对照；测量 JSON 记录：
   表头行 y 与高度（目标 50±2）、数据行高（目标 40±2）、左侧客群项高（目标 40±2）、分页各元素是否存在。
4. 截图：子菜单展开、⋮ 菜单展开、繁体、英文、窗口宽 1024、宽 390（含移动端抽屉里的客户子菜单）。
5. 联系人、询盘列表各截一张，确认去掉模块入口后没有布局破损。
6. 更新本文件，在末尾追加「完成记录」：状态、证据路径、构建目录、未实现的原站行操作清单。

交回时列出：改了哪些文件、测试命令和结果、构建目录名、全部证据文件路径、实测数值。
```


## 完成记录（2026-10-15）

状态：决定 1–6 已实现并交付 Windows 本机预览。独立测试库及专用测试服务已清理。未发布 Ubuntu，未访问原站，未创建 Git 提交，未改 API、数据库迁移、环境变量或根 `.env`。

### 预览与回退

- 入口：http://127.0.0.1:3200/okki-test/companies。
- 最终发布构建：`.next-ui-b1-r2-20261015`；BUILD_ID：`icvmxWDyEOKLkm_1x8Hvt`。
- 实际开工时的预览与保留回退点：`.next-fields-transfer-r2-20261015`。UI-A 交接中的当时构建名称是历史记录；本次选择回执同时记录了两份运行配置的原值。
- 专用验收构建：`.next-ui-b1-qa-r5-20261015`。此前调试构建均保留，最终发布依据 r5 验收与 r2 发布回执。
- 构建前后及发布后核对 778 个前端/共享源文件摘要一致。预览连续 30.208 秒健康检查 210 次、0 失败，三端进程未重启，页面 BUILD_ID 匹配。
- `.env` SHA256 不变：`d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`。Windows 发信、发送队列、自动同步、后台 Agent 四项保持关闭。

### 实现与测量

- 桌面客户主菜单支持悬停、点击和键盘打开；键盘进入首项，移动端抽屉提供同样的权限过滤入口。移除了三种列表侧栏里的旧模块入口。
- 客群列表使用现有 `scope` / `segment` 参数与查询；齿轮复用原客群管理对话框，固定文案支持三语，保存的业务名称保持原文。
- 表格新默认顺序已生效，已保存顺序仍优先；操作列在横向滚动后保持固定。关注改为心形，未关注时在悬停或键盘聚焦时显示；星级复用原编辑逻辑。
- 标题范围切换使用共享 filled 变体；页码分页包含总数、前后页、页码、省略、20/50/100 条和跳页，改变每页条数回到第一页。
- 390px 侧栏限制高度并支持内部滚动，表格与分页可见；客群列表自身也支持滚动。

最终有数据验收采用 1408×590 CSS 视口、DPR 1：

| 项目 | 实测 |
| --- | --- |
| 表头 y / 高度 | 173 / 50px |
| 表头底色 / 字重 | rgb(250,250,250) / 700 |
| 20 条数据行高度 | 每行 40px |
| 左侧客群项高度 | 每项 40px |
| 星级单颗 / 整组 | 16 / 96px |
| 分页 y / 高度 | 534 / 32px |
| 页面宽度 | 1408px，无页面横向溢出 |

原站表头 y=258；本地 y=173，原站 AI 横幅和顶部区域仍按约定暂缓。并排截图按完整视口保留这一差异。最近联系相对时间、新建按钮圆角、没有现成数量的客群不显示数量等有意不同继续保留。

### 测试与证据

- 单元/组件命令：`bun test test/customer-list-b1.spec.tsx test/i18n.spec.ts test/customer-selection.spec.ts test/workspace-label.spec.ts test/customer-export-request.spec.ts test/customer-owner-pending.spec.ts`（在 `apps/app` 运行）：21 通过，0 失败。新增测试覆盖主菜单权限组合、客群渲染、URL 参数解析、分页端点/省略及繁体固定文案。
- `bunx tsc --noEmit --project apps/app/tsconfig.json` 通过；两套最终 Next 独立构建的编译和类型检查通过。27 个变更产品文件格式检查通过。
- 浏览器命令：`node .scratch/ui-b1-browser.mjs qa-final-r5`：18 项检查通过。包含客群保存与 URL/表格/刷新同步、行菜单权限与既有对话框、分页页码/跳至/每页条数/刷新同步、列顺序持久化、操作列固定、主菜单悬停与键盘、三语、1024/390、移动端抽屉、联系人与询盘布局。发布后的 3200 另外核对点击打开主菜单、默认 20 条、无虚构样本。
- Browser plugin not available，使用 Playwright 与本机 Chrome；浏览器请求仅允许 localhost/127.0.0.1。最终页面身份、非空、无框架覆盖层、控制台和页面错误检查通过。
- 只读角色验收时，Next 日志仍有一条 TanStack pending-query 脱敏拒绝（`Error: redacted`）；UI-A 专用日志已有同类记录，当前页面和浏览器控制台均无错误，该既有预取现象本轮未改。
- 独立库：`crm_ui_b1_test_604890638a1142398710bf5aff783c82`，端口 55441；42 个虚构客户、42 个虚构联系人、0 邮箱，邮箱后缀均为 example.invalid。仅在独立库添加验收客群、关注状态与公海配置；样本未进入 3200 预览库。
- 已核验专用 3012/3320 服务进程身份后停止，两个端口均关闭；独立库删除后查存在数量为 0，私有会话文件已删除。复跑必须新建专用库和新的 profile/证据名称，不能复用已删除的旧库。

证据根目录：`F:/AIcrm/.scratch/okki-parity-diff/ui-b1/run-20261015-r1/`。

关键入口：`qa-final-r5-result.json`、`final-r2-unit.log`、`next-ui-b1-r2-20261015-build.json`、`final-health.json`、`preview-3200.json`、`isolated-seed.json`、`isolated-stop.json`、`isolated-cleanup.json`、`source-local-comparison.png`。三语、菜单展开、1024/390、移动抽屉、联系人、询盘及只读角色截图均以 `qa-final-r5-` 为前缀。

全部证据文件的绝对路径和变更文件清单见该目录 `evidence-index.md`。失败的调试轮次保留，验收以 `qa-final-r5-result.json` 为准。

### 原站行操作接入边界

已接入：写邮件（沿用可发信邮箱与邮件创建权限，无能力时隐藏）、写跟进、移动至分组、转移给、重新分配、关注/取消关注、移入公海。复用原组件权限、请求锁、确认对话框和缓存刷新。验收环境无邮箱，因此写邮件按既有规则隐藏，未进行实际发送。

本轮未接入原站行菜单项：写营销邮件、新建日程、合并客户、共享客户、取消跟进、移除跟进人、变更公海分组。没有添加占位项。

### 变更文件

- `apps/app/components/app-icon-rail.tsx`
- `apps/app/components/crm/customer-workspace.tsx`
- `apps/app/components/crm/customer-follow-button.tsx`
- `apps/app/components/crm/customer-star-editor.tsx`
- `apps/app/components/crm/customer-row-actions.tsx`
- `apps/app/components/crm/record-sheet/customer-pool-release.tsx`
- `apps/app/components/data-table/list-search-params.ts`
- `apps/app/components/data-table/use-table-query.ts`
- `apps/app/components/data-table/localized-data-table.tsx`
- `apps/app/lib/customer-navigation.ts`
- `apps/app/lib/traditional-ui-text.ts`
- `apps/app/test/customer-list-b1.spec.tsx`
- `apps/app/app/(app)/[slug]/companies/companies-search-params.ts`
- `apps/app/app/(app)/[slug]/companies/companies-table.tsx`
- `apps/app/app/(app)/[slug]/companies/customer-segments.tsx`
- `apps/app/app/(app)/[slug]/companies/page.tsx`
- `packages/ui/src/lib/table-query.ts`
- `packages/ui/src/styles/globals.css`
- `packages/ui/src/components/workspace-rail-menu.tsx`
- `packages/ui/src/components/customer-row-menu.tsx`
- `packages/ui/src/components/customer-follow-toggle.tsx`
- `packages/ui/src/components/customer-segment-list.tsx`
- `packages/ui/src/components/customer-workspace.tsx`
- `packages/ui/src/components/data-table.tsx`
- `packages/ui/src/components/table-pagination.tsx`
- `packages/ui/src/components/tabs.tsx`
- `packages/ui/src/components/star-rating.tsx`
