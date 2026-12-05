# r52：AI 助手侧栏对照与页面验收

时间：2026-10-19（洛杉矶）；构建与运行回执为 2026-10-20 UTC。

## 本轮范围与结论

已将全局 AI 浮动聊天卡片改为原站形态的右侧全高侧栏，并补齐欢迎任务、输入区、历史、展开模式及已有会话能力的连接。本轮保持当前模型与模型服务配置；未从本地发送任何真实生成请求。真实模型输出、工具执行与流式取消成功仍按用户要求等额度恢复后实测。

本轮完成的是侧栏结构、入口和可离线验收的交互，不把快捷提示词入口等同于原站所有第三方业务集成。

## 原站取证

实际打开原站顶栏 AI 入口，检查侧栏、最近会话、快捷工具搜索、新会话及展开/缩小模式。

- 右侧面板宽 400px，全高；头部新会话、会话记录、展开与关闭四个图标。
- 三列任务：辅助回复、沟通建议、沟通润色、新建客户、写跟进、邮件创作、AI 使用效果、智能配置。
- 卡片 74px 高，图标 24px，文字 14px/22.001px、400；三列间距 16px。相同 2560×1215 视口中，“邮件创作”卡片原站 x=2432、y=278、宽112、高74；本地最终 x=2432.33、y=278、宽111.66、高74。正文系统中文字体栈一致，未引入远程字体。
- 展开模式保留主导航和顶栏，左侧约 300px 最近会话栏，中央欢迎语、宽约800px输入框及两行任务入口。
- 辅助回复入口跳转原站沟通模块。其他入口未取得完整生成后的业务路径证据。
- **原站操作记录**：核对“智能配置”时，该按钮直接发送了系统预设提示并显示“正在思考中”。发现后已点击停止，界面恢复可输入，没有继续或确认配置。本轮不能表述为“原站零生成请求”；本地模型没有被调用，也没有变更。未对原站后台配置副作用作额外推断。

截图：[侧栏](../../.scratch/customer-sidebar-r52/source-sidebar.jpg)、[展开模式](../../.scratch/customer-sidebar-r52/source-expanded.jpg)。

## 已实现及验收

| 项目 | 结果 |
| --- | --- |
| 侧栏框架 | 400px，全视口高度；共享 UI 样式统一字体、卡片、间距、边框与输入框；实际 DOM 为14px/22px |
| 欢迎入口 | 8个入口；7个任务逐项点击验证填入可编辑草稿，新会话可清空。不自动发送 |
| 会话历史 | 复用真实权限范围内的最近20条会话，搜索/无结果/选择；保留当前会话删除入口，未执行真实会话删除 |
| 展开模式 | 左侧历史栏可折叠，中央欢迎区、输入框和任务入口；修正首次实测偏低及过疏的问题 |
| 搜索残留 | 修复关闭历史搜索后条件继续影响展开列表的问题；最后构建已实际复验 |
| 草稿 | 关闭重开、展开缩小保留；Enter发送与Shift+Enter换行，输入法合成期间不发送；未实投Enter发送 |
| 附件 | 支持PDF/文本/CSV/PNG/JPEG/WebP，最多5个、合计5MB；选择时仅本机读取，随发送才提交；实际选择本地测试文件、关闭重开保留、移除均通过 |
| 历史附件 | 接入Eve文件部分渲染，展示名称与类型；不把内嵌文件字节投影到正文 |
| 离线 | 隔离预览Agent保持离线，历史正文/附件仍可读，草稿可编辑，发送禁用；重连失败后草稿保留 |
| 回答 | Markdown、工具步骤与来源沿用现有组件；增加复制回答，隔离历史实际点击验证 |
| 生成控制 | 复用当前Eve会话；停止按钮调用带turnId的服务端取消接口，避免只断开前端连接；真实流式取消待额度恢复 |
| 使用效果 | 显示当前用户可见最近20条会话/消息真实统计，明确不是模型额度或业务转化率；主页面实际显示4会话/8消息 |
| 错误文案 | Agent不可达/未配置时不再在产品界面展示环境变量和启动命令 |

## 本地适配与待恢复实测

