# 客户单元格铅笔编辑交接

已按 [计划](customer-cell-pencil-edit-plan-2026-10-22.md) 完成本地修改、QA 验收、数据还原及主预览切换。现在只有小铅笔进入编辑，文字、标签和留白按普通单元格行为打开客户抽屉。

| 运行位置 | 构建目录 | BUILD_ID |
| --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-cell-pencil-20261022-main-r1` | `cWtivsOceMv6bmITliE-E` |
| QA 3320 / API 3012 | `.next-customer-cell-pencil-20261022-qa-r3` | `vgHKN8LVPKj8TapRZSILB` |
| 保留的旧主预览 | `.next-customer-columns-20261021-main-r2` | `weJIKid8coT-b6xw_etMd` |

## 改动

产品代码只修改三处：

- `packages/ui/src/components/customer-cell-edit.tsx`：值区是普通显示；按钮独立，24×24px 热区、14px 图标、行悬停或键盘焦点时显示，disabled 时不渲染。Radix 合并的 props 和 ref 落在按钮上。按钮阻止冒泡，Scope 只拦截 DOM 位于自身之外的 Portal 事件，普通值和留白继续冒泡。
- `apps/app/components/crm/customer-group-editor.tsx`、`customer-tag-editor.tsx`：补 `DialogTrigger asChild` 绑定铅笔。QA 发现原来的手动打开方式在 Esc 关闭后丢失焦点；绑定后恢复到铅笔。内容、保存逻辑及权限判断没有改变。

抽屉摘要及默认隐藏的客户分类、客户类型同步使用新行为。星级和公司名称没有改。跟进人、阶段菜单继续 `align="start"`；Radix 现有避让在三个视口都能保持菜单在屏幕内，无需调整展开方向。

## 验收

[QA 点击记录](../../.scratch/customer-cell-pencil-20261022/qa-basic.json)覆盖四列的值、留白和铅笔。分组、阶段、标签覆盖有值及空值；无跟进条目的测试行仍按原有规则回退显示负责人，真正的空值触发行为另由共享组件测试覆盖。

[键盘记录](../../.scratch/customer-cell-pencil-20261022/qa-keyboard.json)确认四列均可通过 Tab 到铅笔、焦点时可见、Enter 打开、Esc 关闭并返回原铅笔。独立组件测试另覆盖 Space 打开菜单。按钮可访问名称分别为“编辑客户分组”“编辑跟进人”“编辑客户阶段”“编辑客户标签”，值区没有重复的隐藏按钮名称。此项检查使用浏览器可访问语义，未运行实体读屏软件。

[扩展检查](../../.scratch/customer-cell-pencil-20261022/qa-extended.json)覆盖抽屉摘要中的跟进人、阶段和负责人，以及 1024×800、390×844 的四类编辑浮层；菜单和 Dialog 均未越出视口，文档无横向溢出。窄屏测试通过表格内横向滚动把按钮移到固定列之间再点击，没有修改固定列逻辑。

只读显示通过拦截 QA 的 `access.recordPermissions` 响应模拟 `read=true`、写权限为 false：四列均无铅笔，点值仍打开抽屉。没有修改真实账号权限。[默认隐藏列检查](../../.scratch/customer-cell-pencil-20261022/qa-hidden-columns.json)确认分类和类型同样只由铅笔打开菜单。

[真实 QA 保存记录](../../.scratch/customer-cell-pencil-20261022/qa-save.json)执行了分组取消再恢复、标签取消再恢复、阶段清空再恢复，以及跟进人菜单中负责人切换再恢复，共 8 次成功保存。Dialog 内点击、菜单选择和保存都没有误开抽屉。

新增 [组件测试页面](../../apps/app/test/customer-cell-edit.browser.tsx)和[测试服务](../../apps/app/test/customer-cell-edit.browser-server.ts)。[7 项浏览器组件测试](../../.scratch/customer-cell-pencil-20261022/component-tests.json)覆盖值区与铅笔的事件分离、空值、disabled、Radix asChild/ref、菜单和 Dialog Portal、键盘关闭与 24px 热区。复跑方式：

```powershell
bun apps/app/test/customer-cell-edit.browser-server.ts
node .scratch/customer-cell-pencil-20261022/test-component.mjs
```

测试服务只监听 127.0.0.1:4397，不使用数据库；读取 QA profile 指定构建的共享样式。此次临时测试服务已停止，QA 和主预览保留运行。

UI/App 类型检查、QA 和主预览生产构建通过。应用调用处及新增测试的仓库 Biome 检查通过；仓库原配置排除共享 UI 目录，对共享文件另做格式和定向检查。静态事件元素规则在额外检查配置中关闭，因为 Scope 的处理器只隔离 Portal 冒泡，不把显示区做成交互控件；仓库配置没有修改。

## 主预览与数据保护

[主预览复查](../../.scratch/customer-cell-pencil-20261022/main-verification.json)确认实际四列的值区打开抽屉、铅笔打开编辑、Esc 恢复焦点。浏览器仅放行 GET/HEAD，录制到的写请求 0，pageerror、控制台错误和 HTTP 失败均为 0。

截图：

| 状态 | 文件 |
| --- | --- |
| 主预览铅笔悬停 | [截图](../../.scratch/customer-cell-pencil-20261022/main-hover.png) |
| 点值打开客户抽屉 | [截图](../../.scratch/customer-cell-pencil-20261022/main-value-drawer.png) |
| 点分组铅笔 | [截图](../../.scratch/customer-cell-pencil-20261022/main-pencil-客户分组.png) |
| 点跟进人铅笔 | [截图](../../.scratch/customer-cell-pencil-20261022/main-pencil-跟进人.png) |
| 点阶段铅笔 | [截图](../../.scratch/customer-cell-pencil-20261022/main-pencil-客户阶段.png) |
| 点标签铅笔 | [截图](../../.scratch/customer-cell-pencil-20261022/main-pencil-客户标签.png) |
| 390px 阶段菜单 | [截图](../../.scratch/customer-cell-pencil-20261022/qa-390-客户阶段.png) |

QA 使用两条带 `pencil-qa-` 前缀的合成客户，以及各一条测试分组、标签、阶段；完成后连同关联、历史和审计记录删除。写入前后计数完全一致：

| 表 | 测试前 / 清理后 |
| --- | --- |
| company | 12 / 12 |
| customerGroup | 10 / 10 |
| customerTag | 12 / 12 |
| customerStage | 0 / 0 |
| customerGroupMembership | 2 / 2 |
| customerTagAssignment | 2 / 2 |
| customerFollower | 2 / 2 |
| customerHistoryEvent | 62 / 62 |
| accessAudit | 41 / 41 |

[切换回执](../../.scratch/customer-cell-pencil-20261022/switch/switch-result.json)核对客户、联系人、邮件、邮箱表的切换前后摘要一致。主库保持 7838 个客户、7837 个主要联系人、列偏好 0 条，本批主库测试记录 0。没有新增迁移或修改数据库结构。

[完成回执](../../.scratch/customer-cell-pencil-20261022/completion.json)包含 40 次 API/App 健康检查、0 失败、新 BUILD_ID、源码哈希复核、数据计数和四项 false。根 `.env` 未改，Agent 没有启动，没有访问原站、连接 Ubuntu 或提交代码。旧构建及切换前 profile/运行回执保留，未删除。
