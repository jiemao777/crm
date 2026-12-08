export const pdfOcrMessages = {
	"pdfOcr.viewStatus": { zh: "查看识别进度", en: "View OCR progress" },
	"pdfOcr.title": { zh: "文字识别", en: "Recognize text" },
	"pdfOcr.hint": {
		zh: "为《{name}》生成可搜索、可复制的新 PDF。每次最多识别 {max} 页。",
		en: "Create a searchable PDF from {name}. Select up to {max} pages.",
	},
	"pdfOcr.start": { zh: "起始页", en: "First page" },
	"pdfOcr.end": { zh: "结束页", en: "Last page" },
	"pdfOcr.force": {
		zh: "重新识别已有文字的页面",
		en: "Also recognize pages with existing text",
	},
	"pdfOcr.submit": { zh: "开始识别", en: "Start OCR" },
	"pdfOcr.cancel": { zh: "取消识别", en: "Cancel OCR" },
	"pdfOcr.queued": { zh: "排队中", en: "Queued" },
	"pdfOcr.processing": {
		zh: "正在识别第 {current} 页，共 {total} 页",
		en: "Processing page {current} of {total}",
	},
	"pdfOcr.completed": {
		zh: "识别完成，新 PDF 已保存到我的文件。",
		en: "OCR complete. The new PDF is in My files.",
	},
	"pdfOcr.cancelled": { zh: "文字识别已取消。", en: "OCR cancelled." },
	"pdfOcr.failed": { zh: "识别失败：{reason}", en: "OCR failed: {reason}" },
	"pdfEditor.OCR_UNAVAILABLE": {
		zh: "文字识别服务尚未启用或暂时不可用。",
		en: "OCR is unavailable.",
	},
	"pdfEditor.OCR_FAILED": {
		zh: "未能完成文字识别，请稍后重试。",
		en: "OCR could not finish. Try again later.",
	},
	"pdfEditor.OCR_PAGE_LIMIT": {
		zh: "页码范围无效或超过单次识别上限，请缩小范围。",
		en: "Invalid page range or too many pages.",
	},
	"pdfEditor.OCR_TIMEOUT": {
		zh: "单页识别超时，请缩小范围后重试。",
		en: "Page recognition timed out.",
	},
	"pdfEditor.OCR_INVALID_RESULT": {
		zh: "模型返回的文字或坐标无效，请重试。",
		en: "The model returned invalid text or coordinates.",
	},
} as const;
