# 主导航对齐原站开发计划（2026-10-17）

> 2026-10-17 追加执行：用户要求把 `/companies/settings` 的四个页签接进企业管理子菜单，已增加 `?tab=` 深链并显示这些项；第 4.4 节「不显示」的描述以 [收尾文档](menu-alignment-closeout-2026-10-17.md) 为准。

交给执行 agent 的单批计划。只改本地 Windows 工作副本的前端导航；不发布 Ubuntu，不启动 Agent，不启用发信/队列/同步/后台 Agent，不改 API、schema、迁移或环境变量。开始前先读 [AGENTS.md](../../AGENTS.md)、[design.md](../design.md)、[本地阶段交接](handoff-local-2026-10-17.md)，并告知用户已读。

## 1. 用户已定的决定（2026-10-17）

| 项 | 决定 |
| --- | --- |
| 一级菜单 | 按原站名称和顺序；本地没有的模块不显示 |
| 客户子菜单 | 与原站一致：客户列表 / 公海客户 / 建档建议 / 客户查重 / 客户设置 |
| 联系人 | 从一级菜单去掉；`/contacts` 页面、客户详情内联系人、快速切换器入口保留 |
| 交易 | 子菜单按原站顺序，只显示本地有对应页面的项；另按用户决定补入「商机」→ `/deals`（见 4.3） |
| 客户导出 | 移到 企业管理 → 数据管理 → 客户导出 |
| 跟进任务 | 移出导航，由工作台任务卡片进入（已有链接，见第 2 节） |
| 常用 / 沟通 / OKKI Leads / 团队数据 / 协同 | 不显示（design.md：没有本地对应的不放空按钮），写进差异清单 |

不在本批范围：M-B「常用」收藏组、M-C 补缺模块、工作台页面结构、页面路由改名、询盘模块整体改名为商机。

## 2. 现状与证据

**原站一级菜单**（`.scratch/okki-parity-diff/source-20261015/rail-customer-hover-observe.json`；`.scratch/okki-parity-diff/source-routes.json` 只覆盖客户/邮件前 5 个锚点，不能单独证明整条导航）：常用 → 工作台 `/dashboard` → 邮件 → 沟通 → 客户 → OKKI Leads → 交易 → 团队数据 → 协同 → 企业管理。客户、OKKI Leads、交易、团队数据、协同、企业管理是悬停展开的按钮（先 hover 再 click）。

**原站客户悬停菜单**（截图 `.scratch/okki-parity-diff/source-20261015/rail-customer-hover.png`）：客户列表 / 公海客户 / 建档建议 (数量) / 客户查重 / 客户设置。

**原站企业管理面板**（`.scratch/okki-parity-diff/source-detail/manifest-enterprise.json`，按原顺序）：角色权限、数据权限查询、自定义字段、字段显示、线索设置、客户设置、来源设置、判重设置、产品设置、销售订单设置、汇率设置、费用设置、营销设置、任务设置、数据管理（展开组，只有「客户导出」）。

**原站交易面板**（已从旧抓取补齐，见第 3 节）：产品 / 阿里商品 / 销售订单 / Alibaba.com Pay，16 份独立抓取顺序一致。`five-page-reconciliation-2026-10-15.md` 记录「商机与交易对应本地询盘」，但该面板里没有「商机」项；已抓取的原站导航里也没有「商机」入口。

**本地**：

