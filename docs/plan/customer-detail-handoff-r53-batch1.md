# 客户详情原站对齐：r53 批次 1 交接（详情与批量写跟进）

日期：2026-10-19。范围：批次 1 的详情与批量写跟进。详情侧在原站对照后重构；批量侧在详情壳稳定后按原站证据重构。原站只读；写入验收全部在独立 QA 合成客户上完成。

## 项目与类型

- 详情写跟进、批量写跟进：UI / 交互 / 缺失功能。
- 目标：折叠/展开、富文本正文、类型切换、快捷文本、@成员、附件与内嵌图片、联系人关联、日程、取消与提交、失败留稿。
- 不在本轮：AI 写跟进、关联业务数据、详情侧撰写内“下次跟进日程”、详情快捷文本分组、批量按客户选择联系人。

## 对照事实

原站与本地均在 1408 × 590 CSS px 下检查。原站账号无跟进模板。

| 项目 | 原站 | 本地修改前 | 处理 |
| --- | --- | --- | --- |
| 空态 | 824px 卡片内 32px 单行输入，占位“点击这里记录跟进细节，同步最新进展。”，右侧展开图标 | 始终展开的约 68px 文本域，后接类型/模板/提及行 | 已改为折叠输入，点击展开 |
| 头部 | “写跟进”在左；“AI写跟进”“选择模板”在右 | 模板/提及在编辑器工具栏内 | 模板入口移到头部；AI 入口因无可用后端未加 |
| 展开壳 | `#F6F8F9` 灰壳、40px 类型条、800px 白编辑器、12px 侧内边距 | 白色表单，无灰壳 | 已改为灰壳 + 白编辑器 |
| 类型 | 快速记录 / 电话 / 会谈 / 社交平台 | 备注 / 电话 / 邮件 / 会议 / 任务 | 移到顶部下拉；保留本地类型，会谈映射为会议 |
| 编辑器 | 88px 初始高度，支持拖拽、附件、@ | 纯文本域 | 复用 `MailEditor`，隐藏其自带工具栏边框，保留正文格式 |
| 工具栏 | @、回形针、图片在左；联系人在右 | 类型、模板、提及、任务日期 | 已改为 @ / 附件 / 图片 + 联系人 |
| 联系人 | “跟进联系人”下拉，显示联系人和邮箱 | 无联系人选择 | 已接入公司联系人，写入 `contactId` |
| 附件/图片 | 文件与图片可上传，图片在正文内 | 无 | 已接入客户文档上传、正文图片节点和附件列表 |
| 底部动作 | 取消（描边）/ 提交（主色），44px 灰底 footer | 有内容才出现提交，无取消 | 已改为 74 × 32、4px 圆角的取消/提交 |
| 关联业务数据 | 商机 / 往来邮件选择器 | 无 | 暂缓：邮件关联无安全合同，商机选择器未定范围 |
| 下次跟进日程 | 日期、全天、完整编辑 | 无 | 暂缓：需要原子或可重试的日程创建合同 |
| 快捷文本 | 个人分组、设置、展开 | 无 | 暂缓：详情侧没有快捷文本数据源 |
| 提及 | 成员树 | 复选列表 | 保留本地适配，继续持久化 `mentionUserIds` |
| 模板 | 原账号无模板，显示空态提示 | 本地模板弹层 | 保留本地能力，不复制原站空态提示 |

批量写跟进对照：

| 项目 | 原站 | 本地修改前 | 处理 |
| --- | --- | --- | --- |
| 弹窗与壳 | 紧凑单卡片，快捷文本组头，无字段标签 | 字段标签 + 独立附件区块 | 改为 360px 紧凑单卡片，去掉字段标签 |
| 标题 | 单选“写跟进”；多选标题未取得清晰证据 | 单选“写跟进”，多选“批量写跟进” | 保留单选/多选标题差异 |
| 工具栏 | @ / 回形针 / 图片在左，联系人在右 | 富文本工具栏 + 独立“图片与附件”区块 | 改为左侧 @ / 附件 / 图片，右侧“跟进联系人: 主联系人” |
| 快捷文本 | 组头，可保存和插入 | 无组头弹层 | 头部弹层；保存、重开、插入已验 |
| 附件/图片 | 附件和图片上传，图片在正文内 | 独立附件区块 | 弹层上传 + 拖放目标 + 正文内图片节点 |
| 联系人 | 联系人选择器 | 无 | 本地适配：静态“主联系人”，使用公司 `primaryContactId` |
| 下次日程 | 日期、全天、完整编辑 | 日期 + 时间输入 | 日期 + 可选时间 + 清除；空时间按全天处理 |
| 关联业务数据 | 商机 / 往来邮件弹窗 | 无 | 暂缓，不加死控件 |
| 底部动作 | 取消 / 确定 | 取消 / 确定 | 保留；无正文时确定禁用 |

