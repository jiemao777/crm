# WP2 客户设置验收

## 原站核实

原站企业管理的「客户查重设置」说明写着「显示或隐藏客户查重列表的字段」，下面是客户编号、阶段、邮箱、当前归属等字段复选框。原站的「判重设置」则为每个字段配置判重动作，决定建档遇到重复值时能否保存。前者在本地对应「客户 → 客户查重 → 列设置」，仍按账号保存偏好；后者对应 WP5「企业管理 → 判重设置」。WP2 继续使用现有结果列编辑器及其读取权限，未新增企业级列策略。[原站结果列截图](../../.scratch/enterprise-parity/WP2/source-b-customer-search.png) · [结果列 DOM](../../.scratch/enterprise-parity/WP2/source-b-customer-search-controls.txt) · [原站建档策略截图](../../.scratch/enterprise-parity/WP2/source-duplicate-rules.png)

原站客户模块的配置页也有「标签管理」「匹配度设置」「客户导入」。本地将三个现有功能归到客户模块的 `/companies/config`。企业管理保留客户分组、客户阶段、客户类型、公海管理、客户跟进规则、建档黑名单、客户上限、动态设置，顺序沿用原站可对应的业务。公海管理保留移入公海规则和公海分组两节。客户成交规则、写跟进设置和布局设置延续既定范围，待各自功能具备后再安排。[原站标签](../../.scratch/okki-parity-diff/source-settings/tag-management-controls.txt) · [原站匹配度](../../.scratch/enterprise-parity/WP2/source-config-tab-匹配度设置.png) · [原站导入](../../.scratch/enterprise-parity/WP2/source-config-tab-客户导入.png)

## 旧链接

以下 `tab` 值从原 `/companies/settings?tab=…` 跳转。工作区前缀和其它查询参数随链接保留。

| 旧值 | 现在打开 |
| --- | --- |
| `fields` | `/settings/fields` |
| `sources` | `/settings/sources` |
| `duplicate` | `/settings/duplicate` |
| `follow-task-rules` | `/settings/tasks` |
| `tags`、`matching`、`import` | `/companies/config?tab=对应值` |
| `pool-organizations` | `/companies/settings?tab=public-pool&section=organizations` |

其余八个既有值继续直达原功能，点击页签会更新 URL。从旧公海分组书签进入时，公海管理把分组放在首屏。企业设置配置继续依赖 `settings.read`，标签、匹配度、导入分别沿用原读取或导入门槛。只有客户模块配置权限的成员通过旧客户设置主页进入可用的配置页。WP5 主页面仍只有一个客户建档判重页签，线索规则从「线索建档判重」链接进入已有编辑器。两种规则继续使用原有版本校验及管理权限。

## 改动位置

- `apps/app/lib/customer-settings-tabs.ts` 集中定义前后两个页签集合和兼容跳转。客户主导航和企业管理导航分别指向正确页面。
- `apps/app/app/(app)/[slug]/companies/settings/` 和 `companies/config/page.tsx` 共用以 URL 为状态的页签组件及原表单。企业管理使用已有左侧栏和页面容器，设置说明及正文使用共享组件。客户列表的标签、设置、自定义字段链接和新增菜单中的导入使用新地址。
- `apps/app/app/(app)/[slug]/settings/duplicate/page.tsx` 和 `customer-duplicate-rule-settings.tsx` 保留线索判重编辑入口。WP2 无需数据库迁移、API 契约或环境变量改动。

## 3312 验收

- 真实 Chrome 登录后通过 33 项检查。八个原位链接、八个迁移链接、重复查询参数、匿名跳登录、浏览器前进后退及刷新、客户列表的导入入口和查重列设置均已验证。三档宽度为 1408、1024、390，根页面和页面容器均无横向溢出，未记录浏览器异常或本地 HTTP 错误。[浏览器结果](../../.scratch/enterprise-parity/WP2/ui-results.json)
- 组件夹具通过四项状态检查，覆盖读取中、错误、重试恢复与空态，以及配置读取权撤销后回落到标签。重载后没有向匹配度接口发出失权查询。[组件检查结果](../../.scratch/enterprise-parity/WP2/states-results.json)
- 导航、侧栏、客户列表和国际化定向单测 36 项通过。生产构建及 API 类型检查通过，App 独立类型检查只有既有的 `test/trpc-stream-proxy.spec.ts:40` 类型错误。[单测](../../.scratch/enterprise-parity/WP2/unit.log) · [构建](../../.scratch/enterprise-parity/WP2/build.log)
- 扩展隔离库回归为 36 项通过、8 项失败。匹配度、导入、建档黑名单和建档判重四个套件全部通过。另三个套件在 WP2 未修改的 API 层有失败，分别涉及公海分组权限动作断言、公海通知用例和测试模块依赖、查重建档时间及分页计数断言。隔离库已清理。[公海分组](../../.scratch/enterprise-parity/WP2/db-customer-pool-organizations.log) · [公海流转](../../.scratch/enterprise-parity/WP2/db-customer-pool-release.log) · [查重搜索](../../.scratch/enterprise-parity/WP2/db-customer-duplicate-search.log) · [清理结果](../../.scratch/enterprise-parity/WP2/integration-cleanup.json)

原站主要对照为 1408×590 的客户分组取证。本地保留页签顺序、说明区、操作行和已有表格结构，继续使用本地企业管理侧栏、标题、表格字段及样式。独立预览的空分组状态和测试库用例分别验证界面与数据行为。[原站与本地宽屏对比](../../.scratch/enterprise-parity/WP2/visual-comparison.jpg) · [本地中屏](../../.scratch/enterprise-parity/WP2/local-settings-1024.png) · [本地手机](../../.scratch/enterprise-parity/WP2/local-settings-390.png) · [客户模块配置](../../.scratch/enterprise-parity/WP2/local-config-1408.png) · [手机打开旧公海分组书签](../../.scratch/enterprise-parity/WP2/local-pool-bookmark-390.png)

从根目录运行 `node .scratch/enterprise-parity/WP2/check-ui.cjs` 复跑真实预览。先运行 `bun .scratch/enterprise-parity/WP2/fixture-server.ts`，再在另一终端运行 `node .scratch/enterprise-parity/WP2/check-states.cjs` 复跑边界状态。隔离数据库脚本为 `& ./.scratch/enterprise-parity/WP2/check-integration.ps1`。
