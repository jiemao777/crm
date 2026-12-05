# 客户详情交接：r21

## 接手先看

项目：`F:/AIcrm`。以 OKKI 原站为参照，完成客户详情界面与非 AI 功能。**整体任务未完成**。

本轮 r21 只做一件事：把「完整集中编辑」从 11 个基础字段扩到负责人、客户分类、客户类型、客户阶段、客户来源、国家/地区、城市与自定义字段，并让它们进入**同一次 `companies.update` 调用**（服务端同一事务），同时补跨断点草稿保持。

## 当前运行状态（本轮实测，不是照抄回执）

| 项目 | 值 |
| --- | --- |
| 本地地址 | `http://127.0.0.1:3200/ingcho/companies` |
| 构建目录 | `apps/app/.next-customer-tabs-r21` |
| BUILD_ID | `TzhfMmWXYgPw6qVbkmeVe` |
| 上一版 | `.next-customer-tabs-r20` / `mbVdSPhvXy9ajdFDJkVu2` |
| API / App | pid 72296 / 77312，监督进程 11892，启动 2026-10-19T07:22:14Z |
| 四旗 | 全 `false`；Agent 未启动，2012 无监听 |
| 预览数据库 | `crm_ingcho_preview_view_86b1264bc6b281e0` |
| 业务摘要 | 切换前后一致：公司 27 / 联系人 25 / 邮件 1063 / 邮箱 1 / 迁移 170 |
| 根 `.env` | SHA256 与构建回执一致 |

只读验收客户（本轮浏览器核实用）：

`http://127.0.0.1:3200/ingcho/companies?record=company:cmuv2eyg80000g4u8ug1kq4m6&tab=overview`

## 一个必须知道的数据库事实

根 `.env` 的 `DATABASE_URL` 指向 `crm_ingcho_preview_isolated_c174cd8e...`（实测 0 公司、3 联系人、迁移 168），**不是**运行中的库。运行中的 API 由启动器按 manifest 选择 `crm_ingcho_preview_view_86b1264bc6b281e0`。

所以：随手用 `.env` 跑 prisma/psql 会看到空库，别据此判断数据丢失；构建与切换脚本走 `profile.database`，安全。另外 55440 端口在 `Get-NetTCPConnection` 里看不到，但 TCP 可连、psql 可查，只有 API 的已建立连接能证明它在用。

## 本轮改动

### 集中编辑contract

- `apps/app/lib/customer-profile-edit.ts`：新增 `customerProfileDraft`、`customerProfileUpdate`、`customerProfileIsDirty`，把文本、枚举、外键 id、国家/城市、负责人放进同一个 patch；新增自定义字段的 `customerProfileCustomValues` / `customerProfileCustomPatch`（NUMBER 转数字、空值 `null`、必填拦截）。
- `apps/app/components/crm/customer-profile-editor.tsx`：对话框分五段（公司资料 / 分类 / 地区 / 负责人 / 自定义字段），一次 `companies.update` 提交；负责人段只在 `record.can("assign")` 时出现；自定义字段段只在能读到可见字段定义时出现。
- `apps/api/src/companies/companies.contracts.ts`：`companies.update` 增加可选 `customFields`。
- `apps/api/src/companies/companies.service.ts`：更新事务内校验、合并、必填检查并发 `customer_field.values` 审计；与基础字段同事务，不存在“先保存一半”的状态。
- `apps/api/src/companies/customer-field-values.ts`：抽出 `mergeCustomFieldValues`。
- `apps/app/lib/customer-profile-edit-session.ts`：断点切换（Sheet ↔ Drawer 重挂载）时保留草稿并自动恢复对话框；记录数据变化时丢弃过期草稿。

### 权限与必填规则（核对结果）

