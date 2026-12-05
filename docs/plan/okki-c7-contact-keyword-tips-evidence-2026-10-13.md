# C7 原站“新增联系人”“关键词推荐”Tips：缓存证据与缺口（2026-10-13）

本轮只分析已有缓存，没有访问原站、发出新请求、写数据库或修改代码。C7 保持**待验收**，29 项计数仍为 1 已关闭、14 本地已验收但原站证据不可得、14 待验收，另列 M2c/C1 两项未知。

## 证据来源

- 非空响应：此前用户批准打开的私海客户详情，`GET /api/tipsRead/pull?scene=company&id=…&page_size=10&page_no=1` 的完整响应（3 条 feeds）与同次 `tipsRead/companyInfo`，保存在 `.scratch/okki-c7c14-20261013/body-n898-private.json`、`body-n899-private.json`（含客户数据，不提交）。本轮统计脚本 `.scratch/okki-c7c14-20261013/redact.mjs` 只输出字段类型和比较结果。
- 前端消费：缓存脚本 `6l.32b55260e9.js`（SHA-256 `093cf4ed60bddf76fc1a85de24732d53b53bf5d98d89d310f065a096fa064688`），`feed_type_id` 映射在 UTF-8 偏移约 58889；`ContactsInfoItem`（`tp`/`tu`，偏移约 43000–44200）；`WebsiteKeywordGoogle`（`eL`/`eb`，约 30081）及同组 Bing/Yandex/Naver/Discovery 组件。

## 新增联系人（feed_type_id 2.1.1.1）

| 项 | 证据 |
| --- | --- |
| 分发 | 2.1.1.1 不在 `feed_type_id` 映射表中，按 `type=13` 回退到 `ContactsInfoItem` |
| 外层 | `type=13`、`biz_type=3`、`origin=5`、`refer_type=0`、`biz_entity_id` 有值、`read_flag=0` |
| data | `name`、`type="new_customer_contact"`、`count`、`domain`、`emails[]`、`feed_type_id`、`company_hash_id`、`company_raw_name` |
| emails 项 | `id`、`value`、`domain[]`、`sources[]`、`providerName`、`confidence`、`customScore`、`newContact`、`linkedin`、`linkedinVipFlag`、`position`、`first_name`/`last_name`、`createTime`/`updateTime` 等 |
| 关联 | `company_hash_id` 与 `companyInfo` 一致；邮箱均属 `domain`；`company_raw_name` 为外部企业名称，与 CRM 客户名不同 |
| 界面 | 标题按 `count` 与外部企业名生成；描述“新增N位联系人，快去跟他/她联系吧”；整卡点击跳外部企业库 DX `/company/{company_hash_id}`；`data.type === "add_contact"` 时显示“补充到客户”；`type 13` 动作为以 `data.email` 打开写信 |
| 时间 | `origin_create_time` 2023-03-21 00:01:08，`create_time` 4 分钟后 |

结论：这是**外部企业数据库（DX）发现该企业有新联系人**的推送，联系人邮箱来自数据供应商（带来源、置信度、评分），通过外部企业身份 `company_hash_id` 与客户关联。它不是本地 CRM 新建联系人事件，不能用本地 `contact` 新增记录替代。

## 关键词推荐（feed_type_id 3.2.1.1）

| 项 | 证据 |
| --- | --- |
| 分发 | 3.2.1.1 → `WebsiteKeywordGoogle`；3.2.1.2–3.2.1.4 为 Bing、Yandex、Naver，另有 `DiscoveryKeyword` |
| 外层 | `type=17`、`biz_type=3`、`origin=4`、`read_flag=0` |
| data | `tags[]`（`tagType="KEYWORDS"`、`tagValue`、`tagValueLang`、`createTime`、`updateTime`）、`type="google_keyword"`、`company_hash_id`、`company_raw_name` |
| 界面 | 标题“为您推荐搜索关键词”，“Google 搜索潜在客户”，每个 `tagValue` 链到 `https://www.google.com/search?q=…`；无写操作 |
| 时间 | 关键词 `createTime` 2020-04-10；Tips `create_time` 2020-10-10 13:52:41，与同客户邮件类 Tips 创建时间同一分钟 |

结论：关键词来自外部企业数据集的网站关键词，按外部企业身份关联；Tip 的生成时间与同客户其他 Tips 同批，**推测**为客户与外部企业关联或批量生成时一并写入，但没有证据证明触发规则。

## 仍缺（不猜）

1. 服务端触发条件：何时生成、是否去重、是否只对私海、是否有年龄或数量上限、`last_view_feed_id` 的写入方式，均无证据。现有样本只有 1 个客户、各 1 条。
2. 外部企业身份匹配：本地没有 `company_hash_id` 等外部企业身份，也没有可信的外部联系人或网站关键词数据源。当前预览库 `company`/`companyEnrichment` 均无可用快照（见 [企业卡契约](okki-c7-enterprise-card-contract-2026-10-13.md)）。
3. 操作效果：“补充到客户”（`customerWrite/bindHashId` 等）、不感兴趣等写操作未调用，效果未知。

## 不实现的原因与所需授权

按规则不编造推荐依据。真实实现需要以下之一，均超出当前授权：

- **外部企业数据源**：选定可信的外部企业/联系人/关键词数据来源及其与客户的身份匹配规则（外部联调目前暂缓）。数据收集和匹配属于 `apps/agent`，不能放进 API。
- **由 Agent 研究生成**：用现有研究能力为客户发现联系人或关键词，需要开启后台 Agent 和研究提供方，并由用户确认这是“本地规则”而非原站算法（后台 Agent 目前关闭）。
- **更多原站样本**：再打开原站客户详情或新增联系人场景（每次自动写 `CreateAsyncTask`），只能补充样本，仍无法证明服务端算法。

在取得上述决定之前，C7 中这两类 Tips 记为“待验收：原站来源为外部企业数据库，本地无对应数据源”，不开发。
