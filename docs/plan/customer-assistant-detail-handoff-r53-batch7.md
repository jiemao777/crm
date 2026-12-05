# r53 批次 7：AI 助手与详情额外标签适配回归

日期：2026-10-20。批次 7 已完成主预览与独立 QA 验收；未提交 commit。下一批按顺序进入**批次 2 遗留：筛选与客群设置补齐**。

## 当前运行

| 环境 | 构建目录 | BUILD_ID | 进程 |
| --- | --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-assistant-r53-batch7-r2` | `7mmGhntHy_ED1e2UjFwpV` | supervisor 54080 / API 16300 / App 4608 |
| QA 3320 / API 3012 | `.next-customer-assistant-r53-batch7-qa-r2` | `R1XXlWhf0_SZg-ZGShutz` | API 54112 / App 70452 |

操作前重新核对监听端口、进程命令与创建时间，不直接复用历史 PID。主预览数据库 `crm_ingcho_preview_view_86b1264bc6b281e0`（55440）；QA 数据库 `crm_nonempty_20261019_b7a50190b4c64a2ba02fac189b510036`（55441），存储 `.scratch/customer-nonempty-20261019/storage`，Agent 离线（2012 无监听）。

## 修正

1. **≤520px 展开模式遮挡**：展开后历史侧栏以 240px 绝对定位压在正文上，标题、输入框和任务卡被裁切，头部渐变仍按 300px 分界。改为 ≤520px 时侧栏整屏显示（`left/right:0`、`width:auto`、去右边框），头部在该断点改用实底，主内容不再被部分遮挡。
2. **键盘打开与关闭**：面板打开后焦点仍停在顶栏，Tab 直接进入语言/账户/主导航；Escape 因事件到不了面板而完全无效。改为打开时把焦点移入 `#global-assistant`（`tabIndex=-1`），Escape 关闭面板并把焦点还给顶栏入口。
3. **Escape 与浮层顺序**：新加的关闭逻辑在弹层内不触发——历史/快捷任务浮层打开时 Escape 只关闭浮层（焦点回到触发按钮），再次 Escape 才关闭面板。已实测两级顺序。
4. **附件长文件名**：媒体类型被长文件名挤到 34px 并截断。文件名改为 `flex-1 min-w-0`、媒体类型 `shrink-0`，390px 下媒体类型完整显示、文件名截断并带完整 `title`。
5. **长会话标题**：历史条目补 `title`，截断后仍可读取完整标题（原站 120 字上限的 `title` 也可读）。

本批增量涉及：

- `packages/ui/src/components/assistant-sidebar.css`
- `apps/app/components/global-chat.tsx`
- `apps/app/components/crm/agent-thread.tsx`

这些文件可能包含此前未提交修改；不得以整文件或整个工作区状态推断本批增量。差异表在 [`.scratch/r53-batch7/diff-table.md`](../../.scratch/r53-batch7/diff-table.md)。

## 验收证据

