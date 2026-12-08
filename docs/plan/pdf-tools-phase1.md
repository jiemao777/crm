# PDF 工具 第 1 阶段：工具箱 + 叠加编辑

共享契约：`packages/db/src/pdf-tools.contracts.ts`（导出为 `@crm/db/pdf-tools-contracts`）。
不要私自修改契约；确需修改时在交付说明里写明原因和改动。

## 契约说明（代码里不允许写注释，说明放在这里）

- 坐标是**显示坐标**：单位为 PDF 点（1/72 英寸），缩放为 1；原点在用户看到的页面左上角，已经应用页面的 /Rotate，
  范围是可见区域（CropBox ∩ MediaBox）。它等于 pdf.js `page.getViewport({ scale: 1 })` 的像素空间，前端用 `屏幕像素 / scale` 换算。
- `page` 从 0 开始。元素按数组顺序绘制，后面的在上层。
- `text`：只在 `
` 处换行，服务器不自动折行；`lineHeight` 是字号的倍数。日期也用 `text` 元素，由前端填好文字。
- `check` / `cross`：在框内用矢量线条画 ✓ / ✗。
- `image`：`dataUrl` 为 PNG 或 JPEG；`role: "signature"` 是手写签名（透明 PNG），`"picture"` 是普通图片。
  单张解码后最大 `PDF_EDIT_MAX_IMAGE_BYTES`，一次保存合计最大 `PDF_EDIT_MAX_TOTAL_IMAGE_BYTES`（服务器检查）。
- `whiteout`：不透明矩形，默认白色；`highlight`：半透明矩形；`rectangle`：只有边框；`line`：从 (x1,y1) 到 (x2,y2)。
- 服务器必须检查：`page < 页数`，元素与页面可见区域有交集（否则 `ELEMENT_OUT_OF_PAGE`）。
- `pdfToolSaveEditsInput.fileId`：被编辑的工具箱文件；再次编辑时是上次编辑结果的父文件。`baseSha256` 是编辑器加载的文件哈希，不一致返回 `FILE_CHANGED`。
- `acknowledgeSignatureLoss`：用户已确认保存会让原有数字签名失效。
- `PDF_TOOL_ERROR_CODES`：稳定的错误代码，前端把每个代码映射成简体中文提示。

## 产品范围

- 左侧主菜单新增"PDF 工具"（`/[slug]/pdf-tools`），所有登录用户可用。
- 每人私有的工具箱：只有归属人能看和处理自己的文件，工作区管理员也不能绕过。
- 文件来源：本地上传 PDF；从客户附件、供应商附件、付款申请附件"发送到 PDF 工具"（复制一份）。
- 编辑：文字、日期（前端填成文字）、勾选和叉、签名（手写或上传）、图片、遮盖、高亮、矩形、直线；撤销和重做；缩放；缩略图。
- 结果：保存为工具箱里的新文件（原文件不动）；下载；"再次编辑"（从父文件和已保存的元素重新开始，不叠加在结果上）；
  对发送过来的文件"保存回原处"——在原附件所在位置新建一个附件。
- 30 天未使用的工具箱文件自动删除（`PDF_TOOL_RETENTION_DAYS`，默认 30）。
- 不做：页面整理、格式转换、OCR、印章、邮件附件（以后的阶段）。

## 仓库规则（摘自 AGENTS.md，必须遵守）

- 授权在服务器端、在写入事务内，按当前授权重新检查。
- 可选配置缺失时隐藏能力，不抛错；每个新环境变量都写进根目录 `.env.example` 并附说明。
- 新界面文字一律简体中文；样式通过 `packages/ui` 的组件和变体实现；状态不能只靠颜色区分。
- 代码里不写注释（`check:rules` 会拒绝）。
- 提交信息不加 `Co-Authored-By`。
- 新 worktree 初始化：`DATABASE_URL="postgresql://u:p@localhost:5432/x" bun install`（prisma generate 需要这个变量，不会真的连接）。
- 第 0 阶段验证脚本在 `%TEMP%\pdf-spike`（`geometry.mjs`、`spike1-fonts.mjs`、`spike2-geometry.mjs`、`spike3-robust.mjs`），可以参考。
- 完成前运行 `bun run check:rules`，再对改动到的每个包运行 `bun run --filter=<api|app|db> check-types` 和 `test:unit`。

## 第 0 阶段已验证的技术结论（必须照做）

