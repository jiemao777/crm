# 订单状态与人民币合计交付（2026-11-14）

范围：Pangoo 本机 3310 / 3311，数据库 `crm_pangoo_dealb_20261110`。用户反馈订单页状态页签与底部合计与原站不一致，用户要求直接完成。原站数据取自本地导出 `.scratch/okki-deals-import-20261110/orders-p1..17.json`，未访问原站。

## 改动

- 新表 `salesOrderStatusOption`，订单 `statusOptionId` 指向它；`status` 保留为阶段，公海只读等规则不变。迁移 `20261114010000_order_status_options_cny`。
- 订单新增 `exchangeRate`、`additionCostAmount`、`importedReceivedCny`、`importedOutstandingCny`。
- `deals.orderStatusOptions`、`orderList.summaryCny`、`deals.orders` 行的 `statusOption` / `exchangeRate` / `cny`；创建和修改订单接受 `statusOptionId`、`exchangeRate`。详见 [API 说明](../api.md)。
- 前端：列表 15 个页签（全部 + 14 个原站状态，含 0 数量）、底部 5 项人民币合计；详情页汇率（可编辑）及主币种订单 / 已回款 / 待回款金额；详情、侧栏、客户业务页的状态显示与选择改用状态列表。
- 回填脚本 `.scratch/order-status-cny-20261114/backfill.ts --apply`：导入原站 14 个状态并替换 8 个默认状态，838 张订单写入状态、汇率、附加费用、已回款与待回款快照，订单名称为空时补原站名称。

## 结果

| 项目 | 本机 | 原站（2026-11-13 快照） | 差异来源 |
| --- | --- | --- | --- |
| 订单金额 | CNY 117,143,547.01 | CNY 117,149,070.79 | 0142（130.88）、00810（5,392.90） |
| 已回款 | CNY 15,118,859.70 | CNY 15,118,859.7 | 无 |
| 待回款 | CNY 92,321,112.07 | CNY 92,326,504.97 | 00810 |
| 产品总金额 | CNY 116,924,287.32 | CNY 116,929,811.1425 | 0142、00810 |
| 附加费用总金额 | CNY 219,259.52 | CNY 219,259.5167 | 无 |

状态数量与原站一致，收款完成为 550（缺 0142）。0062、0077 的状态在原站已被删除，只计入"全部"。

待回款按原站快照原样累加：14 张超收订单的快照为负数（合计 −676,098.16），原站合计包含这些负数。首次上线时按单笔不低于 0 处理导致合计多出 676,098.16，已改为快照不截断，无快照的订单仍不低于 0。

## 已知情况

- 0142：客户在原站导出中缺失（`missing-company-ids.txt`），订单无法导入。**2026-11-14 后续已补导**，合计随之变化，见 `order-0142-czyk-fix-2026-11-14.md`。
- 00810：原站有、本机不同步。
- CZYK220922：EUR 订单汇率为 100EUR = 59,765.79CNY，约计 3,700 万人民币，原站数据如此，照原样保留。**2026-11-14 后续已改为 765.79（待回款快照 475,096.12）**，见 `order-0142-czyk-fix-2026-11-14.md`。
- 单元测试：API 548 + 新增，订单相关 10/0；App 479/0；类型检查与 Biome 通过。
- 浏览器（1408 宽，已登录账号）：页签、合计、订单名称、详情汇率与金额核对通过，控制台无错误。该账号对所查订单无编辑权限，状态下拉未实际打开；未保存任何修改。

## 运行与回退

- 构建 `apps/app/.next-order-status-cny-20261114-r1`，BUILD_ID `cUsYdU672nQHb9MnOexyA`；两份启动器 `APP_BUILD_DIR` 已指向该目录。
- 数据库回退：`.scratch/order-status-cny-20261114/crm_pangoo_dealb_20261110-before.dump`（`pg_restore`）。
- 启动器回退：同目录 `dealb.mjs.before`、`customer-polish.mjs.before`。
