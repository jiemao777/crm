# 客户与邮件续批验收（2026-10-13）

本批只处理客户和邮件。联系人写信入口和 Gmail 删除事件已补齐，邮件设置及合并异常路径已补验收。没有开启真实发信、同步、外部联调或系统通知权限。本批没有操作原站页面，Tips 仅复用已保存的 REA 静态证据。

## 实际改动和验证

| 项目 | 结果 | 验收边界 |
| --- | --- | --- |
| C7/C14 联系人写信 | 私海客户侧栏、联系人详情、公海联系人列表使用 CRM 写信窗口，收件人仅为所选联系人；无邮箱禁用，无能力或权限隐藏 | 共享实际组件 4 项浏览器检查通过；三个入口代码接线已核对。预览发送关闭，未声称三个生产页面均实际打开写信窗口 |
| M4 Gmail 删除与恢复 | 消费 messageDeleted，软标记当前用户/来源/邮箱/供应商 ID 对应副本；保留原邮件、其他用户副本与客户回复历史；TRASH/SPAM 不作为收件箱 | Gmail SQL 116 断言、副本查询 84、副本视角 14；组织目录 SQL 33。真实供应商联调暂缓 |
| M4 失败窗口与旧游标 | 恢复失败不提前清除删除标记；新供应商 ID 与恢复在一次副本更新内完成。旧 v1 游标丢弃旧分页偏移和 token，从 historyId 重放，新游标为 v2 | 保留 RED/GREEN/FINAL 独立回执；失败注入、跨用户边界和旧 offset 120 测试通过 |
| M11 公海通知交付边界 | 既有队列流程已复核：FAILED/UNKNOWN 不自动重发，过期 SENDING 转 UNKNOWN，有效租约不动；禁用发送不调用供应商、不改任务和审计 | 基线 26、新交付边界 16 SQL 断言。扫描失败重试不等于 SMTP 投递重试；真实交付仍待验收 |
| M13 邮件设置 | 增补 29 个非缺省字段持久化、新服务重新读取、过期整表提交拒绝；修正测试的旧固定库 guard | 16 SQL 测试/144 断言；6 份纯函数文件 36 测试/155 断言 |
| M13 页面与编辑器 | 保存刷新、邮箱覆盖、继承重置、撤权拒绝、身份切换、偏好读取失败共 6 项；快速文本插入保留签名和引用、转义文本、只读禁止编辑共 3 项 | 实际组件加内存接口；未发送，不能代替模板应用、报价邮件入口或源站保存结果 |
| C2 合并异常路径 | 取消自动加入公海分组仍可合并，记录真实未入组跟进人与待审核记录；审核及精确权限边界已存在，之前“未实现”是误记 | 当前 SQL 33 断言及浏览器 4 项；关联迁移/末端回滚最终重跑 22 断言。原站写执行和资源/同名目录规则仍不可得 |

上述浏览器共 17 项通过，数据库 none，发送尝试 0。邮件事件单元测试 24 项/103 断言通过。最终共享访问范围回归：高级搜索 26 测试/135 断言、下属邮件 86 断言、合并邮件关联 22 断言，均 0 失败。API 类型检查和新构建通过。

## 证据索引

- 浏览器：.scratch/codex-completion-20261013/browser-final-result.json；逐次原生操作回执在同目录。
- Gmail 最终：.scratch/mail-event-recovery-review-final-20261013-result.json；副本与视角分别为 recovery-copy-review 和 recovery-perspective-review 同日期回执。
- M13：.scratch/codex-m13-settings-20261013-r3-result.json；17 个子功能覆盖清单为 .scratch/codex-m13-settings-coverage-20261013.md。该清单的建议浏览器步骤由本报告实际结果覆盖，未完成部分仍保留。
- C2：.scratch/codex-merge-followers-current-20261013-result.json；最终关联重跑 .scratch/completion-merge-final-result.json。
- 最终搜索/下属：.scratch/completion-search-final-result.json、completion-subordinates-final-result.json。
- Tips：.scratch/codex-customer-tips-static-result.json；仅能定位 /tipsRead/clientBackground 包装和枚举，不能推出响应结构及页面契约，未添加猜测内容。

## 发布、迁移和清理

新构建 .next-codex-mail-customer-completion-v2-20261013，build ID d0hZJXsavEHUzBVJAKpVa。构建前后 1336 个源码文件摘要一致，已切换独立预览并重启其拥有的服务。初版构建因随后修复未发布，保留历史回执。

providerDeletedAt 迁移已先备份再应用至本机 55440 独立预览。158 张原表数据摘要保持一致，schema diff 通过，无新增表；备份及摘要见 .scratch/codex-provider-copy-migration-deployment.json。软删除不会抹除客户回复历史。

最终健康检查 36 个请求、0 失败，见 .scratch/codex-completion-v2-health-final.json；发布源码及临时库最终复核见 .scratch/codex-completion-final-audit.json。UUID 临时数据库由各次运行创建、删除并验证，首轮 guard 失败及 RED 测试库也已清理。三个内存夹具服务按端口和进程命令身份清理；BSK 本轮拥有会话停止或已自动结束。55441 服务及既有 3 条无主联系人保留。

## 剩余范围和计数

29 项变为 **1 已关闭、14 本地已验收但原站证据不可得、14 待验收**；另列 M2c/C1 两项源行为未知。变化只有 C2，由待验收转本地已验收，不声称源站完全一致。源站/本地未完全闭合仍 30 项。

明确还缺：C7/C14 的 Tips 契约与实现；M4 Zoho 删除事件和 Gmail 任意自定义标签映射；M13 模板应用、邮件报价入口及各设置消费链的完整页面回执，本地繁体语言覆盖也不完整。M5/M6 剩余条件、日期和会话展示对照，C6 原站批量上限及列偏好仍需证据。M2b/M10 系统通知、M7–M9/M11 真实外部交付仍按用户约束暂缓。其余 14 个本地验收项是原站角色授权、禁用配置或不可见算法的证据障碍。

统计、产品、交易、AI 背调、计划日程不纳入。源站排序和列控件会写偏好，后续不能按只读按钮使用；上一批意外写请求是否落库仍未知。