1. **字体**：不要用 pdf-lib 自带的 `subset: true`（Noto 中文字体会缺字、乱字）。每次保存时先用 `subset-font`（harfbuzz）从
   `NotoSansSC[wght].ttf` 裁出用到的字：`{ targetFormat: "truetype", variationAxes: { wght: 400 } }`；再调用
   `embedFont(bytes, { subset: false, customName: "NotoSansSC-Regular", features: { liga:false, clig:false, calt:false, dlig:false, ccmp:false, rlig:false, locl:false } })`。
   字体路径来自 `PDF_EDITOR_CJK_FONT_PATH`；没配置时编辑能力不可用（`PDF_EDITING_UNAVAILABLE`），工具箱的其他功能照常可用。
   字体文件：Google Fonts `ofl/notosanssc/NotoSansSC[wght].ttf`（OFL）。单元测试使用提交进仓库的小号字体夹具（只含测试用字）。
2. **勾选和叉**用矢量线条画（字体里没有 ✓✗☐）。
3. **坐标**：每页 `pushGraphicsState` + `concatTransformationMatrix(displayToUserMatrix(box, rotation))`，然后用 `y = H - v - height`
   绘制，最后 `popGraphicsState`。`box` = CropBox ∩ MediaBox，`rotation` 读取时要包括从上级节点继承的 /Rotate，并规范到 0/90/180/270。
   矩阵：0°→[1,0,0,1,x0,y0]，90°→[0,1,-1,0,x1,y0]，180°→[-1,0,0,-1,x1,y1]，270°→[0,-1,1,0,x0,y1]。
4. 加密 PDF（包括只设权限密码的）直接拒绝（`PDF_ENCRYPTED`）。带已签名字段的 PDF 需要 `acknowledgeSignatureLoss`，否则返回 `PDF_SIGNED`。
5. `PDFDocument.load(bytes, { updateMetadata: false })`；保存时 `useObjectStreams: true`。
6. 新依赖只允许许可证宽松的：`@pdf-lib/fontkit`（MIT）、`subset-font`（BSD-3）。不要引入 MuPDF（AGPL）。

## 工作拆分

| 分支 | 负责 | 主要目录 |
|---|---|---|
| `pdf-tools/engine` | 纯函数 PDF 引擎：坐标、字体、应用编辑、检查（加密/签名/页数）、单元测试 | `apps/api/src/pdf-tools/engine/` |
| `pdf-tools/backend` | 数据表、存储、上传/下载、列表/改名/删除、发送到工具箱、保存编辑（调用引擎接口）、保存回原处、自动清理、tRPC + REST、权限测试 | `packages/db/prisma`、`apps/api/src/pdf-tools/`（engine 目录除外） |
| `pdf-tools/editor` | 前端编辑器组件（不依赖后端，通过 props 传入 PDF 地址和 `onSave(edits)`）、签名板 | `apps/app/components/pdf-editor/` |
| 第二轮 `pdf-tools/integrate` | 工具箱页面、菜单、"发送到 PDF 工具"按钮、把编辑器接到后端、端到端检查 | `apps/app` |

### 引擎对外接口（backend 只按这个接口调用；engine 必须提供）

```ts
// apps/api/src/pdf-tools/engine/index.ts
export type PdfInspection = { pageCount: number; encrypted: boolean; signed: boolean };
export function inspectPdf(bytes: Uint8Array): Promise<PdfInspection>; // 坏文件抛 PdfToolError("PDF_DAMAGED")
export function applyPdfEdits(
  bytes: Uint8Array,
  edits: PdfEditDocument,
  options: { fontBytes: Uint8Array; acknowledgeSignatureLoss: boolean; maxPages: number },
): Promise<Uint8Array>; // 失败抛 PdfToolError(code)
export class PdfToolError extends Error { constructor(readonly code: PdfToolErrorCode, message?: string) }
export function loadCjkFont(): Promise<Uint8Array | null>; // 读取 PDF_EDITOR_CJK_FONT_PATH，没配置返回 null，并缓存
```

### 前端编辑器对外接口（integrate 按这个接口使用；editor 必须提供）

```tsx
// apps/app/components/pdf-editor/pdf-editor.tsx
export function PdfEditor(props: {
  fileName: string;
  pdfUrl: string;                       // 同源地址，可直接被 pdf.js 读取
  initialElements?: PdfEditElement[];   // 再次编辑时传入
  saving?: boolean;
  onSave: (edits: PdfEditDocumentInput) => void | Promise<void>;
  onClose: () => void;
}): JSX.Element;
```
