# WP5 判重设置验收

企业管理 → 销售管理 → 判重设置打开 `/settings/duplicate`。页面只显示「新建客户与已建档客户判重」。九个字段各有三个选项，可允许提示后保存、阻止保存或忽略重复，邮箱另支持全称和后缀。显示模式和编辑模式分开；取消丢弃草稿，保存会校验策略版本。写权限沿用 `settings.manage_duplicate`。旧 `/companies/settings?tab=duplicate` 仍提供客户和线索的两套编辑表单。

新入口在 `apps/app/app/(app)/[slug]/settings/duplicate/page.tsx`，与旧页签复用 `companies/settings/customer-duplicate-rule-settings.tsx` 和 `apps/app/components/crm/customer-duplicate-settings.tsx`。后端既有判重模型已支持这三个动作和两种邮箱匹配方式。新增 `apps/api/test/customer-duplicate-settings-create.integration.spec.ts` 通过实际建档路径验证策略生效。

| 验收 | 结果 |
| --- | --- |
| 独立数据库 | 实际建档 1 项、11 个断言通过，覆盖警告后确认、阻止并回滚、忽略、后缀命中和线索策略保留。既有 `customer-duplicate.integration.spec.ts` 另有 271 个断言通过。 |
| 浏览器 | 最终预览中修改公司判重动作和邮箱匹配，刷新回读并恢复。8 项组件检查覆盖 27 个单选项、取消、成功、版本冲突、权限撤销、旧入口、空数据、加载与失败重试。运行 `node .scratch/enterprise-parity/WP5/check-matrix.cjs`。 |
| 对照 | 原站 1408×590 存档包含线索页签及列头控件。本地使用单个客户页签和逐字段设置；三个视口均可打开且无整页横向溢出。原站客户设置里的「客户查重设置」仍由 WP2 单独核实。 |

在根目录运行 `& ./.scratch/enterprise-parity/WP34510/check-integration.ps1` 可复跑判重集成测试，数据库会与其他套件隔离。

[原站截图](../../.scratch/enterprise-parity/WP5/duplicate-rules.png) · [宽屏](../../.scratch/enterprise-parity/WP5/local-1408.png) · [中屏](../../.scratch/enterprise-parity/WP5/local-1024.png) · [手机](../../.scratch/enterprise-parity/WP5/local-390.png) · [组件检查](../../.scratch/enterprise-parity/WP5/matrix-ui.json) · [建档测试](../../.scratch/enterprise-parity/WP34510/db-customer-duplicate-settings-create.log)
