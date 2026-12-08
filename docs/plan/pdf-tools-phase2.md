# PDF 工具 第 2 阶段：安全涂抹 + 页面整理

前置：第 1 阶段已在 main（见 `docs/plan/pdf-tools-phase1.md`，其中的规则和第 0 阶段结论继续适用）。
共享契约：`packages/db/src/pdf-tools.contracts.ts`，本阶段新增的部分见下文。不要私自修改契约；确需修改时在交付说明里写明原因。

## 背景
用户上传了扫描件（整页是一张图片，例如"夸克扫描王"带的广告水印），想删掉页面上原有的内容。第 1 阶段的"遮盖"只是在上面盖一层，原内容还在文件里，用工具可以拆出来。本阶段提供**真正删除**。

## 一、安全涂抹（新元素 `redact`）

- 用法和"遮盖"一样：在页面上框出区域，默认白色（可改颜色）。界面上叫「安全涂抹」，说明「被涂抹的内容会被彻底删除，无法恢复」。
- 保存时，凡是有 `redact` 元素的页面：
  1. 在服务器上用 pdf.js（`pdfjs-dist`，Apache-2.0）+ `@napi-rs/canvas`（MIT）把**原页面**（不含本次叠加的其他元素）按 `redactDpi`（默认 200，可选 100–300）渲染成位图，渲染时不画批注。
  2. 在位图上把涂抹区域填成指定颜色。
  3. 用这张位图替换整页内容：新页面大小等于原页面的可见区域（显示方向，旋转规范为 0），位图铺满整页；彩色页用 JPEG（质量约 0.85），纯黑白或近似黑白时可以用 PNG。
  4. 删除这一页上原有的批注和表单控件（避免残留原内容），在报告中说明。
  5. 再把本次的其他叠加元素（文字、签名等）按第 1 阶段的方式画在上面（仍然是矢量，文字可以复制）。
- 没有 `redact` 元素的页面保持原样，不转换成图片。
- 涂抹后这一页的原有文字不能再选中或搜索。前端在保存前要提示：「第 N 页将转为图片，原有文字将不能再选中或搜索」，用户确认后才保存。
- 渲染所需的库加载失败（例如服务器上缺少原生模块）时，返回 `REDACTION_UNAVAILABLE`，并且 `capabilities` 里报告 `redaction: false`，前端隐藏「安全涂抹」工具；其他编辑功能照常。
- 必须有测试证明：涂抹区域里原有的文字，在保存后的 PDF 里用 pdf.js 提取不到；原图片里的像素也被覆盖（检查输出文件里不存在原来的图片对象）。
- 涂抹在第 1 阶段"再次编辑"中同样保存进 edits JSON；再次编辑时从父文件重新生成，所以不会重复栅格化。

## 二、页面整理（"页面计划"）

一个统一的接口 `pdfToolPagePlanInput` 覆盖：调整顺序、删除页、旋转、提取部分页面、插入空白页、合并多个文件，以及可选的水印和页码。

- `sources`：参与的工具箱文件（都必须是本人的），每个带 `sha256`，不一致返回 `FILE_CHANGED`。
- `pages`：输出文件的页面顺序。`{ type: "source", source: 下标, page: 页码(从 0 开始), rotate }` 表示从某个来源复制一页并**在原有旋转上再加** `rotate` 度；`{ type: "blank", width, height }` 是空白页（单位 pt；A4 = 595.28×841.89）。
- `watermark`：文字水印，画在每页中央，带透明度和角度，中文用第 1 阶段的字体做法。没有配置字体时，带中文水印的请求返回 `PDF_EDITING_UNAVAILABLE`。
- `pageNumbers`：页码格式 `n`（"3"）、`n_of_total`（"3 / 10"）、`chinese_n_of_total`（"第 3 页 / 共 10 页"），位置和字号可选，`startAt` 是第一页的编号。
- 输出：一个新的工具箱文件，`sourceKind: "organize"`。只有一个来源时 `parentId` 指向它；来源信息（发送过来的附件）只有在只有一个来源时继承。默认文件名：单来源「原名（已整理）.pdf」，多来源「合并文件.pdf」，可以用 `name` 指定。
- 来源页码越界、`source` 下标越界、页数超过上限 → `PAGE_PLAN_INVALID`。来源带数字签名时需要 `acknowledgeSignatureLoss`，否则 `PDF_SIGNED`。
- 复制页面用 pdf-lib 的 `copyPages`，保留原内容、表单和批注。