实测尺寸（r4 主预览）：

- 弹窗 360 × 448，顶部距视口 71px；590px 高度内无 body 滚动。
- 编辑器固定 140px；工具栏与联系人同一行；底部取消/确定 32px 高。
- 打开时焦点在正文编辑器，快捷文本触发器不再显示焦点环。

实测尺寸（r3 主预览）：

- 灰壳 822px（原站 824px），背景 `rgb(246,248,249)`，内边距 8/12/12，圆角 8。
- 白编辑器 798px（原站 800px），内边距 8，圆角 4。
- 可编辑区 72px 高，加 8px 上下包裹后为 88px；字号 14px / 行高 22px。
- footer 44px；取消/提交 74 × 32，圆角 4。
- 2px 宽度差来自详情面板宽度，不是编辑器内边距。

## 修改

- `apps/app/components/crm/timeline/activity-composer.tsx`
  - 折叠/展开状态、类型下拉、头部模板入口、富文本编辑器。
  - 附件与图片上传；正文内图片节点；附件 chip 删除时同步移除图片节点。
  - 联系人选择、成员提及、任务截止日期。
  - 取消清空草稿；提交成功清空并折叠；失败保留草稿和展开状态。
  - 任务模式隐藏附件/图片入口；已有附件时阻止切换到任务并提示先移除。
- `apps/api/src/activities/activities.contracts.ts`
  - `activities.create` 新增可选 `document` 和 `attachments`。
- `apps/api/src/activities/activities.service.ts`
  - 校验客户文档归属与状态、内嵌图片 MIME、正文与 `document` 一致性。
  - 重映射正文图片资产 ID；保存 `meta.kind = "CUSTOMER_FOLLOWUP"`、`meta.document`、`meta.attachments`。
  - 仅富文本类型接收正文/附件；任务类型继续使用正文文本作为标题。
- `packages/ui/src/components/customer-activity.css`
  - 详情跟进编辑器的白底、隐藏 `MailEditor` 内部工具栏边框、72px 编辑区和 14px/22px 排版覆盖。
- `apps/app/components/crm/timeline/timeline.tsx`
  - 客户锚点去掉重复的“写跟进”标题；保留“历史动态”标题。
- `apps/app/components/crm/timeline/followup-template-picker.tsx`
  - 触发器改为头部“选择模板”，使用 14px ghost 按钮。
- `apps/app/components/crm/timeline/timeline-entry.tsx`
  - `CUSTOMER_FOLLOWUP` 条目渲染正文、内嵌图片和附件链接。
- `apps/app/components/crm/customer-bulk-follow-up.tsx`
  - 360px 紧凑弹窗：头部快捷文本、单卡片编辑器、无字段标签。
  - 工具栏改为 @ / 附件 / 图片 + 静态“跟进联系人: 主联系人”。
  - 编辑器固定 140px，支持拖放上传、正文图片、成员提及。
  - 日程行支持日期、可选时间、清除；空时间按全天处理。
  - 打开时聚焦编辑器（`onOpenAutoFocus` 取消默认焦点，`MailEditor` 使用 `autofocus="start"`）。
  - 提交成功关闭；失败保留正文、附件、提及、日程和弹窗。
- `packages/ui/src/components/customer-batch-dialog.css`
  - 批量弹窗宽度、编辑器卡片、工具栏、日程行和弹层样式。

批量侧本轮未改 API 合同，沿用既有 `companies.bulkFollowUp` 的正文、附件、提及和日程能力。

## 数据合同

`activities.create` 新增字段：

- `document?: unknown`：与 `body` 一致的富文本文档。包含图片节点时，节点资产必须存在于本次 `attachments` 且属于当前客户。
- `attachments?: Array<{ documentId: string; assetId?: string; inline?: boolean }>`：客户文档 ID；服务端校验归属、状态和 MIME，并回写 `meta.attachments`。

约束：

- 富文本类型（NOTE / CALL / EMAIL / MEETING）使用正文和文档；任务类型（TASK）不使用文档和附件。
- 没有文档和附件时保持旧路径，不写 `meta`。
- 图片只允许 PNG / JPEG / WebP / GIF，且必须是已上传的客户文档。
- 不做跨客户资产引用；正文中的未知资产会被拒绝。

