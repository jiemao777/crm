> 最新运行状态：[Ubuntu 两套正式发布交接](ubuntu-dual-verified-release-2026-10-15.md)。已验收改动现已发布 ingcho 与 pangoo；ingcho 四项开启，pangoo 与 Windows 四项关闭。原站数据未导入，以下“暂不发布/仅本机”等描述属于历史阶段。

# Pangoo 独立环境交接（2026-10-15）

2026-10-15 新范围：保留 ingcho，并已在 Ubuntu 建立独立 Pangoo 环境，两边由现有管理员分别管理。原站数据只导入 pangoo；当前尚未收到导出文件，未执行原站数据导入。ingcho 四项开启；pangoo 在导入阶段四项关闭；Windows 开发环境四项继续关闭。不使用 Git、不访问原站。

## 入口与管理账号

| 项目 | ingcho | pangoo |
| --- | --- | --- |
| 入口 | https://192.168.0.111:3200/ingcho | https://192.168.0.111:3300/pangoo |
| 根目录 | /opt/aicrm/current | /opt/aicrm-pangoo/current |
| 初建版本目录（历史） | /opt/aicrm/releases/closeout-20261015 | /opt/aicrm-pangoo/releases/initial-20261015 |
| 初建前端 BUILD_ID（历史） | PbP0tgaFafHP9XCnrCSym | WM7HgDqH2xElQuij-Lv89 |
| 数据库 | crm_ingcho，127.0.0.1:55450 | crm_pangoo，127.0.0.1:55460 |
| 数据库容器 | aicrm-postgres | aicrm-pangoo-postgres |
| pangoo 独立数据卷 | 不共用 | aicrm-pangoo-postgres-data |
| API / App / Agent 内部端口 | 3001 / 3210 / 2010 | 3301 / 3310 / 2020 |
| 服务单元 | aicrm-{api,app,agent,proxy} | aicrm-pangoo-{api,app,agent,proxy} |
| Cookie 前缀 | crm | crm-pangoo |
| 发信 / 队列 / 邮件自动同步 / 后台 Agent | 全 true | 全 false |

Pangoo 管理员为 dev@localhost，owner 角色；可使用当前 ingcho 管理员的同一邮箱和密码。仅在服务器内部复制已有密码哈希，未读取、打印或写入明文密码，未修改 ingcho 登录信息；两个用户 ID 不同，后续重置密码、停用及成员管理互不自动同步。没有复制其他成员。普通成员公海只读角色 access-public-reader 已建立，沿用此前普通成员可读全部公海的要求；不额外授予编辑或领取权限。

## 隔离方式

