# Agent 对话与恢复隔离验收

本批次证据使用 UTC 2026-10-15 命名，对应用户时区 America/Los_Angeles 的 2026-10-14 晚间。执行中任务重启恢复的问题已定位并修复，完整模拟流程现已通过。随后已重建并发布本地预览 Agent；最新预览为 `.next-codex-admin-delete-20261015`，健康检查 232/0，包含此兼容修复。发布证据为 `.scratch/codex-agent-recovery-deploy-result.json` 和 `.scratch/codex-admin-delete-deploy-result.json`。可复跑脚本为 `apps/agent/scripts/verify-recovery-owned.ts`。

## 隔离方式

- 用 `.scratch/run-owned-suite.mjs` 从预览库复制空架构到 55441 的随机拥有库，不复制业务数据。结束后删库并核实不存在。
- 把 Agent 源码复制到 `.scratch/agent-recovery-owned-<uuid>`，独立构建，使用该目录下自己的 `.eve/.workflow-data`。没有复制预览的工作流历史。
- 模拟模型只监听 `127.0.0.1` 随机端口，提供 OpenAI Chat Completions 流式接口。分别控制模型暂停、释放与取消时机，不调用真实模型或研究服务。
- 独立 Agent 使用随机端口、临时 bridge 密钥和测试用户。子进程将根配置中的键全部置空，仅注入独立库、模拟模型和运行所需配置；fetch 限制为回环地址。
- `MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED` 始终为 `false`。执行中恢复用例通过测试副本中新增的 `/internal/verification/task` 路由手动启动一条已租赁任务，走原有 CRM channel 的会话和完成回调。这个路由未写入业务源码、未部署到预览；没有开启后台派发。
- eve 0.29.4 在 `NODE_ENV=test` 下会自动替换 authored model。首轮因此没有请求到本地模拟 HTTP 服务，已排除该轮的恢复结论；后续独立 Agent 使用 `NODE_ENV=production` 和回环模拟模型。后台开关仍保持关闭。

## 已通过

| 范围 | 实际验证 |
| --- | --- |
| 会话执行状态 | 模拟模型暂停时快照被现有 `classify` 判断为 working；完成且有 continuation token 时为 ready |
| 断流与重连 | 真正中断一次流式 HTTP 连接，服务端继续执行；重读事件 ID 不变；从已保存游标读取的后缀与完整快照后缀一致 |
| 等待中会话重启 | 强制停止独立 Agent 进程树，再从同一独立工作流目录启动；历史事件 ID 保留，数据库会话记录和游标可读，旧会话可发送下一轮；已完成轮次没有重新调用模型 |
| 终止当前轮次 | cancel 接口返回 accepted，随后观察到 turn.cancelled 和 session.waiting，没有 turn.failed 或 session.failed；同一会话可继续对话 |
| 后台保持关闭 | 到期哨兵任务在多次重启后仍为 attempts=0、finishedAt=null，没有被自动领取 |

支持性回归在各自随机拥有库中运行：

- API：`conversations.integration.spec.ts`、`mail-conversation-boundaries.integration.spec.ts`，11 通过 / 0 失败，36 断言。
- Agent：`tasks.integration.spec.ts`、`cancelled-task-access.integration.spec.ts`、`background-tasks.spec.ts`，23 通过 / 0 失败，70 断言。包括租约到期重领、取消后写入权限及后台关闭行为；这些测试不能替代真实进程崩溃后的工作流恢复验收。
- App：`agent-session.spec.ts`、`agent-transcript.spec.ts`、`agent-bridge.spec.ts`，49 通过 / 0 失败，193 断言。包括 ended/offline 状态和输入框行为；本批次没有浏览器端到端验收。

## 修复前：执行中的任务在进程重启后恢复未通过

场景：手动租赁并启动一条 requested 任务，模拟模型先发送部分文本后暂停；确认任务未完成，再强制停止独立 Agent 进程树。释放模拟响应门闩，从原独立工作流目录重启，不重新派发任务、不更改租约或工作流文件。

首轮生产模式验证中，启动日志报告 `[world-local] Re-enqueued 5 active run(s) on startup`，但重启后观察 90 秒，模拟服务仍只记录到该任务的一次模型请求，没有完成轮次，也没有恢复到可继续状态。不能把这条重新入队日志当作恢复成功。

第二次独立库和独立工作流目录复跑得到相同结果。失败快照中，任务 `attempts=1`、`finishedAt=null`、`outcome=null`，租约仍有效；工作流的 `turnStep` 为 running、attempt 1，更新时间没有前进；重启前后的模型请求合计仍为 1。完整事件、任务行和不含输入载荷的步骤状态保存在 `.scratch/codex-agent-recovery-20261015-crash-observation.json`。因此不是“已恢复但 CRM 尚未刷新”的通过结果；根因仍需定位。

结论范围：本地 eve 0.29.4、当前 Windows 环境、后台派发关闭、模型步骤执行中强制结束进程的条件下，90 秒恢复验收未通过。没有验证更长等待、租约到期后重新派发、Ubuntu 或云端工作流实现；目前不将这些路径标记为失败或成功。

