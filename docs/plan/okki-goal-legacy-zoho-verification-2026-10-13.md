# 目标模式：旧 Zoho 映射账户删除与恢复（2026-10-13）

上一批代码对照发现 legacy zohoMailbox 路径没有进入删除比对。本批修复已有可靠身份的子范围：旧邮箱映射到 MailboxAccount 时，按用户、账户及旧文件夹的精确 source 进行两次缺失确认、重复 UID 改指向和恢复。未映射或仍只有 source=zoho 的历史副本不改。M4 大项保持待验收，目标仍 active。

## 变更与边界

`apps/api/src/zoho/zoho-mail.service.ts` 的生产 sync 入口将解析出的 copyAccountId 传入 syncFolder；后者将游标存储账户和副本身份账户分开使用。新邮箱路径仍使用 mailboxAccountFolder 和非空 folderId；旧路径继续使用 zohoMailboxFolder、emailMessageFolder，副本 folderId 为 null，以 `zoho:<accountId>:<legacyFolderId>` 精确定位。

复用已有 reconcileFolder 规则：首次缺失挂起，下一次成功列表仍缺失才隐藏；搜索失败不确认；存在同 Message-ID 的旧 UID 时改指向而不删除；移回以新 UID 重新摄取后恢复同一副本。UIDVALIDITY 变化仍暂停。没有数据库迁移，也没有把 source=zoho 的跨文件夹历史记录猜测为某个文件夹。

此修复依据本地来源身份和实际 SQL 验证，未执行原站或真实 Zoho 同步；不能证明供应商实测结果或移到未同步文件夹与删除的区别。

## 验证与发布

- `mail-provider-deletion-labels.integration.spec.ts`：3 测试、91 断言通过，包含原新邮箱/Gmail 标签回归及新增 legacy 范围。新增案例验证首次缺失、列表失败、二次隐藏、其他文件夹/模糊 source 不受影响、移回同副本恢复、重复 UID 保留、UIDVALIDITY 拒绝，以及生产 sync 入口实际解析映射账户并清除返回副本的挂起状态。IMAP 全为进程内模拟，没有连接供应商。
- `zoho-mail.spec.ts`：5 测试、23 断言通过，完整 MIME 和附件边界保持。合计 8 测试、114 断言。
- api/app 类型检查 5 任务通过；追加生产入口测试后 API 类型检查再核验。Biome 检查通过。
- 构建 `.next-codex-goal-legacy-zoho-20261013`，BUILD_ID `iyQOqNWcRkY1SVOahjZJK`，1352 源文件构建前后 SHA-256 相同；已按 PID、命令和 UTC 创建时间核对后重启自有 supervisor。
- 预览发信、自动同步和 Agent 后台继续关闭；健康检查 44 请求 0 失败。无需邮件/客户样本或 BSK 会话，本批没有改用户数据。
- 新增测试首轮缺 workspace、次轮新增样本影响原全库计数，均为夹具问题；补独立 setup 和自己的线程/用户清理后才计入通过。所有失败运行器也已删除并核实自己的随机库。

私有证据：`.scratch/codex-goal-m4-entry-final-result.json`、对应日志、`codex-goal-m4-unit-final.log`、`codex-goal-m4-types.log`、`codex-goal-m4-api-types-final.log`、`next-codex-goal-legacy-zoho-20261013-build-result.json`、`codex-goal-m4-health.json`。旧阶段的 duplicate-final 和 legacy-final 回执保留，不冒充覆盖追加的生产入口测试。

## 未完成

未映射的旧 source=zoho 副本缺少可靠每文件夹身份。要覆盖它们，需要设计和核验身份转换，不能直接套新邮箱查询。真实 Zoho 删除、移文件夹、恢复及真实 Gmail 事件仍待外部联调。旧孤立 AgentTask 未删除；M13 及其他目标工作继续推进，不因本批发布而标记全部完成。
