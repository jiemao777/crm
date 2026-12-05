# 联系人、SSO、日历与 Agent 逐场景验收清单

> 当前收尾已重新核对：[现状与证据索引](current-closeout-status-2026-10-15.md)。Ubuntu 报价 PDF 配置遗漏已补齐；本期已确认待修/交付 0 项、新增必需资料 0 项。历史模块/邮件计数及下方资料请求仅为历史，已暂缓与范围外不记为通过。Ubuntu 四项开启，Windows 四项关闭；不使用 Git、不访问原站。

> 历史验收快照；当前完成项与用户暂缓范围见 [最新交接](claude-handoff-2026-10-15.md)。个人邮箱由各使用者登录后自行绑定；第二邮箱/别名/阅读回执及原站对照补验已暂缓，旧计数不代表当前故障数。

2026-10-15 最新状态：下方为原场景盘点，后续缺口以 [当前交接](claude-handoff-2026-10-15.md) 为准。联系人建议决策 4 个问题已修复，集成 5/0、联系人权限 6/0 并发布；SSO 本地集成 7 项、日历分页 6 项及多账户 4 项已验。Agent 历史 5 失败已归档，现全套 238/0，模拟对话/断流/终止/等待与执行中重启恢复均通过并已发布到 Windows 和 Ubuntu。管理员本地账号增加删除，集成 9/0。真实 Google/SSO、模型研究与原站对照不由这些本地结果代替，分类计数不重算。

联系人独立流程已完成隔离验收：SQL 6 项/48 断言、页面 11 个场景、回收规则回归 279 断言通过。修复删除事务沿用已撤销权限、撤权后展示旧缓存两个缺口，并补权限轮询单独变化的隐藏验证。3 处生产源码修复尚未部署，无迁移；真实发信/同步/后台 Agent 仍关闭。C03 整体仍待验，分类 14/1/10/6 和客户邮件 1/19/9 不变。见[联系人验收记录](contacts-independent-isolated-verification-2026-10-14.md)。

初始逐场景盘点只读核查源码、规格和已有回执，未运行测试。后续联系人隔离验收已运行SQL与组件浏览器验证，使用拥有的临时库；未访问原站或供应商、未修改预览业务数据、未部署或调整配置。真实发信、自动同步、后台 Agent 继续关闭。全项目分类仍为 14 已实现 / 1 未实现 / 10 未验收 / 6 范围外；客户邮件仍为 1 / 19 / 9。

“本地已验”只覆盖所列回执场景，不代表当前源码已重新回归或整个模块关闭。“待补回执”表示未定位到足够证据，不等于功能未实现或测试从未运行。旧文档按后续补验章节读取，不能把已解决的早期缺口继续列为待开发。

## 联系人（C03）

实现入口：`apps/api/src/contacts/contacts.router.ts`、`contacts.service.ts`；`apps/app/app/(app)/[slug]/contacts/page.tsx` 与 `[contactId]/page.tsx`。

| 场景 | 现有证据及层级 | 状态 / 剩余 |
| --- | --- | --- |
| 昵称创建、编辑、校验及取消编辑 | `.scratch/contact-nickname-form-browser-result.json`、`contact-details-editor-browser-result.json` 均 passed=true | 本地页面已验；不替代删除或完整列表验收 |
| 保存、刷新、清空昵称，不改变原姓名 | `contact-nickname-persistence-browser-result.json` passed=true；昵称文档实际服务回归 | 本地页面及服务已验 |
| 仅有效邮箱、无姓名创建 | 昵称文档后续章节：输入合同 2 项 16 断言、真实服务回归 1 项 202 断言通过 | 本地合同/服务已验；不要沿用早期 firstName 必填缺口 |
| 重复检查、编辑历史、撤销读取权限后隐藏历史 | [昵称记录](okki-contact-nickname-2026-10-11.md)：实际服务与 SQL 回执，清理已核实 | 本地限定场景已验；独立页面撤权缓存已新增补验，见本轮记录 |
| 公海联系人可见性与昵称传播 | 同文档：实际 Router/SQL 4 项 107 断言，管理员公海页面记录 | 本地限定场景已验；非管理员原站 C14 仍另列待验 |
| 客户导入表中的联系人资料映射 | `contact-import-details-browser-result.json` passed=true、submitted=false | 仅表单显示已验；不能据此认定真实导入成功 |
| 独立联系人列表搜索、排序、分页，详情导航与刷新 | 页面实现存在；相关客户联系人规格存在 | 本轮独立组件页面搜索/分页/刷新/旧链接已验；完整登录及服务端重定向未运行 |
| 独立联系人删除：关联记录、权限拒绝、旧页面恢复 | delete 实现存在；本轮新增6项SQL与11个组件页面场景回执 | 本轮SQL与组件页面已验：清理联系人从属记录，保留客户/询盘/邮件/日历及历史快照；撤权/停用拒绝，见本轮记录 |
| enrich / decideFact：无能力、事实接受/拒绝、撤权及并发 | 两个路由实现，`customer-follow-contact-facts.spec.ts` 等规格存在 | 待补独立联系人与 Agent 的边界回执；真实研究另需数据源授权 |

