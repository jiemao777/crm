export function importHistoryCursor(job: { id: string; createdAt: Date }) {
	return `${job.createdAt.toISOString()}|${job.id}`;
}

export function parseImportHistoryCursor(value: string) {
	const [stamp, id, extra] = value.split("|");
	if (!stamp || !id || extra !== undefined || id.length > 100 || /\s/.test(id))
		return undefined;
	const createdAt = new Date(stamp);
	if (
		!Number.isFinite(createdAt.getTime()) ||
		createdAt.toISOString() !== stamp
	)
		return undefined;
	return { id, createdAt };
}
