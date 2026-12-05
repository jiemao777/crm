# Ingcho 原数据副本本地预览 · 2026-10-05

状态：已启动；后续已按用户“先在本地使用”的目标恢复Agent和模型连接，最新状态见文末。用户确认原账号为 `eric@ingcho.com`、邮箱密码登录、Ingcho 工作区、原地址 `http://localhost:3200`，并明确同意复制原库、仅升级副本后启动。

## 地址与账号

- App：`http://localhost:3200/sign-in`。
- API：`http://127.0.0.1:3001`。
- 账号：`eric@ingcho.com`，使用原密码。没有新建账号、重置密码、生成开发登录会话或代用户登录。
- 两个服务仅监听本机回环地址。原密码登录的最终人工验证留给用户，不把登录页可访问计作已登录成功。

## 数据与迁移

原数据来源为根 `.env` 配置的 `127.0.0.1:55440/crm`。通过 PostgreSQL `CREATE DATABASE … TEMPLATE crm` 创建独立副本 `crm_ingcho_preview_20261005_db2925`；复制时没有原库客户端连接，没有停止其他数据库用户或修改原库连接设置。

只对副本执行已有的 `prisma migrate deploy`，补齐9项迁移，完成数从41增至50。没有应用迁移到原库，也没有执行 reset、push、seed、部署或依赖升级。副本保留24个联系人、838个邮件线程、1025封邮件；现存账号密码凭据指纹一致。复制前后及服务启动后，原库的这些行数、密码凭据指纹、schema指纹和已完成迁移列表一致。

这不是原库实时连接：在预览中新增或修改的数据只在副本，不会回写原库。

## 运行边界

API以 `NODE_ENV=test` 启动，禁止开发环境的自动邮箱同步和提醒定时器；不启动Agent，Agent桥关闭。两个邮件凭据加密键、Google配置、Blob写入token及共享Redis连接仅在预览进程中置空，不能使用保存的邮箱密码进行真实同步或SMTP发信。原 `.env`、加密凭据及原密码不变。此预览用于查看原数据和当前功能，不用于真实收发邮件或外部Agent研究。

旧3000隔离预览的两个进程经PID和命令行核对后已停止，没有停止无关服务。当前API PID75956，App PID18188；后续停止前必须再核对PID归属，不得照抄历史PID停进程。

启动使用已忽略的 `.scratch/ingcho-preview-api.ts` 和 `.scratch/mail-e2e/apps/app`，没有修改产品API启动文件或产品Next配置。首次前端样式编译返回500；清理仅staged `.next` 缓存并重启后恢复200，未改产品CSS或升级依赖。

## 检查与证据

登录页200且包含邮箱、密码输入框；API health、Next→Auth get-session及Next→tRPC代理均200，未自动创建登录会话。最终Next日志无本轮编译错误。没有在真实账号上试猜密码或提交错误密码。

证据目录：`C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/`。

- `manifest.json`：独立副本与创建时间。
- `source-before.json`、`verification.json`：复制、原库不变、密码凭据与行数保留检查，不保存明文密码或原始密码hash。
- `migrate.log`：副本迁移结果。
- `startup-checks.json`：启动后原库核查与HTTP检查。
- `pids.json`、`api.log`、`app-restart.log`：当前进程与正常运行日志；`app.log`保留首次样式编译失败，不当作成功证据。

前述Peter账号排查已由用户纠正为Eric，不需要新建Peter或把现有邮件改绑到其他账号。此前仅从Google/SSO选项推断无密码登录方式不准确；源码早已启用邮箱密码登录，本轮已更正。

## 更新：本地使用与AI连接

用户随后明确目标是正常本地使用，而不是禁用AI的受限预览。前述Agent关闭状态不再是当前状态。

- 网页仍为3200，API仍为3001；新增本机Agent `http://127.0.0.1:2010`，正常`eve dev --no-ui`，保留已有Agent持久目录，不部署公网。
- 三个服务使用同一现有工作库`crm_ingcho_preview_20261005_db2925`及原Auth secret，不重新复制或清空用户在工作库中的数据。API和Agent恢复原模型凭据解密及桥密钥；现有配置可解析为`deepseek/deepseek-v4-flash`。
- API仍为`NODE_ENV=test`以禁用开发邮箱定时器；本地启动入口另外阻止真实发送、重试发送、手动同步及cron请求。实测`google.sendDraft`、`google.syncZohoNow`均403，不触发真实邮件操作。Google连接和Blob写入仍不启用。
- 网页、API、Agent与tRPC连接检查均200；Agent抽取客户接口未授权401、正确桥密钥加空输入400，证明连接和路由就绪，不属于真实模型生成测试。没有代用户提交真实邮件、提示词或批量执行历史邮件分析。实际AI创建客户等待用户主动重试确认，不能把连接检查计作生成成功。
- 当前API PID52420、App PID56736、Agent PID72608；停止前仍须重新核对身份。实际启动及HTTP证据为`api-local.log`、`app-local.log`、`agent.log`、`local-ai-connectivity.json`和更新后的`pids.json`。

