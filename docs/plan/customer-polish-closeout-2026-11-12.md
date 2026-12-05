# 客户页面打磨交付（2026-11-12）

依据：[客户页面打磨计划](customer-polish-plan-2026-11-12.md)。本轮执行计划步骤一至六；计划第 4 节留给用户决定的三项按原样保留，未做。没有改 tRPC 接口、数据库、环境变量或能力开关，没有访问 `crm.xiaoman.cn`，没有保存任何客户数据，没有提交 Git。

- 服务实例：App `http://127.0.0.1:3310/pangoo`，API 3311（未重启、未改动）。
- 新构建目录：`apps/app/.next-customer-polish-20261112`，**BUILD_ID `VXYSdXPWUpaBUcv0IwFVV`**。
- 证据与脚本：`F:/AIcrm/.scratch/customer-polish-20261112/`（`before-*.png`、`after-*.png`、`compare-*.png`、`acceptance.json`、`data-compare.json`、`inventory.json`）。

## 1. 改了哪些文件

### `packages/ui`（共享样式与组件，页面只做组合）

- `src/components/data-table.tsx`：新增两个可选入口——`settings`（列设置弹层内的自定义内容）和 `pageSizes`（分页每页条数）。现有私海、任务、产品等调用不传这两个参数，行为不变。
- `src/components/customer-record-page-header.tsx`：`CustomerRecordFacts` 增加 `wide`，用于抽屉头部“标签”横跨两列。
- `src/components/customer-record-panel.css`：资料页签字段层级修正（标签次要色、值正文色、禁用控件不再半透明）、四种值控件左对齐与行高统一、`record-section` / 商机 / 文档 / 建档建议的折叠箭头换成细线 chevron。
- `src/components/customer-activity.css`：历史动态标题 16px/600、月份分组折叠箭头、附件缩略图不放大、附件大小 12px。
- `src/components/customer-drawer-summary.css`：抽屉资料栅格标签列固定 5.5rem，值跨行对齐。

没有新增顶层页面组件；公海页面直接组合了现有 `CustomerWorkspace`、`CustomerSegmentList`、`DataTable`、`CustomerFollowToggle`、`CustomerCrossPageSelection`、`CustomerGroupMove`。

### `apps/app`

| 文件 | 改动 |
| --- | --- |
| `app/(app)/[slug]/companies/public/customer-pool-table.tsx` | 公海改为与私海同一套工作区版式：左栏客群 + 右侧列表；工具条“全部客户 n 个客户”+ 回车搜索 + 筛选图标 + 列设置；表格使用 `DataTable` 的 `customer` 密度；关注改为固定最右的心形按钮；电话/日期改为相对时间并带 `title` 完整时间；选择列只对有 `customer_pool.update` 的账号显示；移除永远为空的“最近动态”列 |
| `app/(app)/[slug]/companies/public/page.tsx` | 补齐 `min-h-0`，让表格在容器内滚动、分页固定，文档不再整体滚动 |
| `app/(app)/[slug]/companies/public/[companyId]/customer-pool-detail.tsx` | 记录不存在时显示固定中文，不再把服务端英文原文给用户 |
| `components/detail-sheet.tsx` | 打开时焦点落到标题而不是容器（去掉蓝色描边）；Escape 关闭抽屉；资料摘要的匿名箭头改为“显示更多资料/收起资料”文字按钮；可折叠区块支持默认收起 |
| `components/responsive-sheet.tsx` | `SheetTitle` 允许 `tabIndex`，用于接收焦点 |
| `components/crm/record-sheet/company-sheet.tsx` | 头部第二行只连接有值的片段（去掉孤立的“·”）；标签/跟进人/负责人/客户分组/客户阶段/客户星级排进同一栅格；公司其他信息、系统信息默认收起；完整详情页隐藏“联系人”页签（抽屉保留），旧 `?tab=contacts` 深链回落到“资料”；左栏联系人卡头部增加“添加联系人”⊕（复用新建联系人抽屉，公司预填） |
| `app/(app)/[slug]/contacts/create-contact-sheet.tsx` | 增加 `icon` 变体，左栏联系人卡可以只显示 ⊕ 触发按钮；传入当前客户时，如果公司选项（接口按名称只取前 100 条）不包含该客户，就把当前客户补进下拉，保证预填值可见 |
| `components/crm/record-sheet/record-parts.tsx` | 加载失败说明改为固定中文“记录不存在，或当前账号没有读取权限。”，原文只写控制台 |
| `components/crm/inline-field.tsx` | 空值标记 `data-empty`（“未设置”用次要色）；行内编辑 Escape 不再冒泡到抽屉 |
| `components/crm/customer-tag-editor.tsx` | 抽屉头部标签为空且有权限时显示“添加标签”，无权限显示“—” |
| `components/crm/enrichment-status.tsx` | “未调研”状态增加说明：开启后台调研后会自动补全行业、社媒和公司简介 |
| `components/crm/timeline/customer-timeline.tsx` | 动态计数改为“共 n 条”/“已显示 m / n 条” |
| `components/crm/timeline/activity-composer.tsx` | “写跟进”标题统一为 16px/600；删除未使用的导入 |
| `components/crm/customer-filing-advice.tsx` | 两个 `<summary>` 加 `data-slot`，套用共享折叠箭头 |

