# M4 旧 Zoho 副本身份转换核查（2026-10-14）

M4修复已发布（2026-10-14）：预览 .next-codex-m4-identity-20261014，BUILD_ID bofIApRPBk_ARlbLNTVFj；构建1361源文件摘要无变化，重启前核对自有守护进程命令与创建时间。启动第14轮就绪，之后30秒健康检查232请求0失败；页面实际BUILD_ID与发布一致，运行清单发信/自动同步/后台Agent关闭。原.next-claude-signin-gate-20261014保留回退，无迁移或真实邮箱联调。M4及计数1/17/11保持，已替代下方“未发布”状态。

## 结果

发现并修复旧邮箱身份关联的大小写缺陷。旧副本 mailboxAddress 或本地发送副本 fromEmail 含大写字母时，ensureLegacy 的精确字符串查询不会关联到已保存的小写默认邮箱账户。新隔离测试在原实现上失败（预期账户 ID，实际 null），修改查询为 equals + insensitive 后通过。修复沿用系统已有的邮箱大小写口径，没有新增身份推断规则。

## 身份链与边界

- ensureLegacy 创建或复用 legacyZohoMailboxId 对应的默认 MailboxAccount，原有旧文件夹游标复制逻辑保留。
- 只有同用户、尚未关联账户的旧 source=zoho 副本，以及发件人与默认邮箱吻合的 source=crm-smtp 副本，会按已有地址或 null 兼容规则建立账户关联。其他邮箱地址、不同 SMTP 发件人、已关联其他账户均不改。
- 账户关联不等于文件夹身份转换。旧 source=zoho 缺少每副本可靠文件夹身份，不能仅凭 EmailMessage 上的全局旧文件夹/UID 或某次列表推断来源；这些字段可能被其他副本共享、更新。没有将其改成 zoho:<account>:<folder>。
- 精确文件夹 source 的旧映射副本仍由既有生产 syncFolder/reconcileFolder 两次缺失确认处理。模糊 source 不进入该查询。新文件夹副本与旧 folderId=null 路径保持区分。

## 变更

apps/api/src/mail-accounts/mail-accounts.service.ts：ensureLegacy 中两处 mailboxAddress 与一处 crm-smtp fromEmail 使用不区分大小写比较。其他关联范围与写入字段不变。

apps/api/test/mail-accounts.integration.spec.ts：新增六种记录的实际 SQL 验证，包含大写 Zoho 地址、null 地址、大写本地发送地址/发件人、其他邮箱、其他发件人和已映射其他账户。完整快照核对除 mailboxAccountId 外所有字段一致，保持 ID、source、UID、folderId、providerMissingAt 等，重复运行幂等，未调用 IMAP 验证或 SMTP。其他账户、授权、游标与副本规则复用原套件回归。

按 diagnosing-bugs 技能使用先复现再修复的反馈循环；遵循已读 NestJS、Prisma 与项目 API/环境规则。本轮没有原站访问、供应商网络调用或数据库迁移。

## 验证证据

| 检查 | 结果 | 私有日志/回执前缀 |
| --- | --- | --- |
| 修复前账户套件 | 9通过、1失败，大小写记录账户仍为null | .scratch/codex-m4-identity-red-20261014 |
| 修复后账户套件 | 10测试、94断言，全部通过 | .scratch/codex-m4-identity-green-20261014 |
| 生产删除/标签/恢复回归 | 3测试、91断言，全部通过；供应商为进程内模拟 | .scratch/codex-m4-identity-provider-20261014 |
| API TypeScript | bunx tsc --noEmit -p apps/api/tsconfig.json，退出0 | .scratch/codex-m4-identity-types-20261014.log |
| Biome | 两个修改文件检查通过 | 本轮工具输出 |

运行器 .scratch/run-owned-spec.mjs 从55440预览只复制空架构，在55441随机新库测试；三次 schemaDiff 均退出0。三个回执 cleanupVerified=true，自己的库与架构临时dump均已清理，55441服务保留。没有写预览业务数据，没有浏览器会话、邮箱凭据或测试邮件残留于预览。根环境三个能力开关均为false。

## 发布与剩余

用户随后授权发布，当前预览已包含本次服务修复：.next-codex-m4-identity-20261014，BUILD_ID bofIApRPBk_ARlbLNTVFj。健康检查232请求0失败，原版本保留回退，无数据库迁移。启动等待与稳定健康检查分别记录，未把启动期间尚未就绪当作稳定健康通过。

M4继续待验收：未映射或模糊旧副本的可靠逐文件夹转换尚无完整契约；移到未同步文件夹与真实删除不可区分；真实Zoho/Gmail删除、标签和恢复仍未联调。当前修复不会为这些记录制造身份或删除历史。29项仍为1已关闭、17本地已验收但原站证据不可得、11待验收，两个未知另列。
