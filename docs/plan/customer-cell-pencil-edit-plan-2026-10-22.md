# 客户列表：只有点小铅笔才进入编辑（开发计划）

日期：2026-10-22。范围：只做本地（QA 3320/3012 验收，再切主预览 3200）。不涉及 Ubuntu，不改数据库。
执行前读 `AGENTS.md`、`docs/design.md`。代码不写注释，不 commit。

## 1. 用户需求

客户列表中的“客户分组”“跟进人”“客户阶段”“客户标签”四列：

- **点小铅笔图标**才打开编辑；
- 点单元格里的**其它区域**（文字、标签、空白）不编辑，行为与普通单元格一样，即打开客户抽屉。

## 2. 现状与原因

四列共用一个共享组件 `packages/ui/src/components/customer-cell-edit.tsx`：

- `CustomerCellEditTrigger`：整块单元格渲染为一个 `<button>`，文字和铅笔都在里面，所以点哪里都会进入编辑。
- `CustomerCellEditScope`：外层 `div` 对整个单元格 `stopPropagation`，所以点单元格任何位置都不会触发行点击（`companies-table.tsx:2442` 的 `onRowClick` 打开客户抽屉）。

各列的调用方式：

| 列 | 组件 | 触发方式 |
| --- | --- | --- |
| 客户分组 | `customer-group-editor.tsx`（`variant="cell"`） | `CustomerCellEditTrigger` 的 `onClick` 打开 Dialog |
| 客户标签 | `customer-tag-editor.tsx`（`display="cell"`） | 同上，打开 Dialog |
| 跟进人 | `customer-followers-editor.tsx` | `DropdownMenuTrigger asChild` 包住 `CustomerCellEditTrigger` |
| 客户阶段 | `customer-field-editors.tsx` → `customer-stage-picker.tsx` → `packages/ui/.../customer-cell-select.tsx` | 同上，用 `DropdownMenuTrigger asChild` |

同一个组件还用在客户分类、客户类型、负责人这几个默认隐藏的列，以及客户抽屉摘要（`record-sheet/company-sheet.tsx` 第 557–606 行）。

## 3. 改法

**决定：** 只改共享组件，四列和其它使用处的行为都统一为“点铅笔才编辑”。如果用户只想改列表，再加一个可选属性，默认仍是新行为。

### 3.1 `customer-cell-edit.tsx`

1. `CustomerCellEditTrigger` 改为两部分：
   - **值显示区**：普通 `<span>`，`min-w-0 truncate`，带 `title` 提示。没有点击处理，也不阻止事件冒泡，点它会冒泡到行点击，打开抽屉。
   - **铅笔按钮**：真正的 `<button type="button">`。传入的 `onClick`、`disabled`，以及 Radix `asChild` 合并来的 props 和 `ref` 都放在这个按钮上。按钮带 `aria-label={label}`，并且自己 `stopPropagation`，点击不会触发打开抽屉。
2. 函数签名不变（`label`、`children`、`title`、`disabled`，以及其余 button props 透传到铅笔按钮），四个调用处尽量不改。
3. 铅笔按钮：
   - 点击热区至少 24×24px，图标仍为 14px，颜色用 `text-primary`；
   - 显示规则与现在一致：行悬停或按钮获得键盘焦点时可见，其余时间 `opacity-0`；
   - 透明时仍可以通过 Tab 聚焦，聚焦后可见；
   - `disabled` 时不渲染铅笔，只显示值，没有任何编辑入口；
   - 尺寸、圆角用共享 token（`rounded-control` 等），不在调用点覆盖样式。
4. `CustomerCellEditScope`：去掉对整个单元格的 `onClick` 和 `onKeyDown` 拦截，改由铅笔按钮自己阻止冒泡。保留布局用的 `div`，`flex min-w-0 items-center`。
   - Dialog 和下拉菜单都渲染在 Portal 里。但 React 合成事件会沿组件树冒泡，所以要检查：在打开的分组/标签 Dialog 里点击，或在跟进人/阶段菜单里选择，**不会**冒泡到行点击。
   - 如果会冒泡，在 Dialog / DropdownMenuContent 外层保留一个只包住弹出层的阻止冒泡容器，不要包住值显示区。

