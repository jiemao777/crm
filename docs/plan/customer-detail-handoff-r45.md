# 客户详情交接：r45（第 11/12 项补充：令牌核对与阻塞说明）

## 本轮

- 第 11 项菜单清单已在 r44 完成（代码枚举）。
- 第 12 项补做设计令牌核对：

| 令牌 | 实测 | 与 `docs/design.md` |
| --- | --- | --- |
| 按钮默认高度 | `h-8`（32px），文字按钮 `rounded-full` | 一致 |
| 输入框 | `h-8` + `text-sm` + `rounded-control` | 一致 |
| 字体 | `--font-sans` 系统中文栈 | 一致 |
| 圆角 | `--radius: 5px` | 一致 |
| 客户模块字面尺寸 | 扫描 `apps/app/components/crm` 未发现 `text-[13px]`、`rounded-[…]` 等字面覆盖 | 一致 |

- 测试：app **445 通过 / 4 失败**（4 项仍为并发改动 `customer-workspace.tsx`、`customer-detail-tabs.ts`）。

## 阻塞（连续 15 轮）

本地预览被另一会话占用：`.next-customer-owner-20261019-r1` / `gTQR8cnitoNo6se2mH_ed`（supervisor 73132，05:33 启动）。切换脚本按保护规则拒绝覆盖；本会话也没有可用的独立端口方案（API harness 固定监听 3001，第二实例会冲突）。

因此 12 项清单的「实际打开验收」环节无法继续，只有隔离 harness 能覆盖一部分。

## 解除方式（二选一）

1. 对方会话切走，我接手切到 r40（已构建 `wCzp_HyT4WWa2GP5Kwxf6`），逐项补真实页面证据；
2. 明确允许我另起独立预览（需要修改本地启动脚本以支持第二套端口，改动仅限 `.scratch` 与本机进程）。
