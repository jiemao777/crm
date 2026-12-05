# 联系人独立页面隔离验收（2026-10-14）

本轮完成搜索分页、普通资料保存刷新、权限变化与删除关联的隔离验收，修复两个实际缺口。未访问原站、连接供应商或部署；未修改预览业务数据，仅复制本地预览数据库结构到随机拥有的测试库。真实发信、自动同步、后台 Agent 保持关闭。UTC 回执跨到 10 月 15 日，本地任务日期仍为 10 月 14 日。

## 实际缺口及修复

1. **旧上下文可以沿用已撤销的删除权限。** 先获取有删除权限的请求上下文，再撤销该角色的删除授权，实际 ContactsService.delete 仍成功并产生屏蔽联系人记录。失败回执为 `.scratch/contacts-independent-stale-delete-red-20261014-result.json`，日志明确显示期望拒绝却成功。删除事务现在重新检查工作区成员、账号停用状态及当前记录删除权限，检查发生在删除任务、事件、联系人和写入屏蔽记录之前。已有请求上下文范围继续生效，没有新增或修改权限规则。
2. **读取被拒后仍展示旧联系人资料。** 页面先读取联系人，再让模拟接口返回 403；列表、详情标题、侧栏仍使用 React Query 保留的数据。失败回执为 `.scratch/contacts-independent-browser-cache-red-result.json`。列表与详情在 query.isError 或当前读取权限不允许时停止展示缓存资料，列表显示错误与重试，详情补上重试入口；恢复权限后可继续读取同一个选中联系人。没有删除查询缓存，也不清空用户输入的搜索条件。另用仅失效access查询、完全不重新请求contacts的模式复现旧资料仍显示，回执为 `.scratch/contacts-independent-browser-grants-red-result.json`；修复后权限轮询结果更新即可隐藏资料。重试同时重新读取权限与资料。

生产改动仅三处：`apps/api/src/contacts/contacts.service.ts`、`apps/app/app/(app)/[slug]/contacts/contacts-table.tsx`、`apps/app/components/crm/record-sheet/contact-sheet.tsx`。无数据库迁移。修复在源码，当前预览仍是旧构建，未发布这些改动。

## 验收证据

| 场景 | 验证方式与结果 |
| --- | --- |
| 昵称关键词大小写、邮箱搜索、无结果与负责人隔离 | 真实 SQL/ContactsService，27 条拥有联系人和 1 条他人联系人；他人记录及其 facet 不泄露 |
| 分页、末页及越界页 | SQL 每页 10 条：10/10/7/0，总数稳定，27 个 ID 不重复不遗漏；页面每页 25 条，第二页显示最后两条 |
| 搜索从第二页返回首页 | 实际 ContactsTable/ListSearch/nuqs，筛选后只显示匹配记录，URL 页码重置 |
| 普通字段保存与刷新 | SQL 保存 title/phone/notes 后独立请求及数据库读回；浏览器实际 ContactSheet 保存 title，列表刷新，全页面重载后保持 |
| 写权限撤销、旧更新上下文、恢复权限 | SQL 拒绝更新及删除；页面编辑按钮禁用，恢复权限后可继续读取 |
| 读取权限撤销 | 仅刷新access查询、不重新请求contacts时已隐藏旧资料；SQL 新请求拒绝；浏览器模拟 403 后列表行、详情个人资料、侧栏及动作不再展示旧数据；搜索条件保留 |
| 删除权限撤销及账号停用后的旧删除请求 | 真实 SQL 重新核验，联系人保留，拒绝删除不新增屏蔽记录；他人联系人同样不能删除 |
| 取消删除、服务端拒绝删除 | 页面取消不产生删除；模拟服务端拒绝后联系人与详情导航保持 |
| 删除后的关联清理 | SQL 清理 DealContact、联系人 Activity、ContactFact/Brief、AgentTask/Event/Conversation，客户主联系人指针设空 |
| 删除后的业务记录保留 | SQL 保留公司、询盘、邮件会话及正文、日历事件及参会人；相应 contactId 设空；已有客户历史快照保留原 contactId |
| 删除后的重摄取屏蔽与页面恢复 | SQL 生成规范化邮箱屏蔽记录，列表不再命中，byId 拒绝；页面成功删除关闭详情、刷新过滤列表，刷新不重开；旧选中详情 URL 显示记录不存在，无旧资料 |

