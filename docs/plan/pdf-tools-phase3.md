# PDF 工具第 3 期：格式转换、压缩与加解密

分支：`pdf-tools/phase3-server`。本期只交付共享契约、后台转换任务队列、服务端 HTTP/tRPC 接口与部署说明；真正的转换引擎 `apps/api/src/pdf-tools/engine/phase3.ts`、页面接线和 `generated/server.ts` 由集成阶段统一完成。

## 1. 范围与设计原则

- 新增 6 类操作：导出图片（PNG/JPEG）、压缩、加密、解密、Office 转 PDF、PDF 转 DOCX。
- 所有可选工具缺失时只关闭对应能力，不阻止 API 启动。能力探测结果通过 `pdfToolsConvert.capabilities` 返回。
- PDF 结果继续进入 `pdfToolFile`，沿用 PDF 工具箱的归属、保留期、下载和删除规则。
- 非 PDF 结果（图片 ZIP、`.docx`）写入 `${PDF_TOOL_STORAGE_DIR}/convert-artifacts/`，保留 30 分钟后自动清理。
- 转换在进程内有界并发的后台队列中执行；启动接口立即返回 `jobId`，客户端轮询 `jobStatus`。

## 2. 架构

```text
apps/app
   │  tRPC pdfToolsConvert.*        HTTP POST /api/pdf-tools/convert/office
   ▼                                HTTP GET  /api/pdf-tools/convert/artifacts/:jobId
PdfToolsPhase3Router / PdfToolsPhase3Controller
   ▼
PdfToolsPhase3Service
   ├─ 读取/校验 PdfToolFile（ownerId + WORKSPACE_ID + baseSha256）
   ├─ 提交 PdfConvertJobs 后台任务
   ▼
PdfConvertJobs（默认并发 2，每用户待处理/运行中 5）
   ├─ 非 PDF → convert-artifacts/（30 分钟 TTL、UUID 文件名、大小/哈希校验）
   └─ PDF     → storePdf → pdfToolFile（sourceKind: "convert"，parentId 指向源文件）
   ▼
PDF_PHASE3_ENGINE（phase3-engine.port.ts）
   └─ 集成阶段注入 engine/phase3.ts：pdfjs/canvas、qpdf、LibreOffice、pdf2docx
```

### 2.1 共享契约

`packages/db/src/pdf-tools-phase3.contracts.ts` 通过 `@crm/db/pdf-tools-phase3-contracts` 导出：

| 类别 | 内容 |
| --- | --- |
| 错误码 | `PDF_PHASE3_ERROR_CODES`、`PdfPhase3ErrorCode` |
| 图片导出 | `pdfExportImagesInput`：`format`、`dpi`（72–300，默认 150）、`quality`（0.1–1，默认 0.85）、可选 `pages` |
| 压缩 | `pdfCompressInput`：`level` 默认 `medium` |
| 加密 | `pdfEncryptInput`：`ownerPassword` 必填，`userPassword` 可选，三个权限位默认允许 |
| 解密 | `pdfDecryptInput`：`password` 可选 |
| PDF 转 DOCX | `pdfToDocxInput`：可选、从 0 开始的 `startPage`/`endPage` |
| 任务 | `pdfConvertJobIdInput`、`PdfConvertJobStatus`、`PdfConvertKind` |
| 能力 | `PdfConvertCapabilities` |
| 常量 | 30 MiB Office 上限、100 MiB 产物上限、30 分钟 TTL、默认并发 2、每用户 5 个任务 |

### 2.2 引擎 Port

`apps/api/src/pdf-tools/phase3-engine.port.ts` 定义：

- 注入令牌 `PDF_PHASE3_ENGINE`。
- `PdfPhase3Engine`：`capabilities`、`exportImages`、`compress`、`encrypt`、`decrypt`、`officeToPdf`、`pdfToDocx`。
- 所有请求都带可选 `AbortSignal`，供集成引擎中止外部进程。
- 默认导出 `unavailablePdfPhase3Engine`：能力全为 `false`，调用返回 `CONVERT_UNAVAILABLE`，API 可安全启动。
- 引擎可以抛出带 `code` 的 `PdfPhase3EngineError`；服务端会映射到同一错误码。

页码约定：`pages`、`startPage`、`endPage` 都是**从 0 开始**、包含端点；接口层和服务层负责范围校验。

