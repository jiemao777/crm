import { z } from "zod";
import { salesOrderDocumentCellEdits } from "./sales-order-document-cell-edits.contracts";
import { salesOrderDocumentPrintSettings } from "./sales-order-document-print.contracts";
import { salesOrderDocumentStructureOperations } from "./sales-order-document-structure.contracts";

export const salesOrderDocumentExportSteps = z
	.array(
		z.discriminatedUnion("kind", [
			z
				.object({
					kind: z.literal("STRUCTURE"),
					operations: salesOrderDocumentStructureOperations,
				})
				.strict(),
			z
				.object({
					kind: z.literal("CELLS"),
					edits: salesOrderDocumentCellEdits,
				})
				.strict(),
			z
				.object({
					kind: z.literal("PRINT"),
					settings: salesOrderDocumentPrintSettings,
				})
				.strict(),
		]),
	)
	.min(1)
	.max(100)
	.superRefine((steps, context) => {
		let operations = 0;
		let edits = 0;
		let settings = 0;
		for (const step of steps) {
			if (step.kind === "STRUCTURE") operations += step.operations.length;
			if (step.kind === "CELLS") edits += step.edits.length;
			if (step.kind === "PRINT") settings += step.settings.length;
		}
		if (operations > 100 || edits > 200 || settings > 100)
			context.addIssue({ code: "custom", message: "导出编辑步骤超出数量限制" });
	});
