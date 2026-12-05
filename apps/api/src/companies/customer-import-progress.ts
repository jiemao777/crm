export function customerImportProgress(counts: {
	pending: number;
	imported: number;
	failed: number;
}) {
	const status =
		counts.pending > 0
			? "READY"
			: counts.failed > 0
				? counts.imported > 0
					? "PARTIAL"
					: "FAILED"
				: "COMPLETED";
	return {
		...counts,
		total: counts.pending + counts.imported + counts.failed,
		status,
	} as const;
}