## SSO（A02）

实现入口：`apps/api/src/sso/`、`packages/auth/src/sso.ts`、`packages/auth/src/auth.ts`、设置页及登录页。注册服务当前提交 OIDC 配置并开启 PKCE；列表可以表示 SAML 记录，不代表已提供并验收 SAML 注册流程。

| 场景 | 现有证据及层级 | 状态 / 剩余 |
| --- | --- | --- |
| owner/admin 可配置，member/非成员不能写 | `apps/api/test/sso.spec.ts`；`.scratch/access-final-unit.log` 对应 9 项均通过，整份 221 pass / 0 fail | 本地模拟数据库单元已验；非真实 IdP |
| 列表固定工作区、搜索、域名规范化、回调地址 | 同上；`packages/auth/test/sso.spec.ts` 另有辅助函数规格 | API 单元已验；辅助函数本轮未单独确认执行回执 |
| 返回值不泄露 clientSecret；公开登录选项只含标识/名称及 Google 能力 | 同一通过日志及 Service 映射 | 本地单元已验；不是完整凭据存储安全审计 |
| 管理员成功注册、重新读取、删除及持久化 | register/remove 调用 BetterAuth API；现有拒绝写入单元不能证明成功路径 | 待补本地隔离成功路径回执，可先模拟身份提供方，不接真实 IdP |
| 重复 providerId、错误 issuer、上游 APIError / 连接失败及表单恢复 | 错误映射和输入合同存在 | 待补成功/失败边界及页面回执，不先认定代码错误 |
| 真实 OIDC 登录、回调、成员准入、退出及重复登录 | BetterAuth 插件和页面入口存在 | 外部待验：专用 IdP、测试成员、redirect URI 与连接/登录授权 |
| SAML 支持范围 | 列表识别 samlConfig；当前配置注册入口为 OIDC | 待明确需求及插件实际支持范围；不宣称已验或擅自新增功能 |

## Google 日历（G01）

实现入口：`apps/api/src/google/calendar.client.ts`、`calendar-sync.service.ts`、`calendar-match-write.ts`。本地客户日程属于 C07，与 Google 授权同步分开。

| 场景 | 现有证据及层级 | 状态 / 剩余 |
| --- | --- | --- |
| 会议任务保留执行者，执行时重新检查分组和写权限 | `calendar-meeting-task-access.integration.spec.ts`；`.scratch/calendar-meeting-task-access-result.json` 与 `perm-reg-calendar-meeting-task-access-result.json` testPassed/cleanupVerified=true | 本地 SQL 已验；不等于 Google 同步已联调 |
| 事件与任务关联的后续补验 | `.scratch/calendar-meeting-task-event-result.json` testPassed/cleanupVerified=true；对应日志 1 pass / 0 fail / 52 断言 | 本地 SQL 限定范围已验；最初 access 日志为 39 断言，不混用计数 |
| 参与者邮箱匹配、排除机器地址 | `google-participants.spec.ts`；access-final-unit.log 有通过项 | 本地参与者单元已验；真实多人事件仍待验 |
| 初始窗口、增量 cursor、超过每轮 5 页后继续 | sync 实现存在，每轮上限 5 页、窗口 180 天 | 待补日历专用分页/增量回执；不能用 Gmail 同步测试替代 |
| cursor 失效重置、401 重连、限流及失败恢复 | sync 明确处理这些分支 | 待补受控客户端返回值验证，不需要真实 Google |
| 取消事件、多账户关联保留、重复同步与原子性 | apply 与匹配写入实现存在，相关 SQL 只证明其特定场景 | 待补完整同步链回执，重点核对删除不会误删其他账户关联 |
| 全天事件、跨午夜、时区及页面会议显示 | 客户日程规格不能替代外部事件转换 | 待补转换与页面回执；没有据此确认功能缺陷 |
| 真实 Google 授权、事件新增/修改/取消并可见 | 客户端、token、同步及任务链存在 | 外部待验：专用 Google 账户、日历权限及创建/修改/恢复测试事件授权 |

## Agent（G02）

实现入口：`apps/agent/agent/tools/`、`schedules/`、`lib/capabilities.ts`，API 的触发/队列边界及 App 对话桥接。业务智能仍在 Agent 应用内。

