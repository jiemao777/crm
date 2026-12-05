# r53 批次 21 计划：客户字段“显示处 = 编辑处”一致性

日期：2026-10-21。上一批（批次 20）交接：[表头对齐与行内编辑](customer-list-header-edit-handoff-r53-batch20.md)。本文件交给执行 agent 使用，不含已完成实现。

## 0. 开工前必须

1. 读 `AGENTS.md` 列出的规则：`docs/design.md`、`docs/api.md`、`docs/environment.md`，并读 `docs/design-implementation-contracts.md`。代码中**不写注释**。
2. **不提交 commit、不访问原站（crm.xiaoman.cn）、不改根 `.env`、不打开四项开关**（发信、发送队列、自动同步、后台 Agent）。
3. 第 1 节两项已由用户在 2026-10-21 决定，直接按决定执行。

## 1. 用户决定（2026-10-21 已确认）

| 编号 | 问题 | 决定 |
| --- | --- | --- |
| D1 | “跟进人”的含义 | 按原站：跟进人 = 负责人 + 共享跟进成员（多人）。“负责人”只在需要区分时出现（如资料页“跟进信息”内） |
| D2 | 负责人能否设为“未分配” | **都保留**：列表负责人下拉补上“未分配”，与资料页一致 |

## 2. 现状（批次 20 结束时，代码核对结果）

| 字段 | 客户列表 | 完整详情页表头 | 抽屉表头 | 资料标签 |
| --- | --- | --- | --- | --- |
| 客户星级 | 可编辑 | 可编辑 | 不显示 | 可编辑 |
| 客户分组 | 可编辑 | 可编辑 | 不显示 | 可编辑 |
| 负责人 | 标签“跟进人”，可编辑，无“未分配” | 标签“负责人”，可编辑 | 不显示 | 标签“负责人”，可编辑，含“未分配” |
| 跟进人（负责人+共享成员） | 不显示 | 标签“跟进人”，只读 | 不显示 | 不显示（共享入口在“更多操作”） |
| 客户阶段 | 只读（默认隐藏） | 只读 | 不显示 | 可编辑 |
| 客户标签 | 只读（默认隐藏） | 可编辑 | 不显示 | 可编辑 |
| 客户分类 `customerType` | 只读 | — | — | 可编辑 |
| 客户类型 `businessType` | 只读（默认隐藏） | — | — | 可编辑 |
| 商机与交易页顶部“负责人” | — | 只读 | 只读 | — |

关键位置：

- 列表列：`apps/app/app/(app)/[slug]/companies/companies-table.tsx`（`companyColumns` 内各 `id`）。
- 详情：`apps/app/components/crm/record-sheet/company-sheet.tsx`（`profile=` 表头、`statsContent`、`CompanyOverview` 资料页）。
- 页面/抽屉表头差异：`apps/app/components/crm/record-sheet/record-parts.tsx`，`profile` 只在 `surface === "page"` 渲染。
- 单元格编辑基件：`packages/ui/src/components/customer-cell-edit.tsx`（`CustomerCellEditTrigger`、`CustomerCellEditScope`）。
- 已有编辑器：`customer-star-editor.tsx`、`customer-group-editor.tsx`（`variant="cell"`）、`customer-owner-editor.tsx`、`customer-stage-picker.tsx`、`customer-tag-editor.tsx`、`customer-business-type-picker.tsx`、`customer-follower-names.tsx`、`customer-share-following.tsx`、`customer-following-members.tsx`。
- 列表接口：`apps/api/src/companies/companies.service.ts`（`CompanyRow` 类型约 L140，`select` 约 L340，映射约 L420）。跟进成员读接口 `companies.followingMembersList` → `customer-following-members.service.ts#list`。

## 3. 执行批次

### A 批：统一“跟进人/负责人”（依赖 D1、D2）

A1（按 D1）

- API：`companies.list` 的行增加 `followers: { id; name }[]`，规则与 `CustomerFollowingMembersService.list` 一致（负责人在首位，其后为 `followingMembers` 按 `createdAt, userId`；仅私海且未进回收站时有共享成员）。抽一个共享函数，不要复制规则。改 router 输出后运行 `bun run --filter=api trpc:generate`，并保留生成的 `src/generated/server.ts`。
- 列表 `owner` 列：标题“跟进人”，显示 `followers` 名字（多人用“、”，超宽截断，`title` 显示全名）。编辑入口打开“共享跟进”流程；负责人修改仍用 `CustomerOwnerEditor`，入口可放在同一单元格的下拉里，两项分开写清楚。排序仍按负责人姓名，标题悬停提示说明。
- 详情页表头：“跟进人”行显示同一份名单，并给出编辑入口（同上）；“负责人”事实行保留可编辑。
- 文案：中/繁/英一致。英文 “Followers” 与 “Owner” 区分；繁体词条加进 `apps/app/lib/traditional-ui-text.ts`。

