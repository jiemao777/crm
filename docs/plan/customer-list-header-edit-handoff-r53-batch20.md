# r53 批次 20：客户列表表头对齐与列表/详情行内编辑

日期：2026-10-21。用户反馈：表头仍与原站不同；客户星级、分组、跟进人无法编辑。未提交 commit。

## 原站依据

S1 客户列表截图与 S3 表格测量（1408×590）逐像素取样：

| 项目 | 原站 |
| --- | --- |
| 列分隔 | 表头每个数据列右侧 1px 竖线（约 `#EBEBEB`），高约 1.6em、垂直居中；数据行无竖线 |
| 排序图标 | 单元格最右侧上下双三角，未激活 `#BFBFBF`，激活方向 `#0A6AFF` |
| 当前排序列 | 表头底色 `#F5F5F5`（其他列 `#FAFAFA`） |
| 表头底线 | 1px `#EBEEF5` |
| 操作列 | 右固定，左侧约 8px 渐隐阴影 |
| 文字缩进 | 单元格左内边距 10px |
| 公司名称列 | 宽 160px |

## 本地修改

- `packages/ui/src/styles/globals.css`：新增 `--customer-table-header-sorted`（OKKI 主题 `#F5F5F5`，其余主题与暗色用 `color-mix`）。
- `packages/ui/src/components/data-table.tsx`（仅 `density="customer"`）：表头列分隔、底线、排序列底色、右侧双三角排序图标（`CustomerSortCaret`）、单元格 10px 内边距、操作列左侧阴影；其它密度不变。
- `apps/app/app/(app)/[slug]/companies/companies-table.tsx`：公司名称列 200→160px；客户分组、跟进人单元格改为可编辑。
- 新增 `packages/ui/src/components/customer-cell-edit.tsx`：悬停行显示铅笔图标的单元格编辑触发器；编辑区域阻止冒泡，不触发行打开抽屉。
- `apps/app/components/crm/customer-group-editor.tsx`：新增 `variant="cell"`，复用原分组弹窗与 `customerSettings.assignGroups`。
- 新增 `apps/app/components/crm/customer-owner-editor.tsx`：成员搜索下拉，沿用详情「资料」页同一写入 `companies.update { ownerId }`，需 `update` 与 `assign` 权限。
- `record-sheet/company-sheet.tsx`：完整详情页表头的客户分组、客户星级（原为禁用）、跟进人改为可编辑。
- 繁体文案补「编辑跟进人」「跟进人已更新」。

客户星级在列表中原本已可编辑，本批确认可用。抽屉「资料」页的阶段/分组/星级/跟进人原本即可编辑，未改。

## 验收

| 项目 | 结果 |
| --- | --- |
| 类型检查 | `@crm/ui`、`app` 通过；biome 检查改动文件通过 |
| QA 构建 | `.next-customer-list-r53-batch20-qa-r1` / `XGMcCHzrVMViz3Njdjp5Q`，3320 已切换 |
| 列表星级 | 点第 2 星保存成功，未打开抽屉；已恢复为原 4 星 |
| 列表分组 | 悬停显示铅笔，点击打开分组弹窗，未打开抽屉 |
| 列表跟进人 | 下拉列出成员，改为另一成员后读回，再改回 `quality-owner` |
| 行点击 | 其它单元格点击仍打开抽屉 |
| 主预览 | `.next-customer-list-r53-batch20-r1` / `-dTAj0i3sO2GafWDfVt9K`，3200 已切换；四项开关 false，Agent 未启动；业务四表摘要切换前后一致；根 `.env` 未变 |

主预览只做了切换和读回，未在主库做编辑写入；写入验收均在 QA 合成数据完成。

## 未做

- 客户阶段列（默认隐藏）未做行内编辑。
- 跟进人编辑为单一负责人；原站多跟进人编辑对应本地「共享跟进」，仍在「更多操作」里。
- 未在繁体、英文与 390px 宽下单独截图。
