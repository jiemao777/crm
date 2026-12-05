# 主导航对齐收尾（2026-10-17）

依据 [主导航对齐开发计划](menu-alignment-plan-2026-10-17.md) 执行，并按用户追加要求为 `/companies/settings` 增加 `?tab=` 深链。只改本地 Windows 工作副本的前端；未发布 Ubuntu、未启动 Agent、未启用发信/队列/同步/后台 Agent、未改 API/schema/迁移/环境变量。接手入口见 [主菜单对齐交接](handoff-menu-alignment-2026-10-17.md)。

## 结果

- 代码、单元测试与浏览器验收完成：`bun test` 339 pass / 0 fail，`tsc --noEmit` 退出 0，biome 对改动文件无告警；本机 r8 预览 41 项浏览器检查通过。
- 四张业务表的有序全行摘要、邮箱数和迁移数在切换前后与验收后一致；四项开关读回 false，Agent 未启动。

## 本地版本与验收

| 项目 | 值 |
| --- | --- |
| 页面 | `http://localhost:3200/ingcho/companies` |
| App 构建目录 | `.next-quality-local-20261017-r8` |
| BUILD_ID | `cz9VYhLdEiklxa3lXAr3K` |
| supervisor / API / App PID | 75480 / 49000 / 65852 |
| 启动模式 | `--api-app-only`；Agent 2012 无监听 |
| 数据库 | `crm_ingcho_preview_view_86b1264bc6b281e0`，127.0.0.1:55440，170 迁移 |
| 四项开关 | `MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED` 均为字符串 false |
| 健康 | API/App 共 30 次探测 0 失败，每次核对 App BUILD_ID |
| 业务保护 | 27 公司 / 25 联系人 / 1,063 邮件 / 1 邮箱；有序摘要与迁移数不变 |

r5–r7 构建和 r4 预览保留；r8 是本轮最终版本（r7 之后只做了格式化，重建后重跑验收）。

## 改动文件

| 文件 | 改动 |
| --- | --- |
| `apps/app/lib/main-navigation.ts`（新增） | 一级项顺序、路径归属、交易与企业管理子菜单、页签深链项及权限过滤 |
| `apps/app/lib/customer-settings-tabs.ts`（新增） | 页签取值、合法值校验、企业管理四个页签的归属 |
| `apps/app/components/app-icon-rail.tsx` | 新一级项；三个悬停子菜单；数据管理分组；页签链接与按 tab 的高亮；移动端平铺；子菜单全空时隐藏一级项 |
| `apps/app/lib/customer-navigation.ts` | 只留 5 项，删掉跟进任务与客户导出 |
| `apps/app/lib/i18n-core.ts` | 新增 `nav.deals`、`nav.administration`、`nav.opportunities`、`nav.roles`、`nav.customerSettings`、`nav.productSettings`、`nav.dataManagement`、`nav.customerExport`、`nav.customFields`、`nav.sourceSettings`、`nav.duplicateSettings`、`nav.taskSettings`；删除不再使用的 `nav.contacts`、`nav.inquiries`、`nav.settings` |
| `apps/app/lib/traditional-ui-text.ts` | 补企业管理、角色权限、产品设置、数据管理、任务设置的精确繁体映射 |
| `apps/app/app/(app)/[slug]/companies/settings/page.tsx` | 读取 `?tab=` 并作为初始页签；参数变化时按 key 重新挂载 |
| `apps/app/app/(app)/[slug]/companies/settings/customer-settings.tsx` | 接受 `initialTab`，非法或越权时回退默认页签 |
| `packages/ui/src/components/workspace-rail-menu.tsx` | 新增 `WorkspaceRailMenuGroup` 分组标题，桌面与移动端共用 |
| `apps/app/test/main-navigation.spec.ts`（新增） | 一级顺序、子菜单顺序与页签、权限过滤、路径与页签归属 |
| `apps/app/test/customer-list-b1.spec.tsx` | 客户子菜单改为 5 项并更新各权限情况 |
| `apps/app/test/i18n.spec.ts` | 交易/企业管理/商机与四个页签项的三语断言 |
| `docs/design.md` | 主导航段落改写为新结构 |
| `docs/plan/project-remaining-2026-10-15.md` | 完成表新增一行指向本文件 |

## 测试原文摘要

```
 339 pass
 0 fail
 10636 expect() calls
Ran 339 tests across 65 files. [1393.00ms]
```

`bun run check-types`：

```
$ tsc --noEmit
```

退出码 0。基线为 330 pass / 10,539 断言 / 64 文件；本批新增一个测试文件、9 个测试。

## 浏览器验收

41 项检查全部通过（`.scratch/execution-20261017-menu-r1/qa.json`），截图 6 张同目录：

