# 客户详情交接：r20

## 接手先看

项目：`F:/AIcrm`。用户要求以 OKKI 原站为参照，完成客户详情界面与非 AI 功能。当前并未整体完成。

最后交付是客户抽屉覆盖布局修复。已构建并切换本地预览，未部署远端。以下运行信息来自 r20 构建与切换回执；接手时仍须核对实际进程，不把文档当成实时状态。

| 项目 | 最近已验状态 |
| --- | --- |
| 本地地址 | `http://localhost:3200/ingcho/companies` |
| 构建目录 | `apps/app/.next-customer-tabs-r20` |
| BUILD_ID | `mbVdSPhvXy9ajdFDJkVu2` |
| 上一版 | `.next-customer-tabs-r19` / `_iXgMaFvWbaA4o3XhBgSz` |
| 运行方式 | API/App-only，Agent 未启动 |
| 预览数据库 | `crm_ingcho_preview_view_86b1264bc6b281e0` |
| 安全边界 | 根 `.env`、业务四表摘要、迁移数量在切换前后未变 |

只读验收客户：

`http://localhost:3200/ingcho/companies?record=company:cmuv2eyg80000g4u8ug1kq4m6&tab=overview`

## 用户已确认的范围

- 交互按原站核实，不凭主观另做“近似方案”。此前自主设计的邮件折叠方案已被否决，不能恢复。
- 用户明确要求继续暂停 Agent 和 AI 背调；外部企业匹配、关键词推荐、专有追踪暂缓。这些是暂缓，不是已实现，也不应阻塞普通编辑和动态功能。
- 只做本地构建与安全切换，不远端部署。
- 真实业务保持只读。保存、合并、失败和撤权测试使用隔离 fixture；不能对真实客户试提交，不能点真实邮件造成已读副作用。
- 保持四旗 `false`：`MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED`。
- 保留既有助手及离线行为，不删除、改名或擅自启动 Agent。
- 简体为本轮主要验收语言，但不能破坏英文、繁体、个人邮件时区、权限和重复确认流程。
- 保留工作区既有未提交修改，不回滚无关内容，不添加代码注释，不添加共同作者提交署名。

## r20 抽屉修复

### 根因

源站与本地抽屉都是右侧 `fixed`、宽600px、全高、无灰遮罩。问题不是本地完全没有浮层，也不是简单把 `z-index` 从50调成1000就能解决。

`packages/ui/src/components/customer-approved.css` 原有规则在客户抽屉打开时给背景 approved 内容加 `margin-right: 600px`。在1536×1024视口，工作区因此从1432缩成832，表格滚动容器从1400缩成800，造成左右并排的观感。

### 改动

- 移除上述背景让位规则。
- 给 `[data-slot="sheet-content"][data-customer-design="approved"]` 添加源站实测的三层左侧阴影。
- 不改全局 `z-index`，不加灰遮罩，不改联系人/询盘抽屉，不改业务逻辑。
- 新增回归测试：`apps/app/test/customer-drawer-overlay.spec.ts`。

### 验收

- 12项测试、43断言通过；类型检查、独立构建和安全切换通过。
- bsk：打开前后工作区均1432px，表格容器均1400px。
- 抽屉位置 `x=936, y=0`，大小600×1024，无灰遮罩，阴影与取证值一致。
- 编辑弹窗可以在抽屉上正常打开、关闭；未输入或提交真实修改。
- 390px手机视口：文档 `scrollWidth=390`，原手机 Drawer 保留。
- 自有 bsk 会话 `xrip`、`mwvq` 已停止。

证据：`.scratch/customer-tabs-r20/`。

**桌面最终截图用 `desktop-settled.png`，不要用 `desktop.png`，后者拍到了加载态。** 手机和弹窗截图为 `phone.png`、`dialog.png`。几何数据见 `closed.json`、`open.json`、`open-settled.json`、`phone.json`；构建与切换见 `build.json`、`switch-result.json`。调查证据在 `.scratch/drawer-layer-check/`。

首轮类型检查曾因测试正则使用 `s` 标志失败，已移除并重新通过；使用 `tests-final-run.log` 和 `types-final-run.log`，不要把早期失败当成当前状态。

## 此前已完成且应保留的能力

| 范围 | 已完成内容与边界 |
| --- | --- |
| 动态 r10 | 真实邮件按邮件ID去重，跨会话按发送时间逐封排序，按个人邮件时区分年，展示摘要、图片和附件；计数仅指已加载，不是全库总数 |
| 资料/文档/历史 r16 | 资料四组默认展开可折叠；文档紧凑工具栏、权限与原上传流程；历史差异与分页。隔离数据验证文档21条、历史23条及订单分页 |
| 商机 | 可见商机的真实订单及本页订单产品，权限失败不保留旧数据；询盘不称订单，订单产品不称成交产品 |
| Tips r17 | 待回复、未查看邮件、真实 CONTACT_CREATE 审计事件合流；分页去重、来源独立权限与重试；不推测不存在的联系人创建历史 |
| 基础编辑 r18 | 集中编辑11个基础字段，只提交变化值，空名称拒绝、脏草稿放弃确认、失败留草稿、权限门控，复用重复确认 |
| 合并 r19 | 任意可见且可读/可合并的私海候选，搜索、分页、跨页选择，最多99个来源，固定保留当前客户；复用逐字段预览、版本快照和最终确认 |

