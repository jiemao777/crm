import { z } from "zod";
import { orderDocumentPrintSettings } from "@/components/crm/order-document-print-settings";
import { orderDocumentCellEdit } from "@/components/crm/order-document-template-cell-editor";
import { orderDocumentStructureOperation } from "./order-document-structure-draft";

export const orderDocumentExportSteps = z
	.array(
		z.discriminatedUnion("kind", [
			z
				.object({
					kind: z.literal("STRUCTURE"),
					operations: z.array(orderDocumentStructureOperation).min(1).max(100),
				})
				.strict(),
			z
				.object({
					kind: z.literal("CELLS"),
					edits: z.array(orderDocumentCellEdit).min(1).max(200),
				})
				.strict(),
			z
				.object({
					kind: z.literal("PRINT"),
					settings: orderDocumentPrintSettings,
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

export type OrderDocumentExportStep = z.infer<
	typeof orderDocumentExportSteps
>[number];
type Draft = {
	structureOperations?: z.infer<typeof orderDocumentStructureOperation>[];
	edits?: z.infer<typeof orderDocumentCellEdit>[];
	printSettings?: z.infer<typeof orderDocumentPrintSettings>;
	exportSteps?: OrderDocumentExportStep[];
};

export function orderedOrderDocumentExportSteps(
	draft: Draft,
): OrderDocumentExportStep[] {
	return [
		...(draft.structureOperations?.length
			? [{ kind: "STRUCTURE" as const, operations: draft.structureOperations }]
			: []),
		...(draft.exportSteps ?? []),
		...(draft.edits?.length
			? [{ kind: "CELLS" as const, edits: draft.edits }]
			: []),
		...(draft.printSettings?.length
			? [{ kind: "PRINT" as const, settings: draft.printSettings }]
			: []),
	];
}

export function updateOrderDocumentExportSteps<T extends Draft>(
	draft: T,
	step: OrderDocumentExportStep | null,
): Omit<T, keyof Draft> & Draft {
	const steps = orderedOrderDocumentExportSteps(draft);
	if (step) steps.push(step);
	else steps.pop();
	return {
		...draft,
		structureOperations: undefined,
		edits: undefined,
		printSettings: undefined,
		exportSteps: steps.length
			? orderDocumentExportSteps.parse(steps)
			: undefined,
	};
}
