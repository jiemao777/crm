# 客户页与邮件页性能验收

## 改动

- 流式代理测试让 TypeScript 推断计时器句柄，并在测试退出时调用清理函数。测试原有的 200 ms 超时、流式响应和取消断言继续执行。
- 客户表格关闭逐行详情链接的自动路由预取。鼠标悬停仍预取抽屉数据，普通点击仍开抽屉，修饰键仍走完整详情链接。
- 客户行菜单首次打开时才挂载菜单里的操作。首次挂载后保留子组件，避免分组等操作弹窗随菜单关闭而卸载。权限查询和写入继续使用原服务。
- 回归时在联系人表格复现 React 418。表格现与客户页和邮件页一样，在浏览器接管页面后挂载消耗实时权限和查询状态的内容。
- 邮件侧栏入口按实际点击请求页面。桌面和移动入口使用同一预取配置，避免指针进入和点击相邻发生时重叠加载邮件列表。

## 验收口径

Playwright 驱动已登录的 Chrome，在 3312 测试两张真实列表。隔离库准备合成的 3,318 个客户、5,115 个邮件会话和 51,150 封邮件。首屏实际出现 23 条私海客户和 100 条邮件。计时从打开、刷新或点击侧栏开始，到首个真实列表项可见并经过两个浏览器渲染帧为止。首开每次使用保留登录态的新浏览器上下文，刷新沿用当前上下文，站内导航从另一张列表点击侧栏。默认动效和减少动态效果分别测量。结果适用于此次本机数据与运行条件。

初步采样用 Playwright 元素等待，发现客户页两次超标。为减少元素等待的轮询间隔，正式前后对照改用浏览器渲染帧检测。正式基线 36 次中，三次从客户切入邮件超过 1 秒，最慢 1108 ms。该轮请求记录中有 62 次可见行触发的客户详情 RSC 预取。首个优化构建的 48 次减少动效和 24 次默认动效样本均达标，观测区间内的详情自动预取为 0。加入联系人水合修复的构建中，默认动效仍出现一次 1044 ms 的切入邮件，浏览器记录到多条重叠邮件路由请求。随后关闭邮件侧栏入口的自动预取。[正式基线](../../.scratch/enterprise-parity/performance/baseline-render.json) · [第一个优化构建](../../.scratch/enterprise-parity/performance/candidate-default-motion.json) · [1044 ms 样本](../../.scratch/enterprise-parity/performance/candidate-r2-default-motion.json)

## 最终验收

最终构建两种动效各测 8 轮，共 96 次，全部在 1 秒内。以下每格包含两种动效的 16 次样本，单位为毫秒。

| 页面 | 首开范围 | 刷新范围 | 从另一页切入范围 |
| --- | ---: | ---: | ---: |
| 客户 | 447–757 | 419–589 | 570–806 |
| 邮件 | 427–576 | 383–479 | 623–775 |

16 次从客户切入邮件各观察到 1 条邮件页面 RSC 请求，客户详情自动预取为 0。96 个样本记录的页面错误为 0。另验收客户星级写入、行操作菜单和分组弹窗、客户详情抽屉、邮件选中后正文区域，以及 WP14 两轮回归和最终构建复测。App 独立 `tsc`、生产构建与 30 项定向单测通过。[减少动效](../../.scratch/enterprise-parity/performance/final-reduced-motion.json) · [默认动效](../../.scratch/enterprise-parity/performance/final-default-motion.json) · [交互记录](../../.scratch/enterprise-parity/performance/actions.json) · [WP14 最终复测](../../.scratch/enterprise-parity/performance/wp14-final-preview.json)

3312 构建目录为 `.next-enterprise-list-performance-r3`，BUILD_ID 为 `QxjYCZz1yvgVcH0fXda6U`。3310 和 3311 服务 WP1，前端 manifest 和 API 健康均返回 200。测试数据写入 55442 隔离库，清理后四类合成记录计数均为 0。本轮沿用现有数据库结构。[运行核对](../../.scratch/enterprise-parity/performance/runtime-check.json) · [清理回执](../../.scratch/enterprise-parity/performance/fixtures-cleanup.json)

从仓库根目录复跑。验收脚本会在隔离库准备和清理合成数据。

```powershell
& ./.scratch/enterprise-parity/performance/acceptance.ps1 -Runs 8
& ./.scratch/enterprise-parity/performance/runtime.ps1
```

3312 如需回退到本轮前的 WP14/WP15 构建，使用 `WP34510/preview.mjs stop` 停止隔离预览，恢复 `performance/wp15-runner.mjs` 和 `performance/wp15-build.json` 到 `WP34510/runner.mjs` 和 `WP34510/preview/build.json`，再用同一预览脚本启动。