r19 的合并成功、冲突拒绝、取消不写入等验证在隔离模拟接口上完成，**不是在真实业务数据库里执行过合并**。任意切换保留客户也不在已实现范围内。

不同版本的测试数字不可混作 r20 全部重新执行。r19当时是55测试202断言，r20本轮是12测试43断言。

## 仍需完成的非 AI 工作

### 1. 完整集中编辑

现在只有以下11项进入集中表单：

`name`、`shortName`、`customerNumber`、`domain`、`website`、`industry`、`phone`、`email`、`fax`、`linkedinUrl`、`description`。

负责人、分类、地区、自定义字段仍在原资料页编辑，不能声称“完整集中编辑”已完成。接手需先核对这些字段各自的读写权限、更新接口和必填规则；不能直接把多个独立保存请求拼在一起冒充原子保存。

还需补验：重复警告分支、跨桌面/手机断点时草稿保持。已知宿主在断点切换时可能重挂载关闭弹窗，现有手机截图不能证明草稿保持。

### 2. 动态及交互

- 对照原站继续核实动态搜索、排序、跟进模板和折叠输入。
- 搜索若只覆盖已加载内容，必须明确标注范围，不冒充全库搜索。
- 复核联系人更多菜单、新增/排序及日程紧凑概览、展开/编辑行为，区分已有功能与尚缺的交互证据。
- 名称链接独立页与行点击抽屉的双路径、拖动抽屉宽度等旧清单项仍需核对，不能因本次浮层修复自动标完成。
- 不把局部 fixture 撤权测试称为完整业务权限矩阵验收。

整体任务 #11 保持进行中。外部能力范围确认任务 #12 的用户答复已是“继续暂停”，不应再次要求用户决定是否启动 Agent。

## 代码入口

- 抽屉视觉：`packages/ui/src/components/customer-approved.css`
- Sheet：`packages/ui/src/components/sheet.tsx`
- 抽屉宿主：`apps/app/components/crm/record-sheet/record-sheet-host.tsx`
- 客户详情：`apps/app/components/crm/record-sheet/company-sheet.tsx`
- 集中编辑：`apps/app/components/crm/customer-profile-editor.tsx`
- 编辑差异计算：`apps/app/lib/customer-profile-edit.ts`
- 重复确认：`apps/app/components/crm/customer-duplicate-confirmation.tsx`
- 自定义字段：`apps/app/components/crm/custom-fields-panel.tsx`
- 合并选择：`apps/app/components/crm/customer-merge-dialog.tsx`
- 合并预览：`apps/app/app/(app)/[slug]/companies/merge-review.tsx`
- 动态：`apps/app/components/crm/timeline/customer-activity-feed.tsx`、`activity-composer.tsx`
- 权限：`apps/app/lib/use-access.ts`，不是 `use-record-access.ts`
- 公司更新合同：`apps/api/src/companies/companies.contracts.ts`
- 公司更新事务：`apps/api/src/companies/companies.service.ts`
- 自定义字段更新：`apps/api/src/companies/customer-fields.service.ts`
- 隔离浏览器宿主：`apps/app/test/customer-groups.browser.tsx`、`customer-groups.browser-server.ts`

## 接手执行顺序

1. 阅读 `AGENTS.md`、`docs/design.md`、`docs/design-implementation-contracts.md` 和与任务匹配的技能；涉及API、Agent或环境时再读相应规则。
2. 核对当前构建与 `.scratch/ingcho-local-runtime.json`，确认四旗关闭、Agent未启。不采用历史文档里的旧“当前版本”。
3. 优先补齐完整编辑的字段和权限合同，再补隔离保存、取消、失败、重复确认和撤权测试。
4. 完成动态搜索/排序/模板的取证与实现，明确数据范围；保持现有邮件语义与时区。
5. 运行相关测试和 `bun run check-types`，独立构建后安全切换，再用 bsk 做桌面/手机只读验收。
6. 更新交接与未完成清单。整体未齐不能关闭任务 #11。

### 构建和浏览器注意事项

构建模板：`.scratch/customer-tabs-r20/build.mjs`、`switch.mjs`。下一版复制到新目录，修改目标构建目录和旧版断言，不直接重跑会覆盖/拒绝已有产物的r20脚本。旧版切换断言应核对实际运行版本，而不是机械复制r19。

构建使用不可达的build-only数据库，恢复 `next-env.d.ts`；切换脚本核对守护进程身份和创建时间、备份旧回执，比较业务摘要。不得只凭端口有响应就认定是新构建。

bsk 使用自己 `session start` 返回的ID，不从 `session list` 盲取他人会话，不借用用户标签。截图先等数据和动画稳定，读图后才可验收；完成后 `bsk session stop <id>`。真实页面只打开查看，不提交编辑或合并。

## 文档索引与历史歧义

- 当前总览：`docs/plan/customer-detail-parity-current.md`
- 各标签阶段记录：`docs/plan/customer-tabs-reproduction-2026-10-18.md`
- 动态记录：`docs/plan/customer-activity-reproduction-2026-10-18.md`
- 环境：`docs/environment.md`

这些文档保留了很多历史段落，其中出现的“当前”“最新”和未完成表并不都代表r20。接手以本文件的版本边界、最新回执及实际代码为准，不能把r10/r18/r19的历史描述当作当前运行状态。
