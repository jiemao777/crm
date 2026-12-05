# 客户详情交接：r25

## 这一版做了什么

r23 之后回到「还差的部分」，本轮实现**桌面客户抽屉拖动调宽**（OKKI 原站的 600px 固定宽改为可拖拽并记忆），并补上断点变化时的宽度回收。联系人更多菜单、日程紧凑概览、跟进模板仍未开始。

## 当前运行状态（实测）

| 项目 | 值 |
| --- | --- |
| 构建目录 | `apps/app/.next-customer-tabs-r25` |
| BUILD_ID | `h4m10IPmRR0kJr0XXmOSl` |
| 上一版 | `.next-customer-tabs-r24` / `jJsyl7QXOwAiXPv1SJDL4`（首次加入调宽但缺断点回收）→ r23 `SF-l5NRYlRq9TCtPCA67K` |
| API / App | pid 48228 / 60276，监督进程 31264，启动 2026-10-19T08:07:29Z |
| 四旗 | 全 `false`；Agent 未启动，2012 无监听 |
| 业务摘要 | 切换前后一致：27 / 25 / 1063 / 1、迁移 170 |
| 预览数据库 | `crm_ingcho_preview_view_86b1264bc6b281e0` |

## 拖动调宽

- `packages/ui/src/lib/customer-sheet-width.ts`：宽度约束（480–1100，且至少留 320px 工作区）、指针换算、localStorage 解析。
- `packages/ui/src/components/customer-sheet-resizer.tsx`：抽屉左缘 6px 拖拽把手；`role="separator"` + `aria-label`；键盘 ←/→ 每次 16px、Home 回到 600；指针拖拽期间锁定光标与选区；宽度写 localStorage 并在挂载/视口变化时回收（<640px 清除 inline 宽度，交回移动端 Drawer）。
- `apps/app/components/detail-sheet.tsx`：仅 `size="customer"` 时挂载把手。
- 保持 r20 的覆盖布局：不加灰遮罩、不改全局 z-index、背景工作区不缩。

浏览器实测（r25，1536 视口）：

| 场景 | 结果 |
| --- | --- |
| 初始 | 抽屉 600px，把手存在，无存储值 |
| 键盘两次 ← | 632px 并写入存储 |
| 指针向右拖 100px | 532px，`main` 仍为 992px（背景不挤压） |
| 刷新 | 抽屉以 532px 恢复 |
| 缩到 500px 视口 | 桌面 sheet 不渲染，`scrollWidth=500`（无横向溢出） |
| 再放回 1536 | 抽屉按 532px 重新应用 |

单位测试：`apps/app/test/customer-sheet-width.spec.ts` 4 测试 14 断言；app 全量 431 测试通过（新增 4）。类型检查（app + ui）通过。

## 仍未完成（下一轮）

1. 联系人区块的更多菜单（设为主要联系人/打开/写信集中到一个 ⋮ 菜单）与排序。
2. 日程紧凑概览与展开/编辑。
3. 跟进模板（模板存储、权限、输入框套用）。
4. 历史卡片里客户分类行的截图证据。
5. 局部 fixture 撤权/权限测试 ≠ 完整权限矩阵验收。

整体任务 #11 保持进行中；Agent、AI 背调、外部匹配继续暂停。
