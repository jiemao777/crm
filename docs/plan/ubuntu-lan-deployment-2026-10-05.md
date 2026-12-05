# AIcrm Ubuntu 局域网部署

2026-10-15 更新：用户确认 Ubuntu 为日常入口，Windows 用于开发。最新版本已发布，BUILD_ID `s_0E37vZ4JFMjRmmwNfyg`，四服务 active、30 秒健康 177/0、CA 校验通过；备份恢复与迁移演练完成。受控 Zoho 自发自收通过，日常发信/自动同步/后台 Agent 仍关闭。以下保留 10 月 5 日历史记录，最新目录、回执、数据数量与未验范围见 [收尾记录](codex-closeout-ubuntu-zoho-2026-10-15.md)。

## 状态

2026-10-05 已在 `cs@192.168.0.111` 构建并启动服务，完成基础连通性、数据迁移和发信限制检查。主入口为 `https://192.168.0.111:3200`。尚待用户信任局域网证书、使用原密码登录并验收实际业务操作；未宣布全面生产验收通过或切换唯一写入入口。

## 布局

- Ubuntu 24.04.4，12逻辑核、16GB内存；保留原系统Node22及原有服务。
- `/opt/aicrm/current`：完整当前源代码，包括未提交的本轮修改，未拷贝Windows依赖或构建产物。
- `/opt/aicrm/runtime`：私有Bun1.3.12、Node24.21.0、Caddy2.10.2。安装版eve实际要求Node24，不能仅依据根package的Node22声明。Node官方SHA256及Caddy官方SHA512均核验。
- `/opt/aicrm/data`：Postgres与Caddy持久目录。主机入口、备份目录0700，应用根`.env`0600。
- 数据库容器`aicrm-postgres`，Postgres17，绑定`127.0.0.1:55450`；应用数据库`crm_ingcho`，角色`aicrm`非超级用户。数据库管理员密码与应用数据库密码分别生成，保留在私密配置中，不记入此文档。
- `aicrm-api.service`：Bun原生API，`127.0.0.1:3001`。
- `aicrm-app.service`：Next生产构建，`127.0.0.1:3210`。
- `aicrm-agent.service`：eve生产构建，`127.0.0.1:2010`；只有该服务额外取得Docker组访问，沙箱模板已成功初始化。
- `aicrm-proxy.service`：Caddy，仅监听`192.168.0.111:3200`，使用内部CA签发的HTTPS证书。默认关闭管理端口和HTTP自动重定向，不修改主机或Windows的证书信任库。
- 四个项目systemd服务及数据库重启策略已启用。未改已有Tailscale账号、ACL或路由，未做公网端口转发。

## 数据与备份

源是当前Windows工作库`crm_ingcho_preview_20261005_db2925`（55440），不是根`.env`指向的旧`crm`。源数据库未迁移、删除或改密码。

通过SSH反向隧道把源连接限制在远端回环地址，用Postgres17客户端执行只读`pg_dump`，然后恢复至全新专用数据库；没有复用或覆盖其他容器。

- 当前联系人25、线程839、邮件1026、附件464、已完成迁移50，目标与源逐项一致。
- 原密码凭据指纹一致；应用Auth、模型、邮箱加密密钥保留，不重新生成个人账号或会话。
- Ubuntu备份：`/opt/aicrm/backups/source-working-20261005.dump`，200988225字节，SHA256 `3f29575554fc0eea8408b55929aae0bdac77c524ada13eda569c19ff0fd3ab57`。
- Windows备份：`.scratch/ubuntu-deploy/backup-working-20261005.dump`。
- Windows旧Agent工作流状态另行归档：Ubuntu的`/opt/aicrm/backups/agent-workflow-windows-archive.tar.gz`及Windows的`.scratch/ubuntu-deploy/agent-workflow-archive.tar.gz`。它没有作为活动运行状态导入，防止跨系统旧流程自动恢复；旧会话恢复仍需单独验证，不能宣称聊天状态已经全面迁移。

## 当前安全策略

`deploy/ubuntu/start-api.ts`作为生产启动入口，限本机目标库并保持收件开启、发信关闭。禁用发送、重试、日历同步、重连邮箱、批量历史回填和自动同步入口；SMTP服务实例也拒绝提交。普通用户仍走原鉴权与邮箱权限检查，不提供开发登录捷径。

邮件入库的AsyncLocalStorage上下文暂停自动分类和询盘分析触发，不影响用户主动抽取客户信息。`AGENT_BACKGROUND_TASKS_ENABLED=false`在Agent调度入口暂停取任务、退休任务和执行历史队列；已存任务保留。该变量在`.env.example`及`docs/environment.md`有记录，缺省保留原启用行为。后台队列启用须另行确认，不能为了部署偷偷重放历史任务。

