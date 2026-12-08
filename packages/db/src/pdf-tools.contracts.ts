import { z } from "zod";

export const PDF_EDIT_SCHEMA_VERSION = 1 as const;
export const PDF_EDIT_MAX_ELEMENTS = 500;
export const PDF_EDIT_MAX_TEXT_LENGTH = 2000;
export const PDF_EDIT_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const PDF_EDIT_MAX_TOTAL_IMAGE_BYTES = 8 * 1024 * 1024;

const coordinate = z.number().finite().min(-10_000).max(10_000);
const length = z.number().finite().positive().max(10_000);
const elementId = z.string().trim().min(1).max(64);
const pageIndex = z.number().int().min(0).max(9_999);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "颜色必须是 #RRGGBB 格式");
const opacity = z.number().min(0.05).max(1);
const strokeWidth = z.number().min(0.25).max(24);

const box = {
	id: elementId,
	page: pageIndex,
	x: coordinate,
	y: coordinate,
	width: length,
	height: length,
};

const textBaseline = z.object({
	x: coordinate,
	y: coordinate,
	angle: z.number().min(-180).max(180),
});
export type PdfFontFamily = "serif" | "sans";
export function pdfFontRuns(text: string) {
	return Array.from(
		text.matchAll(
			/([\u0000-\u024f\u1e00-\u1eff]+)|[^\u0000-\u024f\u1e00-\u1eff]+/gu,
		),
		([value, latin]) => ({
			text: value,
			latin: latin !== undefined,
		}),
	);
}
export const pdfEditText = z.object({
	...box,
	kind: z.literal("text"),
	baseline: textBaseline.optional(),
	replaces: elementId.optional(),
	fontFamily: z.enum(["auto", "serif", "sans"]).optional(),
	detectedFamily: z.enum(["serif", "sans"]).optional(),
	bold: z.boolean().optional(),
	letterSpacing: z.number().min(-144).max(144).optional(),
	sourceFont: z.string().min(1).max(200).optional(),
	text: z.string().min(1).max(PDF_EDIT_MAX_TEXT_LENGTH),
	fontSize: z.number().min(4).max(144),
	color,
	lineHeight: z.number().min(0.8).max(3).default(1.25),
	align: z.enum(["left", "center", "right"]).default("left"),
});

export const pdfEditMark = z.object({
	...box,
	kind: z.enum(["check", "cross"]),
	color,
	strokeWidth: strokeWidth.default(1.5),
});

export const pdfEditImage = z.object({
	...box,
	kind: z.literal("image"),
	role: z.enum(["signature", "picture"]),
	dataUrl: z
		.string()
		.max(Math.ceil((PDF_EDIT_MAX_IMAGE_BYTES * 4) / 3) + 64)
		.regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/),
});

const sealId = z.string().trim().min(1).max(100);

export const pdfEditSeal = z.strictObject({
	...box,
	kind: z.literal("seal"),
	sealId,
	rotation: z.number().min(-180).max(180).default(0),
	opacity: opacity.default(1),
});

export const pdfEditWhiteout = z.object({
	...box,
	kind: z.literal("whiteout"),
	color: color.default("#ffffff"),
});

export const pdfEditHighlight = z.object({
	...box,
	kind: z.literal("highlight"),
	color: color.default("#ffd400"),
	opacity: opacity.default(0.35),
});

export const pdfEditRectangle = z.object({
	...box,
	kind: z.literal("rectangle"),
	color,
	strokeWidth: strokeWidth.default(1.5),
});

export const pdfEditLine = z.object({
	id: elementId,
	page: pageIndex,
	kind: z.literal("line"),
	x1: coordinate,
	y1: coordinate,
	x2: coordinate,
	y2: coordinate,
	color,
	strokeWidth: strokeWidth.default(1.5),
});

export const pdfEditRedact = z.object({
	...box,
	kind: z.literal("redact"),
	color: color.default("#ffffff"),
});

export const PDF_REDACT_DPI_DEFAULT = 200;
export const PDF_REDACT_DPI_MIN = 100;
export const PDF_REDACT_DPI_MAX = 300;

export const pdfEditRemoveImage = z.object({
	...box,
	kind: z.literal("removeImage"),
	imageId: z.string().trim().min(1).max(200),
});

export const PDF_OBJECT_MAX_PAGES = 2000;
export const PDF_OBJECT_MAX_PIXELS = 12_000_000;
export type ObjectBox = Pick<
	z.infer<typeof pdfEditRemoveImage>,
	"x" | "y" | "width" | "height"
