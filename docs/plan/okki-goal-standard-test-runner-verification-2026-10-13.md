# 客户与邮件标准测试入口验收（2026-10-13）

标准 API 测试入口现在先核对运行器拥有库，再允许集成测试；不会仅因根环境的 Postgres 能连通而启动集成测试。历史 `customer-recycle-http.spec.ts` 是集成测试，已修正分类并规范 Windows 路径。客户与邮件单元组最终 510 个测试、69167 项断言通过，0 失败；这些是本地模型与边界验证，不是原站或真实服务联调证据。

本批只改测试入口、共享 guard 和旧夹具，没有改生产业务规则、根 `.env` 或数据库结构；当前报价 PDF 构建的 1356 个生产源文件哈希仍一致，无需重新发布。真实发送、自动同步和后台 Agent 保持关闭，验收计数不变。

## 标准入口

`bun scripts/test-runner.ts [all|unit|integration] [all|customer-mail] [spec]`：

- unit 不探测 Postgres，也不包含历史回收 HTTP 集成套件。
- all 和 integration 要求 127.0.0.1:55441 的随机拥有库、同名 OWNED_TEST_DATABASE，且父运行器发信、同步与后台 Agent 关闭。预览库、保留库、缺少标记均拒绝，CI 同样适用。
- customer-mail 选择客户、邮件及相关协议/工作簿测试；明确排除主营产品、产品制品及通信统计测试族，不代表整个仓库测试结果。
- 可选 spec 必须存在于所选范围和模式；把 HTTP 集成文件传给 unit、传入范围外文件或未知 scope 均在启动测试前拒绝。

原有 package scripts 不变，可直接用 `bun scripts/test-runner.ts unit customer-mail`。集成入口示例由拥有运行器创建、复制空 schema、设置标记后执行：

```powershell
node .scratch/run-owned-spec.mjs test/customer-recycle-http.spec.ts codex-standard-recycle --standard-runner
node .scratch/run-owned-spec.mjs test/mail-compose-seeded.integration.spec.ts codex-standard-compose --standard-runner
```

每次使用新的回执名称。运行器脚本的源 schema、Postgres 客户端路径仍为此本地工作区设置，不是通用安装程序。OWNED_TEST_DATABASE 是运行器提供的测试标记，不应写入预览 `.env`。

## 旧单元测试失败诊断

首次组运行 26 个失败。两套单独复现仍失败，排除了“必须通过拆文件运行才能通过”的解释。主要问题是旧夹具缺判重锁/设置读取、类型规则引用计数、跟进人清理和权限委托，或断言仍按更早的接口结构：

- 普通客户 email 已是支持的历史字段；非法公司历史探针改用只属于联系人的 firstName，保留非法字段在作者查询前拒绝的断言。
- 导出 own 范围现包含跟进人；断言保留私海和权限交集，并覆盖跟进人条件。
- 同名客户后续记录要求联系人且公司信息一致；Excel 测试仍核对原始两行与 Unicode、引号、前导零，并核对当前预览确实拒绝冲突行。
- 公海邮件范围已排除商机邮件；旧单元断言补该边界，没有放宽业务查询。
- 国家筛选同时支持名字与代码；断言覆盖 China、中国、CN 以及 countryCode 条件。
- Zoho SMTP 单元测试在自己的模拟进程中设置发送能力，再恢复原值；nodemailer transport 被替换，只有假数据库与假凭据。根配置和预览发信不变，没有真实 SMTP 投递。
- Windows Glob 返回反斜杠，最初分类比较未命中历史 HTTP 文件；统一斜杠后它不再进入单元组。首次该文件被拥有库 guard 拒绝，未写预览库。

第二次剩 2 个夹具/结构失败，补正后第三次及最终格式化后的完整组均通过。首次失败、第二次结果与独立复现日志均保留在 `.scratch/codex-goal-standard-*`，不把失败记录覆盖成通过。

## 验证与清理

- 163 个客户/邮件单元文件，510 测试、69167 断言通过，0 失败，无集成 HTTP 文件混入。
- 四种标准 CLI 拒绝结果实际检查：预览集成返回 1，unit 指定 HTTP 集成返回 2，未知范围返回 2，父运行器发信开启返回 1。开启标记只用于拒绝检查，没有启动测试或连接供应商。
- 运行器脚本严格类型检查、API 类型检查与 18 个改动文件格式检查通过。
- 标准入口在两个各自独立的随机库实际执行历史回收 HTTP、写信预填集成，均 schema diff=0、清理核验通过。这里只证明两个标准集成入口，不宣称整个 integration 集合通过。
- 生产源哈希 1356 个不变，预览版本不变；最终只读库摘要和临时库检查见 `codex-goal-standard-runner-audit.json`。
- 旧孤立任务的精确 id 搜索扩展到缓存下 JSON、日志、脚本、文本和 HAR 的递归查询，40 个去重 id/实体模式没有匹配。查询遵循 rg 默认忽略与隐藏规则，不证明所有可能位置都没有证据。32 条原任务保留，28 条孤立任务未删。

主回执 `.scratch/codex-goal-standard-runner-result.json` 记录退出码、断言数、正向集成库和生产哈希。原站写结果、真实供应商联调、系统剪贴板等既有门槛仍未解除，目标保持 active。繁体能力范围已询问用户；目前只有 zh/en，不将简体页面作为繁体验收。