## 三、拆分

`pdfToolSplitInput`：按页码范围（含首尾，从 0 开始）把一个文件拆成多个新文件，每个范围一个文件，`sourceKind: "split"`，`parentId` 指向原文件，命名「原名（第 a–b 页）.pdf」。范围越界或 start > end → `PAGE_PLAN_INVALID`。

## 四、前端

- **编辑器**：工具栏新增「安全涂抹」（和「遮盖」放在一起，图标不同，选中时有文字说明）。保存时如果有涂抹，先弹出确认框，列出会转为图片的页码。
- **页面整理界面**：在工具箱里对一个文件点「整理页面」，或多选几个文件点「合并」，进入整理界面：
  - 所有页面以缩略图网格显示（多文件时标出来自哪个文件），可以拖动排序、多选、删除、向左或向右旋转、在某页后插入空白页（A4 竖向，可选横向）。
  - 「拆分」：按"每 N 页一份"或自定义范围（如 1-3, 4-6）预览会生成几个文件。
  - 「水印」和「页码」设置面板，有预览。
  - 「保存」生成新文件；拆分生成多个文件。保存后回到「我的文件」并提示。
  - 支持撤销和重做，键盘可以操作（方向键移动焦点，Delete 删除选中页），拖动排序之外要提供「上移 / 下移」按钮。
- 所有新文字用简体中文，照现有文案写法；样式只用 `packages/ui`；状态不能只靠颜色区分。

## 五、工作拆分

| 分支 | 负责 |
|---|---|
| `pdf-tools/phase2-server` | 引擎（涂抹栅格化、页面计划、拆分、水印、页码）、后端接口（`organize`、`split` 两个 tRPC 过程，`saveEdits` 支持 `redactDpi`，`capabilities` 增加 `redaction`）、测试 |
| `pdf-tools/phase2-app` | 编辑器的「安全涂抹」工具和确认框；页面整理界面；工具箱里的「整理页面」「合并」「拆分」入口；错误码映射补上 `PAGE_PLAN_INVALID`、`REDACTION_UNAVAILABLE` |

### 服务端对外接口（前端按这个调用）

tRPC `pdfTools` 新增：
- `organize(pdfToolPagePlanInput)` → 新文件（和 `saveEdits` 返回的文件结构相同）
- `split(pdfToolSplitInput)` → `{ files: 新文件[] }`
- `capabilities` 增加 `redaction: boolean`、`organize: boolean`
- `saveEdits` 输入增加 `redactDpi`（可选，有默认值）

前端需要页面缩略图时，直接用 pdf.js 读文件的预览地址自己渲染，不需要新的后端接口。

## 六、规则（同第 1 阶段）
- 只允许许可证宽松的新依赖：`pdfjs-dist`（Apache-2.0，与 apps/app 相同版本 6.5.438）、`@napi-rs/canvas`（MIT）。不要引入 MuPDF、Ghostscript、qpdf。
- 代码不写注释；新环境变量写进 `.env.example`；可选能力缺失时隐藏，不抛错。
- 完成前运行 `bun run check:rules` 和改动包的 `check-types`、`test:unit`。
- 新 worktree 初始化：`DATABASE_URL="postgresql://u:p@localhost:5432/x" bun install`。
- 不访问 Pangoo/Ingcho 的数据库、`.env` 和运行中的服务；不动邮件发送、发送队列、自动同步、后台 Agent 的开关。
- 在自己的分支提交，不要加 `Co-Authored-By`，不要 push，不要合并到 main。

