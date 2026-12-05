# M1/M2开发与验收记录

日期：2026-10-05

状态：M1写信工作台、M2跟进队列的允许范围内本地开发验收完成，#11收尾完成。认证浏览器集成连续两轮各17项通过，每轮含13项浏览器检查；截图与fixture清理已核查。未部署、未迁移业务库、未向真实邮箱发送邮件。真实服务商和生产验收仍需另行授权。

依据：[邮件管理开发计划](./mail-management-development.md)。权限和M0既有验收分别见[权限记录](./mail-privacy-progress-2026-10-04.md)、[可靠性记录](./mail-reliability-progress-2026-10-04.md)。此前缺失的交付记录和失败的浏览器收尾已补齐；完成判断采用本轮新日志、结果和截图，不采用旧结果文件。

## 已实现的范围

M1以`packages/db/src/mail-content.ts`的可编辑文档为真源，派生HTML和纯文本。`packages/ui/src/components/mail-editor.tsx`提供编辑器；草稿、正文图片、签名和模板通过本人鉴权接口保存。发送仍走M0冻结快照与SMTP结果台账，HTML/CID由本地MIME检查验证，不等于实际服务商显示验收。

主要入口：

- `apps/api/src/google/mail-compose.service.ts`：回复、回复全部、选中消息转发、引用和资产复制。
- `apps/api/src/mail-library/`：个人签名、个人模板、显式确认的管理员团队模板、变量预览和资产权限。
- `apps/app/app/(app)/[slug]/mail/compose-dialog.tsx`、`mail-library-dialog.tsx`：写信和库入口。

M2的个人阅读状态与共享处理状态分开保存。`MailPersonalState`记录当前用户对已有消息的已读、星标、CRM回收站与归档；未覆写消息保留旧字段基线，后来同步的消息不会继承先前操作。`MailWork`保存线程负责人、处理状态、稍后日期、跟进日期和版本；`MailWorkEvent`记录人工与邮件事件。历史邮件不自动纳入跟进，不额外创建一份Activity提醒。

- `apps/api/src/mail-work/mail-work.service.ts`：本人/团队可读队列、领取/改派、版本冲突、到期计算、个人基线预览。
- `apps/api/src/mail-work/mail-work-events.ts`：新外部来信、已接受的客户回复、结果变化和延迟回执补处理。状态变化通过线程数据库行锁串行化。
- `apps/api/src/mail/mail-personal-state.ts`：个人状态写入与查询投影，不改全局消息字段或远端邮箱。
- `apps/app/app/(app)/[slug]/mail/mail-work.tsx`：待我处理、等待客户、稍后处理、已完成及负责人/日期编辑入口。

SMTP明确拒绝、部分接受、不确定结果不会自动推进等待客户；向内部转发不算客户回复。较新来信重开处理并解除稍后隐藏，重复、历史和自动回复不覆盖新状态。稍后恢复和跟进到期基于服务端持久日期，不依赖前端倒计时。读取共享不代表处理权限；管理员修改也不能绕过邮件读取权限。

## 本轮修复与补检

1. `mail-center.integration.spec.ts`原断言仍要求批量已读/星标修改全局消息字段。改为检查生产ConversationService返回的本人投影，并保留全局已读字段不变的断言，没有恢复会影响其他人的全局写入。
2. `mail-delivery.integration.spec.ts`冻结普通附件的精确断言补入`contentId: null`，仍检查名称、MIME、大小和原始字节。
3. `mail-workspace.integration.spec.ts`补两项真实隔离Postgres检查：新来信事件与已接受回执并发后最终仍待回复，重复事件不增版本、旧回执不能覆盖后来人工完成；稍后隐藏到期后重新请求队列可恢复显示，处理状态不变。用调整fixture持久时间模拟到期，不实际等待一小时。

新增竞争fixture首次漏填必填recipients，补齐后继续测试；后来因缺少邮箱来源映射导致撤销再共享后改派被拒，补齐合成来源映射后通过。两次是测试夹具错误，不作为产品缺陷归因。没有删除回归用例或放宽邮件权限。

## 实测结果

仅使用`127.0.0.1:55432/crm_mail_privacy_20261004_01`隔离测试库。数据库URL通过进程环境显式传入；没有读取业务库执行迁移、重置或修复。HTTP夹具加载生产Nest AppModule、Better Auth签名会话、tRPC授权和生产服务；SMTP为不出网替身，背景邮箱轮询禁用。

| 检查 | 结果 |
| --- | --- |
| API全量`bun run test` | 334通过，3项可选Next/浏览器检查跳过，0失败，46文件 |
| App `bun run test` | 109通过，0失败，11文件 |
| DB `bun test` | 58通过，0失败，11文件 |
| API/App/UI `bun run check-types` | 全部通过 |
| 队列HTTP/PG专项连续3轮 | 每轮16通过，1项认证浏览器检查跳过，0失败 |
| 显式启用认证浏览器，连续2轮 | 每轮17通过，0跳过，0失败；包含浏览器13项检查 |
| 本轮测试/夹具Biome | 早期3文件及收尾6文件均退出码0；各7条既有警告、1条信息，不是零告警 |
| `git diff --check`与交付文档相对链接 | 全部通过 |

默认API全量中的3项可选检查仍按脚本默认跳过；本轮对M1/M2认证浏览器项另行显式运行并通过，不把跳过计为通过。另两项属于M0既有联合检查，不作本轮重新通过的声明。

队列专项包括：收信纳入后回复接受进入等待、较新来信重开、重复/历史/自动回复不推进、双用户个人状态隔离、并发版本冲突、内部转发不推进、个人回收站不隐藏共享工作、拒绝/部分/未知回执保护、延迟回执恢复、不完整附件显式省略、无权改派和离职负责人回收、个人归档与迟到新信。

