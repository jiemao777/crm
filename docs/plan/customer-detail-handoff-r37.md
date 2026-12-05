# 客户详情交接：r37（第 4 项：新建与编辑客户表单）

## 本轮范围

第 4 项「新建与编辑客户完整表单」。预览仍被另一会话占用（`.next-customer-owner-20261019-r1`），本轮做代码修正 + 合同测试，浏览器验收待预览释放。

## 修复：新建客户缺少「国家/地区、城市」

原本 `companyCreateInput` 完全没有国家/城市字段，新建表单也无处填写；编辑表单却有（r21 起）。本轮补齐：

- `apps/api/src/companies/companies.contracts.ts`：`companyCreateInput` 增加 `country`、`city`（trim、≤100、nullable/optional）。
- `apps/api/src/companies/companies.service.ts`：创建时写入 `country`、`city`（空串转 `null`）。
- `apps/app/app/(app)/[slug]/companies/create-company-sheet.tsx`：新增「国家/地区」「城市」输入，提交时 `trim() || null`，成功后清空。
- 新增 `apps/api/test/company-create-location.spec.ts`：2 测试 5 断言（trim 生效、可选、超长拒绝、null 允许）。

## 新建/编辑表单核对（代码层面）

| 检查点 | 新建 | 编辑 |
| --- | --- | --- |
| 弹窗内滚动 | 有（`flex-1 overflow-y-auto px-4`） | 有（`DialogContent scrollable`） |
| 底部按钮 | 提交 + 取消；名称空、无权限、公海分组未选、提交中均禁用 | 保存 + 取消 + 清空/放弃确认 |
| 必填校验 | 名称非空才可提交；服务端 zod `min(1)` | 空名称拒绝并提示 |
| 错误提示 | 失败 toast + 重复客户确认弹窗 | 对话框内错误 + 重复确认 |
| 下拉/选择器 | 客户分类、类型、阶段、来源、采购意向、年采购额、主营产品、负责人、公海分组 | 同左 + 自定义字段 |
| 标签 / 自定义字段 | **不支持**（create 合同无 tagIds/customFields） | 支持（标签弹窗 + 自定义字段段） |
| 长内容 | 无长文本字段（描述在编辑里） | 公司简介 textarea，无硬截断 |

## 构建与测试

- `check-types`（app、api）通过；生产构建 `.next-customer-tabs-r37` / `Aipy7_EgLqQ7lVB_c5BxA` 成功。
- app 测试 **443 通过 / 4 失败**（4 项仍为并发改动 `customer-workspace.tsx`、`customer-detail-tabs.ts` 导致）。
- 未切换：预览仍被占用。

## 仍未完成

1. 新建表单的浏览器验收（含国家/城市新字段、长内容滚动、错误提示）。
2. 新建时设置标签与自定义字段：需要 create 合同与服务端支持，属于功能扩展，未做。
3. 编辑表单在本轮未回归（r21 已做），待预览释放后一并复验。
