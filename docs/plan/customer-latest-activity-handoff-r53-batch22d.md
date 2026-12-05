# 批次 22D 客户列表最近动态列

日期：2026-10-21。最近动态列已部署到本地主预览，用户已确认本批实施。本批没有迁移、根配置修改或 commit。

## 行为与权限

`companies.list.rows[]` 新增 `latestActivity: { kind, text, at } | null`。kind 为 `mail-in/mail-out/note/meeting/task/other`。普通活动按 `occurredAt ?? createdAt`，邮件按最新可见消息的 `sentAt` 比较。主题为空时取摘要，跟进记录取纯文本，摘要与跟进文本最多 80 个 Unicode 字符。邮件方向使用读者可见副本的投影。

实现位于 `apps/api/src/companies/customer-latest-activity.ts`，接入 `companies.service.ts`。已运行 `bun run --filter=api trpc:generate`，保留 `apps/api/src/generated/server.ts`。

邮件先经 `@crm/db/mail-access` 过滤；主题、摘要和时间不取线程缓存。管理员同样没有他人私有邮箱旁路。不可见的最新邮件被跳过，返回下一条可见活动或 null。遵守 `nonFollowerMail`、负责人/跟进人边界和客户邮件商机隔离；公海不显示邮件动态。业务角色读取权限与数据库嵌套关系 scope 同样生效。已删除邮件不参与选择。

查询按整页批量执行：普通活动各取最新有日期/无日期候选；邮件先按线程聚合可见时间，仅为每个客户的胜出线程读取最新可见主题。返回的正文候选最多每客户两条普通活动、一条邮件。线程时间聚合量会随该页客户的可见邮件线程量增加，但不按客户逐行发起请求。隔离库中 1 个和 100 个客户均为 24 条 SQL（包含权限读取和事务）。没有新增索引。

## 列表呈现

`apps/app/app/(app)/[slug]/companies/companies-table.tsx` 新增 `latestActivity`；共享图标和文本组件位于 `packages/ui/src/components/customer-latest-activity.tsx`。收到邮件用蓝色信封，发送邮件用绿色纸飞机，均使用共享语义 token。

默认列位于邮箱后、客户分组前，宽 160px，不提供排序，单行截断，`title` 展示全文。无活动使用既有空值样式。原有 `lastActivity` 相对时间列继续默认隐藏。

已保存的列设置沿用原来的 `orderedColumnIds`：已有顺序保留，新列追加到该用户已保存顺序之后；已有隐藏列名单不覆盖，因此新列默认可见。没有重写任何用户保存的偏好。未保存偏好使用本批默认顺序。

原站依据沿用计划的 S1 客户列表截图和测量。本次额外访问原站仅用于 C2 动态分组，访问范围和停止证明见 C 批交接。

## 验证结果

| 检查 | 结果 |
| --- | --- |
| API 单元 `customer-latest-activity.spec.ts` | 2 通过，0 失败 |
| 隔离库集成 `customer-latest-activity.integration.spec.ts` | 1 通过，0 失败，24 个断言；schema diff 0；临时库已删除 |
| 原有跟进人 `customer-followers.spec.ts` | 5 通过，0 失败 |
| API、App、共享 UI 类型检查 | 通过 |
| 新增可检查文件 Biome | 通过；共享组件目录由仓库配置排除 |
| QA 收件/发件/跟进/无动态 | 分别返回 mail-in/mail-out/note/null，图标、宽度、截断正确 |
| QA 第二成员 | 能看到四个合成客户，负责人私有邮件动态为 null，主题不出现在结果中 |
| 多视口/三语 | 1408 简体、390 简体、1024 繁体、1408 英文，无文档横向溢出 |

集成覆盖同线程可见与私有消息、缓存主题不泄露、负责人/跟进人设置、设置切换、共享授权撤销、公海限制、无主题回退、删除邮件、普通活动时间回退、角色拒绝、嵌套 followup own 范围及 100 行固定查询次数。测试命令：

```powershell
node .scratch/r53-batch22/run-owned.mjs test/customer-latest-activity.integration.spec.ts r53-batch22-latest-owned --standard-runner
```

测试 runner 从当前主库只导出 schema 到独立临时库，不复制数据；四项开关在测试进程中关闭。最终[receipt](../../.scratch/r53-batch22-latest-owned-result.json)确认清理完成。[浏览器验收](../../.scratch/r53-batch22/local/verification.json)与[截图](../../.scratch/r53-batch22/local/list-latest-1408.png)可直接查看。

负责人浏览器无控制台错误。第二成员列表中的既有 `customerFields.list` 请求因缺少字段管理权限返回一次 403；这条请求并非本批新增，已记录为既有问题，未将全场景声称为 0 错误。

同参数单行 `companies.list` 探测 7 次，中位数改动前 72.30ms、之后 65.26ms。探测的是列表计数辅助请求（pageSize=1），不代表 20/100 行整体性能提升。100 行的固定查询次数另由隔离库测试验证。测量在[before](../../.scratch/r53-batch22/list-timing-before.json)、[after](../../.scratch/r53-batch22/list-timing-after.json)。

## 清理与当前运行

QA 临时创建 4 个客户、4 条跟进人关联、2 个线程、2 封邮件及副本、1 条跟进记录、1 条历史事件、1 条第二成员会话，均已删除。未修改现有成员角色。客户/邮件/线程/活动/历史计数由 12/16/3/109/62 恢复为 12/16/3/109/62，临时客户剩余 0；见[写入前](../../.scratch/r53-batch22/qa-before.txt)、[清理读回](../../.scratch/r53-batch22/qa-cleanup.txt)。

本机运行版本、BUILD_ID、主库摘要、四项开关及 `.env` 哈希统一见[C 批当前运行](customer-detail-handoff-r53-batch22c.md#当前运行与保护)。主预览与 QA 各 30 轮健康通过，0 失败，页面 BUILD_ID 匹配。旧构建未删除，状态见[B 批](customer-build-cleanup-handoff-r53-batch22b.md)。

最终[源码核对](../../.scratch/r53-batch22/final-source-audit.json)确认生产源码在健康检查后未变。健康记录之后仅修正集成测试 Prisma 日志泛型类型，并重新通过 API 类型检查和同一隔离库测试。`docs/api.md` 已补最近动态字段与权限契约。

补充：用户再次授权后，旧构建清单已删除，“最近”分组已取证并对齐，见 [B 批](customer-build-cleanup-handoff-r53-batch22b.md) 和 [E 批](customer-timeline-groups-handoff-r53-batch22e.md)。后续仍有原计划列明的评分、高级筛选、关联业务、暂缓 AI、真实发信和 Ubuntu 工作，本批没有恢复这些能力。

复用脚本时注意：Windows `psql -c` 传中文可能按本地编码破坏 UTF-8，应使用 UTF-8 SQL 文件；窄屏抽屉为 `data-slot="drawer-content"`，桌面为 `sheet-content`。浏览器登录凭据仅从既有本地脚本读取，不写入交接或打印。
