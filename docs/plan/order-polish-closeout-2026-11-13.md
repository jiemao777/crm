# 订单页面打磨交付说明

日期：2026-11-13（四轮）。执行依据：[order-polish-plan-2026-11-13.md](order-polish-plan-2026-11-13.md)；用户决定「需要定的部分按原站」，并授权用浏览器访问原站。本机 App `http://127.0.0.1:3310/pangoo`，库 `crm_pangoo_dealb_20261110`，838 张订单。没有新建或删除订单与回款；编辑验证写入过一次并已还原（下方有记录）。证据目录：`.scratch/order-polish-20261113/`。

## 1. 结论

- 计划五步：移除确认、从列表直接落到订单并展开、列表版式、盘点、验收，已完成。
- 按原站补齐：底部合计栏、五个分开的搜索框（含客户简称）、订单独立详情页、客户地址列、页码分页、**详情页内联编辑**、**相关页签（单据文件）**。
- 原站取证（只读）：订单列表 `/order`、订单详情 `/order/detail/<id>`、新建订单 `/order/create`，结构见第 4 节。
- 数据没变：838；七个状态数量与改前一致；第一页 25 行 0 差异。
- 仍未做：操作历史（本地没有审计模型）、附件/日程（没有订单级模型）、识别 PI（没有识别能力）、趋势图、列表导出、汇率与主币种金额（没有汇率表）、原站 14 个业务状态（本地 8 个）、产品总金额/附加费用总金额（条目数据不完整）。
- 最终构建：`apps/app/.next-order-polish-20261113-r14`，**BUILD_ID `yUdYwC8ehu3VmJ7DB6JdZ`**。

## 2. 改动

第一轮（计划五步）：

| 文件 | 内容 |
| --- | --- |
| `apps/app/components/crm/order-status.tsx` | 新增。`ORDER_STATUSES`、`orderStatusLabel`、`OrderStatusBadge` |
| `apps/app/components/crm/record-sheet/orders-panel.tsx` | 移除确认弹窗；行首展开箭头 + `aria-expanded` + 整行展开；状态改只读块、修改移到展开区；`initialOrderId`、`readOnly`；单一订单默认展开 |
| `apps/app/components/crm/record-sheet/record-stack.ts` | `open(ref, { tab, orderId })`；`order` URL 参数与 `useRecordOrderFocus()` |
| `apps/app/components/crm/record-sheet/deal-sheet.tsx` | 从订单列表进入时标题显示订单号 |
| `packages/ui/src/components/data-table.tsx` | 行点击聚焦该行；新增 `footer` 槽位 |
| `apps/app/components/detail-sheet.tsx`、`responsive-sheet.tsx` | 打开记住来源、关闭还焦点 |
| `apps/app/components/crm/customer-business.tsx` | 订单状态改用 `OrderStatusBadge` |

第二轮（按原站，接口 + 列表）：`orderListInput` 五个筛选字段、`summary` 按币种合计、行返回 `customerAddress`；`searchIds` 三处；五个搜索框、合计栏、状态页签、页码分页、客户地址列、订单号链接；`CustomerSearchField` 的 `compact` 变体；`docs/api.md`。

第三轮（独立详情页）：`deals.order({ id })`（带 `deal`、`company`、`owner`）；`order-detail-parts.tsx`（`OrderFacts` / `OrderItems` / `OrderPayments`，抽屉与页面共用）；`order-detail-page.tsx`；路由 `orders/[orderId]`；列表订单号变链接。

第四轮（补差）：

| 文件 | 内容 |
| --- | --- |
| `apps/app/components/crm/order-detail-parts.tsx` | `OrderFacts` 增加 `editable` / `owners` / `onSave` / `saving`：订单名称、订单日期、贸易术语、业绩归属人、付款条件、收汇方式说明、价格条款说明、客户地址可点开编辑；币种、负责人、付款计划只读 |
| `apps/app/components/crm/order-detail-page.tsx` | 详情页接入 `canEdit`：可编辑时状态、编辑、生成单据、更多都出现；只读时不显示 |
| `apps/app/components/crm/order-documents.tsx` | 新增。"相关"页签的单据文件列表（文件名、模板、版本、格式、时间、下载），下载走 `/api/customer-documents/{private\|public}/<companyId>/<documentId>` |
| `apps/api/src/deals/deals.service.ts`、`deals.router.ts` | `deals.order` 增加 `canEdit`（公司非公海，且管理员或询盘负责人）；新增 `deals.orderDocuments({ id })`，保留 `poolState` 边界 |
| `apps/api/src/generated/server.ts` | 重新生成 |

## 3. 检查与构建