- 一级菜单：`apps/app/components/app-icon-rail.tsx` 的 `ITEMS`：工作台 / 邮件 / 客户 / 联系人 / 询盘 / 产品 / 设置。只有「客户」挂 `WorkspaceRailMenu` 子菜单；移动端在同文件的 `Sheet` 里平铺。
- 客户子菜单：`apps/app/lib/customer-navigation.ts`（含权限过滤），测试 `apps/app/test/customer-list-b1.spec.tsx` 固定了 7 项顺序。
- 子菜单组件：`packages/ui/src/components/workspace-rail-menu.tsx`（`WorkspaceRailMenu`、`WorkspaceRailMenuLink`、`WorkspaceMobileNav`）。
- 文案：`apps/app/lib/i18n-core.ts` 的 `nav.*`；繁体由 `apps/app/lib/traditional-ui-text.ts` 映射；`apps/app/test/i18n.spec.ts` 校验 `nav.overview`/`nav.mailbox`。
- 设置：`/settings`（侧栏 `settings/settings-sidebar.tsx`）、`/companies/settings`（多个规则页签）、`/products/settings`。
- 已有入口：工作台 `workbench-follow-task-reminders.tsx` 链到 `/companies/tasks`，`workbench-mail-reply-task-reminders.tsx` 链到 `/companies/tasks?taskType=REPLY_EMAIL`；客户列表 `companies-table.tsx:1215` 链到 `/companies/export`。

## 3. 步骤 0：交易子菜单证据（已补证，不再阻塞）

按用户要求先查已有存档，已找到原站「交易」悬停面板，无需再访问原站或补截图：

- 证据文件（同一租户「OKKI 客户管理」，2026-10-08 与 2026-10-13 两次会话）：`.scratch/okki-orders-menu-mvsl.json`、`okki-orders-menu2-mvsl.json`、`okki-orders-list-mvsl.json`、`okki-orders-ready-mvsl.json`、`okki-orders-current-mvsl.json`、`okki-orders-editor-mvsl.json`、`okki-order-detail-mvsl.json`、`okki-order-detail-loaded-mvsl.json`、`okki-order-menu-ready-mvsl.json`、`okki-order-more-mvsl.json`、`okki-order-generate-menu-mvsl.json`、`okki-style-products-jocl.json`、`okki-style-new-menu-jocl.json`、`okki-template-new-menu-tkim.json`、`okki-template-trade-tkim.json`、`okki-products-loaded-aymi.txt`。
- 面板内容与顺序（16 份一致）：**产品 → 阿里商品 → 销售订单 → Alibaba.com Pay**。
- 边界：抓取时间早于本计划，若用户出示的原站当前截图与此不一致，以截图为准并改 4.3；不得据此访问原站复核。

原站每次整页导航都会写 `saveUserSetting(USER_LANGUAGE)`，所以本批不补抓原站，直接按第 4.3 节执行。

## 4. 改动

### 4.1 一级菜单

`app-icon-rail.tsx` 的 `ITEMS` 改成：

| 顺序 | 标签 (zh / zh-Hant / en) | 点击进入 | 子菜单 |
| --- | --- | --- | --- |
| 1 | 工作台 / 工作台 / Workbench | `/` | 无 |
| 2 | 邮件 / 郵件 / Mail | `/mail` | 无 |
| 3 | 客户 / 客戶 / Customers | `/companies` | 4.2 |
| 4 | 交易 / 交易 / Deals | `/products` | 4.3 |
| 5 | 企业管理 / 企業管理 / Administration | `/settings` | 4.4 |

- 去掉「联系人」「询盘」「产品」「设置」四个一级项；`/contacts`、`/deals`、`/products`、`/settings` 路由和页面全部保留。
- 新增 i18n 键 `nav.deals`、`nav.administration`，以及交易子菜单里「商机」用的 `nav.opportunities`（zh 商机 / zh-Hant 商機 / en Opportunities）；不再使用的 `nav.contacts`、`nav.inquiries`、`nav.products`、`nav.settings` 先全仓 grep，没有其他引用再删。繁体若 `traditional-ui-text.ts` 自动转换不正确，补精确映射。
- 「交易」「企业管理」的激活态：当前路径属于其任一子项或点击目标时高亮（`/deals`、`/products`、`/settings`、`/companies/settings`、`/companies/export`、`/products/settings` 等），不要只按前缀匹配，否则 `/companies/settings` 会同时点亮客户和企业管理。规则：路径命中某个一级菜单的子项列表时归该菜单；`/companies/settings` 归客户（原站客户子菜单里有客户设置）。
- 需要图标：`packages/ui/src/components/rail-icons.tsx` 若没有交易、企业管理图标，在 packages/ui 里加，风格与现有填充图标一致，不在调用处写样式。

