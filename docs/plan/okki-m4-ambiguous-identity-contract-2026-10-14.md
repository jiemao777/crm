# M4 模糊旧 Zoho 副本身份转换条件（2026-10-14）

M4模糊旧副本契约梳理：账户关联与文件夹转换分开；已有默认账户关联规则及精确source删除回归可用，但source=zoho、单个EmailMessageFolder关联或共享消息旧UID均不足以证明逐副本文件夹/UIDVALIDITY身份。没有可靠批量文件夹转换候选，保留原记录，不新增迁移/转换或重跑已验测试；本轮未发现新的可复现代码缺陷。见[转换条件契约](okki-m4-ambiguous-identity-contract-2026-10-14.md)。M4仍待验收，计数1/19/9，真实发信关闭，无原站/真实邮箱访问。

## 结论

当前证据支持已发布的默认账户归属关联和已有精确文件夹副本的删除/恢复处理，不支持把模糊历史source批量转换为逐文件夹source。本轮不读取业务库、不连接IMAP/SMTP、不访问原站，只核对本地源码、数据库模型与已有验收回执；没有新的可复现缺陷，不新增业务代码、测试、迁移或发布。

## 可以做的事

| 情况 | 允许的处理 | 依据与限制 |
| --- | --- | --- |
| 同用户存在ZohoMailbox，默认MailboxAccount通过legacyZohoMailboxId关联且邮箱一致；旧副本mailboxAccountId为空，source=zoho，地址与账户大小写无关相等 | 现有ensureLegacy只补mailboxAccountId | 已发布大小写修复，副本ID/source/UID/folderId/挂起状态保持；不等于文件夹转换 |
| 同上，旧source=zoho且mailboxAddress=null | 保留现有默认账户兼容关联规则 | null本身不能证明真实邮箱归属；这是既有兼容规则，不是新取证结论，不扩展到其他账户、共享用户或文件夹 |
| 同上，source=crm-smtp且地址相等或null，消息fromEmail与默认邮箱大小写无关相等 | 现有逻辑只补账户归属 | 本地发送副本没有由此获得IMAP文件夹/UID身份；不能纳入Zoho文件夹删除查询 |
| 副本已具有同用户/账户/旧文件夹精确source=zoho:<accountId>:<legacyFolderId>，folderId=null，账户及旧文件夹来源有效 | 使用现有精确source对账与恢复 | 沿用UIDVALIDITY检查、成功列表两次缺失确认、Message-ID重复UID保留及重新摄取恢复；不重写模糊历史source |
| 后续实际摄取上下文明确账户、当前文件夹及解析UID | 现有摄取链可建立该上下文的精确副本 | 这是新观察建立身份，不是对旧模糊副本的历史身份追认；当前不连接邮箱执行摄取，也不自行删除旧副本 |

## 必须保留，不自动转换

| 条件 | 保留原因 |
| --- | --- |
| source仅为zoho或zoho:<accountId>，没有逐副本文件夹身份 | 账户已知仍不等于文件夹已知；reconcileFolder刻意只匹配精确source |
| 只有全局EmailMessage.zohoMailboxFolderId/zohoMessageId | RFC Message-ID全局去重后多个用户/文件夹副本共享消息；字段可被补充或自发自收场景更新，不能替每个副本证明来源 |
| 只有EmailMessageFolder关联，甚至当前仅一条 | 该表以messageId/folderId唯一，摄取会更新providerMessageId；它不是user/source维度的不可变历史证据，也没有该关联自身的UIDVALIDITY，单条不能证明不存在历史其他副本 |
| 仅UID相同、路径/INBOX名称相同或只找到一封同Message-ID邮件 | UID在文件夹及UIDVALIDITY范围内才有意义；同Message-ID可以在多个文件夹和多个UID出现 |
| 多个文件夹关联、账户改绑、地址冲突、用户不符、已关联另一账户 | 不能择一猜测或覆盖原账户；recordLegacyConnection在邮箱变更时脱离/禁用旧账户，不能由当前默认账户追认历史 |
| providerDeletedAt/providerMissingAt已有值、UIDVALIDITY变化或旧游标失去连续性 | 不能通过改source/重置状态把历史“不确定”伪造为已恢复或已删除 |
| 目标精确source副本已存在 | [messageId,userId,source]唯一，不能直接覆盖或删除旧记录；可能涉及事件、标签、自动回复资格和状态合并，当前没有合并契约 |
| MailCopyDeletion墓碑存在 | 本地摄取按userId+rfcMessageId检查抑制；账户/文件夹转换不得绕过、清除或视为供应商恢复。它与providerDeletedAt不是同一语义 |

## 今后文件夹转换所需的完整证据

需要逐副本证明用户、邮箱账户历史、文件夹身份、当时UIDVALIDITY、UID及消息身份。仅当前文件夹uidValidity或当前列表不证明历史副本属于该代次。还需定义目标已存在时的合并、个人状态/标签/客户回复事件/自动回复事件及本地删除墓碑处理，事务重试、并发/回退、幂等与不重发自动化的规则。

这些是未来实现的前提，不代表本轮已经授权外部查询或迁移。当前已有证据没有满足这一组合的可批量转换模糊副本，故不强行开发；保留记录不等于已验证每条历史来源，也不意味着所有保留副本仍存在于供应商。

## 可定位依据

- mail-accounts.service.ts / ensureLegacy：默认账户归属与只写mailboxAccountId；recordLegacyConnection：邮箱改变时脱离旧映射。
- mail-ingestion.service.ts / copySource、forMailbox、已有消息摄取：无账户时source=zoho；精确来源来自摄取上下文；旧EmailMessageFolder关联upsert会改UID；消息全局身份共享。
- zoho-mail.service.ts / sync、syncFolder、reconcileFolder：映射账户、UIDVALIDITY连续性检查、旧folderId=null与精确source筛选、两次成功列表缺失和重复UID查找。
- schema.prisma：EmailMessage.rfcMessageId全局唯一，EmailMessageSync按messageId/userId/source唯一，EmailMessageFolder按messageId/folderId唯一，副本/关联未保存各自UIDVALIDITY。
- mail-copy-direction.ts：默认旧副本读视角兼容规则，不能把可读当作可迁移证据。
- [已有大小写修复与隔离验证](okki-m4-legacy-identity-verification-2026-10-14.md)：账户套件10测试94断言、删除标签恢复3测试91断言；三个拥有库清理已核实。本轮引用既有结果，不声称重跑。

源码SHA-256快照和范围回执：.scratch/codex-m4-ambiguous-identity-20261014-review.json，绑定本轮阅读文件，不表示运行时供应商身份认证。

## 状态与后续

M4仍待验收：模糊副本缺可靠历史逐文件夹身份，真实Zoho/Gmail删除、标签、恢复与未同步文件夹场景继续暂缓。当前预览.next-codex-m4-identity-20261014不变，232/0为上次发布健康回执，不是本轮新检查。

29项保持1已关闭、19本地已验收原站证据不可得、9待验收，两个未知另列。无数据库/样本/会话创建，不需要业务清理；真实发信、自动同步和后台Agent继续关闭。下一步不要重新开发/重测已验映射功能；只有新的可靠历史证据或具体产品缺陷才重开对应子项。
