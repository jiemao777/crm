export const pdfToolsPhase4Messages = {
	"pdfEditor.selectionCount": {
		zh: "已选 {count} 个对象。",
		en: "{count} objects selected.",
	},
	"pdfEditor.moveHint": {
		zh: "拖动原图可移动，拖动右下角可缩放。",
		en: "Drag to move or use the bottom-right handle to resize.",
	},
	"pdfEditor.OCR_BUSY": {
		zh: "此文件已有文字识别任务，请稍后重试。",
		en: "There is already a recognition task for this file.",
	},
	"pdfEditor.prefill": {
		zh: "识别本页并预填",
		en: "Recognize page to prefill",
	},
	"pdfEditor.useRecognition": { zh: "填入识别文字", en: "Use recognized text" },
	"pdfEditor.noRecognition": {
		zh: "此区域没有识别到文字，可手动输入。",
		en: "No text recognized here. Enter text manually.",
	},
	"pdfEditor.originalImage": { zh: "原图", en: "Original image" },
	"pdfEditor.originalText": { zh: "原文字", en: "Original text" },
	"pdfEditor.scanLine": { zh: "文字行", en: "Text line" },
	"pdfEditor.scanStamp": { zh: "印章", en: "Stamp" },
	"pdfEditor.scanGraphic": { zh: "图形", en: "Graphic" },
	"pdfEditor.overlay": { zh: "叠加元素", en: "Overlay" },
	"pdfEditor.resizeImage": { zh: "缩放原图", en: "Resize image" },
	"pdfEditor.batchImages": {
		zh: "其他 {count} 页同一位置也有相同图片，是否一起删除？",
		en: "The same image appears in the same position on {count} other pages. Remove these too?",
	},
	"pdfEditor.onlySelection": { zh: "仅删除所选", en: "Remove selected only" },
	"pdfEditor.removeAll": { zh: "全部删除", en: "Remove all" },
	"pdfEditor.editBlock": { zh: "修改文字", en: "Edit text" },
	"pdfEditor.fallback": {
		zh: "这段文字与其他绘制指令关联。删除时会安全涂抹所选区域，本页原有文字将转为图片。",
		en: "Removing this text requires redacting the region and rasterizing the page.",
	},
	"pdfEditor.OBJECT_CHANGED": {
		zh: "对象已变化，请重新打开文件后选择。",
		en: "Reopen the file and select the object again.",
	},
	"pdfEditor.OBJECT_LIMIT": {
		zh: "页面超过对象分析上限。",
		en: "Page exceeds the object analysis limit.",
	},
	"pdfEditor.removeText": { zh: "删除原文字", en: "Remove original text" },
	"pdfEditor.moveImage": { zh: "调整原图", en: "Transform original image" },
	"pdfEditor.eraseRegion": { zh: "擦除扫描文字", en: "Erase scanned text" },
	"pdfEditor.seal": { zh: "公司印章", en: "Company seal" },
	"pdfEditor.SEAL_LIMIT": {
		zh: "工作区印章数量已达上限，请先删除不用的印章。",
		en: "The workspace seal library is full.",
	},
	"pdfEditor.SEAL_FORBIDDEN": {
		zh: "你没有此项印章权限，请联系工作区管理员。",
		en: "Ask your workspace administrator for seal access.",
	},
	"pdfEditor.SEAL_NOT_FOUND": {
		zh: "印章已删除或不存在，请移除后重新选择。",
		en: "This seal is unavailable. Remove it and select another.",
	},
	"pdfEditor.deletedCount": { zh: "已删除 {count} 项", en: "{count} removed" },
	"pdfEditor.restoreItem": { zh: "恢复", en: "Restore" },
	"pdfEditor.removedImageHere": {
		zh: "此处的图片已删除",
		en: "The image here was removed",
	},
	"pdfEditor.removedTextHere": {
		zh: "此处的文字已删除",
		en: "The text here was removed",
	},
	"pdfEditor.previewLoading": {
		zh: "正在更新删除预览…",
		en: "Updating removal preview…",
	},
	"pdfEditor.previewUnavailable": {
		zh: "预览暂不可用，保存后生效",
		en: "Preview unavailable. Changes will apply when saved.",
	},
	"pdfEditor.useUploadedSignature": {
		zh: "使用上传的签名",
		en: "Use uploaded signature",
	},
	"pdfEditor.removeImage": { zh: "删除图片", en: "Remove image" },
	"pdfEditor.pickImage": {
		zh: "点击图片框可删除原图。",
		en: "Select an original image to remove it.",
	},
	"pdfEditor.imageNumber": { zh: "图片 {n}", en: "Image {n}" },
	"pdfEditor.shared": {
		zh: "这张图片在其他地方也有使用，无法单独删除，可以改用『安全涂抹』",
		en: "This image is used elsewhere. Use Redact to remove this area.",
	},
	"pdfEditor.inline": {
		zh: "暂不支持单独删除这张行内图片，可以改用『安全涂抹』",
		en: "This inline image cannot be removed separately. Use Redact instead.",
	},
	"pdfEditor.unavailable": {
		zh: "不可单独删除",
		en: "Cannot remove separately",
	},
	"pdfEditor.scan": {
		zh: "这是整页扫描图，删除会清空整页，建议使用『安全涂抹』",
		en: "This scan covers the page. Removing it clears the page. Consider Redact instead.",
	},
	"pdfEditor.noImages": {
		zh: "本页没有可选图片。",
		en: "There are no original images on this page.",
	},
	"pdfEditor.mySignatures": { zh: "我的签名", en: "My signatures" },
	"pdfEditor.noSignatures": {
		zh: "还没有保存的签名。",
		en: "No saved signatures yet.",
	},
	"pdfEditor.saveSignature": {
		zh: "保存为我的签名",
		en: "Save to my signatures",
	},
	"pdfEditor.signatureName": { zh: "签名名称", en: "Signature name" },
	"pdfEditor.insertSignature": {
		zh: "插入签名「{name}」",
		en: "Insert signature “{name}”",
	},
	"pdfEditor.deleteSignature": {
		zh: "删除签名「{name}」",
		en: "Delete signature “{name}”",
	},
	"pdfEditor.forms": { zh: "表单", en: "Form" },
	"pdfEditor.required": { zh: "必填", en: "Required" },
	"pdfEditor.readOnly": { zh: "只读", en: "Read only" },
	"pdfEditor.unplaced": { zh: "无页面位置", en: "No page location" },
	"pdfEditor.flatten": { zh: "压平表单", en: "Flatten form" },
	"pdfEditor.flattenHint": {
		zh: "压平后表单不能再修改",
		en: "Flattened fields cannot be edited again.",
	},
	"pdfEditor.missing": {
		zh: "以下必填字段尚未填写：{names}。仍要保存吗？",
		en: "Required fields are empty: {names}. Save anyway?",
	},
	"pdfEditor.xfa": {
		zh: "这份 PDF 使用了 XFA 动态表单，暂不支持在线填写",
		en: "This PDF uses an XFA form and cannot be filled online.",
	},
	"pdfEditor.currentField": { zh: "已选 · {name}", en: "Selected · {name}" },
	"pdfEditor.IMAGE_NOT_FOUND": {
		zh: "原图片的位置已变化，请重新选择要删除的图片。",
		en: "The original image has changed. Select the image again.",
	},
	"pdfEditor.IMAGE_SHARED_CONTENT": {
		zh: "这张图片在其他地方也有使用，无法单独删除，可以改用『安全涂抹』",
		en: "This image is used elsewhere. Use Redact instead.",
	},
	"pdfEditor.FORM_UNSUPPORTED": {
		zh: "暂不支持在线填写这份 PDF 表单。",
		en: "This PDF form cannot be filled online.",
	},
	"pdfEditor.FORM_VALUE_INVALID": {
		zh: "表单值无效，请检查字段内容和可选项。",
		en: "Invalid form value. Check the field and its options.",
	},
	"pdfEditor.SIGNATURE_LIMIT": {
		zh: "每人最多保存 10 个签名，请先删除一个已保存的签名。",
		en: "You can save up to 10 signatures. Delete a saved signature first.",
	},
	"pdfEditor.signatureSize": {
		zh: "保存的签名不能超过 512 KB，请使用较小的图片。",
		en: "Saved signatures must be 512 KB or smaller.",
	},
	"pdfEditor.email": { zh: "邮件附件", en: "Email attachment" },
	"pdfEditor.chooseOption": { zh: "请选择", en: "Select an option" },
} as const;
