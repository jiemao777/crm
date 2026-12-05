# C7/C14 Tips：原站前端契约与本地缺口（2026-10-13）

后续更新：用户已选择真实待回复/逾期邮件的本地规则版，现已实现、验收并发布。见 [本地 Tips 验收](okki-customer-tips-local-verification-2026-10-13.md)。下面“没有完成本地 Tips”“没有本地数据源”是取证阶段快照；当前使用现有 MailWork 真实记录，未复刻原站完整生成规则，C7/C14 大项及计数不变。

本轮找到 Tips 的真实组件、非空条目消费字段、分页和操作分发。**没有完成本地 Tips 功能**：本地目前没有 Tips 数据源和生成规则；不增加空标签，不将现有建档建议直接冒充原站完整 Tips。C7/C14 保持待验收，29 项计数仍为 1 已关闭、14 本地已验收但原站证据不可得、14 待验收，M2c/C1 两项未知另列。

## 取证方式与范围

使用 REA reverse-engineer-anything 技能，复用原来的客户脚本分析，再分析补取的公开脚本。独立只读检查核对本地详情接入位置和条目类型。没有打开原站客户详情，没有使用 BSK，没有请求客户或邮件业务接口，没有认证请求、真实发信、修改发信开关、修改数据库或重启预览。

此前第三批保存的网络元数据包含 124 个公开 CDN 脚本 URL，其中 34 个没有本地同名副本。本次仅对这些已记录的 `https://cdn.xiaoman.cn/crm_web/ks/prod/static/js/async/` 文件执行无认证 GET，禁止重定向。34 个均 HTTP 200，合计 414743 字节，逐文件保存 SHA-256；未执行下载的 JavaScript。仅比较文件名不证明此前副本的字节身份相同；本轮结论绑定下面两个新增文件的完整 SHA-256。

私有下载回执：`.scratch/codex-tips-download-result.json`；静态文件：`.scratch/codex-tips-static-20261013/`；REA 汇总和边界：`.scratch/codex-tips-rea-contract-result.json`。记录不包含认证凭据。

| 文件 | SHA-256 | 内容 |
| --- | --- | --- |
| `fbi.a2db917660.js` | `dbdb9678a5322a589a155e03e2a26e12d6493caaa1d9bd37a2c22922466a7fa5` | OkkiTips 和客户详情 Tips 组件 |
| `6l.32b55260e9.js` | `093cf4ed60bddf76fc1a85de24732d53b53bf5d98d89d310f065a096fa064688` | TypeLayout、CompanyInfoItem、各类条目、接口包装 |

## REA 证据与限制

- 复用原分析：`ev_20f19b03830cab677d3f54556a1d72c4a524d2c2222009b37a8a944da7d420b1`，原目录仅 3 个文件，不覆盖 Tips 实际组件。
- 新目录分析：`ev_14a85723b0367b4269462b7cfb89d921e40669bb9d6f4340e6f7f0e6d89ab83d`；摘要：`ev_ac41ef9171d65465b2f74aa247b3e0fed86d7e084ff7d8dcb30a14af12bafb57`。
- 新目录 SHA-256：`93785f6e4053be5b163fae8205bea8204c3b027c24f04831f0a2e9f3022561e1`。34 个 JS 均解析，0 个解析失败，163 个模块；语义分析因结果预算限制不完整，不能声称全部调用链已恢复。
- TypeLayout 追踪：`ev_c90090ae83b8709bf39e64a069f26fb5a98b0f203d6477ea1fa39fb1b425278d`，1 个匹配、4 节点、3 边，源图及追踪均为 partial。
- 精确模块视图：`ev_60c93f0845b50f0d3426af7f82330f2dd9d84d861ac572155f0252f8c895caee`；模块 `tS7`，文件 `6l.32b55260e9.js`，行 1、UTF-16 列 2756–61567。
- 旧目录对 `/tipsRead/clientBackground` 的字面量追踪没有匹配（`ev_775bc77e76400d76b0d35210f84e4784962db868ea931a06e365e337cdf485a0`），不是功能不存在的证据。另一次选到 unresolved-reference 模块的视图不作为条目定义依据。

下文是公开脚本的静态消费契约，**不是实际非空响应验收**。此前原生页面只观察到一个空客户、两个 GET 和“暂无数据”；未保存响应体。必填性、null、实际返回类型、服务器过滤和生成算法仍未知。

## 容器与分页

`fbi` 的零起始 UTF-8 byte offset：OkkiTips 名称 4333，fetchCompanyInfo 5384，fetchTipsList 5832，handleLoadMore 6289，feed_id 列表键 7893，客户详情挂载模块 uP 8908。

| 项目 | 静态代码消费行为 |
| --- | --- |
| 客户维度 | `scene=company`，`id=companyId`；邮件场景则 `scene=mail` 和 `mailId` |
| 企业概要 | `/tipsRead/companyInfo` 返回 `data`，有 `name` 时显示概要卡 |
| 条目 | `/tipsRead/pull` 返回 `data.feeds` 与 `data.last_view_feed_id` |
| 分页 | `page_size=10`、`page_no=1`，下一页自增，返回条目追加；空数组才设置 noMore，短页不作为终止条件 |
| 滚动 | 距底部约 40 像素触发，500 ms 节流；不能据此保证服务器或并发请求没有重复 |
| 标识 | 用 `feed_id` 作虚拟列表键；`create_time/feed_id` 作尺寸依赖 |
| 新条目 | 点击后清列表、回到第一页再拉取；父组件的新条目标记和数量被置为 false/0 |
| 已读分隔 | 条目 feed_id 等于 last_view_feed_id 时显示分隔线；不证明读取接口是否写服务器已读位置 |
| 切客户 | 客户 watcher 重新拉取，但该分支没有像邮件分支一样显式清空列表；本地实现须隔离客户查询和迟到响应，不复制潜在串数据行为 |

