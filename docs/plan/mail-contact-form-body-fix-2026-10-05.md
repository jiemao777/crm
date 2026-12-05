# 官网询盘正文为空：2026-10-05

## 原因

用户在本地打开「Glassware inquiry from Julio Doran」时看不到正文。当前工作库与原库均保存了邮件标题，但`body`、`bodyHtml`、`snippet`为空，附件为零；Ubuntu部署库没有这封邮件。

通过现有邮箱凭据，在IMAP只读模式下获取该邮件原件。读取前核对UIDVALIDITY，读取后核对RFC Message-ID和完整源长度。原件7150字节，纯文本正文692字符，没有HTML或附件。不是前端渲染问题，也不是原邮件为空。

`apps/api/src/google/mime.ts`的`stripQuotedHistory()`将单独的`From:`行当成历史回复分隔符。官网表单邮件以这个字段开头，于是正文被截成空字符串。Zoho与Gmail接收路径共用此函数。

## 修改

- 不再凭单独`From:`字段截断；无显式分隔符的Outlook历史需包含完整`From / Sent或Date / To / Subject`头部。
- 只有分隔符前存在正文时才截断，保留只有转发内容的邮件。
- 添加四项清理函数回归测试，以及一项经过Zoho完整MIME接收路径的表单正文保留测试。

## 单封数据恢复

只恢复本地工作库`crm_ingcho_preview_20261005_db2925`中的邮件`cmuvfb1ed0001kgu8c8ixttd6`，线程`cmuvfb1e40000kgu8vrv9y1e8`。原件和修改前字段备份在`.scratch/mail-body-investigation/`，属于私有调试材料，不提交或公开。

恢复脚本限制数据库地址和名称，核对原件SHA256、RFC Message-ID与标题，并要求旧正文、HTML和摘要仍为空；条件更新只改一行的正文和摘要。恢复后正文691字符（去掉原件末尾空白），`ConversationService.thread()`按原有访问规则返回完整正文。

原库`crm`与Ubuntu库未写入。没有修改邮件提供商原件、游标、已读状态、收件人或线程归属；没有发信、批量回填、创建AI任务或客户。

## 验证及运行状态

- 修复前：新增测试三项失败，能复现正文误删除。
- 修复后：MIME、Zoho接收与邮件入库测试39通过、0失败；API类型检查及定向Biome通过。
- 核对进程所有权后，仅重启本地API，使新接收规则生效；启动没有`--verify-receive`参数。前端与Agent未重启，Ubuntu未部署此API修复。
- 本地API健康200、登录页200、发信路由仍403。

详情服务返回验证不是用户浏览器鉴权验收；用户需刷新本地页面后重新打开该邮件。其他历史空正文尚未扫描或批量恢复。
