# 客户列表列设置交接（2026-10-21）

本次已完成 [开发计划](customer-list-columns-plan-2026-10-21.md) 的 A、B、C、D。先完成 QA 验收与回填演练，收到用户提供的“选 1”授权及无其他写库 agent 确认后，再查 pg_stat_activity、备份并回填本地 pangoo，最后切换主预览并只读验收。

## 构建与运行

| 用途 | 目录 | BUILD_ID | 状态 |
| --- | --- | --- | --- |
| QA 3320 / API 3012 | `.next-customer-columns-20261021-qa-r4` | `V0wTenyoU1LD02u1QikiR` | 已运行、已验收 |
| 当前主预览 3200 / API 3001 | `.next-customer-columns-20261021-main-r2` | `weJIKid8coT-b6xw_etMd` | 已切换、已验收 |
| 旧主预览构建 | `.next-pangoo-create-20261021-r6` | `b98ZNhcCbD7yBdrj3Kh5H` | 保留回退，当前未运行 |

根 `.env` 哈希未变，主预览 profile 与 manifest 已选择上表新构建。运行回执中的发送、发送队列、自动同步、Agent 后台任务四项仍为 false。没有访问原站、连接 Ubuntu、执行提交或新增 Prisma 迁移。

## 已完成的行为

- 默认列按原站顺序显示。创建人使用现有自定义字段；评分读取“小满·客户评分”，说明其为迁移快照。没有评分字段时不显示评分。迁移字段仍可在列设置勾选；QA 中找到 39 个“小满·”选项。
- 已保存的隐藏列与排序继续优先，不批量改写偏好。完整列顺序会超过原有 60 项限制，偏好输入上限调整为 230。
- 迁移 EMAIL 且来源为“邮件”时，按原站标题前缀识别收发，文本继续使用 body 或 subject；非迁移 EMAIL 保持 note。图标 18px，收件与发件分别使用共享 token `#4FBFD3`、`#91C304`。
- 左侧分组、近7天联系客户、客户阶段、国家地区（洲）的标题与子项切换对应列，各维度使用一个 `dimension:*` 偏好键。公海预警沿用原视图。
- 国旗复用 `resolveCustomerImportCountry` 和现有国家导入数据，不复制国家数据。`142` 保留原值且没有国旗。时区通过 Intl 格式化，验证 `Etc/GMT-3` 为 UTC+3，也覆盖半小时时区、夏令时和无效值。
- `dimension` 只决定展示，导出预览筛选会排除它，避免严格筛选合同返回 400。tRPC 类型已重新生成，`docs/api.md` 已更新。

## 验收证据

最终 [QA 记录](../../.scratch/customer-columns-20261021/qa-final.json) 覆盖默认 14 列、四套维度列、39 个迁移字段选项、主要联系人演练后的展示、图标颜色及尺寸、国旗、时区、偏好保存后刷新保留、与全部客户的偏好隔离。录制到的 pageerror、控制台错误与 HTTP 失败均为 0。没有 Browser 插件，使用本地 Playwright；浏览器请求限制在 localhost/127.0.0.1。

1408×590 为原站对照视口；另查 1408×800、1024×800、390×844，文档均没有横向溢出。简体、繁体和英文已截图检查。横向滚动留在表格内，表格总宽 2208px。

| 截图 | 文件 |
| --- | --- |
| 全部客户 | [左侧](../../.scratch/customer-columns-20261021/qa-all.png)、[右侧评分和创建人](../../.scratch/customer-columns-20261021/qa-all-scroll-end.png) |
| 分组 | [截图](../../.scratch/customer-columns-20261021/qa-group.png) |
| 近7天联系客户 | [截图](../../.scratch/customer-columns-20261021/qa-contactWindow.png) |
| 客户阶段 | [截图](../../.scratch/customer-columns-20261021/qa-customerStage.png) |
| 国家地区 | [含原值 142](../../.scratch/customer-columns-20261021/qa-continent.png)、[亚洲国旗与时区](../../.scratch/customer-columns-20261021/qa-flags-closeup.png) |
| 窄屏 | [390px](../../.scratch/customer-columns-20261021/qa-390.png) |
| 三语 | [繁体桌面](../../.scratch/customer-columns-20261021/qa-zh-Hant-desktop.png)、[英文桌面](../../.scratch/customer-columns-20261021/qa-en-desktop.png) |

以上为 QA 合成数据截图。回填及切换后新增的 pangoo 实际数据证据见下方“主预览验收”。

定向单元测试 9/0，覆盖迁移收发、非迁移 EMAIL、维度键校验、完整列顺序及时间格式。最近动态集成测试 1/0，列偏好集成测试 2/0；两者均使用新建临时库，补已有 editable 迁移后 Prisma schema diff 为 0，测试后临时库删除已验证。

API、UI 类型检查通过，App 的 TypeScript 检查随最终两套生产构建通过；API 生产构建和定向 Biome 检查通过。全量 API 单元测试入口在 Windows 报命令行过长，改为按同一分类分批运行：234 个文件，908 pass / 3 fail。三个失败位于 `dashboard-workbench.spec.ts`，模拟数据库没有 `customerFollowTask.findMany`，单独运行也复现；本次未修改工作台业务或其测试。因此不能将“全量 API 单元测试通过”记为完成。

## C：本地回填已提交