- 当前应用仍为每个部署固定一个工作区，不把两个 slug 放入同一数据库充当多租户。代码/依赖为独立副本，@crm/db 等工作区软链接已确认解析至 Pangoo 副本；Node、Bun、LibreOffice、Caddy 可执行文件复用系统安装。
- 每套部署根目录各只有一个 .env，不在包内放 .env。Pangoo 独立生成登录签名、凭据加密、Agent 桥接和内部任务密钥；数据库账号/密码也独立。
- 同一浏览器主机的 Cookie 不按端口分开，新增可选 AUTH_COOKIE_PREFIX。默认 crm 保留 ingcho/开发行为；Pangoo 为 crm-pangoo。API、Next 代理门和登录 cookie 使用同一前缀。命名空间不是数据隔离的替代品，仍依赖各自数据库及独立签名密钥。实现与官方 cookiePrefix 配置一致：[Better Auth cookies](https://better-auth.com/docs/concepts/cookies)。
- Pangoo 附件/导入/导出数据位于 /opt/aicrm-pangoo/data/{customer-documents,mail-imports,customer-exports}；Agent .eve/.workflow-data 指向独立持久目录 /opt/aicrm-pangoo/data/workflows。业务邮箱、邮件、客户、联系人、历史会话及任务均未从 ingcho 复制。
- 仅复用现有模型/研究供应商配置，以 Pangoo 的新凭据密钥重新加密；没有复制邮箱凭据，也没有为验证调用付费模型。后台关闭期间不会自动领取研究任务。
- Pangoo 使用独立 Caddy 进程和配置；没有重启或改写 ingcho 代理。LAN CA 的私有 PKI 复制到 Pangoo 独立目录，仅用于沿用已信任的局域网证书链，证书文件不指向 ingcho 的可变目录。内部 API/数据库/Agent 只绑定回环地址，LAN 只开放新 3300 入口；防火墙原本 inactive，未修改规则。

## 验证

- Pangoo 新库正常执行 168 项迁移。最终用户 1、客户 0、联系人 0、邮件 0、邮箱 0、任务 0、会话 0；临时验收账号和会话清理通过，审计记录保留。
- 真实 API：同一 Cookie header 携带两套所有者会话时，各自仅返回对应工作区；仅发送另一套 Cookie 或把其值改名冒充本套 Cookie，均 401。独立签名、凭据及桥接密钥已核实不同。
- 新环境管理员创建临时成员，并通过真实密码登录接口验证成功；未要求提供或更改现有管理员密码。验证后临时成员及会话均已清理。
- Playwright 独立 Chrome 上下文：两边同时进入各自工作区；Pangoo 客户页为空；退出 ingcho 的自有测试会话后 Pangoo 仍登录；页面运行错误 0。没有操作用户已有浏览器标签页，所有外部浏览器请求均拦截。
- 两入口严格使用已有 LAN 根 CA 验证，登录/会话/SSO 选项均 200，/internal/sync/google 均 403，页面实际 BUILD_ID 匹配。
- 仅重启 Pangoo 自有 PostgreSQL 容器及三个应用，SQL 前置就绪与持久化配置恢复通过；四个 Pangoo 单元均 active/enabled，NRestarts=0。未整机重启，也未为 Pangoo 宣称已经做过整机断电验收。
- 两边六个健康接口持续 65 秒，750 请求、0 失败；ingcho 四个原服务 PID、根 .env 哈希及原 Cookie 源码哈希与建立前一致。
- Cookie/Next 登录门回归 33 项/73 断言通过，API 类型检查与四个改动 TS 文件 Biome 检查通过；Pangoo Agent 和前端生产构建通过。Windows 根 .env 哈希仍为 d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397。

## 原站数据导入的下一步

原始导出文件尚未提供，这是当前新增范围唯一等待项；当前不访问原站、不猜字段、不创建导入数据。

1. 文件到达后先只读盘点文件、记录 SHA-256、统计实体/数量/附件与关联字段；原始文件仅存 Pangoo 的 /opt/aicrm-pangoo/imports，保留原件。
2. 建立原站 ID 到 Pangoo ID、原负责人到本地成员的明确映射，保留日期/时区、重复项与缺失项；无法取得的邮件正文/附件或历史单独列出，不用空记录冒充全量。
3. 在 Pangoo 的独立演练库先导入并核对数量、关联和抽样页面，通过后再导入 crm_pangoo；所有导入脚本必须校验目标库/端口，拒绝 crm_ingcho/55450。
4. 导入、核对期间保持 Pangoo 四项 false，避免历史邮件自动回复或批量研究。正式启用须在数据验收后按用户授权进行，不因 ingcho 已开启而自动开启 Pangoo。

不需要重新提供现有管理员密码、模型密钥或 ingcho 邮箱配置；后续只等用户承诺的导出文件位置，再按实际内容一次列清映射问题。

## 备份、证据和维护

- Pangoo 初始私有备份 /opt/aicrm-pangoo/backups/initial-20261015/pangoo-ready.dump，498505 字节，SHA-256 f0fae224d180ac70eaa0aee86618395a0d744f092360dfb3f0d741f52b6e8cfd；配套 pangoo-root.env.initial 为 0600，整个备份目录 0700，不复制到开发机。更早 pangoo-initial.dump 保留为补公共只读角色前的快照。
- 公共回执本地 .scratch/pangoo-evidence/：copy、database、migration、seed、build-app、build-agent、isolation、restart、final、backup、ready-backup；另有 .scratch/pangoo-browser-result.json、pangoo-lan-result.json、pangoo-cookie-tests.log、pangoo-api-types.log 和空客户页截图。
- 新部署模板在 deploy/ubuntu/pangoo/；AUTH_COOKIE_PREFIX 文档在根 .env.example，API 验证在 apps/api/src/config/env.validation.ts。未把 Cookie 改动发布到或重启 ingcho，现有默认 crm 兼容不变。
- 两套的配置、数据卷、工作流和备份独立维护；升级代码时分别备份和构建，不能 rsync 覆盖根 .env、业务数据目录或 Agent 工作流。
- 如需暂停 Pangoo，停止 aicrm-pangoo-api/app/agent/proxy 即可；不停止 Docker 引擎、不动 ingcho 单元。不要删除 Pangoo 数据卷或导出文件；恢复时先确认数据库健康，再启动 Pangoo 服务。
