# 独立预览 Agent 端口冲突与恢复

2026-10-13。预览第三版繁体构建发布后，Agent 的健康入口持续拒绝连接，守护进程多次因 60 秒未就绪而自动重试。最终确认 2010 的直接绑定返回 EADDRINUSE，2012 可用。本地 Agent 和 API 桥接已统一使用 2012，原运行目录、工作流历史、数据库和根环境文件保持原状。当前稳定探测 48 请求、0 失败。

## 根因与修复证据

快速故障信号是 `node .scratch/codex-hant-r3-agent-probe.mjs` 在旧端口返回 ECONNREFUSED。最初两次就绪等待失败及之后的健康失败保留为回执，未当作成功，也未仅因观察超时重启进程。检查生命周期确认了旧子进程退出和守护进程的自动重试。

调查中最初将打包产物的本地别名误当作导出名，认为 Workflow 初始化引用不匹配；完整 AST 导入/导出映射检查排除了该判断。独立干净构建成功，受控启动走完 world 创建、安装、初始化及 start，在 2012 开始监听。受控进程 20 秒后结束，入口文件恢复；该目录只作为诊断产物保留，未替换原 Agent 运行目录。

直接 TCP 绑定对照明确记录：2010 为 EADDRINUSE，2012 可绑定并立即关闭。系统扫描曾显示另一个程序 verge-mihomo 的 2010 Bound 记录。没有停止或修改第三方程序。

本地配置中的既有 agentPort 改为 2012。启动器的 Agent CLI 端口、PORT、API 的 AGENT_URL，以及构建与健康脚本使用同一配置值。API 启动保护原来固定要求 2010，导致换端口后拒绝启动；它已改为严格校验独立预览 manifest 的端口，同时保留数据库匹配、桥接密钥和 NODE_ENV=test 检查。守护进程随后自动拉起修正后的 API，没有额外手工重启。

三个真实 CLI 负例均在应用/数据库初始化前被拒绝：旧 Agent 地址、缺少桥接密钥、非测试运行模式。成功路径为当前实际 API 与 Agent 的健康探测。没有放宽为任意地址，没有改变普通应用的环境验证或增加公开环境变量。

## 回执与当前状态

| 证据 | 私有文件 |
| --- | --- |
| 首次/再次就绪失败 | `codex-hant-r3-readiness-timeout.json`、`codex-hant-r3-readiness-reprobe.json` |
| 改端口后就绪失败，包含 API 旧地址保护拒绝 | `codex-hant-r3-readiness-port-fixed.json` |
| API 仍未恢复时的两次 48 请求/12 失败 | `codex-hant-r3-health-final.json`、`codex-hant-r3-health-recovered.json` |
| 端口绑定对照 | `codex-hant-agent-bind-probe.json` |
| 干净构建与符号映射排查 | `codex-hant-agent-cleanbuild-result.json`、`codex-hant-agent-binding-audit.json` |
| 受控启动和退出 | `codex-hant-agent-trace-process.json`、`codex-hant-agent-trace-result.json` |
| 旧地址/缺密钥/非测试模式负例 | `codex-hant-port-guard-check.json` |
| 最终真实整体健康 48/0 | `codex-hant-r3-health-stable.json` |
| 生产源码、数据与清理总核对 | `codex-hant-r3-final-audit.json` |

预览构建 `.next-codex-goal-traditional-ui-r3-20261013`，BUILD_ID `lEVlTWdB_1Sq9YMsKq-6e`。1359 个生产源文件与构建哈希一致；Agent 仍运行在 `.pi-runtime/agent-okki-test`。本轮原始 158 表对照仅 rateLimit 变化，原有 32 条任务未变，55441 运行器临时库 0；三个无主联系人和 55441 服务保留。

真实发信、自动同步和后台 Agent 工作保持关闭，未做真实邮箱、模型或外部账户联调。原站、浏览器通知权限和系统剪贴板未操作。诊断目录是构建/启动证据，不含本轮客户样本；受控服务已停止。目标仍 active，Source 对齐与其他待验收门槛继续按总验收表记录。
