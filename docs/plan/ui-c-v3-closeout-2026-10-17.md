# UI-C V3 收尾：顶栏与左栏（2026-10-17）

依据 [UI-C 计划](ui-c-visual-clone-plan-2026-10-17.md) 的 V3。只改本地前端；未发布 Ubuntu、未启动 Agent、未改 API/schema/迁移/环境变量。

## 结果

- 顶栏消息入口改为 28px 胶囊（圆角 32、padding 2 8、行高 22），快捷新建与移动端搜索改为 32×32 圆形。
- 左栏标签补 4px 上内边距、20px 行高；项保持 56×56、圆角 4。
- 页头「我的客户/团队客户」分段控件改为 32px、左 4/0 与右 0/4 圆角、未选中白底 `#C8C8C8` 边框。
- 实测通过，339 单测、TypeScript 通过；四项开关 false、Agent 停止、业务四表摘要不变。

## 改动

| 文件 | 改动 |
| --- | --- |
| `packages/ui/src/components/app-top-bar.tsx` | `TopBarAction` 增加 `pill`（28px 胶囊）与 `icon`（32px 圆形）两个变体 |
| `apps/app/components/app-header.tsx` | 消息用 pill；快捷新建、移动端搜索用 icon |
| `packages/ui/src/components/customer-workspace.tsx` | 左栏链接的文字加 `padding-top: 4px`，形成 20px 标签行 |
| `packages/ui/src/components/workspace-rail-menu.tsx` | 子菜单面板 160px、`rgba(12,22,61,.92)`、圆角 8、阴影；项 36px、圆角 4、padding 0 8、文字 `#F0F0F0`、行高 22；父项文字加 4px 上内边距 |
| `packages/ui/src/components/tabs.tsx` | `filled` 分段控件按规格；`line` 页签改为 38px 高、padding 8 4、行高 22、选中粗体、下划线 2px 贴底 |

## 版本与验收

| 项目 | 值 |
| --- | --- |
| 构建目录 | `.next-quality-local-20261017-r19` |
| BUILD_ID | `xRsMUjir88DsuUuVRv0Yn` |
| supervisor / API / App | 80016 / 41764 / 49120 |
| 保护 | 30 次探测通过；四表摘要不变；四项关闭；Agent 未启动 |

## 计算样式比对

| 元素 | 原站 | 本地 r13 | 结果 |
| --- | --- | --- | --- |
| 消息入口 | 64×28，圆角 32，padding 2 8，行高 22 | 66×28，圆角 32，padding 2 8，行高 22 | 通过（宽度随文字 2px） |
| 快捷新建 | 32×32，圆形 | 32×32，圆形 | 通过 |
| 左栏项 | 56×56，圆角 4 | 56×56，圆角 4 | 通过 |
| 左栏标签 | 12px，行高 16，上内边距 4，高 20 | 12px，行高 16，上内边距 4，高 20 | 通过 |
| 分段控件 | 32px，左 4/0、右 0/4，选中 `#004FD9`，未选白底 `#C8C8C8` | 同 | 通过 |
| 左栏子菜单面板 | 160×212，`rgba(12,22,61,.92)`，圆角 8，阴影 `0 2 4 1` | 160×212，同 | 通过 |
| 子菜单项 | 144×36，圆角 4，padding 0 8，`#F0F0F0`，行高 22 | 同 | 通过 |
| 线型页签 | 38px，padding 8 4，行高 22，选中 `#0A6AFF` 600，下划线 2px 贴底 | 37px，padding 8 4，行高 22，选中同色 600，下划线 2px 贴底 | 通过（高度差 1px） |

截图：`.scratch/ui-c-20261017/local-r13-customer-list.png`，测量值 `local-r13-measure.json`。

## 与计划的偏差

1. 只补到了子菜单面板与线型页签的原站计算样式；对话框、客户导出页的样式还没有采，留给下一批。
2. 分段控件改的是共享 `Tabs` 的 `filled` 变体，导出页也在用；本批只验证了客户列表，导出页需要下一批一起看。
3. 顶栏的外观、语言、头像没有原站计算样式（原站对应入口是 TM/客服/帮助，按边界不克隆），本批不动。

## 未做

- 对话框与客户导出页的原站样式、外观/语言/头像尺寸、导出页分段控件的回归截图。
- 深色模式与其它配色截图。
- 整页叠图（按计划留到 V4）。



