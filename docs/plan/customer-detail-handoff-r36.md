# 客户详情交接：r36（第 3 项：筛选与表格设置的组合状态）

## 本轮范围

第 3 项「筛选和表格设置的组合状态」：多条件筛选、已选条件、重置、列显隐、列排序、保存后重开。预览仍被另一会话占用，验证在隔离 harness 完成。

## 修复

`packages/ui/src/components/data-table.tsx`：

- 抽出 `clearAllFilters()`：清除全部 facet **并且重置标签页**（此前 `onClear` 只清 facet，标签页筛选残留，导致「已选条件」计数与清除结果不一致）。
- 紧凑工具栏（客户列表使用）改用它；**普通工具栏新增「清除筛选 (N)」按钮**（仅在有激活条件时显示，含 facet 与标签页计数）。

## 隔离 harness 验收

`customer-selection.browser-server.ts`（127.0.0.1:8221），fixture 扩展为两个 facet（国家、地区）+ 两个标签页 + 列设置：

| 场景 | 结果 |
| --- | --- |
| 组合条件 | 选「我的客户」+ 美国 + 亚太 → 「清除筛选(3)」出现，状态 `{tab:mine, country:US, region:APAC}` |
| 重置 | 点「清除筛选」→ `{tab:all, country:all, region:all}`，按钮消失 |
| 列显隐 | 打开「列设置」→ 取消「国家地区」→ 表头从 3 列变 2 列，`国家地区` 消失 |
| 列排序 | 代码存在（`ColumnOrderControl`，由客户列表传入 `columnOrder`），harness 未接线，未实测 |
| 保存后重开 | 依赖 `companies.saveListPreference` + 列表偏好回读，需真实页面，未实测 |

截图：`filters-combined.png`、`filters-cleared.png`、`columns-hidden.png`。

## 状态

- `check-types` 通过；app 测试 **443 通过 / 4 失败**（4 项仍来自并发改动）。
- 未构建、未切换：本轮只改 UI 组件与测试 fixture；构建可在需要上线时执行，预览仍被 `.next-customer-owner-20261019-r1` 占用。

## 仍未验证

1. 列排序的实际拖动/上下移动效果与保存后的顺序。
2. 列偏好在真实列表「保存后重新打开」的持久化。
3. 真实列表页上的多条件筛选与清除（含紧凑工具栏）。
