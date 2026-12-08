# PDF 工具第 2 阶段服务端交付报告

分支 `pdf-tools/phase2-server`。验证环境为 Windows、Bun 1.4.2、pdfjs-dist 6.5.438、@napi-rs/canvas 1.1.1 和 PostgreSQL 17。

## 接口与保存行为

| tRPC 过程 | 行为 |
| --- | --- |
| `pdfTools.saveEdits` | 接受 `redact` 元素和可选的 `redactDpi`，默认 200，范围 100–300。涂抹区域先写进位图，再绘制此次编辑的其他元素。再次编辑从父文件及保存的元素重新生成。 |
| `pdfTools.organize` | 接受页面计划，返回一个新文件。支持重排、删除、旋转叠加、插入空白页、合并、中文水印和三种页码格式。单来源继承父文件与附件信息，多来源默认命名为「合并文件.pdf」。 |
| `pdfTools.split` | 接受从 0 开始、包含两端的范围，按输入顺序返回 `{ files }`。所有分片一起提交，来源文件为每个分片的父文件。 |
| `pdfTools.capabilities` | 增加 `organize` 和 `redaction`。配置存储后可整理和拆分；安全涂抹还需要编辑字体和本机渲染库可用。 |

涂抹页的显示区域成为旋转为 0 的新页面，原有文字、批注和表单控件从该页移除。新位图使用质量 85 的 JPEG，单页上限为 4000 万像素，单边最多 32767 像素。新增中文字仍可提取。其余页面保留 PDF 内容流、批注和表单控件，页内链接会重新指向复制后的页面。

所有来源在读取时验证归属和文件哈希，在写事务内再次验证归属及当前记录的哈希并更新 `lastUsedAt`。渲染和分片在写事务之外进行。分片逐个暂存，后续写入或事务失败时清理本次已暂存的文件。

## 计划与契约说明

- 共享契约按收到时的内容提交。`PdfToolFile.sourceKind` 在 Prisma 中是 `String`，建表 SQL 使用 `TEXT NOT NULL`，没有枚举或 CHECK 限制，无需迁移。
- 拆分契约没有签名确认字段，已签名来源返回 `PDF_SIGNED`。按页面计划整理时可传 `acknowledgeSignatureLoss: true`。
- 个别 PDF 在涂抹页和保留页之间共用同一个内容对象。例如两页实际绘制同一个原始扫描图，保留另一页就会让原图仍可提取。若复制后发现受保护的图像、内容流或批注仍然存在，保存返回 `REDACTION_UNAVAILABLE`。共享资源字典里仅挂名、未使用的图像可在复制时剔除。
- 已向 legacy 构建传入 `isEvalSupported: false` 并禁用批注渲染。6.5.438 的类型与 legacy 实现均没有读取 `isEvalSupported` 这个旧选项。
- 合并时重名的表单字段使用数字后缀区分，保留各自的值。页码的总数为输出页数，`startAt` 只改变当前编号。

## 验证

| 命令 | 结果 |
| --- | --- |
| `bun run check:rules` | 通过 |
| `bun run --filter=api check-types` | 通过 |
| `bun run --filter=@crm/db check-types` | 通过 |
| `bun run --filter=api test:unit` | 1145 通过，0 失败，分两批运行（458 + 687） |
| `bun run --filter=@crm/db test:unit` | 122 通过，0 失败 |
| `node tools/quality/run-integrations.mjs apps/api/test/pdf-tools.integration.spec.ts` | 10 通过，0 失败，92 次断言 |

涂抹测试在 Bun 中实际渲染带 CropBox、90° 旋转、原文字、整页 JPEG 和表单控件的 PDF。使用 pdf.js 检查提取文字与像素，使用 pdf-lib 检查输出图像、表单、旋转和未涂抹页的内容流。页面计划测试对 0°、90°、180°、270° 分别核对中文水印中心和方向。集成测试覆盖真实 tRPC、来源继承、非归属人、哈希冲突、缺少渲染能力，以及所有分片写盘后在提交事务中发现哈希已变时的清理。

API 单测使用一次性的测试签名密钥。集成测试从独占容器中的空库执行 `bun run --filter=@crm/db db:deploy`，再由仓库工具克隆并回收测试库。Windows 宿主没有 `psql`，工具所需的 SQL 命令交给该容器中的 `psql` 执行。结束时已按创建标签和完整 ID 核对并移除容器，未访问 Pangoo 或 Ingcho。

## 性能

复测命令为 `bun run apps/api/scripts/benchmark-pdf-redaction.ts`。输入含 30 张不同的 1654 × 2339 彩色 JPEG，每张铺满一页 A4。在第 1、15、30 页各涂抹一个区域，输出 200 DPI。下表每次使用新的 Bun 进程，计时包含渲染模块首次加载、页面复制、涂抹、JPEG 编码和 PDF 序列化，排除造样、数据库及磁盘读写。RSS 为整个进程的内存，峰值取自 `process.resourceUsage().maxRSS`。

| 运行 | 耗时 | 开始 RSS | 峰值 RSS |
| --- | ---: | ---: | ---: |
| 1 | 612.8 ms | 162.2 MiB | 529.1 MiB |
| 2 | 617.7 ms | 156.4 MiB | 540.4 MiB |
| 3 | 613.6 ms | 159.4 MiB | 542.6 MiB |

输入 9,255,458 字节，输出 9,185,154–9,185,155 字节，三次均为 30 页。中位耗时 613.6 ms。

## 文件清单

| 位置 | 文件 |
| --- | --- |
| 仓库根及 API 依赖 | `bun.lock`、`apps/api/package.json` |
| `packages/db/src/` | `pdf-tools.contracts.ts` |
| `apps/api/src/pdf-tools/engine/` | `apply-edits.ts`、`copy-pages.ts`、`index.ts`、`page-plan.ts`、`pdfjs-worker.d.ts`、`redact-resources.ts`、`redact.ts` |
| `apps/api/src/pdf-tools/` | `pdf-engine.port.ts`、`pdf-tool-storage.ts`、`pdf-tools.controller.ts`、`pdf-tools.module.ts`、`pdf-tools.router.ts`、`pdf-tools.service.ts` |
| 客户端调用类型 | `apps/api/src/generated/server.ts` |
| `apps/api/test/` | `pdf-tools-phase2.spec.ts`、`pdf-tools.spec.ts`、`pdf-tools.integration.spec.ts`、`fixtures/pdf-tools/NotoSansSC-test-subset.ttf` |
| 基准脚本 | `apps/api/scripts/benchmark-pdf-redaction.ts` |
| `docs/plan/` | `pdf-tools-phase2.md`、`pdf-tools-phase2-server-report.md` |
