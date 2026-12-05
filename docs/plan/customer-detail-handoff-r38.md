# 客户详情交接：r38（第 5 项：客户详情顶部和侧栏）

## 本轮范围

第 5 项「客户详情顶部和侧栏」：标题、长公司名、负责人、标签、快捷操作、折叠区域、详情内编辑弹窗。预览仍被另一会话占用，本轮做代码修正 + 渲染测试。

## 修复：详情页大标题不换行

`packages/ui/src/components/customer-record-page-header.tsx` 的 `h1` 只有 `min-w-0`，超长且无空格的客户名会撑破标题行；抽屉标题（`wrap-anywhere`）与侧栏资料卡（`break-words`）本来就会换行，页面标题是唯一漏的。

改为 `wrap-anywhere min-w-0`，与抽屉标题一致。

## 新增测试

`apps/app/test/customer-detail-header.spec.tsx`（2 测试 6 断言）：

- 超长客户名在页面标题上带 `wrap-anywhere` 并保留操作按钮；
- 资料卡标题保留 `break-words`、标题操作与 meta 项。

## 代码核对（其余子项）

| 子项 | 现状 |
| --- | --- |
| 标题 | 页面用 `CustomerRecordPageHeader`，抽屉用 `DetailSheetHeader`（`wrap-anywhere`），本轮补齐页面侧 |
| 长公司名 | 页面标题、资料卡标题、抽屉标题均已换行；列表名称列 `truncate` |
| 负责人 | `OwnerCell`（stats、资料卡、资料页） |
| 标签 | 页面资料卡 `CustomerTagEditor display="chips"`（含添加按钮）；资料页同样 |
| 快捷操作 | 头部 actions（编辑、写邮件、更多）；`titleAction` 支持资料卡内操作 |
| 折叠区域 | `DetailSheetSection collapsible`（公司常用信息、其他信息、跟进信息、系统信息）用 `<details>` |
| 详情内编辑弹窗 | `CustomerProfileEditor`（r21 集中编辑，r23 浏览器验证过可覆盖抽屉） |

## 构建与测试

- `check-types` 通过；生产构建 `.next-customer-tabs-r38` / `E8N65u6qh-1yA8qD3y8La` 成功。
- app 测试 **445 通过 / 4 失败**（4 项仍为并发改动导致）。
- 未切换：预览仍被 `.next-customer-owner-20261019-r1` 占用。

## 仍未验证

1. 真实页面上的长公司名换行、负责人/标签/快捷操作、折叠区域的视觉效果（需预览）。
2. 详情内编辑弹窗在页面模式（非抽屉）下的回归。
