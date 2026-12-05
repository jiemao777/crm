# M5 原站阅读页邮件头核查（2026-10-14）

用户授权：在原站搜索结果页打开一封已读邮件，查找"查看原文/邮件头"入口，只记录 Date/Received 时间和邮件 ID；不导出 EML、不发信、不进客户详情。BSK 自有会话 hifq，已关闭。

## 结果

- 样本沿用此前跨午夜样本 ID 105813043210209（Instagram 通知邮件，收件箱）。直接打开 `/pro/mail/search?sender=…&start_date=2026-09-26&end_date=2026-09-26`，命中 1 封，点击阅读。
- 阅读页"详细信息"展开后只有发件人、收件人、大小；时间只显示 `09-26 23:54`，悬停没有完整时间或时区提示。
- 阅读页更多菜单共 20 项：回复、回复全部、带附件回复、带附件回复全部、转发、作为附件转发、分发、设置备注、待处理、标为未读、标记为、新建收发件规则、移动到、导出邮件、建为客户跟进、新建日程、标为垃圾邮件、删除。**没有"查看原文/显示邮件头"入口**，唯一接近的是"导出邮件"（整封 EML），按约定未点。
- 阅读页自身加载的 `GET /api/mailRead/info?mail_id=105813043210209` 响应（已捕获，未另发请求）只含 `receive_time=2026-09-26 23:54:45`、`create_time=2026-09-27 00:03:24`、`update_time=2026-09-29 11:51:52`，均无偏移；`plan_send_timezone`、`receive_origin_sender` 为空，发件/收件卡片 `timezone` 为空；没有 RFC Date/Received 字段。

结论：原站界面和阅读接口都不提供原始邮件头。M5 的 RFC Date、具名时区、精确午夜证据仍只能来自用户提供的现成材料或另行授权的 EML 导出。M5 仍待验收，计数 1/19/9 不变。

## 原站副作用

- `read_flag` 打开前 1、之后用 AdvanceSearch 复查仍为 1。
- 原站非 GET 请求：`UserWrite/saveUserSetting`（USER_LANGUAGE，预期）、`AiAgentWrite/CreateSalesAssistantAnalysisTask`（打开阅读页自动触发销售助手分析，参数为发件人/收件邮箱，`trigger_type=1`；返回 `task_id=0, is_new=0`，未新建任务）、`customerRead/adviceCount` 与两次 `aiAgentRead/ConversationHistory`（读接口用 POST）。
- 捕获共 586 请求，停止时缓冲丢弃 39，不是完整写入审计。

回执：`.scratch/claude-m5-reading-view-20261014.json`（只含 ID、时间字段与请求清单，不含正文）。含正文的临时响应已删除。真实发信、自动同步、后台 Agent 继续关闭；预览未变。
