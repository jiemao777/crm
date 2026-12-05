# 客户页面交接 r47：接管构建、原站对照与实际页面验收

日期：2026-10-19（America/Los_Angeles）。用户已明确授权接管当前预览、按当前工作区构建、处理失败测试、完成十二项对照并直接修复差异。

## 当前交付版本

| 项目 | 实际值 |
| --- | --- |
| 主预览 | http://localhost:3200/ingcho/companies |
| 构建目录 | `apps/app/.next-customer-takeover-r47-final` |
| BUILD_ID | `jDdWBkb9ePCTxioT-1sBV` |
| 进程 | supervisor 20228 / API 41716 / App 66464 |
| 数据库 | `crm_ingcho_preview_view_86b1264bc6b281e0`，55440 |
| 业务摘要 | 客户 27、联系人 25、邮件 1063、邮箱 1；最终切换前后数量与内容摘要一致 |
| 数据库迁移 | 172；本轮补应用 1 个已有迁移，见下文 |
| 安全配置 | 四个发送/自动同步/后台任务开关均 false；未启动 Agent；根 `.env` 未改 |
| 测试 | app 449 pass / 0 fail，10968 断言，90 文件 |
| 类型检查 | app、api、ui 全部通过 |
| 构建 | 主预览与隔离 QA 均生产构建成功，`next-env.d.ts` 已恢复 |

原站为已登录的 `crm.xiaoman.cn`。本轮使用 Chrome 实际页面检查，未再依赖原有的借用浏览器阻塞路径。接手时预览实际已是 r46，并非 r45 报告里的旧 owner 构建；没有覆盖未知进程。构建、进程身份检查、切换回执见 [证据目录](../../.scratch/customer-takeover-r47)。

## 本轮确认并修复的问题

1. **详情标签顺序**：原站实际存在“数据分析”，位置在 AI 背调之后、文档之前。r46 把它视作本地额外能力并移到助手后面，判断有误。本轮修正 `customer-detail-tabs.ts` 及对应顺序断言；深链接标识不变。
2. **批量标签搜索空白**：存在标签但搜索无匹配时原来没有任何反馈。`customer-bulk-tags.tsx` 复用派生筛选结果，增加“没有匹配的标签。”；真实 QA 页面在 390px 下已确认。
3. **固定列真实滚动失败**：原来的隔离用例没有覆盖可点击行的样式叠加。行强调样式的 `td:first-child { position: relative }` 覆盖选择格 sticky；关注列未固定又使名称在开始滚动时左移 32px。本轮在 `data-table.tsx` 的固定选择格写明 sticky 定位，并在 `companies-table.tsx` 固定关注列，使名称偏移包含它。最终页面横移 **676px** 前后，三格 x 坐标均为 **344 / 392 / 424**，不再滑走或跳动。见 [固定列最终截图](../../.scratch/customer-takeover-r47/list-fixed-verified.jpg)。
4. **联系人动态读取失败**：真实联系人详情触发 `public.activityContact` 不存在。检查发现工作区已有迁移 `20261019110000_activity_contact_links` 尚未应用于当前本地预览库。对指定数据库完成完整备份、核对唯一待应用迁移后执行迁移；客户、联系人、活动数量未变。重新打开联系人动态，5 封关联邮件正常显示，最终切换后的页面再次验证通过。

本轮代码变动限于上述三个 UI 修复及标签顺序测试。没有回滚工作区其他改动，没有提交 Git。

## 四个历史失败测试的处理结论

接手时 r46 已修改过这四项，本轮首次全量运行即为 449/0。随后结合原站复核：

| 旧失败 | 本轮结论 |
| --- | --- |
| 标签顺序 | 更正 r46 的错误判断，按原站把 analytics 放回 research 与 documents 之间；更新预期并重跑 |
| 详情左栏尺寸断言 | 保留 424px 左栏及现有断点断言，真实桌面页面检查 |
| 空字段占位文案 | 保留不渲染虚构占位的断言，真实资料页检查 |
| 资料卡标题和本地资料标识 | 保留符合现有本地资料能力的断言，不伪造原站外部数据 |

最终再次全量运行 **449/0**，不是只重跑四个失败用例。

## 十二项对照与实际页面覆盖

