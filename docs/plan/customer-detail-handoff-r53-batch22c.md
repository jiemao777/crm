# 批次 22C 客户详情结构收口

> 补充：用户再次授权查看原站后，动态分组已查清并完成，最新构建和证据见 [E 批交接](customer-timeline-groups-handoff-r53-batch22e.md)。下文“分组未改”和 r1 构建是 C 批当时状态。

日期：2026-10-21。操作历史时间、业务分节顺序和抽屉资料折叠已部署到本地主预览。动态分组继续按年，原因见下文。本批没有提交 commit。

## 用户决定与实现

用户确认六项按建议执行，并允许本次原站取证。

| 项 | 最终行为 | 文件 |
| --- | --- | --- |
| 操作历史时间 | 浏览器时区，同年 `MM-DD HH:mm`，跨年 `YYYY-MM-DD HH:mm`，24 小时制 | `apps/app/lib/customer-history-time.ts`、`components/crm/customer-operation-history.tsx` |
| 商机与交易 | 销售订单 → 订单产品 → 商机 / 询盘，保留已有询盘功能 | `apps/app/components/crm/customer-business.tsx` |
| 抽屉资料 | 默认展开，图标按钮收起/展开，含可访问名称和 `aria-expanded`；使用 `crm.customerDrawerSummary` 保存浏览器偏好 | `apps/app/components/detail-sheet.tsx`、`lib/use-customer-drawer-summary.ts` |
| 繁体文案 | 收起資料、展開資料 | `apps/app/lib/traditional-ui-text.ts` |

跨年时间规则是本地决定。抽屉折叠属于本地适配，完整详情页不显示折叠按钮，也没有被折叠。

存储读写失败时默认展开，当前页面仍可折叠；刷新后回到展开状态。使用 `useSyncExternalStore`，没有新增 `useEffect`。共享视觉沿用现有 Button/Icon，未新增页面颜色或尺寸覆盖。

## 本次原站取证

通过 bsk 访问 `crm.xiaoman.cn`，进入同一个墨西哥酵母客户 `company_id=105012710862232`，切到动态并滚动读取。未打开邮件、编辑、排序或 AI 条目。会话 `xyrb` 已停止，返回 stopped、无失败。历史经验表明整页加载会触发语言设置与详情异步任务写入；本次没有统计这些隐式写入次数。

证据：[分组与页面文本](../../.scratch/r53-batch22/source/groups.json)、[顶部截图](../../.scratch/r53-batch22/source/dynamic-top.png)、[底部截图](../../.scratch/r53-batch22/source/dynamic-bottom.png)。

可见分组为“最近(2)、九月(12)、八月(35)、七月(14)”。最近内两封邮件时间为 10-08 15:33、10-06 22:57。其余月份折叠，仅靠本次滚动读取不能确认最近的边界、跨年标签和未来日期处理。按计划 C2 的门槛，分组实现未改，API 的 `year/years` 与分页契约保持。后续若需再次访问原站，应重新取得当次授权。

## 验证

- `bun test apps/app/lib/customer-history-time.spec.ts`：1 通过，0 失败，覆盖同年、跨年、午夜、补零与无效日期。
- `@crm/ui`、`app`、`api` 类型检查通过。
- QA 浏览器：1408×590 简体、390×800 简体、1024×800 繁体、1408×590 英文；均无文档横向溢出。
- 空间变化：标签栏 y=357.5 → 172，上移 185.5px；键盘空格可操作，刷新保留折叠状态。
- 业务分节实际顺序为 `orders, products, inquiries`；历史时间样例为 `01-01 16:04`，对应测试浏览器时区。
- 存储不可用、完整详情页不受影响的补验通过。
- 负责人四组界面与补验均为 0 控制台错误。第二成员存在既有 `customerFields.list` 403，详见 D 批说明。

结果：[浏览器记录](../../.scratch/r53-batch22/local/verification.json)、[补验](../../.scratch/r53-batch22/local/supplemental.json)。截图在 `.scratch/r53-batch22/local/`。既有页面文件含格式与 lint 问题，运行检查后保留原有大段排版，没有整体重排；新增可检查文件的 Biome 检查通过。共享组件目录被仓库 Biome 配置排除。

## 当前运行与保护

| 环境 | 构建 | BUILD_ID |
| --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-r53-batch22-r1` | `ziO29eUVQZhrv8vxgX5Jo` |
| QA 3320 / API 3012 | `.next-customer-r53-batch22-qa-r1` | `Q3Td7Q7B9uPGP3-YPoKHi` |

两套构建 receipt 均通过，`next-env.d.ts` 已恢复，根 `.env` 哈希保持 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`。主预览 API 同时重启，四项开关均 false，Agent 没有启动。主库 companies 27 / `45a8825b…`，contacts 25 / `e5b60ed0…`，messages 1063 / `b9892696…`，mailboxes 1 / `3f08963b…`，migrations 174，切换前后完全一致。健康记录见[final-health.json](../../.scratch/r53-batch22/final-health.json)。主预览只切换和读回。

构建与切换 receipt 在 `C:/Users/Chen/AppData/Local/Temp/aicrm-r53-batch22/`。QA 验证临时数据已全部删除，业务表计数恢复；详见 D 批交接。