### 2.3 后台队列与产物

`phase3-jobs.ts`：

- 默认并发 2；每个用户 `pending + running` 上限 5，超出返回 `CONVERT_BUSY`。
- 任务状态：`pending → running → completed | failed | cancelled`。
- 运行中任务超时（默认 5 分钟）返回 `CONVERT_TIMEOUT`；取消会触发 `AbortController`，服务在写库前再次检查信号。
- 非 PDF 产物使用不可猜测的 UUID 存储键写入 `convert-artifacts/`；下载时校验 owner、任务归属、文件存在性、字节数与 SHA-256。
- 任务与产物默认保留 30 分钟；`cleanup()` 同时支持定时器和测试注入时钟。
- `get`、`listForOwner`、`cancel`、`artifact` 都强制校验 `ownerId` 与 `organizationId === WORKSPACE_ID`。
- 队列和任务状态保存在进程内：重启会丢失未完成任务和临时产物，已提交到 `pdfToolFile` 的 PDF 结果不受影响。
- Office 上传在入队前会读入内存并在任务完成前保持；单文件上限 30 MiB，队列默认只并发 2 个任务。

## 3. 服务端接口

### 3.1 tRPC `pdfToolsConvert`

所有过程都使用 `AuthMiddleware`。

| 过程 | 类型 | 输入 | 返回 |
| --- | --- | --- | --- |
| `capabilities` | Query | – | `PdfConvertCapabilities` |
| `startExportImages` | Mutation | `pdfExportImagesInput` | `{ jobId }` |
| `startCompress` | Mutation | `pdfCompressInput` | `{ jobId }` |
| `startEncrypt` | Mutation | `pdfEncryptInput` | `{ jobId }` |
| `startDecrypt` | Mutation | `pdfDecryptInput` | `{ jobId }` |
| `startPdfToDocx` | Mutation | `pdfToDocxInput` | `{ jobId }` |
| `jobStatus` | Query | `{ jobId }` | `PdfConvertJobStatus` |
| `listJobs` | Query | – | `{ items: PdfConvertJobStatus[] }` |
| `cancelJob` | Mutation | `{ jobId }` | `PdfConvertJobStatus` |

本分支不运行 `trpc:generate`，避免修改 `apps/api/src/generated/server.ts`；集成阶段再统一生成客户端类型。

### 3.2 HTTP

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `POST` | `/api/pdf-tools/convert/office` | multipart 字段 `file`；仅接受 `.docx/.doc/.xlsx/.xls/.pptx/.ppt`，最大 30 MiB。返回 `{ jobId }` |
| `GET` | `/api/pdf-tools/convert/artifacts/:jobId` | 下载非 PDF 产物；`Cache-Control: private, no-store`，安全附件头 |

PDF 结果（压缩、加密、解密、Office 转 PDF）不通过 artifacts 下载，而是和其它 PDF 工具一样使用 `pdfTools.files/:fileId` 下载。

### 3.3 保存规则

- 源文件在读取阶段查询归属并比对 `baseSha256`，不一致返回 `FILE_CHANGED`。
- 引擎执行在事务外；写入 `pdfToolFile` 时在可重试的 Serializable 事务内再次校验归属、哈希和当前行。
- PDF 结果继承源文件的 `attachmentKind`、`sourceDocumentId`、`sourceLabel`、`sourceSha256`，`parentId` 指向源文件，不修改源文件。
- Office 转 PDF 没有源 `pdfToolFile`，新建的 PDF 行 `sourceKind: "convert"`、`sourceLabel: "Office 转换"`、`parentId` 为空。
- 文件名：`（已压缩）`、`（已加密）`、`（已解密）`、`报价.docx → 报价.pdf`。

### 3.4 错误码

`CONVERT_UNAVAILABLE`、`CONVERT_BUSY`、`CONVERT_FAILED`、`CONVERT_TIMEOUT`、`CONVERT_JOB_NOT_FOUND`、`CONVERT_CANCELLED`、`OFFICE_UNSUPPORTED_TYPE`、`OFFICE_TOO_LARGE`、`PDF_WRONG_PASSWORD`、`PASSWORD_REQUIRED`、`PAGE_RANGE_INVALID`、`ARTIFACT_NOT_FOUND`、`ARTIFACT_EXPIRED`、`FILE_NOT_FOUND`、`FILE_CHANGED`、`NOT_A_PDF`、`PDF_ENCRYPTED`、`PDF_DAMAGED`、`PDF_TOO_LARGE`、`TOO_MANY_PAGES`、`PDF_TOOL_DISABLED`、`SOURCE_FORBIDDEN`。

