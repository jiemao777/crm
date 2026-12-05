# 客户页面质感交付说明（星级、阶段、标签、图标）

日期：2026-11-13。执行依据：[customer-texture-plan-2026-11-13.md](customer-texture-plan-2026-11-13.md)。本机 App `http://127.0.0.1:3310/pangoo`，info@ 账号，数据仍是本地 `crm_pangoo_dealb_20261110`。没有访问原站。

## 1. 结论

- 星级、客户阶段、客户标签三个组件的样式已按计划改完；字体、字号、行高、表头高度未动。
- 原站存档里星级的实心橙黄、未评浅灰，阶段实心色块，标签同色描边加同色淡底，均已在组件层实现；颜色值取自截图取样或原站缓存，不是原站计算样式。
- **13 条颜色已按用户授权回填**：3 个阶段用本地保存的原站 API 响应里的 `status_color`，3 个标签用原站截图取样，其余 7 个标签用同色系建议色（见第 7 节）。改前备份在 `.scratch/customer-texture-20261113/color-backup-20261113.json`。

## 2. 改动

| 文件 | 内容 |
| --- | --- |
| `packages/ui/src/styles/globals.css` | 新增 `--rating`（#F4A127）、`--rating-empty`（#D9D9D9）、`--follow`（#FF5752）、`--stage-empty` / `--stage-empty-foreground`；暗色主题分别给 #FFB52E、#4A4A4A、#FF6B66、#4A4A4A、#E5E5E5。`@theme inline` 映射 `text-rating` / `text-rating-empty` / `text-follow` |
| `packages/ui/src/lib/color-contrast.ts` | 新增颜色工具：六位/三位 hex 解析、相对亮度、对比度、阶段底色选白/深字（亮度阈值 0.38）、标签文字按 4.5:1 自动压暗或提亮、同色淡底混合 `tintColor` |
| `packages/ui/src/components/star-rating.tsx` | 已评、未评都用 `StarFilled`，只用颜色区分；`radiogroup`、方向键、Home/End、aria-label 均未改 |
| `packages/ui/src/components/customer-stage-badge.tsx` | 新增。实心底色、白字/深字按亮度、12px、高 20px、圆角 3px、左右 7px；无阶段显示中性灰“无” |
| `packages/ui/src/components/customer-tag.tsx` | 白底改为按颜色亮度生成的同色淡底（暗色 10% / 浅色 20%，与截图的紫 #EFEBFC、绿 #DFF2E6 一致）、1px 同色边、同色文字、12px、高 20px、圆角 2px；文字对比度按实际淡底计算；暗色主题用深色卡片底混合；`CustomerTagList` 增加 `max` 与“+n” |
| `packages/ui/src/components/customer-cell-edit.tsx` | 行内编辑铅笔 14 → 16px，`strokeWidth` 1.5 |
| `packages/ui/src/components/customer-follow-toggle.tsx` | 已关注用 `text-follow`（#FF5752），未关注仍是灰色线框 |
| `app/components/crm/customer-stage-picker.tsx` | 单元格、下拉项、触发器都改用 `CustomerStageBadge`；清空项显示“无”，不再用“未设置”文字 |
| `app/components/crm/customer-tag-editor.tsx` | 抽屉/详情头部 chips 改用 `CustomerTag`；列表单元格最多显示 3 个标签 + “+n” |
| `app/app/(app)/[slug]/companies/settings/customer-stage-settings.tsx` | 阶段管理表格预览改用 `CustomerStageBadge` |
| `app/components/crm/record-sheet/company-sheet.tsx` | 资料页签的“客户标签”从纯文字按钮改为 chips，与左栏标签卡一致 |

## 3. 检查与构建

