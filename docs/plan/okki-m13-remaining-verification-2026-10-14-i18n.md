# M13 本地界面语言缺口修补（2026-10-14 Claude）

补修前几轮页面补验中发现的固定文案缺口。只改界面文字，不改业务值、接口、迁移或环境变量。

| 缺口 | 修改 |
| --- | --- |
| 邮件编辑器字体、字号、颜色、对齐、清除格式的无障碍名称在中文和繁体下为英文 | 新增 8 个 `mail.editor.*` 字典键及繁体条目；编辑器标签统一由 `apps/app/lib/mail-editor-labels.ts` 提供，写信、签名与模板库、批量跟进三处共用（批量跟进原先在英文界面也写死简体） |
| 所有弹窗与抽屉的关闭按钮为英文 “Close” | `packages/ui` 新增 `close-label` 上下文；`DialogContent`、`DialogFooter`、`SheetContent` 未显式传入时使用它；应用在 `LanguageProvider` 中按 `common.close` 提供 |
| 设置导航分组标题和“本页设置”等在繁体下为英文 | `language === "zh"` 判断改为 `localizeUiText`，补繁体条目 |
| 客户表单主营产品选择器在繁体下为英文 | 同上；展开/移除标签只转固定片段，产品名保持原值 |
| 公海详情页标题在英文下为中文 | 按请求语言输出标题和页面 metadata |
| 公海/客户“邮件动态重建”整块写死简体（英文界面也是） | 改为三语，时间按界面 locale 显示 |

验证：app 与 `packages/ui` 类型检查通过；`bun test lib/mail-error-message.test.ts lib/ui-text.test.ts lib/mail-date-groups.test.ts test/i18n.spec.ts` 18 测试、5063 断言、0 失败（含字典繁体完整性）。独立临时库页面：繁体写信工具栏为字體/字號/文字顏色/左對齊/居中對齊/右對齊/兩端對齊/清除格式；签名与模板库关闭按钮为“關閉”；设置导航为工作區/團隊與安全/郵箱與集成；公海详情标题繁体“公海客戶資料”、英文“Public-pool customer”，同名客户“公海客户资料”保持简体；邮件动态重建区块英文与繁体均正确。截图 `.scratch/claude-m13-evidence/13`–`19`。批量跟进编辑器只做了类型检查，未做页面实测。临时库、构建、服务和会话已清理。

仍保留的同类判断（`language === "zh"`）在日程、统计、工作台、AI 洞察、订单单据、权限设置等繁体范围外模块，共约 60 处，本轮不扩展。

已发布到预览 `.next-claude-i18n-gaps-20261014`（BUILD_ID `J8DSqlhEGibIEmTRq6qdm`，1361 源文件构建期间变化 0），重启后稳定健康 268 请求 0 失败。上一版 `.next-claude-quicktext-fix-20261014` 保留用于回退。预览页面本身未再逐项实测，依据为同源码独立环境页面验证。
