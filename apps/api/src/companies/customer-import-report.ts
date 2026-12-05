import { csvRows } from "../crm/csv";

export function customerImportErrorCsv(
	headers: string[],
	rows: { recordNumber: number; rawValues: string[]; errors: string[] }[],
) {
	const occupied = new Set(headers.map((header) => header.toLowerCase()));
	const unique = (base: string) => {
		let label = base;
		let suffix = 1;
		while (occupied.has(label.toLowerCase())) label = `${base} (${++suffix})`;
		occupied.add(label.toLowerCase());
		return label;
	};
	const width = rows.reduce(
		(max, row) => Math.max(max, row.rawValues.length),
		headers.length,
	);
	const columns = [
		...headers,
		...Array.from({ length: width - headers.length }, (_, index) =>
			unique(`Extra column ${headers.length + index + 1}`),
		),
	];
	const records = [
		[unique("Record"), ...columns, unique("Errors")],
		...rows.map((row) => [
			String(row.recordNumber),
			...columns.map((_, index) => row.rawValues[index] ?? ""),
			row.errors.join("; "),
		]),
	];
	return csvRows(records);
}
