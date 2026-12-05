# 当前项目与 OKKI 验收问题分析（2026-10-12）

本次按 REA 技能的目标分流要求，对完整源码仓库使用仓库工具、真实隔离 SQL 和 HTTP 测试分析；没有启动二进制反编译或 REA 运行时会话。结论范围是用户交接的三个问题及验收文档一致性，不代表完成全项目验收。

已阅读 REA、diagnosing-bugs 技能及 docs/api.md、docs/environment.md、docs/agent.md。根目录 instruction.ctf.md 不存在，无法读取其规则。保留既有工作区改动，没有修改业务源码、原测试、角色配置或部署。

## 结论与优先级

| 优先级 | 问题 | 当前结论 | 建议 |
| --- | --- | --- | --- |
| P1 | 自动邮件改派零容量成员失败 | 已定位：自动化溢出策略决定改派后，Agent 再次检查备用成员容量，取消了既定豁免 | 修复自动化新建的容量豁免条件，同时保留手工建档、既有客户关联的权限和容量边界 |
| P1 | 指派目标 HTTP 403 | 已定位：请求中间件先要求 company.read，原测试只授予 company.assign | 按现有读取边界补齐测试授权，保留无读取权限拒绝用例；若要允许仅 assign 查成员，须另行确认权限契约 |
| P1 | 当前 HTTP 测试启动失败 | 已定位：RootTestModule 漏注册 CustomerBulkFollowUpService 及其 ActivityStampService 依赖 | 更新测试模块的依赖装配；正式 CompaniesModule 和全局 CrmModule 已提供这些依赖 |
| P3 | 3 条无主联系人 | 确实存在，9 类数据库外键引用均为 0；尚未证明创建者及来源 | 保留；不能仅凭无归属判断为可删除的测试夹具 |
| P3 | 55441 测试服务 | 仍运行；分析结束时只有 postgres 与保留的 crm_access_control_20261006，无其他客户端连接 | 保留服务和旧库；本次随机库均已删除 |

## 失败一：自动化改派的容量豁免被二次校验覆盖

实际返回：`{"filed":false,"reason":"已达到成员的客户持有上限"}`。

`packages/db/src/customer-capacity.ts` 中 resolveAutomatedCustomerCapacity 在原成员超额时按 ASSIGN_USER 返回有效备用成员，不检查备用成员容量。`apps/agent/agent/lib/mail-intake.ts:655` 随后在没有匹配到既有公司、最终负责人非原成员时调用 assertCustomerCapacityAvailable，备用成员容量为 0，事务被拒绝。

诊断反事实：仅将备用成员容量从 0 改为 1，原归档、负责人、跟进人、联系人归属及重放断言全部通过。见 `.scratch/rea-pool-probe-capacity.log`。此变更只在临时测试副本和随机库内发生。

`docs/plan/okki-customer-capacity-2026-10-09.md` 已记录源站“指定账号不受容量限制”以及双成员零额度改派成功。因此不能把该失败解释成旧测试预期错误，也不应删掉原断言来变绿。应让自动化超额改派在经过有效策略决策后保留豁免；普通新建和既有资源授权不能顺带放宽。此次未实施修复。

## 失败二：HTTP 入口多了一层读取要求

`apps/api/src/access/access.service.ts:574` 将 customerOwnership 路由的入口动作设为 read；入口先校验 company.read，随后 CustomerOwnerTargetsService.list 再校验 assign 或 reassign。

原测试在第 6824 行只配置 company.assign/own，服务直调与 HTTP 请求并非同一授权链。临时副本补齐测试依赖后重现原 403，响应为“没有执行此操作的权限”。仅在该测试角色增加 company.read/own 后，targets 返回 200，且整条真实登录 HTTP 测试通过。见 `.scratch/rea-pool-probe-read-grant.log`。没有修改生产权限实现或真实工作区角色。

当前未经任何探针改动的全套测试仍为 30 pass、2 fail，但第二项现在在测试模块装配阶段报缺少 CustomerBulkFollowUpService，尚未到达历史 403。临时副本补入该服务及 ActivityStampService 后，才继续定位历史 HTTP 失败。两种失败应分别记录。

## 数据与环境核验

只读 SQL 确认当前工作区为 `workspace / okki-test / OKKI Test`，预览库为 55440 的独立库。

3 条联系人分别创建于 2026-10-12 03:15:59.986、03:16:43.469、03:16:43.556 UTC，均没有公司和负责人，有邮箱、没有电话。activity、agentConversation、calendarAttendee、calendarEvent、company.primaryContactId、contactBrief、contactFact、dealContact、emailThread 的外键引用均为 0。未公开姓名及邮箱，未删除数据。外键检查不证明没有 JSON、文件或其他非外键引用，也不证明它们来自测试。

55441 的 Postgres 启动于 2026-10-12 08:50:19.355 UTC。最终只读快照没有其他客户端连接；5 个 datname 为空的条目是服务后台活动，不是业务会话。

## 证据与清理

| 证据 | 结果 |
| --- | --- |
| `.scratch/rea-pool-release-audit.log` 与 `-result.json` | 原测试 32 项，30 pass、2 fail，508 次断言；随机库删除已验证 |
| `.scratch/rea-pool-probe-observe.log` 与 `-result.json` | 两项聚焦测试，取得容量拒绝原因，并暴露 ActivityStampService 装配缺口；随机库删除已验证 |
| `.scratch/rea-pool-probe-capacity.log` 与 `-result.json` | 备用成员容量为 1 后归档测试通过；补齐依赖后 HTTP 原 403 复现；随机库删除已验证 |
| `.scratch/rea-pool-probe-read-grant.log` 与 `-result.json` | 只补读取授权后 targets=200，整个 HTTP 测试通过；容量原失败仍保留；随机库删除已验证 |
| `.scratch/rea-environment-audit-result.json` | 最终只读工作区、联系人引用、55441 库和连接快照 |

探针生成的临时 test/rea-pool-probe.integration.spec.ts 与临时 runner 已删除，未在业务源码留下诊断输出。可复用分析脚本保留在 `.scratch/rea-pool-probe.mjs` 和 `.scratch/rea-environment-audit.mjs`。所有运行禁止真实邮件发送、自动同步和后台 Agent 任务。本次没有启动或停止既有服务。

## 验收表一致性与后续顺序

验收表正文与后续批次记录仍有冲突：M3/M3b、M5、C6 的早期行落后于“第 3 批进度”；C13 正文已包含批量跟进，旧批次仍写“本地无此功能”；M12 早期续记与之后动态设置实现也需结合时间阅读。接手应使用最后一批实现和证据更新正文，不能把所有历史未实现项相加，也不能从源码存在推断已验证。

建议先解决容量豁免回归及测试依赖/授权，再运行原始 32 项全套，随后补 M2b 通知、C2b 取消勾选异常流程、M14 撞单提醒、C6 跨页全选等验收。M5 回复情况、M15 对象身份分类、M17 常规偏好以及全页面视觉对照仍需独立工作。本次未核验这些功能，不升级状态。外部真实测试和已明确范围外的事项继续按用户原决定处理。
