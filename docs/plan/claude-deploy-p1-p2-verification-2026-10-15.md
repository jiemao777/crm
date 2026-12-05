# 联系人修复发布、P1 隔离验收与 P2 复核（2026-10-15）

## 发布

| 次序 | 构建目录 | BUILD_ID | 内容 | 就绪 / 健康 |
| --- | --- | --- | --- | --- |
| 1 | `.next-claude-contacts-fix-20261014` | `P_BwUre5YKGSCFuZzQ_gH` | Codex 联系人删除撤权与缓存修复（相对 M4 构建仅 3 个源文件变化） | 第 4 轮 / 228 请求 0 失败 |
| 2（当前） | `.next-claude-verification-fixes-20261015` | `9f7lQ7vkQFYBhfqzXYW0w` | 第 1 次内容 + 本文全部修复；Agent 源副本刷新并重建 | 第 4 轮 / 228 请求 0 失败 |

两次均：构建期间源码摘要无变化；停止前核对监督进程 PID、命令与创建时间（37960、84788）；页面实际 BUILD_ID 与发布一致；无迁移、无根 `.env` 变化；真实发信、自动同步、后台 Agent 保持关闭。回退目录 `.next-claude-contacts-fix-20261014` 与 `.next-codex-m4-identity-20261014` 保留。回执：`.scratch/claude-contacts-fix-deploy-result.json`、`.scratch/claude-verification-fixes-deploy-result.json`。

## P1 隔离验收

全部在 55441 随机拥有库运行（`.scratch/run-owned-suite.mjs`：从隔离预览库复制空架构，schemaDiff=0，结束后删除并核实）；该运行器把 `AGENT_URL` 指向关闭端口，测试不能触达预览 Agent。

### Agent 历史失败追溯（G02）

- 2026-10-05 `access-local-agent-retest.log` 的 5 个失败全部是 Prisma `P2022 ColumnNotFound`（`emailMessage.autoResponse`、`user.disabledAt`）：当时测试库缺迁移，属于环境问题，不是 Agent 缺陷。
- 当前代码在拥有库首轮 229/4：4 个失败是 `agent-write-transactions`、`cancelled-task-access` 写死只接受保留库 `crm_access_control_20261006` 的守卫，这些规格此前在新库上从未执行。按交接不访问保留库，新增 `test/support/isolated-task-database.ts`，同时接受该保留库名或带 `OWNED_TEST_DATABASE` 标记的拥有库（单元 2 项 7 断言）。
- 规格真正执行后暴露 2 个失败：
  - 夹具缺工作区 organization 行（原保留库已有）——按 `mail-identity` 先例 upsert。
  - **产品缺陷**：`recordFact` 为 Serializable 事务，任务取消并发提交后，写入以原始 `40001` 失败而非权限拒绝。事实未写入（安全），但 Agent 得到不可读错误。修复：对写冲突有界重试 2 次（共享 `isTransactionWriteConflict`），重试时重新做任务权限检查并得到“当前用户已失去此记录的操作权限”。
- 最终：**235 通过 / 0 失败**（`.scratch/claude-agent-suite-r3-20261015.log`）。

### SSO 成功与失败路径（A02）

`apps/api/test/sso-providers.integration.spec.ts`，真实 Better Auth 1.6.25 + SsoService，本地 Bun 服务充当 OIDC 发行方，owner/admin/member 通过邮箱密码真实登录取得会话。7 项 47 断言通过，并与其他集成规格同进程复跑通过：

- owner 注册：发现文档被读取，保存授权/令牌/JWKS 端点与 PKCE，域名规范化，返回值与列表、登录选项不含 clientSecret。
- 列表/搜索/登录选项读回；重复 providerId 4xx 且原行不变。
- 不受信任 400、发行方不匹配 400、缺字段 400、发现 404→400、无法连接 502；均不保存，信息不含密钥。
- member 注册/删除 403 且不触发发现请求；admin 降级后下一请求 403。
- admin 删除后列表与登录选项为空；再删 404；删除后可用相同 ID 重新注册。

**发现（需用户决定，未修改）**：Better Auth 只从 `trustedOrigins`（本应用 = `APP_URL`+`API_URL`）读取发现文档。真实公网 IdP（如 `https://acme.okta.com`）在设置页注册会被拒为“not trusted”，除非部署者把 IdP 源加入 `APP_URL`。这与“SSO 是数据行而非部署”的规则冲突；trustedOrigins 同时用于回调重定向校验，放宽属于安全设计决定。

### 日历同步边界（G01）

- **产品缺陷**：每轮最多 5 页，超过时未保存 pageToken，下一轮从第 1 页重来；超过 1250 个事件的首次窗口或增量变更永远完成不了，却报告“continuing next tick”。另外完成态写 RUNNING、未完成写 IDLE（与 Gmail 相反），游标写入也未带读取时游标条件（违反 api.md 规则）。修复：未完成时保存含 pageToken、syncToken 与原 timeMin/timeMax 的 JSON 游标并标 RUNNING；完成保存 nextSyncToken 并标 IDLE；旧裸游标仍按 syncToken 读取；写入带 CAS。
- 单元 `calendar-sync-paging.spec.ts` 6 项（修复前 5 项失败）：7 页窗口两轮完成且沿用原窗口、增量 syncToken 续页、状态、CAS、页令牌过期 410 重置窗口、401/限流/失败不动游标。
- 集成 `calendar-sync-accounts.integration.spec.ts` 4 项：一账户取消只删本账户关联、最后一个账户取消才删事件且重复无害、真实库游标续页、并发游标不被覆盖。既有 `calendar-meeting-task-access` 同进程复跑通过。
- **显示缺陷**：时间线会议全天事件按浏览器时区格式化 UTC 零点，美洲时区显示前一天；“All day”“Join call”硬编码英文。修复：全天按 UTC 日期，多日全天显示到最后一天，标签三语。`meeting-range.spec.ts` 4 项（在 America/Los_Angeles 下；回退 UTC 修复后 3 项失败）。

## P2 复核

- 草稿冲突英文：确认为缺陷。草稿服务 8 条冲突/锁定消息按原文精确映射为简/繁/英（`apps/app/lib/mail-draft-errors.ts`），写信窗口的提示与保存失败文案均使用；未知消息保持原文。`mail-draft-errors.spec.ts` 4 项（含与服务端原文一致性检查）。
- 隐藏联系人 Tips：确认为体验缺陷。服务端已给出“公海联系人已隐藏，不能读取邮件 Tips”，两张 Tips 卡片却显示“刷新重试”。改为显示该原因（三语），其他错误仍用通用文案。`customer-tips-errors.spec.ts` 3 项。

## 回归

API/App 类型检查通过；App 单元 295/0；API 单元 218 文件分 6 批运行，3 个失败均与本次改动无关且未修改：`customer-recycle-http.spec.ts` 需拥有库（文档已归为集成）、`google-api-client.spec.ts` 期望值未含 `messageDeleted`（测试落后于提供方删除功能）、`google-match-intake-blacklist.spec.ts` 模拟事务缺 `$queryRaw`。均在本次未改动的代码路径失败。

## 未变化

分类 14/1/10/6、客户邮件 1/19/9 不变：A02 真实 IdP 登录、G01 真实 Google 授权、G02 真实模型/研究闭环、C03 Agent 事实边界与完整登录链仍需外部条件或另验。未访问原站或任何供应商，未连接真实邮箱/日历/IdP，未使用 git。
