# 本地服务监督

## Windows Pangoo 3300 工作区

从 2026-11-25 起，`http://localhost:3300/pangoo` 通过 3301 使用当前仓库的 API。`.scratch/pangoo-local-runtime/settings.json` 的 `database` 指定数据库和配套的 API 入口。

| database | API |
| --- | --- |
| `crm_pangoo_3300_current_20261125` | `pangoo-current-api.ts`，读取 `apps/api/src` |
| `crm_ingcho_preview_pangoo_20261021` | `pangoo-api.ts`，读取旧版发布包 |

新版数据库是预览停止写入后建立的完整 PostgreSQL 副本，已执行 230 项仓库迁移。账号、会话、cookie 配置和附件目录沿用原预览。运行 `node tools/local-runtime/pangoo-local.mjs status` 查看当前库和记录数。通过 3301 的 `/health` 确认 API 与数据库都已就绪。

Pangoo 启动时会自动创建 `PDF_TOOL_STORAGE_DIR` 指向的 `.scratch/pangoo-local-runtime/pdf-tools`，用于存放工具箱文件。文件默认保留 30 天。

在仓库根目录运行 `bun run --filter=agent layout:models` 下载 PDF 版面检测模型，Pangoo Agent 启动时通过 `PDF_LAYOUT_MODEL_DIR` 读取 `apps/agent/.models/`。

