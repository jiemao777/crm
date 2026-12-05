# UI-B 质量收尾第 1 批（2026-10-17）

> 当前状态见 [r4 离线修复与最终验收](ui-b-agent-offline-2026-10-17.md)：用户已授权修复，第 3 步完成，本机运行 `lFFfczAgT06q8yOEeJ1fo`，330 单元及实际控制台门槛通过，Agent 仍停止。后续 [R2 原始阻塞](ui-b-runtime-2026-10-17.md) 和下方“未切换／r8”均为各自历史，不代表当前仍待确认或未完成。Ubuntu UI-B 尚未发布。

执行 [固定计划](execution-state-2026-10-17.md) 第 3 步。第 1、2 步已完成。本批完成源码修复、独立构建和隔离页面验收，**第 3 步仍进行中**：本机原预览未切换，配置 r9／实际 r8 和临时运行回执缺失仍待收清。不进入发布准备或 Pangoo 导入。

## 1. 源码与测试

| 项目 | 本批结果 |
| --- | --- |
| 工具说明历史失败 | `agent-transcript.spec.ts` 26 项通过、0 失败、144 断言；`create_customer_segment` 已有说明，不重复修改 |
| 邮件目录重复 CRM | 复现简体、繁体、英文的 `CRM CRM`。翻译本身已有前缀，原函数又添加一次 |
| 最小修复 | 将原目录标签函数提取为 `apps/app/lib/mail-folder-label.ts`，移除回收站／归档的额外前缀；邮箱组件复用它，不改目录身份、权限、查询或邮件状态 |
| 新回归测试 | `apps/app/test/mail-folder-label.spec.ts`，5 项通过、20 断言，覆盖三语标签、既有目录别名、原生种类及业务目录原文 |
| 红绿记录 | 保持原行为时 2 pass／3 fail；修复后 5 pass／0 fail |
| 前端全部单元 | 63 文件、317 pass、0 fail、10,507 断言；包含工具说明和新增目录测试，不重复相加 |
| 前端类型检查 | 构建前后两次 `tsc --noEmit --incremental false` 均退出 0 |

单元测试进程数据库强制指向 `127.0.0.1:1`，四项发信／后台开关关闭。不是全仓库测试、真实邮件集成或 Agent 外部验收。第 2 步另有 10 个 API 单元文件的 32 项通过，见 [七类对账](local-directed-reconciliation-2026-10-17.md)。

相对第 1 步的 2,311 文件快照，既有文件仅 `apps/app/app/(app)/[slug]/mail/mailbox.tsx` 改变，另新增上述 helper／测试两文件。构建自动改写的 `next-env.d.ts` 已恢复，SHA256 与第 1 步一致。未修改 API、Agent、共享 UI 或根 `.env`。

## 2. 两份构建不是同一个运行版本

| 用途 | 目录／BUILD_ID | 状态 |
| --- | --- | --- |
| 隔离 QA | `.next-quality-qa-20261017-r1`／`Q6bIl-JDmydX0EGkFBYCv` | API 指向 3012；3320 实际登录页已核对 BUILD_ID，完成下述验收后停止 |
| 本机候选 | `.next-quality-local-20261017-r1`／`RUcxblDAnWVEGWGOKfQME` | API 指向 `http://localhost:3001`；构建通过，但未选择、未启动、未做该构建的实际预览验收 |
| 本机现有预览 | 3200 仍返回 r8／`epN9EYyHUo-tnrheE54OM` | 未覆盖、重启或切换；不能说本批修复已在原预览可见 |
| Ubuntu 两套 | 第 1 步核验的 `verified-20261015-r1` | 本批未重新访问或发布，不复用第 1 步健康次数冒充新检查 |

两份新构建各冻结 **802 个选定源码／配置文件**，清单及 SHA256 完全相同，构建前后无变化。该清单不是完整发布包，也不包含全部后端及运维文件。本机候选构建的数据库地址同样指向不可连接的端口 1，未用真实数据完成静态生成。

隔离 QA 的页面证据对应 QA BUILD_ID，不是本机候选的同字节运行验收；二者的后端地址和环境不同。正式候选切换和发布仍各有自己的门槛。

## 3. 隔离页面与交互

独立数据库 `crm_quality_20261017_33a1ac40e7be4edbbb9ec6a11ded738b`，端口 55441；仅从本机工作副本导出 schema，不复制业务记录。合成客户 42、联系人 42，其中 6 个公海客户；两个合成用户，一个无凭据邮箱占位，地址均为 `example.invalid`。邮箱主机为 loopback／端口 1，无真实账户密码或 OAuth。API 启动时直接断言四开关关闭。

浏览器使用自建 bsk Agent Window，session `vyyo`，未借用户标签。最终使用 `quality.localhost:3320/quality-test`、独立 Cookie 命名空间 `crm-quality-20261017`，语言偏好仅写 `/quality-test` 路径。未读取登录 Cookie 或令牌。