HTTP 状态：能力缺失 503、忙碌/哈希变化 409、超时 504、产物过期 410、其余输入问题 400/404/413。

## 4. 可选能力降级规则

| 能力 | 依赖 | 缺失时 |
| --- | --- | --- |
| `exportImages` | pdfjs + `@napi-rs/canvas`（或集成引擎实现的渲染器） | `exportImages=false`，启动导出返回 `CONVERT_UNAVAILABLE` |
| `compress` | `qpdf` | `compress=false` |
| `encrypt` | `qpdf` | `encrypt=false`；`PASSWORD_REQUIRED`/`PDF_WRONG_PASSWORD` 由引擎返回 |
| `decrypt` | `qpdf` | `decrypt=false` |
| `officeToPdf` | LibreOffice headless | `officeToPdf=false`，上传接口返回 `OFFICE_UNSUPPORTED_TYPE`/`CONVERT_UNAVAILABLE` |
| `pdfToDocx` | Python + `pdf2docx` | `pdfToDocx=false` |
| 全部 | `PDF_TOOL_STORAGE_DIR` | 能力全为 `false`，文件接口返回 `PDF_TOOL_DISABLED` |

降级只影响对应能力，不抛启动异常。`PDF_OFFICE_CONVERTER_PATH`、`PDF_DOCX_CONVERTER_PYTHON_PATH`、`PDF_QPDF_PATH` 由集成阶段的可执行文件探测适配器读取；本分支只在 `.env.example` 记录变量。

## 5. Windows 本机安装

以下命令在 PowerShell 中执行，路径按实际安装位置调整。

### 5.1 LibreOffice（Office 转 PDF）

1. 从 <https://www.libreoffice.org/download/download-libreoffice/> 安装 64 位 LibreOffice。
2. 确认 `soffice.com` 存在：

   ```powershell
   Test-Path "C:\Program Files\LibreOffice\program\soffice.com"
   & "C:\Program Files\LibreOffice\program\soffice.com" --version
   ```

3. 用一份测试文档验证无界面转换：

   ```powershell
   New-Item -ItemType Directory -Force C:\temp\lo-test | Out-Null
   & "C:\Program Files\LibreOffice\program\soffice.com" `
     --headless --norestore --convert-to pdf `
     --outdir C:\temp\lo-test C:\temp\测试.docx
   Get-ChildItem C:\temp\lo-test
   ```

   生产并发转换时，集成适配器应为每次调用指定独立的 `-env:UserInstallation=file:///...` 临时配置目录，避免 LibreOffice 单实例锁。

4. 在根 `.env` 中设置：

   ```dotenv
   PDF_OFFICE_CONVERTER_PATH="C:\Program Files\LibreOffice\program\soffice.com"
   ```

### 5.2 Python venv + pdf2docx（PDF 转 DOCX）

1. 安装 Python 3.11 或更高版本（python.org，勾选 “Add python.exe to PATH”）。
2. 创建独立虚拟环境并安装：

   ```powershell
   py -3.12 -m venv C:\aicrm\pdf2docx-venv
   C:\aicrm\pdf2docx-venv\Scripts\python.exe -m pip install --upgrade pip
   C:\aicrm\pdf2docx-venv\Scripts\python.exe -m pip install "pdf2docx>=0.5.8"
   C:\aicrm\pdf2docx-venv\Scripts\python.exe -c "import pdf2docx; print(pdf2docx.__version__)"
   ```

3. 在根 `.env` 中设置：

   ```dotenv
   PDF_DOCX_CONVERTER_PYTHON_PATH="C:\aicrm\pdf2docx-venv\Scripts\python.exe"
   ```

4. 将虚拟环境放在服务账号可读、非临时目录；升级时重新执行 `pip install --upgrade pdf2docx` 并重启 API。

### 5.3 qpdf（压缩、加密、解密）

任选一种：

```powershell
winget install --id QPDF.QPDF -e
# 或
choco install qpdf -y
```

确认并写入环境变量：

