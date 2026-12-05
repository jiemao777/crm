# 客户详情交接：r34（第 2 项：客户列表剩余交互 · 盘点与部分验收）

## 本轮范围

按清单第 2 项逐条核对客户列表交互。预览仍被另一会话占用（`.next-customer-owner-20261019-r1` / `gTQR8cnitoNo6se2mH_ed`），无法在真实列表页验收，改用现有隔离 harness 与代码核对。

## 已实测（`customer-selection.browser-server.ts`，127.0.0.1:2376）

| 交互 | 结果 |
| --- | --- |
| 列头排序 | 点「客户名称」：`aria-sort=ascending`，行序 A,B；再点变 `descending`，行序 D,C |
| 分页 | 「Next」后进入第 2 页（B,A），「Previous」变为可用 |
| 表格结构 | 存在「排序」「列设置（2）」「国家筛选」控件与首列「选择本页客户」复选框 |

截图：`list-harness.png`、`list-sort-menu.png`。

## 代码核对结果

| 子项 | 现状 |
| --- | --- |
| 搜索类型 | 顶栏 `GlobalSearchBar` 有「搜索类别」下拉，`ui-b2-frame.spec.tsx` 有对应断言 |
| 排序 | `DataTable` 列头按钮 + `aria-sort` + 「排序」下拉；已实测 |
| 分页 | `TablePagination`；已实测 |
| 每页条数 | `TablePagination` 提供 20/50/100；`customer-list-b1.spec.tsx` 覆盖 `pageSize` 解析与回退 |
| 横向滚动 | `DataTable` 容器 `overflow-auto`（代码） |
| 固定列 | **仅右侧操作列 `sticky right-0`；左侧名称列没有固定**（确认差异） |
| 关注状态 | 表格首列 `CustomerFollowButton`（代码），未在浏览器点验 |
| 客群侧栏 | `CustomerWorkspace` 折叠/展开；`ui-b2-frame.spec.tsx` 已覆盖「折叠未选维度但保留可达」 |

## 结论

- **已完成**：排序、分页、每页条数（含参数校验）、搜索类型、侧栏折叠均有代码或测试证据。
- **仍有差异**：左侧固定列缺失（OKKI 名称列随横向滚动固定）。未直接实现：需要在能实际打开列表页时确认复选框列/展开列的偏移与层级，避免盲改造成错位。
- **暂未验证**：横向滚动与固定列的视觉效果、关注按钮点击、真实页面上的侧栏展开收起（受预览占用限制）。

## 下一步

1. 预览释放后：切换最新构建，实测列表横向滚动、左侧固定列偏移、关注状态、侧栏。
2. 依据实测实现左侧固定列（复选框 + 名称列组合固定）。
