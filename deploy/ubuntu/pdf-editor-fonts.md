# PDF 就地改字字体

在发布工作树执行以下命令。脚本按固定修订下载五个 TrueType 文件，对每个文件校验 SHA-256，并将四份 SIL Open Font License 1.1 文本一起放入目标目录。支持预先在有网络的构建机下载，再将整个目录复制到离线的 Ubuntu 实例。

```sh
node tools/pdf-editor-fonts.mjs /var/lib/aicrm/pdf-fonts
```

将以下路径设置在 API 进程环境中。确保运行账号可以读取字体和目录。一起发布 API、App、共享 db 和 ui 包，重启 API 以更新内存缓存。本次没有 Prisma 迁移，旧编辑记录沿用原有字形设置。实例首次上线就地编辑时，仍需完成既有 OCR 迁移和模型安装。[本地识别部署](../../docs/plan/pdf-tools-local-layout.md)

```dotenv
PDF_EDITOR_CJK_FONT_PATH="/var/lib/aicrm/pdf-fonts/NotoSansSC[wght].ttf"
PDF_EDITOR_CJK_SERIF_FONT_PATH="/var/lib/aicrm/pdf-fonts/NotoSerifSC[wght].ttf"
PDF_EDITOR_LATIN_SANS_FONT_PATH="/var/lib/aicrm/pdf-fonts/Arimo[wght].ttf"
PDF_EDITOR_LATIN_SERIF_FONT_PATH="/var/lib/aicrm/pdf-fonts/Tinos-Regular.ttf"
PDF_EDITOR_LATIN_SERIF_BOLD_FONT_PATH="/var/lib/aicrm/pdf-fonts/Tinos-Bold.ttf"
```

基础黑体沿用原配置。其余四个路径可选，对应文件缺失时预览和导出均使用基础黑体。Noto 和 Arimo 取 400、700 两个字重，Tinos 分别读取常规、粗体文件。Ubuntu 的 `fonts-noto-cjk` 自带中文宋体、黑体，系统包采用 TTC 字体集合。编辑器的浏览器预览和 HarfBuzz 裁剪共用上面的独立 TTF 文件。[Ubuntu 字体包文件列表](https://packages.ubuntu.com/noble/all/fonts-noto-cjk/filelist)

## 来源与校验

下表使用 Google Fonts 同一修订 `1179807583d55291a13604e30b6affd988d08bb4`。各字体可免费商用和嵌入，随分发保留相应版权与 OFL 文本。Tinos 与 Times New Roman 度量兼容，Arimo 与 Arial 度量兼容。[字体源文件](https://github.com/google/fonts/tree/1179807583d55291a13604e30b6affd988d08bb4/ofl) · [Tinos 上游许可证](https://github.com/googlefonts/tinos/blob/3b4482a99b80ea5fc75f187b1be3120a3f5905b3/OFL.txt)

| 文件 | SHA-256 |
| --- | --- |
| NotoSansSC[wght].ttf | `a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da` |
| NotoSerifSC[wght].ttf | `050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9` |
| Arimo[wght].ttf | `e43898b143ec826ac8cb4034816458a7047fbe0836558de2a1f8c6223ae3e0ca` |
| Tinos-Regular.ttf | `60a0e8ef0c04dd5dd69ffe91025fa2ae5836cbd35600a82ba031977557e2cb61` |
| Tinos-Bold.ttf | `393269dbab8899f938db19783eca5eac92eb431f7ae0ab45b8349ca895f1a06b` |

## 匹配与验证

原文字从页面字体资源、FontDescriptor、文字状态和显示矩阵读取样式。有可编辑嵌入权的独立 TrueType 原字体可供当前文件所有者预览。自动模式下字重一致、字体未标为子集且覆盖整段新文字时复用。其余情况按衬线和字重使用上表的字体。字符间距使用 PDF 的 Tc，逐字定位的 TJ 数组没有统一的字符间距。

扫描行依据前景笔画的横纵宽度分布判别宋体或黑体，按字形高度估计字号、按前景像素的主色估计颜色。短行、低分辨率、花体及一行内多个字重可能需要手动调整。现有 PP-OCRv5 负责读取原文。工具条可以调整字体、加粗、字号和颜色，可通过撤销恢复。

测试目录 `apps/api/test/fixtures/pdf-tools/match-fonts` 提供可复现的裁片、字体子集和许可证。重新生成时用 Python 安装 Pillow、fontTools，运行 `python apps/api/test/fixtures/pdf-tools/match-fonts/generate.py /var/lib/aicrm/pdf-fonts`。无头浏览器验收使用 `PDF_LAYOUT_MODEL_DIR` 指定的本地 PP-OCRv5 模型，执行 `bun test apps/api/test/pdf-match-font.e2e.spec.ts`，截图与派生 PDF 在系统临时目录的 `pdf-match-font-e2e` 内。
