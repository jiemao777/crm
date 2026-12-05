# 客户详情交接：r22

## 这一版和 r21 的关系

r21 已把「完整集中编辑」做出来（负责人、客户分类/类型/阶段/来源、国家/城市、自定义字段进入同一次 `companies.update`，服务端同一事务；断点重挂载保留草稿）。详见 [r21 交接](customer-detail-handoff-r21.md)。

r22 是 r21 的补验版本，只多了两件事：

1. **隔离库集成测试**（补齐 r21 的未验项）：组合保存、必填回滚、未知字段拒绝、重复警告确认、撤权拒绝，全部在一次性临时库上跑通。
2. **客户分类进入历史**：`customerType` 原来不写 `资料/历史`，本轮补进 `customerHistoryChange`、`customerCompanyHistoryChanges` 与 `appendCustomerHistory` 的允许字段列表，并在「操作历史」「客户编辑记录」两处补中文/英文标签与枚举值显示。

## 当前运行状态（实测）

| 项目 | 值 |
| --- | --- |
| 本地地址 | `http://127.0.0.1:3200/ingcho/companies` |
| 构建目录 | `apps/app/.next-customer-tabs-r22` |
| BUILD_ID | `gIbMEABQNm5-jUyZcrYq0` |
| 上一版 | `.next-customer-tabs-r21` / `TzhfMmWXYgPw6qVbkmeVe` |
| API / App | pid 34376 / 24300，监督进程 43620，启动 2026-10-19T07:42:31Z |
| 四旗 | 全 `false`；Agent 未启动，2012 无监听 |
| 业务摘要 | 切换前后一致：27 / 25 / 1063 / 1、迁移 170 |
| 预览数据库 | `crm_ingcho_preview_view_86b1264bc6b281e0` |

## 隔离集成测试

脚本：`.scratch/run-profile-update-integration.mjs`（从预览库 `pg_dump --schema-only` 建一次性库 `crm_profile_update_test_<hex32>`，跑完 `DROP DATABASE ... WITH (FORCE)` 并核对已删除）。

用例：`apps/api/test/customer-profile-update.integration.spec.ts`，1 测试 22 断言，覆盖：

- 一次更新同时写入名称、简称、客户分类、客户类型、客户阶段、国家、城市、负责人与自定义字段；库里逐项核对，并保留未触碰的自定义字段值。
- 自定义字段审计（`customer_field.values`）与公司历史（`name/shortName/country/city/businessType/stage/owner/customerType`）写入。
- 必填自定义字段被清空 → `BadRequestException`，名称与自定义字段**均未落库**（事务回滚）。
- 未知自定义字段键 → `BadRequestException`。
- 重复警告：`ConflictException` 携带 `duplicate.confirmation`，确认前不写库；带确认重提成功。
- 撤权用户（只有 `company.read`）更新 → `ForbiddenException`，名称不变。

回执：`.scratch/customer-profile-r21/integration-result.json`（`testPassed: true`、`cleanupVerified: true`）、`.scratch/customer-profile-r21/integration-run.log`。

诊断期间发现并修掉的真实缺陷：`customerType` 不在 `appendCustomerHistory` 的允许字段 refine 里，导致改分类会抛 ZodError 拒绝整次保存——这是 r21 的回归点，r22 已修。

## 浏览器核实（r22，只读）

- 打开验收客户 → 资料 → 编辑：对话框四段（公司资料 / 分类 / 地区 / 负责人）正常，控制台无报错；取消可正常关闭。
- 截图：`.scratch/customer-profile-r21/r22-dialog.png`。
- r21 的跨断点草稿保持证据仍然有效（`verification.json`、`dialog.png`、`phone-dialog.png`）；本轮没有重复跑断点切换。

## 测试与类型

- app：`customer-profile-edit`、`customer-profile-edit-session`、`customer-detail-parity` 24 测试通过；更早的全量 419 测试在 r21 前通过。
- API：`check-types` 通过；相关合同 14 测试、`customer-profile-custom-fields` 5 测试通过；新增集成测试 1 项通过。
- 构建与切换回执均 `passed: true`。

## 仍未完成

1. 历史卡片里 `customerType` 的显示只有类型检查与集成断言，没有浏览器读图证据（历史记录里目前没有分类变更行）。
2. 负责人“有 update 无 assign”的界面隐藏仍缺浏览器证据。
3. 动态的搜索/排序/模板/折叠输入；联系人更多菜单与日程紧凑概览；名称链接独立页双路径；抽屉拖动宽度。
4. 局部 fixture 撤权测试 ≠ 完整权限矩阵验收。

整体任务 #11 保持进行中；Agent、AI 背调、外部匹配继续暂停。
