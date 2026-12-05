# 官网询盘管理后续改进计划（2026-12-01）

## 背景

官网询盘分配已上线（Pangoo 3300、Ingcho 3201、Ubuntu Pangoo），接口说明见 [api.md「Pangoo 官网询盘分配」](../api.md)。2026-12-01 复核后确认主流程可用，以下问题需要补齐。本计划交给执行 Agent，按顺序完成，每项单独验收。

现有实现位置：

| 部分 | 文件 |
| --- | --- |
| 列表、分配、设置 | `apps/api/src/mail/website-inquiry.service.ts`、`website-inquiry.router.ts` |
| 表单识别 | `apps/api/src/mail/website-inquiry-parser.ts`、`website-inquiry-capture.ts`，入口在 `mail-ingestion.service.ts` 约 166–188 行 |
| CRM 内回复结案 | `apps/api/src/mail/website-inquiry-delivery.ts`，以及迁移 `20261201010000_website_inquiries` 中的触发器 `record_website_inquiry_reply` |
| 页面 | `apps/app/app/(app)/[slug]/mail/inquiries/` |
| 测试 | `apps/api/test/website-inquiry-workflow.integration.spec.ts`、`mail-website-inquiry-delivery.integration.spec.ts`、`mail-website-inquiry-parser.spec.ts` |

## 开工前必须遵守

- 先读 `AGENTS.md`、`docs/design.md`、`docs/api.md`、`docs/environment.md`。
- 不写代码注释；不提交 Git；新界面只做简体中文。
- 新迁移另建目录，不修改已发布的 `20261201010000_website_inquiries`。
- 先在隔离测试库（`OWNED_TEST_DATABASE`，端口 55441）跑通，再发布本机 Pangoo 3300；Ingcho 3201 只在本机；Ubuntu 只发 Pangoo 3300，且需用户另行授权。
- 发信、发送队列、后台 Agent 保持各环境现有开关，不为验收开启。

## 需用户确认的决定（未答复时按默认值执行）

| 编号 | 问题 | 默认值 |
| --- | --- | --- |
| D1 | Peter（接收邮箱所有人）直接回复了一封未分配询盘，算谁的？ | 记为已回复，负责人记为回复人，分配人为空 |
| D2 | 超时提醒发给谁？ | 当前负责人，以及具有 `website_inquiry/assign` 的成员 |
| D3 | 迁移里预置的联系表单发件地址 `chensong77777@gmail.com` 是否正确？ | 保留，不改数据；仅在设置页可修改 |

## M1：CRM 外的回复也能结案（优先）

**问题**：现在只有负责人从 CRM 发信才会把询盘标为「已回复」。负责人在 Zoho 网页版回复，或 Peter 直接回复未分配询盘，询盘会一直挂在待首响或待分配。

**做法**：

1. 在邮件入库（Zoho/IMAP 已发送文件夹、Gmail）处理 OUTBOUND 邮件时，检查同一会话里是否有状态为 `UNASSIGNED` 或 `ASSIGNED` 的询盘。
2. 满足以下全部条件才结案：
   - 发件人是该邮件副本的所属用户；
   - `ASSIGNED`：发件用户等于 `ownerId`；`UNASSIGNED`：发件用户等于 `sourceOwnerId`（按 D1）；
   - To/Cc 里包含询盘的 `customerEmail`（`customerEmail` 为空时不自动结案）；
   - 收件人里不含官网通知发件地址；
   - 邮件发送时间晚于询盘 `receivedAt`；
   - 不是首次绑定时补拉的历史邮件，也不是文件导入的邮件，与现有捕获规则一致。
3. 结案写入：`status=REPLIED`、`firstReplyAt=邮件发送时间`、`version+1`；`UNASSIGNED` 的情况同时写 `ownerId`。与 CRM 内发信共用同一段逻辑，不要另写一套判定。
4. 同步把对应 `mailWork` 从 `NEEDS_REPLY` 改为 `WAITING`，规则与现有触发器一致。
5. 写一条 `accessAudit`，action 为 `websiteInquiry.REPLIED_EXTERNAL`，记录来源（`zoho`/`gmail`）。
6. 已是 `REPLIED` 的不重复改写；同一封邮件重复入库只结案一次。

**验收**：在集成测试中新增用例，覆盖：负责人从外部回复后结案；非负责人外部回复不结案；回复抄送了官网通知地址时不结案；补拉的历史邮件不结案；Peter 回复未分配询盘后按 D1 结案；重复入库幂等。