最终 SQL：`apps/api/test/contacts-independent.integration.spec.ts`，**6 pass / 0 fail / 48 断言**。回执 `.scratch/contacts-independent-final-20261014-result.json`，schemaDiff.exitCode=0、testPassed=true、cleanupVerified=true。

相关回归：`customer-recycle-service.integration.spec.ts`，**1 pass / 0 fail / 279 断言**；回执 `.scratch/contacts-independent-recycle-regression-20261014-result.json`，结构一致、拥有库删除已核实。API/App 类型检查退出码均 0，7 个改动文件 Biome 检查通过。补权限轮询单独变化场景后，前端类型检查与7文件Biome重查通过；SQL/API未再改变。

浏览器：**11 个场景通过**，`.scratch/contacts-independent-browser-final-r2-result.json`。执行于临时 `http://127.0.0.1:5634/`，1400×1000，当前已关闭。无框架异常；403 对应撤权及拒绝删除，404 对应删除后查询和旧链接，均为预期测试响应。

## 页面验证边界

本轮使用 `apps/app/test/contacts-independent.browser.tsx` 及 `contacts-independent.browser-server.ts`，运行真实 ContactsTable、ContactSheet、InlineField、RecordActions、DetailSheet、缓存失效及 nuqs 导航。接口与存储在内存中模拟，Next 的 useParams/usePathname/Link 由测试适配器提供，AgentPanel 替换为关闭占位；没有启动真实 Agent 或写信。

真实 SQL 服务验证与组件浏览器验证分开完成，不冒充浏览器经真实登录/Next 服务连数据库的一条端到端验收。`/contacts/[contactId]` 的服务端重定向本轮只核对代码，旧选中详情 URL 的渲染已测；真实登录、移动视口、完整 Agent 事实接受/拒绝和真实研究仍未覆盖。不重复开发或重跑既有昵称专项验收。

浏览器插件初始化失败：`failed to write kernel assets: 系统找不到指定的路径。 (os error 3)`。按照本轮隔离验收范围，改用已安装的 Playwright 和 Chromium，没有安装依赖、使用用户浏览器会话或访问预览/原站。浏览器请求仅允许临时服务同源。截图 `.scratch/contacts-independent-saved.png`、`contacts-independent-revoked.png` 与 `contacts-independent-final-r2.png` 是组件测试界面，未加载完整 Next 样式，不作为预览视觉验收。

## 清理与交接

共 8 份本轮拥有数据库回执（含夹具失败、失败复现与最终回归），cleanupVerified 全部为 true，随机数据库及对应结构 dump 已删除；55441 服务保留。浏览器上下文在 finally 中关闭，测试服务通过拥有 token 的 shutdown 清空 26 条剩余内存样本并退出，5634 端口已核实关闭，见 `.scratch/contacts-independent-browser-cleanup-r2.json`。前几次测试服务也逐次关闭，没有使用广泛进程终止。3 条无主联系人及旧 Agent 任务未触碰。

前几次失败包括夹具必填字段遗漏、模拟环境缺少 process.env、未包裹 Dialog 及测试定位器绑定旧 input value，均修正测试夹具，不计为生产缺口。正式失败复现和修复后的通过回执分别保留。

可复现命令：

```powershell
node .scratch/run-owned-spec.mjs test/contacts-independent.integration.spec.ts contacts-independent-repeat
```

浏览器重跑需先从 `apps/app` 启动 `bun test/contacts-independent.browser-server.ts`，将启动输出写到 `.scratch/contacts-independent-browser-server.log`，再运行 `.scratch/verify-contacts-independent-browser.mjs`；完成后调用该次服务的 `/shutdown` 并核实端口关闭。不要使用已经关闭的旧端口/token，不连接原站或预览业务库造样本。

本轮要求的联系人独立流程已隔离验收；C03 模块主状态保留“未验收”，剩余是联系人 enrich/decideFact 与 Agent 边界、完整登录/服务端页面链等范围，不能把这次有限场景验收写成全模块关闭。全项目 14/1/10/6、客户邮件 1/19/9 不变。下一项建议 SSO 本地成功注册/删除与失败恢复，不开启真实 IdP 联调。

本轮交付见[逐场景清单](project-four-module-scenario-acceptance-2026-10-14.md)、[全项目盘点](project-acceptance-inventory-2026-10-14.md)与[当前交接](codex-handoff-current-2026-10-14.md)。
