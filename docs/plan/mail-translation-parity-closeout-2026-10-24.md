# 邮件翻译对齐与实际验收

2026-10-24 完成普通邮件和下属邮件的正文翻译对齐。

## 原站实测

- 普通邮件：SAP Ariba Certificate Renewal (EVC4210262)。
- 下属邮件：RE: Dear Monica。
- 两处均实际请求翻译并显示中文结果，不是仅检查入口。
- 源语言固定自动识别；目标语言依次为英文、中文、俄语、葡萄牙语、西班牙语、法语、日语、土耳其语、阿拉伯语，默认中文。
- 点击翻译后显示正在翻译，成功后在原正文位置展示译文，操作变为显示原文。
- 显示译文期间切换目标语言保留当前译文；恢复原文后再次点击翻译才使用新语言。

## 实现

普通邮件和下属邮件共用 TranslatedThreadMessage。翻译服务只接收经过邮件归属和读取权限检查的正文。下属权限在请求模型前和返回结果前各检查一次。

Agent 翻译 HTML 文本节点并复用原来的结构、链接和图片引用；模型返回的文本会转义，最终仍经过原邮件正文渲染器的清理。不会创建草稿、发送邮件或覆盖原始正文。超长正文和服务错误会明确失败，不截断后冒充完整译文。

## 验收结果

- 本地普通邮件：Re: Re: RFQ – SnapSpice Modular Spice Jar System – EU Market，真实模型中文翻译成功，长引用历史保留，恢复英文原文成功。最终生产构建再次实际翻译成功。
- 下属邮件：现有本地账号没有可用的下属读取权限，因此使用真实 SubordinateMail 组件和合成邮件，调用实际 Agent 与已配置模型。中文和法语均实际返回，数量 24、价格 USD 3.50、交货日期、表格、链接和 CID 引用保留。
- 下属验收没有修改真实账号权限；权限撤销后正文和译文一起消失。服务权限测试覆盖请求前拒绝及请求期间撤销。
- 1440×1000 桌面和 390×844 窄屏检查通过，最终页面浏览器错误日志为空。
- 语言列表九项均检查；实际输出验收覆盖中文和法语，没有声称九种语言全部逐一校译。
- 12 项测试、30 个断言通过；App、API、Agent 类型检查通过；最终 Next 构建通过。

## 本地运行与证据

最终构建目录 `.next-mail-translation-20261024-r3`，构建 ID `fkXGXEMDUb8xY6CxHHV73`。Windows 保留端口范围占用了旧 Agent 端口 2012，本地隔离运行配置改用 20120。根 `.env` 未改变，发送、自动同步、队列和后台 AI 任务保持关闭。

证据目录：`C:/Users/Chen/.codex/visualizations/2026/10/22/01a16477-6e7d-79a0-8019-d46043742f4f`。

- `translation-source-result.png`、`translation-source-subordinate.png`：原站实际译文。
- `translation-local-ordinary-final.png`：最终本地普通邮件实际译文。
- `translation-local-subordinate-zh.png`、`translation-subordinate-narrow.png`：下属组件实际中文译文。
- `translation-subordinate-live-probe.json`：中文、法语实际模型调用记录。
- `translation-live-result.json`：真实模型 HTML 结构保留检查。
- `translation-build-r3/main-build.json`：构建与环境未改动回执。

下属浏览器合成验收入口通过测试服务的 `--live-translation` 显式启用，只翻译服务端固定合成邮件。默认测试模式仍拒绝该请求，其他修改请求保持拒绝。