本机 Pangoo 的迁移前数据库备份存放在 `D:\AIcrm-backups\pangoo\`，文件名包含数据库名和备份时间。

PDF 就地改字部署时，在发布目录运行 `node tools/pdf-editor-fonts.mjs`。默认目录为 `.scratch/pangoo-local-runtime/fonts/`，启动器会为 API 设置中文宋体、黑体及 Tinos、Arimo 的路径。新字体缺失时沿用基础黑体。版本、哈希、许可及环境变量见[字体部署说明](../../deploy/ubuntu/pdf-editor-fonts.md)。

PDF 编辑器通过 `PDF_EDITOR_CJK_FONT_PATH` 加载本机字体。部署时将 `NotoSansSC[wght].ttf` 放入 `.scratch/pangoo-local-runtime/fonts/`。该字体来自 [Google Fonts 的 Noto Sans SC 目录](https://github.com/google/fonts/tree/main/ofl/notosanssc)，采用 SIL Open Font License 1.1。本机部署使用的文件为 17,772,300 字节，SHA-256 为 `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da`。

回退时先运行 `tools/local-runtime/stop-pangoo.ps1`。旧库保留切换时的数据；若切换后已经录入业务，先备份当前库，核对并迁回需要保留的新增或修改记录。随后仅把上述配置的 `database` 改为旧库，再运行 `tools/local-runtime/start-pangoo.ps1`。切换核对记录位于 `.scratch/pangoo-3300-api-cutover-20261125/`。

`local-service-supervisor.mjs` 提供已有本地启动器使用的进程监督函数，不读取环境文件、不连接数据库，也不启动 Docker。

异常退出后按退避间隔重新启动，日志追加写入。调用方应等待 `stop()`：Windows 结束该服务的进程树，其他系统向该服务创建的进程组发送 SIGTERM。重复停止不会重新启动服务。

验证命令：

```sh
node --test tools/local-runtime/local-service-supervisor.spec.mjs
```

测试启动隔离的 Node 进程，验证异常重启、日志保留、取消重启以及子进程清理。2026-10-10 在 Windows 上两个测试通过；其他系统尚未实测。

本机 `.scratch/start-ingcho-local.mjs` 已引用此模块。该启动器及其本机账户配置仍属于未提交的运行资料，此模块单独存在不代表业务服务恢复。

## CRM 助手一键回归

本机 Ingcho 的网页、API 和 Agent 启动后，在项目根目录运行以下命令。

```sh
bun run test:crm-assistant
```

首次安装依赖时运行 `bun install --frozen-lockfile`。回归使用独立的无头 Chrome 和现有的本机开发登录。脚本核验 Ingcho 工作副本、已配置的 OpenCode Go 和后台 AI 开关。测试账号需要可以打开发送确认的邮箱。脚本从本人负责或未分配的私海客户中选取一条没有活动、来信、简介、主联系人和有效收件地址的记录，使用合成来信与沟通正文。若另有符合条件且有地址的客户，仅打开其邮件创作预览核对预选地址。

固定用例先检查回复缺段、跟进空稿、建议缺少依据和产品规格。随后在网页打开八个入口，重点核对以下路径。

- 辅助回复从客户详情和邮件分别打开。补充说明留空，核对数量、产品、纸箱尺寸、报价和交期，再把手动编辑的正文带到发送前确认。从客户详情打开时取最近一封可读来信。
- 写跟进从两个入口生成。补充说明留空，分别核对已确认事实、后续待办、待确认事项，以及保存确认页的客户和适用的参考邮件。没有可读沟通时提示，调用数不增加。
- 沟通建议逐条核对引用与来源。客户详情覆盖仅有资料、有沟通记录两种情况，并检查未定单价与交期。缺少可用资料时的提示和零调用另有固定用例。
- 邮件创作检查主题、正文、收件人和手动编辑。客户详情以合成沟通记录核对数量与产品，缺少邮箱时提示选择。邮件入口核对编辑稿能带入发送确认。
- 沟通润色核对原意和复制结果。AI 新建客户检查 750 mL、尺寸、型号及手动修改后的保留。智能配置止于应用确认。AI 使用效果的分项次数和 Token 汇总与实际调用记录核对。
- AI 新建客户还分别识别两封展会询盘。客户写明在展会上找到供应商时，「客户来源」自动选中「展会」；仅为参展采购杯子时，该字段留空。两次均检查表单后取消。

浏览器拦截前台同步、发送、业务保存及应用配置请求。回归结束后清理合成来信、临时邮件沟通记录和邮件编辑器生成的草稿，核对客户、联系人、编号、跟进、发信、发送队列和设置的前后快照。真实模型调用保留在使用统计中。任一检查失败，命令以非零状态退出。

# 独立页面验收环境

`owned-verification.mjs` 为页面验收提供一套与预览完全分开的应用和 API。它从工作库只复制表结构到另一台本机 Postgres，建一个可登录的所有者账号，再按需要运行场景种子。预览的数据库、构建和服务都不会被触碰。

## 配置

| 变量 | 作用 |
| --- | --- |
| `DATABASE_URL` | 表结构来源，默认读根目录 `.env`，必须是本机 |
| `OWNED_PG_PORT` | 必填，存放临时库的另一台本机 Postgres 端口，不能与来源相同 |
| `OWNED_PG_HOST` | 可选，默认与来源相同 |
| `OWNED_PG_BIN` | 可选，`pg_dump`/`psql` 所在目录；不设则用 PATH |
| `OWNED_APP_PORT` / `OWNED_API_PORT` | 可选，默认 3300 / 3301 |
| `BUN_PATH` / `BSK_PATH` | 可选，bun 与浏览器工具路径；不设则用 PATH |
| `OWNED_STATE_DIR` | 可选，状态与日志目录，默认 `.scratch/owned-verification` |

## 用法

```sh
node tools/local-runtime/owned-verification.mjs build
node tools/local-runtime/owned-verification.mjs create c14 --seed path/to/seed.mjs
node tools/local-runtime/owned-verification.mjs start c14
node tools/local-runtime/owned-verification.mjs fill c14 <bsk会话> <@邮箱ref> email
node tools/local-runtime/owned-verification.mjs fill c14 <bsk会话> <@密码ref> password
node tools/local-runtime/owned-verification.mjs url c14
node tools/local-runtime/owned-verification.mjs stop
node tools/local-runtime/owned-verification.mjs cleanup c14
```

- `build` 构建到 `apps/app/.next-owned-verification`，API 地址固定写入构建；改了 `OWNED_API_PORT` 要重建。
- `create` 生成 `crm_owned_<名称>_<随机>`，内含已完成引导的工作区、Tavily 无密钥研究设置和一个所有者账号。`--seed` 模块默认导出 `async ({ query, state, hashPassword }) => extra`，与基础数据在同一事务内执行，返回值并入状态文件，供后续脚本读取。示例见 `owned-seed-public-customer.mjs`。
- `fill` 把账号或密码直接填入浏览器表单，不在输出中打印凭据。
- `url` 输出临时库连接串，供场景脚本修改权限、设置等。
- `cleanup` 只删除本工具创建且有状态记录的库，并核实已删除；服务运行中会拒绝。

API 入口 `owned-api.ts` 只接受 `crm_owned_` 库，要求 `NODE_ENV=test`，关闭发信、同步和 Agent 后台任务，并拦截发送、同步和 cron 接口。Agent 不启动。

2026-10-14 在 Windows 上冒烟验证：构建、带种子创建、重复创建与非法名称拒绝、同端口拒绝、缺失种子拒绝、启动、浏览器填表登录并打开种子公海客户、运行中拒绝清理、停止、清理并核实无残留库。

## Ubuntu 数据库启动前置检查

`node tools/local-runtime/wait-for-database.mjs` 使用服务环境中的根 `DATABASE_URL` 和已有 pg 驱动执行只读 `SELECT 1`，数据库尚在恢复时重试；默认最多 600 秒、间隔 2 秒，支持 `--timeout-ms` / `--interval-ms`。凭据或数据库不存在立即失败，日志不打印 URL、密码或原始异常正文。独立命令行可从项目根以 Node `--env-file=.env` 加载配置，仍只使用根 `.env`。

Ubuntu 的 API/App/Agent systemd 单元通过 `20-database-ready.conf` 加入 ExecStartPre，TimeoutStartSec=660，主进程只有在数据库真实可查询后才启动。Docker 启动或端口开放不足以表示 PostgreSQL 恢复完成。只读探针不迁移、不写入业务记录。测试文件 `wait-for-database.spec.mjs` 必须在 55441 的随机拥有库中执行，不能直接使用预览或日常数据库；覆盖 TCP 已通但返回 57P03、恢复后真实 SQL、超时及凭据错误。