这些失败证据已存入 `.scratch/codex-agent-recovery-red-before-fix/`，避免被后续成功复跑覆盖。验证和修复都没有手改工作流持久化文件、任务状态或租约，也没有打开后台派发。

## 根因与修复

eve 0.29.4 内置 Workflow SDK 的 inline ownership 默认租约为 860 秒。步骤开始时把当前队列消息 ID 写入事件日志。进程被强制结束后，本地队列的内存消息已经消失；启动恢复虽然以新的消息 ID 重新调度工作流，步骤派发仍把旧 owner 当作活请求，在租约到期前只设置延迟 backstop。因此此前的 90 秒失败是恢复延迟，不足以证明永远无法恢复；没有等待 860 秒验证原版的最终行为。

兼容修复由 `apps/agent/scripts/patch-eve-local-recovery.mjs` 保存，安装时通过 Agent 的 postinstall 执行；eve 固定为已验收的 `0.29.4`，`bun.lock` 同步。脚本同时校验版本和待修改的源码片段，可重复运行；遇到未知版本或布局会拒绝套用，升级时需重新验证。

- 本地 world 的队列记录仍存活的消息 ID，从入队到消息最终退出期间保持有效，正常完成或异常退出后移除。
- 步骤派发遇到提供该查询能力的本地 world 时，只有 owner 仍存活才沿用原有租约保护。旧进程已消失的 owner 不再阻挡重新派发。
- 未提供该能力的其他 world 继续使用原有租约逻辑。没有缩短全局租约、关闭 inline ownership，或增加 CRM 任务领取次数。

适用范围是一个本地 Agent 实例独占一个工作流目录；没有验证多个进程共享本地目录的部署。当前预览及验证均沿用每个实例独立目录的方式。

新增 `test/local-workflow-recovery.spec.ts`：修复前 1 通过 / 2 失败；修复后 3 通过 / 0 失败，15 断言。实际本地队列用例覆盖活 owner、重启后旧 owner 消失、完成后释放；同时验证其他 world 保留租约行为，以及补丁幂等与未知布局拒绝。

完整模拟流程修复后通过：原任务在同一 session 中重启恢复，模拟模型请求数从 1 增为 2，任务 `outcome=ran`、已完成，CRM 领取次数仍为 1。已完成的等待会话历史、断流重连、取消后继续对话也均通过；后台哨兵始终 attempts=0。Agent 全套 238 通过 / 0 失败、557 断言，类型检查及修改文件 Biome 检查通过。手动运行 postinstall 再次返回修改文件数 0，确认幂等。

修复汇总回执：`.scratch/codex-agent-recovery-fix-20261015-result.json`。完整流程事件：`.scratch/codex-agent-recovery-20261015-events.json`。全套回归与类型检查：`.scratch/codex-agent-recovery-fix-suite-20261015.log`、`.scratch/codex-agent-recovery-fix-suite-20261015-result.json`、`.scratch/codex-agent-recovery-fix-types.log`。

## 复跑与证据

主流程：

```text
node .scratch/run-owned-suite.mjs apps/agent codex-agent-recovery-owned-20261015 run scripts/verify-recovery-owned.ts
```

当前复跑返回 0，全部场景通过。依赖重装且禁用了生命周期脚本时，先运行 `node apps/agent/scripts/patch-eve-local-recovery.mjs`，再构建和复验；不需要改根 `.env` 或添加变量。不能只修改结果断言来跳过恢复场景。

- `.scratch/codex-agent-recovery-20261015-result.json`：逐项结果与模拟模型请求记录。
- `.scratch/codex-agent-recovery-owned-20261015-result.json`：当前成功流程的拥有库名称、schemaDiff 与删库核实。
- `.scratch/codex-agent-recovery-20261015-runtime-1.log`、`-runtime-2.log`、`-runtime-3.log`：初次启动、等待会话重启和执行中任务重启日志。
- `.scratch/codex-agent-recovery-crash-first-attempt.json`：首次生产模式运行结果。
- `.scratch/codex-agent-recovery-red-before-fix/codex-agent-recovery-20261015-crash-observation.json`：修复前第二次复跑的快照、未完成任务与 running 步骤状态。
- `.scratch/codex-agent-recovery-framework-mock-attempt.json`：NODE_ENV=test 首轮结果，仅作测试工具行为说明。
- `.scratch/codex-agent-conversations-20261015.log`、`.scratch/codex-agent-task-recovery-20261015.log`、`.scratch/codex-agent-ui-state-20261015.log` 及同名前缀的 `-result.json`：三组支持性回归与清理回执。

当前预览仍为 `.next-codex-fact-decision-20261015`，BUILD_ID `lBGedIjpOLEzK8e4KqM3r`。本批次不使用 Git、不访问原站，不启用真实发信、自动同步或后台 Agent。

修复前后的测试拥有库均已删除并核实；独立 Agent 进程树停止、Agent 与模拟模型端口关闭、临时运行时和工作流目录移除。未观察到外部 fetch 尝试，预览 supervisor 文件内容保持不变。修复后的预览额外健康检查见 `.scratch/codex-agent-recovery-fix-preview-health.json`；清理、测试和当前预览未重启的汇总证明见 `.scratch/codex-agent-recovery-fix-20261015-result.json`。先前清理记录仅对应修复前的失败批次。
