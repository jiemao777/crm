# r53 批次 19：抽屉「资料」视觉对齐（含来源空态）

日期：2026-10-21。承接批次 18（抽屉视觉收口），本批拿到原站「资料」标签的精确字号/间距后完成对齐。未提交 commit。

## 原站实测（crm.xiaoman.cn，1408×800，私海客户详情 → 资料）

| 项目 | 原站值 |
| --- | --- |
| 字段标签 | `14px / 20px`，weight 400，颜色 `rgb(104,108,115)` |
| 字段值 | `14px / 20px`，颜色 `rgb(51,51,51)` |
| 字段布局 | 标签在上、值在下（纵向堆叠），两列网格；列起点 x=508 / 775 |
| 行距 | 相邻行标签 top 差 63px（447 → 510 → 573） |
| 分组标题「公司常用信息」 | `16px / 24px`，weight 600，颜色 `rgb(51,51,51)`，带折叠箭头 |
| 表头区 | 客户阶段 / 客户分组 / 客户星级 / 评分(64)，标签 14px |

## 本地修改

`apps/app/components/detail-sheet.tsx`：

| 常量 | 修改前 | 修改后 |
| --- | --- | --- |
| `SECTION_TITLE` | `text-xs uppercase tracking-wider font-medium text-muted-foreground`（12px 灰） | `font-semibold text-base text-foreground`（16px/600 深色） |
| `PROPERTY_ROW` | `grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2`（标签左、值右） | `flex flex-col gap-1`（标签上、值下） |
| `PROPERTY_LABEL` | `text-xs`（12px） | `text-sm/5`（14px/20px） |
| `PROPERTY_CELL` | `border border-transparent py-1` | `border border-transparent`（行距交给 `gap-1`） |
| `DetailSheetProperty` 值区 | `px-2 text-xs/5` | `text-sm/5`，去掉 `px-2` |

`apps/app/components/crm/inline-field.tsx`：`ROW` 由 `cn(PROPERTY_ROW, "items-center")` 改为 `PROPERTY_ROW`，与堆叠布局一致。

`apps/app/components/crm/customer-source-picker.tsx`（批次 18 遗留的空态）：未配置来源时给两个 Input 分支加 `placeholder="未指定来源"`。

## 验收（QA `Sz3aAP9H14jQVHdMr8tCM`）

| 项目 | 本地实测 | 原站 | 结果 |
| --- | --- | --- | --- |
| 字段标签 | 14px/20px，400，`rgb(102,102,102)` | 14px/20px，400，`rgb(104,108,115)` | 对齐（灰值近似） |
| 字段值 | 14px，`rgb(51,51,51)` | 14px，`rgb(51,51,51)` | 对齐 |
| 分组标题 | 16px/24px，600，`rgb(51,51,51)` | 16px/24px，600，`rgb(51,51,51)` | 对齐 |
| 行距 | 386 → 448 → 510 = 62px | 63px | 差 1px |
| 横向溢出 | `overflow` 扫描 0 项 | — | 无溢出 |
| 来源空态 | 输入框 `placeholder` = 未指定来源 | — | 已修 |

主预览 `tPPaTQkUxcmQ8hJGjK26j`、QA `Sz3aAP9H14jQVHdMr8tCM` 已切换；`.env` 哈希 `d346d65f…` 未变；HEAD `502d5c9`。

## 未完成（后续批次）

| 项 | 状态 |
| --- | --- |
| 动态卡片间距 | 未取原站数值（本批未动） |
| 商机指标与表格 | 本地已确认无溢出；与原站间距对照未做 |
| 文档 / 操作历史字体层级 | 未取 |
| 原站「商机&交易」标签 | 点击被左侧「交易」导航截获，未取得该标签截图 |
| 表头区客户阶段/分组/评分卡 | 原站有（含编辑入口与评分 64），本地无对应结构，属结构差异 |
| 助手英文空态 | 未动 |

## 注意

- 布局由「标签左值右」改为「标签上值下」是共享组件 `DetailSheetProperty` 的全局改动，商机/联系人抽屉的字段同样变为堆叠式；已验证商机标签无横向溢出。
- 原站「资料」表头区还有标签 chips 与评分，本地只能放在网格里，后续若要严格对齐需要单独补结构（属批次 20 或单独立项）。