## M2：超时主动提醒

**问题**：超时现在只是列表里标红，没人打开页面就不会知道。

**做法**：

1. API 增加只读查询 `websiteInquiry.unreadSummary`，返回当前用户相关的超时询盘：自己负责的，以及按 D2 有分配权的人可见的全部超时询盘。超时口径与列表一致：`ASSIGNED` 且 `now - assignedAt >= overdueHours`。
2. 记录「已读」：新增 `websiteInquiryReminderRead(userId, messageId, readAt)` 或等价结构。询盘被改派或重新进入超时后，需要能再次提醒。
3. 顶栏「消息」铃铛（`apps/app/components/app-header.tsx` 约 328 行，现在汇总 `feedback.unreadSummary`）加入询盘超时条目，点击进入 `/mail/inquiries`，并打开对应询盘。
4. 不新增邮件或 Web Push 外发；已有的浏览器桌面通知设置不扩大范围。

**验收**：单元测试覆盖超时边界（恰好 24 小时）；集成测试覆盖改派后重新计时、标已读后不再出现、无权限成员看不到他人的超时询盘。浏览器中实际点击铃铛进入询盘。

## M3：去掉写死的公司名

**问题**：页面 `page.tsx:29` 只对 `pangoo`、`ingcho` 开放，新装公司看不到这个功能。

**做法**：

1. 删除 slug 判断，改为按权限显示：有 `website_inquiry/read` 即可进入。尚未配置识别规则时，显示「尚未设置官网表单识别规则」；有 `manage` 权限的人看到「去设置」按钮。
2. 主导航入口（`main-navigation.ts`）同样只按权限判断。
3. 已发布迁移中的 Pangoo 预置数据不动（D3）。新公司初始化流程不预置任何地址。

**验收**：新建的空工作区里，有权限的成员能看到入口和「未设置」提示；无权限的成员看不到入口。`apps/app/test/main-navigation.spec.ts` 补充用例。

## M4：负责人候选按权限过滤

**问题**：`website-inquiry.service.ts:393` 的 `members` 只要求「有已启用的邮箱」。选到没有邮件读取或发信权限的人，要到提交时才报错。

**做法**：`members` 返回前按 `mail/read` 和 `mail/send` 过滤，复用 `deliverInquiry` 里同一套 `AccessService.assert` 判断，不另写规则。提交时保留原有校验。

**验收**：集成测试中，没有发信权限的成员不出现在候选里；在候选列表生成后才撤销其权限的，提交时仍返回 403。

## M5：列表搜索与负责人筛选

**问题**：待分配 556 条、历史 1,094 条，没有搜索和筛选。

**做法**：

1. `websiteInquiry.list` 增加可选参数 `q`（匹配客户名、客户邮箱、公司、需求、主题，不区分大小写，最长 200 字）和 `ownerId`。过滤在 Prisma 中完成，不在浏览器里过滤。
2. 页面工具栏使用共享的 `ListToolbar`、`ListSearch`、`ListFilter`；搜索框输入时防抖，切换状态页签时保留条件。
3. 分页改用共享的 `ListFooter`，页大小 30 保持不变。

**验收**：中文和英文关键词、邮箱片段、负责人筛选与状态页签组合都能得到正确结果；没有匹配时显示「条件未命中」，而不是「暂无询盘」。

## M6：发布

1. 隔离测试库：上述 3 个询盘测试文件及新增用例全部通过，API 类型检查通过。
2. 本机 Pangoo 3300：备份工作库，执行新迁移，切换新构建，核验新构建返回 200、旧构建返回 404、API 健康检查和登录正常，写发布回执到 `.scratch/website-inquiry-followups-20261201/`。
3. 本机 Ingcho 3201：同样流程，使用 Ingcho 自己的配置。
4. Ubuntu Pangoo：仅在用户授权后执行。服务器尚未绑定 Peter 的邮箱，绑定前不会捕获新询盘，回执中需写明这一点。
5. 更新 `docs/api.md` 中「Pangoo 官网询盘分配」一节和 `docs/environment.md` 顶部的发布记录。

## 不在本次范围

- 自动分配（轮询或按国家分配）。
- 询盘转商机或订单。
- 修改官网表单本身，或改动 Zoho 中的原始邮件。
