# PDF 工具 第 4 阶段：删除原有图片、保存签名、填写表单、邮件附件

前置：第 1、2 阶段已在 main，`docs/plan/pdf-tools-phase1.md`、`pdf-tools-phase2.md` 中的规则和结论继续适用。
共享契约：`packages/db/src/pdf-tools.contracts.ts`（本阶段新增内容见下文）。不要私自修改契约；确需修改时在交付说明里写明原因。
本阶段不做：OCR、公司印章（等用户决定）；格式转换（第 3 阶段，之后再做）。

## 一、删除原有图片（新元素 `removeImage`）

用户想删掉页面上**原有**的图片（例如普通 PDF 里的 logo、广告图），并且页面其他文字保持可选中。
这和"安全涂抹"互补：涂抹会把整页变成位图，删除图片只去掉那张图本身。

- 服务端新增查询 `pdfTools.pageImages({ fileId })`，返回每页上被绘制的图片：
  `{ pages: Array<{ page: number; images: Array<{ imageId: string; x: number; y: number; width: number; height: number; coversPage: boolean; deletable: boolean; reason?: "shared" | "inline" | "nested" }> }> }`
  - 坐标是契约里的显示坐标（与 pdf.js `getViewport({ scale: 1 })` 一致），是图片在页面上的外接矩形。
  - `imageId` 由服务端生成，必须能在保存时重新定位到同一次绘制（例如"内容流序号 + 绘制序号 + XObject 名"的稳定编码），同一文件多次查询结果相同。
  - `coversPage`：图片覆盖可见区域 80% 以上（扫描件整页图）。前端要提示「这是整页扫描图，删除会清空整页，建议使用『安全涂抹』」。
  - `deletable: false` 的情况：图片在其他页或同一页的其他位置也被引用、不在本页能单独处理（`reason: "shared"`）；表单 XObject 嵌套且被多处使用（`"nested"`）等。行内图片（BI…EI）应尽量支持删除，确实做不到才标 `"inline"`。
- 保存时，`removeImage` 元素按 `imageId` 删除对应的那一次绘制（从内容流中去掉对应的 `Do` 或行内图片），如果该图片对象不再被任何地方引用，就从资源字典和文件里一并删掉，确保原图数据不再留在输出文件中。
- 元素里的 `x/y/width/height` 是前端显示时的外接矩形，服务端要核对它与 `imageId` 对应的位置基本一致（容差几个 pt），不一致返回 `IMAGE_NOT_FOUND`（文件被改过或 id 失效）。被标为不可删除的图片返回 `IMAGE_SHARED_CONTENT`。
- 与安全涂抹同时使用时：先删除图片，再对需要涂抹的页面栅格化。
- 测试必须证明：删掉的图片对象在输出文件中不存在；同页的文字仍可用 pdf.js 提取；其他页面不受影响；共用图片被拒绝；旋转页的外接矩形正确。

## 二、保存签名

- 新数据表 `PdfToolSignature`（照 `PdfToolFile` 的工作区和归属人范围）：名称、PNG（存放在 `PDF_TOOL_STORAGE_DIR` 下，记录 storageKey、大小、sha256）、创建时间、最近使用时间。每人最多 `PDF_TOOL_MAX_SIGNATURES`（10）个，超过返回 `SIGNATURE_LIMIT`。**只有本人能看到和使用，管理员也不行**；不参与 30 天自动清理。
- tRPC：`signatures.list`（返回 id、名称、宽高、创建时间）、`signatures.create(pdfToolSignatureCreateInput)`、`signatures.delete(pdfToolSignatureInput)`；REST：`GET` 签名 PNG（只能取自己的，响应头照现有下载接口）。PNG 要检查真的是 PNG、尺寸合理（例如长边不超过 2000px）。
- 编辑器的签名对话框新增「我的签名」：列出已保存的签名，点一下就插入；手写或上传后可以勾选「保存为我的签名」并命名；可以删除。插入时仍然把图片作为 `image` 元素（`role: "signature"`）放进编辑结果，不在 edits JSON 里引用签名 id。

## 三、填写 PDF 表单

- 服务端新增查询 `pdfTools.formFields({ fileId })`，返回：
  `{ supported: boolean; reason?: "xfa" | "none"; fields: Array<{ name: string; type: PdfFormFieldType; value: string | boolean | string[] | null; options?: string[]; readOnly: boolean; required: boolean; multiline?: boolean; maxLength?: number; widgets: Array<{ page: number; x: number; y: number; width: number; height: number }> }> }`
  坐标是显示坐标。单选控件的 widget 还返回该控件对应的选项值 `option`，供页面预览定位选中项。XFA 表单返回 `supported: false, reason: "xfa"`。
