# WP0 交付说明：侧栏收尾与视觉验收（2026-11-17）

对应计划 `docs/plan/enterprise-admin-parity-plan-2026-11-17.md` 的 WP0。本轮只做构建、验收和侧栏单元测试，没有改业务逻辑。

## 改动文件

| 文件 | 改动 |
|---|---|
| `.scratch/ui-polish-20261111/dealb/dealb.mjs` | `APP_BUILD_DIR` 改为 `.next-pangoo-admin-nav-20261117`；改前副本在 `.scratch/enterprise-parity/WP0/before/dealb.mjs.before` |
| `.scratch/customer-polish-20261112/dealb/customer-polish.mjs` | 同上，两份启动器指向同一构建目录；副本在 `before/customer-polish.mjs.before` |
| `packages/ui/src/components/settings-navigation.tsx` | 抽出并导出 `COLLAPSED_KEY`、`filterGroups`、`readCollapsed`、`writeCollapsed`，组件改为调用它们；渲染结构和类名未变 |
| `apps/app/test/settings-navigation.spec.ts` | 新增，16 项断言。覆盖搜索过滤（大小写、首尾空格、空结果、不修改源数据）与收起状态（读取、写入、storage 抛错时页面不崩） |

没有新增依赖，没有改 `main-navigation.ts`，没有改 `.env`。

## 构建与运行

| 项 | 值 |
|---|---|
| BUILD_ID | `9yiybFuncxfPXqAYlCxxC` |
| 构建目录 | `apps/app/.next-pangoo-admin-nav-20261117` |
| App | PID 38148，`127.0.0.1:3310` |
| API | PID 46416，未重启（本轮没改 API） |
| 旧构建 | `_WWRtqMXq15cql_yYrpQY` 与 `Z67Kq6aGJ5L459O3KdaoW` 的 `_buildManifest.js` 都返回 404，新构建 200 |

构建过程中先出一个中间产物 `_WWRtqMXq15cql_yYrpQY`（侧栏原样），补了单元测试并抽出纯函数后又构建了一次，最终对外服务的是 `9yiybFuncxfPXqAYlCxxC`。

## 测试

```
bun test test/settings-navigation.spec.ts test/main-navigation.spec.ts
16 pass / 0 fail / 76 expect()
```

```
bunx tsc --noEmit
test/trpc-stream-proxy.spec.ts(40,5): error TS2322: Type 'number' is not assignable to type 'Timeout'
```

只剩计划 §6 允许的那一条存量错误，侧栏改动零新增。

## 与原站对照（1408×800，实测）

| 项 | 原站（计划 §1.1） | 本地实测 |
|---|---|---|
| 侧栏宽 | 161px 含 1px 分隔线 | 161px |
| 底色 | `#F6F8F9` | `rgb(246,248,249)` |
| 分隔线 | `#F0F0F0` | `rgb(240,240,240)` |
| 标题 | 18px / 600 / `#0C163D` | 18px / 600 / `rgb(12,22,61)` |
| 标题区高 | 48px | 48px |
| 搜索框 | 144×28 | 144×28 |
| 菜单项 | 高 32、间距 4、缩进 26 | 32 / 4 / 26px |
| 菜单文字 | `rgba(31,64,112,.8)` | `rgba(31,64,112,0.8)` |
| 当前项 | `rgba(214,236,255,.5)`、600、4px 圆角 | 同 |

中文下标题为「企业管理」，六个分组为 基础管理 / 销售管理 / 交易管理 / 沟通管理 / 流程规则管理 / 数据管理，侧栏共 17 个菜单项。

## 交互验收

| 项 | 结果 |
|---|---|
| 收起 | 点击「收起菜单」后 aside 消失、`localStorage["crm.administration-nav.collapsed"]="1"`、浮动「展开菜单」按钮出现 |
| 刷新保持 | 重新打开同一地址仍是收起态（stored=1, aside 不存在） |
| 展开 | 点击后 aside 回来、stored=`0` |
| 搜索过滤 | 输入「客户」只剩 客户设置 / 客户导出；输入「汇率」无匹配（本地还没有汇率设置，属预期） |
| 空结果 | 显示「无匹配菜单」，链接数 0 |
| 清空恢复 | 键盘退格清空后恢复 17 项 |
| 分组折叠 | 销售管理 `aria-expanded` true→false，可见项 17→13（该组 4 项），再点恢复 17 |
| 键盘 | 从搜索框 Tab 落到「基础管理」，`box-shadow` 有 2px `rgb(10,106,255)` 焦点环；焦点到「客户导出」按 Enter 跳到 `/pangoo/companies/export` |
| 单一高亮 | `/companies/settings` 只高亮「客户设置」；`?tab=duplicate` 只高亮「判重设置」；`?tab=fields` 只高亮「自定义字段」 |
| 双滚动条 | 管理页只有 `page-shell-scroll` 一个滚动容器（`body` 不滚动，`bodyVsDoc=0`），侧栏导航区自身滚动（880 > 649）是设计内行为 |
| 390 宽 | aside `display:none`，`<details>` 块级可展开（展开后 961px 高），文档横向溢出 0 |
| 1024 宽 | aside 正常 161px，文档横向溢出 0 |

截图（`.scratch/enterprise-parity/WP0/`）：`final-1408-access.png`、`final-1408-export.png`、`final-1024-export.png`、`final-390-export.png`、`final-1408-group-collapsed.png`，另有一组中间产物 `zh-*.png`。

## 发现的问题

1. **「回收箱」对任何人都不显示入口。** `apps/api/src/access/access.service.ts` 第 125–136 行给 owner/admin 补全权限时显式跳过了 `manage_recycle_bin`，而 `customerRecycle.*` 在第 400–408 行要求该动作 scope 为 `all`。实测 owner（peter@）的 `access.me` 里没有这条，所以菜单只有 17 项，缺的正是回收箱。计划 §2 把回收箱当作已有入口、WP15 依赖它，**需要决定**：给 owner/admin 补这一条，还是保持"必须显式授予角色"。本轮没有改授权。
2. `/settings/sales-guide` 没有 `page-shell-scroll` 容器，其它管理页都有。当前内容正好一屏，看不出问题；WP11 加页签后可能被裁。
3. 「付款计划」仍在侧栏，计划 WP6 要求并进销售订单设置后删除入口。
4. 英文文案没跟随中文改名（分组仍显示 `Process rules` 而不是「流程规则管理」）。符合"只做简体中文"的约定，但切英文会看到旧词。

## 未验证

- 鼠标悬停态配色、暗色主题下的侧栏（计划只要求按原站取 OKKI 浅色主题值）。
- 1408 以上更宽视口、以及超长菜单（新增工作包后 20 项以上）在 744px 高下的滚动表现。

## 环境说明

验收用了一个 2 小时的临时会话以便在无头浏览器里以 owner 身份打开页面，会话行已按 id 删除，数据库无残留。凭据写入 `.scratch/enterprise-parity/WP0/cookie.txt`，不进仓库文档。
