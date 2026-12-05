# 客户详情交接：r35（第 2 项：左侧固定列）

## 本轮范围

第 2 项「客户列表剩余交互」补上**左侧固定列**：复选框列 + 名称列在横向滚动时固定。上一轮已确认其余交互（排序、分页、每页条数、搜索类型、侧栏折叠）有代码或测试证据。

## 改动

- `packages/ui/src/components/data-table.tsx`
  - `DataTableColumn` 新增 `pinned?: "left"`；
  - 计算前导宽度（选择列 48/40px + 展开列 40px）与每个固定列的 `left` 偏移（按 `widthPixels ?? 160` 累加）；
  - 表头 `th`、单元格 `td` 加 `sticky z-[2]/[3]` + 对应 `left`，并补背景（表头 `bg-customer-table-header`、表体 `bg-card` 与行 hover 背景），避免滚动内容透出；
  - 显示固定列时，选择列与展开列一并固定；右侧操作列的既有 `sticky right-0` 不变。
- `apps/app/app/(app)/[slug]/companies/companies-table.tsx`：名称列 `pinned: "left"`、`widthPixels: 200`。
- `apps/app/test/customer-selection.browser.tsx`：新增 520px 宽的固定列表格（名称列 + 6 个扩展列 + 选择列 + 操作列），用于横向滚动验收。

## 实际打开验收（harness，127.0.0.1:8520）

容器宽 516px、表宽 1236px，滚动 300px 后：

| 元素 | 滚动前 left | 滚动后 left |
| --- | --- | --- |
| 选择列（`sticky z-[2]`，`left:0px`） | 2 | 2 |
| 名称列（`sticky z-[2]`，`left:40px`） | 42 | 42 |
| 第 3 列（未固定） | -77 | 移出视口 |

表头同样固定（2 / 42 不变）。截图：`pinned-columns.png`。

## 构建与测试

- `check-types` 通过。
- 生产构建 `.next-customer-tabs-r35` / `PuhShVREEUPsdnoifYDxI` 成功（`.env` 未变、`next-env.d.ts` 已恢复）。
- app 测试：**443 通过 / 4 失败**，4 项仍为并发改动（`customer-workspace.tsx`、`customer-detail-tabs.ts`）导致，非本轮引入。
- **未切换**：运行时仍被另一会话占用（`.next-customer-owner-20261019-r1` / `gTQR8cnitoNo6se2mH_ed`）。

## 第 2 项状态

| 子项 | 状态 |
| --- | --- |
| 排序 | 已实测（asc/desc + aria-sort） |
| 分页 | 已实测（Next/Previous） |
| 每页条数 | 代码 + 参数测试 |
| 搜索类型 | 代码 + `ui-b2-frame` 断言 |
| 横向滚动 | 代码 + 本轮实测（1236 > 516） |
| 固定列 | **本轮实现并实测（左选/名称；右操作列原有）** |
| 关注状态 | 代码存在（`CustomerFollowButton`），真实页面点击未验 |
| 客群侧栏展开收起 | `ui-b2-frame` 测试覆盖，真实页面未验 |

## 仍未验证

1. 真实客户列表页上的固定列与真实列宽、真实数据的视觉效果（受预览占用限制）。
2. 关注按钮点击与侧栏在真实页面的表现。
