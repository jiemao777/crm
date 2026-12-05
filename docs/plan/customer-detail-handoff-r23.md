# 客户详情交接：r23

## 这一版做了什么

r22 的收尾版本，处理「还差的部分」中可独立交付的三项，并补齐 r21/r22 的两处验证缺口。

## 当前运行状态（实测）

| 项目 | 值 |
| --- | --- |
| 构建目录 | `apps/app/.next-customer-tabs-r23` |
| BUILD_ID | `SF-l5NRYlRq9TCtPCA67K` |
| 上一版 | `.next-customer-tabs-r22` / `gIbMEABQNm5-jUyZcrYq0` |
| API / App | pid 32100 / 7296，监督进程 78628，启动 2026-10-19T07:57:07Z |
| 四旗 | 全 `false`；Agent 未启动，2012 无监听 |
| 业务摘要 | 切换前后一致：27 / 25 / 1063 / 1、迁移 170 |
| 预览数据库 | `crm_ingcho_preview_view_86b1264bc6b281e0` |

## 1. 名称链接与行点击双路径

`companies-table.tsx` 的名称列改为 `next/link`，指向 `/{workspace}/companies/<id>` 完整详情页，并 `stopPropagation`；行点击仍打开抽屉。行悬停本来就预取同一个页面 URL，两路径一致。

浏览器实测：

- 点名称 → `/ingcho/companies/cmuv2eyg80000g4u8ug1kq4m6`（完整页）。
- 回到列表点行内其它单元格 → `?record=company:cmuv2eyg80000g4u8ug1kq4m6`（抽屉）。

## 2. 动态搜索与排序

- `apps/app/lib/activity-search.ts`：递归取文本（含邮件主题/正文/附件名，深度与长度上限）、大小写不敏感匹配、逐条排序与年份分组反转。
- `customer-activity-feed.tsx`：按查询过滤行（邮件按封展开后过滤），按最新/最早排序，年份分组随之反转。
- `timeline.tsx`：客户记录（公司/联系人）新增搜索框与「最新优先 / 最早优先」，并过滤「即将到期」区块。

数据范围如实标注：搜索框下显示「已加载 N 条，匹配 M 条；只搜索已加载内容。」，零结果时显示「没有匹配的已加载动态。」不冒充全库搜索。

浏览器实测（同一客户 5 条动态）：`glass jar` 匹配 5/5；`zzzz-not-found` 匹配 0/5 并显示空态；最新优先首条 `2026年10月4日 20:00`，最早优先首条 `2026年10月2日 07:44`。

## 3. 补齐的两处验证缺口

- **客户分类历史显示**：抽出 `apps/app/lib/customer-history-display.ts`（字段标签、分类枚举值、无值/列表/主营产品显示规则），「操作历史」与「客户编辑记录」两处共用；`apps/app/test/customer-history-display.spec.ts` 4 测试 18 断言。
- **无 assign 权限时负责人不可改**：`customer-profile-update.integration.spec.ts` 增加 `editor`（只有 company read+update）场景，`withAccess` 下可改名称、改负责人被 `ForbiddenException` 拒绝且负责人不变。集成测试现为 1 测试 25 断言，一次性临时库跑完即删。

## 测试与构建

- app：427 测试通过（新增 8 项：`activity-search.spec.ts` 4、`customer-history-display.spec.ts` 4）。
- API：`check-types` 通过；集成测试 1 项 25 断言通过（临时库 `crm_profile_update_test_*`，回执 `cleanupVerified: true`）。
- 构建与安全切换均 `passed: true`；证据 `.scratch/customer-profile-r21/r23-verification.json`、`r23-activity-search.png`、`.scratch/customer-tabs-r23/`。

## 仍未完成（下一轮继续）

1. **跟进模板**：动态输入框尚无模板选择与套用（需要模板存储、权限与设置入口）。
2. **联系人区块**：更多菜单、新增与排序交互仍需逐项对齐。
3. **日程**：紧凑概览与展开/编辑交互。
4. **抽屉拖动宽度**：桌面客户抽屉仍固定 600px。
5. 历史卡片里客户分类行的截图证据（当前是单元测试 + 集成断言，没有真实分类变更历史行）。
6. 局部 fixture 撤权/权限测试 ≠ 完整权限矩阵验收。

整体任务 #11 保持进行中；Agent、AI 背调、外部匹配继续暂停。