- 保存时 `edits.formValues` 按字段名设置值：文本（遵守 maxLength、多行）、复选框（boolean）、单选（选项值）、下拉和列表（选项值，列表可多选）。类型不符、选项不存在、只读字段 → `FORM_VALUE_INVALID`；XFA → `FORM_UNSUPPORTED`。签名字段和按钮不能填写。
- 中文值：用第 1 阶段的字体做法生成字段外观（harfbuzz 按用到的字裁剪 + `subset: false` + 关闭排版功能），确保 pdf.js 和其他阅读器都能显示中文。没有配置字体且值里有非拉丁字符时返回 `PDF_EDITING_UNAVAILABLE`。
- `flattenForm: true` 时把表单压平（字段变成普通页面内容，不能再修改）。
- `pdfEditDocument` 现在允许 `elements` 为空，只要有 `formValues` 或 `flattenForm`。
- 再次编辑时，`formValues` 同样从 edits JSON 恢复。
- 编辑器新增「表单」面板：列出全部字段（按页分组，点一下跳到对应位置并高亮控件），在面板里填写；页面上对应的控件位置显示可点击的框，点击后在面板中聚焦该字段。必填字段没填时在保存前提示（不阻止保存）。有「压平表单」选项并说明后果。

## 四、邮件附件发送到 PDF 工具

- `pdfToolSendInput.kind` 新增 `emailAttachment`，`documentId` 是 `EmailAttachment.id`。
- **授权**：必须用 `@crm/db/mail-access` 判断当前用户能否读取这封邮件（邮件按封私有，工作区管理员没有邮箱特权），在复制前和写入工具箱记录的事务内各检查一次。只接受 PDF。
- 工具箱文件 `sourceKind: "emailAttachment"`，来源说明显示邮件主题和附件名。**邮件附件不支持「保存回原处」**（邮件不可修改），界面上不显示这个按钮；编辑结果可以下载，或者之后再手动上传到客户附件。
- 前端：邮件附件预览（mailbox 里复用的 AttachmentPreview）上，对 PDF 附件显示「发送到 PDF 工具」。

## 五、工作拆分

| 分支 | 负责 |
|---|---|
| `pdf-tools/phase4-server` | 引擎：图片枚举和删除、表单读取和填写、压平；后端：`pageImages`、`formFields`、签名的数据表（迁移）和接口、邮件附件来源；`capabilities` 增加 `removeImage`、`forms`、`signatures`；测试 |
| `pdf-tools/phase4-app` | 编辑器：可删除图片的选择层和提示、「我的签名」、表单面板；邮件附件的「发送到 PDF 工具」；错误码中文映射补全 |

接口按上面各节的定义；前端调用新接口的地方集中在一个小的数据访问模块里，合并时只需去掉临时类型适配。

## 六、规则（同前）
- 只允许许可证宽松的新依赖；不要引入 MuPDF、Ghostscript、qpdf。
- 代码不写注释；新环境变量写进 `.env.example`；可选能力缺失时隐藏，不抛错。
- 完成前运行 `bun run check:rules` 和改动包的 `check-types`、`test:unit`；集成测试用隔离的 PostgreSQL。
- 新 worktree 初始化：`DATABASE_URL="postgresql://u:p@localhost:5432/x" bun install`。
- 不访问 Pangoo/Ingcho 的数据库、`.env` 和运行中的服务；不停止或改动不是自己创建的容器（特别是 `aicrm-restored-postgres`）；不动邮件发送、发送队列、自动同步、后台 Agent 的开关。
- 在自己的分支提交，不要加 `Co-Authored-By`，不要 push，不要合并到 main。

## 部署说明

1. 在维护窗口备份数据库和 PDF 工具存储目录。将 API、app 和数据库包更新到同一整合版本，运行 `bun install --frozen-lockfile`。
2. 在目标实例的数据库配置下运行 `bun run --filter=@crm/db db:deploy`。本阶段的迁移 `20261208010000_pdf_tool_signature` 只新增签名表 `pdfToolSignature` 及其索引和归属人外键，无需回填现有数据。
3. 第 4 阶段没有新增环境变量或原生依赖。中文表单继续使用 `PDF_EDITOR_CJK_FONT_PATH` 指定的字体。API 账号需要能在 `PDF_TOOL_STORAGE_DIR/signatures` 下读写签名 PNG。将该子目录与数据库一起纳入定期备份和恢复验证。
4. 本机 Pangoo 在既有部署目录运行 `node tools/local-runtime/pangoo-local.mjs build` 重建前端，然后用现有启动器重启 3300 的 app 和 3301 的 API。登录 `/pangoo/pdf-tools`，检查签名保存与重新插入，并下载一份填写中文的表单核对字形。
