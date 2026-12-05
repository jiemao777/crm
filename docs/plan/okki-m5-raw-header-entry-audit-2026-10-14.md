# M5 原始邮件头入口安全审查（2026-10-14）

M5原始邮件头入口离线审查：扫描515份缓存脚本，parseEml/getMailFile定位为file_id驱动的EML附件MailViewer预览，exportEmail为整封EML导出，getTimeZone/mailRead/time是按emails查询收件人时区；均非已证安全的原站邮件RFC头只读入口。Read命名不证明无副作用，未访问BSK/原站、未调用上述接口。原始Date/绝对时间、具名时区与精确午夜继续待验收，保留此前跨创建日补证；计数1/19/9，其他项暂缓，真实发信关闭。见[入口审查](okki-m5-raw-header-entry-audit-2026-10-14.md)。

## 离线定位

只使用已有缓存脚本，不下载新脚本、不连接浏览器或调用接口。rg枚举后扫描515份位于okki/source/script/c7c14相关路径的JS，包含多目录重复副本。关键词定位41处，其中很多是表格showHeader/getHeaderSetting或引用正文“Original/原始邮件”，不能作为RFC头入口。第二轮结合mailRead/mailWrite来源、parseEml/getMailFile、导出和时区调用点继续追踪。

| 候选 | 可定位的实际用途 | 结论 |
| --- | --- | --- |
| /mailRead/parseEml，模块Ky导出getMailFile | ma0.f446338b44.js UTF-16索引58228附近定义，68546附近导出；93.6869125585.js索引18768附近监听file变化，取upload_file_id/file_id/id，以file_id调用，处理timestamp*1000、subject/to/cc/bcc，交给MailViewer预览并支持附件图片预览 | 这是文件/EML附件解析和阅读路径，不是原站mail_id的RFC头专用查询；timestamp是该解析数据字段，不能关联现有近午夜原站ID。按本轮禁止正文/附件操作不调用 |
| /api/mailWrite/exportEmail?mail_id=... | cdv.e00a9d3a60.js索引149226附近，拖拽DownloadURL使用application/octet-stream、主题.eml与导出URL | 整封邮件导出，超出仅头元数据范围；Write名称也不能证明已读不变，不调用、不下载 |
| getTimeZone → /mailRead/time | ma0模块Ky中te=(0,a.b)("/mailRead/time")；z4.51f9ef87c4.js索引2853附近，以emails=original_email.join(;)调用，映射收件人timezone/time_show；nvy写信逻辑亦调用 | 收件人时区补充，不是邮件筛选时区或RFC Date；不因为time命名用来证明M5 |
| /mailRead/info、/mailRead/mailContentList | 同模块分别K、H定义，阅读/内容接口 | 当前未证明只返头或不伴随正文/已读动作；不打开阅读页、不猜参数调用 |

索引为JavaScript字符串UTF-16字符索引，不冒充文件字节偏移。上述文件SHA-256见.scratch/codex-m5-rawheader-entry-review-20261014.json，支持复查定义及调用点。

## 安全门槛与结果

用户要求先确认不会打开正文或改变已读，再用BSK补验。缓存没有提供满足这一条件的原始邮件头专用入口：缺mail_id到RFC Date/Received头的明确响应契约及无已读副作用证明。Read前缀、GET方法、匿名函数导出或能在DOM过滤结果，都不能证明服务端无写入，也不能把收到正文后不打印视为未打开正文。

所以本轮不创建BSK会话、不触发原站请求，也不调用导出或附件预览。没有临时浏览器/样本/数据库需要清理。未发现安全入口仅是当前缓存、搜索及调用点覆盖下的结论，不声称原站永远没有该功能；脚本有压缩/多语言key、缺其他懒加载块与后端代码，语义覆盖partial。

## 验收状态

保留[跨午夜接收/创建日证据](okki-m5-cross-midnight-source-verification-2026-10-14.md)：9月26日接收/27日创建的同ID在26日命中、27日排除，read_flag未变。该证据支持显示接收日，不证明RFC发送日期、具名时区或数据库实际字段。

M5仍待原始邮件头/绝对时间与原站ID关联、精确午夜和历史夏令时证据。后续可以提供现成同ID的Date/Received元数据与筛选回执；如改变范围允许整封EML导出/阅读，应另明确动作及已读/数据影响，当前不请求扩大授权也不执行。只需要时间头和标识，不需要正文、附件或账号密码。

本轮仅写私有审查投影与文档，无产品代码、测试重跑、迁移或发布。当前预览仍.next-codex-m4-identity-20261014；真实发信、自动同步、后台Agent继续关闭，其他项暂缓。29项1/19/9，两个未知另列。