下表的“检查”指实际打开和操作展示状态；不代表执行了客户转移、合并、发送邮件等业务提交，也不代表原站全功能逐像素复刻。所有截图文件位于 `.scratch/customer-takeover-r47/`。

| 项 | 原站对照 | 本地实际验收与结果 | 主要截图 |
| --- | --- | --- | --- |
| 1 弹窗非空状态 | 标签、分组、转移给、重新分配、公海原因弹窗 | QA 有 12 标签、8 分组；标签选择/搜索/无结果，分组搜索并选中，成员无结果，公海原因必填及选中后按钮启用；均取消未提交。修复标签无结果反馈 | `source-bulk-tags.jpg`、`source-transfer.jpg`、`source-reassign.jpg`、`source-pool.jpg`、`qa-tags.jpg`、`qa-groups.jpg`、`qa-pool-reason.jpg`、`tags-no-result-mobile.jpg` |
| 2 列表交互 | 原站列表密度、公司名强调及行菜单 | 主库 27 客户；第 2 页 7 条、末页下一页禁用；50 条/页后恢复 20；横向实滚发现并修复固定列。最终列表 20 行正常显示 | `list-final.jpg`、`list-page2.jpg`、`list-fixed-verified.jpg` |
| 3 筛选和列设置 | 原站普通筛选与列表设置面板 | 客户分类与负责人组合筛选显示 0 条和清除计数；清除后恢复 27 条。隐藏邮箱列、刷新验证持久化，再恢复。设置面板按本地可用字段展示 | `source-filters.jpg`、`source-columns.jpg`、`list-filtered.jpg`、`columns-persisted.jpg` |
| 4 新建和编辑 | 原站 840px 新建抽屉、公司/联系人分区 | 实际打开新建与集中编辑，填写国家/城市、选择负责人、检查空名称禁用新建；取消。最终 1024px 表单无页面横溢出；新建链接键盘激活正常 | `source-create.jpg`、`create.jpg`、`edit.jpg`、`create-1024.jpg` |
| 5 详情顶部和侧栏 | 原站长公司名、标签、跟进人、双栏和详情菜单 | SnapSpice 详情、资料卡和标签页实际打开；更正分析标签位置。424px 左栏、16px 分隔的既有实现继续使用；移动端堆叠 | `source-detail.jpg`、`source-activity.jpg`、`source-detail-menu.jpg`、`mentions.jpg` |
| 6 联系人 | 原站详情 2 位联系人、主要联系人提示 | 本地主要联系人标记、新建联系人空表单、联系人详情、概览内联编辑入口；修复迁移缺失后动态显示 5 封邮件。内联编辑退出，未改联系人 | `contact-add.jpg`、`contact-fixed.jpg`、`contact-final.jpg` |
| 7 跟进 | 原站详情编辑器及批量写跟进弹窗 | 本地详情 @成员选择与清空；批量跟进正文、字体工具栏、附件入口、下次日期选择和确认按钮状态实际打开；取消未保存 | `source-followup.jpg`、`source-bulk-followup.jpg`、`mentions.jpg`、`qa-followup.jpg` |
| 8 邮件 | 原站真实邮件详情、完整正文和附件 | 本地主邮件列表/详情、5 封会话、正文附件、写邮件收件人及抄送密送、主题/工具栏/附件/发送禁用原因；空草稿已丢弃。390px 邮件详情无文档横溢出 | `source-mail-detail.jpg`、`mail-detail.jpg`、`compose.jpg`、`mail-mobile.jpg` |
| 9 订单、文档、历史 | 原站真实订单、38 个文档、历史列表和字段展开 | QA 12 订单、23 文档、23 历史事件；文档/历史下一页各 3 条；历史前后值展开；文件夹筛选得到 1 条；上传面板实际展开，未上传 | `source-trade.jpg`、`source-documents.jpg`、`source-history-expanded.jpg`、`qa-orders.jpg`、`qa-documents.jpg`、`qa-history.jpg`、`documents-upload.jpg` |
| 10 数据分析 | 原站时间筛选、分析分类和邮件统计 | QA EUR/USD 非空销售数据、按周切换、取消状态空态、趋势表格视图；本地主库 390px 页面不溢出。使用本地数据和统计定义，不伪造 EDM/聊天数据 | `source-analytics.jpg`、`qa-analytics.jpg`、`qa-analytics-empty.jpg`、`analytics-table.jpg`、`analytics-mobile.jpg` |
| 11 菜单与二级界面 | 原站行菜单、详情菜单、批量标签/字段/跟进/转移/重分配/公海 | 本地详情菜单、合并候选与逐字段预览实际打开；批量星级字段选择 3 星后确认可用；权限不具备的共享/回收站保持禁用。未确认合并 | `source-row-menu.jpg`、`source-bulk-fields.jpg`、`qa-fields.jpg`、`merge-preview.jpg` |
| 12 全局回归 | 同一环境检查系统中文字体栈、14px 文本、400 字重、约 22px 行高 | 桌面 1408、表单 1024、手机 390；列表固定列、邮件、分析、标签弹窗；最终主页面 console 无捕获到的 error/warn；app/api/ui 类型检查、449 测试及两套生产构建通过 | `list-final.jpg`、`create-1024.jpg`、`tags-no-result-mobile.jpg`、测试日志与构建回执 |