| 项目 | 结果 |
| --- | --- |
| `@crm/ui` / `app` / `api` check-types | 全部通过 |
| `app` 测试 | **476 pass / 0 fail** |
| `api` 单元测试 | **543 pass / 0 fail** |
| 订单列表契约测试 | 4 pass / 0 fail |
| Biome（本轮改动文件） | 0 错误、0 警告 |
| 生产构建 | `apps/app/.next-order-polish-20261113-r14`，**BUILD_ID `yUdYwC8ehu3VmJ7DB6JdZ`** |
| 运行确认 | `/_next/static/yUdYwC8ehu3VmJ7DB6JdZ/_buildManifest.js` 返回 200 |
| 控制台 | 列表/详情四档宽度、两个账号：0 条新增应用报错 |

## 4. 原站取证（2026-11-13，只读）

| 页面 | URL | 关键结构 |
| --- | --- | --- |
| 订单列表 | `https://crm.xiaoman.cn/order` | 标题"销售订单"；状态菜单 15 项（全部 + 14 个业务状态）；五个筛选字段：客户名称、客户简称、订单号、订单名称、订单日期；列：订单号、创建日期、订单名称、订单状态、客户、客户地址、订单金额；订单号是链接；底部五个合计（均折算 CNY）；"共 840 条"、20 条/页；"识别PI"、"新建销售订单" |
| 订单详情 | `https://crm.xiaoman.cn/order/detail/105894747343837` | 标题"销售订单详情"；操作：编辑、变更状态、关联生成、更多；摘要卡七项；页签：订单详情、相关、操作历史；基本信息约 30 个字段；订单产品表 + 五项合计；系统信息 |
| 相关页签 | 同上 | 附件(0)、日程(0)、导出销售订单(0)，各带上传/添加/导出按钮和空表 |
| 新建订单 | `https://crm.xiaoman.cn/order/create` | 整页表单，必填：订单日期、订单名称、客户、价格条款说明、币种、汇率、付款方式、收汇方式说明、收货人；订单产品区带 导入产品 / 识别PI / 新建产品 / 添加产品；添加费用 |

存档：`source-order-list-20261113.png`、`source-order-list-snapshot.txt`、`source-order-detail-00809.png/.txt`、`source-order-detail-related.txt`、`source-order-create.png/.txt`。

## 5. 对齐结果

### 5.1 已按原站

1. **五个搜索框**：客户名称、客户简称、订单编号、订单名称、订单日期，每个字段单独生效、可组合。
2. **底部合计栏**：订单金额、已回款金额、待回款金额，随筛选变化，多币种分别列出。
3. **订单独立详情页**：摘要卡、订单详情/动态/相关三个页签、基本信息、订单产品、回款记录、系统信息、变更状态、生成单据、移除确认。
4. **详情页编辑**：订单名称、订单日期、贸易术语、业绩归属人、付款条件、收汇方式说明、价格条款说明、客户地址可点开改，保存走 `deals.updateOrder`。
5. **相关页签**：列出该订单已生成的单据文件（模板、版本、格式、生成时间、下载）。
6. **客户地址列**、页码分页、订单号链接。

### 5.2 与原站的差异

| 原站 | 本地 | 原因 |
| --- | --- | --- |
| 操作历史页签 | 未做 | 本地没有记录级审计表；现有时间线记录的是跟进，不是字段变更 |
| 相关页签：附件、日程、导出销售订单 | 只做单据文件 | 没有订单级附件/日程模型；单据生成记录是现成的真实数据 |
| 识别 PI、趋势图、列表导出 | 未做 | 没有识别、趋势、导出能力；按 `docs/design.md` 不放空按钮 |
| 详情页约 30 个字段、订单金额(主币种)、汇率、产品毛利 | 只做本地模型有的字段 | 没有汇率表、成本/毛利数据；币种改了会与条目金额不一致，保持只读 |
| 14 个业务状态 | 8 个 | 数据模型只有 8 个，迁移会影响单据、报表和已有数据 |
| 产品总金额 / 附加费用总金额 | 未做 | 本地订单条目不完整：产品合计 `¥388,850.27 + US$827,417.02`，订单金额 `¥2,467,426.77 + US$10,406,168.90`，差额约 84%，显示成"附加费用"是造数 |
| 新建订单整页表单 | 仍在询盘抽屉内 | 本地 `createOrder` 必须带 `dealId`，没有独立建单入口 |

## 6. 数据

| 项目 | 改前 | 改后 |
| --- | --- | --- |
| 订单总数 | 838 | 838 |
| 七个状态计数 | 104 / 31 / 142 / 3 / 3 / 550 / 5 | 一致 |
| 第一页 25 行 | — | 逐行比对 **0 差异** |
| 表头 / 行高 | 44px、12px、400、`#F6F8F9` / 41px | 50px、14px、700、`#FAFAFA` / 40px |
| 合计 | 底部"838 张订单 · 合计 …" | 三项合计栏，数值与旧 `totals` 一致 |