- 一级菜单顺序为 工作台 / 邮件 / 客户 / 交易 / 企业管理；联系人、询盘、产品、设置不再是一级项。
- 客户悬停：客户列表 / 公海客户 / 建档建议 / 客户查重 / 客户设置，共 5 项。
- 交易悬停：产品 / 商机，共 2 项。
- 企业管理悬停：角色权限 / 自定义字段 / 客户设置 / 来源设置 / 判重设置 / 产品设置 / 任务设置 / 数据管理（分组标题）/ 客户导出。
- 键盘 ArrowRight 可从一级项进入子菜单并聚焦第一项。
- 高亮：`/products` 点亮交易；`/companies/settings`（无 tab 或非管理页签）点亮客户；`?tab=fields|sources|duplicate|follow-task-rules` 点亮企业管理；`/companies/export`、`/products/settings` 只点亮企业管理；`/contacts` 不点亮任何一级项。
- 页签深链：`?tab=fields` 直接选中「自定义字段」；从企业管理子菜单点「自定义字段」进入后该页签选中，URL 带 `tab=fields`。
- `/contacts`、`/companies/tasks`、`/companies/export` 直接访问均 200。
- 繁体与英文标签正确：交易 / 企業管理 / 商機 / 自訂欄位，Deals / Admin / Opportunities / Custom fields。
- 390px 移动端：展开菜单平铺客户、交易、企业管理全部子项与数据管理分组，无横向溢出。
- 控制台无应用错误；无失败的本地请求（排除 Next 预取 `_rsc` 在导航时的主动取消和外部资源拦截）。

截图：`qa-customer-hover.png`、`qa-deal-hover.png`、`qa-administration-hover.png`、`qa-hant-deal-hover.png`、`qa-en-deal-hover.png`、`qa-mobile-menu.png`。

## 实际导航

一级：工作台 / 邮件 / 客户 / 交易 / 企业管理。

- 客户：客户列表、公海客户、建档建议、客户查重、客户设置。
- 交易：产品、商机（→ `/deals`）。
- 企业管理：角色权限（仅 owner/admin）、自定义字段、客户设置、来源设置、判重设置、产品设置、任务设置、数据管理 → 客户导出（需 `company` read + `export`）。「数据管理」是分组标题，不可点击。前六项页签链接都指向 `/companies/settings?tab=…`。

点击一级项：「交易」进入 `/products`，「企业管理」进入 `/settings`。

高亮归属（每个路径只点亮一个一级项）：

| 路径 | 点亮 |
| --- | --- |
| `/` | 工作台 |
| `/mail/*` | 邮件 |
| `/companies`、`/companies/<id>`、`/companies/settings`（无 tab 或非管理页签）、`/companies/tasks` | 客户 |
| `/companies/settings?tab=fields`、`sources`、`duplicate`、`follow-task-rules` | 企业管理 |
| `/products`、`/deals/*` | 交易 |
| `/settings/*`、`/companies/export`、`/products/settings` | 企业管理 |
| `/contacts` | 无 |

## 页签深链

- 支持 `/companies/settings?tab=` + `pool-organizations`、`public-pool`、`groups`、`tags`、`sources`、`matching`、`import`、`duplicate`、`capacity`、`follow-task-rules`、`follow-rules`、`fields`、`activity`、`intake-blacklist`、`stages`、`business-types`。
- 非法值或不满足权限时回退页面默认页签，不报错。
- 深链只在进入时决定初始页签；用户在页面内切换页签不重写 URL，因此从无 tab 进入后手动切到自定义字段不会把高亮改到企业管理。

## 差异清单

原站有、本地不显示：

- 一级：常用、沟通、OKKI Leads、团队数据、协同。
- 交易：阿里商品、销售订单、Alibaba.com Pay。
- 客户：建档建议的数量角标（原站样本为 673）。
- 企业管理：数据权限查询、字段显示、线索设置、销售订单设置、汇率设置、费用设置、营销设置。
- 企业管理里没有「字段显示」页签的本地对应；自定义字段、来源、判重、任务设置已通过页签链接显示。

本地补入：交易 →「商机」指向 `/deals`。原站交易面板没有这一项；`/deals` 页面内标题和记录文案仍是「询盘」，本批未改。

本地有、不在导航：

- 联系人：`/contacts` 页面、客户详情内联系人、快速切换器入口保留。
- 跟进任务：工作台任务卡片进入 `/companies/tasks`；客户列表不再有该子项。
- 客户导出：客户列表的导出提示链接与企业管理 → 数据管理都可达。
- 客户设置：客户子菜单与企业管理都列出；无 tab 进入时高亮「客户」。

## 与计划的偏差

1. 计划写「询盘用现有 `deal` 读权限」。本地没有 `deal` 资源（`ACCESS_RESOURCES` 为 company、customer_pool、contact、followup、mail、user、settings、product），`/deals`、`/products`、`/products/settings` 都只调 `requireSession()`。因此交易两项按已登录可见，没有新造权限。
2. 计划写「不为菜单新增参数、四个页签项不显示」。用户随后明确要求加入，已为 `/companies/settings` 增加 `?tab=` 深链，四个页签项显示在企业管理子菜单；非法值或越权回退默认页签。
3. 计划写「子项全不可见时一级项隐藏」。代码保留了该过滤，但产品设置对已登录用户恒可见，企业管理当前不会因权限变空；客户和交易同理。
4. 英文「企业管理」用 `Admin`，不是计划里的 `Administration`：72px 轨道内 `Administration` 被裁切，`Admin` 完整显示；中文和繁体标签不变。

## 未做

- 真实 Agent 启动、真实在线模型响应未测（本批不启动 Agent）。
- Ubuntu 发布、导入、Pangoo 迁移不在本批范围。
- 浏览器检查使用无头 Chrome 与本地预览，未做逐像素对照之外的整页视觉回归。