| 字段 | 写入接口 | 权限门 | 备注 |
| --- | --- | --- | --- |
| 负责人 | `companies.update.ownerId` | 记录 `assign` + 服务端 `resolveOwnerId` 范围校验 | 客户端仅在 `can("assign")` 时展示；服务端仍会拒绝越权 |
| 客户分类 | `customerType` | `company.update` | 五值枚举 |
| 客户类型 / 客户阶段 | `businessTypeId` / `customerStageId` | `company.update` | 传空即清除 |
| 客户来源 | `leadSource` | `company.update` | 服务端按 LEAD/CUSTOMER 解析来源值 |
| 国家 / 城市 | `country` / `city` | `company.update` | 空串由服务端转 `null` |
| 自定义字段 | `companies.update.customFields` | `company.update` | 数字/文本/日期校验；必填写入检查 |

自定义字段定义仍走 `customerFields.list`（需 settings 读权限）；没有该权限时编辑器不显示自定义字段段，也不报错。

## 已验与未验

已验：

- 单元/合同测试：app 19 项（`customer-profile-edit.spec.ts`、`customer-profile-edit-session.spec.ts`）、API 5 项（`customer-profile-custom-fields.spec.ts`）；app 全量 419 测试通过；API 相关合同 14 测试通过；两个包 `check-types` 通过。
- 构建 r21 成功，安全切换通过，业务摘要与 `.env` 未变。
- 浏览器只读核实（bsk）：对话框出现并包含“公司资料 / 分类 / 地区 / 负责人”四段；输入草稿“草稿简称”后在桌面→手机→桌面两次跨断点后仍在；取消触发“放弃未保存的修改”，确认后数据库 `shortName` 仍为 `NULL`；控制台无报错。
- 该预览库没有可见自定义字段定义，所以自定义字段段未显示——这是预期行为，不是缺功能。

**未验（下一步必须先补）**：

- 组合保存的成功路径（基础字段 + 分类 + 地区 + 负责人 + 自定义字段一次提交）**没有在隔离库上跑过**，也没有对真实客户提交过。
- 重复警告分支（服务端重复拒绝 → 确认重提）未在本轮重跑。
- 失败留草稿、撤权后写拒绝、必填自定义字段拦截的端到端隔离测试未做。
- 负责人“有 update 但无 assign”的界面隐藏只有代码路径，没有浏览器证据。

## 仍未完成的非 AI 工作

1. 上述隔离保存/失败/重复确认/撤权测试（建议用 `.scratch/check-codex-pool-profile-edit-owned.mjs` 的临时库模式写 `CompaniesService.update` 的集成测试）。
2. 动态：原站搜索、排序、跟进模板、折叠输入取证；搜索范围必须标注“仅已加载”。
3. 联系人更多菜单、新增/排序；日程紧凑概览与展开/编辑。
4. 名称链接独立页 vs 行点击抽屉双路径；抽屉拖动宽度。
5. 部分 fixture 撤权测试 ≠ 完整权限矩阵验收。

整体任务 #11 仍在进行中。外部能力（Agent、AI 背调、企业匹配、关键词推荐）继续暂停，不再要求用户决定是否启动。

## 代码入口

- 集中编辑：`apps/app/components/crm/customer-profile-editor.tsx`
- 编辑差异与草稿模型：`apps/app/lib/customer-profile-edit.ts`
- 断点草稿保持：`apps/app/lib/customer-profile-edit-session.ts`
- 公司更新合同：`apps/api/src/companies/companies.contracts.ts`
- 公司更新事务：`apps/api/src/companies/companies.service.ts`
- 自定义字段校验：`apps/api/src/companies/customer-field-values.ts`
- 权限：`apps/app/lib/use-access.ts`

## 构建与浏览器注意事项

- 模板：`.scratch/customer-tabs-r21/build.mjs`、`switch.mjs`（由 r20 复制，切换断言已改成 r20 → r21）。下一版复制到新目录，改目标目录和旧版断言，不重跑会覆盖产物的旧脚本。
- 构建用不可达的 build-only 数据库，构建后恢复 `next-env.d.ts`；切换脚本核对监督进程身份与创建时间、备份旧回执、比较业务摘要。
- bsk 用自己 `session start` 返回的 ID，完成后 `bsk session stop <id>`；真实页面只查看，不提交编辑或合并。注意本轮模型无法读图，验收以 DOM snapshot/evaluate 为准，截图只作留档。
