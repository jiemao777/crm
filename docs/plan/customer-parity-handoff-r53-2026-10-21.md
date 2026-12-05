# r53 客户模块交接（2026-10-21 汇总）

覆盖批次 18（抽屉视觉，部分）、19（资料排版）、20（表头与行内编辑）、21A（跟进人统一）、21B（显示处就地编辑）。未提交 commit。

## 1. 当前运行环境

| 环境 | 端口 | 构建目录 | BUILD_ID |
| --- | --- | --- | --- |
| 主预览 | 3200 / API 3001 | `.next-customer-list-r53-batch20-r1` | `-dTAj0i3sO2GafWDfVt9K` |
| QA | 3320 / API 3012 | `.next-customer-edit-r53-batch21-qa-r3` | `M-7PeH-dofB4bzOawhVKe` |

- 四项开关全部 `false`：`MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED`。
- 根 `.env` SHA256 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397` 未变。
- git HEAD `502d5c9`，工作区 1898 项未提交（仓库本身长期未提交，不是本批引入）。
- 主预览**尚未切到批次 21**：21A/21B 只在 QA 验证。

## 2. 已完成并通过验收

### 批次 19：抽屉「资料」排版对齐

原站实测：字段标签 14px/20px、值 14px/`rgb(51,51,51)`、分组标题 16px/600、行距 63px、标签在值上方。

改动 `detail-sheet.tsx`（`SECTION_TITLE`、`PROPERTY_ROW` 改堆叠、`PROPERTY_LABEL` 14px）、`inline-field.tsx`、`customer-source-picker.tsx`（来源空态 placeholder）。

QA 实测：标签 14/20、值 14、标题 16/24 600、行距 62px，无横向溢出。

### 批次 20：列表表头与原站对齐 + 列表/详情行内编辑

- 表头列分隔线、排序双三角、当前排序列底色、单元格 10px 内边距、操作列阴影（`data-table.tsx` + `globals.css`）。
- 列表客户分组、跟进人、星级可编辑；新增 `customer-cell-edit.tsx`、`customer-owner-editor.tsx`；分组编辑器加 `variant="cell"`。

### 批次 21A：统一“跟进人/负责人”

- 接口：`companies.list`/`byId` 输出 `followers`（负责人首位 + 共享成员），共享规则在 `customer-followers.ts`，测试 `customer-followers.spec.ts` 5 项通过。
- 负责人下拉含“未分配”。
- 列表「跟进人」列改为 `CustomerFollowersEditor`（整份名单 + 共享跟进入口）；英文列名 `Followers`，繁体 `跟進人`。
- 详情页表头「跟进人」、商机与交易顶部「负责人」均可编辑（既有实现）。

QA 证据：未分配 → DB `ownerId` NULL → 资料页显示未分配 → 已改回；临时插入共享成员后列表与详情页均显示 `quality-owner、R53-B4 接收成员` → 已删除（0 残留）；390 宽无横向溢出。

### 批次 21B：显示处补就地编辑

`companies-table.tsx` 四个只读列改用既有编辑器：阶段 `CustomerStageEditor`、标签 `CustomerTagEditor display="cell"`、分类 `CustomerTypeEditor`、类型 `CustomerBusinessTypeEditor`。详情页表头阶段原本已可编辑。

QA 证据：
- 分类往返：`LEAD → BUYER`，列表与资料页一致，抽屉未打开；已恢复 `LEAD`。
- 阶段/标签/类型：入口与菜单可用，未做写入往返。

## 3. 未完成 / 证据不足

| 项 | 状态 |
| --- | --- |
| 动态卡片间距、文档/历史字体层级 | 未取原站数值，未改 |
| 原站「商机&交易」标签截图 | 点击被左侧「交易」导航截获，未取到 |
| 抽屉表头补阶段/分组/星级（C 批） | 未开始；评分无数据来源，不做 |
| 阶段写入往返 | QA 客户阶段字典为空，只有「未设置」 |
| 标签写入往返 | 未做 |
| 客户类型写入往返 | 未做 |
| 主预览切换（批次 21） | 未做，仍为批次 20 构建 |
| 繁体/英文/390 宽全量截图 | 只做了跟进人列的头文字与 390 无溢出 |
| 助手英文空态统一 | 未做 |

## 4. QA 数据状态（合成数据，均可重建）

- `customerListPreference` 已清空（批次 15 验收时删除 5 条）。
- `customerFollower` 临时插入一行 `r53-b4-target`，已删除，无残留。
- `company.cmvhjrm72000gk8u8992am7sv` 的 `customerType` 已从 `BUYER`/`CUSTOMER` 恢复为 `LEAD`。
- 该客户的 `ownerId` 已恢复为 `dev-7175616c6974792d6f77`。

## 5. 下一步建议（按顺序）

1. 在 QA 建 2 个客户阶段选项 → 跑阶段往返（列表 / 详情表头 / 资料三处一致）→ 删除选项。
2. 标签往返：加一个标签 → 列表 chips → 移除。
3. 客户类型往返（阶段/标签同样的三步）。
4. 把 21A+21B 一起切主预览（复制批次 20 的 `build-main.mjs`、`switch-main.mjs`，先建输出目录 `main-r1`），只读核验：四项开关、业务四表摘要、`.env` 哈希。
5. 再进 C 批：抽屉表头补阶段/分组/星级（复用 `CustomerStageEditor`、`CustomerGroupEditor`、`CustomerStarEditor`）。

## 6. 规则提醒

- 不提交 commit、不访问原站（crm.xiaoman.cn）、不改根 `.env`、不开四项开关。
- 代码不写注释；共享视觉只在 `packages/ui` 扩展。
- QA 可写但**改过的值必须改回**；主预览只读。

## 7. 相关文档

- [批次 19 抽屉视觉](customer-drawer-visual-handoff-r53-batch19.md)
- [批次 20 表头与行内编辑](customer-list-header-edit-handoff-r53-batch20.md)
- [批次 21 计划](customer-edit-consistency-plan-r53-batch21.md)
- [批次 21A/21B 交接](customer-followers-unify-handoff-r53-batch21.md)
- [批次 18 抽屉（未完成）](customer-drawer-visual-handoff-r53-batch18.md)
