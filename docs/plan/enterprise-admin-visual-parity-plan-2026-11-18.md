# 企业管理视觉对齐计划（2026-11-18）

本计划交给执行 agent。范围是「企业管理」侧栏下的全部页面（下文第 3 节）。WP0–WP15 已经把功能对齐，本计划**只处理视觉与版式**，不改业务逻辑、接口、权限或数据库。

完成后再按 [3310 升级计划](pangoo-3310-upgrade-plan-2026-11-18.md) 上线。执行本计划期间**不要碰 3310 / 3311**。

## 0. 开工前必读与全局约束

必读：`AGENTS.md`、`docs/design.md`（重点是第 4、7、9、11、12 节）、`docs/design-implementation-contracts.md`、[功能对齐计划](enterprise-admin-parity-plan-2026-11-17.md) §0。读完后告诉用户已读。

1. **不写代码注释，不提交 git**。
2. **只做简体中文**，新文案只加 `zh`。验收也只看简体。
3. **只改样式和版式**。不改 tRPC 合同、Prisma schema、迁移、权限判断或表单校验；不删除已有的任何功能、按钮、字段或页签。如果版式调整必须挪动某个控件的位置，交互和可访问名称要保持不变。
4. **共享样式只在 `packages/ui` 改**。先加组件或变体，再由页面组合。页面里不写任意值的颜色、圆角、阴影或尺寸，不覆盖共享组件的内部样式。新颜色先在 `packages/ui/src/styles/globals.css` 里定义 token，只在 OKKI 浅色主题里取原站值，暗色和其他配色用已有变量推导。
5. **不改全局默认**。客户列表、邮件、工作台、详情页的外观必须保持不变，只有设置页使用新的变体。`FieldGroup` 不能全局改成横排（design.md §7 明令禁止）。
6. **原站只读**，规则与 [功能对齐计划](enterprise-admin-parity-plan-2026-11-17.md) §0.9 及记忆 `okki-source-hidden-writes` 相同：只允许导航、截图、读 DOM 和计算样式、切换页签、打开弹窗再取消。不点保存、新建、删除、开关、列表排序或列设置。拿不准就先问用户。
7. **验收环境用隔离预览 3312 / 3313 / 55442**，启动器是 `.scratch/enterprise-parity/WP34510/preview.mjs`，登录账号在 `WP34510/preview-login.txt`。新构建使用独立目录，命名为 `APP_BUILD_DIR=.next-enterprise-visual-<轮次>`，旧构建保留以便回退。
8. 截图和测量文件存到 `.scratch/enterprise-visual/<阶段>/`，收尾记录写到 `docs/plan/enterprise-visual-closeout-<日期>.md`。

## 1. 问题诊断（2026-11-18，依据截图对照）

对照材料：原站截图在 `.scratch/okki-parity-diff/source-settings/`、`.scratch/enterprise-parity/WP2/source-*.png`、`WP3/source-fields.png`、`WP10/source-tasks.png`；本地截图在 `.scratch/enterprise-parity/WP*/local-1408.png` 等。

| 方面 | 原站 | 本地现状 |
|---|---|---|
| 页面骨架 | 页内骨架统一，有两种页型（见 §2） | 每页各自拼装：有的有卡片、有的没有，有的卡中卡（客户设置分组表外面套了两层边框） |
| 标题 | 页签型页面的标题约 28px 粗体（「客户设置」），非常醒目 | `PageShellTitle` 18px，和正文区别不大 |
| 页签 | 文字 14–15px、颜色 `#333`；选中项蓝字、600 字重、2px 蓝色下划线；页签间距大 | 灰色细字，看着发虚，下划线贴得紧 |
| 说明区 | 浅蓝底（约 `#EAF3FE`），左侧蓝色 ⓘ 图标，能写多行，无边框 | 白底加灰色边框，只有一行，看起来像输入框 |
| 操作行 | 左边是规则说明文字，右边是胶囊形蓝色主按钮，两者同在一行 | 小标题、按钮、表格依次上下堆叠，有的按钮单独占一行 |
| 表格 | 表头浅灰底（约 `#F7F8FA`），高约 54px；数据行约 55px；左右内边距约 16px；行操作是蓝色文字链接，用竖线分隔，操作列靠右或居中 | 行高约 40px，显得挤；表头底色和高度各页不同；操作链接间距不一致 |
| 空状态 | 在表格区域内居中显示 | 一行小字贴在表头下方 |
| 宽度 | 卡片型页面在灰底上居中，宽约 930–980px | 有的铺满整宽，有的用 `max-w-3xl` |

结论：**缺少一套设置页专用的共享骨架**。每页各写各的，所以只靠逐页微调修不好，必须先建骨架，再全量迁移。

## 2. 原站两种页型（执行者先补测量）

原站企业管理的内容区有两种页型。执行者要先在原站用 1408×590 视口（DPR 1）为每种页型取一份 DOM 计算样式和测量，写入 `.scratch/enterprise-visual/source/measure-*.json`。没测到的数值不能写成「原站实测」，只能标为本地决定（design.md §1）。

