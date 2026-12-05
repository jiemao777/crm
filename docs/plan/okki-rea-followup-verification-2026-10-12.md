# 客户与邮件 REA 后续核验：建议筛选、邮件搜索、角色范围

本批继续核验建档建议、邮件搜索与分类、跨角色范围。发现并修复建档建议的三个遗漏：最近联系日期筛选、建议跟进人筛选、默认更新时间排序。此前“开发缺口 0”仅指原已列出的开发项补齐，不是已经证明与原站所有行为一致；本次继续取证仍能发现细项差异。

## 已有明确源站证据并完成修正

| 问题 | 原站实际证据 | 本地修正与验收 |
| --- | --- | --- |
| 最近联系日期 | 建档建议筛选弹窗实际有“最近联系时间”；列表响应有 `order_time`、`create_time`、`update_time` 三个不同字段 | 新增开始/结束日期及 API `contactFrom/contactTo`；API 用最近联系时间 `[from,to)`，界面结束日期包含整日。时间边界含 offset；原站具体时区转换仍未知，不声称完全相同 |
| 建议跟进人 | 弹窗有组织树、多选建议跟进人；实际 adviceList GET 带 `user_id[]`。树包含停用/已删除分支，不能由可见树推导这些用户可读 | 默认本人，可多选当前主管部门树中有邮件读取授权的活跃成员；跨部门、停用、退出工作区及撤权拒绝。下属行只读，最近邮件链接指向下属邮件详情。接受/不采纳仍只处理本人建议，原站跨人写权限未证实 |
| 默认排序 | 实际 adviceList 请求 `sort_field=update_time&sort_type=desc`；列表显示的最近联系时间并不等于该排序字段 | 新列表默认 `updatedAt desc`，另保留最近联系时间等可选排序；已保存的显式旧排序偏好保留。最近联系筛选不改为按更新时间过滤 |

新增契约和执行链位于 `apps/api/src/mail/customer-filing-advice.{contracts,service,router}.ts`，前端位于 `apps/app/components/crm/customer-filing-advice.tsx`。读取建议时同时校验建议归属、实际来源邮件所有者及 thread 对应关系，窄扩展读取上下文且阻断对应模型写范围。建档写入依然使用当前操作者真实授权，不借下属身份创建客户。

## 邮件规则核验结果

| 问题 | 本轮结果 | 未闭合内容 |
| --- | --- | --- |
| 标签任一/全部 | 原站高级搜索原生 radio 显示“包含任一标签”值 0、“包含全部标签”值 1；选全部后真实 subordinateAdvanceSearch GET `tag_all_flag=1`、状态 200。无匹配关键字结果 list 空、count 0 | 本地 ANY/ALL 已分别使用 hasSome/hasEvery，无需改代码。该空结果不能证明所有标签组合的结果匹配 |
| 收/发件或/和 | 原站控件明确显示或/和，静态配置 OR=0/AND=1，与本地 ANY/ALL 契约一致 | 本轮保留请求未出现地址条件；不能把输入框填入文本当作已提交地址 token 或结果验证。域名/片段匹配及 To/CC 匹配仍待有效运行证据 |
| 最近 7 天往来 | 点击现有入口后，真实 GET `/api/mailRead/subordinateRecentUserCustomerMail` 返回 200；静态脚本保存最近天数设置，默认 7。本地下属“最近客户往来”确有限定关联客户及滚动小时范围 | 本轮响应正文 omitted，不能判断自然日/滚动小时、时间基准、纯收/纯发规则，也不能把菜单入口当作结果一致证明 |
| 往来身份 | 已保存 gbe 脚本明确类别 0 other / 1 company / 2 colleague / 3 contact；本地相应分类已实现 | 原站服务端多身份冲突优先级、匹配方向、是否包含 CC/BCC 仍未知；本地 CUSTOMER > COLLEAGUE > ADDRESS_BOOK > OTHER 保持明确本地规则，未据推测改动 |

静态位置（字符偏移）：7hj 地址关系约 10220/10997、标签约 11268；gbe 类别约 23100、最近往来约 24954，设置默认约 5018。静态配置与服务端结果是不同证据层级。

## 角色范围核验结果

既有源站角色记录证明普通用户“本人”、部门管理员“主管部门及下级部门”的配置。本批以现有 `AccessService.subordinateMailOwners` 执行当前角色与活跃成员校验，新增建档建议跨角色测试。没有在原站切换身份、保存角色、接受建议或拒绝建议，因此原站跨角色执行结果及跨人写授权仍未闭合。

## REA、BSK 证据与覆盖边界