## 部署说明

本节适用于已经部署第 1 阶段的实例。与两分支的共同基点 `311c194` 对比，Prisma schema、迁移目录和根目录 `.env.example` 均无变更。第 2 阶段没有数据库迁移，也没有新增环境变量。`PdfToolFile.sourceKind` 沿用文本列，可以直接记录 `organize` 和 `split`。工具箱继续使用 `PDF_TOOL_STORAGE_DIR`；安全涂抹还需要 API 进程能读取 `PDF_EDITOR_CJK_FONT_PATH` 指向的中文字体。

### 安装与验收

1. 在 Windows 或 Ubuntu 的目标机更新 API 和 app 到同一整合版本，在仓库根目录执行 `bun install --frozen-lockfile`。保留可选依赖，让 Bun 为目标操作系统及 CPU 架构安装 `@napi-rs/canvas` 的原生包。
2. 用运行 API 的账号和 Bun 版本进入 `apps/api`，执行下面的探针。它实际编码一张 JPEG，并调用 API 自身的能力检查加载 pdf.js 及其 worker。成功输出 `PDF renderer OK`，失败返回非零退出码。本次已在 Windows 实测；Ubuntu 发布时在目标机执行同一命令。

   ```sh
   bun -e 'import { createCanvas } from "@napi-rs/canvas"; import { redactionAvailable } from "./src/pdf-tools/engine/redact"; const jpeg = await createCanvas(8, 8).encode("jpeg", 85); if (!jpeg.length || !(await redactionAvailable())) process.exit(1); console.log("PDF renderer OK")'
   ```

3. 本机 Pangoo 按现有发布流程，在维护窗口用 `node tools/local-runtime/pangoo-local.mjs build` 重建专用前端，使用现有启动器重启 3300 的 app 和 3301 的 API。登录 `/pangoo/pdf-tools`，确认 `pdfTools.capabilities` 中 `redaction`、`organize` 都为 `true`，再用一份测试扫描件保存并下载。运行入口见[本地服务说明](../../tools/local-runtime/README.md)。

### 保存行为与性能

默认涂抹色是 `#ffffff`。保留页仍引用涂抹页的受保护内容时，API 拒绝保存并返回 `REDACTION_SHARED_CONTENT`；能定位时，tRPC 的 `error.data.relatedPages` 会列出相关保留页的页码（从 1 开始）。用户可以一起涂抹这些页，也可以先在「整理页面」中删除它们。`REDACTION_UNAVAILABLE` 用于渲染能力不可用。

在 Windows、Bun 1.4.2 上运行 `bun run apps/api/scripts/benchmark-pdf-redaction.ts`。输入为 30 张独立彩色 JPEG，各占一页 A4，在第 1、15、30 页按 200 DPI 涂抹。三次分别在新进程中执行，计时包含首次加载渲染库、涂抹、复制页面和 PDF 序列化，排除造样、数据库及磁盘读写。

| 指标 | 本次整合实测 |
| --- | --- |
| 三次耗时 | 652.9、656.7、639.8 ms，中位数 652.9 ms |
| 进程峰值 RSS | 528.9–531.9 MiB |
| 输入 / 输出 | 9,255,458 / 9,185,155 字节，输出 30 页 |

隔离 PostgreSQL 17 的浏览器验收覆盖三页独立扫描图。下载件中三张原始 JPEG 均已移除，pdf.js 渲染的三页广告区域采样均为纯白，新增中文可提取。再次编辑恢复了三处涂抹和一段文字。整理后的页序、90° 旋转、A4 空白页、中文水印和页码均已核对；合并的 6 页再拆为两份后，逐页渲染与对应的两份 3 页文件一致。
