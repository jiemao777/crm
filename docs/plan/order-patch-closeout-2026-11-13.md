# 订单显示补丁交付说明

日期：2026-11-13。依据：[order-patch-2026-11-13.md](order-patch-2026-11-13.md)，以及随后用户同意的补充：列表接口多读一个只读字段 `orderName`。没有改数据库、环境变量、能力开关或权限判断；没有保存或删除任何订单，没有改任何人的列设置。

## 1. 改动文件

| 文件 | 内容 |
| --- | --- |
| `apps/app/components/crm/order-name.tsx` | 新增。`orderDisplayName(orderName, dealName)` 与 `<OrderName>` 组件 |
| `apps/app/app/(app)/[slug]/orders/orders-table.tsx` | "订单名称"列改用 `OrderName` 并传入 `row.orderName`；"客户地址"列加 `defaultHidden`；`hide` 参数默认值改为 `["address"]`；订单名称搜索框加 `title` 提示 |
| `apps/app/components/crm/order-detail-parts.tsx` | `OrderFacts` 增加 `dealName`；"订单名称"只读时走 `OrderName`，可编辑时输入框只放 `orderName`、`dealName` 只做占位 |
| `apps/app/components/crm/order-detail-page.tsx` | 摘要卡"订单名称"改用 `OrderName`；把 `order.deal.name` 传给 `OrderFacts` |
| `apps/app/components/crm/record-sheet/orders-panel.tsx` | 新增 `dealName` 参数；行内订单名称改用 `OrderName`；展开区把 `dealName` 传给 `OrderFacts`、`OrderDetail` |
| `apps/app/components/crm/record-sheet/deal-sheet.tsx` | 给 `OrdersPanel` 传 `deal.name` |
| `apps/api/src/deals/deals.service.ts` | `deals.orderList` 的 select 增加 `orderName: true`（只读字段，不改筛选、排序、权限） |
| `apps/app/test/order-name.spec.ts` | 新增。覆盖"订单自己的名称 / 回退询盘名称 / 都为空"三个分支 |
| `apps/api/test/order-list.spec.ts` | 行 fixture 加 `orderName`，断言返回行里带上该字段 |
| `apps/api/src/deals/deals.contracts.ts` | 新增 `orderNameUpdateInput`：更新时允许 `null` 或空白，统一成 `null`（新建仍要求非空） |
| `apps/api/src/deals/deals.service.ts` | `updateOrder` 里 `orderName` 为空时写入 `null` |
| `apps/api/test/order-fields.contracts.spec.ts` | 原来的"空名称被拒绝"改为"空名称/空值清成 null" |

## 2. 订单名称规则

```ts
orderDisplayName(orderName, dealName)
// orderName 去空格后非空 → 用它
// 否则 dealName 非空 → 用它，并标注“（询盘名称）”
// 都为空 → “—”
```

- 标注是值后面的次要色小字 `（询盘名称）`，`title` 里同样写明"来源：询盘名称"。
- 列表、抽屉行、抽屉展开区、详情页摘要卡与基本信息都调用同一个组件。
- 详情页与抽屉的编辑框：`value` 只取 `orderName`（空就是空），`placeholder` 是询盘名称；保存时只会提交输入框内容，不会把询盘名称写进订单。
- 搜索框"订单名称"的 `title` 提示"同时匹配订单名称与询盘名称"（接口本来就同时搜两个字段）。

## 3. 列表"订单名称"列的排序

这一列**不参与排序**：`orders-table.tsx` 的 `id: "name"` 没有 `sortable`，改前改后都一样。可排序的是订单编号、客户、状态、总额、负责人、创建时间。接口的 `sort` 白名单没有动。

## 4. 客户地址默认隐藏

- 列声明加 `defaultHidden: true`，同时把 URL 状态 `hide` 的默认值从 `[]` 改成 `["address"]`（订单列表的列偏好只存在 URL 的 `hide` 参数里，没有服务端保存）。
- 列设置在"表格设置"里仍然列出"客户地址"，可以勾选打开；勾选后地址列出现。
- 已保存过列设置的人：URL 里已有显式 `hide=...`，默认值不生效，地址列维持他们保存时的状态。用 `?hide=name` 模拟验证：地址列显示、订单名称列隐藏。
- 验证账号：`info@`，全新上下文（没有历史 `hide` 参数）。只看未点，没有勾选或取消任何列。

## 5. 验收结果

