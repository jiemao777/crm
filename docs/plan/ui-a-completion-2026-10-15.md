> 最新运行状态：[Ubuntu 两套正式发布交接](ubuntu-dual-verified-release-2026-10-15.md)。已验收改动现已发布 ingcho 与 pangoo；ingcho 四项开启，pangoo 与 Windows 四项关闭。原站数据未导入，以下“暂不发布/仅本机”等描述属于历史阶段。

> 2026-10-15 本轮文档纠偏、自定义字段导出/导入、五页中文对账已交付本机预览；Ubuntu 未发布。本机四项关闭。当前构建、测试、清理和回滚见 [本轮交接](custom-field-transfer-closeout-2026-10-15.md)；五页差异分类见 [中文对账](five-page-reconciliation-2026-10-15.md)。以下旧构建与“待做”描述仅代表各历史阶段。

# UI-A 两批完成与本机预览交接（2026-10-15）

两批已完成并经独立 agent 复核。只发布 Windows 本机预览，没有操作 Ubuntu ingcho/pangoo，没有访问原站或使用 Git。根 .env 的 SHA256 仍为 d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397；发信、发送队列、邮件自动同步、后台 Agent 四项保持关闭。

## 当前预览与回滚

- 入口：http://127.0.0.1:3200/okki-test/companies。
- 当前构建：.next-ui-a-batch2-r4-20261015，BUILD_ID：KDbcj-sIZpKbOjQpzJfgl。
- 第 1 批已验收回滚点：.next-ui-a-batch1-r2-20261015，BUILD_ID：2Xy4GzF6D-ppPAMFlB1O6。
- 开工前正在服务的回滚点：.next-g5-custom-fields-s3b-20261015。原 isolated-workspace-runtime.json 曾记录 .next-g2-workbench-kpi-r2-20261015，已在选择回执中如实保留；两份当前 profile 现已一致。
- 这些构建目录均保留。回滚时先核验 BUILD_ID，再把 .scratch/ingcho-local-runtime.json 和 isolated-workspace-runtime.json 的 appBuildDir 改为所选回滚点，使用现有、带进程身份校验的本机监督器重启步骤；不要改 .env、端口、数据库或四项开关。回滚代码与后续构建分开记录。
- 原 API/App/Agent 历史启动故障及缺失 manifest 本轮未复现；开工三端健康 200，manifest 存在。当前 Agent 仍为本机独立 2012。

## 交付内容

1. M-A：工作台 → 邮件 → 客户 → 联系人 → 询盘 → 产品 → 设置，简体、繁体、英文同步；工作台/邮件作为固定入口，原站为收藏入口，此项有意不同。
2. D9：共享 DataTable 新增 content 布局，客户页移除过量百分比列宽，选择框列也修正了 3px 溢出。按内容分配列宽，长内容受共享宽度约束，表格内部可横向滚动；默认固定布局留给其他调用者。三语均无意外零宽、表头溢出或排序图标重叠，英文末列可滚到。
3. D3/D10：移除标题说明行，范围切换移到标题旁；表格前只留视图名/总数、搜索、筛选、齿轮。筛选继续走原 URL 参数，与左侧分面同步，显示生效数量并可清空。排序、列显隐、列顺序收进齿轮。
4. 我的客群、筛选导出文字与按钮、归属恢复移到“更多”弹层，继续使用原业务组件，权限、disabled、userId key、待处理锁及完成回调均保留。更多/设置保持组件挂载，关闭弹层不会拆掉嵌套业务对话框。客群名称用既有查询显示；公海客户按钮补齐三语。
5. 左侧 8 个模块入口及分面行为保留；未新增筛选维度、API、数据库迁移或环境变量，未添加 AI 促销横幅。

## 测试、测量和截图

