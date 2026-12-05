# r53 批次 21A：统一“跟进人/负责人”（进行中）

日期：2026-10-21。按 [批次 21 计划](customer-edit-consistency-plan-r53-batch21.md) 执行 A 批。未提交 commit。

## 代码核对结果（开工时已存在）

计划里 A 批多数项在代码中**已实现**，本轮先核对再补齐：

| 项 | 状态 | 位置 |
| --- | --- | --- |
| 列表接口返回跟进成员名单 | 已存在 | `apps/api/src/companies/customer-followers.ts`（`customerFollowers`、`customerFollowingMembersSelect`）；`companies.service.ts` 列表与 `byId` 均输出 `followers` |
| 顺序规则（负责人首位、去重、公海/回收站无共享成员） | 已存在且有测试 | `apps/api/test/customer-followers.spec.ts`（5 项） |
| 负责人下拉“未分配” | 已存在 | `customer-owner-editor.tsx` 的 `CustomerOwnerOptions`（`UNASSIGNED`） |
| 详情页表头“跟进人”可编辑 | 已存在 | `company-sheet.tsx` `profile` 行使用 `CustomerFollowersEditor` |
| 商机与交易顶部“负责人”可编辑 | 已存在 | `company-sheet.tsx` `statsContent` 使用 `CustomerOwnerEditor` |

## 本轮改动

- `apps/app/app/(app)/[slug]/companies/companies-table.tsx`：列表“跟进人”列由单一负责人编辑器改为 `CustomerFollowersEditor`，显示整份名单（负责人 + 共享成员，`、` 分隔），编辑入口内含负责人选择与“共享跟进”。

## 验收

| 项目 | 结果 |
| --- | --- |
| 类型检查 | `apps/app`、`apps/api` 通过 |
| 单元测试 | `customer-followers.spec.ts` 5 项通过 |
| QA 构建 | `.next-customer-edit-r53-batch21-qa-r1` / `PNp5x9ltqaSoPAFkSBIOl`，3320 已切换 |
| 列表列 | 表头“跟进人”，单元格显示“编辑跟进人 / quality-owner”，行点击不打开抽屉 |
| 跟进人下拉 | `跟进人 / 添加跟进人（共享客户） / 修改负责人`（子菜单含“未分配”） |
| 未分配往返 | 选“未分配” → DB `ownerId` 变 NULL → 资料页“负责人：未分配” → 已改回 `dev-7175616c6974792d6f77` |
| 多人名单 | 插入一条共享成员 → 列表 `quality-owner、R53-B4 接收成员`，完整详情页表头同样两名字 → 已删除，`customerFollower` 无残留 |
| 英文 | 列名 `Followers`（构建 r2 修正，原为 Owner） |
| 繁体 | 列名 `跟進人` |
| 390 宽 | 无文档横向溢出 |
| 控制台 | 无错误 |

QA 构建 r2：`.next-customer-edit-r53-batch21-qa-r2` / `av4tiTg-z2W5VWjY9Aku2`。

**未完成**：主预览切换（本批未动 3200，仍为批次 20 构建）。

## 已知问题

- `bunx biome check apps/app/.../companies-table.tsx` 报 4 个 `noNonNullAssertion` 错误（第 524、570 行），属既有代码，不是本轮引入。

## 下一步

1. 用文本定位（`getByText("编辑跟进人")`）打开下拉，验证“未分配”和“共享跟进”两项；在 QA 给一个客户加共享成员后确认列表显示多人名单，再移除恢复。
2. 写入往返：负责人改“未分配”→列表/详情表头/资料页三处一致→改回。
3. 三语 + 390 宽截图。
4. 主预览切换（只读）并确认四项开关、业务摘要、`.env` 不变。
5. 之后再做 B 批（详情表头阶段可编辑、列表阶段/标签/分类/类型行内编辑）与 C 批（抽屉表头补阶段/分组/星级）。

## 批次 21B：显示处补就地编辑（本轮）

`companies-table.tsx` 四个只读列改为行内编辑（复用既有编辑器，未新增组件）：

| 列 | 编辑器 |
| --- | --- |
| 客户阶段 | `CustomerStageEditor`（`customer-field-editors`） |
| 客户标签 | `CustomerTagEditor display="cell"` |
| 客户分类 | `CustomerTypeEditor`（含重复客户确认） |
| 客户类型 | `CustomerBusinessTypeEditor` |

详情页表头“客户阶段”原本已用 `CustomerStageEditor`，未改。

### 验收（QA `.next-customer-edit-r53-batch21-qa-r3` / `M-7PeH-dofB4bzOawhVKe`）

| 项目 | 结果 |
| --- | --- |
| 阶段单元格 | 悬停出现“编辑客户阶段”，点击打开阶段菜单（显示“未设置”），未打开抽屉 |
| 分类单元格 | 打开菜单：潜在客户 / 买家 / 经销商 / 代理商 / 客户 |
| 标签单元格 | 存在“编辑客户标签”入口 |
| 抽屉 | 编辑单元格期间未打开（`sheet-content` 计数 0） |
| 控制台 | 无错误 |

**未完成**：四类编辑的写入往返（改值→列表/详情/资料一致→改回）尚未执行；本次只验证了入口与菜单。`biome check` 在该文件的 4 个既有 `noNonNullAssertion` 仍在。

### 写入往返（补验）

| 项目 | 结果 |
| --- | --- |
| 分类写值 | 客户 `cmvhjrm72000gk8u8992am7sv` 由 `LEAD` 改为 `BUYER`，接口成功后 DB 立即为 `BUYER` |
| 资料页 | 抽屉「资料」显示 `客户分类 买家`，与列表一致 |
| 抽屉 | 编辑期间未打开（`sheet-content` 计数 0） |
| 恢复 | 脚本按“原值=买家”推断导致改成了 `CUSTOMER`，已用 DB 直接恢复为 `LEAD` 并确认；这是脚本判断问题，不是产品缺陷 |

阶段、标签、客户类型三类只验证了入口与菜单，未做写入往返。