批量 `companies.bulkFollowUp` 沿用既有合同：

- 每个选中客户写一条 `NOTE` 活动，`meta.kind = CUSTOMER_FOLLOWUP`，并保存正文、附件、提及和日程。
- 联系人不在批量输入中；服务端使用每个客户的 `primaryContactId`。没有主联系人时 `contactId` 为空，不伪造关联。
- `nextFollowUp` 的日期 + 可选时间创建一个“下次跟进”日程；空时间按全天处理。日程请求 ID 由批量请求 ID 和客户 ID 派生，保证重试幂等。
- 本轮没有改批量 API 合同，只改页面结构和交互。

## 验证

测试与类型：

- `bun run --filter=app check-types`：通过。
- `bun run --filter=api check-types`：通过。
- `bun test test/followup-template.spec.ts test/activity-search.spec.ts test/customer-activity-groups.spec.tsx`（`apps/app`）：15 通过、0 失败、44 个断言（批量重构后重跑）。
- `bun test test/activity-mentions.spec.ts test/customer-pool-followups.spec.ts`（`apps/api`）：3 通过、0 失败（批量重构后重跑）。
- 未重跑 r52 的 452 项全量前端测试。

QA 写入闭环（合成客户 `nonempty-customer`，公司“非空界面验收 · Atlas Trading”）：

- 写入活动 `cmvg6qm4800027gu8sl4d9l98`，类型 `NOTE`，`contactId = r53-b1-contact`。
- `meta.kind = CUSTOMER_FOLLOWUP`；正文含文本和内嵌图片节点；附件为：
  - `cmvg6pbmi00007gu8zjuliov0`：`upload-r53.txt`，`text/plain`，`READY`。
  - `cmvg6pi9300017gu8n0qcu90y`：`upload-r53.png`，`image/png`，`READY`。
- API 日志：`activities.create` 结果 `ok`，51ms。
- 刷新后正文、联系人、两个附件链接和内嵌 `<img>` 均保留。
- 类型从快速记录切到电话：正文保留；提及 `quality-owner` 仍为勾选。
- 取消：折叠、编辑器为空、联系人重置、动态数量不变，无新活动。
- 失败留稿：临时让 `window.fetch` 拒绝 `/api/trpc/activities.create?batch=1`，出现 `模拟网络中断` 提示；编辑器保持展开且正文仍在；数据库活动数量仍为 1。随后取消清空。
- QA 浏览器 console：0 条。
- 内嵌测试图是 1 × 1 透明 PNG，视觉上不可见；通过数据库节点、附件行、DOM `<img>` 和 URL 验证，未把透明图当作可见渲染证据。

QA 批量写入闭环（同一合成客户，最终 QA 构建）：

- 批量活动 `cmvg9ui9p00027ou84k1lxm79`：正文、内嵌图片节点、附件 `cmvg9p10x00007ou80l4rrexh`（`upload-bulk-r53.txt`）和 `cmvg9p8jj00017ou8cevedup2`（`upload-r53.png`）；`meta.kind = CUSTOMER_FOLLOWUP`；提及行 `cmvg9ui9r00037ou8fzerqp3n`。
- 该客户当时没有主联系人，所以第一条批量活动 `contactId = null`。把 `primaryContactId` 设为 `r53-b1-contact` 后，第二条批量活动 `cmvga83hs00077ou8tgjq2stn` 写入 `contactId = r53-b1-contact`，证明“主联系人”路径。
- 日程 `cmvg9uiac00057ou8rcst3yn8`：标题“下次跟进”，2026-10-20 00:00 → 2026-10-21 00:00，`isAllDay = true`；对应界面上选择 2026-10-20、时间留空。
- 快捷文本：保存“r53-b1 快捷文本已验收”，重开弹层后插入正文；取消后没有新活动。
- 失败留稿：临时让 `fetch` 拒绝 `companies.bulkFollowUp`，出现“模拟批量网络中断”；弹窗保持打开，正文 `bulk failure draft r53-b1` 仍在，活动数仍为 2。恢复后取消，活动数不变。
- 刷新详情页后显示“备注 3”：详情活动 + 两条批量活动；批量附件链接和主联系人卡片保留。
- 主预览多选 20 个客户打开弹窗，标题“批量写跟进”，宽度 360px；未执行多客户提交，避免在主预览写入。
- 批量接口会为操作者本人写入提及行；详情接口会过滤本人提及。这是本轮观察到的 API 行为差异，未修改。
- API 日志：`companies.bulkFollowUp` 结果 `ok`，67ms。

截图：

