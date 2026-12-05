> 最新运行状态：[Ubuntu 两套正式发布交接](ubuntu-dual-verified-release-2026-10-15.md)。已验收改动现已发布 ingcho 与 pangoo；ingcho 四项开启，pangoo 与 Windows 四项关闭。原站数据未导入，以下“暂不发布/仅本机”等描述属于历史阶段。

# 总验收矩阵与当前版本恢复演练交接（2026-10-15）

两项工作已完成：总验收矩阵与文档当前口径收口；当前版本在独立 Windows 本机环境恢复、构建、数据库还原、页面验收和服务重启复核。没有发布或操作 Ubuntu，没有使用 Git，没有访问原站。现有本机预览没有切换构建或重启。

## 文档收口

[总验收矩阵](okki-acceptance-matrix-2026-10-12.md) 现在先列历史 40 个客户/邮件编号的当前归位，再列 G1/G2/G5、UI-A 与五页中文对账；旧矩阵和原始日志完整保留在历史区。没有把旧“14 待验收”“32 未闭合”等计数当作当前故障数量。

矩阵明确区分本期本地已验、外部或原站证据暂缓、既定不实现、不适用和范围外。例如 M16 收件人身份限制仍按此前决定不实现，不能写成已验功能。自定义字段 S3b/S4 和 UI-A 只在本机验收，不能记成 Ubuntu 已发布。剩余清单、环境文档、现状索引和交接入口已指向当前记录。

当前范围有证据支持的待修功能为 0，不作全站无缺陷声明。剩余交付仍是 Ubuntu 发布与 Pangoo 原站数据迁移；前者按用户要求不执行，后者等待导出文件。Pangoo 整机冷启动专项没有独立回执，本轮服务重启不替代该项。

## 恢复来源与实际边界

原 `.scratch/fields-release-snapshot/` 保存了 1379 个已验收产品源码文件及 SHA256，但不足以单独重建运行环境：缺少部分包清单、TypeScript/PostCSS 配置、前端入口代理、静态资源、迁移文件和 Agent instructions 等支持文件。本轮没有掩盖该不足，补齐文件分别记录为 `current-workspace-supplement`。

完整当前源码恢复包位于 `.scratch/restore-rehearsal-20261015/recovery-package/`，清单 `recovery-package-manifest.json`：1379 个原快照文件 + 220 个支持文件，共 1599 文件，均按哈希复制并复核。支持文件包含 eve 本地恢复补丁脚本，清单保留主要依赖版本及 package.json 哈希。原快照不覆盖、不过期替换。

本轮复用本机现有第三方依赖，没有安装或下载新依赖。21 个工作区依赖链接指向恢复副本；API/App/Agent 的 `@crm/db`、`@crm/env` 实际解析路径均核验位于恢复目录，不能偷用开发中的工作区源码。恢复包不包含根 `.env`、业务数据、供应商凭据或依赖二进制。因此这次证明的是“同机、现有依赖条件下的源码与合成数据库恢复”，不是新电脑裸机重装、Ubuntu 灾备或原站迁移。

恢复前端使用相同 Next 16.2.12 的 webpack 构建路径，独立 BUILD_ID `Z1Vl95DUySlEJzmNqEnTO`；原本机预览仍为 `.next-fields-transfer-r2-20261015` / `xCHN2NNDDFd6ge4l0bu0J`。重新构建生成新 BUILD_ID，不要求与原构建二进制逐字节相同。唯一预期的源码派生变更是 Next 自动重写 `next-env.d.ts` 中的类型目录，1598 个演练文件均逐项核验，其他源码无变化；最终恢复包另含补丁脚本共 1599 文件。

## 独立环境与恢复验证

