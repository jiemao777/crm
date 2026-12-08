# PDF 扫描页本地版面检测

对象模式按页显示「文字行」「印章」「图形」及「原图」。检测无需云端 OCR 凭据。文字行可以双击改字，印章和图形可以选中并擦除，独立叠加图片继续使用原图的移动、缩放和删除操作。

## 请求、权限和坐标

`pdfTools.pageObjects` 继续在 API 事务内核对成员、文件归属和版本，读取原件并验证实际字节的 SHA-256。随后按用户、fileId、sha256、页号复用最多 32 项的进程内缓存。并发查询同一项共用 Promise。缓存内容只有对象描述。保存时仍走原有的发布事务、共享资源限制和边界复核。旧编辑记录的擦除坐标可以用旧算法重新验证。

API 从内容流取得每张原图的实际绘制矩阵。宽、高分别达到可见页 60% 的扫描图参与版面分析，这也涵盖留白较大的扫描页面。独立广告等小图只保留原图对象。检测在图像自身的坐标中进行，最后沿绘制矩阵的两个轴映射回页面显示坐标，包含 CropBox、UserUnit 和四种直角旋转。

1. API 在原图像素上限内解码，把长边缩至最多 1600 像素。对红色和蓝色墨迹分块聚合，再从检测灰度图中去掉印章色墨。按连通区域的占用率、大小和邻近关系找成块图形，保留长直表格线的位置并清除线条。
2. API 通过已有 bridge 向 Agent 同步 POST `/internal/crm/pdf-layout`。请求体是单张预处理灰度图，宽、高通过 `x-layout-width` 和 `x-layout-height` 传递。Agent 检查 Bearer 密钥、工作区 AI 开关、像素和请求体长度。整个流程可运行在回环网络。
3. Agent 按最长边 1280、宽高为 32 的倍数缩放，归一化为三通道 NCHW，在 CPU 上运行 PP-OCRv5 mobile det。DB 概率图以 0.3 二值化，保留均分至少 0.55 的区域。沿凸包边求最小面积矩形，按面积与周长之比、系数 1.5 向外扩张，并裁到图像边界。
4. API 校验模型响应的有限坐标、范围和数量。在竖向格线处分割候选框，按行内留白区分间隔较大的字段，再按垂直重叠度与字高倍数合并。可用模型时保守合并，启发式路径允许较大的字间距。两条路径都阻止跨竖向格线的合并。
5. 未配置目录、校验失败、原生库不可用、工作区 AI 关闭、Agent 忙或失联时，API 从去线灰度图中计算连通域并合并同一行。Agent 最多同时运行一次检测，API 请求超时为 3 秒。回退结果同样参与页缓存，模型恢复后，缓存淘汰或 API 重启后重新检测。

## 模型与部署

| 项目 | 固定值 |
| --- | --- |
| 模型 | PaddlePaddle 官方 PP-OCRv5_mobile_det_onnx |
| 版本 | `e6f4fa85f00e168c862bc462aebca69eef9b3d3d` |
| 上游文件 / 本地文件 | `inference.onnx` / `PP-OCRv5_mobile_det.onnx` |
| 长度 | 4,826,518 字节，约 4.60 MiB |
| SHA-256 | `a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d` |
| 许可证 | Apache-2.0 |
| 运行时 | `onnxruntime-node@1.22.0`，CPU execution provider |

