# r53 批次 4：客户操作保存验收

日期：2026-10-20。范围为新建/编辑、标签、分组、字段、跟进、转移、重新分配、公海的保存闭环。未提交 commit；后续进入批次 5，批次 1/2 的其他功能缺口不随本批关闭。

## 当前运行与验收结论

主预览与独立 QA 已完成批次 4 验收，两套 API 均已重启，实际 HTTP 返回以下构建号，health/database 为 ok/up。

| 环境 | 构建目录 | BUILD_ID |
| --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-operations-r53-batch4-r2` | `ocqRtvJasfY5aXE-ceNKx` |
| QA 3320 / API 3012 | `.next-customer-operations-r53-batch4-qa-r2` | `ZMYI1QIsS3akOCxFuTkKM` |

交接时主预览 supervisor 77604 / API 64336 / App 37588；QA API 57048 / App 26268。操作前重新核对 PID 归属，不能直接依赖历史数值。

- API、App 类型检查通过；两套最终生产构建 TypeScript 通过。
- 定向测试 34 通过、0 失败、296 断言，覆盖归属权限、标签隐私与防重、字段/公司历史、公海事务与契约。
- 最终标签双击仅一条 `assignTags ok` 请求，无重复冲突；A 最终保留标签3，新增且只新增一条“标签2、标签3 → 标签3”的历史。
- 主预览只读检查列表、详情、新建主体及箭头。没有对真实业务记录提交修改。QA 浏览器最终历史显示中文字段名称及前后值；两页浏览器 error 日志为空。
- 主预览公司27、联系人25、邮件1063、邮箱1、迁移174；四张业务表的摘要在最终页面验收后与开工基线完全一致。
- 根 `.env` SHA256 仍为 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`；四项开关 false，Agent 2012 和临时3203无监听。QA Agent 保持离线地址。

## 修正

1. 公司标签单客户与批量修改，现在与关系写入处于同一事务，写入 `COMPANY_EDIT / companyTags` 的标签名称前后快照。无变化不新增历史；私人标签不进入所有客户读者可见的历史。前端显示“公司标签”，保留三语映射。
2. 旧权限模式下，公海交易可见性会创建一个没有细粒度 grants 的上下文；原有负责人校验误把它当成细粒度授权，导致管理员选中合法接收成员仍被拒绝。现在根据实际 policy 和请求 grants 区分该场景，继续校验成员身份、启用状态、记录范围。普通成员不能借此转移给其他人，启用权限后的无授权请求仍拒绝。
3. 详情标签保存增加同步提交锁，避免连续点击在 React 状态更新前重复提交。数据库版本校验保留。

没有数据库迁移，没有新增环境变量，没有启用真实 AI 或发信。

## 原站对照

原站仅打开编辑、转移、重新分配、移入公海表单及批量菜单，全部取消，无业务写入。

| 原站观察 | 本地验证与适配 |
| --- | --- |
| 转移与重新分配分别选择目标成员；订单、邮件、日程共享独立勾选 | 两种操作独立提交，三个共享选项保持未勾选；刷新后负责人正确，历史显示前后负责人 |
| 公海确认包含原因选择 | 本地按配置必填原因，未选禁用确认；保存原因快照、原负责人、公海版本，支持领取回私海 |
| 编辑保存公司资料及联系人 | QA 新建 A/B、编辑 A 城市与说明，联系人关联、刷新读回及历史核实 |
| 标签、字段、分组和跟进具有独立入口 | 本地按已有数据合同保存；不新增原站缺少本地契约的字段或共享业务能力 |

原站证据为该账号的可见界面，未在原站提交，因此不宣称原站的批量失败事务语义。后端继续采用本地已有的整批原子提交合同。

## 保存与异常验收

所有业务写入只发生在独立 QA 的 `R53-B4 保存闭环 A/B` 合成客户。

