# 本机服务后台运行与恢复

本机入口仍是 `node .scratch/start-ingcho-local.mjs`，网页地址仍是 `http://localhost:3200`。

启动器现在通过 `.scratch/start-ingcho-background.ps1` 启动隐藏的独立后台监督进程。命令返回后服务继续运行。已有监督进程时再次执行入口只报告其 PID，不重复启动服务。

`.scratch/local-service-supervisor.mjs` 管理 API、网页与 Agent 子进程。子进程退出后按退避间隔重启，最高间隔 30 秒；运行满一分钟后重置失败计数。服务日志使用追加写入，退出码、进程编号、存活时间与重启安排写入 `C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/service-lifecycle.jsonl`。同目录的 `supervisor.json` 保存监督进程和服务状态，`pids.json` 保存最新服务进程编号。

此次故障现场：3001、3200、2010 均拒绝连接；旧启动器和服务进程均已消失，日志末尾没有明确崩溃堆栈。因此不能把退出原因断言为内存耗尽或终端关闭。

验证：结束原启动命令进程后，新监督进程继续运行；其启动 PowerShell 也已退出。API `/health`、网页 `/sign-in`、Agent `/eve/v1/health` 均返回 200。`node --test .scratch/local-service-supervisor.spec.mjs` 验证服务异常退出后的重复重启、停止后的取消重启与旧日志保留。

沿用现有工作库、账号、端口、根 `.env` 和邮件开关。未进行数据库复制、迁移、重置或测试发信。Agent 保留开发模式和 3072 MB 堆上限，以兼容已有开发工作流。

边界：当前监督程序处理子进程退出，不检测进程卡死，也不保证监督进程自身被外部结束后恢复。没有安装 Windows 服务或开机启动任务；Windows 重启后需重新执行入口。长期内存使用仍需观察。

## 2026-10-10 更新

监督模块与测试已纳入 `tools/local-runtime/`，本机启动器改为引用该正式模块。停止服务现在返回可等待的 Promise，并清理该服务的子进程树，防止子进程继续占用端口；重复停止取消重启。Windows 使用自己的服务 PID 调用 taskkill，不触碰 Docker 或其他用户进程。

`node --test tools/local-runtime/local-service-supervisor.spec.mjs` 实测 2 项通过，包括启动真实父子 Node 进程后检查子进程已退出。其他系统停止逻辑尚未实测。该修复不代表数据库和 API 已恢复。

本次状态检查时间为 2026-10-10T14:54:17.457Z：F 盘约 32.6 GiB 可用；网页 3200 可访问，业务 PostgreSQL 55440 与 API 3001 拒绝连接，Docker 管道检查超时。新的 API 和隔离目录前端构建通过，临时 3201 页面及引用资源返回 200；后端未运行导致登录选项请求失败，实际登录尚未恢复。此前成功启动的记录仅代表当时结果。
