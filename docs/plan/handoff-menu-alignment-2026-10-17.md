# 主菜单对齐交接（2026-10-17）

本文件交接本轮「主导航对齐原站 + 企业管理页签深链」的最终状态，供下一位接手者直接续接。计划与细节见 [开发计划](menu-alignment-plan-2026-10-17.md)、[收尾文档](menu-alignment-closeout-2026-10-17.md)；整体边界仍以 [本地阶段交接](handoff-local-2026-10-17.md) 为准。

## 一句话现状

本地 Windows 预览已切到 r8，一级导航为 工作台 / 邮件 / 客户 / 交易 / 企业管理；339 个单测、TypeScript、biome 和 41 项浏览器检查通过；未发布 Ubuntu、未启动 Agent、未改 API/schema/迁移/环境变量。

## 现在看到的样子

| 层级 | 内容 |
| --- | --- |
| 一级 | 工作台、邮件、客户、交易、企业管理 |
| 客户 | 客户列表、公海客户、建档建议、客户查重、客户设置 |
| 交易 | 产品、商机（→ `/deals`） |
| 企业管理 | 角色权限、自定义字段、客户设置、来源设置、判重设置、产品设置、任务设置、数据管理 → 客户导出 |

- 交易点击进入 `/products`，企业管理点击进入 `/settings`。
- 企业管理里，自定义字段、来源设置、判重设置、任务设置走 `/companies/settings?tab=…`；「数据管理」是不可点击的分组标题。
- 联系人、跟进任务、客户导出、询盘不再是一级项，但页面与入口保留（工作台任务卡片、客户列表导出链接、快速切换器）。
- 高亮：`/companies/settings` 无 tab 或非管理页签点亮客户；`?tab=fields|sources|duplicate|follow-task-rules` 点亮企业管理；`/settings/*`、`/companies/export`、`/products/settings` 点亮企业管理；`/products`、`/deals/*` 点亮交易；`/contacts` 不点亮。

## 当前版本（证据时点 2026-10-17 05:22 PDT）

| 项目 | 值 |
| --- | --- |
| 页面 | `http://localhost:3200/ingcho` |
| App 构建目录 | `.next-quality-local-20261017-r8` |
| BUILD_ID | `cz9VYhLdEiklxa3lXAr3K` |
| supervisor / API / App PID | 75480 / 49000 / 65852 |
| 启动模式 | `--api-app-only`；Agent 2012 无监听 |
| 数据库 | `crm_ingcho_preview_view_86b1264bc6b281e0`，127.0.0.1:55440，170 迁移 |
| 四项开关 | 发信、发送队列、自动同步、后台 Agent 均为字符串 false |
| 业务保护 | 27 公司 / 25 联系人 / 1,063 邮件 / 1 邮箱，有序摘要不变 |
| 单测 / 类型 | 339 pass / 0 fail，10,636 断言，65 文件；`tsc --noEmit` 退出 0 |
| 浏览器 | 41 项检查通过，控制台无应用错误 |

PID 只是证据时点，不是操作凭证；任何进程操作前先重核命令、创建时间和父子关系。

## 证据在哪

`F:/AIcrm/.scratch/execution-20261017-menu-r1/`：

| 文件 | 用途 |
| --- | --- |
| `build-r8.json` | r8 构建回执（BUILD_ID、next-env 恢复、根 `.env` 未变） |
| `switch-result.json` | r8 切换回执（新旧 BUILD_ID、PID、四项开关、业务摘要前后） |
| `qa.json` / `qa-console.json` | 41 项浏览器检查与控制台记录 |
| `final-verification.json` | 30 次健康探测、业务摘要、Agent 端口 |
| `qa-*.png` | 客户/交易/企业管理悬停、繁中/英文、390px 移动菜单 |
| `old-receipts-20261017-r7/` | 切换到 r8 前的 r7 运行回执 |
| `old-receipts/`、`old-receipts-20261017-r5/`、`old-receipts-20261017-r6/` | 更早几次切换前的运行回执，仅历史 |
| `qa-failure.txt` | 早期一轮验收（04:37 本地时间）`no-local-request-failures` 断言失败的记录，原样保留。文件只有断言堆栈，没有记录失败的请求地址，原因未确证。现行 `qa.mjs` 统计本地失败请求时排除 `_rsc=` 预取请求（收尾文档第 76 行）；最终一轮（`qa.json`，05:22）41 项全过。该文件不代表当前状态 |
| `build.mjs` / `switch.mjs` / `qa.mjs` / `verify.mjs` | 可重跑的构建、切换、验收脚本 |

回执文件多用 `{flag:"wx"}`，重跑要换新的 BUILD_DIR / 回执名，或另建编号目录，别覆盖。

## 改了什么

