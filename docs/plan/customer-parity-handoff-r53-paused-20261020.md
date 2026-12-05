# r53 客户模块对齐：暂停交接（2026-10-20）

> 2026-10-20 最新状态：批次 6 文档、邮件草稿与合并已完成主预览 3200 / QA 3320 验收，未提交 commit。最终构建、附件与权限失败留稿修正、主客户切换和合并历史证据见 [批次 6 完成交接](customer-documents-mail-merge-handoff-r53-batch6.md)。下一批为批次 7；下方旧构建与暂停记录仅为历史。

用户要求暂停。本文记录当前可恢复状态，供下一次接手直接使用。本批没有提交 commit，也没有切换主预览或独立 QA 的构建。

## 一句话状态

批次 1 已验收；批次 2「普通筛选与表格设置」的本地可支持范围已实现，生产构建 `.next-customer-followup-r53-batch2-r1`（BUILD_ID `F3nZrfwux-qjNIW9a8_UW`）已在 3203 端口实际验证，但主预览 3200 与 QA 3320 仍是批次 1 构建。高级筛选和缺少查询/写入契约的字段继续暂缓。

## 已完成

### 批次 1（已验收，历史）

详情写跟进和批量写跟进的壳、交互、单客户写入已验收。范围、证据和剩余项见 [批次 1 交接](customer-detail-handoff-r53-batch1.md)。

### 批次 2（实现与构建验证完成，未发布）

- 普通筛选恢复“标签在上”布局：标签 14px/22px、标签间距 8px、行间距 18px；实测字段间距 76px，原站约 80px。
- 新增客户星级 facet：`rating=all|unassigned|1..5`，后端映射 `customerStarRating`，facet 计数、URL 恢复和清除均可用。
- 表格设置补齐三个真实链接：标签管理 `/companies/settings?tab=tags`、客户设置 `/companies/settings`、客户字段管理 `/companies/settings?tab=fields`。
- 行高、列宽、斑马纹、竖向分割线可切换，写入 URL 并刷新保持：`rowHeight=loose|compact`、`columnWidth=loose|compact`、`striped=true|false`、`bordered=true|false`。
- 宽松行高 48px、紧凑 40px；斑马纹作用于 `td` 交替背景；竖线为 `td` 右侧 1px 边框。
- 列设置弹窗尺寸 688×425（原站 688×424），标题随视图变化，例如 `设置「团队客户」显示字段`；打开弹窗时设置浮层关闭（`data-state=closed`、`display:none`）。
- 设置面板保留本地可用的“排序”“列顺序”，没有加入不可用控件。

### 验证回执

- API 定向测试：`bun test test/customer-list-rating.spec.ts test/company-list-scope.spec.ts`，5 项通过。
- 类型检查：`bun --filter '@crm/ui' check-types`、`bun --filter app check-types`、`bun --filter api check-types` 通过。
- 生产构建：`.next-customer-followup-r53-batch2-r1` / `F3nZrfwux-qjNIW9a8_UW`；构建内 TypeScript 通过。
- 3203 实际页面：列表加载、表格设置、列设置、星级筛选均打开验证。
- 星级结果：`?rating=unassigned` 为 27 个客户；`?rating=5` 为 0 个客户；筛选徽标 `筛选 (1)`，触发器 `5 星`。
- 显示开关：`?rowHeight=loose&columnWidth=compact&striped=true&bordered=true`，刷新后宽松 48px、交替背景、1px 右边框；切回紧凑 40px、无斑马纹、0px 边框后 URL 清空。

详细字段映射、原站/本地区别和截图清单见 [批次 2 交接](customer-list-filters-handoff-r53-batch2.md) 与 `.scratch/r53-batch2/diff-table.md`。

## 当前运行环境

| 端口 | 用途 | 当前状态 |
| --- | --- | --- |
| 3200 | 主预览 `/ingcho/companies` | `.next-customer-followup-r53-batch1-r4` / `bUVH6qqMKrW6mqdJksqeu`，批次 1 |
| 3201 | 批次 2 开发页 | `APP_BUILD_DIR=.next-r53-batch2-dev`，加载本批代码 |
| 3203 | 批次 2 生产构建验证 | `.next-customer-followup-r53-batch2-r1` / `F3nZrfwux-qjNIW9a8_UW`；验证完成，临时服务已退出 |
| 3001 | 主预览 API | 已重启并加载本批 API 代码 |
| 3012 | 独立 QA API | 未切换，仍是批次 1 |
| 3320 | 独立 QA 页面 | `.next-customer-followup-r53-batch1-qa-r5` / `32ubYY5P8joUjHGSBSayv` |

- 主预览数据库：`crm_ingcho_preview_view_86b1264bc6b281e0`（55440）。
- 独立 QA 数据库：`crm_nonempty_20261019_b7a50190b4c64a2ba02fac189b510036`（55441）。
- 邮件发送、发送队列、自动同步、后台 Agent 四项开关保持 false；仅独立监控 Agent 可启用 `CUSTOMER_MONITOR_ENABLED`。
- 模型保持 `custom/openai-chat`、`deepseek/deepseek-v4-flash`，本批没有调用真实 AI，也没有伪造成功。

