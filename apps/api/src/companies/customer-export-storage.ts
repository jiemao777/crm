import { resolve } from "node:path";
import { Readable } from "node:stream";
import {
	readVerifiedCustomerDocument,
	writeCustomerDocumentStream,
} from "./customer-document-storage";

export const customerExportMaximumBytes = 256 * 1024 * 1024;

export function customerExportStorageRoot(): string | null {
	const configured = process.env.CUSTOMER_EXPORT_STORAGE_DIR?.trim();
	return configured ? resolve(configured) : null;
}

export function customerExportQueueEnabled() {
	return (
		process.env.CUSTOMER_EXPORT_QUEUE_ENABLED?.trim().toLowerCase() !== "false"
	);
}

export function customerExportCapabilities() {
	const storageConfigured = customerExportStorageRoot() !== null;
	return {
		storageConfigured,
		processingEnabled: storageConfigured && customerExportQueueEnabled(),
	};
}

export async function* customerExportCsvChunks(
	batches: AsyncIterable<{ csv: string; count: number }>,
	expectedTotal: number,
) {
	if (
		!Number.isSafeInteger(expectedTotal) ||
		expectedTotal < 1 ||
		expectedTotal > 100000
	)
		throw new Error("Invalid export record count");
	let header: string | null = null;
	let total = 0;
	for await (const batch of batches) {
		if (
			!Number.isSafeInteger(batch.count) ||
			batch.count < 1 ||
			batch.count > 1000 ||
			batch.count > expectedTotal - total
		)
			throw new Error("Invalid export batch count");
		const boundary = batch.csv.indexOf("\r\n");
		if (
			!batch.csv.startsWith("\uFEFF") ||
			boundary < 1 ||
			!batch.csv.endsWith("\r\n")
		)
			throw new Error("Invalid export CSV batch");
		const currentHeader = batch.csv.slice(0, boundary);
		if (header !== null && header !== currentHeader)
			throw new Error("Export batch columns changed");
		const bytes = Buffer.from(
			header === null ? batch.csv : batch.csv.slice(boundary + 2),
			"utf8",
		);
		if (bytes.length === 0) throw new Error("Empty export batch");
		header = currentHeader;
		total += batch.count;
		yield bytes;
	}
	if (total !== expectedTotal) throw new Error("Export snapshot count changed");
}

export function writeCustomerExport(
	root: string,
	batches: AsyncIterable<{ csv: string; count: number }>,
	expectedTotal: number,
	signal?: AbortSignal,
) {
	return writeCustomerDocumentStream(
		root,
		Readable.from(customerExportCsvChunks(batches, expectedTotal)),
		customerExportMaximumBytes,
		signal,
	);
}

export function readCustomerExport(
	root: string,
	key: string,
	expected: { byteSize: bigint; sha256: string },
) {
	return readVerifiedCustomerDocument(
		root,
		key,
		expected,
		customerExportMaximumBytes,
	);
}
