# M5 日期依据缓存补证（2026-10-14）

M5缓存日期补证：离线核查4715份JSON/HAR，邮件时间投影292处未找到可关联原站的绝对时间；另有本地Zoho原始邮件Date/Received偏移，但无法与原站关联。历史请求df28fbb8b0a8d:n2240筛选7月1日命中ID102707981886718，其receive_time为7月1日、update_time为7月2日，可排除该样本单按更新时间自然日筛选；不能确认接收/创建/邮件头日期及具名时区。无网络、业务代码或发布变化，M5待验收及1/17/11不变，真实发信关闭。见[缓存日期补证](okki-m5-date-cache-verification-2026-10-14.md)。

## 方法与范围

仅用 rg 枚举 .scratch 的 JSON/HAR，解析已有嵌套 JSON 文本和邮件记录时间字段；未执行缓存中的脚本，未访问原站、真实邮箱或预览数据库。按 REA 历史证据规则区分请求时间、HTTP Date、邮件时间与本地样本。

4718份候选输入，4715份解析成功，292处含邮件身份及时间的记录；没有达到24MiB/200万节点限制的输入。3份解析失败：codex-closeout-health.json、codex-closeout-health-final.json、okki-batch3-20261013/advsearch-kisel-private.json。未把重复缓存当成不同邮件。该数量包含本地与历史原站记录，不能称为4715份原站响应。检测覆盖直接日期字段、dateFields和内嵌JSON；不等同完整解码所有二进制/base64、JS脚本或所有可能的邮件模型。

## 可以确认

已有缓存 .scratch/okki-m5-recipient-20261013/network-cc-self-private.json 中，原站请求 df28fbb8b0a8d:n2240 为 mailRead/AdvanceSearch，start_date=end_date=2026-07-01；HTTP200、code0、count1。唯一邮件ID102707981886718，receive_time=2026-07-01 20:40:42，update_time=2026-07-02 16:39:51。完整请求/响应关联、日期条件、计数及同一邮件ID已用离线断言核实。

因此这一样本不能解释为“只按返回update_time的自然日做日期筛选”。receive_time与搜索日一致，但没有与创建时间、邮件头发送日期或绝对时刻相互区分的对照，不能进一步声称筛选必用receive_time。缺少7月2日同条件反向结果，不外推该样本7月2日一定不命中。

文件SHA-256：cdd764277a457dd42e7b4b427a9753001c27c884fddd792a2a7cc8da6312001a。可复核投影与断言结果：.scratch/codex-m5-date-cache-20261014-verification.json；邮件时间投影及跨日期候选在同前缀私有JSON中。24处接收/更新跨日记录只是候选，很多来自未设置日期的搜索，不能据此证明日期过滤规则。

## 绝对时间证据的限制

扫描到的原站邮件时间均没有偏移或epoch。两封近午夜样本的create_time/receive_time/update_time仍在同一自然日，不足以区分字段。

已有 .scratch/mail-body-investigation/julio-original.eml 的Date为Mon, 5 Oct 2026 10:46:25 -0500，Received头含-0700/-0500；这是确有偏移的邮件证据。其original-metadata.json与before-row.json指向本地cuid邮件，历史inspect.ts表明来自本地Zoho映射。仅阅读缓存头部和脚本文本，未执行IMAP脚本。没有与crm.xiaoman.cn邮件ID及搜索回执的关联，故不能用于原站M5；发件Date也不等于收件时间。

REA离线inspect_web_network_capture核查已有address-hyphen-metadata.har（SHA-256 00aed4c34968fb22cd44ee55d67028e3b937c8be7248c02b0e94119fe91b20a7，4个记录，选择ordinal0）。它是BSK元数据投影，只含查询/计数，没有原响应头或正文；startedDateTime是请求发生时间，不能当邮件时间。完整REA回执保存在.scratch/codex-m5-date-cache-20261014-rea-evidence.json，authority为historical-reference，runtime_attribution未知，Recorded URLs never fetched。

## 保留待验收

原站具名时区、精确午夜起止、历史夏令时、实际筛选时间字段仍缺证据。当前服务器now相对HTTP Date为UTC+8的既有观察继续保留，不升级为筛选时区结论。没有发现需要修改本地代码的证据，未重复已通过测试或发布。验收表仍1已关闭/17本地已验收原站证据不可得/11待验收，两个未知另列。

本轮无浏览器会话、测试库、样本或后台任务，不需要清理业务记录；新文件仅为审计脚本、私有证据及文档。当前预览保持.next-codex-m4-identity-20261014，真实发信、自动同步和后台Agent继续关闭。
