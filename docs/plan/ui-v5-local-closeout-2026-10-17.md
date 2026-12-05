# r36 视觉修正：本地交付与续接

## 当前结论

用户在只读诊断后明确要求“使用目标模式，完成修正”，并授权睡觉期间自主完成。此次授权范围内的本地布局修正、构建切换与验收已完成。Ubuntu 继续暂缓，Pangoo 等导出文件，不恢复其他暂缓功能。

- 预览：`http://localhost:3200/ingcho`
- 当前构建：`apps/app/.next-ui-v5-20261017-r3`
- BUILD_ID：`XZxgOxK92VMLdXIHJJK7-`
- 最终运行核验：UTC 2026-10-17 19:49（北京时间 10-18 03:49）。目录沿用任务开始日期。
- 证据：[r3 最终目录](../../.scratch/ui-v5-20261017/r3/)。根目录和 r2 下的候选、失败及旧截图保留，不与 r3 混用。

## 修正内容

| 问题 | 实际改动 |
| --- | --- |
| 任务筛选纵向铺满，分页上下堆叠 | 跟进和邮件回复任务使用统一页头、紧凑搜索/状态筛选、表格与横向分页；空状态保留真实零记录 |
| 产品类型、分类各占一整行 | 产品类型改为可换行的分段选择；搜索和新增操作集中；分类筛选横排，窄屏自然换行 |
| 列表密度不一致 | `SimpleTable` 新增 opt-in `list` 变体，任务/产品/公海采用 14px；嵌入表格不被全局放大；编辑表单的 `FieldGroup` 默认纵向不变 |
| 邮件每条多行、摘要零碎 | 桌面默认列表横向排列发件人、主题、摘要和时间，实测行高 44px；窄屏继续多行。仅在摘要展示层处理转义换行，不改邮件原文或会话模型 |
| 工作台层级弱 | 提醒模块并排，卡片层级和留白统一；通知设置收进弹出层，不新增图表或虚构业务数据 |
| 黑色 AI 悬浮按钮抢眼 | 入口移至顶栏；面板窄屏适配，隐藏保留草稿，Escape 关闭并恢复焦点，离线发送继续禁用 |
| 通用标识与重复文字 | 顶栏显示已有工作区文字品牌，窄屏显示 CRM；移除客户搜索的重复字段文字。不复制 OKKI 商标，不声称完成定制 Logo |

共享实现集中在 `packages/ui/src/components/list-workspace.tsx`、`workspace-brand.tsx`、`simple-table.tsx`、`card.tsx`、`empty.tsx`、`toggle-group.tsx` 和 `mail-workspace.css`。完整范围见 [23 个源码/测试文件清单](../../.scratch/ui-v5-20261017/r3/changed.json)，设计规则另见 [design.md](../design.md)。API、schema、依赖和 Agent 运行代码未在本批更改。

### 首屏对比

相同 1408×800 视口：

| 页面 | r36 表头起点 | 最终表头起点 |
| --- | ---: | ---: |
| 跟进任务 | 383px | 238px |
| 产品 | 674px | 280px |

这证明首屏布局改善，不代表逐像素复刻。任务和产品没有本轮原站同路由截图，原站依据仍是既有材料。

人工复看重点截图：[任务](../../.scratch/ui-v5-20261017/r3/final-zh-desktop-tasks.png)、[产品](../../.scratch/ui-v5-20261017/r3/final-zh-desktop-products.png)、[邮件](../../.scratch/ui-v5-20261017/r3/final-en-desktop-mail.png)、[工作台](../../.scratch/ui-v5-20261017/r3/final-zh-desktop-workbench.png)、[窄屏 AI](../../.scratch/ui-v5-20261017/r3/assistant-phone-offline-final.png)。浏览器翻译浮标不属于产品界面。

## 最终验收

所有下列结果对应 r3，而不是中间 r2 或历史 r4。

