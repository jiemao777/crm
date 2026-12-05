# M5 新只读邮件头入口查找：第二轮（2026-10-14）

M5继续BSK只读入口查找：自有eoyo只查询已有pageRead/mail配置，HTTP200/code0；返回mail_timezone=1，经缓存调用链确认是时区信息展示开关，不是具名时区或UTC偏移。配置字段未发现RFC头入口，仍未找到可确认不取正文/不改已读的mail_id专用路径；不调用info/content/parseEml/exportEmail，不打开阅读页。eoyo已关闭，原始头继续缺证据待验收，计数1/19/9，真实发信关闭。见[第二轮只读查找](okki-m5-readonly-header-discovery-r2-2026-10-14.md)。

## BSK实际观察

用户要求只读查找，不打开正文、不改已读、不导出EML。自有会话eoyo原生导航此前已从脚本定位的GET /api/pageRead/mail，这是邮件页面配置入口getMailConfig；没有导航完整邮件列表/阅读页，避免内容自动预取。仅对配置DOM作字段名/类型投影，再读取mail_timezone开关，未返回账户凭据或邮箱值。

捕获d25991e87b836:n1，HTTP200/code0。data包含version/mail_settings/is_bind_email/user_mail/user_mail_list/need_review/mail_translate_switch/mail_timezone/mail_archive。仅出现source_user_mail_id候选名，是账户来源关联而非邮件头。没有看到RFC Date/Received、epoch或按mail_id查询头的入口描述。

mail_timezone实际值1。ma0.f446338b44.js的SetMailConfig把它并入mailSettings；nvy.11a1fc9ab0.js在索引18001附近以1===Number(mailSettings.mail_timezone)控制hasTimezone显示，86386附近映射showRealTime。它是功能展示条件，不能由1推出UTC+1、UTC+8、Asia/Shanghai或日期筛选时区；不把名字带timezone当作绝对时间证据。

## 未采取的路径

原先parseEml是file_id的EML附件预览，exportEmail为整封邮件导出，mailRead/time为emails收件人时区；均非已证RFC头专用接口。info/mailContentList可能返回正文或关联阅读行为，没有验证无副作用的契约；不通过参数猜测、POST重放、请求拦截来绕过限制。没有执行缓存脚本，只有字符串调用链核查。

范围是现有缓存及本次配置入口，未穷尽未加载脚本和后台接口，不能断言原站不存在其他头入口。没有找到能满足安全条件的原始头路径，故未取任何真实邮件的RFC头，未继续复测已有近午夜样本。已有接收日/创建日跨午夜补证保留，绝对时区与精确午夜仍不升级为已验。

## 证据及清理

.scratch/codex-m5-header-discovery-r2-*保存配置字段/开关投影、脚本匹配、请求列表。捕获dropped_requests=0，在当前任务主框架记录到原站配置GET和favicon；其他为浏览器扩展/资源，不能作为全浏览器或worker副作用审计。未在此记录窗口看到原站写请求，但Read/GET本身不证明服务端实现完全无副作用。

停止eoyo回执stopped=[eoyo]、failed=[]；没有新客户/分组、邮箱样本、账号、数据库或迁移，无生产代码或发布。当前预览仍.next-codex-m4-identity-20261014，真实发信/自动同步/后台Agent关闭。M5原始头保持缺证据待验收，C6缺隔离测试客户与执行授权，其他项暂缓，29项1/19/9，两未知另列。

后续需要现成同原站ID的原始日期头/绝对时间材料，或能证明无正文/已读副作用的新接口契约。不反复查询同配置冒充进展，也不要求当前扩大阅读或导出授权。
