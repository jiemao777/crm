# UI-B 本机候选切换与实际验收阻塞（2026-10-17）

> 历史 R2 记录：本页的阻塞已在用户授权后解决。当前 r4 `.next-quality-local-20261017-r4`／`lFFfczAgT06q8yOEeJ1fo` 已通过本机验收，第 3 步完成，见 [离线修复与最终验收](ui-b-agent-offline-2026-10-17.md)。下方保留当时失败、运行 PID 和请求授权的原始记录，不代表当前仍待确认。Ubuntu 尚未发布。

执行 [固定计划](execution-state-2026-10-17.md) 第 3 步，接 [质量第 1 批](ui-b-quality-2026-10-17.md)。本机 r8／r9 错位和缺失回执已修复，但**实际候选验收未通过，第 3 步未完成**。未进入 Ubuntu 发布准备或 Pangoo 导入。

## 1. 当前运行状态

| 项目 | 实际结果 |
| --- | --- |
| 本机 App | `.next-quality-local-20261017-r1`，BUILD_ID `RUcxblDAnWVEGWGOKfQME`；3200 登录页实际核对一致 |
| 入口 | `http://localhost:3200/ingcho` |
| 主 profile／manifest | 均选择同一候选目录和原工作副本，已不再是 profile r9／页面 r8 |
| Supervisor／API／App | PID 52452／81372／63340；API/App-only，由既有后台启动器保持运行 |
| 运行回执 | Temp `aicrm-ingcho-preview` 中 manifest、supervisor、pids 已重新生成；本批新增 runtime-safety |
| 数据库 | 原 `crm_ingcho_preview_view_86b1264bc6b281e0`／55440，未换库、迁移或导入 |
| API 四开关 | 发信、发送队列、自动同步、后台 Agent 均为字符串 `false`，由 API 进程启动 guard 直接读回保存 |
| Agent | 2012 仍无监听，未启动，也未修改四项开关 |
| 健康观察 | 约一分钟内 API／App 共 60 次检查，0 失败；App 每次核对候选 BUILD_ID |
| Ubuntu | 本批未访问或切换，仍按第 1 步的独立核验引用 |

App 继承同一个启动器的关闭配置，没有另做 App 进程内环境读回。不能将 API 的直接读回表述成所有 Windows 进程环境均已扫描。

现有本机预览保留候选运行，方便继续诊断；**不是已通过验收或正式发布的版本**。没有把原用户浏览器标签导航到新版本或强制刷新。

## 2. 受控切换与保护