### 4.2 客户子菜单

`customer-navigation.ts` 只留 5 项，顺序：客户列表 `/companies`、公海客户 `/companies/public`、建档建议 `/companies/archive-advice`、客户查重 `/companies/duplicate-search`、客户设置 `/companies/settings`。现有权限条件不变。删掉「跟进任务」「客户导出」两项。

`/companies/tasks`、`/companies/export` 页面不删。跟进任务从工作台卡片进入（已有）；客户列表上已有的导出入口保留。

原站「建档建议 (673)」带数量；本批不加数量（需要新增查询），记入差异清单。

### 4.3 交易子菜单

按第 3 节取证的原站顺序列出，只显示有本地对应页面的项，标签用原站名称：

| 原站子项（顺序） | 本地页面 | 显示 |
| --- | --- | --- |
| 产品 | `/products` | 是（「交易」一级项点击进入此处） |
| 阿里商品 | 无 | 否，记入差异清单 |
| 销售订单 | 本地无独立列表页 | 否，记入差异清单 |
| Alibaba.com Pay | 无 | 否，记入差异清单 |
| 商机（本地补入，原站面板无此项） | `/deals` | 是，排在「产品」之后 |

**标签已定（2026-10-17 用户决定）**：子菜单项叫「商机」/「商機」/ Opportunities，指向 `/deals`。原站交易面板没有「商机」，`/deals` 页面内标题和记录文案仍叫「询盘」，本批不改；收尾文档的差异清单要写明“导航用商机、页面内用询盘”和“该项是本地补入”。

权限：本地没有 `deal` 这个访问资源（`ACCESS_RESOURCES` 只有 company、customer_pool、contact、followup、mail、user、settings、product），`deals/page.tsx` 和 `products/page.tsx` 都只调 `requireSession()`。因此两项都按“已登录可见”，不要为菜单新造 deal 权限；将来若页面加了权限，菜单跟随页面。所有子项都隐藏时一级「交易」才隐藏。

### 4.4 企业管理子菜单

按原站面板顺序，只显示有本地页面的项：

| 原站项 | 本地页面 | 备注 |
| --- | --- | --- |
| 角色权限 | `/settings/access` | 只限 owner/admin，与设置侧栏 `ADMIN_ONLY` 一致 |
| 自定义字段 | `/companies/settings` 字段页签 | 页签只有组件内 `useState`，无 URL 参数 → 本批不显示，差异清单 |
| 客户设置 | `/companies/settings` | |
| 来源设置 | `/companies/settings` 来源页签 | 同上，无 URL 参数 → 不显示 |
| 判重设置 | `/companies/settings` 判重页签 | 同上，无 URL 参数 → 不显示 |
| 产品设置 | `/products/settings` | |
| 任务设置 | `/companies/settings` 任务规则页签 | 同上，无 URL 参数 → 不显示 |
| 数据管理 → 客户导出 | `/companies/export` | 二级分组；用现有导出权限条件（`company` read + export） |
| 数据权限查询、字段显示、线索设置、销售订单设置、汇率设置、费用设置、营销设置 | 无 | 不显示，记入差异清单 |

