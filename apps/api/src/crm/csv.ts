function csvCell(value: string) {
	const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
	return `"${safe.replaceAll('"', '""')}"`;
}

export function csvRows(records: readonly (readonly string[])[]) {
	return `\uFEFF${records.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