目标仅为 `127.0.0.1:55440/crm_ingcho_preview_pangoo_20261021`。用户提供“选 1”授权，并要求写入前再查 pg_stat_activity。2026-10-21 18:51 PDT 的[写入前检查](../../.scratch/customer-columns-20261021/write-preflight.json)显示其他连接均 idle、其他活动事务 0、客户 7838、主要联系人空值 7838、列偏好 0；公司最后修改时间仍为 `2026-10-21T10:19:43.645`。QA 对应的源码哈希及根配置哈希未变。

[最终试算](../../.scratch/customer-columns-20261021/main-backfill-dry-run.json)为 7820 个姓名加邮箱唯一匹配、17 个按邮箱唯一回退、1 个跳过。姓名按导出原文比较；17 个回退与原文空白差异有关，邮箱去空白且不区分大小写。[QA 演练](../../.scratch/customer-columns-20261021/qa-backfill-rehearsal.json)覆盖姓名匹配、邮箱回退和无匹配；首次更新 2 行，重复执行 0 行。

执行 [backfill-local.mjs](../../.scratch/customer-columns-20261021/backfill-local.mjs) 时，在一个事务内锁定 company/contact、验证当前空值及候选数量，先通过 `\copy` 导出备份，再只更新 `primaryContactId IS NULL`。SQL 使用 UTF-8 文件执行。

- 备份：[primary-contact-before-2026-10-22T01-51-26-408Z.csv](../../.scratch/customer-columns-20261021/primary-contact-before-2026-10-22T01-51-26-408Z.csv)，含表头及 7838 条原始记录；备份值全部为空。
- SHA-256：`5f42723b42f8951e35bdb1fb713da815fe9dc7d95c1243466adcff8fa9a051d0`。
- [实际执行 SQL](../../.scratch/customer-columns-20261021/backfill-local-pangoo-2026-10-22T01-51-26-408Z.sql)与[执行回执](../../.scratch/customer-columns-20261021/backfill-result.json)。
- 提交后独立读回：**7837 有值 / 1 空值**；7837 条映射均匹配，5 个确定抽样均通过。
- 其余公司字段和全部联系人内容摘要未变，活动及历史数量未变。没有修改 updatedAt、写操作历史或运行主库迁移。这是迁移补全。

脚本带首次空值状态保护，已执行后不要再次运行。回退需使用备份并先确认没有后续用户编辑，避免覆盖新变更。

## 主预览验收

[切换回执](../../.scratch/customer-columns-20261021/switch/switch-result.json)核对新 BUILD_ID、API/App 进程、四项 false、Agent 无监听，以及切换前后的客户、联系人、邮件、邮箱摘要一致。旧 profile 和运行回执保留在 `.scratch/customer-columns-20261021/switch/`。

[主预览浏览器记录](../../.scratch/customer-columns-20261021/main-verification.json)确认：第一页 20/20 返回主要联系人关联；默认 14 列、四套维度列、切回全部客户、亚洲国旗及时区均通过；1408、1024、390 宽无文档横向溢出。pageerror、控制台错误及 HTTP 失败均为 0。只做读取和本地 URL 切换，没有保存列设置或创建测试数据，主库列偏好仍为 0。原站导出未填姓名的联系人仍显示空姓名，但关联及邮箱已回填。

| 主预览截图 | 文件 |
| --- | --- |
| 全部客户 | [左侧](../../.scratch/customer-columns-20261021/main-all.png)、[评分和创建人](../../.scratch/customer-columns-20261021/main-all-scroll-end.png) |
| 分组 | [截图](../../.scratch/customer-columns-20261021/main-group.png) |
| 近7天联系客户 | [截图](../../.scratch/customer-columns-20261021/main-contactWindow.png) |
| 客户阶段 | [截图](../../.scratch/customer-columns-20261021/main-customerStage.png) |
| 国家地区 | [默认维度](../../.scratch/customer-columns-20261021/main-continent.png)、[亚洲国旗及时区](../../.scratch/customer-columns-20261021/main-country-asia.png) |
| 窄屏 | [390px](../../.scratch/customer-columns-20261021/main-390.png) |

[最终完成回执](../../.scratch/customer-columns-20261021/completion.json)包含提交后映射核对、备份行数与哈希、新 BUILD_ID、四项开关及切换后的 40 次健康检查、0 失败。全量 API 单元测试的 3 个既有工作台模拟失败仍保留为已知验证限制，见上文。

## 清理与保留

QA 原库缺少已有 `customerFieldDefinition.editable` 列，已仅在 QA 执行仓库现成的 `20261021080000_customer_field_editable` SQL；没有为本需求新增迁移或对主库运行迁移。

合成客户、联系人、活动、自定义字段及本次维度测试偏好已删除。QA 的客户/联系人/字段/活动/偏好/历史计数恢复为 **12/10/0/109/0/62**，与写入前相同；字段删除后另验无评分列、无创建人列且无 HTTP 错误。QA 服务保留运行，测试浏览器已关闭。

构建、类型检查、测试、截图、试算与清理证据集中在 `.scratch/customer-columns-20261021/`；写入前的源码哈希、主库计数、配置校验及当时 40 次健康检查、0 失败见 [初次 QA 收尾证据](../../.scratch/customer-columns-20261021/final-evidence.json)。未采用的旧候选 qa-r1/r2/r3 和 main-r1 没有切到主预览，后续构建清理时可单独核对，不在本次擅自删除。
