# 客户详情交接：r44（第 11 项：菜单与二级弹窗盘点；第 12 项：全局回归初查）

## 第 11 项：菜单与二级弹窗盘点（代码层面，未改代码）

预览仍被另一会话占用，无法在真实页面逐一点开；本轮按代码枚举入口，供后续对照原站时逐项勾选。

### 客户详情「更多操作」（company-sheet 630–672 行）

| 入口 | 组件 | 权限门 |
| --- | --- | --- |
| 合并 | `CustomerMergeDialog` | `company.merge` + 记录 `merge` |
| 跟进人 | `CustomerFollowingMembers` | 记录级 |
| 移入公海 | `CustomerPoolRelease` | `record.release` |
| 重建邮件动态 | `CustomerMailTrail showEntries={false}` | 邮件事务权限 |
| 共享跟进 | `CustomerShareFollowing` | 记录级 |
| 补充信息（背调） | `EnrichmentActions` | 需域名 |
| 删除 / 回收站 | `RecordActions` → `CompanyRecycleAction`（二次确认 + 后果说明） | `company.delete` |

### 客户列表

- 行「客户操作」：写邮件、批量跟进、分组移动、负责人转移、关注、移入公海（无删除入口，删除在详情页）。
- 批量工具栏：批量跟进、标签、字段、分组移动、导出（提交导出任务后给 `/companies/export` 链接）。
- 全局入口：导入（`/companies/settings?tab=import`）、导出（`/companies/export`）、公海、客群、重复搜索、回收站、客户设置。

### 二级弹窗

合并预览/确认、移入公海原因、负责人转移、跟进人退出、共享跟进、补充信息、删除确认（`AlertDialog`）、导出任务确认、导入预览/确认——均存在对应组件；**本轮没有逐一打开**（预览占用）。

### 疑似缺口（待原站确认后再动）

1. 客户详情菜单没有「导出」；列表导出只能按筛选条件整体导出。
2. 行菜单没有「删除」，删除只在详情页。
3. 「复制链接 / 复制客户 ID」在详情菜单中不存在。

以上三点均为**推测**，未取得原站证据，不做实现。

## 第 12 项：全局回归初查（代码 + 测试）

- 字体：`--font-sans` 为系统中文栈（-apple-system、Segoe UI、PingFang SC…），未见 Web Font。
- 圆角：`--radius: 5px`（默认主题），另有 4px 分支；与 `docs/design.md` 的「圆角取自尺度」一致。
- 控件高度/字号、图标、弹窗尺寸：分别由 `packages/ui` 的 button/input/dialog 统一类控制；`ui-b2-frame` 等测试覆盖部分框架文案与布局。
- 测试：app **445 通过 / 4 失败**（4 项仍为并发改动 `customer-workspace.tsx`、`customer-detail-tabs.ts` 导致）。
- **未做**：桌面/窄屏的逐像素对照、缩放与长内容布局检查（需要真实页面）。

## 状态

- 本轮**未改产品代码**。
- 未切换：预览仍被 `.next-customer-owner-20261019-r1` 占用。

## 下一步

12 项清单的代码层盘点已完成；剩余工作集中在「真实页面验收」与两条明确的功能缺口（详情导出、行删除入口）。建议先解决预览占用，再一次性补齐第 1–12 项的真实页面证据。