下载脚本固定仓库修订和 SHA-256，先写临时文件再重命名。Agent 创建会话前再次验证模型字节。Windows x64 已执行实际合同检测，WSL Ubuntu x64 已用同一份模型和 npm 包执行合成图 CPU 推理。[官方模型文件](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx/tree/e6f4fa85f00e168c862bc462aebca69eef9b3d3d) · [ONNX Runtime Node 平台支持](https://onnxruntime.ai/docs/get-started/with-javascript/node.html)

1. 一起部署 Agent、API、App 和共享 db 包。应用 `20261208050000_pdf_ocr_mode` 并生成 Prisma Client。设置安装期变量 `ONNXRUNTIME_NODE_INSTALL=skip` 可跳过额外 GPU 组件下载。按仓库流程执行 `bun install --frozen-lockfile`，保留平台原生依赖，在目标平台构建 Eve。Windows 本次验证在 apps/agent 目录设置 `NITRO_PRESET=node-server` 并执行 `node node_modules/eve/bin/eve.js build --skip-sandbox-prewarm`，随后实际启动构建产物验证了 bridge 鉴权和推理。
2. 在仓库根目录运行 `bun run --filter=agent layout:models`。默认存放在已忽略的 `apps/agent/.models/`。也可以先把 `PDF_LAYOUT_MODEL_DIR` 设为实例专用的绝对路径，例如 Ubuntu 的 `/var/lib/aicrm/pdf-layout`，再运行同一命令。离线部署可复制已校验的模型到该目录，Agent 运行账号需要读取权限。
3. 在 Agent 进程环境中设置 `PDF_LAYOUT_MODEL_DIR` 为模型所在目录。API 的 `AGENT_URL` 指向该实例的 Agent，双方使用相同的 `AGENT_BRIDGE_SECRET`。启用该工作区的 AI 后，启动日志中的「本地版面检测」应为 on。仅更新磁盘模型时也应重启 Agent，以重新验证并加载。
4. **Windows Pangoo** 的 `tools/local-runtime/pangoo-local.mjs` 会用 `agentDirectory` 启动 Eve，该目录只链接 `agent`、`node_modules`。使用默认下载位置时，在 `start("agent", …)` 最后一个环境对象中加入 `PDF_LAYOUT_MODEL_DIR: path.join(source, ".models")`，其中 `source` 已指向实际发布目录的 `apps/agent`。如果模型独立于发布目录，填入它的绝对路径。由现有 `agentBridge` 给 API 和 Agent 提供 URL 与密钥。部署到启用 Agent 的 current API 实例；工作区的邮件和后台任务开关沿用实例配置。

## 三页验收

旧版和新版使用同一份只读本地 PDF。API 服务与 Agent 路由在临时回环端口通信，文件权限、版本和页缓存使用独立 PostgreSQL。页图与框叠加后以同一比例左右并排保存到 `%TEMP%\pdf-layout-e2e\page-{1,2,3}-comparison.png`。仅可视化和离线核对使用原始合同；自动测试使用生成的图像、概率图和 PDF。

| 页 | 旧文字候选 | 新文字行 | 印章 | 图形 | 原图 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 115 | 67 | 1 | 1 | 2 |
| 2 | 195 | 57 | 1 | 1 | 2 |
| 3 | 114 | 57 | 2 | 1 | 2 |

使用 Node 服务预设构建的 Eve Agent，在 Windows x64 CPU 上完成一次空白图预热后，三页未命中页缓存的端到端耗时依次为 514、555、681 毫秒。计时包含 API 的权限查询、文件读取和散列、HTTP 往返、推理与后处理。再次请求三页分别为 12、10、9 毫秒，模型调用总数仍为三次。

三个页眉图形各归为一框，每页两张原图分别为主扫描和右下广告。旧算法每页在广告上额外检测了 16 个文字框，新版为零。第一页指定的七个目标分别落入独立框内，以本地识别模型读取对应裁片并与预期文字核对，统一全半角和空白后七项完全匹配，保留小数点、冒号、括号及包装说明的末尾逗号。第三页的页边印迹和页内公章分别成框。总框数反映分割粒度，七个目标以外的行没有逐行标注。

## 限制与下一阶段

- 印章和图形使用颜色与形态规则，彩色商标和印章可能混淆。印章叠加在文字上时，擦除会覆盖框内的原图像素。倾斜表格、没有格线的紧邻字段、密集竖排与浅底浅字仍可能错分。多张小图拼成的整页扫描暂不合并。
- 已选中的模型框在保存时需要再次复核。若 Agent 此时不可用，而启发式和历史算法均无法复现这一框，保存会返回对象已变化，恢复 Agent 后可以重试。
## 本地文字识别

`layout:models` 同时校验并安装检测模型、识别模型和字典。后两项均来自 PaddlePaddle，许可证为 Apache-2.0。

| 文件 | 固定来源 | SHA-256 |
| --- | --- | --- |
| PP-OCRv5_mobile_rec.onnx | [PaddlePaddle 官方 ONNX 模型](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_rec_onnx/tree/ed152b8b495f84de93cda5709d768548a9127622) | `da72dc72ca4dc220df0dfde68c1dedc31c58d3e76a25871122e5056227d50092` |
| ppocrv5_dict.txt | [PaddleOCR 官方字典](https://github.com/PaddlePaddle/PaddleOCR/blob/a38c087bcb2579f9ccc2068aea02ec893b1c2311/ppocr/utils/dict/ppocrv5_dict.txt) | `d1979e9f794c464c0d2e0b70a7fe14dd978e9dc644c0e71f14158cdf8342af1b` |

双击扫描行时，API 验证文件归属、版本和原图上的行框，裁出该行，再通过已有 bridge 发给本实例的 Agent。识别器在 CPU 上将灰度图归一化至 48 像素高，按字典解码 CTC 输出。每次请求上限 100 万像素，每进程最多同时识别两个行请求。API 缓存最近 128 个成功结果，键包含文件、哈希、页、图片和行框。未安装模型、工作区关闭 AI 或服务不可用时可直接输入。整页本地 OCR 先检测、逐行识别，再沿用现有可搜索 PDF 发布流程。