| 场景 | 现有证据及层级 | 状态 / 剩余 |
| --- | --- | --- |
| 缺能力时降级，不因空配置执行研究 | `.scratch/access-agent-unit.log` 含 capabilities 通过项，整份 142 pass / 0 fail / 257 断言 | 本地单元已验；不是提供方可用性证明 |
| 后台关闭阻止处理，运行时开关及时生效 | 同日志 background-tasks 3 项通过 | 本地单元已验；继续保持关闭 |
| channel 身份令牌：有效身份、过期/篡改/错误 issuer/agent 拒绝 | 同日志 channel-auth、crm-token 通过项 | 本地身份单元已验；不替代真实会话全链 |
| 资料补全不覆盖人工填写、运行中重新检查可填字段 | 同日志 brand-mapping、stillFillable 通过项 | 本地映射单元已验；不是研究结论正确性证明 |
| 队列去重、执行者权限、取消后禁止写入、事务竞争 | `agent-task-dedup.integration.spec.ts`、`cancelled-task-access.integration.spec.ts`、`agent-write-transactions.integration.spec.ts` 等存在 | 需逐套定位最终通过及清理回执，不能借其他公海 SQL 日志证明 Agent 全套通过 |
| 既有综合 Agent 回归失败 | `.scratch/access-local-agent-retest.log` 最终 212 pass / 5 fail | 历史失败待追溯到具体场景及后续修复回执；未证明当前仍失败，不直接开发修复 |
| 对话状态、断线、终止、输入恢复及资料绑定 | `apps/app/test/agent-session.spec.ts`、agent-bridge/agent-transcript 规格存在 | 待补对应最终回执和页面链；健康 200 不代表对话成功 |
| 模型调用、研究来源、预算与事实写入完整闭环 | Agent 模型、事实、任务等规格存在；旧恢复记录仅证明服务恢复 | 外部待验：模型/研究配置、预算上限、测试资料和具体调用/写入授权；不启动后台 |
| 持久化任务在重启后恢复、旧会话兼容及取消清理 | 旧恢复文档有历史问题与恢复记录 | 待补隔离可恢复流程，不操作当前预览或旧任务；构建通过不是该场景通过 |

## 剩余工作优先级与下一项

1. **已完成 联系人独立核心流程**：搜索分页、普通资料保存刷新、撤权与删除关联已补隔离验收，未重复昵称专项；剩余Agent事实及完整登录链另列，不整体关闭C03。
2. **下一项 P1 SSO 本地成功与失败路径**：模拟 IdP/BetterAuth 边界，补注册、删除、持久化及表单失败恢复。真实登录另等专用 IdP 与授权。
3. **P1 Agent 历史失败归档**：先定位 5 个失败及后续回执，再决定是否有当前缺陷；补取消/撤权/事务的最终通过与清理索引。不因旧失败或规格名称重复开发。
4. **P2 日历同步边界**：受控客户端覆盖分页、cursor、取消、多账户、全天时区与页面展示，保持自动同步关闭。
5. **P2 Agent 隔离对话与恢复**：先模拟模型和研究来源，验证状态及持久化；真实模型/研究、Google 日历、SSO 登录均需要专用账号或提供方配置和具体联调授权。

除已完成的联系人核心流程外，上述后续隔离验证无需原站账号，但需运行测试或准备拥有样本。此清单完成不将四个模块整体改成已验，不改变客户邮件 9 项，也不新增产品/统计开发范围。

验收索引见[全项目盘点](project-acceptance-inventory-2026-10-14.md)与[当前交接](codex-handoff-current-2026-10-14.md)。私有回执索引为 `.scratch/project-four-module-receipt-index-20261014.json`；日志/旧回执是历史证据，不视为对当前版本重新执行。

2026-10-15 Claude：联系人修复已发布，随后连同本轮修复再发布为 `.next-claude-verification-fixes-20261015`（BUILD_ID `9f7lQ7vkQFYBhfqzXYW0w`，228/0，Agent 已重建）。P1：Agent 旧 5 失败为缺迁移环境问题，当前全套 235/0（修复 recordFact 并发取消返回原始 40001）；SSO 注册/读回/删除/失败映射 7 项通过，发现真实公网 IdP 须加入 APP_URL 才能注册（待用户决定）；日历修复超过 5 页永不完成、状态反转与游标无 CAS，及全天会议美洲时区显示前一天。P2：草稿冲突英文与隐藏联系人 Tips 通用错误已修。分类 14/1/10/6、客户邮件 1/19/9 不变。见[验收记录](claude-deploy-p1-p2-verification-2026-10-15.md)。
