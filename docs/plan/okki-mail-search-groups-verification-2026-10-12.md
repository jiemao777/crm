# M5/M6 高级搜索与下属分组补齐（2026-10-12）

本批完成失败邮件附件筛选修复、连字符地址整词匹配、下属最近往来的成员分组与全量计数，已发布到隔离本地预览。只涉及客户和邮件；真实发送、同步与外部联调保持关闭。

M5/M6 仍为“待验收”。本批关闭的是明确列举的细项，不代表全部高级搜索条件或原站后台算法已经对齐。29 项统计仍为 1 已关闭、12 本地已验收但原站证据不可得、16 待验收；另有 M2c/C1 两项源行为未知。

## 原站只读取证

BSK 使用已登录 Chrome，在自建窗口中提交下属邮件高级搜索，没有打开真实邮件、改已读状态或提交原站写操作。第二轮捕获 `d8a3e7926495d` 留存 115 请求，丢弃 0；初始页面加载未捕获，也未捕获 worker。原始私有导出保存在 `.scratch/codex-mail-search-source/address-hyphen-export.json`，不提交含邮件内容的导出。

| 查询 | 原始请求 ID | 接口结果 |
| --- | --- | --- |
| 地址 `reply` | `d8a3e7926495d:n20` | 26 封；页面显示匹配 `no-reply` 的邮件 |
| 地址 `security-noreply@linkedin.com` | `d8a3e7926495d:n80` | 3 封 |
| 地址 `curity` | `d8a3e7926495d:n94` | 0 封 |
| 地址 `security` | `d8a3e7926495d:n110` | 6 封；包含前述完整地址的邮件 |

上述均为 GET `/api/mailRead/subordinateAdvanceSearch`，参数为 `receiver_or_sender`、`search_type=0`，HTTP 200、业务 code=0。此前同日日期筛选曾观察到 `noreply` 匹配 `security-noreply` 的一封邮件（`db716fec32b08:n553`、页面回执 `1791871864599-observe.json`）。本轮组合证据支持按连字符分词并保持整词匹配，不能把任意子串当作词项。其他标点、显示名与分词算法的全部规则仍未知。

REA 实际离线解析了四条请求的元数据 HAR：`.scratch/codex-mail-search-source/address-hyphen-metadata.har`，SHA-256 `00aed4c34968fb22cd44ee55d67028e3b937c8be7248c02b0e94119fe91b20a7`；Evidence ID `ev_e678e5d11f4ef4dfea80078b16f9c75f1fb6efc0f471f84ad01fd465cf83dcf5`。HAR 仅保留捕获查询和聚合数值，移除所有原始头、cookie、邮件正文及列表；HTTP 版本和阶段耗时为格式占位值。REA 是留存证据分析，不是实时浏览器执行归因。完整结果见 `.scratch/codex-mail-search-source/rea-evidence.json`。

日期旧回执 `db716fec32b08:n457` 的开始和结束参数都为 `2026-10-12`，页面 8 封。请求不带时区，因此不能推出原站服务端时区或午夜边界。此次日期控件的两次输入未成功提交日期，后续第二轮请求不含日期，不作为新的日期边界证据。

原站最近往来按成员分组的既有证据位于 `.scratch/okki-m5-m6-recent-address-20261012/okki-recent.txt`：第 87、190、544、732 行四组为 8、27、15、4 封，总计 54；第 86 行有“全部收起”。全部邮件的日期分组与最近往来的成员分组应分别记录。

## 本地改动与验证

- 失败邮件附件条件与普通邮件统一：显式 `attachmentFilter` 优先；旧 `hasAttachment=false` 表示不筛选。新 SQL 测试先复现旧行为失败，再通过修复；覆盖三态与旧布尔值组合，验证读取不改变失败快照或创建邮件。
- JS 地址词项与 PostgreSQL 函数均增加连字符分词。新增迁移 `20261013131000_mail_address_hyphen_terms` 重定义函数并回填既有词项，保留旧迁移。普通列表与失败邮件使用一致词项；不改成任意子串搜索。
- 最近往来按下属折叠，独立分页，支持全部收起/展开；头部显示所有符合条件邮件的封数和会话数，跨下属共享副本分别计数。计数复用完整列表条件及权限，使用数据库 count；不能累加整段会话的历史 messageCount。
- 本地行仍按会话聚合，页面明确说明。没有声称与原站逐封列表完全一致；失败快照仍走原独立区域。

| 验证 | 结果与回执 |
| --- | --- |
| 下属 SQL 集成 | 86 断言通过（原 69、新 17）；`.scratch/m6-member-groups-20261012-result.json` |
| 下属分组输入合同 | 7 断言通过 |
| 高级搜索最终回归 | 26 测试、135 断言通过；`.scratch/codex-mail-search-hyphen-advanced-result.json` |
| 失败附件、SQL/JS 一致及真实地址查询 | 2 测试、24 断言通过；`.scratch/codex-mail-search-hyphen-stored-result.json` |
| 地址词项单元测试 | 2 测试、19 断言通过 |
| API/App 类型检查 | 5 个构建和类型任务全部通过；tRPC 445 procedures |
| BSK 本地组件浏览器 | 52 封/51 会话、2 封/2 会话；首次 DOM 52 行，加载更多后 53 行；收起 0 行；部门筛选仅 2 行；撤权显示权限错误；详情请求保持 `fixture-nested` 所有者 |

浏览器使用仓库组件和真实交互，接口由内存夹具返回；没有数据库和发信服务。`.scratch/codex-mail-groups-browser-probe-final.json` 记录 cursor=50、部门参数、撤权控制及详情所有者，mutationCount/mutationAttempts 均为 0。DOM 计数回执分别为 `1791872975352-evaluate.json`（52）、`1791872954542-evaluate.json`（53）、`1791872974811-evaluate.json`（0）。BSK 可访问性摘要会省略部分行，所以没有用摘要 ref 数当实际 DOM 行数。

## 发布和清理

隔离预览迁移前完成全库备份，迁移和 schema diff 均退出 0，158 张原有表数据摘要一致（邮件表扣除本次重建的两个派生词项列），回填滞后行 0。回执 `.scratch/codex-mail-hyphen-migration-deployment.json`。

构建 `.next-codex-mail-search-groups-20261012`，BUILD_ID `LT2Wb_Jy8c0xFhbisLdG_`，构建期间源文件无变化。通过校验 supervisor 的 PID、命令和创建时间后切换本地预览。第一次探测发生在 Agent 启动阶段，36 请求中有 9 次 Agent 连接拒绝；保留该失败回执。启动完成后的最终健康检查 40 请求、0 失败，见 `.scratch/codex-mail-search-groups-health-final.json`。

所有本批自有 UUID 测试库均删除并核验。曾有一次测试脚本生成错误，在创建数据库之前递归失败；原失败回执保留，不覆盖。原 3 条无主联系人、55441 服务和其他工作区数据保留。BSK 自有会话与内存夹具已关闭；源站无写操作，根 `.env` 未修改。

## 下一步

M5：继续逐条件对照原站，包括显示名、混合会话已读/星标语义和原站日期时区边界。M6：继续核对全部邮件日期分组与逐封/会话显示差异；自动标签算法不可见，单独记为未知。之后按计划处理 C6/C2/C10 的客户操作验收，再处理范围内详情 Tips 和邮件设置/事件链。