- 第 1 批：apps/app 下 bun test test/i18n.spec.ts test/customer-selection.spec.ts test/workspace-label.spec.ts，12/12。最终相关前端入口增加导出请求与归属请求回归，14/14：.scratch/ui-a-batch2-final-unit.log。
- 标准入口：apps/api 下 bun scripts/test-runner.ts unit customer-mail，512/512：.scratch/ui-a-customer-mail-unit.log。
- tsc --noEmit --project apps/app/tsconfig.json 通过；最终 Next 构建自身类型检查通过，1377 个源文件构建前后哈希一致，发布后再次复核通过：.scratch/next-ui-a-batch2-r4-20261015-build-result.json。
- 第 1 批截图与初始几何：.scratch/okki-parity-diff/local-1424/batch1-geometry.json、batch1-customer-list.png、batch1-traditional.png、batch1-english.png、batch1-sidebar-*.png。实际文字/图标坐标及 1024/390 回归见 batch1-r3-geometry.json 与 batch1-r3-*.png；可排序表头文字/图标间隔 4px。
- 最终本机 3200 验收：同目录 batch2-geometry.json、batch2-customer-list.png、batch2-traditional.png、batch2-english.png、batch2-sidebar-*.png、batch2-width-1024.png、batch2-width-390.png。三语表头 y=173；页面无横向溢出，响应式主动隐藏列另记 display:none。旧预览基线 y=425 与两列零宽保留在 customer-list-geometry.json 和 .scratch/ui-a-batch1-before.json。
- 3200 客户列表原本为空，本轮保留为空；有数据验收使用相同最终源码另外构建的专用环境 3320/API3012/测试数据库55441，未把样本加入预览库。数据库仅含 12 个虚构客户、12 个虚构联系人、0 邮箱；各地址均为 example.invalid，无模型调用、发信或外部联调。
- 有数据最终证据：同目录 batch2-owned-r11-result.json，8 条交互检查全通过；客户表头 y=173、首屏 6 完整行，联系人表头 y=205、首屏 7 完整行。截图 batch2-owned-r11-customer-list.png、contacts-list.png、zh-Hant.png、en.png、width-1024.png、width-390.png、reader-more.png（这些后缀均带 batch2-owned-r11- 前缀）。
- 英文工具栏疑点已补证：Filters x=1273.06–1348，齿轮 x=1356–1384，均在 1408 视口内，齿轮点击后排序控件可见。三语业务值保持原文。
- 交互覆盖：筛选改 URL→左侧选中→关闭→刷新保留→清空；列显隐刷新保留；齿轮排序、列顺序向后/向前移动；标题我的/团队切换；归属恢复对话框关闭；客群保存提交；只读成员仍隐藏筛选导出、禁用归属恢复、保留客群入口。后台导出按钮按既有能力响应禁用，没有启用任何后台能力来通过验收，也没有创建导出任务。
- Browser plugin not available，使用独立 Playwright Chrome 155.0.8059.80，1408×590 CSS 视口、DPR1，并补 1024/390；外部浏览器请求全部阻断。页面身份、非空、无框架错误覆盖层、控制台与页面错误均通过；最终错误列表为空。既有原站截图仅作本地只读对照。

## 健康与清理

- .scratch/ui-a-final-health.json：30193ms，216 次请求、0 失败；API3001/App3200/Agent2012 的进程状态在检查期间未改变，页面 BUILD_ID 匹配，源文件哈希复核通过。
- .scratch/ui-a-owned-stop-proof.json：仅停止本轮专用测试启动器及其子进程，3012/3320 已关闭；未停止共享3456或用户Chrome。
- .scratch/ui-a-owned-cleanup.json：独立测试库 crm_ui_a_test_7434913c773b4534bd8853722c786d7b 已删除，数据库不存在复核为0，测试会话私有文件已删除。
- 没有发布 Ubuntu，不需要你补充资料。UI-A 范围已收口；其余产品决策、原站补取证及 Pangoo 原站数据导入不属于本轮完成声明。

## 变更文件与复跑入口

产品文件：apps/app/components/app-icon-rail.tsx；apps/app/lib/i18n-core.ts；apps/app/lib/traditional-ui-text.ts；apps/app/test/i18n.spec.ts；apps/app/components/data-table/localized-data-table.tsx；apps/app/app/(app)/[slug]/companies/page.tsx、companies-table.tsx；packages/ui/src/components/data-table.tsx、customer-list-toolbar.tsx、popover.tsx。

复跑脚本：.scratch/ui-a-browser.mjs（3200，只新增证据名）；.scratch/ui-a-batch2-browser.mjs（需先建立专用环境）；.scratch/ui-a-owned.mjs 与 ui-a-owned-api.ts（独立库和虚构样本）；ui-a-health.mjs（当前发布源哈希与健康）；ui-a-stop-owned.ps1（测试进程身份核验与停止）。专用库已清理，不能直接对不存在的旧库复跑；新一次验收先生成新的独立库及证据名，不覆盖本轮结果。