M1集成回归包括：富文本派生、格式变更冲突、危险节点和URL拒绝、图片字节及本人资产授权、text/HTML/CID冻结归档、个人模板私有、管理员团队发布确认、变量校验和签名幂等。并未据此宣称中文输入法、实际剪贴板或真实Gmail/Outlook/Zoho显示均已验收。

原始证据位于`C:/Users/Chen/AppData/Local/Temp/aicrm-mail-full-check/`：

- `m2-finish-final-{api,app,db,ui-types}.log`及`m2-finish-{api,app}-types.log`：最终回归与类型检查。
- `m2-finish-browser-final-{1,2}.log`、`m2-finish-browser-result-{1,2}.json`：两轮各17通过、浏览器各13项的新证据。
- `mail-writing-desktop.png`、`mail-writing-queue.png`、`mail-writing-browser.png`：桌面富文本、刷新后的到期队列、390px iframe截图，已实际查看。
- `m2-finish-biome.log`、`m2-finish-diff-check.log`、`m2-finish-cleanup.json`：收尾文件检查与清理核查。
- `m2-close-*`及其他`m2-finish-browser-*.log`：保留前轮断言失败、OOM、解析、CDP与夹具失败记录，不计为通过证据。

已核查隔离库`http-mail-*`测试用户及`workspace-source-*`源线程残留均为0；独立Chrome profile及本轮API/Next/Chrome fixture进程残留均为0。清理了一次超时试验留下的确切测试用户、源线程和隔离库临时onboarding/keyless-provider标记，最终这两个设置为空。没有停止其他业务进程，也没有导航或关闭用户原有页面。

## 认证浏览器验收与阻塞修复

原Webpack路径编译`/[slug]/mail`时因Zone/heap内存不足退出。提高堆预算和限制线程没有完成验收；原仓库外staging的Turbopack又遇到依赖解析问题。共享CDP还曾在`Page.enable`超时。旧12项结果之后有失败日志，未采用它作为本轮完成依据。

收尾保留的验证改动均在测试基础设施：

1. 新增`apps/api/scripts/stage-mail-browser.mjs`，将当前App与packages复制到已忽略的`.scratch/mail-e2e`，不复制.env、依赖目录和构建输出。依赖用junction复用；只在staged配置中指定共同Turbopack解析根，产品`next.config.ts`不变。
2. `mail-next-fixture.ts`使用正常Node/Next dev CLI和Turbopack，堆预算1536MiB、编译线程2，关闭调试源码映射，启动等待有60秒截止时间，日志实时写入。API仍由生产Nest模块提供真实认证HTTP链路，未绕过鉴权。
3. 新增`mail-browser.ts`，以临时profile、随机调试端口启动独立headless Chrome；只控制它自己创建的target，测试结束关闭浏览器并等待profile可删除，不再依赖用户共享CDP。原脚本仍可接既有proxy，正式fixture使用独立浏览器。
4. 浏览器脚本经DOM点击正常React按钮，不直接调用React私有handler。修正旧鼠标定位路径和过期的队列预期：后续新来信已重开事项，故先验证“已完成”为空，再验证“待我处理”包含该来源线程。新增页面重载后的持久到期检查，移除临时toggle调试输出，并保存新截图和带时间的结果。

连续两轮的13项浏览器检查包括：链接签名及本人logo保存、团队模板发布确认、签名只插入一次、中文/列表/表格模板预览应用、撤销重做、草稿重载、实际发件人与收件人审核、取消后保留编辑、明确确认后提交、个人回收站中的共享队列读取、刷新后的跟进到期、CRM个人归档/恢复、390px iframe弹窗边界。SMTP为本地替身，390px iframe不是真实移动设备。

Windows PowerShell复跑入口：

```powershell
cd apps/api
node scripts/stage-mail-browser.mjs
$env:DATABASE_URL = '<隔离测试库URL>'
$env:NODE_ENV = 'test'
$env:MAIL_E2E_BROWSER = '1'
$env:MAIL_E2E_NEXT_DIR = 'F:/AIcrm/.scratch/mail-e2e/apps/app'
bun test test/mail-workspace.integration.spec.ts
```

当前独立Chrome fixture使用本机`C:/Program Files/Google/Chrome/Application/chrome.exe`。没有该程序时可选浏览器检查明确失败；普通单元/集成测试默认不启用它，不影响产品运行。重跑后取消这些测试环境覆盖，再运行默认全量。不得复用3010上的业务API或向业务库导入fixture。

## 迁移、兼容与发布边界

M1/M2已有迁移：`20261004230000_mail_rich_content`、`20261005010000_mail_work_and_personal_state`、`20261005011000_mail_waiting_evidence`、`20261005012000_mail_work_receipt_processing`、`20261005013000_mail_personal_archive`。本轮没有新增迁移；上述模型已在隔离库运行，但没有因此授权生产应用。

发布前须另行确认并执行：备份业务库；只读预览个人状态旧基线与旧发送状态；检查全部API实例兼容富文本/资产与台账；按迁移顺序受控应用并刷新前端；只对明确授权的测试邮箱验证HTML/CID、附件校验和及同步归并。没有授权则不执行。

回滚先关闭新写信/发送入口、保存富文本资产与发送台账；旧API不得重新编辑或发送新格式草稿，不能删除跟进/个人状态表来恢复旧全局操作。原邮箱邮件保留，不做远端标记、移动、删除或历史批量补抓。

本轮范围外仍待验收：真实中文输入法/系统剪贴板成功路径、真实移动设备；明确授权测试邮箱的Gmail/Outlook/Zoho显示与真实服务商收发；生产迁移审计、部署负载及上线验收。认证浏览器本地全链、截图和清理已完成。M3–M5未推进，无Git提交或依赖升级。