3203 是本次临时验证服务，当前已退出。需要复查时在 `apps/app` 下重新启动：

```powershell
$env:APP_BUILD_DIR='.next-customer-followup-r53-batch2-r1'; bun run start --port 3203
```

停止：

```powershell
Get-NetTCPConnection -LocalPort 3203 -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

## 本批涉及文件

产品代码：

- `apps/api/src/companies/companies.contracts.ts`：新增 `rating` 输入与校验。
- `apps/api/src/companies/customer-list-filter.ts`：`rating` → `customerStarRating`，`unassigned` → null。
- `apps/api/src/companies/companies.service.ts`：`facetCounts.rating`。
- `apps/app/app/(app)/[slug]/companies/companies-table.tsx`：星级选项、显示状态、设置链接。
- `apps/app/app/(app)/[slug]/companies/companies-search-params.ts`：`rating` facet id 和 URL 值。
- `apps/app/components/data-table/localized-data-table.tsx`：设置弹窗动态标题等文案。
- `packages/ui/src/components/customer-table-settings.tsx`：设置行、链接、行高/列宽、开关。
- `packages/ui/src/components/customer-column-settings.tsx`：字段弹窗、分组、关闭联动。
- `packages/ui/src/components/customer-list-toolbar.tsx`：受控设置浮层、筛选底部动作。
- `packages/ui/src/components/data-table.tsx`：显示 props、包装层 data 属性、设置组合。
- `packages/ui/src/components/customer-form.css`：筛选间距、行高、斑马纹、竖线、弹窗尺寸。

测试与文档：

- `apps/api/test/customer-list-rating.spec.ts`：新增星级契约与 where 条件测试。
- `docs/plan/customer-list-filters-handoff-r53-batch2.md`：批次 2 交接。
- `docs/plan/customer-parity-followup-r53.md`：计划状态。
- `docs/plan/customer-parity-execution-handoff-r53.md`：执行顺序与运行基线。
- `docs/plan/customer-detail-parity-current.md`：当前入口。
- `.scratch/r53-batch2/diff-table.md`：原站/本地差异与字段映射。
- `.scratch/r53-batch2-local-prod-*.png`、`.scratch/r53-batch2-local-*.png`、`.scratch/r53-batch2-source-*.png`：成对截图。

注意：工作区还有大量早于本批的未提交修改和删除文件。不要 `git add -A`，不要把整个工作区当成批次 2 的改动提交。本批没有 commit。

## 已知差异与剩余项

1. 高级筛选：本地 `criteria` 仅支持 `is_null`/`not_null`，没有日期早于/晚于、AND/OR、公司名分词、最近联系窗口、下次移入公海日期或最后邮件时间；因此不渲染高级筛选页签。
2. 公司名称、邮箱没有独立普通字段；全局 `q` 同时搜索名称和域名，不能替代原站两个文本字段。
3. 客户标签只支持单标签等值，没有“任一/全部”和多选。
4. 最近联系时间只有“近七天联系客户”；下次移入公海日期、是否关注没有独立 facet。
5. 列设置底部没有“确定并应用到其它客群”，没有跨客群写入契约。
6. 原站列设置默认没有冻结列；本地默认冻结“关注”“公司名称”，保留为本地固定列能力。
7. 设置面板原站 272×340、右上角；本地计算 272×421（多“排序/列顺序”两行），定位在齿轮下方。打开动画未结束时测量矩形约 258×400，计算宽度仍是 272px。
8. 列设置字段集合受本地数据模型限制，不与原站逐项相同。
9. 主预览和 QA 未切换到批次 2；批次 2 目前是“已修、已构建验证、未发布”。

## 恢复步骤

1. 先读 `AGENTS.md`、[批次 2 交接](customer-list-filters-handoff-r53-batch2.md)、[r53 计划](customer-parity-followup-r53.md) 和本文。
2. 检查 `git status`、3200/3201/3203/3320 监听和实际加载的 BUILD_ID；不要复用历史 PID。
3. 如需发布批次 2：按现有切换脚本备份业务摘要和进程回执，更新 `.scratch/ingcho-local-runtime.json` 的 `appBuildDir` 后重启对应 supervisor；不要直接杀进程。主预览和 QA 构建须顺序执行，避免共同修改 `apps/app/next-env.d.ts`。
4. 如需继续改筛选：先扩展 API 列表契约（文本、日期、AND/OR、多标签）和索引，再接 UI；没有契约的字段继续留空，不加死控件。
5. 批次 3 从“数据分析与文字密度”开始；先取原站同视口证据，再改已确认差异。
6. 保持四项后台/收发开关 false；真实 AI 等额度恢复后单独验收，不伪造成功。

## 运行注意

本机预览 API 由 `.scratch/start-ingcho-local.mjs --supervise --api-app-only` 管理。API 进程不会热加载代码：改完 `apps/api` 后需要重启 API，否则前端发的新参数会被旧 Zod 契约丢弃，表现为“URL 有参数但表格没过滤”。重启前确认 `C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/manifest.json` 存在；本次重启时该文件缺失，已按 `.scratch/ingcho-local-runtime.json` 重建为 `{ database, agentPort }`。
