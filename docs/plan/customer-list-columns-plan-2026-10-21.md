# 客户列表表头、最近动态、国家国旗、主要联系人（开发计划）

日期：2026-10-21。范围：**只做本地**（主预览 3200 / pangoo 库 `crm_ingcho_preview_pangoo_20261021`，QA 3320/3012）。Ubuntu 两套环境不在本计划内，不连接、不发布。

本计划由我写，交给其他 agent 执行。执行前先读 `AGENTS.md`、`docs/design.md`、`docs/api.md`。

## 0. 原站证据（2026-10-21 用户授权访问一次）

访问内容：打开客户列表，横向滚动表格，点击左侧“全部客户 / 我的关注 / 分组 / 近7天联系客户 / 客户阶段 / 国家地区（洲）”，读取 DOM。**没有**点表头、排序或列设置。页面加载会写 USER_LANGUAGE（已知）；点击分组时没有抓网络，是否有其它写入未核实。会话已关闭。**不要再访问原站**，需要时问用户。

截图：`.scratch/list-head-20261021/`
- `source-list.png`、`source-scroll-1000.png`、`source-scroll-1700.png`：全部客户
- `source-country-tree.png`：国家地区（洲）视图
- 本地对照：`local-list.png`、`local-country-asia.png`

### 0.1 “全部客户 / 我的关注”默认列（原站当前）

`公司名称 / 主要联系人 / 邮箱 / 最近动态 / 客户分组 / 跟进人 / 客户星级 / 客户阶段 / 客户标签 / 评分 / 最近联系时间 / 创建时间 / 创建人 / 操作`

创建人是原站的自定义字段（迁移后本地叫 `创建人`）。表格横向宽度 2216px，每列 160px。

### 0.2 点击左侧维度后，原站会换成另一套列

| 左侧维度 | 原站列（不含勾选、关注、操作） |
| --- | --- |
| 分组 | 公司名称 / 客户标签 / 主要联系人 / 最近动态 / 最近联系时间 |
| 近7天联系客户 | 公司名称 / 客户标签 / 主要联系人 / 最近动态 / 最近联系时间 |
| 客户阶段 | 公司名称 / 客户标签 / 主要联系人 / 客户阶段 / 最近动态 |
| 国家地区（洲） | 公司名称 / 客户标签 / 主要联系人 / **国家地区** / **时区** |

国家地区（洲）下面的子项是：亚洲、欧洲、北美洲、南美洲、非洲……

### 0.3 国家地区单元格（原站 DOM）

```html
<div class="truncate"><span class="flag-icon flag-icon-cl flag-icons-clip min-w-[1.333em] mr-1"></span><span>智利</span></div>
```

即：彩色国旗（flag-icons，ISO2 小写），4px 间距，然后是中文国名，空值显示 `--`。
时区单元格显示对方当地的当前时间和偏移，例如 `21:41 UTC-3`、`06:11 UTC+5:30`。

### 0.4 最近动态图标

18px 图标加主题文字。发出的邮件是纸飞机，颜色 `#91C304`；收到的邮件是信封，颜色 `#4FBFD3`。

## 1. 本地现状与原因

| # | 问题 | 原因（已核实） |
| --- | --- | --- |
| P1 | 表头在“创建时间”后面多出 40 个“小满·…”列 | `companies-table.tsx` 的 `makeCustomColumns` 没有设 `defaultHidden`，默认隐藏名单 `listHidden` 也只从 `tableColumns` 计算。pangoo 库 `customerListPreference` 为 0 行，所以所有人都会看到 |
| P2 | 没有“评分”“创建人”列，或位置不对 | 本地没有评分字段。迁移字段 `小满·客户评分` 是 2026-10-20 的快照。`创建人` 是自定义字段，现在混在 40 个字段里 |
| P3 | 迁移来的邮件动态显示成灰色“跟进记录”图标 | `apps/api/src/companies/customer-latest-activity.ts` 第 114 行把 `type === "EMAIL"` 映射成 `note`。迁移的 69,584 条 EMAIL 动态没有 `emailThreadId`，不走邮件分支。方向可以从原站标题判断：`发送给…一封邮件` 48,632 条，`收到…一封邮件` 20,952 条，`meta.okkiMigration.sourceType = "邮件"` |
| P4 | 主要联系人、邮箱整列为“—” | pangoo 库 7,838 个客户的 `primaryContactId` 全部为空 |
| P5 | 点左侧维度后列不变，没有国旗和时区 | 本地维度只是加筛选，列仍是全部客户那一套。`CountryFlag`（`packages/ui/src/components/country-flag.tsx`，已依赖 flag-icons）只接受 ISO 代码，而 `company.country` 存的是中文名（土耳其、俄罗斯……） |