## 2. 检查与构建结果

| 检查 | 结果 |
| --- | --- |
| `bun run --filter=@crm/ui check-types` | 通过（exit 0） |
| `bun run --filter=app check-types` | 通过（exit 0） |
| `bun run --filter=app test` | **476 pass / 0 fail**，11,781 expect，97 个文件 |
| Biome（本轮 17 个 app 文件） | 15 个文件 0 诊断；2 个旧文件有既有问题，见下 |
| 生产构建 | `next build` exit 0，新目录 `.next-customer-polish-20261112` |
| 重启 | 旧 3310 进程停止，用新构建重启，3311 API 未动 |

Biome 的 2 个文件（共 14 errors / 3 warnings）都是本轮之前就存在的历史问题：

- `components/crm/customer-filing-advice.tsx`：12 条 `noLabelWithoutControl`、3 条 `noNonNullAssertion`。本轮只给两个 `<details>` 加了 `data-slot` 属性，未动这些表单结构。
- `components/crm/timeline/activity-composer.tsx`：`useAriaPropsSupportedByRole`、`noStaticElementInteractions`。本轮只改标题字号并删除一个未使用导入。

其余 `packages/ui/src/components` 下的文件被仓库 `biome.jsonc` 的 `files.includes` 排除，不参与 Biome（与私海既有做法一致）。

## 3. 改前改后数值

| 项目 | 改前 | 改后 |
| --- | --- | --- |
| 私海表头 / 行高 | 50px / 40px | 50px / 40px（未变） |
| 私海标题 / 默认范围 | 18px / 团队客户 3,318 | 18px / **我的客户**（info@ 23，Bryan 12）；团队客户仍 3,318 |
| 公海表头 / 行高 | 40px / 52.5px | **50px / 40px** |
| 公海左栏 | 无 | 240px（1024 及以上；390 宽收成上方 358px 面板） |
| 公海页面滚动 | 文档/主区随行数增长，分页不在视口底部 | 表格容器内部滚动，分页固定在底部；`document` 高度=视口 |
| 公海公司名 | `#0A6AFF`、400 | `#333333`、600 |
| 公海时间 | `2026/4/27 22:50:18` | `4月27日` + `title` 完整时间 |
| 公海总数 | 4,525 | 4,525 |
| 抽屉宽度 | 600px | 600px（1408 / 1024 / 1920）；390 宽为全宽抽屉 |
| 抽屉描边 | 容器焦点环（`outline auto`） | `none`，焦点落在标题 |
| 抽屉头部第二行 | `· 保加利亚` | `保加利亚` |
| 抽屉动作 | 关注 / 更多操作 / 无名箭头 / 写邮件 | 关注 / 更多操作 / 写邮件，另有“显示更多资料”文字按钮 |
| 资料字段 | 标签 `#666`，值因禁用按钮半透明看起来更浅；3 种左缩进；默认全展开 | 标签 `#666`，值 `#333` 且不透明；统一左对齐；公司其他信息、系统信息默认收起 |
| 折叠箭头 | 浏览器实心三角 | 细线 chevron（`mask`，减少动态效果时不动画） |
| 每页条数 | 20 / 50 / 100 | **10 / 20 / 30 / 40 / 50 / 100**，默认 50；菜单向上展开、不被视口裁切 |
| 完整详情页签 | 11 个，1408 下 799/776 需要滚动 | **10 个**（页面隐藏“联系人”），1408 下 776/776 不再滚动；抽屉仍 11 个 |
| 文档横向溢出 | 1408/1024/390/1920 均无 | 均无 |

数据对比（改前旧构建 3312 与改后 3310，同一账号、同一参数）：