恢复入口为`node .scratch/start-ingcho-local.mjs`，稳定工作库配置在`.scratch/ingcho-local-runtime.json`；启动前确认当前服务已停止、端口未被其他服务占用。当前服务在运行时不要再次执行启动器。此入口只启动服务，不重新准备数据库；不要重跑准备脚本来覆盖或切换日常工作数据。原库保留，工作库新增客户与修改会持久保存，但不自动回写原库。它是本地运行配置，不表示已完成生产发布验收。

后续核查发现原库比首次快照多1封真实Zoho收件及其线程，创建于09:08 UTC，早于Agent启动的09:25 UTC。schema、密码凭据指纹及迁移列表仍一致，联系人数量未变。本轮没有撤销或修改该邮件，也未停止可能写入原库的其他服务；旧快照与当前原库行数不再能作逐字相等声明。

## 更新：用户授权开启真实收件同步

用户在收到本地限制提示后，明确同意“开启收件同步、继续关闭发信”。已仅重启核对身份后的本地API，现PID42004；App56736和Agent72608未停止。

- `.scratch/ingcho-local-runtime.json`持久设置`mailSyncEnabled: true`。放行`google.refreshMail`及`google.syncZohoNow`，供已登录用户刷新真实邮箱。后台定时器仍关闭，未开启日历同步、重新连接邮箱或历史批量回填。
- 发信、重试发送继续403；另在本地SMTP服务实例增加拒绝提交保护，防止绕过HTTP限制。不是更换邮箱密码或重建账号。
- 本地入库上下文暂停邮件同步产生的自动Agent分类与询盘分析触发，避免读取邮件时自动提交模型任务；主动AI创建客户入口不受此暂停影响。本次未实现无AI规则自动建客户。
- 使用Eric已有Zoho连接完成一次只读IMAP增量同步，写入同一工作库：邮件1025→1026，连接正常、状态IDLE。没有重置游标、修改真实邮箱邮件或向原库写入；此同步之后新建自动Agent任务数为0。
- 网页、API、代理健康检查均200。收件路由未登录401，说明正常鉴权而非本地限制；发送及重试路由仍403。
- 证据：`receive-sync-verification.json`、`receive-sync-route-checks.json`、`api-local.log`及更新后的`pids.json`，均在既有Temp证据目录。恢复脚本支持`--api-only`仅启动API，避免重复启动已有App或Agent。

## 更新：2026-10-06 用户授权开启本机真实发信

用户报告发送确认后出现本地工作库限制提示，并明确选择“本机 localhost:3200 开启发信”。已对本机启动配置开启发信；Ubuntu启动配置未修改。

- `.scratch/ingcho-local-runtime.json`设置`realMailEnabled: true`；本机API入口按该配置放行`google.sendZohoMail`、`google.sendDraft`和`google.recoverSend`，并恢复原`ZohoSmtpService.send`。开关缺失或为false时仍拦截HTTP发送和SMTP提交。
- 恢复启动器保存并报告真实开关状态；使用既有工作库、账号和邮箱凭据。仅核对并重启API，保留App与Agent进程；最新API PID以Temp证据目录`pids.json`为准。
- 同一路径的`google.sendDraft`修复前403，修复后发送三路未登录均401，说明本地限制已解除且原鉴权仍生效。收件刷新未登录401，日历同步和历史回填仍403。API健康与本机登录页均200。
- 未代用户登录或提交实际邮件，SMTP服务商接受及最终投递尚未验证。用户可在原发送确认窗口再次发送；无需为此刷新或丢弃当前草稿。
- 检查证据为`send-enable-route-checks.json`、`send-enable-launcher.log`和`api-local.log`，位于`C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/`。

2026-10-09运行复核：localhost:3200/ingcho HTTP200，监听App3200/API3001/Agent2010存在；工作数据库55440无监听，Docker服务Stopped。API日志明确mailSendJob.findMany无法连接127.0.0.1:55440、定时发送deferred，因此不能将页面200记为真实业务验收。运行profile仍realMailEnabled=true；本轮没有启动数据库、重启三个服务或执行邮件任务，避免恢复连接后后台任务在未核对队列时继续外部发送。独立测试数据库55441仍正常，客户代码实施与隔离验收可继续。恢复真实运行前应先确认待执行发送与自动业务任务，不能以最新单元测试替代业务库迁移、真实身份和完整界面验收。