>;
export type PdfSourceObject = ObjectBox & {
	id: string;
	page: number;
	deletable: boolean;
	fontFamily?: PdfFontFamily;
	bold?: boolean;
	letterSpacing?: number;
	sourceFont?: string;
} & (
		| { kind: "image"; coversPage: boolean; fingerprint: string | null }
		| {
				kind: "text";
				blockId: string;
				text: string;
				fontSize: number;
				color: string;
				baseline: z.infer<typeof textBaseline>;
				fallback: boolean;
		  }
		| {
				kind: "scan";
				imageId: string;
				fontSize?: number;
				regionType?: "line" | "stamp" | "graphic";
				angle?: number;
				color?: string;
		  }
	);
export function isSourceEdit(
	e: PdfEditElement,
): e is Extract<
	PdfEditElement,
	{ kind: "removeImage" | "eraseRegion" | "removeText" | "moveImage" }
> {
	return (
		e.kind === "removeImage" ||
		e.kind === "eraseRegion" ||
		e.kind === "removeText" ||
		e.kind === "moveImage"
	);
}
const objectBox = z.object({
	x: coordinate,
	y: coordinate,
	width: length,
	height: length,
});
const pdfEditMoveImage = pdfEditRemoveImage.extend({
	kind: z.literal("moveImage"),
	destination: objectBox,
});
const pdfEditEraseRegion = pdfEditRemoveImage.extend({
	kind: z.literal("eraseRegion"),
});
const pdfEditRemoveText = z.object({
	...box,
	kind: z.literal("removeText"),
	blockId: elementId,
});

const pdfRemoval = z.discriminatedUnion("kind", [
	pdfEditRemoveImage,
	pdfEditRemoveText,
	pdfEditEraseRegion,
]);
export type PdfRemoval = z.infer<typeof pdfRemoval>;
export function isPdfRemoval(edit: PdfEditElement): edit is PdfRemoval {
	return isSourceEdit(edit) && edit.kind !== "moveImage";
}

export const pdfEditElement = z.discriminatedUnion("kind", [
	pdfEditText,
	pdfEditMark,
	pdfEditImage,
	pdfEditSeal,
	pdfEditWhiteout,
	pdfEditHighlight,
	pdfEditRectangle,
	pdfEditLine,
	pdfEditRedact,
	pdfEditRemoveImage,
	pdfEditMoveImage,
	pdfEditEraseRegion,
	pdfEditRemoveText,
]);

export const PDF_FORM_MAX_FIELDS = 1000;
export const PDF_FORM_MAX_VALUE_LENGTH = 4000;

export const pdfFormValue = z.union([
	z.string().max(PDF_FORM_MAX_VALUE_LENGTH),
	z.boolean(),
	z.array(z.string().max(PDF_FORM_MAX_VALUE_LENGTH)).max(200),
]);

export const pdfEditDocument = z
	.object({
		version: z.literal(PDF_EDIT_SCHEMA_VERSION),
		elements: z.array(pdfEditElement).max(PDF_EDIT_MAX_ELEMENTS).default([]),
		formValues: z
			.record(z.string().min(1).max(500), pdfFormValue)
			.refine((v) => Object.keys(v).length <= PDF_FORM_MAX_FIELDS)
			.optional(),
		flattenForm: z.boolean().default(false),
	})
	.refine(
		(d) =>
			d.elements.length > 0 ||
			Object.keys(d.formValues ?? {}).length > 0 ||
			d.flattenForm,
		"没有任何修改",
	);

export type PdfEditElement = z.infer<typeof pdfEditElement>;
export type PdfEditElementInput = z.input<typeof pdfEditElement>;
export type PdfEditDocument = z.infer<typeof pdfEditDocument>;
export type PdfEditDocumentInput = z.input<typeof pdfEditDocument>;

export const PDF_TOOL_SOURCE_KINDS = [
	"upload",
	"customerDocument",
	"supplierDocument",
	"paymentRequestDocument",
	"edit",
	"organize",
	"ocr",
	"split",
	"convert",
	"emailAttachment",
] as const;
export type PdfToolSourceKind = (typeof PDF_TOOL_SOURCE_KINDS)[number];

export const pdfToolAttachmentKind = z.enum([
	"customerDocument",
	"supplierDocument",
	"paymentRequestDocument",
]);
export type PdfToolAttachmentKind = z.infer<typeof pdfToolAttachmentKind>;

const fileId = z.string().trim().min(1).max(100);
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

