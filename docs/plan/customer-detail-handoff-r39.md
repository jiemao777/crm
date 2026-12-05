# 客户详情交接：r39（第 6 项：联系人页面与弹窗）

## 本轮范围

第 6 项「联系人相关页面和弹窗」：联系人列表、新建、编辑、详情、主要联系人标记；有数据与空状态。预览仍被另一会话占用，本轮做代码修正 + 构建。

## 修复：联系人列表没有「主要联系人」标记

- `apps/api/src/contacts/contacts.service.ts`
  - 列表查询的 `company` 选择加入 `primaryContactId`；
  - 行映射新增 `isPrimaryContact`；
  - `ContactRow` 类型补 `isPrimaryContact: boolean`。
- `apps/app/app/(app)/[slug]/contacts/contacts-table.tsx`：名称列在联系人名后加「主 / Primary」徽标（`Badge variant="tag"`）。
- 重新生成 tRPC 类型（`bun run trpc:generate`），使 `contacts.list` 行类型带上新字段。

## 代码核对（其余子项）

| 子项 | 现状 |
| --- | --- |
| 联系人列表 | `contacts-table`：名称/职位/邮箱/公司/负责人/创建时间/最近活动；搜索、筛选、排序、分页 |
| 空状态 | `DataTable` 空态文案（`contact.empty` 由页面传入） |
| 新建 | `create-contact-sheet`：姓名或邮箱二选一才可提交、公司/负责人选择、重复确认、失败 toast、弹窗内滚动、底部提交/取消 |
| 编辑 | 联系人抽屉内联编辑（`contact-sheet`） |
| 详情 | 联系人抽屉：资料、动态、日程等；含「主要联系人」徽标与「设为主要联系人」按钮（有公司且非主要时） |
| 主要联系人标记 | 详情已有；**列表新增徽标（本轮）** |

## 构建与测试

- `check-types`（api、app）通过；生产构建 `.next-customer-tabs-r39` / `g520GETSSf40yGti_Xzf3` 成功。
- app 测试 **445 通过 / 4 失败**（仍为并发改动导致）。
- 未切换：预览仍被 `.next-customer-owner-20261019-r1` 占用。

## 仍未验证

1. 联系人列表徽标、空状态与新建弹窗的真实浏览器表现（需预览）。
2. 详情页「设为主要联系人」点击后的列表刷新（代码上走 `cache.company`，未实测）。
3. 新建联系人的长内容与错误提示视觉。
