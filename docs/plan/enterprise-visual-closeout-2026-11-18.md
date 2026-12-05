# 企业管理视觉迁移收尾

2026-11-18 完成视觉计划 V2a–V2e 及 3312 验收。预览运行 `.next-enterprise-visual-final-20261118`，BUILD_ID 为 `gRL8GPCKx-8LS04omSQFo`。运行切换限于 3312 预览及其配套 3313 API。根 `.env` 前后 SHA-256 一致。 [预览入口](http://127.0.0.1:3312/owned-settings) · [运行记录](../../.scratch/enterprise-visual/after/runtime.json)

## 改动

- `packages/ui` 的 `settings-page`、`settings-tabs`、`card`、`table`、`simple-table`、`card-table`、`data-table`、`table-pagination` 和 `customer-recycle-list` 提供设置页专用外壳、页签、说明、操作区、表格和分页。`globals.css` 样式作用于显式选择这些变体的页面。`use-dialog-return-focus` 供设置页受控弹窗恢复焦点。
- `apps/app` 的 `companies/settings`、`companies/config`、`companies/export`、`products/settings` 和企业管理相关 `settings` 页面接入共享组件。邮件模板和谈单指南通过企业管理调用点选用设置样式。销售流程看板沿用既有布局。
- [涉及文件索引](../../.scratch/enterprise-visual/v3-files.txt)列出了本轮触及的前端文件。共用设置页外壳仍沿用相同的会话、权限判断及查询。业务接口、迁移和根环境配置没有代码改动。

## 3312 验收结果

- 21 个企业管理页面和 3 个计划内子入口各截取了 1408×800、1024×800、390×800 共 72 张图。另有 14 个页签或状态的 42 张截图。两组记录均无文档横向溢出、设置页外壳溢出、空状态裁切或框架错误遮罩。 [页面测量和截图](../../.scratch/enterprise-visual/after/results.json) · [页签及状态](../../.scratch/enterprise-visual/states/results.json)
- 大标题为 28px，居中卡片标题为 16px。桌面卡片宽 960px。所测表头为 55px，标准记录行约 55px。多行成员信息可以撑高行，角色配置夹具的首行实测约 58px。活跃页签沿用样板的 14px、2px 下划线及浅蓝底。 [样板与原站测量](../../.scratch/enterprise-visual/source/measure-summary.md)
- 实际点击覆盖页签切换、成员行菜单、单点登录添加提供商、新增来源、创建任务规则、企业邮件模板退出确认和回收箱恢复确认。带记录夹具复验了分组和字段的新增、编辑、删除确认关闭后焦点返回，以及字段分页。共记录 43 次通过的交互。 [主页面交互](../../.scratch/enterprise-visual/after/checks.json) · [子状态交互](../../.scratch/enterprise-visual/states/checks.json) · [带记录夹具交互](../../.scratch/enterprise-visual/fixtures-v3/checks.json)
- 回收箱用隔离测试库的临时角色和合成记录验证了页面及恢复确认。清理后重复访问，普通预览账户看到原有的 404 界面。浏览器验收全程没有提交恢复或删除。验收脚本拦截了应用壳发起的 `mailAccounts.syncForeground` POST，相应的浏览器资源错误有路径记录。 [夹具清理](../../.scratch/enterprise-visual/after/fixture-cleanup.json) · [回收箱拒绝状态](../../.scratch/enterprise-visual/recycle-proof/results.json)
- 客户列表、邮件、工作台、个人设置和连接页的 1408×800 图与获批样板构建逐像素一致。 [回归结果](../../.scratch/enterprise-visual/regression-v3/pixel-diff.json)
- UI 和 app 共 513 项单测通过，两包 `tsc` 和 Next.js 生产构建通过。仓库 Biome 配置检查了本轮范围内的 82 个适用文件，保留客户上限页既有的 4 条非空断言警告。 [单测](../../.scratch/enterprise-visual/unit-final.log) · [Biome](../../.scratch/enterprise-visual/biome-final.log) · [构建](../../.scratch/enterprise-parity/WP34510/preview/app-build.log)

## 页面并排图

24 张并排图保存于 `after`。其中 8 张以留存原站截图作参考，其余以 3312 改造前截图作参考。页面和参考视口逐项记在[对照索引](../../.scratch/enterprise-visual/after/comparison-index.json)。两张原站图为不同视口，仅供版式观察。未用本地基线推断原站参数。

| 页面 | 对照 | 版式差异与取证边界 |
| --- | --- | --- |
| 角色权限 | [并排图](../../.scratch/enterprise-visual/after/compare-access.png) | 本地包含邮箱授权、共享等已有页签。留存原站图视口不同 |
| 数据权限查询 | [并排图](../../.scratch/enterprise-visual/after/compare-access-query.png) | 本地表单及结果区采用卡片样板。使用本地基线 |
| 成员与部门 | [并排图](../../.scratch/enterprise-visual/after/compare-members.png) | 本地成员列及菜单保留原有分工。使用本地基线 |
| 部门层级入口 | [并排图](../../.scratch/enterprise-visual/after/compare-access-hierarchy.png) | 使用本地基线 |
| 常规 | [并排图](../../.scratch/enterprise-visual/after/compare-general.png) | 保留工作区和服务设置分区。使用本地基线 |
| 单点登录 | [并排图](../../.scratch/enterprise-visual/after/compare-sso.png) | 本地适配。使用本地基线 |
| 自定义字段 | [并排图](../../.scratch/enterprise-visual/after/compare-fields.png) | 圆角描边及 600 字重来自获批样板 |
| 字段显示 | [并排图](../../.scratch/enterprise-visual/after/compare-field-display.png) | 使用本地基线 |
| 客户设置 | [并排图](../../.scratch/enterprise-visual/after/compare-customer-settings.png) | 组名、列与说明文案沿用本地已有配置 |
| 客户配置子页 | [并排图](../../.scratch/enterprise-visual/after/compare-customer-config.png) | 原站材料对应标签管理面板。保留本地入口和其他页签 |
| 来源设置 | [并排图](../../.scratch/enterprise-visual/after/compare-sources.png) | 保留本地树形展开和排序控制 |
| 判重设置 | [并排图](../../.scratch/enterprise-visual/after/compare-duplicate.png) | 保留现有客户和线索场景 |
| 产品设置 | [并排图](../../.scratch/enterprise-visual/after/compare-product-settings.png) | 使用本地基线 |
| 销售订单设置 | [并排图](../../.scratch/enterprise-visual/after/compare-orders.png) | 使用本地基线 |
| 付款计划 | [并排图](../../.scratch/enterprise-visual/after/compare-payment-plans.png) | 使用本地基线 |
| 汇率设置 | [并排图](../../.scratch/enterprise-visual/after/compare-exchange-rates.png) | 有原站汇率规则页签测量。使用本地基线 |
| 资金账户 | [并排图](../../.scratch/enterprise-visual/after/compare-fund-accounts.png) | 统一采用计划里的居中卡片，原站实测为全宽标题区 |
| 费用设置 | [并排图](../../.scratch/enterprise-visual/after/compare-fees.png) | 使用本地基线 |
| 邮箱管理 | [并排图](../../.scratch/enterprise-visual/after/compare-mail-admin.png) | 有原站绑定页签与分页测量。使用本地基线 |
| 谈单指南 | [并排图](../../.scratch/enterprise-visual/after/compare-sales-guide.png) | 销售流程看板保持既有布局。使用本地基线 |
| 自动化配置 | [并排图](../../.scratch/enterprise-visual/after/compare-automation.png) | 使用本地基线 |
| 任务设置 | [并排图](../../.scratch/enterprise-visual/after/compare-tasks.png) | 原站营销视频横幅按计划排除。留存原站图视口不同 |
| 客户导出 | [并排图](../../.scratch/enterprise-visual/after/compare-customer-export.png) | 本地表单保持纵向标签与控件布局。任务行使用合成记录 |
| 回收箱 | [并排图](../../.scratch/enterprise-visual/after/compare-recycle.png) | 左为改造前无权限状态，右为有临时回收权限的夹具状态 |

本轮浏览器验收采用 Chrome 的简体中文、OKKI 浅色主题。多数配置列表使用隔离库空数据，记录行只在有现成数据或夹具的页面实测。表单提交、实际收信、发信及数据库迁移留在各自的测试和升级流程内。部署至 3310 需按独立升级计划取得明确指令。 [3310 升级计划](pangoo-3310-upgrade-plan-2026-11-18.md)