| 筛选 | 改前 | 改后 |
| --- | --- | --- |
| 公海未筛选 | 4,525 | 4,525 |
| 移入公海方式=手动移入 | 10 | 10 |
| 国家地区=阿联酋 | 27 | 27 |
| 客户阶段=供应商 | 2 | 2 |
| 私海团队客户 | 3,318 | 3,318 |

公海第一页 20 行的公司、原跟进人、国家、来源和顺序与改前一致；时间列按计划从“精确到秒”改为相对时间，是本次有意变更。排序仍为 `releasedAt desc`。

## 4. 账号与查看范围

- **info@**（主账号，没有 `customer_pool.update`，也没有公司编辑权）：私海列表、公海列表、抽屉（动态、资料及其余 9 个页签）、完整详情页（动态、资料）、新建客户（打开后取消）、建档建议、客户查重、导出、客户任务、客户设置、联系人列表、公海客户详情、私海筛选面板、列设置面板、AI 客群页签、暗色公海和资料页签。宽度 1408×800、1024×800、390×844、1920×1080。
- **Bryan**（有 `customer_pool.update` 和公司编辑权）：确认公海出现选择列、信息只读账号不出现；在抽屉资料里进入“名称”行内编辑、输入后 Escape 取消，值未变，0 次 `companies.update` 请求。
- **没有看**：查重和导出因 info@ 没有权限，只看到权限提示；AI 背调、数据分析、助手里需要点击“开始分析/生成”的入口没有点；邮件、工作台、订单、产品等非客户模块没有重看；计划第 4 节的三个决定项没有做。

## 5. 步骤五盘点结论

| 页面 | 结论 |
| --- | --- |
| 抽屉其余页签（商机与交易、Tips、AI 背调、数据分析、文档、操作历史、助手、联系人、自定义字段） | 逐个打开：无 <12px 可见文字、无页签容器横向溢出、标题层级与私海一致；未生成任何 AI 内容。AI 背调仍显示“尚未接入”的说明，符合当前能力边界。 |
| 完整详情页其余页签 | 同上；11 个页签在 1408 仍需横向滚动（由第 7 节决定）。 |
| 新建客户 | 840px 抽屉，标签 14px，左侧公司资料、右侧联系人两栏；打开后按 Escape 取消，未保存。占位示例仍是英文（既有文案，未改）。 |
| 建档建议 | 标题 18px，空状态说明清楚，无溢出。 |
| 客户查重 | info@ 没有权限，只显示“当前角色没有此操作权限”；无法评估版式。 |
| 导出 | info@ 没有权限，只显示“需要客户读取和导出权限”；无法评估版式。 |
| 客户任务 | 表头、筛选、分页正常，无溢出。 |
| 客户设置 | 分组导航和标签表格正常，无溢出。 |
| 联系人列表 | 正常；只有头像首字母是 9px（头像图形，不是正文），未改。 |
| 公海客户详情 | 正常；记录不存在时改为固定中文提示。 |
| 私海筛选 / 列设置 / 行操作 | 只打开查看，没有改任何设置；切换、关闭正常，无偏好写入。 |
| AI 客群 | 显示“尚未完成监控 / 刷新监控”和 4 个监控客群（无数据时显示“—”）；没有触发刷新或生成。 |
| 记录不存在（私海、公海） | 私海显示“无法加载该记录 / 记录不存在，或当前账号没有读取权限。”；公海显示“该公海客户不存在，或已经移出公海。”；服务端原文只写控制台。 |

## 6. 公海左栏对应关系

| 左栏条目 | 现有参数 |
| --- | --- |
| 全部客户 | `scope=all` |
| 我的关注 | `scope=followed` |
| 移入公海方式 | `entryMethod`：`MANUAL` / `RULE` / `WORKFLOW` / `CUSTOMER_CONNECT` / `none` |
| 联系时间 | `contactWindow`：`last7days` / `inquiries7days`（无对应权限时不显示该选项） |
| 客户阶段 | `stage`：阶段 id，或 `__none__`（未设置阶段） |
| 国家地区 | `country`：两位国家代码 |

计数规则：只显示 `customerPool.list` 已返回的 `total`，且只显示在当前范围条目上（全部客户或我的关注）；`customerPool.filterOptions` 不返回分项计数，因此左栏分组和选项**不显示数字**，分组右侧显示当前选中项的名称或“全部”，不造数。排序仍写入原有的 `pool:<scope>` 列偏好；点表头排序走的是同一个保存入口，没有新增偏好写入（验收期间 `saveListPreference` 请求为 0）。

