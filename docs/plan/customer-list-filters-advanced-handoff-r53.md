# r53 批次 2 遗留：筛选与客群设置补齐

日期：2026-10-20。本批把批次 2 暂缓的高级筛选与缺契约字段补齐到本地可支持范围，并完成主预览 3200 / 独立 QA 3320 验收；未提交 commit。下一批：**跟进与关联业务补齐（批次 1 遗留）**。

## 当前运行

| 环境 | 构建目录 | BUILD_ID | 进程 |
| --- | --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-assistant-r53-batch8-r2` | `i0RCTxAYHqjSKTpLyWKAQ` | supervisor 57992 / API 61736 / App 23880 |
| QA 3320 / API 3012 | `.next-customer-assistant-r53-batch8-qa-r2` | `f-VR3HH8W2yqbvJm0_oOk` | API / App 34472（见 `processes.json`） |

主预览数据库 `crm_ingcho_preview_view_86b1264bc6b281e0`（55440）；QA `crm_nonempty_20261019_b7a50190b4c64a2ba02fac189b510036`（55441）；Agent 离线，四个开关 false。

## 新增能力

1. **高级筛选页签**：筛选抽屉内 `普通筛选 / 高级筛选` 两个页签；高级页含 `条件满足逻辑`（满足全部/满足任一）、条件行（字段、操作符、值、移除）、`添加条件`。
2. **操作符集**：文本 包含/不包含/等于/不等于；标签 包含任一/包含全部/不包含任何；选择 等于/不等于/属于/为空/不为空；日期 早于/晚于/介于；布尔 是/否。字段与操作符在服务端逐项校验，非法组合返回 400 而不是放宽匹配。
3. **AND/OR 条件树**：`criteria` 支持嵌套组，编译器保留嵌套语义；`name` 的“分词搜索”按空白切分后逐词 AND。
4. **独立文本字段**：公司名称 `name`、邮箱 `email`（公司邮箱 + 全部联系人邮箱），不再依赖全局 `q` 的名称/域名混合搜索。
5. **标签任一/全部**：`has_any / has_all / none_of`，沿用标签读取范围。
6. **联系时间窗口**：普通筛选新增 7/14/30/90 天；服务端按窗口天数生成区间。
7. **关注状态**：`following=true/false` 独立筛选，按当前用户；缺身份时明确报错。
8. **公海日期**：高级条件支持 `移入公海时间`（`poolEnteredAt`）的早于/晚于/介于。
9. **URL 与刷新**：高级条件以 `criteria` JSON 参数写入 URL，刷新后条件行与结果一致；筛选徽标计入高级条件数。
10. **空值保护**：尚未填值的条件行不再发给后端（此前会造成 `companies.list` / 导出预览 400）。

## 本批增量文件

- `packages/db/src/customer-criteria-fields.ts`（新增，字段/操作符元数据）、`packages/db/package.json`（新增导出）
- `apps/api/src/companies/customer-criteria.ts`、`customer-criteria-query.ts`、`customer-list-filter.ts`、`contact-window.ts`（新增）、`company-recent-contact.ts`、`companies.contracts.ts`、`companies.service.ts`、`customer-segments.service.ts`、`customer-pool-settings.service.ts`
- `apps/api/test/customer-criteria-advanced.spec.ts`（新增 11 项）
- `packages/ui/src/components/customer-filter-advanced.tsx`（新增）、`customer-list-toolbar.tsx`、`data-table.tsx`、`customer-criteria-editor.tsx`
- `apps/app/lib/customer-filter-criteria.ts`（新增）、`apps/app/app/(app)/[slug]/companies/companies-search-params.ts`、`companies-table.tsx`、`page.tsx`

## 验收证据

| 项目 | 结果 |
| --- | --- |
| 公司名称（main） | `?name=Trading` → 1 个客户、1 行，与 SQL 一致 |
| 分词搜索（main） | `?name=Shandong Trading` → 1 个客户（两词同时命中） |
| 邮箱（main） | `?email=gmail` → 16 个客户、16 行，与 SQL（公司+联系人邮箱）一致 |
| 关注状态（main） | `?following=true` → 0；`?following=false` → 27；合计等于总数 |
| 联系时间窗口（main） | 近 7 天 0、近 30 天 7，窗口单调成立 |
| 高级筛选（main） | 公司名称 包含 `Trading` → 1 个客户，URL `criteria` 生效，徽标 `筛选 (1)`；刷新后条件行与结果一致 |
| OR 语义（main） | `Trading OR SnapSpice` → 2 个客户，徽标 `筛选 (2)`；刷新后一致 |
| 条件恢复（main） | 刷新后高级页打开仍是 1 行且值为 `Trading` |
| QA 环境 | 基线 11；`?name=R53` → 5；`?following=false` → 11；高级 `R53-B6` → 2，刷新后一致；控制台无错误、无 400 |
| 自动验证 | API 新增 11 项高级筛选单测通过；非集成 API 用例 886 通过（4 项 dashboard 用例为既有 mock 缺表，与本批无关）；app 452 项通过；`@crm/ui`、`app`、`api` 类型检查通过 |
| 构建 | 主预览与 QA 生产构建通过（Next 类型检查含在内），根 `.env` 哈希不变，`next-env.d.ts` 已恢复 |
| 主库不变 | 27 客户 / 25 联系人 / 1063 邮件 / 1 邮箱摘要切换前后一致；174 迁移 |

差异表：`.scratch/r53-batch8/diff-table.md`。截图与回执：`.scratch/r53-batch8/local/`（`filter-results.json`、`qa-verify.json`、`b8-*.png`、`qa-b8-*.png`），原站 `source/filter-panel-1408.png`、`source/filter-advanced-1408b.png`。构建/切换回执：`C:/Users/Chen/AppData/Local/Temp/aicrm-r53-batch8/`。

## 未完成

1. **列设置“确定并应用到其它客群”未实现**：本地列偏好按 `view`（`scope:*`、`segment:*`、`pool:*`、`monitor:*`）存储；跨客群写入需要新的写契约、版本冲突处理和 UI 入口，本批不伪造。
2. 原站“最近跟进时间”“下次日程时间”“最近收件/发件时间”未做；`下次移入公海时间` 仍是 7 天预测视图，没有变成区间条件。
3. 分词按空白切分，不是原站的中文分词。
4. 公海列表筛选沿用原实现，未接入本批新操作符。

## 接手提示

- 高级条件契约以 `packages/db/src/customer-criteria-fields.ts` 为唯一字段/操作符来源；新增字段时同时补 API 映射与 UI 字段列表。
- `criteria` 是 URL 上的 JSON 字符串，空或不完整条件不会发给后端；`customer-filter-criteria.ts` 负责解析、序列化与完整性过滤。
- 放开新操作符时必须同时加 `apps/api/test/customer-criteria-advanced.spec.ts` 用例，避免字段与操作符组合静默放宽匹配。
