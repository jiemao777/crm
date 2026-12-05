# C7 企业信息卡：缓存源站契约与本地缺口

最新进展：用户已明确选择本地保存资料卡，该子功能已实现、发布并验证，见 [本地资料卡验收](okki-c7-local-company-card-verification-2026-10-13.md)。以下为此前源站契约核查记录；外部企业匹配与工商字段仍未实现，C7 未关闭。

本轮只分析已缓存的原站脚本和此前响应，没有打开原站、执行新源站请求或写操作，也没有开启发信、同步、后台 Agent 或外部联调。企业信息卡尚未实现，C7 和验收计数不变。

## 已定位的契约

历史响应 `body-n899-private.json` 有八个字段。以下类型来自这一个响应样本，不等于整个接口的必填/可空保证：

| 字段 | 样本类型 | 本地状态 |
| --- | --- | --- |
| company_hash_id | string | 本地客户 ID 不能当作外部企业身份 |
| name | string | 有已保存客户名称；不能据此证明外部企业匹配 |
| country | string | 有已保存国家及国家代码；原卡另使用国家字典显示 |
| address | string | 有普通客户地址字段 |
| sicName | string | 有本地行业，但不保证等于源站 SIC 名称 |
| sales | number | 公司模型和品牌映射没有该专门字段；不是客户年采购额，也不是本系统订单统计 |
| foundedYear | number | 没有专门公司成立年份；不可使用记录创建年份代替 |
| employees | string | 没有专门员工规模；不可使用联系人数量代替 |

缓存脚本 `6l.32b55260e9.js`（SHA256 `093cf4ed60bddf76fc1a85de24732d53b53bf5d98d89d310f065a096fa064688`）的 companyDesc 把 sicName、sales、foundedYear、employees 拼成描述，先按字段值的 truthy 条件筛选。源码不显示零值，不能据此断言实际零值就是未知。sales 的货币、周期及后台来源尚未由当前证据证明。

定位位置为 UTF-8 字节偏移：sicName 621/645，foundedYear 758/786；企业信息接口 `/tipsRead/companyInfo` 为 65428。卡片点击按 company_hash_id 跳转外部企业页面，不能用本地客户详情链接冒充同一行为。相关包装还含 exchangeBizEntityId、customerWrite/bindHashId；接口名称或 GET 包装不能证明没有写副作用，本轮没有调用它们。

## 本地真实数据边界

Company 已保存名称、地址、国家、行业、域名等普通资料。CompanyEnrichment 保存 source、raw、fetchedAt，但原始品牌 JSON 不是本接口契约；brands 映射当前填充品牌、行业、地域和社交字段，没有上述 sales/foundedYear/employees 专门投影。ContactFact 与 record_fact 属于联系人事实，不是公司工商资料来源。

因此，仅增加“已保存客户资料摘要”不能算原站企业信息卡完成。若选择该本地子功能，必须明确命名与缺口，保留原站企业匹配和工商字段未实现的状态。若要补齐原卡，下一步需要定义可信企业资料快照与来源/时间/身份校验，再做权限过滤的只读投影；无来源字段保持缺失，不猜数值，不从采购/订单/联系人数据推算。数据收集和任何智能处理仍归 apps/agent，本轮不启用。

历史核查时范围选择尚未答复。后续用户明确选择本地资料卡，已按此范围完成；本地子功能的完成不改变上述原站字段缺口。

## REA 与复核证据

2026-10-13 后续只读核查：当前 55440 隔离预览库的 company 和 companyEnrichment 均为 0 条，没有现存企业快照可用于企业信息卡验收。此结论不涵盖其他保留库。research-types.ts 的 Brand 契约同样没有 sales、foundedYear、employees、company_hash_id；不能假定 opaque raw 中存在这些字段。缓存网络记录对象中未找到 aSdP、jYqn、RwTI 的语言字典值，不等于所有原站语言资源均不存在。结果保存于 `.scratch/codex-c7-source-availability.json`，新增原站请求、外部请求和数据库写入均为 0。

继续补齐原卡需要可信的企业资料样本及客户身份关联，或明确选择仅实现标注缺口的本地资料卡。现有缓存响应不能自动绑定到任意本地客户。真实发信和外部联调保持关闭；此项不记为已实现或已关闭。

REA 对缓存目录的本轮分析：34 脚本解析、0 解析失败，414743 字节。应用/语义覆盖为 partial，语义未知9409；不能称为完整数据流证明。

目录摘要 Evidence 为 `ev_5454e57c59fd1ea917bfa4c1d242e0ff42d86f396991ecb784074c709a4b11ee`，完整分析父 ID 为 `ev_7d8dfb4abc0ede84206c504a6b70049bb43b17caa3a772522a8dd0fd23e951e0`；一个实际模块视图为 `ev_d2ed487db8fbdd87bc41c5289213cf15b8717e78dda2356a5e961356b2872ed1`。路径有14个模块候选，已按明确 node_id 读取一个视图；它不代表文件内全部组件。

内联 Evidence 已存 `.scratch/codex-c7-enterprise-rea-evidence.json`，可复核字节位置与字段形状存 `codex-c7-enterprise-focused.json`、`codex-c7-enterprise-contract.json`。原始客户数据保留在此前私有响应中，本记录只列字段和类型，不复制真实企业值。所有结论限于缓存产物与历史响应，后台生成规则仍未知。