| 项目 | 结果 |
| --- | --- |
| `@crm/ui` check-types | 通过 |
| `app` check-types | 通过 |
| `app` 测试 | 476 pass / 0 fail |
| Biome | 改动的 app 文件 0 诊断；`packages/ui/src/components` 被根 `biome.jsonc` 排除，不在 Biome 范围 |
| 生产构建 | 新目录 `apps/app/.next-customer-texture-20261113`，**BUILD_ID `Y4oTuBqsC7nRuw9vMQYJP`** |
| 启动脚本 | `.scratch/customer-polish-20261112/dealb/customer-polish.mjs` 与 `.scratch/ui-polish-20261111/dealb/dealb.mjs` 的 `APP_BUILD_DIR` 均已指向新目录 |
| 运行确认 | `/_next/static/Y4oTuBqsC7nRuw9vMQYJP/_buildManifest.js` 返回 200 |

实测计算样式（info@，1408×800）：

- 星级：已评 `rgb(244,161,39)`，未评 `rgb(217,217,217)`，16px，5 个 `role=radio`，aria-label `1 / 5`…`5 / 5`。
- 阶段：高 20px；“无”`#D9D9D9` + 深灰字；有阶段时用该阶段 `color` 作底，白/深字按亮度自动选择。回填后“及时关注”`rgb(216,117,56)` 白字，“供应商”`#BC5959` 白字，“NEW”`#188AE8` 白字。
- 标签：高 20px，1px 同色边，文字同色，底色是同色淡底。“无需盘活”边/字 `#5F3ADF`、底 `#EFEBFC`；“需月报价更新信息”边 `#61BC81`、字 `#396F4C`、底 `#DFF2E6`（与原站截图取样一致）；“高优推荐”边 `#E43E3E`、字 `#B93232`、底 `#FCECEC`；“酵母”边 `#80C463`、字 `#4C743A`、底 `#E6F3E0`。
- 行高 40px、表头 50px；1408 / 1024 / 390 文档无横向溢出。
- 暗色：星级 `#FFB52E`；标签底 `#171F31`，文字按底色自动提亮；“无”阶段底 `#4A4A4A`、字 `#E5E5E5`。
- 键盘：在“新建客户”表单里测试方向键 / Home / End，`5 / 5 → 1 / 5 → 2 / 5`，焦点跟随；未提交，未保存。
- 控制台：只有既有的 `customerFields.list` 403（info@ 没有字段设置读取权限），没有新增应用报错。

## 4. 调用点查看结果

| 位置 | 结果 |
| --- | --- |
| 私海列表 | 已看（横向滚动到星级/阶段/标签列）。星级金黄 5 颗；“无”灰块、“及时关注”橙底白字；标签紫/绿/红描边 |
| 完整详情左栏 | 已看。标签彩色描边、阶段“无”灰块、星级金黄 |
| 资料页签 | 已看。标签改为彩色 chip（带 +），阶段触发器是“无”灰块，星级金黄 |
| 抽屉头部/展开 | 左栏标签 chip、星级已看；阶段在展开区，DOM 验证为“无”灰块，未单独截展开图 |
| 公海列表 | 已看。当前数据 4,525 行标签列全部是“—”，没有阶段列；没有可验证的彩色标签/阶段 |
| 标签管理 | 已看。10 个标签全部按回填颜色和同色淡底预览，与列表一致 |
| 阶段设置 | 正式页面仍看不到（info@/Bryan 没有 `settings` 读取权限，`?tab=stages` 回退到标签管理）；用仓库自带的隔离 fixture 渲染了真实的 `CustomerStageSettings`，表格预览正确显示实心 badge，见 `fixture-stage-settings-1408.png`。fixture 颜色是测试数据，不代表线上 |
| 新建客户抽屉 | 已看。星级空态浅灰，阶段下拉的“无/供应商/NEW/及时关注”显示对应底色 |
| 批量打标弹窗 | 未打开；该弹窗是复选框列表，不渲染 `CustomerTag` |
| 关注心形 | 本地没有已关注客户，未看到红色实心；`text-follow` 规则已在构建 CSS 中确认存在 |

## 5. 颜色通路验证

在列表里把标签、阶段元素的颜色临时改成紫、绿、黄、蓝，确认边和文字同色、同色淡底；再用对比度工具验证浅色会自动压暗：

