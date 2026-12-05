# 批次 22A 主库客户数据变化排查

日期：2026-10-21。只读排查已完成，没有回滚或修改主库。

批次 20 至 21 之间的变化来自 Eric 账号对 Arina Kussainova 客户的两次星级编辑：

| UTC 时间 | 字段变化 |
| --- | --- |
| 2026-10-21 06:51:59.743 | 星级：空 → 5 |
| 2026-10-21 06:52:02.222 | 星级：5 → 1 |

客户 id 为 `cmsh8c4tr000098u8q4mrn0yb`；操作者 id 为 `usr_a001391cf09341a9a116bcb03cce70ae`，操作历史保存的名称为 Eric。当前星级为 1。历史表记录 `COMPANY_EDIT`，没有记录入口页面，因此不能判断来自列表还是详情编辑，也不能仅凭账号断言实际操作人。

查询 `company.updatedAt` 与 `customerHistoryEvent.createdAt`、`accessAudit.createdAt`、`customerPoolEvent.createdAt` 的窗口均为 2026-10-21 06:30–07:50 UTC。后两张表在此窗口没有记录。全部查询在 `BEGIN READ ONLY` 中执行。

证据与可重跑查询：

- [查询脚本](../../.scratch/r53-batch22/audit-main.mjs)
- [实际 SQL](../../.scratch/r53-batch22/audit-main.sql)
- [结果](../../.scratch/r53-batch22/audit-main.json)

主库 `crm_ingcho_preview_view_86b1264bc6b281e0`、端口 55440。companies 27 / `45a8825bfafd37d12337995bedcc02fd`，与批次 21 摘要一致。根 `.env` SHA256 为 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`。本批没有提交 commit。
