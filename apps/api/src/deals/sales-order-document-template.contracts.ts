import { z } from "zod";
import { salesOrderDocumentCellEdits } from "./sales-order-document-cell-edits.contracts";
import { salesOrderDocumentExportSteps } from "./sales-order-document-export-steps.contracts";
import { salesOrderDocumentPrintSettings } from "./sales-order-document-print.contracts";
import { salesOrderDocumentStructureOperations } from "./sales-order-document-structure.contracts";
export const salesOrderDocumentKind = z.enum(["PI", "CI", "PL", "CONTRACT"]);

export const salesOrderDocumentField = z.enum([
	"document.number",
	"order.number",
	"order.status",
	"order.currency",
	"order.totalAmount",
	"order.sampleFeeApplied",
	"order.outstandingAmount",
	"order.incoterm",
	"order.paymentTerms",
	"order.notes",
	"order.createdAt",
	"order.shipDate",
	"order.deliveryDate",
	"order.packingRequirements",
	"order.deliveryTerms",
	"order.portOfLoading",
	"order.portOfDischarge",
	"customer.name",
	"customer.domain",
	"customer.country",
	"customer.city",
	"customer.address",
	"fundAccount.name",
	"fundAccount.holder",
	"fundAccount.bank",
	"fundAccount.number",
	"fundAccount.address",
	"fundAccount.moreInformation",
	"seller.name",
	"shipment.number",
	"shipment.date",
	"shipment.etd",
	"shipment.eta",
	"shipment.portOfLoading",
	"shipment.portOfDischarge",
	"shipment.vessel",
	"shipment.voyage",
	"shipment.containerNo",
	"shipment.billOfLadingNo",
]);
export const salesOrderDocumentItemField = z.enum([
	"sku",
	"description",
	"quantity",
	"unitPrice",
	"totalPrice",
	"unit",
	"cartonCount",
	"netWeight",
	"grossWeight",
	"volume",
]);
const cellAddress = z.string().regex(/^[A-Z]{1,3}[1-9][0-9]{0,6}$/);
const columnAddress = z.string().regex(/^[A-Z]{1,3}$/);

export const salesOrderDocumentBindings = z
	.object({
		sheet: z.string().min(1).max(31),
		cells: z.record(cellAddress, salesOrderDocumentField),
		items: z
			.object({
				startRow: z.number().int().min(1).max(1048576),
				capacity: z.number().int().min(1).max(1000),
				columns: z.record(columnAddress, salesOrderDocumentItemField),
			})
			.strict()
			.optional(),
	})
	.strict()
	.superRefine((value, context) => {
		if (Object.keys(value.cells).length > 200)
			context.addIssue({
				code: "custom",
				message: "Too many template field bindings",
			});
		if (
			value.items &&
			(value.items.startRow + value.items.capacity - 1 > 1048576 ||
				!Object.keys(value.items.columns).length)
		)
			context.addIssue({
				code: "custom",
				message: "Invalid template item region",
			});
	});

const salesOrderDocumentTemplateSaveFields = z
	.object({
		requestId: z.uuidv4().toLowerCase(),
		templateId: z.string().min(1).max(100).nullable().default(null),
		expectedVersion: z.number().int().nonnegative().default(0),
		name: z.string().trim().min(1).max(200),
		kind: salesOrderDocumentKind.default("PI"),
		filename: z
			.string()
			.trim()
			.min(1)
			.max(255)
			.regex(/^[^/\\]+\.xlsx$/i)
			.refine((value) =>
				[...value].every((character) => character.charCodeAt(0) >= 32),
			),
		bindings: salesOrderDocumentBindings,
	})
	.strict();

function supportsSampleFeeBindings(
	value: Pick<
		z.infer<typeof salesOrderDocumentTemplateSaveFields>,
		"kind" | "bindings"
	>,
) {
	return (
		value.kind === "PI" ||
		!Object.values(value.bindings.cells).some(
			(field) =>
				field === "order.sampleFeeApplied" ||
				field === "order.outstandingAmount",
		)
	);
}

export const salesOrderDocumentTemplateSaveMetadata =
	salesOrderDocumentTemplateSaveFields
		.omit({ filename: true })
		.refine(
			supportsSampleFeeBindings,
			"只有 PI 模板可绑定样品费抵扣与剩余应付",
		);

export const salesOrderDocumentTemplateSaveInput =
	salesOrderDocumentTemplateSaveFields
		.refine(supportsSampleFeeBindings, "只有 PI 模板可绑定样品费抵扣与剩余应付")
		.refine(
			(value) =>
				value.templateId === null
					? value.expectedVersion === 0
					: value.expectedVersion > 0,
			"Invalid template revision",
		)
		.refine(
			(value) =>
				value.kind === "PI" ||
				Object.values(value.bindings.cells).filter(
					(field) => field === "document.number",
				).length === 1,
			"Numbered templates require one document number binding",
		);

export const salesOrderDocumentGenerateInput = z
	.object({
		requestId: z.uuidv4().toLowerCase(),
		companyId: z.string().min(1).max(100),
		orderId: z.string().min(1).max(100),
		shipmentId: z.string().min(1).max(100).optional(),
		templateId: z.string().min(1).max(100),
		templateVersion: z.number().int().positive(),
		folderId: z.string().min(1).max(100).nullable().default(null),
		format: z.enum(["XLSX", "PDF"]).default("XLSX"),
		edits: salesOrderDocumentCellEdits.optional(),
		structureOperations: salesOrderDocumentStructureOperations.optional(),
		exportSteps: salesOrderDocumentExportSteps.optional(),
		printSettings: salesOrderDocumentPrintSettings.optional(),
		expectedSnapshotSha256: z
			.string()
			.regex(/^[0-9a-f]{64}$/)
			.optional(),
	})
	.strict();

export const salesOrderDocumentPreviewInput =
	salesOrderDocumentGenerateInput.omit({ requestId: true, folderId: true });

export const salesOrderDocumentTemplateDeleteInput = z
	.object({
		templateId: z.string().min(1).max(100),
		expectedVersion: z.number().int().positive(),
	})
	.strict();