`orderName`、`orderDate`、`customerAddress` 在 838 张订单里**全为空**（11 月 11 日才入库，之后没有新建订单），所以客户地址列整列为"—"、详情页订单名称/订单日期为空、订单日期筛选返回 0 张。新订单填了就会有值。

编辑验证：用 Bryan 打开他自己的订单 00801，把"价格条款说明"改成 `r13-edit-check`（`updateOrder` 200，刷新后仍在），再清空（200，刷新后消失）；数据库复查 `priceTermsNote` 已回到 `null`。

## 7. 验收

| 项目 | 结果 |
| --- | --- |
| 行点击 | 抽屉落"订单"页签并展开；订单号链接进入详情页 |
| Escape / 焦点 | 四档宽度关闭抽屉，焦点回到行 |
| 权限 | `info@` 打开 Anna 的订单 00809：无状态下拉、无更多、无生成单据、字段只读；Bryan 打开自己的 00801：三者都在，字段可编辑 |
| 搜索 | 客户名称 `Formucasa` 7 张 / US$25,630；客户简称 `印度Vivek` 35 张 / US$1,205,820；订单编号 `00809` 1 张；订单名称 `SC2610004` 1 张；订单日期 0 张（无数据） |
| 详情页 | 三页签、四个面板、状态下拉 8 项；移除确认弹窗文案正确，取消后停留原页，`deleteOrder` 请求 0 |
| 相关页签 | 显示"暂无单据"空状态（库内 0 条单据生成记录） |
| 公海订单 | 只读，无新建/更多/状态下拉 |
| 1024 / 390 | 文档无横向溢出；列表 1408 下八列 1304/1304 无滚动 |
| 暗色 | 正常 |

## 8. 仍待你决定

1. **操作历史**：需要新增订单审计表（谁在什么时候改了哪个字段），并让所有写入口记录。
2. **附件 / 日程**：需要订单级附件和日程模型；现在客户级有附件，订单级没有。
3. **识别 PI**：需要 OCR/模型能力，把上传的 PI 解析成订单条目；现在只在原站见过入口。
4. **趋势图 / 列表导出**：需要明确口径（按什么维度、导出哪些列）再实现。
5. **汇率与主币种金额**：需要汇率表或每单汇率字段，否则合计只能分币种列。
6. **14 个业务状态**：需要状态模型迁移和旧数据映射，影响单据、报表、看板。
7. **产品总金额 / 附加费用总金额**：需要补全订单条目并引入附加费用模型。
8. **新建订单整页表单**：需要允许不挂询盘建单（新 `createOrder` 入口与权限）。

## 9. 证据

| 文件 | 说明 |
| --- | --- |
| `source-order-list-20261113.png`、`source-order-list-snapshot.txt` | 原站列表 |
| `source-order-detail-00809.png/.txt`、`source-order-detail-related.txt` | 原站详情与相关页签 |
| `source-order-create.png/.txt` | 原站新建订单 |
| `before-list-*.png`、`before-sidebar-expanded-1408.png` | 改前列表与左栏计数 |
| `after-list-*.png`、`v4-list-1408.png` | 改后列表 |
| `after-drawer-*.png`、`v4-order-detail-1408/1024/390.png`、`v4-order-activity-1408.png` | 抽屉与详情页 |
| `v5-info-detail-1408.png`、`v5-bryan-detail-1408.png` | 只读与可编辑两种详情页 |
| `v5-related-1408.png` | 相关页签空状态 |
| `after-remove-confirm-1408.png`、`smoke-menu.png` | 移除确认 |
| `after-status-draft-1408.png`、`after-search-1408.png`、`after-filter-panel-1408.png`、`after-settings-panel-1408.png` | 页签、搜索、筛选、列设置 |
| `after-public-orders-1408.png` | 公海订单只读 |
| `inventory-new-order-1408.png`、`inventory-generate-document-1408.png` | 本地新建订单与生成单据 |
| `compare-order-list.png`、`compare-order-tab.png`、`compare-list-before-after.png` | 并排对照 |
| `baseline.json`、`verify.json`、`v2.json`、`v3.json`、`v4.json`、`v5-edit-debug.png`、`data-compare.json` | 测量记录 |

## 10. 没看的、没做的

- 没有 `orderDate` 有值的订单；订单日期筛选只验证空结果。
- 没有回款记录，回款表行渲染和"已记录回款"提示只在代码层成立。
- 单据生成记录为 0，相关页签只验证了空状态，下载链接没有真实文件可点。
- 编辑只验证了一个文本字段（价格条款说明），日期、下拉、客户地址未逐个点。
- 原站"操作历史"页签只看过结构，没有逐条核对。
- 没有逐像素目视比对；没有点原站保存/提交/删除；没有 Git 提交，没有代码注释。