- `.scratch/r53-batch1/local-collapsed-r53-b1-r3.png`
- `.scratch/r53-batch1/local-expanded-r53-b1-r3.png`
- `.scratch/r53-batch1/qa-composer-filled-r53-b1.png`
- `.scratch/r53-batch1/qa-after-submit-r53-b1.png`
- `.scratch/r53-batch1/qa-failed-submit-r53-b1.png`
- `.scratch/r53-batch1/qa-final-persisted.png`
- 批量主预览：`.scratch/r53-batch1/main-bulk-final.png`、`.scratch/r53-batch1/main-bulk-final-single.png`
- 批量 QA：`.scratch/r53-batch1/local-bulk-r5.png`、`.scratch/r53-batch1/local-bulk-final-filled.png`、`.scratch/r53-batch1/local-bulk-final-ready-scrolltop.png`、`.scratch/r53-batch1/local-bulk-submitted.png`、`.scratch/r53-batch1/local-bulk-quicktext-inserted.png`、`.scratch/r53-batch1/qa-bulk-failed.png`、`.scratch/r53-batch1/qa-bulk-timeline.png`、`.scratch/r53-batch1/qa-bulk-persisted.png`
- 原站与差异明细：`.scratch/r53-batch1/diff-table.md`

## 版本

| 环境 | 构建 | BUILD_ID | 用途 |
| --- | --- | --- | --- |
| 主预览（最终） | `.next-customer-followup-r53-batch1-r4` | `bUVH6qqMKrW6mqdJksqeu` | 详情 + 批量最终合并构建；app 3200、API 3001 |
| 主预览（详情） | `.next-customer-followup-r53-batch1-r3` | `UhTbGGmfa8ajv6sS3yWG9` | 详情折叠/展开最终对照；已被 r4 替代 |
| 独立 QA（详情写入） | `.next-customer-followup-r53-batch1-qa` | `nH2lyuX1HfxzOPQwbRqwg` | 详情功能写入验收 |
| 独立 QA（详情读回） | `.next-customer-followup-r53-batch1-qa-r2` | `3joR-7_UU-7SVYv09GE6P` | 重启后读回详情活动 |
| 独立 QA（批量最终） | `.next-customer-followup-r53-batch1-qa-r5` | `32ubYY5P8joUjHGSBSayv` | 批量写入、失败/取消/刷新；app 3320、API 3012、DB 55441 |

详情写入在 `.next-customer-followup-r53-batch1-qa` 完成，最终 r2 读回；批量写入在 r5 完成。主预览 r4 是详情 + 批量的最终合并构建。主预览和 QA 的 Next 构建顺序执行，构建后已恢复 `apps/app/next-env.d.ts`。

## 结果

- 详情写跟进：**已验收**（折叠/展开、富文本、类型切换留稿、联系人、附件与图片、取消、失败留稿、刷新读回）。
- 批量写跟进：**已验收（壳 / 交互 / 单客户写入）**。360px 紧凑弹窗、快捷文本、@ / 附件 / 图片、静态主联系人、日程行、取消/确定、失败留稿和刷新读回均已验；多客户弹窗已打开，但未执行多客户提交。
- AI 写跟进：**暂缓**。没有启用的后端/额度，未加入口。
- 关联业务数据、详情撰写内下次日程、详情快捷文本：**暂缓**，缺安全数据合同或数据源。
- 提及：**本地适配**。复选列表而非内联 @ 树；详情服务端过滤本人提及，批量服务端会写入本人提及行。QA 只有一个成员，详情只验证了 UI 状态跨类型保留，批量验证了提及行。
- 任务附件：**本地适配**。任务模式不展示附件/图片入口；已有附件时阻止切换任务，避免静默丢弃。
- 批量联系人：**本地适配**。没有 per-customer picker；使用公司 `primaryContactId`，无主联系人时保持为空。

## 未完成与下一步

1. 批次 1 剩余：关联业务数据、详情快捷文本、详情撰写内日程、批量按客户选择联系人；多客户批量写入与部分失败需单独 QA。
2. 批次 2：普通/高级筛选与表格设置，仍按 r53 详细计划的顺序执行。
3. 真实 AI 写跟进等额度恢复后单独验收，不伪造成功。
4. 关联业务数据先确定邮件关系和商机选择器的数据合同与权限，再实现。
5. 详情撰写内下次日程需要可重试/原子的创建合同，避免跟进已保存而日程失败时无回执。

更新顺序：本交接 → r53 详细计划状态 → 当前交接入口。历史未完成项不覆盖为已完成。
