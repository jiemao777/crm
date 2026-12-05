import { lstat, opendir, realpath } from "node:fs/promises";
import { join } from "node:path";

export async function* inspectCustomerDocumentStagingPages(
	root: string,
	now = Date.now(),
	maxEntries = 1000,
	minimumAgeMs = 24 * 60 * 60 * 1000,
	countUnreferenced?: (keys: string[]) => Promise<number>,
) {
	if (
		!Number.isSafeInteger(maxEntries) ||
		maxEntries < 1 ||
		!Number.isSafeInteger(minimumAgeMs) ||
		minimumAgeMs < 1 ||
		!Number.isFinite(now)
	)
		throw new Error("Invalid staging inspection limits");
	let canonicalRoot: string;
	try {
		canonicalRoot = await realpath(root);
	} catch (error) {
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			error.code === "ENOENT"
		) {
			yield {
				scanned: 0,
				staleCount: 0,
				unreferencedCount: 0,
				truncated: false,
			};
			return;
		}
		throw error;
	}
	let scanned = 0;
	let staleCount = 0;
	let unreferencedCount = 0;
	let completedKeys: string[] = [];
	const reconcile = async () => {
		if (!countUnreferenced || !completedKeys.length) return;
		const count = await countUnreferenced(completedKeys);
		if (
			!Number.isSafeInteger(count) ||
			count < 0 ||
			count > completedKeys.length
		)
			throw new Error("Invalid document reconciliation result");
		unreferencedCount += count;
		completedKeys = [];
	};
	for await (const entry of await opendir(canonicalRoot)) {
		if (scanned > 0 && scanned % maxEntries === 0) {
			await reconcile();
			yield { scanned, staleCount, unreferencedCount, truncated: true };
		}
		scanned++;
		if (
			!entry.isFile() ||
			!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(\.partial)?$/.test(
				entry.name,
			)
		)
			continue;
		try {
			const info = await lstat(join(canonicalRoot, entry.name));
			if (
				info.isFile() &&
				!info.isSymbolicLink() &&
				now - info.mtimeMs >= minimumAgeMs
			) {
				if (entry.name.endsWith(".partial")) staleCount++;
				else if (countUnreferenced) completedKeys.push(entry.name);
			}
		} catch (error) {
			if (
				!(
					error &&
					typeof error === "object" &&
					"code" in error &&
					error.code === "ENOENT"
				)
			)
				throw error;
		}
	}
	await reconcile();
	yield { scanned, staleCount, unreferencedCount, truncated: false };
}

export async function inspectCustomerDocumentStaging(
	root: string,
	now = Date.now(),
	maxEntries = 1000,
	minimumAgeMs = 24 * 60 * 60 * 1000,
) {
	const pages = inspectCustomerDocumentStagingPages(
		root,
		now,
		maxEntries,
		minimumAgeMs,
	);
	try {
		const page = await pages.next();
		if (page.done)
			throw new Error("Staging inspection did not return a result");
		return page.value;
	} finally {
		await pages.return();
	}
}
