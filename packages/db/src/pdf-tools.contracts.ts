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

export const pdfEditText = z.object({
	...box,
	kind: z.literal("text"),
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

export const pdfEditElement = z.discriminatedUnion("kind", [
	pdfEditText,
	pdfEditMark,
	pdfEditImage,
	pdfEditWhiteout,
	pdfEditHighlight,
	pdfEditRectangle,
	pdfEditLine,
]);

export const pdfEditDocument = z.object({
	version: z.literal(PDF_EDIT_SCHEMA_VERSION),
	elements: z.array(pdfEditElement).min(1).max(PDF_EDIT_MAX_ELEMENTS),
});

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

export const pdfToolSendInput = z.object({
	kind: pdfToolAttachmentKind,
	documentId: fileId,
});

export const pdfToolSaveEditsInput = z.object({
	fileId,
	baseSha256: sha256,
	edits: pdfEditDocument,
	acknowledgeSignatureLoss: z.boolean().default(false),
});

export const pdfToolRenameInput = z.object({
	fileId,
	name: z.string().trim().min(1).max(200),
});

export const pdfToolFileInput = z.object({ fileId });

export const pdfToolListInput = z.object({
	cursor: z.string().max(200).optional(),
	limit: z.number().int().min(1).max(100).default(50),
});

export const PDF_TOOL_ERROR_CODES = [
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
] as const;
export type PdfToolErrorCode = (typeof PDF_TOOL_ERROR_CODES)[number];
