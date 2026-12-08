import { expect, test } from "bun:test";
import {
	pdfEditDocument,
	PDF_TOOL_MAX_SIGNATURES,
} from "@crm/db/pdf-tools-contracts";
import {
	editorReducer,
	editorState,
	serializeEdits,
} from "../components/pdf-editor/editor-state";
import {
	changeField,
	fieldValue,
	imageRemoval,
	missingRequired,
	signatureLimitReached,
	widgetPreview,
} from "../components/pdf-editor/pdf-field-state";
import type {
	FormField,
	FormValues,
	PageImage,
} from "../components/pdf-editor/phase-four-client";

const image: PageImage = {
	imageId: "logo",
	fingerprint: null,
	x: 20,
	y: 40,
	width: 90,
	height: 30,
	coversPage: false,
	deletable: true,
};

test("删除标记按页面和绘制位置区分，支持取消、撤销和重做", () => {
	const base = editorState([]);
	const add = imageRemoval([], 1, image);
	if (add.type !== "add") throw new Error("缺少删除标记");
	const marked = editorReducer(base, add);
	expect(serializeEdits(marked.elements)?.elements[0]).toMatchObject({
		page: 1,
		kind: "removeImage",
		imageId: "logo",
		x: 20,
		y: 40,
		width: 90,
		height: 30,
	});
	expect(imageRemoval(marked.elements, 0, image).type).toBe("add");
	const remove = imageRemoval(marked.elements, 1, image);
	if (remove.type !== "remove") throw new Error("无法取消删除标记");
	const cancelled = editorReducer(marked, remove);
	expect(cancelled.elements).toEqual([]);
	const undone = editorReducer(cancelled, { type: "undo" });
	expect(undone.elements).toEqual(marked.elements);
	expect(editorReducer(undone, { type: "redo" }).elements).toEqual([]);
});

test("整页扫描图需要确认，确认也不能删除共用图片", () => {
	const scan = { ...image, coversPage: true };
	expect(imageRemoval([], 0, scan).type).toBe("confirm");
	expect(imageRemoval([], 0, scan, true).type).toBe("add");
	for (const reason of ["inline", "nested", "shared"] as const)
		expect(
			imageRemoval([], 0, { ...scan, deletable: false, reason }, true).type,
		).toBe("unavailable");
});

const field: FormField = {
	name: "备注",
	type: "text",
	required: true,
	readOnly: false,
	value: null,
	widgets: [],
	multiline: true,
	maxLength: 4,
};

test("页面控件显示当前值，清空和取消勾选时覆盖原值", () => {
	expect(widgetPreview({ ...field, value: "原值" }, {})).toBe("原值");
	expect(widgetPreview(field, { 备注: "中\n文" })).toBe("中\n文");
	expect(widgetPreview({ ...field, value: "原值" }, { 备注: "" })).toBe("");
	const check = { ...field, type: "checkbox", value: true } as const;
	expect(widgetPreview(check, {})).toBe("✓");
	expect(widgetPreview(check, { 备注: false })).toBe("");
	const radio = { ...field, type: "radio" } as const;
	expect(widgetPreview(radio, { 备注: "乙" }, "甲")).toBe("");
	expect(widgetPreview(radio, { 备注: "乙" }, "乙")).toBe("●");
	expect(widgetPreview({ ...field, type: "dropdown" }, { 备注: "乙" })).toBe(
		"乙",
	);
	expect(
		widgetPreview({ ...field, type: "list" }, { 备注: ["甲", "乙"] }),
	).toBe("甲\n乙");
	expect(widgetPreview({ ...field, type: "signature" }, {})).toBeUndefined();
});

test("仅填写表单时处理多行、长度、必填、只读、选项与再次编辑", () => {
	const fields: FormField[] = [
		field,
		...(["checkbox", "radio", "dropdown", "list"] as const).map((type) => ({
			...field,
			name: type,
			type,
			value: type === "list" ? [] : null,
			options: ["甲", "乙"],
		})),
	];
	const restored: FormValues = { 备注: "草稿" };
	expect(fieldValue(field, restored)).toBe("草稿");
	expect(missingRequired(fields, restored)).toEqual([
		"checkbox",
		"radio",
		"dropdown",
		"list",
	]);
	let values = changeField(restored, field, "中\n文说明");
	expect(values.备注).toBe("中\n文说");
	for (const f of fields.slice(1)) {
		values = changeField(
			values,
			f,
			f.type === "checkbox" ? true : f.type === "list" ? ["甲", "乙"] : "乙",
		);
	}
	expect(missingRequired(fields, values)).toEqual([]);
	expect(serializeEdits([], { formValues: values })).toEqual(
		pdfEditDocument.parse({
			version: 1,
			elements: [],
			formValues: {
				备注: "中\n文说",
				checkbox: true,
				radio: "乙",
				dropdown: "乙",
				list: ["甲", "乙"],
			},
		}),
	);
	expect(changeField(values, { ...field, readOnly: true }, "读")).toBe(values);
	for (const type of ["signature", "button"] as const)
		expect(changeField(values, { ...field, type }, "读")).toBe(values);
	expect(changeField(values, fields[2]!, "未知")).toBe(values);
	expect(changeField(values, fields[4]!, ["未知"])).toBe(values);
	expect(changeField(values, fields[1]!, "是")).toBe(values);
	expect(
		changeField({}, { ...field, type: "list", options: ["乙"] }, "乙"),
	).toEqual({ 备注: "乙" });
	expect(
		changeField({ 备注: "改动" }, { ...field, value: "原值" }, "原值"),
	).toEqual({});
	expect(serializeEdits([], { flattenForm: true })).toEqual({
		version: 1,
		elements: [],
		flattenForm: true,
	});
	expect(serializeEdits([], { flattenForm: false, formValues: {} })).toBeNull();
});

test("签名库达到契约上限仍允许使用已有签名，删除后有空位", () => {
	expect(signatureLimitReached(PDF_TOOL_MAX_SIGNATURES - 1)).toBe(false);
	expect(signatureLimitReached(PDF_TOOL_MAX_SIGNATURES)).toBe(true);
	expect(signatureLimitReached(PDF_TOOL_MAX_SIGNATURES + 1)).toBe(true);
});
