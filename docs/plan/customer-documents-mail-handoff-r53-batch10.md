# r53 批次 6 遗留：文档与邮件剩余差异

日期：2026-10-20。原站只读；本地验证在 QA 3320 的批次 10 构建上完成，主预览 3200 同构建。

## 当前运行

| 环境 | 构建目录 | BUILD_ID |
| --- | --- | --- |
| 主预览 3200 / API 3001 | `.next-customer-documents-r53-batch10-r1` | `Rm_l2MvPuQYiJ7z72sqh4` |
| QA 3320 / API 3012 | `.next-customer-documents-r53-batch10-qa-r1` | `EiSyFr-WmTr6YWFdc5Rb5` |

主预览库 27 客户摘要不变（`a2d2cb6a…`，切换回执确认）；四个开关 false；QA 库 `crm_nonempty_20261019_b7a50190b4c64a2ba02fac189b510036`。

## 差异与本批处理

| 项目 | 原站 / 之前状态 | 本批处理与证据 |
| --- | --- | --- |
| 收件人 To/Cc/Bcc 选择流程 | 原站写信有收件人选择器，To 预填客户联系人，Cc/Bcc 可展开（批次 6 记录） | 本地实测：写邮件弹窗内 `收件人` 预填 `r53-b1-contact@example.invalid` chip；`Cc`/`Bcc` 开关展开独立输入（`aria-label` Cc/Bcc，占位 `name@example.com`）；`Cc` 输入逗号分隔两个地址后回车生成两个 chip（`移除 qa-cc-1@example.invalid`、`移除 qa-cc-2@example.invalid`）；`Bcc` 输入 `not-an-email` 回车提示“请输入有效的邮箱地址。”且不生成 chip |
| 禁用 / 疑似无效邮箱 | 原站选择器会标注并过滤疑似无效地址 | **本地无数据来源**：`Contact` 只有 `email`、`enrichmentStatus`（补全状态，与投递有效性无关），没有退信/禁用字段；实现该过滤需要引入退信与禁用事件，本批不做假状态 |
| 浏览器 ZIP 下载 | 批次 6 只做了服务端内容测试 | 服务端 200 `application/zip`、364 字节、`PK` 头，条目 `001-跨页验收-03.txt`/`002-跨页验收-04.txt`，两文件 sha256 与库内完全一致；**但本机 Chrome 与 Firefox 均被 IDM 高级集成接管**（`204 Intercepted by the IDM Advanced Integration`，空响应），应用按既有分支提示“下载已被浏览器下载管理器接管…”，未能取得浏览器落盘文件 |
| 缺失文件的下载错误 | 之前 500，界面统一提示“刷新文档和权限”，与实际原因不符 | 已修：下载/打包遇到存储文件缺失（ENOENT）返回 409“文档文件已不可用，请刷新文档列表后重试”，打包组件改为透出服务端文案。QA 实测 `upload.txt`（库内有记录、磁盘文件已不存在）→ 409 + 该提示 |
| 文档回收恢复 | 批次 6 说没有普通回收界面 | 范围确认：`CustomerDocumentRecoveryService` 是服务端崩溃/中断删除的**自愈巡检**（30 秒一次，回收暂存分片与遗留引用），不是用户可见的回收站；文档删除是即时的（预留删除 → 存储清理 → 记录删除），没有软删除、保留期或恢复入口。要做“回收站”需软删除状态、保留期策略、恢复权限与审计，单列一个批次 |

## 本批代码变更

- `apps/api/src/companies/customer-document-download.ts`：新增 `isMissingDocumentFile`。
- `apps/api/src/companies/customer-document.controller.ts`：单文件下载与打包下载在 ENOENT 时抛 409，不再 500。
- `apps/app/components/crm/customer-document-bundle.tsx`：非 2xx 时优先展示服务端 `message`。

## 验收

| 项目 | 结果 |
| --- | --- |
| ZIP 内容 | 200 / `application/zip` / 364B / `PK`；两条目 sha256 与库内一致（`12ea345c…`、`f1409a46…`） |
| 浏览器下载 | Chrome 与 Firefox 均被 IDM 接管；应用提示正确；浏览器落盘未验（环境限制，如实记录） |
| 缺失文件 | 409 + “文档文件已不可用，请刷新文档列表后重试”，页面 `role=alert` 可见 |
| 收件人流程 | To 预填、Cc 多地址 chip、Bcc 非法地址拦截提示，均无控制台错误 |
| 自动验证 | app 452 项通过；文档相关 15 项 API 用例通过（bundle/HTTP/controller/download/recovery/deletion）；api、app 类型检查通过；主预览与 QA 生产构建通过 |
| 主库 | 27 客户摘要与切换前一致；四个开关 false；`.env` 未变 |

回执：`.scratch/r53-batch10/local/`（`zip-server.json`、`zip.json`、`zip-probe.json`、`compose3.json`、`bundle.zip`、`unzipped/`），截图在 `.scratch/r53-batch7/local/b10-*.png` 与 `.scratch/r53-batch10/local/b10-*.png`。

## 未完成

1. 浏览器真实落盘（IDM 接管，需在未装 IDM 的机器上复验）。
2. 禁用 / 疑似无效邮箱：缺退信与禁用数据源。
3. 文档回收站：无软删除与保留期设计，单列批次。
4. 原站写信窗口本次截图抓到空白弹窗（原站新开窗口未渲染完成），To/Cc/Bcc 的原站对照仍以批次 6 记录为准。
