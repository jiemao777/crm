# 客户详情交接：r28

## 这一版做了什么

**跟进模板**（动态输入框里选择/管理模板）：

- 数据：新增 `ActivityTemplate` 模型与迁移 `20261019090000_activity_templates`（表 `activityTemplate`：name、body、kind、createdById、时间戳，name 索引）。
- API：`ActivityTemplatesService` + `activities.templateList / templateSave / templateDelete`；读需 `followup.read`，新建需 `followup.create`，修改需 `followup.update`，删除需 `followup.delete`。
- 客户端：`FollowupTemplatePicker`（输入框里的「模板」按钮）——列出模板并插入到跟进内容（已有文字时换行追加，空模板不会清空草稿），并提供「管理模板」对话框（名称 + 内容 + 保存，空内容时保存禁用）。插入语义抽成 `lib/followup-template.ts` 并有单元测试。

## 当前运行状态（实测）

| 项目 | 值 |
| --- | --- |
| 构建目录 | `apps/app/.next-customer-tabs-r28` |
| BUILD_ID | `PQwP0RNvR0fkXnZsS067-` |
| 上一版 | `.next-customer-tabs-r27` / `fOyWhZmr-Iu7rDVosO3sF` |
| API / App | pid 14748 / 29600，监督进程 39740，启动 2026-10-19T08:28:32Z |
| 四旗 | 全 `false`；Agent 未启动，2012 无监听 |
| 业务摘要 | 切换前后一致：27 / 25 / 1063 / 1 |
| 迁移数量 | **170 → 171**（本轮新增 `activity_templates`，属有意的 schema 变更；切换前后一致） |

## 迁移与安全边界

- 迁移只在预览库执行了一次：建表 + 建索引 + 写入 `_prisma_migrations` 记录（checksum 与文件一致），并已核对四张业务表的行数与摘要不变。
- 集成测试在一次性临时库上跑（从预览库 `pg_dump --schema-only`），跑完 `DROP DATABASE ... WITH (FORCE)` 并核对已删除。

## 验证

- API 集成：`activity-templates.integration.spec.ts` 1 项 10 断言——创建、改名、跨用户共享读取、只有 read 权限的成员写入/删除均被 `Forbidden`、空名称拒绝、删除后重复删除报错；回执 `testPassed: true`、`cleanupVerified: true`。
- app：439 测试通过（新增模板插入语义 3 项）；`check-types`（app + api + ui）通过。
- 浏览器（r28，只读）：动态输入框出现「模板」按钮；弹出层显示「暂无跟进模板 / 管理模板」；管理对话框含名称与内容输入、空内容时「保存模板」禁用。未创建任何模板，未写入业务数据。

## 仍未完成

1. 日程紧凑行与「展开全部」仍缺真实浏览器证据（预览库 `customerSchedule` 为 0 行）；需要 fixture 渲染或组件渲染测试。
2. 联系人「新增/排序」中排序交互的对照取证。
3. 历史卡片里客户分类行的截图证据。
4. 局部 fixture 撤权测试 ≠ 完整权限矩阵验收。

整体任务 #11 保持进行中；Agent、AI 背调、外部匹配继续暂停。
