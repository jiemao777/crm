export const pdfToolsPhase4Messages = {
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
	"pdfEditor.pendingRemoval": { zh: "将删除", en: "Marked for removal" },
	"pdfEditor.useUploadedSignature": {
		zh: "使用上传的签名",
		en: "Use uploaded signature",
	},
	"pdfEditor.removeImage": { zh: "删除图片", en: "Remove image" },
	"pdfEditor.pickImage": {
		zh: "点击图片框，标记要删除的原图。",
		en: "Select an original image to mark it for removal.",
	},
	"pdfEditor.imageNumber": { zh: "图片 {n}", en: "Image {n}" },
	"pdfEditor.marked": { zh: "将删除 · 撤销", en: "Marked for removal · Undo" },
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
	"pdfEditor.staleImage": {
		zh: "撤销失效的删除标记",
		en: "Undo outdated removal mark",
	},
} as const;
