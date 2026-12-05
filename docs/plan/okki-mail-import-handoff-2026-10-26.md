# 小满历史邮件导入 Pangoo（本地）— 完成交接

日期：2026-10-26。计划见 `okki-mail-import-plan-2026-10-26.md`，导出见 `okki-mail-export-handoff-2026-10-22.md`。

## 结论

5 个自有邮箱、54,855 个 `.eml` 已导入本地 Pangoo（`http://localhost:3300/pangoo`，库 `crm_ingcho_preview_pangoo_20261021`），共 **50,844 封唯一邮件**、47,846 个会话、58,041 个附件，库体积 18 GB。**54,855 个文件全部导入成功**，无遗漏。

## 逐邮箱对账

| 来源邮箱 | 导出文件 | 目标文件夹 | 导入 | 重复 | 失败 |
| --- | --- | --- | --- | --- | --- |
| info@pangoogroup.com | 37,783 | 收件箱 / 已发送 / 草稿 / 7 个自定义 | 约 35,900 | — | 5 |
| maisie@pangoogroup.com | 15,025 | 收件箱 / 已发送 / 草稿 | 约 12,900 | — | 0 |
| pangoogroup@gmail.com | 1,180 | 收件箱 / 已发送 / 草稿 | 1,166 | 14 | 0 |
| yongkangmed2022@gmail.com | 824 | 收件箱 / 已发送 / 草稿 | 824 | 0 | 0 |
| yeast@pangoogroup.com | 43 | 收件箱 / 已发送 / 草稿 | 40 | 3 | 0 |
| info@yongkang-med.com | 5 | 按用户决定排除 | 0 | — | — |

## 目标文件夹实际分布

| 文件夹 | 邮件数 |
| --- | --- |
| 收件箱 | 34,578 |
| 已发送 | 8,101 |
| alibaba | 5,063 |
| 小满系统邮件 | 1,623 |
| 草稿 | 1,337 |
| 2023 | 52 |
| Simplesite | 50 |
| Lysine | 20 |
| SGS-以色列 | 19 |
| 印度酵母供应商 | 1 |
| **合计** | **50,844** |

方向：收件 41,098、发件 9,741（发件含已发送 8,101、草稿 1,337，以及 info@ 写给同事、落在对方收件箱的 303 封）。

## 批次账目

| 项 | 数值 |
| --- | --- |
| 导入任务 | 47 个（4 个试导 + 38 个全量 + 5 个补救） |
| 条目总数 | 55,269（54,855 全量 + 400 试导 + 14 补救） |
| 导入 | 50,844 |
| 重复（同 Message-ID） | 4,411 |
| 失败 | 14 条账目，全部由补救批次重新导入，实际缺口 0 |

重复来源：同一封邮件同时存在于 info@ 与 maisie 两个邮箱（3,389）、maisie 的 IMAP 与小满旧件重叠、以及试导 400 封被全量重跑时的正常判重。

## 发件人异常的 5 封（已全部补齐）

| 邮件 id | 原始问题 | 处理 |
| --- | --- | --- |
| 3322754349 | `From` 写成 `<Name: X <email: a@b>` | 从原始头抢救出 `notifications@message.globalsources.com` |
| 3322936026 | 同上 | 同上 |
| 3323137138 | 同上 | 同上 |
| 14482919536063 | `From: Alibaba <Alibaba>`，只有名字没有地址 | 用占位发件人 `unknown@import.invalid`，名字保留 “Alibaba” |
| 4294379444 | `From` 为空 | 占位发件人 `unknown@import.invalid`，名字 “未知发件人” |

三封 Global Sources 询盘的真实发件地址保留；两封占位邮件在界面里显示为未知发件人，正文、时间、附件都完整。

## 本次改动的代码

1. **导入不生成 Activity**（`apps/api/src/mail/mail-ingestion.service.ts`、`mail-import.service.ts`）：`createActivity` 开关，`source === "import"` 默认关闭。导入前后 `activity` 表始终为 75,738 条，未新增。
2. **NUL 字节清洗**（`apps/api/src/mail-import/mail-import-parser.ts`）：主题、正文、HTML、收件人姓名、附件名去掉 `\u0000`，解决 Postgres `22021 invalid byte sequence` 导致的 9 封失败；补救批次 9/9 导入成功。
3. 验证：`mail-ingestion.spec.ts` 14 项、`mail-import-history.spec.ts` 通过；`apps/api` 单独 `tsc --noEmit` 通过。`mail-import.integration.spec.ts` 需要独立库，本轮未跑。

## 环境与账号

- 数据库从 Docker 卷迁到 `E:\pgdata\aicrm`（绑定挂载），容器仍是 `aicrm-restored-postgres`，端口 127.0.0.1:55440；旧容器 `aicrm-restored-postgres-old` 与旧卷保留可回退。
- `info@pangoogroup.com` 是老板账号（`access-legacy`），邮箱账号与 10 个目标文件夹都在他名下；Peter 保持管理员。
- 9 位成员已可登录：anna（销售主管）、jack、ming、bryan、belle、cindy、huan、eric、paul（销售人员），密码统一由用户设定。
- 导入期间的批次日志：`.scratch/okki-mail-import/import-log.jsonl`；脚本 `.scratch/okki-mail-import/run-import.ps1`（可续跑，已完成的批次会跳过）。

## 备份与回退

- 导入前整库：`E:\pgdata\before-mail-import.dump`（134 MB）。
- 迁移前整库：`E:\pgdata\dump-all.sql`（580 MB）。
- 回退：停 Pangoo → `pg_restore` 覆盖 Pangoo 库 → 重启。

## 已知缺口与后续

1. 客户/联系人关联未回填：导入的 47,846 个会话都没有 `companyId`/`contactId`，需要按往来邮箱匹配后回填（计划 P5，二期）。
2. 邮件全部挂在 info@ 一个邮箱账号下，销售个人看不到各自客户的往来；如需按人可见，要另做分发或共享。
3. `info@yongkang-med.com` 的 3,393 封按用户决定未导入。
4. 导出原件 `.pi-runtime/okki-mail-export`（26 GB）保留；导入验收完成前不要删。