**A 页签型**（客户设置、判重设置、汇率设置、销售订单设置、邮箱管理、谈单指南、字段显示、回收箱、产品设置等有页签的页面）：

```text
大标题（约 28px / 600）
页签行（选中蓝字 + 下划线），下有 1px 分隔线
[浅蓝说明区：ⓘ + 多行说明]          ← 可选
规则说明文字 ……………………………… [主按钮]   ← 操作行
表格（表头浅灰、行高约 55px、操作链接靠右）
分页（右对齐）
```

参考：`source-settings/b-customer-group.png`、`b-customer-status.png`、`b-customer-poolrule.png`。

**B 卡片型**（自定义字段、资金账户、费用设置、角色权限、任务设置、数据权限查询、自动化配置、客户导出等单表页面）：

```text
灰色工作区底（--background / #EFF0F3）
  居中白卡（宽约 930–980px，圆角按 rounded-lg）
    标题 16px | 灰色副标题 12–14px，标题下方 1px 分隔线
    操作行（右侧主按钮）
    表格
    分页
```

参考：`WP3/source-fields.png`。任务设置页顶部的视频横幅属于原站的营销内容，**不做**。

需要测量的项目：标题字号、字重、行高；页签字号、间距、选中下划线的粗细和位置；说明区的底色、内边距、图标尺寸、行高；操作行的高度和上下间距；表头的高度和底色；数据行高度；单元格内边距；操作链接的颜色和间距；卡片宽度、内边距、距离顶栏的偏移；分页的位置。

## 3. 页面清单（全部纳入）

路径均带工作区前缀。页型一栏为建议，执行者以原站实际页面为准。

| 侧栏分组 | 页面 | 本地路径 | 页型 |
|---|---|---|---|
| 基础管理 | 角色权限 | `/settings/access`（含 access-hierarchy） | B（内部有页签时按 A 处理页签） |
| | 数据权限查询 | `/settings/access-query` | B |
| | 成员与部门 | `/settings/members` | B（本地适配） |
| | 常规 | `/settings` | B 表单（本地适配） |
| | 单点登录 | `/settings/sso` | B 表单（本地适配） |
| 销售管理 | 自定义字段 | `/settings/fields` | B |
| | 字段显示 | `/settings/field-display` | A |
| | 客户设置 | `/companies/settings`（含 `config` 子页） | A |
| | 来源设置 | `/settings/sources` | B（树形表格） |
| | 判重设置 | `/settings/duplicate` | A |
| 交易管理 | 产品设置 | `/products/settings` | A |
| | 销售订单设置 | `/settings/orders`（含付款计划） | A |
| | 汇率设置 | `/settings/exchange-rates` | A |
| | 资金账户 | `/settings/fund-accounts` | B |
| | 费用设置 | `/settings/fees` | B |
| 沟通管理 | 邮箱管理 | `/settings/mail-admin` | A |
| | 谈单指南 | `/settings/sales-guide` | A（看板区保持现有布局，只统一外壳） |
| 流程规则管理 | 自动化配置 | `/settings/automation` | B（卡片列表） |
| | 任务设置 | `/settings/tasks` | B |
| 数据管理 | 客户导出 | `/companies/export` | B（筛选表单 + 任务表） |
| | 回收箱 | `/settings/recycle` | A |

个人设置（`/settings/personal`、`/settings/mail*`、`/settings/connections`）不在本次范围内，但不能被共享改动带坏，要做回归截图。

## 4. 工作包

### V0 原站测量与基线截图（只读）

- 按 §2 取两种页型的测量，至少覆盖：客户设置（客户分组、公海管理两个页签）、自定义字段、汇率设置、邮箱管理、资金账户。
- 在 3312 用当前构建，对 §3 每一页截 1408×800 的「改造前」图，存到 `.scratch/enterprise-visual/before/`。
- 产出 `measure-summary.md`：两种页型的规格表，每个数值注明来源（实测 / 截图观察 / 本地决定）。

### V1 共享骨架（`packages/ui`，独占，必须先做）

在 `packages/ui/src/components/settings-workspace.tsx` 中扩展（或新建 `settings-page.tsx`）以下组件，样式 token 加在 `globals.css`，命名统一用 `--settings-*`：

| 组件 | 作用 |
|---|---|
| `SettingsPage` | 页面外壳，`variant: "tabs" \| "card"`，分别对应 A、B 两种页型；负责背景、宽度和内边距 |
| `SettingsPageHeader` | 标题和可选副标题。A 用大标题；B 用 16px 标题、灰色副标题加分隔线 |
| `SettingsTabs` | 基于现有 `tabs.tsx` 加 `variant="settings"`，在窄屏下复用 `scrollable-tabs-list` 的横向滚动 |
| `SettingsNotice` | 浅蓝说明区，左侧 ⓘ 图标，支持多行或列表；用 `role="note"`，不靠颜色单独表意 |
| `SettingsActionBar` | 左侧说明、右侧操作按钮；窄屏时有序换行 |
| `SettingsTable` 密度 | 给 `simple-table.tsx` 或 `card-table.tsx` 加 `density="settings"`：表头底色和高度、行高、单元格内边距。不改它们的默认密度 |
| `SettingsRowActions` | 行内文字链接组，带竖线分隔；危险操作仍使用危险色并走确认流程 |
| `SettingsEmpty` | 表格区内居中的空状态，复用 `empty.tsx` |