export const pdfToolSendKind = z.enum([
	"customerDocument",
	"supplierDocument",
	"paymentRequestDocument",
	"emailAttachment",
]);
export type PdfToolSendKind = z.infer<typeof pdfToolSendKind>;

export const pdfToolSendInput = z.object({
	kind: pdfToolSendKind,
	documentId: fileId,
});

export const PDF_TOOL_MAX_SIGNATURES = 10;
export const PDF_TOOL_MAX_SIGNATURE_BYTES = 512 * 1024;

export const pdfToolSignatureCreateInput = z.object({
	name: z.string().trim().min(1).max(50),
	dataUrl: z
		.string()
		.max(Math.ceil((PDF_TOOL_MAX_SIGNATURE_BYTES * 4) / 3) + 64)
		.regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/),
});

export const pdfToolSignatureInput = z.object({
	signatureId: z.string().trim().min(1).max(100),
});

export const PDF_TOOL_MAX_SEALS = 20;
export const PDF_TOOL_MAX_SEAL_BYTES = 512 * 1024;
export const PDF_TOOL_MAX_SEAL_DIMENSION = 2000;
const sealName = z.string().trim().min(1).max(50);
export const pdfToolSealInput = z.object({ sealId });
export const pdfToolSealRenameInput = pdfToolSealInput.extend({
	name: sealName,
});
export const pdfToolSealCreateInput = z.object({
	name: sealName,
	dataUrl: z
		.string()
		.max(Math.ceil((PDF_TOOL_MAX_SEAL_BYTES * 4) / 3) + 64)
		.regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/),
});

export const PDF_FORM_FIELD_TYPES = [
	"text",
	"checkbox",
	"radio",
	"dropdown",
	"list",
	"button",
	"signature",
] as const;
export type PdfFormFieldType = (typeof PDF_FORM_FIELD_TYPES)[number];

export const pdfToolSaveEditsInput = z.object({
	fileId,
	baseSha256: sha256,
	edits: pdfEditDocument,
	acknowledgeSignatureLoss: z.boolean().default(false),
	redactDpi: z
		.number()
		.int()
		.min(PDF_REDACT_DPI_MIN)
		.max(PDF_REDACT_DPI_MAX)
		.default(PDF_REDACT_DPI_DEFAULT),
});

export const PDF_PAGE_PLAN_MAX_SOURCES = 20;
export const PDF_PAGE_PLAN_MAX_PAGES = 2000;
export const PDF_SPLIT_MAX_PARTS = 50;

const rotation = z.union([
	z.literal(0),
	z.literal(90),
	z.literal(180),
	z.literal(270),
]);

export const pdfPagePlanSource = z.object({
	fileId,
	sha256,
});

export const pdfPagePlanPage = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("source"),
		source: z
			.number()
			.int()
			.min(0)
			.max(PDF_PAGE_PLAN_MAX_SOURCES - 1),
		page: pageIndex,
		rotate: rotation.default(0),
	}),
	z.object({
		type: z.literal("blank"),
		width: length,
		height: length,
	}),
]);

export const pdfWatermark = z.object({
	text: z.string().trim().min(1).max(100),
	fontSize: z.number().min(8).max(200).default(48),
	color: color.default("#888888"),
	opacity: opacity.default(0.2),
	angle: z.number().min(-90).max(90).default(45),
});

export const PDF_PAGE_NUMBER_FORMATS = [
	"n",
	"n_of_total",
	"chinese_n_of_total",
] as const;

export const pdfPageNumbers = z.object({
	format: z.enum(PDF_PAGE_NUMBER_FORMATS).default("chinese_n_of_total"),
	position: z
		.enum(["bottom-center", "bottom-right", "top-right"])
		.default("bottom-center"),
	fontSize: z.number().min(6).max(36).default(10),
	startAt: z.number().int().min(1).max(100_000).default(1),
});

export const pdfToolPagePlanInput = z.object({
	sources: z.array(pdfPagePlanSource).min(1).max(PDF_PAGE_PLAN_MAX_SOURCES),
	pages: z.array(pdfPagePlanPage).min(1).max(PDF_PAGE_PLAN_MAX_PAGES),
	watermark: pdfWatermark.optional(),
	pageNumbers: pdfPageNumbers.optional(),
	name: z.string().trim().min(1).max(200).optional(),
	acknowledgeSignatureLoss: z.boolean().default(false),
});

