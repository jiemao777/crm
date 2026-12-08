export const pdfToolsPhase2Messages = {
	"pdfEditor.redact": { zh: "安全涂抹", en: "Redact" },
	"pdfEditor.redactDpi": {
		zh: "页面分辨率（DPI）",
		en: "Page resolution (DPI)",
	},
	"pdfEditor.redactDraw": {
		zh: "拖动框选涂抹区域，或按回车键放置后调整大小。",
		en: "Drag to mark an area, or press Enter on the page and resize the box.",
	},
	"pdfEditor.redactHint": {
		zh: "被涂抹的内容会被彻底删除，无法恢复。",
		en: "Redacted content will be permanently deleted.",
	},
	"pdfEditor.redactConfirm": { zh: "确认安全涂抹", en: "Confirm redaction" },
	"pdfEditor.redactPage": {
		zh: "第 {page} 页将转为图片，原有文字将不能再选中或搜索。",
		en: "Page {page} will become an image. Existing text will no longer be selectable or searchable.",
	},
	"pdfEditor.REDACTION_UNAVAILABLE": {
		zh: "服务器暂时无法渲染安全涂抹页面，请稍后重试。",
		en: "The server cannot render redacted pages right now. Try again later.",
	},
	"pdfEditor.REDACTION_SHARED_CONTENT": {
		zh: "这一页的部分内容在其他页也有使用，无法单独彻底删除。请同时涂抹那些页面，或先用『整理页面』删掉它们",
		en: "Other pages use some of this content. Redact those pages too, or remove them with Organize pages first.",
	},
	"pdfEditor.relatedPages": {
		zh: "相关页码：{pages}",
		en: "Related pages: {pages}",
	},
	"pdfEditor.PAGE_PLAN_INVALID": {
		zh: "页面整理方案无效，请检查来源文件、页数和设置。",
		en: "Invalid page plan. Check the source files, pages and settings.",
	},
	"pdfPlan.organize": { zh: "整理页面", en: "Organize pages" },
	"pdfPlan.split": { zh: "拆分", en: "Split" },
	"pdfPlan.merge": { zh: "合并", en: "Merge" },
	"pdfPlan.selectFile": {
		zh: "选择文件「{name}」",
		en: "Select file “{name}”",
	},
	"pdfPlan.select": { zh: "选择文件", en: "Select files" },
	"pdfPlan.sourceLimit": {
		zh: "最多可合并 {count} 个文件。",
		en: "Merge up to {count} files.",
	},
	"pdfPlan.summary": {
		zh: "共 {total} 页，已选 {count} 页",
		en: "{count} of {total} pages selected",
	},
	"pdfPlan.source": { zh: "{name} · 第 {page} 页", en: "{name} · Page {page}" },
	"pdfPlan.blank": { zh: "空白页", en: "Blank page" },
	"pdfPlan.selected": { zh: "已选", en: "Selected" },
	"pdfPlan.up": { zh: "上移", en: "Move up" },
	"pdfPlan.down": { zh: "下移", en: "Move down" },
	"pdfPlan.left": { zh: "左转", en: "Rotate left" },
	"pdfPlan.right": { zh: "右转", en: "Rotate right" },
	"pdfPlan.portrait": {
		zh: "插入 A4 竖向空白页",
		en: "Insert A4 portrait page",
	},
	"pdfPlan.landscape": {
		zh: "插入 A4 横向空白页",
		en: "Insert A4 landscape page",
	},
	"pdfPlan.watermark": { zh: "文字水印", en: "Text watermark" },
	"pdfPlan.numbers": { zh: "页码", en: "Page numbers" },
	"pdfPlan.angle": { zh: "角度（°）", en: "Angle (°)" },
	"pdfPlan.startAt": { zh: "起始页码", en: "Starting number" },
	"pdfPlan.format": { zh: "页码格式", en: "Number format" },
	"pdfPlan.position": { zh: "页码位置", en: "Number position" },
	"pdfPlan.bottom-center": { zh: "底部居中", en: "Bottom center" },
	"pdfPlan.bottom-right": { zh: "右下角", en: "Bottom right" },
	"pdfPlan.top-right": { zh: "右上角", en: "Top right" },
	"pdfPlan.chineseNumber": {
		zh: "第 {n} 页 / 共 {total} 页",
		en: "第 {n} 页 / 共 {total} 页",
	},
	"pdfPlan.text": { zh: "水印文字", en: "Watermark text" },
	"pdfPlan.name": {
		zh: "输出文件名（选填）",
		en: "Output file name (optional)",
	},
	"pdfPlan.every": { zh: "每 N 页一份", en: "Every N pages" },
	"pdfPlan.custom": { zh: "自定义范围", en: "Custom ranges" },
	"pdfPlan.interval": { zh: "每份页数", en: "Pages per file" },
	"pdfPlan.ranges": {
		zh: "页码范围（例如 1-3, 4-6）",
		en: "Page ranges (e.g. 1-3, 4-6)",
	},
	"pdfPlan.preview": {
		zh: "将生成 {count} 个文件",
		en: "Will create {count} files",
	},
	"pdfPlan.part": {
		zh: "文件 {part} · 第 {start} 至 {end} 页",
		en: "File {part} · Pages {start}–{end}",
	},
	"pdfPlan.invalidInterval": {
		zh: "每份页数必须是正整数。",
		en: "Enter a positive whole number of pages.",
	},
	"pdfPlan.invalidRange": {
		zh: "请输入有效页码范围，用逗号分隔，例如 1-3, 4-6。",
		en: "Enter comma-separated page numbers or ranges, e.g. 1-3, 4-6.",
	},
	"pdfPlan.outOfBounds": {
		zh: "页码超出来源文件的范围。",
		en: "A page is outside the source document.",
	},
	"pdfPlan.reversed": {
		zh: "范围的结束页不能小于起始页。",
		en: "The end page must follow the start page.",
	},
	"pdfPlan.tooMany": {
		zh: "一次最多可拆分为 {count} 个文件。",
		en: "Split into up to {count} files at a time.",
	},
	"pdfPlan.splitSaved": {
		zh: "已生成 {count} 个拆分文件。",
		en: "Created {count} files.",
	},
	"pdfPlan.editPages": { zh: "页面操作", en: "Page actions" },
	"pdfPlan.settings": { zh: "输出设置", en: "Output settings" },
	"pdfPlan.deleteAll": {
		zh: "请插入空白页或撤销删除后再保存。",
		en: "Insert a blank page or undo the deletion before saving.",
	},
	"pdfPlan.pageLimit": {
		zh: "输出不能超过 {count} 页，请删除部分页面。",
		en: "Remove pages to stay within the {count}-page output limit.",
	},
	"pdfPlan.instructions": {
		zh: "点击缩略图可多选，拖动可排序。方向键移动焦点，空格选择，Delete 删除。",
		en: "Click thumbnails to select pages and drag to reorder. Use arrows to focus, Space to select and Delete to remove.",
	},
} as const;