- 最终页面回归 **27 场景、147 项通过**。15 个桌面路由：工作台、邮件、客户、公海、建档建议、查重、客户设置、任务、导出、联系人、询盘、产品、设置、邮件设置、成员设置。
- 另有客户／联系人合成详情、三语客户及邮件页面、1024／390 宽度的客户及邮件页面。每个场景保留控件树、状态 JSON 和 PNG。
- 桌面为 1408×800；实际测得顶部 56px、主菜单 72px、系统字体 14px。客户列表表头 50px、20 条可见数据行各 40px。三语标题及邮件归档／回收站的单个 CRM 前缀均确认。
- 上述场景无文档级横向溢出，无框架错误页面。表格内部横向滚动不当作页面溢出。
- 另有 **6 项交互检查通过**：筛选弹层、快捷新建菜单、打开但不保存联系人表单、全局搜索合成客户，以及交互区间控制台读取完整／无应用错误。
- 控制台完整结论仅限交互区间的 16 条记录。此前页面回归末尾的 console／network 各 200 条快照均有截断，不能证明全部页面零控制台错误、完整网络覆盖或所有 HTTP／业务码成功。network 中有无 URL 的 `ERR_ABORTED`，不据此立服务端故障。
- Chrome 自带扩展仍在运行，截图中的扩展浮层和扩展日志不属于产品；未修改 Chrome 偏好。

未保存表单、筛选配置或业务记录，未发送邮件、绑定邮箱、调用真实 AI 或访问原站。本批页面验收不替代第二角色权限、真实邮件正文和完整数据状态矩阵。

## 4. 调试失败与既有差异

失败回执保留，不用最终成功覆盖：

1. 首次公海为空，是合成夹具只置 `ownerId=null`、未置 `poolState=PUBLIC`。修正拥有库中的 6 条夹具，未改产品逻辑。
2. 第二轮脚本错误地把客户列表的 50／40 规格套给联系人。现行联系人实测为表头 44px、行 41px；客户专用门槛保留，联系人检查其有数据、外框及无溢出。不声称所有表格已统一 50／40。
3. 第三轮语言切换失败，是在 `127.0.0.1` 同名不同路径偏好 Cookie 与原浏览器偏好并存。改用独立 `quality.localhost` 后，完整重跑三语及其余场景通过；未改产品翻译，也未覆盖原预览的根路径偏好。
4. 交互脚本的 header fill 返回 `fill_focus_lost`，但实际已打开搜索并输入。按新观察确认结果，不重复提交；随后发现查询选中了常驻隐藏 dialog，改为检查可见 dialog，搜索结果和区间控制台通过。原失败及补验分开保存。

公海工具栏在桌面仍把多个控制纵向展开，表格落到首屏下方。公海表格源码与旧发布包副本一致，`PageShellContent` 的布局函数也一致；本批未重排它，不把“无横向溢出”写成公海布局已完善。该既有布局问题单列，未擅自增加公海页面重设计。工作台完整版、规则客群、高级字段筛选／布局及外部补验仍暂缓。

## 5. 清理与未完成门槛

- 两个本地域名的 QA 登出均 HTTP 200，清除本批路径级语言偏好；仅停止自有 session `vyyo`，返回成功，无失败标签。
- 核对进程身份后仅停止本批 PID 34776／36768，3012／3320 无剩余监听。拥有库删除并查询确认不存在。
- 根 `.env` 哈希保持 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`。现有工作副本、3200 预览、根配置及 Ubuntu 未切换。

下一批仍执行第 3 步：核对现有本机 supervisor 身份及运行前提，收清 r9／r8 与缺失回执；保留旧构建及数据，受控选择并启动源码对应的本机候选，再做实际有数据页面及开关复验。未满足前不标第 3 步完成，不进入发布、导入或启用。

## 6. 证据入口

目录：[execution-20261017-quality-r1](../../.scratch/execution-20261017-quality-r1/)。

- [汇总校验](../../.scratch/execution-20261017-quality-r1/quality-verification.json)、[源码冻结](../../.scratch/execution-20261017-quality-r1/source-freeze.json)、[本机候选冻结](../../.scratch/execution-20261017-quality-r1/local-candidate-source-freeze.json)。
- [全部前端单元日志](../../.scratch/execution-20261017-quality-r1/app-unit-all.log)、[最终类型检查](../../.scratch/execution-20261017-quality-r1/app-typecheck-final.log)。
- [QA 构建回执](../../.scratch/execution-20261017-quality-r1/candidate-build.json)、[本机候选构建回执](../../.scratch/execution-20261017-quality-r1/local-candidate-build.json)。
- [最终页面回归](../../.scratch/execution-20261017-quality-r1/r4-browser-regression.json)、[交互补验](../../.scratch/execution-20261017-quality-r1/interaction-recovery.json)、[完整交互控制台](../../.scratch/execution-20261017-quality-r1/interaction-console-complete.json)。
- [客户详情](../../.scratch/execution-20261017-quality-r1/r4-customer-detail.png)、[繁体邮件](../../.scratch/execution-20261017-quality-r1/r4-lang-zh-hant-mail.png)、[390 客户列表](../../.scratch/execution-20261017-quality-r1/r4-width-390-companies.png)、[公海既有布局](../../.scratch/execution-20261017-quality-r1/r4-desktop-public.png)。
- [浏览器清理](../../.scratch/execution-20261017-quality-r1/browser-cleanup.json)、[停止证明](../../.scratch/execution-20261017-quality-r1/stop-proof.json)、[数据库清理](../../.scratch/execution-20261017-quality-r1/cleanup.json)。
