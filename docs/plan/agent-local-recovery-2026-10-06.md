# 本机 AI 研究服务恢复

症状：页面提示 `The research agent is not reachable`。

原因：Agent 开发服务的编译工作进程在长时间自动重编译后耗尽约 1.5 GB 的 Node 堆空间，记录 `Reached heap limit`、`JavaScript heap out of memory`，随后以 134 退出。后台仍指向本机 2010 端口，因此无法连接已停止的研究服务。

处理：本机启动脚本增加 `--agent-only`，只重新构建并启动 Agent，保留 API 和页面进程。Agent 使用 Eve 的构建后运行方式及 node-server 输出，不再运行自动重编译的开发服务；内存上限单独设置为 3072 MB。原数据库地址、桥接认证与后台任务开关保留。

验证：带现有桥接认证的 `/eve/v1/health` 和 `/eve/v1/info` 均返回 200，服务监听 `http://127.0.0.1:2010`。未发送测试对话或邮件，未更换模型、密钥和权限。

今后修改 Agent 源码后，需要通过本机启动脚本重新构建并启动 Agent；页面与 API 的单独启动参数不受影响。本次验证确认连接恢复，不保证模型供应商配额或外部研究接口始终可用。

## 后续兼容性修正

切换到构建模式后，旧开发会话出现 `A development Workflow generation selector was resumed outside a generation-bound delivery`。健康检查没有验证旧工作流恢复，这一切换不能直接用于存在开发会话的本机环境。

现已恢复开发模式，保留 3072 MB 的内存上限。启动脚本默认使用开发模式，构建模式需要显式 `--agent-built`。原有工作流存储与聊天历史未删除；已经进入终止失败状态的会话可使用界面已有的“新对话”入口继续。没有自动重发原请求，避免重复执行创建等操作。恢复后的健康与服务信息检查均为 200；尚未通过真实模型对话验证完整执行。
