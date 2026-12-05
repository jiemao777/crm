# r53 批次 6：文档、邮件草稿与合并

日期：2026-10-20。批次 6 本地支持范围完成主预览与独立 QA 验收；未提交 commit。下一批为批次 7「AI 助手与详情额外标签的适配回归」。

## 当前运行

| 环境 | 构建目录 | BUILD_ID |
| --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-documents-mail-r53-batch6-r6` | `5tllXXQ3uNiJoMotLKmHg` |
| QA 3320 / API 3012 | `.next-customer-documents-mail-r53-batch6-qa-r6` | `wDctwj2M7gdcPG1o1WQYc` |

主预览 supervisor 21776 / API 38052 / App 54156；QA API 9596 / App 56768。操作前重新核对监听端口、进程命令和创建时间，不直接复用历史 PID。

主预览数据库 `crm_ingcho_preview_view_86b1264bc6b281e0`（55440）；QA 数据库 `crm_nonempty_20261019_b7a50190b4c64a2ba02fac189b510036`（55441）。QA cookie 前缀 `crm-nonempty-20261019`，存储 `.scratch/customer-nonempty-20261019/storage`，Agent 离线。

## 修正

1. 原站已实证可在确认前切换主客户。本地新增主客户选择，切换后重建冲突预览、字段选择及版本快照，提交成功导航到保留客户；候选读取和合并权限继续逐项核对。
2. 邮件附件和正文图片在文件选择事件中同步复制文件数组，避免清空 input 后异步读取空 FileList。此前普通附件上传可被静默跳过。
3. 邮箱及客户详情已打开的编辑器不再因写信权限变化而卸载。服务端仍拒绝越权保存，窗口保留未保存内容并提供复制、重试、放弃本窗口修改。新建入口继续受权限限制。
4. 合并事务追加客户操作历史，显示“客户合并（来源 → 主客户）”；不新增数据库枚举或迁移。已有来源客户历史继续迁移，权限审计保留。事务失败不产生成功历史。
5. 合并冲突资料使用固定列宽、长文本换行和小圆角选项，避免产品描述挤走另一客户列或被胶囊边缘遮挡。

本批增量涉及：

- `apps/app/components/crm/customer-merge-dialog.tsx`
- `apps/app/components/crm/customer-compose-button.tsx`
- `apps/app/app/(app)/[slug]/companies/merge-review.tsx`
- `apps/app/app/(app)/[slug]/mail/compose-dialog.tsx`
- `apps/app/app/(app)/[slug]/mail/mailbox.tsx`
- `apps/app/lib/customer-history-display.ts`
- `apps/api/src/companies/companies.service.ts`
- `apps/api/src/companies/customer-history.ts`
- `apps/api/test/customer-merge-mail-relations.integration.spec.ts`

这些文件可能包含此前未提交修改；本批前快照在证据目录 `before/`，不得以整文件或整个工作区状态推断本批增量。

## 验收证据

| 项目 | 结果 |
| --- | --- |
| 文档真实上传 / 下载 | QA 上传 `upload.txt` 36字节，下载读回文本与原文件一致 |
| 跨页与目录移动 | 23份文档、第1/2页各选1份，选中数量2；移动到“验收归档”，刷新读回两份文件与 folderId |
| 上传失败恢复 / ZIP | 真实鉴权响应丢失恢复集成测试通过；ZIP内容、重复文件名和大于64MiB文件测试通过 |
| 草稿恢复与附件 | 客户详情进入写信；关闭、刷新、草稿箱重新打开读回主题、正文、附件；数据库核对附件原始36字节 |
| 无效邮箱 | `not-an-email` 未成为有效收件人，阻止关闭保存；清空后可保存 |
| 角色变化 | 临时只读角色使 saveDraft 返回 FORBIDDEN；修正后编辑器、未保存主题、正文及附件保留；恢复 owner 后点击重试保存成功 |
| 主客户与冲突 | QA 从 A 发起，保留 B，城市取 A 的北京；成功跳转 B，2联系人/2跟进完整 |
| 最终版合并 | C→B，保留 B 名称和北京；共3联系人、3跟进，C的文档迁移，C原历史和新合并历史均保存 |
| 自动验证 | 48项定向单测、24项隔离集成测试通过；集成测试临时数据库均已清理并核验 |
| 构建与类型 | 主预览/QA r6生产构建及TypeScript通过，API独立类型检查通过 |

原站只读核对：主客户选择和字段冲突、文档目录/搜索/下载/分页、邮件收件人选择；未在原站提交合并、上传、草稿或发送邮件。

QA合成样本：

- 文档与草稿：`r53-b6-docs`；目录 `r53-b6-folder`。
- 最终主客户：`r53-b6-merge-b`，A/C已合并。
- 草稿：`cmvgkojjv0000isu8pf9t5a8i`，主题“R53-B6 权限恢复后保存”，状态 DRAFT。
- 合成邮箱 `r53-b6-mailbox` 使用 `.invalid` 地址、127.0.0.1:1及无效合成密码，无真实发信能力。
- 临时只读角色已删除，owner和原权限配置已恢复。原有QA数据保留。

## 边界

原站收件人选择含疑似无效地址、禁用联系人过滤；本地保留默认主联系人及编辑器 To/Cc/Bcc 能力，没有伪造未具备的联系人状态合同。文档没有普通回收恢复界面，本批不宣称支持文档回收。ZIP通过服务端内容测试，不等同于所有浏览器下载场景已覆盖。

已保存草稿可刷新恢复；尚未保存内容仍只存在当前编辑器内存中，权限失败时可复制或重试，不能宣称浏览器关闭后仍恢复。历史合并审计未做回填；新合并从本版开始写入客户操作历史。

高级筛选、关联业务、原站额外事件和真实AI验收仍按前批交接边界处理。

## 安全与恢复

四个开关继续为 false：`MAIL_SENDING_ENABLED`、`MAIL_SEND_QUEUE_ENABLED`、`MAIL_AUTO_SYNC_ENABLED`、`AGENT_BACKGROUND_TASKS_ENABLED`。2012/3203无监听，未启动临时服务或模型任务。未发送邮件、未调用真实AI。

根 `.env` SHA256：`d346d65f36ba6efc7e3ff1316619ddc4687c3c46b2a5baf3bda152fd8543b397`。主预览公司27、联系人25、邮件1063、邮箱1及174条迁移的摘要与开工前一致。

主运行回执 `.scratch/ingcho-local-runtime.json`；QA回执 `.scratch/customer-nonempty-20261019/{profile,processes}.json`。API改动已重启3001/3012。后续重启前确认 `C:/Users/Chen/AppData/Local/Temp/aicrm-ingcho-preview/manifest.json` 存在且与主运行配置一致。

证据根：`C:/Users/Chen/AppData/Local/Temp/aicrm-r53-batch6/`。含 `main-r6/`、`qa-r6/` 构建回执，`evidence/final-runtime.json`、`evidence/qa-readback.json`、原站/QA截图和失败留稿证据。隔离集成测试日志及销毁回执在 `.scratch/r53-batch6/`，差异表在 `.scratch/r53-batch6/diff-table.md`。

工作区大量修改早于本批；禁止 `git add -A`，暂不提交 commit。下一批先读取本交接与 r53计划，重新核对运行回执，再进入批次7。