### 3.2 `DropdownMenuTrigger asChild` 的两处（跟进人、客户阶段）

- `asChild` 会把触发属性合并到 `CustomerCellEditTrigger` 上。3.1 让组件把这些属性和 `ref` 转给铅笔按钮，所以菜单只会由铅笔打开，并且以铅笔为锚点定位。
- `align="start"` 时菜单会从铅笔位置向右展开，可能偏到列外：
  - 先看效果；
  - 如果超出视口或遮住相邻列太多，改为 `align="end"`，或把菜单锚到整个单元格（Radix `DropdownMenu` 可以配合 `DropdownMenuAnchor` 使用，前提是当前版本支持；不支持就用 `align="end"`）。
- 键盘：Tab 到铅笔后按 Enter 或 Space 打开菜单，Esc 关闭，焦点回到铅笔。

### 3.3 不改的部分

- Dialog 和下拉菜单的内容、保存逻辑、权限判断、乐观更新都不变。
- “客户星级”保持现状（星星本身就是编辑控件，用户没有提出），“公司名称”链接也不变。

## 4. 验收

在 QA 上做，1408×590；再查 1024 和 390 宽。每列至少测有值和空值（“—”）两种行。

| # | 操作 | 期望 |
| --- | --- | --- |
| 1 | 点“客户分组”文字、空白、“—” | 打开客户抽屉，不打开分组 Dialog |
| 2 | 悬停该行，点分组列的铅笔 | 打开分组 Dialog，不打开抽屉 |
| 3 | 客户标签：点标签 chip、空白、铅笔 | chip 和空白打开抽屉；铅笔打开标签 Dialog |
| 4 | 跟进人：点名字、铅笔 | 名字打开抽屉；铅笔打开下拉菜单（添加跟进人 / 修改负责人），菜单位置不超出视口 |
| 5 | 客户阶段：点阶段 chip、铅笔 | chip 打开抽屉；铅笔打开阶段菜单，选择后保存成功，抽屉不打开 |
| 6 | 在 Dialog 或菜单里点击、选择、保存 | 不会顺带打开抽屉 |
| 7 | 无编辑权限的成员 | 不显示铅笔，点任何位置都只打开抽屉 |
| 8 | 键盘 | Tab 能聚焦到铅笔，聚焦时铅笔可见；Enter 打开，Esc 关闭后焦点回到铅笔 |
| 9 | 客户抽屉摘要里的跟进人、阶段、负责人 | 同样只有铅笔可以编辑；抽屉里点值区域没有副作用 |
| 10 | 读屏 | 铅笔按钮的可访问名称是“编辑客户分组”等；值区域没有重复朗读按钮名 |

QA 中编辑过的数据要还原（分组、标签、阶段、跟进人的往返修改）。写入前后记录相关计数；只在 QA 写数据，主预览只切换和读回。

自动检查：
- `packages/ui` 和 `apps/app` 类型检查、Biome、生产构建通过；
- 如果现有组件测试覆盖 `CustomerCellEditTrigger`、`CustomerCellSelect`，同步更新；
- 新增一个组件测试：点值区域不调用 `onClick`，点铅笔调用 `onClick`。

## 5. 交付

1. QA 构建验收通过后，构建新的主预览目录并切换，读回 BUILD_ID，跑 40 次健康检查。
2. 写交接 `docs/plan/customer-cell-pencil-edit-handoff-2026-10-22.md`，包括：
   - BUILD_ID；
   - 截图：铅笔悬停态、点值打开抽屉、点铅笔打开编辑；
   - QA 数据还原的计数。
3. 边界：
   - 根 `.env` 不改，四项开关保持 false；
   - 不访问原站；
   - 不连接 Ubuntu；
   - 共享视觉只放 `packages/ui`。
