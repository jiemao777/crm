export function customerHistoryTime(value: string | Date, now = new Date()) {
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) return "—";
	const pad = (part: number) => String(part).padStart(2, "0");
	const year =
		date.getFullYear() === now.getFullYear() ? "" : `${date.getFullYear()}-`;
	return `${year}${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