| 原色 | 生成淡底 | 文字 | 对比度 |
| --- | --- | --- | --- |
| `#5F3ADF` | `#EFEBFC` | `#5F3ADF` | 5.69 |
| `#61BC81` | `#DFF2E6` | `#396F4C` | 5.06 |
| `#E2AD28` | `#F9EFD4` | `#856618` | 4.69 |
| `#4AA8EB` | `#DBEEFB` | `#316E9A` | 4.61 |

## 6. 与原站对照

![对照](../../.scratch/customer-texture-20261113/compare-texture-final-1408.png)

左边是原站存档 `source-20261015/customer-list-scrolled.png`，右边是本机 `?rating=5`。星级、阶段实心块、标签描边、标签同色淡底（紫 `#EFEBFC`、绿 `#DFF2E6`）、标签 2px 圆角都已对齐。仍可见的小差异：原站“无”阶段是 #CCC 白字，本地按可读性用 `#D9D9D9` 深灰字。

## 7. 颜色回填（2026-11-13 已执行）

3 个阶段来自本地保存的原站 API 响应 `.scratch/okki-source-audit-20261012/all-pages-current-network-private.json` 第 67567 行的 `status_color`，不是猜的：

| 阶段 | 颜色 | 来源 |
| --- | --- | --- |
| 供应商 | `#BC5959` | 原站缓存 `status_color` |
| 及时关注 | `#D87538` | 原站缓存 `status_color`，与原站截图取样一致 |
| NEW | `#188AE8` | 原站缓存 `status_color` |

10 个标签：

| 标签 | 颜色 | 来源 |
| --- | --- | --- |
| 无需盘活 | `#5F3ADF` | 原站截图取样 |
| 中阶优选 | `#8B6FE8` | 原站截图（浅紫） |
| 需月报价更新信息 | `#61BC81` | 原站截图（绿色） |
| 高优推荐 | `#E43E3E` | 建议色 |
| 低优维系 | `#4AA8EB` | 建议色 |
| 待定货 | `#E2AD28` | 建议色 |
| 酵母 | `#80C463` | 建议色 |
| ANNA | `#8D54BD` | 建议色 |
| Bryan | `#4B679D` | 建议色 |
| Lysine | `#209890` | 建议色 |

执行方式：直接连本地 `crm_pangoo_dealb_20261110`，在一个事务里更新 13 行的 `color`、`version + 1`；改前整行备份到 `.scratch/customer-texture-20261113/color-backup-20261113.json`。**没有走“客户设置”的保存接口，因此没有产生设置审计记录**；这是这次直接改库的代价。要恢复，按备份 JSON 把原 `color`、`version` 写回即可。7 个建议色可以随时在“客户设置 → 标签管理”里改。

## 8. 差异收尾与仍存在的边界

- **绿色标签淡底**：已解决。`CustomerTag` 现在按颜色亮度生成同色淡底：深色 10%、浅色 20%；紫 `#EFEBFC`、绿 `#DFF2E6` 与原站截图取样一致，暗色用深色卡片底混合。
- **阶段设置页**：组件已在隔离 fixture 中实测渲染；正式页面仍只有拥有 `settings` 读取权限的账号能进入，info@/Bryan 都是 member，这是权限事实，不是组件问题。
- **列表单元格两行标签**：没有采用。20px 标签两行 + 4px 行距 = 44px，会突破验收要求的 40px 行高；列表保持单行、最多 3 个 + “+n”，可换行的详情左栏/资料页签已经是 4px 行距并完整展示。若以后允许行高变 44px，可以再加。
- 没有写客户数据、列偏好；按授权写了 13 条标签/阶段颜色（见第 7 节），有备份，没有设置审计记录。没有 Git 提交，没有代码注释。
- 证据目录：`.scratch/customer-texture-20261113/`（`final-tint-list-1408.png`、`final-tint-list-dark-1408.png`、`final-tint-settings-tags-1408.png`、`final-tint-detail-1408.png`、`fixture-stage-settings-1408.png`、`compare-texture-final-1408.png`、`color-backup-20261113.json`）。
