# 自发自收邮件的收件箱显示修复

用户在本机发送主题为`test`的邮件给自己的Zoho邮箱，发送成功但CRM收件箱不显示。

已核对该次发送为SMTP ACCEPTED；只读IMAP按Message-ID查询确认已发送邮件UID164、收件箱UID796均存在。CRM按RFC Message-ID去重后保留了OUTBOUND方向和已发送文件夹，收件箱查询只接受INBOUND，导致真实收到的同一封邮件被隐藏。

修复在`MailIngestionService.mergeExisting`中识别自发自收副本，验证新文件夹属于当前用户的INBOX后保留其文件夹和UID；后续已发送副本不覆盖收件文件夹。收件箱列表同时接受已同步的INBOX邮件，保留OUTBOUND方向使其继续出现在已发送列表。没有复制邮件、改变发送结果或执行数据库迁移。

现存目标邮件通过只读IMAP取得并核对原始来源后，用修复后的入库服务合并，补正收件文件夹和UID。没有修改远端邮箱或重发邮件，也未调用Agent模型。

验证：自发自收合并回归测试修复前失败、修复后通过；入库与Zoho MIME共13项测试通过，API类型检查与三个变更文件Biome检查通过。真实工作库的实际列表查询修复前收件箱false/已发送true，补正后两者均true。只重启本机API加载修复，App与Agent保留，Ubuntu未部署。

诊断脚本保留在忽略目录`.scratch/inspect-self-mail.ts`。`--imap`只读核对来源，`--assert-inbox`只读验证实际列表；`--repair`会合并最新自发自收邮件，只应在确认目标后使用。运行证据保存在Temp的`aicrm-ingcho-preview/self-mail-final-checks.json`。
