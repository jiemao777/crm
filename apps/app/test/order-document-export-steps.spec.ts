import { expect, test } from "bun:test";
import {
	orderedOrderDocumentExportSteps,
	updateOrderDocumentExportSteps,
} from "../lib/order-document-export-steps";

test("export draft steps preserve edits and printing before a new structural operation and survive JSON recovery", () => {
	const draft = {
		requestId: "fixture",
		templateId: "template",
		edits: [{ sheet: "PI", address: "A1", value: "saved" }],
		printSettings: [{ sheet: "PI", header: "saved header" }],
	};
	const next = updateOrderDocumentExportSteps(draft, {
		kind: "STRUCTURE",
		operations: [
			{ sheet: "PI", axis: "ROW", action: "INSERT", position: 1, count: 2 },
		],
	});
	expect(next.requestId).toBe("fixture");
	expect(next.edits).toBeUndefined();
	expect(next.printSettings).toBeUndefined();
	expect(next.exportSteps?.map((step) => step.kind)).toEqual([
		"CELLS",
		"PRINT",
		"STRUCTURE",
	]);
	expect(next.exportSteps?.[0]).toMatchObject({ edits: draft.edits });
	expect(
		orderedOrderDocumentExportSteps(JSON.parse(JSON.stringify(next))),
	).toEqual(next.exportSteps ?? []);
	const undone = updateOrderDocumentExportSteps(next, null);
	expect(undone.exportSteps?.map((step) => step.kind)).toEqual([
		"CELLS",
		"PRINT",
	]);
	expect(draft.edits[0]?.value).toBe("saved");
});
