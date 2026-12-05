# 客户抽屉动态复现

## 当前：原站逐封时间轴 r10

用户明确否决r9自主折叠方案，要求动态与原站同样的呈现方式。r10已替换：撤去“展开会话历史”和逐封摘要按钮；取当前已加载活动关联的真实邮件，将各会话邮件合并、去重并按sentAt全局倒序，再依个人时区按年份分组。底层会话、数据及其详情入口不变。

每封直接显示方向图标、时间、收发人、浅灰主题/摘要卡；图片和文件分开，默认首张真实图片及最多两份文件，独立展开全部图片/附件。主题链接进入原邮件会话。权限隔离缓存、读取错误重试与附件鉴权保留，不加载无下载权限的图片。

全部/邮件的旧计数是聚合会话数，不能拿它冒充邮件封数，现暂不在这两个分类旁展示；年份明确显示“已加载”真实行数。分页仍按原活动接口加载，当前页之外的邮件尚未获取，不承诺全库精确年度总数。AI/跟踪统计仍不编造。

构建 `.next-customer-activity-r10` / `F-ZULGLK5MGHUKVgKIRyR`。类型检查、21测试73断言、构建切换通过；包含跨会话交错顺序、去重、跨年分组测试。根.env不变、业务摘要不变、四旗false。

bsk自有会话jsud验收SnapSpice：直接5个邮件行，日期依次10月4日20:00、10月2日22:21/14:33/14:20/07:44；年份已加载5，无历史折叠控件。初始两张图片，展开第二封的4张图片后共5张；年份关闭后checkVisibility确认0条可见。390px文档宽390，五张卡均宽316，无横溢出。证据 `.scratch/customer-activity-r10/`：`mail-timeline.png`、`mail-phone.png`已实际查看，对照源站`attachment.png`；另存`mail-attachments.png`、`year-collapsed.png`。即时getClientRects在details关闭的首帧曾返回5，未作为验收结果，以后续截图及checkVisibility=0为准。会话已停止，未提交数据或部署远端。

新增CustomerActivityFeed统一协调当前页会话查询与混合活动排序；原r9折叠组件未再被客户动态引用。以下r9/r8仅为历史记录，不再代表当前界面。

## 最新：历史会话密度修正 r9

用户反馈历史会话杂乱后，改成最新邮件完整卡片、历史邮件逐封折叠摘要。展开单封才挂载完整正文和附件内容；附件默认首个文件名+总数量，无自动缩略图，点展开附件才显示图片。

当前运行 `.next-customer-activity-r9` / `tKY-6LmGIIErt4AqZ0jpE`。22测试78断言、类型检查与构建通过；切换业务摘要不变、四旗false、根.env不变。

bsk会话hcuy只读验收SnapSpice：展开历史后4行、0封展开、邮件卡1个、图片0；打开第一封后邮件卡2个、首个附件1个、图片0；展开该封附件后4个附件/4张图。手机390px文档宽390，无横溢出，4条历史仍默认关闭。切换桌面/手机因Sheet/Drawer重挂载会重置展开状态；第一次手机scroll-to未找到行，重新展开后验收通过，早期截图保留。截图 `.scratch/customer-activity-r9/history-collapsed.png`、`history-phone-settled.png` 已查看。未提交数据；会话已停止。共享折叠组件 `customer-mail-history.tsx` 使用原生button、aria-expanded/controls，关闭时不挂载正文/图片。

下方r8为上一阶段记录。

依据 `.scratch/source-activity-bsk/FINDINGS.md`，视觉延续用户已批准的自主设计图。最终本地构建 `.next-customer-activity-r8` / `oAiP3V6CG0UoO9Ruoz4ug`；API/App-only，未部署远端。

## 已实现

- 客户动态按写跟进、计划日程、历史分类、年份时间轴排列；日程不再位于写跟进之前。
- 年份使用原生details/summary可键盘折叠；标注“已加载”数量，保留分页加载旧记录，不冒充全量年度总数。邮件年份按个人邮件时区；全天会议按存储的UTC日历年份。
- 分类继续使用已有真实类型和URL参数，零计数明确显示；刷新重取分类/动态以及邮件会话缓存。失败展示重试，不显示虚假空态。
- 邮件卡片展示最新可读邮件的收发方向、时间、发件人/接收人、主题、摘要；会话历史可展开，按sentAt排序，不假设接口返回顺序。不改本地会话聚合语义。
- 有权限时显示附件链接、大小、图片缩略图及展开全部附件；使用现有鉴权下载/预览路由，未获取远端邮件图片。无下载权限时只显示文件名，无附件URL或自动请求。
- 保留原联系人/询盘关联入口；邮件查询按权限身份隔离缓存，读取权限失效或错误不展示旧内容。
- 写跟进复用现有可提交的记录表单及权限，补充中文输入法组合键保护。本轮没有提交记录或发送邮件。

## 实际验收

- 20测试、70断言，类型检查和两次独立构建通过。最终r8与切换前业务四表摘要一致，根.env不变；发送、发送队列、自动同步、Agent后台四旗false。
- 使用bsk自有会话sxic查看本地SnapSpice；年份开/合、展开会话历史4封、展开附件均通过。共5封真实邮件、5个图片附件；5张图片全部complete且naturalWidth>0。
- r7截图 `activity-desktop.png`、`mail-attachments.png`、`activity-phone.png` 已实际查看。1536×1024和390×844均无文档横向溢出；手机邮件卡宽324px。
- r8仅补刷新邮件缓存；重新导航最新构建、点击刷新和邮件分类成功，URL包含timeline=email，真实邮件卡1个。最终截图 `.scratch/customer-activity-r8/final-activity.png` 已查看。
- bsk会话已停止；未借用或关闭用户标签。

## 有意保留与未复现

- AI写跟进、聊天旅程、谈单卡点、AI邮件总结没有本轮可用后端，不做假按钮，也不恢复暂停Agent。
- 邮件打开次数/地点不在当前会话接口中，不编造数字。
- 分类沿用全部/备注/邮件/会议/待办/已完成，不假装已有聊天记录同步或原站其它分类。
- 当前写跟进保留通用记录种类；原站的模板选择、搜索/复合筛选/排序控件未在本轮实现。
- 本轮是真实已存在邮件及只读交互验收，不是所有角色权限、PDF下载、跨年多分页或真实跟进写入的全链路验收；附件鉴权使用已有服务合同。

## 文件

共享UI `packages/ui/src/components/customer-activity.tsx` / `.css`；逻辑 `apps/app/components/crm/timeline/customer-email-activity.tsx`、`timeline.tsx`、`timeline-entry.tsx`、`activity-composer.tsx`；分组工具 `apps/app/lib/customer-activity-groups.ts`；时区复用 `apps/app/lib/use-mail-date-time.ts`；入口 `company-sheet.tsx`。
