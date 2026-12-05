# 客户与邮件收尾：C14、写邮件验收及 29 项归档

本次执行用户确认的方案，仅处理客户和邮件。沿用已保存的 BSK/REA 原站证据，本次没有新访问或修改原站。源站后台算法、无身份切换授权的角色行为及暂缓的外部联调均没有补猜测结论。

## 本次结果

- C14 新增公海普通资料编辑，复用 `customer_pool.update`；联系人显示设置为否或未配置时禁止编辑，前后端一致。编号只读，当地时间只用已保存 `timezone`，未设置时显示“未设置”。
- 私海、公海共用写邮件入口；真实组件覆盖能力/权限、主联系人、无主联系人回退、无邮箱禁用。预览发信开关保持关闭，发送尝试为 0。
- 通知已有的去重、偏好变化、错误撤权、隐藏页及迟到请求测试复跑通过。Chrome/操作系统弹窗仍待人工授权后验收。
- 10 万条建议压测触发并修复 PostgreSQL 查询参数上限错误。两档各查询 5 次，计数、排序、深页及末页边界通过。
- 原 29 项归档为 **1 已关闭、12 本地已验收但原站证据不可得、16 待验收**。M2c/C1 两个未知另列。M3 按可定位源站观察与现有 SQL/生产浏览器回执关闭，其余没有因开发完成而关闭。

## 公海编辑边界

普通字段白名单为名称、简称、网站、国家、城市、地址、行业、电话、传真、邮箱、LinkedIn、语言、时区、描述。沿用私海对应字段的输入合同，新增严格公海合同与时区验证；仅提交改变的字段。跟进人、公海组、客户分组、公海状态、客户编号不通过此接口修改。分组、星级、阶段等其他编辑入口没有在本次新增。

`customerPool.updateProfile` 在串行化事务中重新读取当前成员、账号、权限与设置。保存条件包含公海状态、`poolVersion` 和 `updatedAt`。保存使用既有客户查重规则；查重失败时资料、编辑历史与审计一并回滚。允许确认的重复使用现有共享确认弹窗与版本/指纹重试；未确认不写入，确认后才提交，新增真实数据库和浏览器验证。资料编辑不增加公海版本，不影响领取流程；数据库写冲突转换为刷新重试提示。公海编辑的权限规则为用户确认的本地规则，尚未证明与原站规则一致。

`customerPool.composeRecipient` 在当前联系人读取权限与公海显示设置下查询主联系人；主联系人没有邮箱时选择第一个有邮箱的联系人。查询涵盖该客户的全部可读联系人，不受联系人列表第一页 20 条限制。没有收件人时，有发信能力与写信权限的按钮仍显示、禁用并提示原因。没有发信能力或写信权限则隐藏按钮。

本地“动态”页保留。商机、交易、统计、AI 背调、计划日程不纳入本轮。C7/C14 中 Tips 等剩余客户区块仍待核对，因此 C14 这个大项仍为待验收，已完成的编辑及写邮件细项单独记录通过。

代码入口：

- `apps/api/src/companies/customer-pool.contracts.ts`、`customer-pool.router.ts`
- `apps/api/src/access/access.service.ts`
- `apps/api/src/companies/customer-history.ts`
- `apps/app/components/crm/customer-pool-profile-edit.tsx`、`customer-compose-button.tsx`
- 私海 `components/crm/record-sheet/company-sheet.tsx` 与公海 `app/(app)/[slug]/companies/public/[companyId]/customer-pool-detail.tsx`
- 私海/公海编辑历史字段标签

没有新增环境变量、数据库迁移或 Agent 业务逻辑。tRPC 生成结果为 36 routers / 444 procedures。

## 验收证据

| 验收 | 结果 | 保存位置 |
| --- | --- | --- |
| 公海资料编辑及收件人范围 | 1 测试、35 断言；真实访问上下文；含警告确认重试、撤权/停用/隐藏联系人、版本冲突、移出公海、禁止字段、主联系人在第 25 条、邮箱回退和查重回滚 | `.scratch/codex-pool-profile-edit.log`、`codex-pool-profile-edit-result.json` |
| 公海详情与关联边界回归 | 11 测试、157 断言 | `.scratch/codex-pool-detail-unit.log` |
| 建档建议跟进人权限回归 | 32 断言，来源线程不一致、账号变化及跨人写拒绝仍通过 | `.scratch/rea-filing-owner-filters-20261012.log`、同名前缀 `result.json`（本次复跑回执） |
| 建档建议及邮件动态重建回归 | 63 断言，含预期失败注入后的事务回滚 | `.scratch/codex-filing-trail-regression.log`、`codex-filing-trail-regression-result.json` |
| 通知生命周期 | 6 测试、22 断言 | `.scratch/codex-notification-observer.log` |
| 写邮件入口真实组件浏览器 | 五种入口行为通过；实际 ComposeDialog 打开并预填，模拟 API，无真实服务和发送尝试；另验证编辑组件提交/刷新及重复警告的显式确认 | `.scratch/codex-customer-actions-browser-result.json`；测试源码 `apps/app/test/customer-detail-actions.browser*.ts*` |
| 公海生产页面 | 原生编辑城市并保存、刷新打开资料页仍显示新值；编号、当地时间可见；关闭发送时写邮件隐藏；宽度 1044 无横向溢出；SQL 仅一条历史/审计 | `.scratch/codex-pool-detail-persisted-result.json`、`codex-pool-detail-live.png` |
| 类型与构建 | API/app 相关 5 tasks 类型检查通过；Next 构建退出 0、构建前后业务源码变化 0 | `.scratch/codex-closeout-types-final.log`、`codex-closeout-app-types-final.log`、`next-codex-customer-closeout-20261012-build-result.json` |
| 发布后健康 | 首版 40 请求、最终 B 版 36 请求，合计 76 请求、0 失败 | `.scratch/codex-closeout-health.json`、`codex-closeout-health-final.json` |