- 新增 `apps/app/lib/main-navigation.ts`（一级项、路径归属、交易与企业管理子菜单）和 `apps/app/lib/customer-settings-tabs.ts`（页签取值与四个管理页签归属）。
- 重写 `apps/app/components/app-icon-rail.tsx`：三个悬停子菜单、数据管理分组、页签链接、按 tab 高亮、移动端平铺。
- `apps/app/lib/customer-navigation.ts` 只留 5 项；`i18n-core.ts` 新增 12 个 nav 键并删 3 个不再使用的键；`traditional-ui-text.ts` 补精确繁体。
- `/companies/settings` 的 `page.tsx` 读取 `?tab=` 并作为 `initialTab`，参数变化时按 key 重新挂载；`customer-settings.tsx` 校验越权与非法值后回退默认页签。
- `packages/ui/src/components/workspace-rail-menu.tsx` 新增 `WorkspaceRailMenuGroup` 分组标题。
- 测试：`main-navigation.spec.ts`（新）、`customer-list-b1.spec.tsx`、`i18n.spec.ts`。
- 文档：`design.md` 主导航段落、`project-remaining` 一行、计划顶部追加说明、收尾文档。

## 怎么续接

1. 先读 `AGENTS.md`、`docs/design.md`、[本地阶段交接](handoff-local-2026-10-17.md)、[收尾文档](menu-alignment-closeout-2026-10-17.md)。
2. 跑测试：在 `apps/app` 下 `bun test`、`bun run check-types`。
3. 重跑浏览器验收（假定 r8 已在 3200 运行）：
   `node .scratch/execution-20261017-menu-r1/qa.mjs`，结果写同目录 `qa.json`。脚本自己建 dev session，只用无头 Chrome，不碰用户标签。
4. 需要改代码后重建：
   - `BUILD_DIR=.next-quality-local-20261017-r9 BUILD_RECEIPT=.../build-r9.json node .scratch/execution-20261017-menu-r1/build.mjs`
   - `BUILD_RECEIPT=.../build-r9.json node .scratch/execution-20261017-menu-r1/switch.mjs`
   - `node .../qa.mjs`、`node .../verify.mjs`
   切换脚本会停 supervisor、确认端口释放、更新 `.scratch/ingcho-local-runtime.json`、以 `--api-app-only` 重启，并核对 BUILD_ID、四项开关、Agent 停用与业务摘要。
5. 不要按端口盲杀进程，不要启动第二套服务；构建目录必须是 `.next-…` 名字，`build.mjs` 会拒绝对已存在目录重建。

## 已知偏差与坑

1. 英文「企业管理」是 `Admin`，不是 `Administration`——72px 轨道会截断长词。
2. 页签深链只在进入时决定初始页签；页面内手动切页签不改 URL，所以从无 tab 进入后切到自定义字段不会把高亮改到企业管理。
3. `/companies/settings` 同时出现在客户与企业管理子菜单；「客户设置」两项都没有 tab，进入后一律点亮客户，这是刻意保留的旧规则。
4. 企业管理四个页签项要求 `settings` read；客户设置要求 `company` read 或 create 或 `settings` read；客户导出要求 `company` read + `export`；角色权限仅 owner/admin。
5. 本地没有 `deal` 访问资源，`/deals`、`/products` 只要求登录，交易两项按已登录可见。
6. 产品设置对已登录用户恒可见，所以企业管理当前不会因权限变空；「子项全空隐藏一级项」的过滤仍在代码里。
7. 多个页签项共用 `/companies/settings`，React key 用 `href#tab` 区分；扩菜单时保持这个写法，否则重复 key。

## 未完成与暂缓

- Ubuntu 发布（P1）：本地源包与回滚方案已备，用户主动暂缓；恢复前要重新核准服务器、分别构建。
- Pangoo：等原站导出文件（R1），之后才谈邮箱绑定（R2）与整机冷启动验收（R3）。
- 真实 Agent 启动与在线模型响应未测；本批刻意不启动 Agent。
- 工作台完整版、规则客群/AI 自动监测、自定义字段高级筛选/布局、收藏组（M-B）、逐像素克隆、外部补验继续暂缓；Google、阿里暂不接入。
- 可选增强：`/companies/settings` 的「字段显示」本地无对应页签；建档建议的数量角标；企业管理页签的更多入口。

## 边界

只在本地 `F:/AIcrm` 工作。不发布或连接 Ubuntu，不导入数据，不启动 Agent，不启用发信/队列/同步/后台任务，不用 Git、不加代码注释与 coauthor、不新建包级 `.env`、不改 schema/迁移。不访问原站；确需原站证据时先取得用户同意并保持零写入。

## 接手一句话

“只在 F:/AIcrm 本地；读 handoff-menu-alignment-2026-10-17.md；r8 已验收，不发布 Ubuntu、不启动 Agent，改完先跑 bun test、tsc 和 qa.mjs。”
