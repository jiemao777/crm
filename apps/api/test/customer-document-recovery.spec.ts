import { expect, test } from "bun:test";
import { CustomerDocumentRecoveryService } from "../src/companies/customer-document-recovery.service";
import type { CustomerDocumentsService } from "../src/companies/customer-documents.service";

test("document recovery serializes batches, advances its cursor and stops new work on shutdown", async () => {
	const calls: (string | undefined)[] = [];
	let release!: () => void;
	const gate = new Promise<void>((resolve) => {
		release = resolve;
	});
	const documents = {
		recoverPendingDeletions: async (cursor?: string) => {
			calls.push(cursor);
			if (calls.length === 1) await gate;
			return {
				available: true,
				deleted: [],
				failed: [],
				nextCursor: calls.length === 1 ? "last-id" : null,
			};
		},
	} as unknown as CustomerDocumentsService;
	const service = new CustomerDocumentRecoveryService(documents);
	const first = service.tick();
	await service.tick();
	expect(calls).toEqual([undefined]);
	release();
	await first;
	await service.tick();
	expect(calls).toEqual([undefined, "last-id"]);
	await service.onApplicationShutdown();
	await service.tick();
	expect(calls).toHaveLength(2);
});