- 源码/构建目录：`.scratch/restore-rehearsal-20261015/workspace/`；API 3014、App 3324、Agent 2024，均只监听 127.0.0.1。
- 数据库：55441 随机拥有库 `crm_restore_test_e54947085b0f40c2878b54d3a7e0db57`。只读现有 55440 的 schema，不复制业务数据；用恢复副本代码建立合成客户/联系人/字段/邮件样本，随后备份、删除并重建该拥有库，再执行真实 pg_restore。
- 数据恢复前后：12 客户、12 联系人、3 个字段定义；文本 `gold, "quoted"`、数字 0、日期 2028-02-29 一致。备份 SHA256 与还原核对见 `database-restore.json`。
- 从恢复副本启动 API，不在 API 启动时重播种。前端和 Agent 都从恢复目录重新构建；Agent 启动其生成的 Node 服务，没有发起会话、模型或研究请求。
- 浏览器验收：客户列表、字段详情、真实 CSV 下载、上传三类型映射并执行导入、繁体和英文页面均通过；新客户字段为 `{tier: silver, seats: 7, renewal: 2028-02-29}`。Playwright 使用自有 Chrome 上下文，Browser 插件不可用；拦截非本机请求，页面错误 0，外部浏览器请求 0。
- 按 PID、父进程、命令行与监听端口核验后，仅停止并重启该独立 API/App/Agent。重启后 13 客户、12 联系人及新字段值一致，页面实际读回新增客户，无需播种；重启前后健康检查各 96 请求，共 192 请求、0 失败。
- 合成库无邮箱账号、发送尝试或发送队列。导入按既有逻辑产生 2 个 Agent 待办，attempts=0，startedAt/outcome 为空；这表示仅创建待办，未执行后台任务，不将“后台关闭”误解为“不能记录待办”。
- 恢复进程四项开关均为 false；真实鉴权 API 返回 sendingEnabled=false、automaticSync=false。恢复环境使用临时随机认证/桥接密钥，没有复制供应商密钥或根环境文件。没有新增产品环境变量。

## 证据索引

证据目录 `.scratch/restore-rehearsal-20261015/`：

| 文件 | 内容 |
| --- | --- |
| `doc-reconcile.json` | 40 个历史矩阵编号归位、旧记录保留 |
| `files.json` | 恢复来源、哈希、工作区和第三方依赖链接 |
| `recovery-package-manifest.json` | 1599 文件的完整源码恢复包清单、依赖版本与边界 |
| `database-restore.json` | 真正删除重建独立库后的 pg_restore 与数据比对 |
| `build-app.log` / `build-agent.log` | 恢复副本的重新构建结果 |
| `browser/result.json` 与 PNG/CSV | 页面与真实导入导出闭环 |
| `browser/after-restart.json` | 服务重启后页面、实际 API 关闭状态及新增客户读回 |
| `before-restart.json` / `after-restart.json` | 源码/依赖指向、数据与健康检查 |
| `restart-stop.json` / `final-stop.json` | 两次独立进程身份与端口清理证明 |
| `cleanup.json` | 删除拥有库、临时密钥和合成数据库备份 |
| `final-proof.json` | 文档链接、恢复结果、原预览未变及最终清理总核验 |

浏览器初轮脚本曾因模糊名称匹配选中 Customer 12 而非 Customer 1，已改为精确文本并复跑；SQL 审计脚本曾遇到 Windows 命令行中文编码问题，改用 ASCII 字段条件；待办检查改为真实租约/执行字段，避免把未执行待办误报为后台执行。失败截图保留，以上最终 JSON 为有效验收结果，未因此修改产品代码。

## 再现与剩余工作

编排器 `.scratch/restore-rehearsal.mjs` 和配套 harness、浏览器、audit、stop、package 脚本保留。复跑必须使用新的证据目录和随机拥有库；现有脚本故意拒绝覆盖 profile 或恢复包。先核验完整清单，重建指向恢复副本的工作区依赖，再生成进程级临时配置；禁止复制或覆盖主仓库 `.env`，禁止连接 Ubuntu 和正式库。清理仅允许目标匹配 `crm_restore_test_<32位十六进制>` 的本机 55441 库，进程必须先校验身份。

原本机预览构建、1379 份产品源码哈希、根 `.env` 哈希和监督器 PID 保持不变；发信、发送队列、自动同步和后台 Agent 四项继续关闭。演练环境已停止，测试库、临时密钥与合成数据库备份已删除；源码恢复包和脱敏回执保留。

现在没有新增必须提供的资料或必须立即决定的事项。Pangoo 仍等原站导出文件；Ubuntu 何时发布、Pangoo 数据映射和验收后启用，以及是否安排整机冷启动专项，留到用户启动对应阶段再确认。所有增强、外部补验、Google/SSO/阿里、公网追踪及新原站取证继续暂缓，旧无主联系人和任务继续保留。