- 核对原 supervisor PID 50876 及创建时间，确认只管理本项目 API 21220、App 68056。首次预检预期三个进程而停止，随后只读确认第四个是其直接子进程 Windows `conhost.exe 0x4`，明确分类后才继续，没有按端口盲杀。
- 仅停止原 supervisor 及已确认的进程树，确认 3001／3200 释放后，使用原启动器 `--api-app-only` 启动；没有使用会恢复 Agent 的旧重启脚本。
- 旧 profile 和本机 API harness 已备份，r8／r9 构建保留。准备回执记录 r8 的实际旧 BUILD_ID，未把未验的 r9 当作回退已验版本。未执行整机重启。
- 只修改 `.scratch/ingcho-local-runtime.json` 的 `appBuildDir`。未改其他历史测试 profile、根 `.env` 或产品环境变量。
- 在 `.scratch/ingcho-local-api.ts` 的本地数据库守卫之后、`createApp` 之前新增四开关断言；任一不是 `false` 就拒绝启动。通过后将 PID、数据库名、四个值写入 `runtime-safety.json`，不输出凭据。这是本地 harness 保护，不是产品 API 功能修改。
- 802 个选定产品源码／配置的冻结哈希仍与两份构建一致。根 `.env` 仍为 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`。
- 切换前后，公司、联系人、邮件消息、邮箱账户四张表的数量和有序全行摘要均一致：27／25／1,063／1；已完成迁移仍为 170。未对所有其他数据库表做全量前后比对，不声称全库完全无写入。

## 3. 实际页面结果，不改写为全部通过

使用自建 bsk Agent Window，session `aujt`；未借用户标签或提取登录凭据。沿用本机已有登录态，没有创建 dev-session，没有改变语言偏好。最终已停止此自有会话，无失败标签；没有登出用户的原登录态。

最终运行 `r3` 覆盖 **9 个页面／场景，69 检查中 68 通过、1 失败**：客户列表、邮件列表、公海、联系人、工作台、询盘、设置、邮件设置及从真实客户行打开的详情。

已确认：

- 实际客户／联系人列表各有 20 条可见数据行；客户表头 50px、行 40px；顶部 56px、主菜单 72px、字体 14px。
- 各页无文档级横向溢出、无框架错误页；列表等待可见加载占位消失后再取证。
- 邮件列表有 100 条已同步邮件的列表项，CRM 归档／回收站无重复前缀，阅读区仍为“选择一个会话”。没有点击邮件正文、发信、手动同步、绑定邮箱或保存业务表单。
- 真实客户行点击能打开详情。不是合成 QA 页替代实际候选验收。

失败项：`actual-console-no-application-error`。本轮 console 从开始游标读到末尾，共 **137 条、未截断**；其中 **30 条应用错误**均为 `/eve/v1/session/.../stream?includeTailIndex=1` 返回 HTTP 502，其他应用控制台错误为 0。Agent 仍停止，所以不能把这些错误过滤掉后宣布“零错误通过”，也不能为让测试通过自行启动 Agent。

这与既有 API/App-only 的 Agent 访问受限条件一致；本批没有证明原 r8 在完全相同页面状态下的错误次数，也不把它认定成新候选独有的回归。明确观测到的是：**当前实际候选未满足零应用控制台错误门槛**。

本批调试过程也保留：首轮误以为客户名称为 anchor；第二轮把名称定位到选择／关注控制列，目标验证失败即停止，没有误点关注；按真实 DOM 确认名称位于第三列后，最终客户行导航通过。另有早期邮件截图处于加载状态，追加等待并完整重跑，最终列表项为 100，不拿占位截图当有数据验收。

## 4. 阻塞与请求确认

Todo #6 仍 `in_progress`，依赖用户待确认的 #7。

建议保持 Agent 停止及四项关闭，将“Agent 不可用时显示离线状态并停止无效会话流重连”作为一项明确的 UI 收尾修复，先补复现测试，再修改和重验。**这会增加当前已确认的修复范围，尚未实施，需要用户确认。**

如果采用其他处理边界，应先说明对验收门槛和功能可用性的影响。未获确认前不启用 Agent、不忽略 502、不把该失败改成通过，不进入第 4／5 步。暂缓的工作台完整版、规则客群、高级字段筛选／布局、外部补验继续不做。

## 5. 证据

目录：[execution-20261017-runtime-r2](../../.scratch/execution-20261017-runtime-r2/)。

- [切换前核准](../../.scratch/execution-20261017-runtime-r2/preflight.json)、[进程树识别](../../.scratch/execution-20261017-runtime-r2/process-tree-inspection.json)、[切换准备与回退目标](../../.scratch/execution-20261017-runtime-r2/switch-prepared.json)。
- [切换结果](../../.scratch/execution-20261017-runtime-r2/switch-result.json)、[实际 API 四开关](../../.scratch/execution-20261017-runtime-r2/runtime-runtime-safety.json)、[主运行回执](../../.scratch/execution-20261017-runtime-r2/runtime-pids.json)。
- [实际页面回归失败回执](../../.scratch/execution-20261017-runtime-r2/r3-actual-browser.json)、[未截断控制台](../../.scratch/execution-20261017-runtime-r2/r3-actual-console.json)。
- [数据保护核对](../../.scratch/execution-20261017-runtime-r2/business-after.json)、[健康观察](../../.scratch/execution-20261017-runtime-r2/health-soak.json)、[运行与失败门槛汇总](../../.scratch/execution-20261017-runtime-r2/runtime-verification.json)、[自有浏览器清理](../../.scratch/execution-20261017-runtime-r2/browser-stop.json)。

截图和控件树包含本机已有业务数据，只作为项目内验收证据保存，不外传。历史 R1 收尾校验脚本断言当时的 r8 状态，不应用新状态重跑并覆盖旧证据。