P4 的可修复性已核实：每个客户的 `customFields.okkiMigration.originalRows[0].values[3]`（主要联系人）和 `values[4]`（邮箱）来自原站导出：
- 7,820 个客户按“同一客户下，姓名 + 邮箱（不区分大小写）”唯一匹配到一个联系人；
- 17 个客户按邮箱唯一匹配；
- 1 个客户没有联系人。

## 2. 实施步骤

### A. 默认表头（代码，`apps/app/app/(app)/[slug]/companies/companies-table.tsx`）

1. 自定义字段列默认隐藏：
   - `makeCustomColumns` 返回的列设 `defaultHidden: true`；
   - `listHidden` 的默认值改用 `visibleColumns`（含自定义列）计算；
   - 名为 `创建人` 的字段例外，默认显示。
2. `view === "all"` 的 `defaultOrder` 改为：`followed, name, primaryContact, primaryContactEmail, latestActivity, groups, owner, customerStarRating, customerStage, tags, score, lastContactAt, createdAt, custom_<创建人字段id>`。自定义列也要能参与 `defaultOrder` 排序，目前它们被追加在最后。
3. “评分”列（`id: "score"`）：
   - 读取名为 `小满·客户评分` 的自定义字段值，显示数字；
   - 表头 `title` 说明“原站迁移时的评分，不会自动更新”；
   - 字段不存在时（例如 ingcho 库）不显示这一列；
   - 不新增评分功能，也不改字段名。
4. 已保存的列偏好不改写：保存过的用户保留自己的设置。pangoo 本地目前 0 条，不受影响。
5. 列设置菜单里仍能勾选其余 39 个迁移字段。

### B. 最近动态图标（代码）

1. `customer-latest-activity.ts`：普通活动分支中，`type === "EMAIL"` 且 `meta.okkiMigration.sourceType === "邮件"` 时：
   - `subject` 以 `发送给` 开头记为 `mail-out`，以 `收到` 开头记为 `mail-in`；
   - 都不是时仍为 `note`；
   - 文本仍取 `body || subject`，body 存的是邮件主题。
   - 不改数据库；判断条件只对迁移数据生效。
2. 非迁移的 EMAIL 活动保持现状。
3. `packages/ui/src/components/customer-latest-activity.tsx`：
   - 图标改为 18px；
   - 颜色按原站：收件 `#4FBFD3`，发件 `#91C304`；
   - 颜色以 token 形式加到 `packages/ui/src/styles/globals.css`（例如 `--activity-mail-in`、`--activity-mail-out`，暗色主题同步定义），不在调用处写死。
4. 单元测试 `customer-latest-activity.spec.ts` 补三个用例：迁移发件、迁移收件、非迁移 EMAIL。

### C. 主要联系人回填（数据，只写本地 pangoo 库）

**执行前必须：** 向用户确认写入；确认没有其他 agent 正在写这个库；导出 `company(id, primaryContactId)` 备份。

1. 在一个事务里更新 `company.primaryContactId`，规则按第 1 节：先按姓名 + 邮箱唯一匹配，再按邮箱唯一匹配；匹配不唯一或匹配不到就跳过，不猜。
2. 只更新 `primaryContactId IS NULL` 的客户。
3. 读回：7,837 个客户有值，1 个为空；抽查 5 个与原站导出一致。
4. SQL 写成 UTF-8 文件执行，不要用 `psql -c` 传中文。
5. 不写操作历史：这是迁移补全，不是用户编辑。在交接文档中说明。

### D. 维度视图换列 + 国旗 + 时区（代码）