- 已核对：`/companies/settings` 的页签是 `customer-settings.tsx` 内的 `useState`，没有 URL 参数、没有 `searchParams`；上表 4 个页签项本批都不显示，不为了菜单新加参数，全部记入差异清单。
- 「数据管理」是分组标题，不可点击。现有 `WorkspaceRailMenu` 若不支持分组，在 `packages/ui/src/components/workspace-rail-menu.tsx` 加分组标题组件，桌面和移动端都用它；遵守 design.md：不加自定义颜色、间距、圆角，不用 className 覆盖。
- 本地独有的设置（成员、单点登录、连接、邮件设置、邮箱账号、分类与规则、客户回收箱、访问层级、常规）不进子菜单，仍从点击「企业管理」进入的 `/settings` 侧栏访问。
- 显示条件：角色权限只给 owner/admin；客户设置沿用 `customer-navigation.ts` 的现有条件；客户导出沿用 `company` read + `export`；产品设置、商机同 `requireSession()`（目标页本身没有更细的权限）。不新增权限。

### 4.5 移动端

`app-icon-rail.tsx` 里 `Sheet` 平铺菜单同步：一级项按 4.1，客户、交易、企业管理下面平铺各自子项，企业管理的「数据管理」分组同样显示。

## 5. 约束

- 不写代码注释；React 不直接写 `useEffect`。
- UI 只用 `packages/ui` 共享组件；新样式或变体做在 packages/ui。
- 固定文案三语（zh、zh-Hant、en），业务值原样显示。
- 不用 Git，不提交，不覆盖用户已有修改；改文件前先读当前内容。
- 只读原站且须遵守第 3 节；不连接 Ubuntu。

## 6. 测试与验收

单元测试（`bun test`，在 `apps/app` 下）：

1. 改 `apps/app/test/customer-list-b1.spec.tsx`：管理员看到 5 项且顺序正确；只读权限、无导出、无查重、无任何权限几种情况的结果相应更新。
2. 新增导航测试：一级菜单顺序为 工作台 / 邮件 / 客户 / 交易 / 企业管理；联系人、询盘、产品、设置不再是一级项；交易、企业管理的子项按权限过滤；子项全不可见时一级项隐藏；非 admin 看不到角色权限。
3. 激活态测试：`/companies/settings` 只点亮客户；`/companies/export`、`/settings/members` 点亮企业管理；`/deals/x`、`/products` 点亮交易；`/contacts` 不点亮任何一级项。
4. `i18n.spec.ts` 加 `nav.deals`、`nav.administration`、`nav.opportunities` 三语断言。
5. 全量前端单元测试和 TypeScript 检查通过（上一次基线：330 pass / 0 fail）。

浏览器验收（本机预览，只在用户同意重启或另起独立构建后做；按交接文件第 3 节检查现有进程、保留 `--api-app-only`，不按端口盲杀）：

- 1408×590 下一级菜单与原站截图对照，名称和顺序一致；悬停客户、交易、企业管理展开正确子项，键盘 ArrowRight/ArrowDown 可进入子菜单。
- 390px 宽移动菜单平铺正确，无横向溢出。
- 简体、繁体、英文各看一遍。
- `/contacts`、`/companies/tasks`、`/companies/export` 直接访问正常；工作台任务卡片能进跟进任务。
- 控制台无应用错误。

## 7. 交付物

- 代码改动和测试。
- 在本目录新建 `menu-alignment-closeout-2026-10-17.md`：改动文件、测试结果原文摘要、浏览器验收是否做过（没做就写没做），以及**差异清单**：原站有本地不显示的项（常用、沟通、OKKI Leads、团队数据、协同、阿里商品、销售订单、Alibaba.com Pay、建档建议数量、企业管理中无对应的 7 项等）、本地补入的「商机」（指向 `/deals`，页面内仍叫询盘）和本地有但不在导航的页面（联系人、跟进任务、本地独有设置）。
- 更新 `docs/design.md` 中描述主导航的段落（Type and frame 一节的 `WorkspaceRail` 说明），只写新规则，不写过程。
- `project-remaining-2026-10-15.md`「已完成的当前范围」表**新增一行**（不要把新收尾挂到已交付的「菜单 M-A」行）：主导航重新对齐批次，链接到本收尾文档。
