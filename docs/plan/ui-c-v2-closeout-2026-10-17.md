# UI-C V2 收尾：共享控件（2026-10-17）

依据 [UI-C 计划](ui-c-visual-clone-plan-2026-10-17.md) 的 V2。只改 `packages/ui` 共享组件；未发布 Ubuntu、未启动 Agent、未改 API/schema/迁移/环境变量。

## 结果

- 输入框、选择器、分页、表格表头/分隔线、按钮、抽屉、开关按规格改完；r12 本机实测通过，339 单测、TypeScript 通过。
- 未做：分体主按钮、页签、对话框、徽标、标签、空状态、加载态——这些没有原站计算样式（见 V0 缺口清单第 2 节），照计划“不臆测”的要求留到补证之后。
- 「更多」按钮目前是 28px ghost、工具栏图标是 28px；这是页面调用处的尺寸选择，属 V4 页面骨架，不在本次共享组件里改。

## 改动

| 文件 | 改动 |
| --- | --- |
| `packages/ui/src/components/input.tsx` | 圆角 `rounded-control`、`px-3`、行高 `--control-line-height`、占位符 `--placeholder-foreground-list` |
| `packages/ui/src/components/select.tsx` | 触发器零垂直内边距、`pl-3`、行高 22；弹层 `rounded-control`、Ant 三段阴影、`p-0` + viewport `py-2`；选项 36px、`pl-3`、行高 26、选中蓝字 600 |
| `packages/ui/src/components/table-pagination.tsx` | 非当前页白底、去掉页码 hover 底色、总数行高 32、上一页/下一页 2px 圆角、每页选择与跳转输入 `rounded-control` |
| `packages/ui/src/components/table.tsx` | 表头字色 `--table-header-foreground`（`!` 覆盖调用处的 `[&_thead_th]`）、分隔线 `--table-divider`、行悬停 `--table-row-hover` |
| `packages/ui/src/components/button.tsx` | 主按钮 hover 用 `--primary-hover`（`#004FD9`）、默认尺寸 `px-5`、图标尺寸全部圆形、描边按钮用 `--control-border` |
| `packages/ui/src/components/sheet.tsx` | 头 56px / 20px 内边距 / 底边 `--surface-divider`；标题 16px/500；body `px-6`；footer 上边与 `15.5px 24px` 内边距 |
| `packages/ui/src/components/switch.tsx` | `sm` 尺寸改为 28×16，滑块 14px |
| `packages/ui/src/components/app-top-bar.tsx` | 全局搜索输入行高 22、占位符 `rgba(71,80,99,.52)` |
| `packages/ui/src/styles/globals.css` | 新增 `--primary-hover`、`--surface-divider` 及颜色映射 |

## 版本与验收

| 项目 | 值 |
| --- | --- |
| 构建目录 | `.next-quality-local-20261017-r12` |
| BUILD_ID | `9ApWcrQkbORgvAEpjLeQ7` |
| supervisor / API / App | 35452 / 64576 / 20636 |
| 保护 | 30 次探测通过；27 公司 / 25 联系人 / 1,063 邮件 / 1 邮箱摘要不变；四项关闭；Agent 未启动 |

## 计算样式比对

| 元素 | 原站 | 本地 r12 | 结果 |
| --- | --- | --- | --- |
| 顶栏搜索输入 | 行高 22，占位符 `rgba(71,80,99,.52)` | 22，`rgba(71,80,99,.52)` | 通过 |
| 列表搜索输入 | 行高 22，占位符 `#333333` | 22，`#333333` | 通过 |
| 跳至输入 | 32px，4px，`#D9D9D9`，行高 22 | 同 | 通过 |
| 每页选择 | 32px，4px，`#D9D9D9`，padding 0 10 | 同 | 通过 |
| 总条数 | 32px 高，行高 32，`#666666` | 同 | 通过 |
| 分页其他页 | 白底，2px | 白底，2px | 通过 |
| 分页当前页 | `#F0F8FF`，2px | 同 | 通过 |
| 表头 | 50px，`#FAFAFA`，`#2A2A2A`，700 | 同 | 通过 |
| 行分隔线 | `#EBEEF5` | `#EBEEF5` | 通过 |
| 复选框 | 16×16，2px，`#D9D9D9` | 同 | 通过 |
| 抽屉头 | 56px，标题 16/500，底边 `#F0F0F0` | 同 | 通过 |
| 抽屉脚 | 上边 `#F0F0F0`，`15.5px 24px` | 同 | 通过 |
| 小开关 | 28×16 | 28×16 | 通过（结构尺寸） |
| 控件行高 | 22px | 22px | 通过（输入/选择） |

截图与测量：`.scratch/ui-c-20261017/local-r12-customer-list.png`、`local-r12-new-customer.png`、`local-r12-measure.json`。

## 与计划的偏差

1. 分体主按钮未新增：原站下拉菜单内容与展开态没有取证（V0 缺口），先不加空壳组件。
2. 页签、对话框、徽标、标签、空状态、加载态未改：无原站计算样式，等补证；本轮只改有规格的控件。
3. 抽屉头/脚选择器在服务端渲染的表单里没有 `[data-slot="sheet-body"]` 命中（该页 body 结构不同），header/footer/title 均已实测；body 内边距以类固定，未在该页量到。
4. 选择器弹层（Radix）已按规格改，但客户列表的分页大小是原生 `<select>`，无法在本页量到弹层；需在其它 Radix 选择器页面复核。

## 未做

- 真实分体按钮、页签、对话框、徽标、空/加载态。
- 深色模式与其它配色截图。
- 整页叠图（按计划留到 V4）。