本轮未发信、未提交模型提示词、未回填历史邮件。目标收件实际操作与模型生成还需登录后验收，不以匿名鉴权检查替代业务验收。

## 已通过的检查

- 锁文件安装、Prisma生成、Next/eve/API三项Linux生产构建。
- Agent调度策略及桥鉴权14个测试通过、0失败。
- 四个服务active且enabled；Postgres专用回环端口、内部API/App/Agent回环监听、Caddy仅LAN地址监听。
- API健康200、Agent健康200、LAN登录页200、Auth会话接口200、登录选项接口200。
- 从Windows使用指定CA验证HTTPS身份，未全局关闭TLS校验。
- 未登录收件请求401；发送三路403；正确桥密钥加空客户文本400。已有模型可解析为`deepseek/deepseek-v4-flash`，但未计作真实生成成功。

## 用户接入与切换

Windows公有CA文件：`F:/AIcrm/.scratch/ubuntu-deploy/aicrm-lan-root.crt`。它不是私钥。用户可自行在Windows终端信任当前用户证书库：

```powershell
certutil -user -addstore Root "F:\AIcrm\.scratch\ubuntu-deploy\aicrm-lan-root.crt"
```

浏览器重新打开后访问`https://192.168.0.111:3200`，使用`eric@ingcho.com`及原密码。其他设备也需单独信任该CA，尚未配置Tailscale远程入口。

迁移期间暂停修改。用户确认Ubuntu登录、业务数据和必要功能后，停止经过PID与命令行核对的Windows旧实例，或将其转为只读，避免两边同时写入。当前Windows服务仍保留，不能把两个数据库的数据自动合并。最终切换前需再次检查源库是否有新变更。

## 运维与剩余工作

```bash
sudo systemctl status aicrm-proxy aicrm-app aicrm-api aicrm-agent
sudo journalctl -u aicrm-api -n 50 --no-pager
sudo docker exec aicrm-postgres pg_isready -U postgres
```

构建日志为`/opt/aicrm/logs/{install,db-generate,app-build,agent-build,api-build}.log`；本机迁移比对为`.scratch/ubuntu-deploy/data-comparison.json`。`.scratch/ubuntu-deploy/private-state.json`含部署数据库凭据，禁止提交、打印或分享。

待办：用户登录/证书验收、唯一主入口切换、真实收件验收、主动AI操作验收、旧Agent历史会话恢复评估、定时备份与恢复演练、Tailscale访问策略验证。未经这些检查，不宣称全量生产就绪。

## 邮件导航前端更新

用户确认实际访问的是Ubuntu的`https://192.168.0.111:3200/ingcho/mail`，不是Windows localhost。已将四个邮件工具入口移入顶部导航的改动部署至该入口，包括`app-header.tsx`、新`app-header-actions.tsx`、`mailbox.tsx`与共享`globals.css`的显式源码扫描配置；没有执行数据库迁移、覆盖业务数据、更改邮箱配置或重启API/Agent。

原源文件与完整`.next`保存于`/opt/aicrm/backups/mail-header-20261005/`。仅前端短暂维护停止，Linux生产构建成功后重启，失败处理预设为恢复源码及旧构建。新构建ID为`o36HhrmizWNszxrgk3jW6`，生产JS中已确认包含顶部导航插槽。四服务active，LAN登录页200，未登录邮件页307跳转登录，API及Agent健康200。真正登录后的显示仍请用户刷新该Ubuntu地址确认，不以匿名请求替代登录验收。

### 邮件筛选下拉菜单

后续按用户要求将列表区剩余四组筛选（邮箱范围、阅读状态、客户关联、邮件类型）与关联客户操作收进顶部「筛选」下拉菜单，列表区只保留搜索/刷新。新组件`mail-filters.tsx`使用共享DropdownMenu的RadioGroup/RadioItem，保留URL状态、范围切换清理选中项和原关联回调；非默认筛选数量显示在入口上。

已部署到同一Ubuntu入口，构建ID为`8ni6xQ8HMijqWvb7gxXxP`。此次仅更新`mailbox.tsx`、新`mail-filters.tsx`及`i18n-core.ts`，旧源与构建保留在`/opt/aicrm/backups/mail-filters-20261005/`，构建日志`/opt/aicrm/logs/mail-filters-build.log`。四服务active、登录页200、发信限制403；生产JS含筛选菜单，列表源码已无原ToggleGroup。未迁移数据库或调整API/Agent。

本地类型检查、109单元测试、Biome通过；独立组件浏览器fixture在1280/390宽测试4组13项、回调、勾选状态、关联入口、弹层边界均无失败。该fixture没有发信/数据库请求，不替代用户已登录页面的视觉确认。