export const pdfToolSplitInput = z.object({
	fileId,
	baseSha256: sha256,
	ranges: z
		.array(
			z.object({
				start: pageIndex,
				end: pageIndex,
			}),
		)
		.min(1)
		.max(PDF_SPLIT_MAX_PARTS),
});

export type PdfPagePlanPage = z.infer<typeof pdfPagePlanPage>;
export type PdfToolPagePlanInput = z.input<typeof pdfToolPagePlanInput>;
export type PdfToolPagePlan = z.infer<typeof pdfToolPagePlanInput>;
export type PdfToolSplitInput = z.input<typeof pdfToolSplitInput>;

export const pdfToolRenameInput = z.object({
	fileId,
	name: z.string().trim().min(1).max(200),
});

export const pdfObjectPageInput = z.object({
	fileId,
	baseSha256: sha256,
	page: pageIndex,
});
export const pdfToolFileInput = z.object({ fileId });
export const pdfScanLineInput = pdfObjectPageInput.extend({
	imageId: pdfEditRemoveImage.shape.imageId,
	box: objectBox,
});
export const pdfOcrMode = z.enum(["auto", "local", "cloud"]);
export type PdfOcrMode = z.infer<typeof pdfOcrMode>;
export const pdfRemovalPreviewInput = pdfObjectPageInput
	.extend({
		removals: z.array(pdfRemoval).min(1).max(PDF_EDIT_MAX_ELEMENTS),
	})
	.refine(({ page, removals }) => removals.every((edit) => edit.page === page));

export const PDF_OCR_KIND = "pdf-ocr";
export const PDF_OCR_MAX_PAGES = 20;
export const PDF_OCR_PAGE_TIMEOUT_MS = 60_000;
export const PDF_OCR_CONCURRENCY = 2;
export const pdfOcrInput = z.object({
	fileId,
	baseSha256: sha256,
	start: pageIndex.default(0),
	end: pageIndex.optional(),
	force: z.boolean().default(false),
	region: objectBox.optional(),
	acknowledgeSignatureLoss: z.boolean().default(false),
});
export const pdfOcrStatusInput = pdfToolFileInput.extend({
	taskId: fileId.optional(),
});
export const pdfOcrTaskInput = z.object({ taskId: fileId });
export const pdfOcrLine = z.object({
	text: z
		.string()
		.trim()
		.min(1)
		.max(1000)
		.regex(/^[^\r\n\u0000]+$/),
	x: coordinate.nonnegative(),
	y: coordinate.nonnegative(),
	width: length,
	height: length,
});
export const pdfOcrLines = z.object({ lines: z.array(pdfOcrLine).max(400) });
export const pdfOcrResult = z
	.array(pdfOcrLines.extend({ page: pageIndex }))
	.min(1)
	.max(PDF_OCR_MAX_PAGES);
export type PdfOcrRequest = z.output<typeof pdfOcrInput> & { end: number };
export type PdfOcrResult = z.infer<typeof pdfOcrResult>;

export const pdfToolListInput = z.object({
	cursor: z.string().max(200).optional(),
	limit: z.number().int().min(1).max(100).default(50),
});

export const PDF_TOOL_ERROR_CODES = [
	"OCR_UNAVAILABLE",
	"OCR_BUSY",
	"OCR_FAILED",
	"OCR_PAGE_LIMIT",
	"OCR_TIMEOUT",
	"OCR_INVALID_RESULT",
	"PDF_TOOL_DISABLED",
	"PDF_EDITING_UNAVAILABLE",
	"FILE_NOT_FOUND",
	"FILE_CHANGED",
	"NOT_A_PDF",
	"PDF_ENCRYPTED",
	"PDF_DAMAGED",
	"PDF_SIGNED",
	"PDF_TOO_LARGE",
	"TOO_MANY_PAGES",
	"ELEMENT_OUT_OF_PAGE",
	"IMAGE_INVALID",
	"SOURCE_FORBIDDEN",
	"SOURCE_GONE",
	"PAGE_PLAN_INVALID",
	"REDACTION_UNAVAILABLE",
	"REDACTION_SHARED_CONTENT",
	"OBJECT_CHANGED",
	"OBJECT_LIMIT",
	"IMAGE_NOT_FOUND",
	"IMAGE_SHARED_CONTENT",
	"FORM_UNSUPPORTED",
	"FORM_VALUE_INVALID",
	"SIGNATURE_LIMIT",
	"SEAL_LIMIT",
	"SEAL_FORBIDDEN",
	"SEAL_NOT_FOUND",
] as const;
export type PdfToolErrorCode = (typeof PDF_TOOL_ERROR_CODES)[number];