| 项目 | 结果 |
| --- | --- |
| 列表默认列 | 订单编号、客户、订单名称、状态、总额、负责人、创建时间；无"客户地址" |
| 列表订单名称（无自有名称） | 首行 `SC2610004（询盘名称）`，与改前显示的值相同，多了来源标注 |
| 列设置 | "客户地址"未勾选，其余列已勾选 |
| 保存过偏好的情况 | `?hide=name`：地址列显示、订单名称列隐藏 |
| 抽屉订单页签行内 | `00809 SC2610004（询盘名称）` |
| 抽屉展开区基本信息 | `订单名称 SC2610004（询盘名称）` |
| 详情页摘要卡 | `订单名称 SC2610004（询盘名称）` |
| 订单名称搜索 `SC2610004` | 1 张（共 1 条） |
| 编辑框（Bryan 的 00801） | 输入框为空，占位文字是询盘名称"刘彬菲律宾FEEDMATE112吨酵母粉订单"；按 Escape 取消，`updateOrder` 请求 0 |
| 清空名称（不写数据） | 用不存在的订单 id 发 `updateOrder`，`orderName` 分别为 `null`、`"   "`、`"SO-9"`：三者都通过校验、返回 404 `No order with id`（改前空值会返回 400 校验错误） |
| 接口返回字段 | `deals.orderList` 行里出现 `orderName`（当前全部 `null`），行键：company、createdAt、currency、customerAddress、deal、id、itemCount、orderName、orderNumber、owner、status、totalCents |
| 有自有名称时 | 通过详情页编辑把 00801 的名称设为 `TEST-ORDER-NAME-13`，列表该行显示 `TEST-ORDER-NAME-13`、**不带**"（询盘名称）"；随后还原，列表回到 `刘彬菲律宾FEEDMATE112吨酵母粉订单（询盘名称）` |
| 数据 | 共 838 条、首页 25 行；还原后 `orderName` 非空的订单 0 张；订单编号/客户/状态/总额/负责人/创建时间与改前逐行比对 0 差异 |
| 控制台 | 无新增应用报错 |

## 6. 检查与构建

| 项目 | 结果 |
| --- | --- |
| `app` 测试 | **479 pass / 0 fail**（新增 3 个订单名称规则用例） |
| `api` 单元测试 | **543 pass / 0 fail**（含更新契约的空名称用例） |
| 订单列表契约测试 | 4 pass / 0 fail（含 `orderName` 断言） |
| `app` / `api` check-types | 全部通过 |
| 改动文件 Biome | 0 错误、0 警告 |
| 生产构建 | `apps/app/.next-order-polish-20261113-r16`，**BUILD_ID `AkrwBtg9uBPOIMZ-cAbQQ`**（清空名称是接口行为改动，App 没有源码变化，未重建；API 已重启） |
| 启动脚本 | `.scratch/ui-polish-20261111/dealb/dealb.mjs` 与 `.scratch/customer-polish-20261112/dealb/customer-polish.mjs` 的 `APP_BUILD_DIR` 均已指向 r16 |
| 运行确认 | `/_next/static/AkrwBtg9uBPOIMZ-cAbQQ/_buildManifest.js` 返回 200，App 与 API 已重启 |

## 7. 清空订单名称

`orderUpdateArgs` 的 `orderName` 改成可空：传 `null`、`""` 或纯空白都会存成 `null`，订单名称回到空，列表和详情页随之回退显示询盘名称；传正常字符串仍然保存。新建订单的 `orderName` 仍要求非空（`orderCreateInput` 没动）。

验证没有写真实数据：用不存在的订单 id 发 `updateOrder`，`null`/空白/正常值三种输入都通过校验并返回 404 `No order with id`；改前空值会在校验阶段返回 400。

## 8. 证据

目录 `F:/AIcrm/.scratch/order-patch-20261113/`：

| 文件 | 说明 |
| --- | --- |
| `list-default-1408.png` | 默认列表（无客户地址列，订单名称带标注） |
| `settings-1408.png`、`settings-detail-1408.png` | 列设置面板 |
| `list-saved-preference-1408.png` | `?hide=name` 模拟已保存偏好 |
| `drawer-orders-1408.png`、`drawer-expanded-1408.png` | 抽屉行内与展开区 |
| `detail-1408.png` | 详情页摘要卡与基本信息 |
| `edit-box-1408.png` | 编辑框为空、占位是询盘名称 |
| `list-order-own-name-1408.png`、`list-order-name-reverted-1408.png`、`list-final-1408.png` | 订单有自有名称 / 还原后 / 最终状态 |
| `verify.json`、`verify-api-ordername.json`、`verify-ui-ordername.json`、`verify-clear-probe.json`、`data-compare.json` | 验收与接口、清空探针、逐行比对原始数据 |
| `verify.mjs`、`verify-settings.mjs`、`check-boxes.mjs`、`drawer-check.mjs`、`compare.mjs`、`verify-api-ordername.mjs`、`verify-ui-ordername.mjs`、`verify-clear-probe.mjs` | 可重跑的脚本 |