选择列只对 `customer_pool.update` 账号出现：info@ 无选择列、无批量分配；Bryan 有选择列。关注心形对两种账号都保留（只读账号也能关注，与原逻辑一致）。

## 7. 三项决定的执行结果（用户 2026-11-12 确认）

1. **页签：已在完整详情页隐藏“联系人”**，抽屉保留全部 11 个。1408 下页签区 776/776，不再出现滚动箭头；1024/390 仍按容器宽度滚动，1920 不滚动。`?tab=contacts` 的旧深链会回落到“资料”，不会出现空白页签。
2. **公海“最近动态”列：已移除**。公海列表现在是 9 个数据列 + 固定“关注”列；列设置里也不再出现该字段，不再用“默认隐藏”留下一个永远为空的开关。接口与 `latestDynamic` 字段没有改动。
3. **AI 客群横幅、AI 客户分析、AI 写跟进：继续暂缓**，未做。

关于“隐藏联系人页签后没有添加联系人入口”的副作用，已对照原站截图复查：原站完整详情页本身就没有“联系人”页签（只有 8 个页签），联系人只在左栏卡片里，卡片头部右侧是“搜索 / ⊕ 添加 / ⋮ 更多”。因此按原站做法，在左栏联系人卡头部补了一个 ⊕，复用“新建联系人”抽屉并把公司预填为当前客户（`CreateContactSheet` 增加 `icon`、`companyName`）。info@ 和 Bryan 都验证了打开、公司预填和关闭，没有保存联系人。原站的搜索和 ⋮ 仍未做，现有卡片保持紧凑列表。

4. **客户列表默认范围改为“我的客户”**（用户 2026-11-12 追加）：`companies-search-params.ts` 的 `facetDefaults` 增加 `scope: "mine"`。不带 `scope` 参数打开 `/companies` 时直接落在“我的客户”，URL 保持干净；点“团队客户”写入 `?scope=all`，刷新后保持；再手动去掉参数则回到“我的客户”。原站截图（`source-stable/customer-list.png`）默认就是“我的客户”，左栏“全部客户”显示当前范围数量，行为一致。本机验证：info@ 我的客户 23、团队 3,318；Bryan 我的客户 12、团队 12。没有改接口默认值，只改前端路由的默认参数。

5. **每页条数对齐原站**（用户 2026-11-12 追加）：原站客户列表的分页下拉是 **10 / 20 / 30 / 40 / 50 / 100 六个选项**（证据 `.scratch/ui-c-20261017/source-page-size-open.png`，原站默认 20），本地私海列表原来只有 20/50/100。改动：`createListSearchParams` 支持 `pageSizes` 配置，`companies-search-params` 指定六档，`companies-table` 把六档传给共享分页；`TablePagination` 的每页选择改为 `position="popper"` + 右对齐，菜单在页面底部向上展开，和原站一致，不再被视口裁切。按用户要求**默认改为 50 条**（原站默认 20，本地不跟随）。验证：默认 50，我的客户 23 条全部显示、团队客户 50 行/67 页；选 20 后显示 20 行，URL `?pageSize=20`，刷新保持；选 10/30/100 均生效。产品列表仍保留它自己的 20/50/100，不受影响。

追加改动后重新构建并复测：BUILD_ID `VXYSdXPWUpaBUcv0IwFVV`，1408/1024/390/1920 无文档横向溢出，公海行高 40、表头 50，详情页签 10 个，抽屉页签 11 个；预填公司字段显示当前客户名称；每页条数六档、默认 50。

## 8. 本轮额外发现与处理

- **Escape 原本关不掉客户抽屉**：在改前构建上复测确认，焦点落在容器或标题时 Escape 都被页面里多个已挂载的浮层吞掉。已修：客户抽屉自己处理 Escape（输入框、行内编辑、菜单、弹层内部除外），关闭后焦点回到页面；行内编辑的 Escape 只取消编辑，不关抽屉。
- **抽屉头部的无名箭头**：实际是“展开资料摘要”的图标按钮，和“写邮件”没有关系。已从动作组移出，改成摘要下方的“显示更多资料 / 收起资料”文字按钮。
- **资料值发灰**：根因是只读字段被渲染成禁用按钮（50% 透明度），不是标签/值配色写反。已让只读值保持正文色，空值和“未设置”仍用次要色。
- 1024 宽时固定操作列会压住最后一列的一部分；这与私海列表现有行为一致，本轮没有改共享表格的固定列策略。