## 条目与操作

`6l` 的零起始 UTF-8 byte offset：CompanyInfoItem 335、重新关联按钮 3104、feed_type_id 映射 58889、TypeLayout 59235、handleActions 60124、TipsLayout 62575、Avq 接口包装 65326。

通用 envelope 消费 `feed_id/feed_type_id/type/origin_create_time/biz_entity_id/data`。feed_type_id 映射优先于数字 type；没有映射才按 type 回退。不能只按 type 实现后宣称覆盖全部源行为。

| 数字 type | 消费字段及入口 | 本轮范围 |
| --- | --- | --- |
| 2 | `mail_id/mail_receive_time`；打开回复写信页 | 邮件 |
| 3/4 | `mail_tag/mail_receive_time/email/subject` 与客户链接；写信；mail_tag 字符串 15 显示 PI | 邮件；PI 业务不扩展 |
| 5/6 | `company_id`；客户编辑；5 显示 `fields[].name/new` | 客户资料建议 |
| 7 | `advice_id/email/name/customer_name` 与当前用户昵称；建档建议页、拒绝理由弹窗及拒绝操作 | 客户建档建议 |
| 13/14 | `count/company_raw_name/company_hash_id/name/email/type`；补联系人、资料、DX 外链 | 客户字段可研究，外部联调暂缓 |
| 1/8 | 商机、`opportunity_id` 和字段建议 | 排除 |
| 12 | 推荐企业数组与不感兴趣动作、DX | 外部企业发现不扩入 |
| 15 | 诉讼、专利、招聘、新闻与 DX 外链 | 外部情报不扩入 |
| 16 | 海关交易情报 | 排除 |

24 个 feed_type_id 静态映射分为：企业重新关联 1 类、图片新增/移除 2 类、联系人邮箱失效/风险 2 类、海关排名 6 类、同城及附近/近期/相似企业 4 类、搜索引擎网站关键词 4 类、Discovery 关键词/行业 2 类、邮件相关 3 类。具体标识保存在原脚本映射，不把组件英文名称直接翻译成已验证的原站中文业务规则。

企业概要消费 `name/company_hash_id/country/address/sicName/sales/foundedYear/employees/feed_type_id`，点击企业名跳 DX。该概要不是本地普通客户资料的同义物，也没有证据表明它全部由 AI 生成。

操作包装包括 `/tipsWrite/disinterest`、`/tipsWrite/relationCompany`、`/customerWrite/bindHashId`，以及拒绝建档建议、客户编辑、回复、写信。没有调用这些接口。即使只做只读卡片，也不能将整个含操作的 Tips 标为已关闭。

## 本地接入与真正缺口

本地 `apps` 和 `packages` 尚无 Tips UI、接口或数据模型。

- 私海：`apps/app/components/crm/record-sheet/company-sheet.tsx` 的 DetailSheetTab 列表；完整详情复用此组件。
- 公海：`apps/app/app/(app)/[slug]/companies/public/[companyId]/customer-pool-detail.tsx` 的 Tabs。
- 共享容器可参考 customer-documents 的客户/公海上下文和查询隔离，不能复用文档下载/更新权限作为 Tips 查看权限。

已找到前端消费字段，所以“Tips 条目结构完全未定位”已过时。仍缺的是服务端 feeds 的真实生产来源和规则、与已有本地数据的可靠对应、非空运行时样本、实时权限范围，以及操作效果的验收。客户端脚本只能显示服务器返回的条目，无法还原服务器算法。

如果继续实现客户/邮件限定版，先定义本地规则和真实来源：待回复/逾期邮件是否进入 Tips、客户资料建议来自哪个真实 Agent 输出、建档建议怎样绑定具体客户；已有队列或建议不自动等于源站 feeds。生成智能内容只允许在 apps/agent；API 只负责权限、存取和分页。未得到来源时不造条目、不复制商业情报、不返回永远空的假成功接口。

验收应覆盖非空真实记录、第一页/短页/空页、客户切换和迟到响应、重复条目、加载失败重试、撤权、公海联系人隐藏规则，以及有写信能力/无能力的入口。真实发送保持关闭，写信能力只在组件浏览器测试里模拟。

## 当前结果

本轮只补取静态证据、核对本地缺口并更新文档，未修改业务代码，未发布新构建。预览仍使用 `.next-codex-c6-mail-final-20261013`；运行配置中的 realMailEnabled、mailSyncEnabled、mailAutoSyncEnabled 均为 false。没有创建测试用户、数据库或浏览器会话，因此没有本轮新增运行资源待清理。55441 服务及三条原有无主联系人未操作。

下一步需要确定上述真实内容来源或明确采用独立的本地规则，然后才能开发和验收。前端契约取证完成不等于 Tips 功能完成，也不改变验收计数。