```powershell
qpdf --version
# 若 PATH 中没有 qpdf，使用实际路径，例如：
# PDF_QPDF_PATH="C:\Program Files\qpdf\bin\qpdf.exe"
```

## 6. Ubuntu 服务器安装

以 Ubuntu 22.04/24.04、服务用户 `aicrm` 为例。

### 6.1 系统依赖

```bash
sudo apt update
sudo apt install -y \
  libreoffice-writer libreoffice-calc libreoffice-impress \
  qpdf python3 python3-venv python3-pip fonts-noto-cjk
```

只安装需要的组件也可以，但 Office 转 PDF 至少需要对应的 Writer/Calc/Impress 包：

```bash
sudo apt install -y libreoffice-writer libreoffice-calc libreoffice-impress
```

### 6.2 验证 LibreOffice

```bash
soffice --version
mkdir -p /tmp/lo-test
soffice --headless --norestore --convert-to pdf \
  --outdir /tmp/lo-test /tmp/测试.docx
ls -l /tmp/lo-test
```

`soffice` 通常位于 `/usr/bin/soffice`。若不存在，用 `dpkg -L libreoffice-core | grep soffice` 查找。

### 6.3 Python venv + pdf2docx

```bash
sudo mkdir -p /opt/aicrm
sudo python3 -m venv /opt/aicrm/pdf2docx-venv
sudo /opt/aicrm/pdf2docx-venv/bin/python -m pip install --upgrade pip
sudo /opt/aicrm/pdf2docx-venv/bin/python -m pip install "pdf2docx>=0.5.8"
/opt/aicrm/pdf2docx-venv/bin/python -c "import pdf2docx; print(pdf2docx.__version__)"
sudo chown -R aicrm:aicrm /opt/aicrm/pdf2docx-venv
```

如果服务器无法访问 PyPI，先在构建机下载 wheel，再复制到服务器离线安装：

```bash
pip download pdf2docx -d /tmp/pdf2docx-wheels
/opt/aicrm/pdf2docx-venv/bin/pip install --no-index \
  --find-links=/tmp/pdf2docx-wheels pdf2docx
```

### 6.4 验证 qpdf

```bash
qpdf --version
```

### 6.5 环境变量与目录权限

在服务的 env 文件（例如 `/etc/aicrm/api.env`）中设置：

```dotenv
PDF_OFFICE_CONVERTER_PATH="/usr/bin/soffice"
PDF_DOCX_CONVERTER_PYTHON_PATH="/opt/aicrm/pdf2docx-venv/bin/python"
PDF_QPDF_PATH="/usr/bin/qpdf"

PDF_TOOL_STORAGE_DIR="/var/lib/aicrm/pdf-tools"
PDF_TOOL_RETENTION_DAYS=30
```

准备私有存储目录，确保服务账号可读写，且目录不在 Web 静态目录内：

```bash
sudo install -d -m 700 -o aicrm -g aicrm /var/lib/aicrm/pdf-tools
```

重启 API 后调用 `pdfToolsConvert.capabilities`，确认 `officeToPdf`、`pdfToDocx`、`compress`、`encrypt`、`decrypt` 为 `true`。

## 7. 运维与验证

- LibreOffice 升级：`sudo apt update && sudo apt upgrade libreoffice-*`，重启 API。
- 并发转换建议每个任务使用独立临时 `UserInstallation` 配置；队列默认并发 2，避免 LibreOffice 争抢同一用户配置。
- 转换产物 30 分钟后自动清理；PDF 结果长期保留，受 `PDF_TOOL_RETENTION_DAYS` 和源文件删除规则约束。
- 日志中不记录密码、`ownerPassword` 或文档内容；失败任务只返回稳定错误码。
- 集成阶段需要：
  1. 在 `pdf-tools.module.ts` 注册 `PdfConvertJobs`、`PdfToolsPhase3Service`、`PdfToolsPhase3Router`，把 `PdfToolsPhase3Controller` 加入 `controllers`。
  2. 用 `engine/phase3.ts` 的真实实现替换 `unavailablePdfPhase3Engine`，探测上述三个可选路径并实现 `capabilities()`。
  3. 运行 `bun run --filter=api trpc:generate` 更新 `generated/server.ts` 与前端类型。
- 本分支验收命令：

  ```bash
  bun run check:rules
  bun run --filter=@crm/db check-types
  bun run --filter=api check-types
  bun run --filter=api test:unit
  ```