| 项目 | 结果 |
| --- | --- |
| 面板尺寸 1408 / 1024 | 400×800，x=1008 / 624，与原站同视口一致；文档宽度等于视口 |
| 面板尺寸 390 | 390×844，文档宽度 390，无横向溢出（原站同视口为 1024，属本地适配） |
| 展开模式 390 | 侧栏为整屏历史层 0..390，正文不再被部分遮挡；1408/1024 侧栏 300px 在流内，与正文不重叠 |
| 焦点进入 | 打开后 `document.activeElement` 为 `#global-assistant`；Tab 进入面板内部按钮 |
| Escape 关闭 | 焦点在面板内时 Escape 关闭面板，焦点回到「打开聊天」；三种宽度一致 |
| 弹层优先 | 历史浮层打开时 Escape 只关闭浮层，面板保留，焦点回到「会话记录」；第二次 Escape 才关闭面板 |
| 附件错误态 | 超过 5 个 / 类型不支持 / 超过 5MB 三次错误都有明确提示，未加入错误文件；草稿保留、可继续操作；合法附件可添加、移除，关闭重开后仍在 |
| 附件长文件名 | 390px 下芯片 357px：文件名 269px 截断（`title` 完整），媒体类型 50px 完整 |
| 长会话标题 | QA 81 字标题、主预览 120 字标题均单行截断且 `title` 可读 |
| 工具与来源卡片 | 主预览真实归档会话 4 条消息 / 5 个工具步骤；QA 合成会话 24 条消息 / 14 张来源卡；1408 与 390 均无溢出 |
| 大量消息 | QA 内容高 5542px，视口 559（1408）/603（390），自动滚动到末尾，输入区固定可见 |
| 三语 | zh / zh-Hant / en × 1408/1024/390，8 个任务入口与固定文案完整、无溢出 |
| 详情额外标签 | 11 个标签：1408 全展开；1024/390 容器内横向滚动，文档宽度等于视口，无横向溢出 |
| Tips 内容与权限 | 有权限时不出现“无权限”文案；无公海读取权限的成员看到“当前角色没有读取全部公海客户的权限”；`无邮件/联系人读取权限` 两个分支需启用权限策略，列待实测 |
| 自动验证 | app 452 项测试通过、0 失败（10981 断言 / 91 文件）；`app` 类型检查通过；主预览与 QA 生产构建及 Next 类型检查通过 |
| 主库不变 | 27 客户 / 25 联系人 / 1063 邮件 / 1 邮箱摘要与切换前一致；174 迁移；未新增迁移或环境变量 |

QA 合成样本（`.invalid` 地址，无外部网络）：

- 长标题会话 `cmvgp45vu0000j4u88mbt4z1g`，标题 81 字。
- 大量消息会话 `cmvgp45vv0001j4u824352fpy`，113 条事件、24 条消息、14 张来源卡、1 个附件条目（超长文件名）。
- 原 r52 归档会话 `cmvg0v6vy000078u8cv1xob4f` 保留。

证据根 `F:/AIcrm/.scratch/r53-batch7/`：`source/` 原站 1408/1024/390 截图与量测，`local/` 三视口三语面板、历史、展开、会话、附件、焦点回执与截图，`diff-table.md`。构建与切换回执在 `C:/Users/Chen/AppData/Local/Temp/aicrm-r53-batch7/`（`main-build.json`、`qa-build.json`、`main-r2/{build,switch-result}.json`、`qa-r2/build.json`、`env.before.sha256`、`next-env.before.d.ts`）。

## 边界

- 原站 390 无可用布局（文档宽度 1024、抽屉被裁切），390 全部按本地适配验收，不称原站对照。
- 工具步骤动词仍为英文（如 “Looked the record up in the CRM”）。`TOOL_VERBS` 与“每个工具都有一行英文”的测试是既有合同，三语化需要文案与测试同步调整，本批只记录不改。
- 历史弹层宽 292（原站 300）、头部图标 28（原站 24）沿用既有共享刻度。
- 详情标签栏在 1024/390 可横向滚动但没有箭头或渐隐提示，属可发现性问题，未在本批改。
- `无邮件读取权限` / `无联系人读取权限` 两个 Tips 分支需要临时启用工作区权限策略，本批未制造该状态；提示条件与 `access.can` 同源，本批未改权限代码。
- 真实模型输出、流式停止与附件理解仍按批次 8 等额度恢复后单独验收；本批未调用模型、未发送邮件。

## 安全与恢复

四个开关继续为 false：`MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED`。2012 无监听，未启动临时服务或模型任务。

根 `.env` SHA256：`d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`（构建前后校验一致）。主运行回执 `.scratch/ingcho-local-runtime.json` 已指向本批构建；`C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/manifest.json` 与主运行配置一致。

QA 服务通过 `cmd.exe` + WMI 拉起（`.scratch/r53-batch7/start-qa.mjs`），避免受调用会话进程组影响；重启脚本 `.scratch/r53-batch7/stop-qa.mjs` 会先校验端口归属再停止。