### 字体测量口径

原站标签正文 computed style：14px / 400 / 22.001px。本地对应控件和表单标签：14px / 400 / 22px。两者系统字体栈从 `-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, PingFang SC, Hiragino Sans GB, Microsoft YaHei...` 起一致；原站前置 `Monospaced Number`、`Chinese Quote`。这里记录的是浏览器计算 CSS 栈，不宣称逐字形实际命中字库或不同操作系统渲染完全一致。

## 对旧缺口记录的更正与能力边界

- **r44 的三个推测不成立为当前修复依据**：实际原站当前账号的详情菜单无“导出”，行菜单无“删除/复制链接”。不凭猜测添加入口，也不将当前账号观察推广到所有权限账号。
- 原站跟进的关联业务、AI 写跟进、WhatsApp、一键营销、EDM/聊天分析、外部企业资料、完整高级筛选字段等，仍不是本地等价能力。本轮检查布局与已实现流程，没有伪造数据或新增外部集成。
- 本地保留助手、联系人、自定义字段等额外标签，排在已核对的原站标签之后。跟进编辑、统计筛选及权限提示的部分结构属于本地能力适配，**不能称十二项全部实现了原站全功能**。
- 没有验证真实客户的写入提交、真实邮件发送、真实上传、客户转移、合并或删除。它们不属于此次只读视觉验收的成功声明；已有隔离合同/服务测试证据仍见 r30–r43。
- 浏览器初始新建按钮的坐标点击受到视口映射影响，最终通过真实键盘激活链接打开表单。没有据此误改业务路由。截图和 AX 有时延迟一个采样周期，最终状态采用后续稳定观察。

## 迁移、隔离数据和清理

主库迁移备份：`C:/Users/Chen/AppData/Local/Temp/aicrm-customer-takeover-r46/preview-before-migration.dump`，SHA256 `0f0ad573fc34d874f9d201572fa506a20d22e21bfca92d5fda317d2054d600a6`。备份不入 Git；迁移回执在同目录 `migration.json`。仅应用已有建表迁移，没有更改根环境配置。

非空状态复用独立 QA：App 3320 / API 3012 / PostgreSQL 55441，库 `crm_nonempty_20261019_b7a50190b4c64a2ba02fac189b510036`。最终 QA 构建 `.next-customer-takeover-qa-r47` / `4wJoaT8Az0619jiy4HZNN`，App 19100、API 64124。额外标签、分组、公海原因、文件夹均为该库的 `qa47-*` 合成夹具，主库无此夹具；保留供复验。

浏览器源站检查标签已关闭；设备视口覆盖已恢复；本地客户列表保留作为交付页。弹窗均取消/导航退出，未提交客户业务操作；写邮件的自动草稿已丢弃。旧构建与备份保留用于回退，没有清空他人的工作区改动。

## 后续接手

以本页和 `.scratch/ingcho-local-runtime.json` 为当前事实，不再使用 r45 的“被占用”阻塞结论。r46 的 analytics 排序和只凭 sticky 类判定固定成功已被本轮实测纠正。无需为本轮再次申请接管权限。