1. 左侧点了分组、近7天联系客户、客户阶段或国家地区（洲）中任意一项时，列表默认列换成第 0.2 节对应的那一套。“7天内移入公海客户”保持现有的 `poolSoon` 列。
2. 列偏好的视图键：
   - 新增 `dimension:group`、`dimension:contactWindow`、`dimension:customerStage`、`dimension:continent`；
   - 每个维度一份偏好，不按具体子项分开；
   - 同步修改 `customer-list-preferences.contracts.ts` / service 的视图校验，并在 `docs/api.md` 的 Customer list view preferences 一节补一句；
   - 不需要 Prisma 迁移，视图键是字符串。改完后运行 `bun run --filter=api trpc:generate`。
3. 新增“国家地区”列（`id: "country"`）：
   - 新增共享工具：国名（中文或英文）→ ISO2，数据取 `packages/db/src/customer-import-countries.json`，放在 `@crm/db` 或 `packages/ui`，不要复制一份；
   - `CountryFlag` 增加一个能显示国名的变体：国旗 + 4px 间距 + 原值文本；
   - 对不上的值（例如 `142`）只显示原文，不显示国旗；空值用现有空值样式；
   - 把现在 `poolSoon` 里临时写的 country 列合并到这一列。
4. 新增“时区”列（`id: "timezone"`）：
   - 数据：`companies.list` 的行目前没有 timezone，需要在 select 和输出里加上 `timezone`；
   - 显示：按 IANA 时区（库里是 `Etc/GMT-3` 这种写法，注意符号是反的，用 `Intl` 处理即可）显示对方当前的 `HH:mm UTC±h[:mm]`，例如 `Etc/GMT-3` 显示为 `UTC+3`；
   - 空值或无效值用空值样式；渲染时计算一次即可，不需要每分钟刷新。
5. 这两列在“全部客户”视图里默认隐藏，可以在列设置里勾选。

## 3. 验收

| 项 | 标准 |
| --- | --- |
| 全部客户表头 | 1408×590，无保存偏好时，表头逐列等于第 0.1 节（14 列含操作）。列设置中能找到其余 39 个迁移字段 |
| 维度视图 | 依次点分组、近7天、客户阶段、国家地区（洲），表头等于第 0.2 节；切回全部客户后恢复 0.1 |
| 国旗 | 国家地区（洲）→ 亚洲：土耳其、印度等显示彩色国旗 + 中文名；国家值为 `142` 的客户显示原文、没有国旗 |
| 时区 | `Etc/GMT-3` 的客户显示 `UTC+3` 和正确的当地时间 |
| 最近动态 | 迁移的发件显示绿色纸飞机，收件显示青色信封；订单、EDM 等动态图标不变 |
| 主要联系人 | 列表第一页主要联系人、邮箱有值；数据库读回 7,837 / 1 |
| 偏好 | QA 中保存一个维度视图的列偏好，刷新后保留，且不影响全部客户；验收后删除测试偏好 |
| 回归 | API 单元测试、API/App/UI 类型检查、Biome、生产构建通过；390 宽无文档横向溢出 |

## 4. 运行顺序与边界

1. 先在 QA（3320/3012）构建验收 A、B、D。C 只在 QA 上做演练：用 QA 的合成客户，或从 pangoo 只读复制 3 个客户的结构来验证 SQL。
2. 用户确认后，对本地 pangoo 库执行 C。
3. 构建主预览新目录，切换主预览（只切换和读回，不在主预览写测试数据）。
4. 写交接文档 `docs/plan/customer-list-columns-handoff-2026-10-21.md`，包括：
   - BUILD_ID；
   - C 的备份文件和读回结果；
   - 截图：全部客户、四个维度视图、国旗特写。
5. 边界：
   - 根 `.env` 不改，四项开关保持 false；
   - 不 commit；代码不写注释；
   - 共享视觉只放 `packages/ui`；
   - 不访问原站；不连接 Ubuntu。

## 5. 不在本计划内

- 评分功能本身（本地没有评分来源，只显示迁移快照）。
- 原站列宽拖拽，以及表头排序写入原站的行为。
- Ubuntu pangoo / ingcho 的同步修复和发布（用户明确不需要本 agent 负责）。
