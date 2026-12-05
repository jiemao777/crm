# 客户详情交接：r40（第 7 项：跟进记录完整流程）

## 本轮范围

第 7 项「跟进记录完整流程」：编辑器、跟进类型、日期、附件、图片、提及成员、记录卡片、展开与编辑状态。预览仍被另一会话占用，本轮补上**提及成员**并核对其余部分。

## 新增：跟进时提及成员（@）

之前 `activityCreateInput` 没有提及字段，输入框也没有 @ 能力；数据库里 `customerFollowUpMention` 只被批量跟进使用。

- `apps/api/src/activities/activities.contracts.ts`：`activityCreateInput.mentionUserIds`（最多 20、去重）。
- `apps/api/src/activities/activities.service.ts`：创建活动后校验被提及者为本工作区未停用成员，写入 `customerFollowUpMention`（跳过自己，`skipDuplicates`）。
- `apps/app/components/crm/timeline/activity-composer.tsx`：新增「提及成员」弹出层（成员列表、勾选、已提及人数、清空提及、加载/失败/空列表状态），提交时带上 `mentionUserIds`，成功后清空。
- 测试：`apps/api/test/activity-mentions.spec.ts` 2 测试 3 断言（去重、可选、超过 20 拒绝）。

## 第 7 项核对

| 子项 | 现状 |
| --- | --- |
| 编辑器 | 文本域 + 类型切换（备注/电话/邮件/会议/任务）+ 模板插入 + 提及成员 |
| 跟进类型 | 五种；任务需要主题，提交按钮按状态禁用 |
| 日期 | 任务类型显示到期日选择器 |
| 提及成员 | **本轮新增**（服务端写入 mention 行） |
| 附件 / 图片 | **不支持**：composer 没有上传入口，活动模型也没有附件关系；需要新的上传通道与权限设计，本轮未做 |
| 记录卡片 | 时间线按年份分组，邮件卡片可展开附件/图片（只读） |
| 展开与编辑 | 时间线条目可展开附件与正文；**条目本身没有内联编辑**（此前也未要求实现） |

## 构建与测试

- `check-types`（api、app）通过；tRPC 类型已重新生成。
- 生产构建 `.next-customer-tabs-r40` / `wCzp_HyT4WWa2GP5Kwxf6` 成功。
- app 测试 **445 通过 / 4 失败**（4 项仍为并发改动导致）。
- 未切换：预览仍被 `.next-customer-owner-20261019-r1` 占用。

## 仍未验证

1. 提及成员的浏览器流程（勾选→提交→被提及人收到提醒）。
2. 跟进记录的内联编辑（当前不存在，需确认原站是否提供）。
3. 附件/图片上传（功能缺失，需要设计）。
