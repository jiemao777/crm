# r53 批次 2 交接：普通筛选与表格设置

> 2026-10-20 最新状态：批次 2 已验收，批次 3 指标布局、卡片间距和字体角色修正已完成主预览 3200 / QA 3320 验收，未提交 commit。最新构建、适配边界及证据见 [批次 3 完成交接](customer-analytics-handoff-r53-batch3.md)。以下暂停及旧构建记录仅为历史。

日期：2026-10-20。范围：客户列表普通筛选可支持字段、表格设置面板、显示开关、列设置弹窗。批次 1 已验收，后续按 [r53 执行交接资料](customer-parity-execution-handoff-r53.md) 进入批次 3。

## 本批结论

普通筛选和表格设置已完成本地可支持范围的对齐，并在独立生产构建上实际打开验证。高级筛选、更多时间/文本字段和“应用到其它客群”仍缺少查询或写入契约，保持不渲染，不添加空控件。

- 普通筛选恢复“标签在上”的字段布局；字号 14px、行高 22px、标签间距 8px、行间距 18px。实测字段间距 76px，原站约 80px。
- 新增客户星级 facet：`rating=1..5|unassigned`，支持未评级 null、facet 计数、URL 恢复和清除。
- 表格设置补齐三个真实设置链接；行高、列宽、斑马纹、竖向分割线均可切换并写入 URL，刷新保持。
- 列设置弹窗标题随当前视图变化，尺寸 688×425（原站 688×424），打开时关闭设置浮层。
- 显示开关写在 `[data-density="customer"]` 包装层，斑马纹作用于 `td`，竖线为 `td` 右侧 1px 边框。
- 宽松行高需要 `!important` 覆盖表格工具类 `h-10`，否则仍为 40px；实测宽松 48px、紧凑 40px。

## 代码位置

- `apps/api/src/companies/companies.contracts.ts`：`rating` 输入，默认 `all`，校验 `all|unassigned|1..5`。
- `apps/api/src/companies/customer-list-filter.ts`：`rating` 映射到 `customerStarRating`，`unassigned` 映射 null。
- `apps/api/src/companies/companies.service.ts`：星级 facet 计数。
- `apps/api/test/customer-list-rating.spec.ts`：星级契约与 where 条件测试。
- `apps/app/app/(app)/[slug]/companies/companies-table.tsx`：星级选项、显示状态、设置链接。
- `apps/app/app/(app)/[slug]/companies/companies-search-params.ts`：`rating` facet id 与 URL 值。
- `packages/ui/src/components/customer-table-settings.tsx`：设置行、链接、行高/列宽、开关。
- `packages/ui/src/components/customer-column-settings.tsx`：字段弹窗、分组、标题、关闭联动。
- `packages/ui/src/components/customer-list-toolbar.tsx`：受控设置浮层、筛选底部动作。
- `packages/ui/src/components/data-table.tsx`：显示 props、包装层 data 属性、设置组合、标题。
- `packages/ui/src/components/customer-form.css`：筛选间距、行高、斑马纹、竖线、弹窗尺寸。
- `apps/app/components/data-table/localized-data-table.tsx`：`设置「视图」显示字段` 等文案。

## 验证证据

原站与本地对照、字段映射、表格设置逐项差异见 `.scratch/r53-batch2/diff-table.md`。

- 星级筛选：`?rating=unassigned` 为 27 个客户；`?rating=5` 为 0 个客户；筛选徽标 `筛选 (1)`，触发器 `5 星`。
- API 测试：`bun test test/customer-list-rating.spec.ts test/company-list-scope.spec.ts`，5 项通过。
- 显示开关：`?rowHeight=loose&columnWidth=compact&striped=true&bordered=true`，宽松 48px、交替背景、1px 右边框；切回紧凑 40px、无斑马纹、0px 边框；刷新保持。
- 列设置：688×425，标题 `设置「团队客户」显示字段`，可选字段/已选字段/冻结列/非冻结列；打开后设置浮层 `display:none`、`data-state=closed`；关闭 X 生效。
- 构建：`.next-customer-followup-r53-batch2-r1`，BUILD_ID `F3nZrfwux-qjNIW9a8_UW`，在 3203 端口实际打开列表、设置、列设置和星级筛选通过。
- 类型检查：`bun --filter '@crm/ui' check-types`、`bun --filter app check-types`、`bun --filter api check-types` 通过；生产构建 TypeScript 通过。
- 截图：`.scratch/r53-batch2-local-prod-list.png`、`r53-batch2-local-prod-settings.png`、`r53-batch2-local-prod-dialog.png`；原站 `r53-batch2-source-table-settings.png`、`r53-batch2-source-field-settings.png`、`r53-batch2-source-filter-recheck-2.png`。

## 未完成

1. 高级筛选页签：本地 `criteria` 只有 `is_null`/`not_null`，没有日期早于/晚于、AND/OR、公司名分词、最近联系窗口、下次移入公海日期或最后邮件时间。
2. 公司名称/邮箱独立普通字段：全局 `q` 同时命中名称和域名，不能替代原站两个独立文本字段。
3. 客户标签任一/全部：当前只有单标签等值。
4. 最近联系时间更多窗口、下次移入公海日期、是否关注独立 facet：缺后端参数/索引。
5. 列设置底部“确定并应用到其它客群”：没有跨客群写入契约。
6. 冻结列默认值：原站默认没有冻结列，本地默认冻结“关注”“公司名称”；保留为本地固定列能力，未强行清空。
7. 主预览 3200 与独立 QA 3320 仍运行批次 1 构建，未切换；批次 2 生产构建只在 3203 做了构建后验证。

## 接手验收步骤

1. 先确认 3201 开发页或 3203 生产构建确实加载本批代码；不要在未确认构建的情况下复用旧截图。
2. 打开 `?rating=unassigned` 和 `?rating=5`，确认计数、徽标和表格结果；清除筛选后恢复全量。
3. 打开表格设置，切换宽松/紧凑、列宽、斑马纹、竖线，确认 URL 和刷新保持；检查固定列不漂移。
4. 打开列设置，确认标题随视图变化、尺寸约 688×425、设置浮层关闭、关闭 X 生效。
5. 在原站同视口重新取证后再改字段；未支持字段继续保留为差异，不加不可用控件。
6. 如需把本批推到主预览/QA，先按现有切换脚本备份业务摘要和进程回执，再更新 `appBuildDir` 并重启；不要直接杀进程。

运行注意：本机预览 API 由 `.scratch/start-ingcho-local.mjs --supervise --api-app-only` 管理，重启前要确保 `C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/manifest.json` 存在；本次 API 重启时该文件缺失，已按 `.scratch/ingcho-local-runtime.json` 重建。
