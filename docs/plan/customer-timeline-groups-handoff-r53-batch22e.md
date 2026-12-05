# 批次 22E 动态分组原站取证与对齐

日期：2026-10-21。用户回复“删，看原站”，授权删除已审核的旧构建清单，并再次查看原站。旧构建删除结果见 [B 批](customer-build-cleanup-handoff-r53-batch22b.md)。本批已查清动态分组并部署到本地主预览，没有提交 commit。

## 原站规则与证据

通过 bsk 会话 `ybir` 查看原站两个已知客户：墨西哥酵母 `105012710862232` 与较早建档的 `18323930885599`。首个客户在开启网络取证后重新加载一次，以捕获分组统计。只查看动态、展开月份、滚动和读取接口，没有打开邮件、修改字段、发信或点 AI 生成。页面加载仍有此前已知的语言设置、详情异步任务等隐式写入，未统计具体次数。

原站 `GET /api/customerRead/trailList?...&stat_info=1` 返回：

| 类型 | 实际时间范围 | 界面标签 |
| --- | --- | --- |
| date_type 1 | 2026-10-01 00:00:00 至 2026-10-31 23:59:59 | 最近 |
| date_type 2 | 本年各自然月完整范围，例如 09-01 至 09-30 | 九月、八月、一月等 |
| date_type 3 | 往年 01-01 00:00:00 至 12-31 23:59:59 | 2025年、2024年 |

墨西哥酵母的最近 2 条、九月 12 条；展开九月后确认最早 09-01、最晚 09-30。第二个客户分组为最近(8)、九月(11)、八月(32)、七月(9)、四月(3)、一月(8)、2025年(30)、2024年(61)。这些时间边界已由接口明确提供，替代 C 批首次访问时的“不确定”结论。

证据：[本月与同年月份统计](../../.scratch/r53-batch22/source-followup/stat-recent.json)、[跨年统计](../../.scratch/r53-batch22/source-followup/stat-cross-year.json)、[原站分组标签](../../.scratch/r53-batch22/source-followup/groups.json)、[原站跨年截图](../../.scratch/r53-batch22/source-followup/cross-year-bottom.png)。关键统计响应完整；完整网络录制因容量上限丢弃过部分其他请求，因此不能把录制视为原站全部网络行为证明。会话已停止，工具返回 stopped ybir、无停止失败。

## 实现

- `apps/api/src/activities/customer-timeline-page.ts`：响应改用 `groups: { key, label, count }[]` 和每行 `groupKey`。本月 key 为 `month:YYYY-MM`、label 为 `recent`，同年其他月份 label 为两位月份，其他年份为 `year:YYYY`。筛选计数和稳定排序沿用原逻辑。
- `customer-timeline.service.ts`：按现有个人邮箱时区计算月份；全天日程继续使用存储的 UTC 日历年/月。这是保留本地时区契约，不把原站服务器时区作为全局新默认。
- `activities.contracts.ts`：分页 cursor 可带 `groupingAt`，固定首个请求的分组时间。跨月或跨年继续加载时，分组、计数与首页一致；旧 cursor 仍可读取。
- `apps/app/components/crm/timeline/customer-timeline.tsx`、`lib/customer-timeline-group-label.ts`：显示最近、中文月份与年份，支持繁体和英文；最近默认展开，其他组默认收起。
- `packages/ui/src/components/customer-activity.tsx`：增加通用 `CustomerActivityGroup`，保留 `CustomerActivityYear` 别名，其他已有活动页行为保持。
- 已重新运行 `bun run --filter=api trpc:generate`，保留生成结果。没有迁移、环境变量或邮件可见性规则修改。

未来日期没有原站样例；本地仍按相同日历键归类，不过滤已有未来日程，也不把它声称为原站实测。零条记录不创建虚构分组。

## 验证和清理

API `customer-timeline-page.spec.ts`：6 通过、0 失败、65 个断言，覆盖双向分页、同时间记录、删除后的 cursor、筛选计数、本月/月份/年份、时区边界和跨月继续加载。前端标签及已有活动分组/邮件卡片测试：9 通过、0 失败。API、App、共享 UI 类型检查通过。新增分组核心和标签文件 Biome 检查通过；旧测试文件仍有仓库既有风格的非空断言警告。

QA 临时创建 1 个客户和 6 条跨月份/年份跟进。真实 API 按每页 2 条遍历，得到 6 条、去重后 6 条，每页分组计数总和为 6；邮件筛选为空。浏览器验证 1408×800 简体、390×800 简体、1024×800 繁体、1408×800 英文，初始展开状态、键盘空格展开、月份及年份文字正确，无文档横向溢出，控制台错误 0。

结果及截图：[QA 验收](../../.scratch/r53-batch22/groups-local/verification.json)、[桌面](../../.scratch/r53-batch22/groups-local/groups-1408-zh.png)、[窄屏](../../.scratch/r53-batch22/groups-local/groups-390-zh.png)。测试客户和 6 条跟进已级联删除，QA 恢复 companies 12 / activities 109，残留跟进 0。

首个 QA 中间构建因仍有两个旧组件使用者而失败，已保留兼容别名并通过回归；失败的 `.next-customer-r53-batch22-qa-r2` 已清理，不在回退版本中。启动 QA 后必须等待 3012/health 返回 database up，再跑浏览器，避免把进程尚未就绪的 502 当成应用结果。

## 当前版本

| 环境 | 构建 | BUILD_ID |
| --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-r53-batch22-r2` | `OSZmTw9t_bjKvdKXxtYFJ` |
| QA 3320 / API 3012 | `.next-customer-r53-batch22-qa-r3` | `GXHGlZC2i8CoI62zWdmZp` |

上一版 `.next-customer-r53-batch22-r1` 和 `.next-customer-r53-batch22-qa-r1` 保留，可回退。两套构建通过，根 `.env` 未变，`next-env.d.ts` 已恢复。API 同时重启。主库 companies 27 / `45a8825bfafd37d12337995bedcc02fd`、contacts 25 / `e5b60ed0…`、messages 1063 / `b9892696…`、mailboxes 1 / `3f08963b…`、migrations 174，切换前后完全一致。

根 `.env` SHA256 为 `d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`，四项开关均 false，Agent 未启动。切换 receipt 在 `C:/Users/Chen/AppData/Local/Temp/aicrm-r53-batch22e/main-r2/switch-result.json`，最终健康与源码哈希见 [groups-final-health.json](../../.scratch/r53-batch22/groups-final-health.json)。主预览只切换和读回，未写入业务数据。

后续仍按原计划暂缓评分、高级筛选、关联业务、AI、真实发信验收和 Ubuntu 发布。B 批清单删除与 C2 分组均已完成。以后再次访问原站仍需取得当次授权。