- 本轮 BSK 自有会话 alyj，录制 `d95b05cbd27f9`；查看建议筛选、下属高级搜索及最近往来，未主动保存源站客户、建议、角色或设置，未打开真实邮件正文或发送邮件。应用自身后台/遥测请求不归因于人工提交。
- adviceList 实际 200 完整响应有 20 条记录、总数 673，包含置信度、未采纳类型/备注、最近邮件及邮箱来源、创建/更新时间。这里只记录字段与数量，不公开业务值。置信度算法、评分及接受写 payload 仍未知。
- 源站请求元数据 HAR 投影包含三个已保留请求，SHA-256 `644fbc63b3554339006781af420bde3d0e8e52be82c7024a6ba25f4d7b1e44ef`；REA 检查 Evidence `ev_b27f60e456bea89d519459bec73cea49af44da0c58e70744b5995e9c4af6cd76`。这是元数据投影，未带原始头、cookie 或正文；HTTP 版本及阶段计时为 HAR 必填占位，不能用来推断协议或性能。
- 复用 retained customer application Evidence `ev_20f19b03830cab677d3f54556a1d72c4a524d2c2222009b37a8a944da7d420b1`，模块视图 `ev_c972bc8b855aefb601927af17a4b286d6d6c1efd5133ef0feac1ba8ebf283ef4`。API/literal seed 的两次 trace 为 no-match（`ev_f6ff6f432d884d04c22df66ac03e3172cd5b716ca57aa8d3f0a1e5548fc59c45`、`ev_402578577181d058e7c331ceb6d4a804ec5466281b48406c7cb795bad5358d46`），不证明接口不存在。保存原文明确有 saveByAdvice 注册，但完整写调用链未恢复。
- 独立邮件调查的 retained evidence 在其工具会话不可用，其结论来自已有资产定位，未冒称成功复用 REA。主会话可访问的 customer retained evidence 与各 worker 会话不能混为一谈。
- 本轮资源清单取得 138 个已观察 URL 对应资产，包含复用既有文件和公共 GET 获取，清单在 `.scratch/okki-next-audit/asset-manifest.json`。仅凭相同文件名复用不证明本轮网络字节一致，未作全字节等价声明。
- 私有网络导出保留 624 条请求，导出时 dropped_requests=546；停止时统计又有变化。捕获有限，不是全部接口清单。最近往来正文缺失已明确标注。私有原始数据仅保留本机，不公开提交。

## 本地验证、发布和清理

- 新增 SQL 32 断言通过：本人默认、允许的多跟进人、日期边界/非法范围、更新时间排序、来源邮件/线程不匹配、跨部门、停用、退出、部门迁移、撤权、下属写拒绝、本人缺建档权限回滚及偏好保存。证据 `.scratch/rea-filing-owner-filters-20261012-result.json`。
- 既有建档/邮件动态 63 断言回归通过。只修复测试对新增 refined Zod schema 的 omit 复用方式，未删断言。证据 `.scratch/rea-filing-owner-filters-regression-20261012-result.json`。两个自有 UUID 测试库均清理验证。
- API/App 类型检查通过，生成 442 个 tRPC procedure。生产构建 `.next-rea-advice-filters-20261012`，BUILD_ID `KmVsHkcEe3LjOaygj1PcX`，退出码 0，构建期间源码摘要未变，已更新现有隔离预览。
- 真实生产页面 7 项原生交互检查通过：默认更新时间、本人默认选中、本人实际邮件链接、结束日期排除样本、重置恢复、日期范围包含、无文档溢出。日期通过原生键盘分段输入验证，没有用脚本设置 DOM 值。证据 `.scratch/rea-advice-date-browser-result.json` 及两张截图。
- 临时界面数据已清理，157 张业务表原有数据摘要一致（认证 session 表排除），`.scratch/rea-advice-date-browser-data.json` cleaned=true、changedOriginalTables=[]。自有录制停止、alyj 会话关闭；原有 3 条无主联系人、保留数据库及 55441 服务未删除/停用。
- 运行健康 38 轮/152 请求失败 0；清理后 HTTP 页面与权限检查通过，真实发送/同步/后台 Agent 继续关闭。没有改数据库 schema，不需要迁移。

建议列表当前为校验来源 thread 一致性先扫描匹配建议的少量元数据，再分页；超大列表负载未验收。原站算法、分类冲突、最近往来时间口径、地址结果语义和跨角色实际执行仍待补证。本批没有把这些未知标为完成，也没有开启此前暂缓的 OAuth、真实投递、外链追踪或供应商自动回复测试。