| 检查 | 结果与证据 |
| --- | --- |
| 单元测试 | 347 pass、0 fail、10,661 断言，66 文件；[日志](../../.scratch/ui-v5-20261017/r3/tests.log) |
| 类型检查、生产构建 | 类型检查退出 0；[构建回执](../../.scratch/ui-v5-20261017/r3/build.json) 通过；根环境文件未变，`next-env.d.ts` 恢复原字节 |
| 源码对应 | 构建前后及最终 1,334 个冻结文件一致，含 API/Agent 指定源码、schema、锁和根配置；不是整个目录的全量审计 |
| 页面矩阵 | 三语 ×（12 个桌面路由状态＋6 个窄屏状态）＝54；1408×800 / 390×844，345 项检查通过，含 HTTP 200、溢出、错误页、AI 入口/关闭态、表头位置、分页、邮件密度；[矩阵](../../.scratch/ui-v5-20261017/r3/sweep-final.json) |
| 实际交互 | 22 项通过：任务搜索/状态/回复页签，产品类型/搜索/分类/分类面板/创建菜单，通知设置开关，AI 离线禁发、失败重连保留草稿、关闭重开、焦点、鼠标展开和键盘收起；未提交创建、修改或发送业务操作；[结果](../../.scratch/ui-v5-20261017/r3/interactions-final.json) |
| 完整控制台 | 逐页按游标收集 641 条，序号无缺口、文本无截断、应用错误 0；[记录](../../.scratch/ui-v5-20261017/r3/console-verified-final.json)。仅按扩展来源排除扩展错误，不过滤应用 502 |
| 健康与安全 | API/App 60 次全部通过，每轮核对 App BUILD_ID；匿名 Agent health 为 401；Agent 2012 无监听；[最终核验](../../.scratch/ui-v5-20261017/r3/final-runtime.json) |
| 数据保护 | 27 公司、25 联系人、1,063 邮件消息、1 邮箱的有序全行摘要与本批首次切换前相同；170 迁移不变；[摘要](../../.scratch/ui-v5-20261017/r3/business-final.json) |
| 浏览器清理 | 自有最终会话 `glab` 已停止，无失败标签；语言恢复 zh-CN，助手关闭，测试草稿清空；[停止回执](../../.scratch/ui-v5-20261017/r3/browser-stop.json) |

### 网络证据边界

三次长时 debug 录制达到容量上限，分别保留 647/656/654 请求、各丢失 882 请求，控制台分别丢失 15/22/26 条。它们**不能**证明全量网络零错误；控制台完整性由上述独立逐页游标记录证明。

另有[独立交互录制](../../.scratch/ui-v5-20261017/r3/interaction-final-capture.json)：356 请求、22 条控制台，均无丢失。5 次 Agent health 为 200，`/eve/v1/` 请求为 0，无应用 HTTP 4xx/5xx。其中 25 条带 `next-router-prefetch: 1` 的 RSC 请求已返回 HTTP 200，随后为 `net::ERR_ABORTED`；保留这些取消记录，不把它们称作零失败或服务端错误。无 mock/replay，也未启动 Agent 凑绿。

页面矩阵是选定路由和视口的检查，不是所有功能、所有尺寸的穷尽验收。真实在线 Agent、邮件发送、数据修改、邮件分栏模式专项、定制品牌资产均不在本次已验证范围。

## 发现的问题及失败记录

1. r1 首轮截图暴露空状态不换行、表头 token 与窄屏品牌问题，修正后产生 r2。
2. r2 的尺寸检查和键盘展开虽通过，但人工截图发现 AI 标题被工作台内容遮挡，鼠标展开也失败。面板移进顶栏后受 view-transition 堆叠上下文限制。最终通过共享 `AssistantPortal` 挂到顶层；r3 重新验证实际鼠标展开、键盘收起、窄屏截图和全部页面矩阵。**不能以 r2 键盘通过掩盖鼠标/层级问题。**
3. 首次把 Radix Portal 直接导入 App 导致 TS2307；依赖只属于 UI 包。改为从共享 UI 导出 `AssistantPortal`，类型检查、测试和构建重跑通过。失败保存在 `r3/types-portal-boundary-failed.log`。
4. 交互脚本曾错把 input 当 textarea、把 CSS selector 传给仅接受引用的 `press --ref`、把 radio 的 `aria-checked` 当成 `aria-pressed`。控制台脚本曾误判空结果省略 `entries`。失败日志保留，最终脚本使用核实的控件及返回结构。
5. 首次受控切换对 supervisor 相对路径的断言拒绝操作；核准创建时间、子进程和绝对 API 路径后再切换。旧自有会话 `rord` 在构建期间失效，工具明确返回未注册/已停止；未借用其他会话，另建 `glab` 并于收尾停止。

## 当前运行与续接边界

核验时 supervisor/API/App 为 `78952 / 25456 / 4888`；以后操作前重新核准命令、创建时间和归属，不能直接使用历史 PID。主 profile 与运行回执均选择 r3。

API 启动 guard 与当前 PID 对应，四旗均为字符串 `false`：`MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED`。App 继承启动器关闭配置，没有额外读取 App 进程内部环境。

本批没有 Git、委派、原站/Ubuntu 访问、导入、发信、Agent turn 或付费模型调用。页面导航有正常查询、预取和原有轮询，三语测试会保存并恢复语言；四表摘要相同不等于全库零写入。

本机工作副本仍是 `crm_ingcho_preview_view_86b1264bc6b281e0`，不是 Ubuntu 最新业务库。既有启动入口保留 `--api-app-only`；不要使用会恢复 Agent 的旧脚本。

历史 `ui-b-20261017-r1.tar.gz` 只含早先 r4，**没有 r36 或本批 V5**。本次没有打新的发布包，更没有完成 Linux 构建、服务器备份或正式发布。未来恢复发布时必须另取最新源码及证据，不能直接复用旧包或旧固定回滚脚本。

当前没有需继续编码的已授权视觉修正项。下一步等待用户查看本地效果；Ubuntu、Pangoo 文件、在线能力及其他暂缓项仍遵守各自边界。
