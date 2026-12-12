# CRM 日常工作性能回归

本轮以 `1a6b3c0` 为基线，比较工作台、客户公海、邮件和 Agent 任务的常用路径。改动不需要数据库迁移或新增环境变量。

## 邮件列表

在 Windows、Bun 1.4.2 和本机隔离 PostgreSQL 上运行 `listMailThreads`。同一个进程交替调用基线和新版本，各预热 2 轮后取 11 轮中位数。每轮完整比较两个返回对象，包括行顺序、游标、个人状态、附件和总数。计时涵盖服务函数及数据库往返，未计入浏览器渲染和外部网络。

| 场景 | 原耗时 | 新耗时 | SQL 次数变化 |
| --- | ---: | ---: | ---: |
| 逐封显示，首页 50 封 | 46.4 ms | 33.1 ms | 38 → 30 |
| 逐封显示，第 12 页 | 45.0 ms | 32.4 ms | 38 → 30 |
| 使用游标读取后 50 封 | 50.4 ms | 20.3 ms | 37 → 29 |
| 按主题搜索，结果为空 | 12.8 ms | 8.8 ms | 20 → 9 |
| 按会话显示，首页 5 个长会话 | 411.6 ms | 19.2 ms | 40 → 32 |

样本为一个用户的 1,000 个会话，每个会话 20 封来信，每隔一封带一个附件。邮件按序号从 1 到 20,000 写入，每 4 封共用一个时间戳，使用全部邮件视图。这个分布专门覆盖长会话和同一时刻的分页。实际效果受邮件分布、权限、筛选条件和数据库负载影响。

逐封视图用时间和邮件 ID 定位下一页。会话视图按最新可见邮件的时间和会话 ID 排序。搜索时，匹配的邮件决定会话是否入选，列表仍显示最新可见邮件。首页遇到同一会话重复出现时，逐次扩大候选范围，最多查询 3 批，每批最多 2,048 行。候选仍不足时保留完整聚合查询。附件统计先排除正文引用的内嵌图片，再读取最多 5 个预览文件。

## 工作台与任务

| 回归场景 | 观察值 | 测试入口 |
| --- | --- | --- |
| 201 位客户，2 天未联系规则，预测 7 天 | 成员查询 45 → 1，候选页查询 15 → 5 | [公海预测](../../apps/api/test/customer-pool-forecast.spec.ts) |
| 20 位成员，40 条跟进和回复任务 | 执行人字段读取 800 → 40 | [工作台统计](../../apps/api/test/dashboard-insights.spec.ts) |
| 搜索和客户查重 | 单次调用内复用权限，下一次调用重新读取 | [搜索授权](../../apps/api/test/search-authorization.spec.ts) |
| 新版工作台问候语和面板 | 每轮刷新共享一次摘要请求 | [查询订阅](../../apps/app/test/workbench-queries.spec.ts) |
| Agent 批量任务 | 失败后等待其他工作结束，补跑错误传给所有等待者 | [任务并发](../../apps/agent/test/pool.spec.ts) |

表中的读取次数来自固定测试数据。公海预测在返回前每批最多复核 1,000 个客户。工作台按上海工作日处理订单和收款日期，带时间的活动保留滚动时间窗口。时区格式器缓存最多 128 项，不保存用户数据或授权结果。

## 验证方法

在已安装依赖、生成 Prisma 客户端的工作树根目录执行以下检查。

```sh
bun run check:rules
bun run --filter=api --filter=app --filter=agent --filter=@crm/db check-types
bun run --filter=api --filter=app --filter=agent --filter=@crm/db test:unit
```

数据库回归使用 [CI 的独立测试库配置](../../.github/workflows/ci.yml) 和 [集成测试运行器](../../tools/quality/run-integrations.mjs)，每个文件使用单独的临时库。重点检查 [邮件分页与附件](../../apps/api/test/mail-personal-state.integration.spec.ts)、[跨用户可见性](../../apps/api/test/mail-privacy.integration.spec.ts)、[下属邮箱](../../apps/api/test/mail-subordinates.integration.spec.ts)、[客户公海事务](../../apps/api/test/customer-pool-release.integration.spec.ts) 和 [Agent 写入事务](../../apps/agent/test/agent-write-transactions.integration.spec.ts)。
