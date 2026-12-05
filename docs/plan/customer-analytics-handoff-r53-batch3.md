# r53 批次 3：数据分析与文字密度验收完成

> 2026-10-20 最新状态：批次 4 保存闭环修正已完成主预览 3200 / QA 3320 验收，未提交 commit。最新构建、保存/失败/权限证据及恢复说明见 [批次 4 完成交接](customer-operations-handoff-r53-batch4.md)。下一批为批次 5；下方暂停及旧构建记录仅为历史。

日期：2026-10-20。批次 2 已验收，批次 3 本地可支持范围已完成主预览与独立 QA 验收。未提交 commit，未进入批次 4。本文替代此前“首轮”交接。

## 当前运行

| 环境 | 构建目录 | BUILD_ID |
| --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-analytics-r53-batch3-r3` | `pjUgodLGp4QUZH6DPp_w1` |
| QA 3320 / API 3012 | `.next-customer-analytics-r53-batch3-qa-r4` | `HCvu5zkzBLn_mK9HwepJr` |

两套实际 HTTP 均返回上述构建号，API health/database 为 ok/up。主预览 supervisor 74172、API 13708、App 57948；QA API 29488、App 18608。PID 仅为交接时记录，操作前须重新验证归属。

主预览配置 `.scratch/ingcho-local-runtime.json`，运行回执 `C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/`；QA 配置和进程回执 `.scratch/customer-nonempty-20261019/{profile,processes}.json`。3203 保持停止。本轮初次切换发现此前服务已退出，确认四个端口无人监听后恢复；最终修正按已验证进程归属重启。

## 原站证据与修正

原站只读取客户 `10212497183` 数据分析页。桌面 CSS 视口 1408×590、DPR 1；原站销售空态，本地另用 QA 非空样例验证数据呈现。原站未提供非空销售表格证据，不宣称其业务数值与本地相同。

| 角色/结构 | 原站实测 | 本地最终结果 |
| --- | --- | --- |
| 卡片外间距 | 16px | 16px |
| 标题区 | 49px，内边距8px 16px | 49px；标题与正文置于同一边框内 |
| 卡片标题 | 14px / 600 / 22px | 一致 |
| 汇总区位置 | 图表下方 | 销售、产品对比、沟通汇总移到图表/表格下方 |
| 汇总区布局 | 浅灰背景，16px内边距，横向40px/纵向16px间距 | 使用共享组件，语义化dl，自动换行 |
| 指标标签 | 12px / 400 / 20px，下间距4px | 一致 |
| 指标值 | 16px / 600 / 24px | 一致，原始金额字符串与BigInt计数保留 |
| 分类 | 日期条件之后，14px / 400，连续分段 | 保留首轮成果 |
| 日期输入/标签 | 输入14px，标签14px / 400 | 保留本地两个日期输入、明确标签及查询按钮 |
| 空态正文 | 14px / 400 / 22px | 一致；销售空态保留标题 |
| 辅助说明 | 12px角色 | 时区、统计口径和选择提示12px / 400 / 20px |
| 详情链接 | 轻量文字操作 | 移到跟进卡片标题右侧，12px / 400 / 20px |
| 图表轴/图例 | 原站当前无非空坐标轴证据 | 本地辅助角色12px / 400 / 20px |
| 表头/单元格 | 原站空态无可比非空行 | 本地保留14px / 22px，长名称自然换行，不压成固定40px |
| 长产品选择与图例 | 本地适配 | 选择按钮换行；图例从绘图区移到独立列表，保留完整名称 |

原站字体栈：Monospaced Number、Chinese Quote、-apple-system、BlinkMacSystemFont、Segoe UI、Roboto、PingFang SC、Hiragino Sans GB、Microsoft YaHei、Helvetica Neue、Helvetica、Arial、sans-serif。本轮沿用项目已有字体栈，不引入原站未提供的字体资源。

## 本地适配边界

- EUR、USD 等币种分卡展示，不跨币种相加。销售统计仍按本地订单状态筛选，不将其冒充原站“成交数据来源”。
- 原站销售空值为横线；本地无销售时明确显示空态，不生成虚假指标。已授权范围内无记录的沟通/所选产品保持真实零值；无权限提示保持原逻辑。
- 平均成交间隔、产品排行全量跨页汇总、贸易和 EDM 等缺数据合同的能力未添加；不会从当前分页行推算全量指标。
- 保留本地可访问的文字图表切换、240px图表高度；没有复制原站未实现的折叠/排序能力。说明卡保留统计口径。
- 该结论为批次 3 已授权 UI 范围完成，不代表批次 1、2 遗留功能或整个客户模块全部对齐。

## 修改范围

- `apps/app/components/crm/customer-sales-analytics.tsx`：销售汇总结构、空态标题，保留首轮筛选顺序。
- `apps/app/components/crm/customer-product-analytics.tsx`：产品汇总、长名称选择项、辅助提示角色。
- `apps/app/components/crm/customer-communication-analytics.tsx`：沟通汇总、标题详情入口、辅助说明。
- `packages/ui/src/components/customer-analytics-metrics.tsx`：共享指标组件。
- `packages/ui/src/components/customer-record-panel.css`：分析区卡片、字体、指标、图例局部样式。
- `packages/ui/src/components/customer-product-trend.tsx`：图例独立换行，解决窄屏与坐标轴重叠。

没有 API、数据库、权限契约或业务写入变更。

## 验收

- UI/App 类型检查通过；日期周期与沟通报告测试8通过、0失败。图例修正后 UI 类型检查再次通过，最终两套生产构建 TypeScript 均通过。
- 主预览：销售和产品真实空态；沟通发送1、接收1，人工跟进0。
- QA 非空：EUR 80100.00、平均13350.00、6单；USD 80700.00、平均13450.00、6单。表格切换的 aria-checked 正确，零值月份保留。
- 产品 QA-0 对比：数量250.000、EUR 12850.00、1单；完整长名称可显示。
- 分类切换有效；沟通分类隐藏销售内容/订单状态。跟进“查看详情”正确携带日期/时区/周期，报告显示3次人工跟进。
- 2020-01-01至2020-01-31查询：销售和产品排行空态，所选产品和沟通为真实零值，无旧金额残留。验收后刷新恢复默认日期。
- 1408×590、1024×800、390×844检查。窄屏文档宽380 <= 390；长选择项宽270、内容宽270。最终产品图表底部506，图例顶部518，间隔12px，图例三行60px，不覆盖绘图区。
- 控制台与最终字体尺寸记录见证据。原站及本地截图已检查。
- 根 `.env` SHA256保持 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`；next-env.d.ts每次构建后恢复。四项发送/同步/后台开关保持false，QA Agent离线，未调用真实AI或发送邮件。
- 主预览四表摘要、QA四表摘要与切换前一致。主预览27客户、25联系人、1063封邮件、1邮箱、174条已完成迁移。

## 证据与恢复

证据根目录：`C:/Users/Chen/AppData/Local/Temp/aicrm-r53-batch3-complete/`。

- `main-final/build.json`、`main-final/switch-result.json`：最终主预览构建、进程、四开关及数据库摘要。
- `qa-final/build.json`、`qa-final/business-after.txt`；`qa/business-before.txt`：QA构建与摘要比较。
- `evidence/runtime.json`：两环境健康状态与实际BUILD_ID。
- `evidence/source-roles.json`、`source-metrics.png`：原站测量与截图。
- `evidence/qa-roles.json`、`mobile-final.json`、`console-final.json`：字体尺寸、修正后手机边界、控制台。
- `evidence/qa-metrics-final.png`、`qa-mobile-final.png`、`qa-empty-final.png`、`qa-1024.png`、`main-final.png`：验收截图。
- `before/`：本轮修改前的应用组件和产品图表；首轮证据保留于相邻 `aicrm-r53-batch3/`。

旧构建目录保留，回退需使用对应环境配置与已验证进程启动流程；禁止盲杀端口或删除整个临时目录。重启主预览前确认 manifest.json 存在。工作区包含大量早期修改，不要 git add -A。没有 commit。
