# UI-C V1 收尾：设计变量（2026-10-17）

依据 [UI-C 计划](ui-c-visual-clone-plan-2026-10-17.md) 的 V1。只改本地前端与 `docs/design.md`；未发布 Ubuntu、未启动 Agent、未改 API/schema/迁移/环境变量。

## 结果

- `globals.css` 的 OKKI 蓝主题加入控件与表格变量，输入/选择边框改为 `#D9D9D9`，次要文字 `#666666`，输入圆角 4px，复选框/分页 2px。
- 构建 r9（`Py4k5pDGVdCFW98Lo7vH1`），本机预览已切换并实测；339 单测、TypeScript 通过；四项开关 false、Agent 停止、业务四表摘要不变。
- 仍属 V2 的：控件行高 22px、占位符两套颜色、表头文字 `#2A2A2A`、非当前页白底、分体主按钮、消息胶囊、抽屉细节。

## 改动

| 文件 | 改动 |
| --- | --- |
| `packages/ui/src/styles/globals.css` | 基础主题新增 `--control-border`、`--control-radius`、`--control-radius-sm`、`--control-line-height`、`--placeholder-foreground(-list)`、`--table-header-bg/-foreground`、`--table-divider`、`--table-row-hover`；OKKI 蓝覆盖为规格值；OKKI 深色同步；（`--radius` 由 5 改 4） |
| `docs/design.md` | 圆角刻度改为 2/4/8；补控件 32px/22px 行高、`#D9D9D9` 边框、`#666666` 次要文字、两套占位符、表头 `#FAFAFA`/`#2A2A2A`/`#EBEEF5`/`#F5F5F5` |

## 版本与验收

| 项目 | 值 |
| --- | --- |
| 构建目录 | `.next-quality-local-20261017-r9` |
| BUILD_ID | `Py4k5pDGVdCFW98Lo7vH1` |
| supervisor / API / App | 80944 / 73672 / 56404 |
| 健康与保护 | 30 次探测通过；27 公司 / 25 联系人 / 1,063 邮件 / 1 邮箱摘要不变；四项关闭；Agent 未启动 |

## 计算样式比对（V1 范围）

| 元素 | 原站 | 本地 r9 | 结果 |
| --- | --- | --- | --- |
| 顶栏搜索框 | 480×32，`#D9D9D9`，4px | 480×32，`#D9D9D9`，4px | 通过 |
| 列表搜索框 | `#D9D9D9`，4px，32px 高 | `#D9D9D9`，4px，32px 高 | 通过 |
| 跳至输入框 | 4px、`#D9D9D9` | 4px、`#D9D9D9` | 通过 |
| 复选框 | 16×16，2px，`#D9D9D9` | 16×16，2px，`#D9D9D9` | 通过 |
| 分页当前页 | 28×32，2px，`#F0F8FF` | 28×32，2px，`#F0F8FF` | 通过 |
| 分页其他页 | 28×32，2px，白底 | 28×32，2px，透明底 | 待 V2（背景） |
| 表头 | 50px，`#FAFAFA`，14/700 | 50px，`#FAFAFA`，14/700 | 背景/字重通过 |
| 表头文字 | `#2A2A2A` | `#333333` | 待 V2 |
| 总条数文字 | 14/400，`#666666` | 14/400，`#666666` | 通过 |
| 控件文字行高 | 22px | 20px | 待 V2 |
| 占位符 | 顶栏 `rgba(71,80,99,.52)`、列表 `#333` | 均为 `#666666` | 待 V2 |

截图：`.scratch/ui-c-20261017/local-r9-customer-list.png`；测量值在 `local-r9-measure.json`。

## 与计划的偏差

1. **没有把全局 `--border` 改成 `#D9D9D9`**。它同时驱动表格分隔线、卡片和侧栏边框；原站表格分隔线是 `#EBEEF5`，全局改会加深。改为把 `--input` 与新增 `--control-border` 改成 `#D9D9D9`，表格分隔线单独留给 V2 用 `--table-divider`。
2. `--radius` 在 OKKI 主题改为 4px，`rounded-md` 随之为 4px；其它配色保持各自取值，只共享控件刻度。
3. 本批未做整页叠图像素差：V1 只改基础取值，逐页叠图放到 V4；本批用计算样式逐元素比对，另存一张 r9 截图。

## 未做

- 控件行高、占位符、表头字色、非当前页白底、分体主按钮、消息胶囊、抽屉细节——全部属 V2。
- 深色模式未截图验证；变量已按深色主题同步，等 V3 框架完成后再一起看。