截图已查看。生产原生编辑/刷新证据来自本次首版构建；最终 B 版新增的查重确认由 35 个真实数据库断言和实际组件浏览器验证覆盖，普通资料保存路径不变。生产页面验收使用临时成员与专属客户，未发送邮件、未修改原站。组件浏览器服务器只绑定本机随机端口、使用内存草稿，拒绝外部 fetch，发送/排队调用由模拟服务器拒绝。测试没有点“发送”。

M3 关闭所用原站证据：`.scratch/okki-batch2-mail-sent-observed.json`，源站发件箱只读观察，未打开邮件。对应本地 `.scratch/sent-search-browser-sent.json` 显示 Buyer Ltd 收件人，`sent-search-browser-cleanup.json` 确认夹具清理，已有 `mail-sent-list.integration.spec.ts` SQL 覆盖。关闭范围仅为 M3 已发送列表显示收件人，不包含 M3b 的跨邮箱已读口径。

## C15 性能与算法分别记录

保留 Claude 原单次 `.scratch/advice-load.log`：2 万条首页 271 ms、每页 100 条第 200 页 214 ms、末页 207 ms、关键词 31 ms、日期范围 20 ms。本次新增测量不覆盖该文件。

本次使用本机 127.0.0.1:55441 自有随机临时库，复制预览数据库结构，不复制业务数据。每档创建真实邮件线程、消息和建议，以实际权限数据库及服务执行 5 次连续查询。没有独立预热轮次；第一轮包含在样本内，数据库/连接缓存影响不能排除。这不是生产硬件、并发负载、P95/P99 或外部模型生成性能结论。

| 查询 | 2 万条中位数 ms | 10 万条中位数 ms |
| --- | ---: | ---: |
| 首页 | 145 | 847 |
| 第 200 页，每页 100 条 | 154 | 1040 |
| 末页，每页 30 条 | 142 | 1033 |
| 关键词 | 29 | 97 |
| 日期范围 | 19 | 21 |

每次原始耗时见 `.scratch/codex-advice-load-20000.log` 和 `codex-advice-load-100000.log`；各档 9 断言通过，分别保存 `codex-advice-load-20000-result.json` 与 `codex-advice-load-100000-result.json`。

首次 10 万条暴露 Prisma P2029 参数上限：原查询将全部有效建议 ID 放入 `in` 条件。修复后先按实际数据库排序取得已授权的最小元数据，检查来源线程一致性，再仅用当前页最多 100 个 ID 取完整记录，总数从已验证元数据计算。原首轮失败见本次运行工具输出；同名 10 万条日志随后由成功复跑覆盖，未作为独立失败日志交付。

权限、来源匹配、排序及末页边界回归通过。查询仍扫描匹配建议的最小元数据，时间/内存随匹配量增长；本次通过 10 万条不代表任意规模均可接受。

| 结论 | 状态 |
| --- | --- |
| 本地列表正确性与本次两档测量 | 通过，限上述环境和查询范围 |
| 与源站建议算法、评分及写 payload 一致 | 未知；后台不可见，不用性能结果替代算法证据 |

## 发布与清理

发布构建 `.next-codex-customer-closeout-b-20261012`，BUILD_ID `yyvrZ-TT_InPuaGELPFgx`。监督进程快照 PID 44844，API 46820、App 54296、Agent 38504；这些是 2026-10-13 05:09 UTC 的快照，后续操作必须重新核验，不能直接按旧 PID 停进程。

两档压测和其他集成测试均只创建 55441 UUID 临时库，finally 删除并查询确认。生产页面样本已退出登录、删除成员/账号/客户/角色/历史/审计；公海联系人显示设置恢复原状，156 张原有表摘要无差异。权限策略的启用状态恢复；临时启用/恢复使策略版本递增，这一元数据变化在摘要比较中明确排除，`session` 和登录限流也排除。

清理证据：`.scratch/codex-pool-detail-cleanup.json`、`codex-pool-detail-member-cleanup.json`，各集成/压测 `result.json` 的 `cleanupVerified=true`。保留 3 条原有无主联系人和 55441 数据库服务。

本次自有 BSK 会话已关闭。先后发现非本次创建的 `creu`、`kfvt` 等会话，均未关闭、未借用。所有内存组件服务器通过自身 shutdown 接口清空会话并退出。没有修改 `.env`、浏览器通知权限或预览发信开关。

最终核验 `.scratch/codex-closeout-final-audit.json`：1335 个构建源码文件哈希一致、5 份集成/压测临时库清理回执全部通过、临时端口释放、7 项实际组件检查通过、自有浏览器会话全部关闭；其他会话保留。总验收表 29 行的三状态计数也已程序核对。

## 接下来

以总验收表顶部的 29 项表为准：先处理 M5/M6、C6/C7/C10/C14、M13 等可在现有授权下补证的内容。外部联调、系统通知及原站跨身份/写操作需要各自授权，不把本次接手当作授权扩大。12 项“本地已验收，原站证据不可得”保留不可得原因与已有本地结果，不伪造规则或旧历史。