A2（按 D2）

- `CustomerOwnerEditor` 下拉首项加“未分配”（`ownerId: null`），文案与资料页一致（`common.unassigned`），资料页不变。API 行为不改。

A3

- 商机与交易页顶部 `statsContent` 的“负责人”改用 `CustomerOwnerEditor`（权限不变）。

### B 批：显示处补就地编辑（不依赖决定）

- 详情页表头“客户阶段”：用 `CustomerStagePicker` + `companies.update { customerStageId }`。注意表头位于 `CompanySheet` 外层，没有资料页的 `update`；参照 `CustomerStarEditor`，新建自带 mutation 的小组件（如 `customer-stage-editor.tsx`），并沿用资料页的重复客户确认（`useCustomerDuplicateConfirmation`）是否需要：阶段不触发查重则不需要，先核实 `companies.update` 的查重条件再决定。
- 列表列行内编辑，全部使用 `CustomerCellEditScope` 阻止冒泡、`CustomerCellEditTrigger` 悬停铅笔：
  - `customerStage`：阶段选择器；
  - `tags`：`CustomerTagEditor`（必要时加 `variant="cell"`，与分组编辑器做法相同）；
  - `customerType`：下拉，选项与资料页 `customerTypeOptions` 共用同一来源（抽出共享函数，不复制）；
  - `businessType`：`CustomerBusinessTypePicker`。
- 权限：与资料页同一判定（`useRecordAccess("company", id).can("update")`，负责人另需 `assign`）。无权限时只显示值，不显示铅笔。
- 每行编辑器共享同一个 `access.recordPermissions` 查询（同一 key 去重），不要新增每行额外请求；若新增编辑器引入新查询，只在打开时 `enabled`。

### C 批（单独立项，可后做）：抽屉表头补阶段/分组/星级

- 原站抽屉“资料”表头有客户阶段、客户分组、客户星级、评分。本地抽屉不渲染 `profile`。在 `record-parts.tsx` 为 `surface === "sheet"` 增加一行紧凑事实区（复用 B 批的编辑器），不改变抽屉入口语义。
- 评分无数据来源（见批次 16），不做，不放占位。
- 做前先读 `docs/plan/customer-drawer-visual-handoff-r53-batch19.md` 与批次 17、18 的抽屉布局约束。

## 4. 验收

每批都要：

1. `bun run check-types`（`packages/ui`、`apps/app`，改 API 时加 `apps/api`），`bunx biome check` 改动文件。
2. 改 API 时补 `apps/api` 单元测试（followers 顺序、公海/回收站为空、负责人去重），文件名按 `*.spec.ts`；需要数据库的写 `*.integration.spec.ts` 并用 runner 自有库。
3. QA 构建与切换：复制 `.scratch/r53-batch20/build.mjs`、`prepare-qa.mjs`、`start-qa.mjs` 到 `.scratch/r53-batch21/`，改构建目录名（如 `.next-customer-edit-r53-batch21-qa-r1`）与输出目录 `aicrm-r53-batch21`。QA 为 3320/3012，合成数据，可写入；**改过的值必须改回**。
4. 浏览器实测（参照 `.scratch/r53-batch20/verify-edit.mjs`）：每个新编辑点击保存→读回→恢复；编辑不打开抽屉；行点击仍打开抽屉；列表、详情表头、资料页三处值在一次修改后一致（无需刷新）。
5. 检查简体、繁体、英文各一次，以及 1408×800 与 390 宽；文档无横向溢出。
6. 主预览 3200：复制 `.scratch/r53-batch20/build-main.mjs`、`switch-main.mjs`，把 `switch-main.mjs` 中断言的旧构建目录改为 `.next-customer-list-r53-batch20-r1`，**先 `mkdir -p` 输出目录的 `main-r1`**（批次 20 因缺目录失败过一次，失败点在停进程之前）。主预览只切换与读回，不做编辑写入；确认四项开关 false、Agent 未启动、业务四表摘要前后一致、根 `.env` 哈希不变。

## 5. 交付

- 每批写 `docs/plan/customer-...-handoff-r53-batch21.md`（或 21a/21b），并在 `docs/plan/customer-detail-parity-current.md` 顶部加一行指针。
- 交接中列出：原站依据（如无新取证，写明沿用 S1/S3 与批次 19 记录）、修改文件、构建目录与 BUILD_ID、验收表、未做项。
- 不把本地适配写成原站事实；评分、多跟进人权限细节等无证据处标为本地决定。
