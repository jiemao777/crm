import { applySalesOrderDocumentPrintSettings } from "./sales-order-document-print";
import { restructureSalesOrderDocumentTemplate } from "./sales-order-document-structure";
import type { salesOrderDocumentGenerateInput } from "./sales-order-document-template.contracts";
import { editSalesOrderDocumentTemplate } from "./sales-order-document-template-edit";
import { renderSalesOrderDocumentXlsx } from "./sales-order-document-xlsx";

export async function renderSalesOrderDocumentExport(
	bytes: Buffer,
	bindings: unknown,
	snapshot: Parameters<typeof renderSalesOrderDocumentXlsx>[2],
	input: Pick<
		ReturnType<typeof salesOrderDocumentGenerateInput.parse>,
		"edits" | "printSettings" | "structureOperations" | "exportSteps"
	>,
) {
	const rendered = await renderSalesOrderDocumentXlsx(
		bytes,
		bindings,
		snapshot,
	);
	return applySalesOrderDocumentExportSteps(rendered, bindings, input);
}

export async function applySalesOrderDocumentExportSteps(
	rendered: Buffer,
	bindings: unknown,
	input: Pick<
		ReturnType<typeof salesOrderDocumentGenerateInput.parse>,
		"edits" | "printSettings" | "structureOperations" | "exportSteps"
	>,
) {
	const structured = input.structureOperations
		? await restructureSalesOrderDocumentTemplate(
				rendered,
				bindings,
				input.structureOperations,
			)
		: { content: rendered, bindings };
	let content = structured.content;
	let currentBindings = structured.bindings;
	for (const step of input.exportSteps ?? []) {
		if (step.kind === "STRUCTURE") {
			const result = await restructureSalesOrderDocumentTemplate(
				content,
				currentBindings,
				step.operations,
			);
			content = result.content;
			currentBindings = result.bindings;
		} else if (step.kind === "CELLS") {
			content = await editSalesOrderDocumentTemplate(
				content,
				currentBindings,
				step.edits,
			);
		} else {
			content = await applySalesOrderDocumentPrintSettings(
				content,
				currentBindings,
				step.settings,
			);
		}
	}
	if (input.edits)
		content = await editSalesOrderDocumentTemplate(
			content,
			currentBindings,
			input.edits,
		);
	if (input.printSettings)
		content = await applySalesOrderDocumentPrintSettings(
			content,
			currentBindings,
			input.printSettings,
		);
	return content;
}