| 操作 | 证据 |
| --- | --- |
| 新建 | A 连续点击只创建一家公司和一个联系人；B 正常创建。新建主体/箭头分别完成鼠标和键盘命中；主体打开表单，箭头打开导入菜单 |
| 编辑 | A 城市 Paris→Lyon、说明保存后刷新一致，只有一条对应编辑历史 |
| 标签 | A 标签1→标签2产生一条公司标签历史；A/B 批量加标签3，各新增一条历史，保留原标签 |
| 分组 | A 加入 `R53-B4 验收分组`，刷新列表与详情一致，历史记录分组变化 |
| 字段 | A 星级改为4，数据库、列表、详情与历史一致 |
| 双客户跟进 | 提交前临时把 B 切为公海，提交失败，两位客户均零写入、正文保留；恢复 B 后双击重试，每客户只有一条同正文活动 |
| 转移 | A 从 quality-owner 转至验收接收成员，重试沿用原 requestId，回执及历史各一条 |
| 重新分配 | A 分配回 quality-owner，刷新一致；B 用于权限撤销后的原请求恢复测试 |
| 公海 | A 选择“价格不合适（隔离验收）”后移入公海；私海列表移除，公海列表/详情可读；领取后恢复私海，RELEASE/CLAIM 各一条 |
| 权限撤销 | B 准备分配后，把 QA 测试操作者临时降为 member，提交返回 FORBIDDEN；归属与历史未写。恢复 owner、刷新后可恢复未决请求，双击重试成功一次 |
| 重复/混合目标 | 新建、编辑、归属、公海、标签及跟进使用连续点击验收；不可访问目标使整批失败，无“部分成功”伪提示 |

QA 操作者角色已恢复 owner，故障注入已撤回。A 最终属于 quality-owner，B 属于合成接收成员；两者均 PRIVATE。合成成员没有新增登录凭据。保留测试数据用于后续回归，不删除既有 QA 样例。

创建公司本身沿用现有数据合同：公司记录及创建时间为创建证据，新增联系人有 CONTACT_CREATE；没有新增 COMPANY_CREATE 历史枚举。跟进正文在活动时间轴，公海记录来自 CustomerPoolEvent，不能只查询 CustomerHistoryEvent 就判断留痕缺失。

## 改动文件

- `apps/api/src/companies/customer-tags.service.ts`
- `apps/api/src/companies/customer-history.ts`
- `apps/api/src/crm/access.ts`
- `apps/app/lib/customer-history-display.ts`
- `apps/app/components/crm/customer-tag-editor.tsx`
- `apps/api/test/customer-bulk-tags.spec.ts`
- `apps/api/test/crm-access.spec.ts`

工作区这些文件部分早已修改或未跟踪；本批前副本保存在证据目录 `before/`，不能将当前整个 git diff 视为本批改动。不要 `git add -A`。

## 证据与恢复

证据根目录：`C:/Users/Chen/AppData/Local/Temp/aicrm-r53-batch4/`。

- `evidence/source-edit.*`、`source-transfer.txt`、`source-reassign.txt`、`source-pool.txt`：原站只读证据。
- `evidence/bulk-failure.*`、`bulk-failure-db.txt`、`bulk-success-db.txt`：原子失败、留稿、重试。
- `evidence/permission-denied-db.txt`、`permission-denied.txt`、`permission-recovered.txt`：权限变化及恢复。
- `evidence/operations-readback.txt`：公司、字段、标签、归属历史读回。
- `evidence/final-readback.txt`、`final-runtime.json`、`tests-final.log`：最终数据库、运行保护与测试结果。
- `evidence/qa-final-history.png`、`qa-final-history.txt`、`main-final-list.png`：最终浏览器证据。
- `final-readback.sql`：最终只读查询，覆盖标签、历史、公海事件、归属回执、操作者角色、跟进计数。
- `main-r2/`、`qa-r2/`：最终构建与切换回执；`main-final/`、`qa-final/` 为本批第一版历史。
- `.scratch/r53-batch4/{seed,fault,role}.ts` 为受数据库身份断言保护的 QA 验收辅助脚本，不是产品能力。

主预览配置 `.scratch/ingcho-local-runtime.json`；回执 `C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/`。QA 配置 `.scratch/customer-nonempty-20261019/{profile,processes}.json`。重启前确认主预览 manifest.json 存在，核对实际进程命令与归属。API 代码修改必须重启 API。

切换脚本先核对当前构建、进程归属、配置摘要并备份回执，然后重启。旧脚本含旧构建断言，不可盲跑。回退应用可选之前已验收批次 3 构建；API 若需回退，按 `before/` 逐文件比较本批补丁，不能覆盖早于本批的其他修改。