同时：

- `EnterpriseSettingsPage`（`apps/app/app/(app)/[slug]/settings/enterprise-settings-page.tsx`）改为基于 `SettingsPage`，让所有企业管理页面自动获得外壳；增加 `variant` 参数。
- `PageShellTitle` 的默认字号不改，大标题只通过设置页变体提供。
- 写组件单元测试（`packages/ui` 现有测试方式），覆盖变体类名、可访问名称、窄屏换行。
- 用 `WP10/fixture-server.ts` 那种 fixture 方式，先做一页 A 型（客户设置的客户分组）和一页 B 型（自定义字段）作为样板，截图和原站并排给用户看。**样板经用户认可后再进入 V2。**

### V2 页面迁移（可并行，按文件归属分配）

V1 合并后，按下表分给不同 agent。每个 agent 只动自己负责的页面目录；需要共享组件新增功能时，**提给 V1 的负责人去改，不要在页面里自己覆盖样式**。

| 批次 | 页面 | 主要文件 |
|---|---|---|
| V2a | 客户设置（含 config）、字段显示、判重设置 | `companies/settings`、`companies/config`、`settings/field-display`、`settings/duplicate`，以及它们引用的 `components/crm/customer-settings*` |
| V2b | 自定义字段、来源设置、任务设置、自动化配置 | `settings/fields`、`settings/sources`、`settings/tasks`、`settings/automation` |
| V2c | 销售订单设置、汇率、资金账户、费用、产品设置 | `settings/orders`、`settings/payment-plans`、`settings/exchange-rates`、`settings/fund-accounts`、`settings/fees`、`products/settings` |
| V2d | 角色权限、数据权限查询、成员与部门、常规、单点登录 | `settings/access*`、`settings/members`、`settings/page.tsx`、`settings/sso` |
| V2e | 邮箱管理、谈单指南、客户导出、回收箱 | `settings/mail-admin`、`settings/sales-guide`、`companies/export`、`settings/recycle` |

每页要做到：

1. 套用正确的页型，去掉卡中卡、页面自写的边框、间距和最大宽度。
2. 页面说明改用 `SettingsNotice`，或作为 B 型的副标题，不再使用灰框白底的单行提示。
3. 「小标题 + 按钮 + 表格」的堆叠改为 `SettingsActionBar` 加表格；一页有多个分区时，每个分区用一个 `SettingsActionBar` 作为分区头。
4. 表格统一使用 `density="settings"`，行操作统一用 `SettingsRowActions`，空状态统一用 `SettingsEmpty`，分页统一右对齐。
5. 表单类页面（公海规则、常规、单点登录、判重字段等）仍然纵向排列标签和控件，只统一外壳、分区头和间距。
6. 加载、空数据、筛选无结果、读取失败、无权限这些状态的文案和行为都保持现状，只换外观。

### V3 验收

1. 在 3312 用新构建，对 §3 每一页截 1408×800、1024、390 三个宽度。1408 宽度和原站截图并排拼成一张对比图，存到 `.scratch/enterprise-visual/after/compare-*.png`。
2. 用脚本对每页检查：文档没有横向溢出；标题、页签、表头、行高的计算样式与 `measure-summary.md` 一致（允许 ±1px 误差）。
3. 实际点击检查：页签切换、主按钮打开弹窗、Escape 关闭弹窗且焦点返回、行操作菜单、分页。
4. 回归截图：客户列表、邮件列表、工作台、个人设置，要证明没有被共享改动影响。
5. 测试：`packages/ui` 单元测试、app 单元测试、`tsc`、Biome、完整生产构建全部通过。
6. 收尾记录写明：改动文件、测试结果、截图路径、仍未对齐的地方（按页列出），以及没有验证到的部分。

## 5. 顺序

`V0 → V1 → 用户认可样板 → V2a–V2e 并行 → V3 → 交给 3310 升级计划`

V1 期间其他人不得修改 `packages/ui` 的 settings 相关文件、`globals.css` 和 `enterprise-settings-page.tsx`。V2 期间 `packages/ui` 只能由 V1 负责人改。

## 6. 完成标准

- §3 的每一页都使用共享骨架，页面代码里没有为样式写的任意值类名。
- 1408 宽度下，两种页型的标题、页签、说明区、操作行、表格密度和原站并排对比后观感一致；数值偏差在收尾记录中逐项列明。
- 非设置页外观不变（有回归截图为证）。
- 用户在 3312 看过对比图并认可后，才能开始执行 3310 升级计划。