- 依项目设计规则使用“CRM 助手”与本地图标，不复制原站品牌Logo。
- 本地没有原站沟通社媒工作台，辅助回复/建议/润色使用现有Agent任务输入。新建客户先请求建议和确认；跟进与邮件先生成草稿。智能配置为建议入口，不声称已有原站自动配置执行器。
- 原站快捷入口存在直接启动任务的行为。本地选择任务先填入草稿，由用户发送，避免误触生成；这是明确的本地交互适配。
- AI使用效果是已保存会话统计，不虚构业务提升、模型消耗或第三方报表。
- 附件类型限制为本地能力边界，未声称与原站支持类型完全一致。
- 待额度恢复：7类任务真实输出与依据、附件模型理解、流式生成/服务端停止、工具权限/人工确认全过程；r50/r51真实监控和邮件生成仍按原交接暂缓。不以隔离归档样例冒充真实生成。
- 当前截图验收为桌面2560×1215；共享样式包含窄屏约束，本轮未取得新的手机实际截图。

## 验证证据

- app测试：452通过、0失败，10981断言、91文件；[日志](../../.scratch/customer-sidebar-r52/app-tests-final.log)。新增任务身份/语言、附件数量/合计大小/类型、附件历史不泄露内嵌字节验证。
- app类型检查通过；主预览与QA生产构建通过（含Next类型检查）。
- 主页面最终错误日志为空。
- [主侧栏截图](../../.scratch/customer-sidebar-r52/main-sidebar-final.jpg)、[展开截图](../../.scratch/customer-sidebar-r52/main-expanded-final.jpg)、[QA历史与离线截图](../../.scratch/customer-sidebar-r52/qa-history-offline.jpg)、[UI验收记录](../../.scratch/customer-sidebar-r52/ui-checks.json)。
- 隔离样例：会话`qa-assistant-r52-archive`，标题“隔离验收 · AI 助手历史与附件”，会话ID `cmvg0v6vy000078u8cv1xob4f`。正文明确标注非模型生成，只写入已有QA数据库；[种子脚本](../../.scratch/customer-sidebar-r52/seed-history.ts)。

## 当前运行

主预览：http://localhost:3200/ingcho/companies

- appBuildDir：`.next-customer-sidebar-r52-done-reviewed`
- BUILD_ID：`uKVRHYwHCWlzTLMjKqPes`
- supervisor 1524；API 17056（3001）；App 70940（3200）。
- 独立Agent仍为r51 `.pi-runtime/customer-monitor-r51-reviewed`，2012；本轮没有重建或切换模型/Agent。
- 根`.env`哈希未变，四个收发/后台开关false；主库27客户、25联系人、1063邮件、1邮箱，切换前后业务摘要完全相同，174迁移；无新增迁移。
- 构建/切换回执：`.scratch/customer-sidebar-r52/main-build.json`、`main-switch.json`。

QA：http://127.0.0.1:3320/quality-test/companies

- appBuildDir：`.next-customer-sidebar-r52-done-qa-reviewed`；BUILD_ID：`w3uzF_Bkrzekdi5z0CgEX`。
- API 18116（3012）；App 43680（3320）；已有隔离库 `crm_nonempty_20261019_b7a50190b4c64a2ba02fac189b510036`。
- Agent桥接仍为离线地址127.0.0.1:1；四项开关false。未启动模拟模型服务。
- 最后构建已重新打开并验证非空历史/附件与离线发送禁用。QA日志仅见浏览器扩展Storage API错误，未见应用错误；主预览错误日志为空。
- QA旧API进程已不存在，启动脚本先确认端口3012空闲，再重启已核对归属的App及API，没有终止未知进程。
- 证据：`.scratch/customer-sidebar-r52/qa-build.json`、`qa-processes.json`。

## 修改入口

- `apps/app/components/global-chat.tsx`：全局侧栏与历史/展开/使用统计。
- `apps/app/components/crm/assistant-composer.tsx`、`apps/app/lib/assistant-tasks.ts`：任务入口、草稿和附件输入。
- `apps/app/components/crm/agent-thread.tsx`、`apps/app/lib/agent-transcript.ts`：连接已有会话、附件、取消与复制。
- `packages/ui/src/components/workspace-brand.tsx`、`assistant-sidebar.css`：共享尺寸与布局。
- `apps/app/components/crm/agent-conversations.tsx`：导出复用已有删除组件，不修改删除服务。

没有新环境变量、依赖、模型、业务迁移或提交。此前r51/r50内容保留为历史，以本记录的当前运行信息为准。
