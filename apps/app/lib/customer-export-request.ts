type RequestStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type ExportSelection = (
	| { ids: string[] }
	| { filters: object; expectedCount: number }
) & {
	columns: string[];
	language: "zh" | "en";
};
type PendingRequest = {
	requestId: string;
	name: string;
	expectedCount?: number;
};

async function requestKey(userId: string, selection: ExportSelection) {
	if (!userId.trim()) throw new Error("导出请求缺少当前账号");
	const fingerprintInput =
		"filters" in selection
			? {
					filters: selection.filters,
					columns: selection.columns,
					language: selection.language,
				}
			: selection;
	const bytes = new TextEncoder().encode(JSON.stringify(fingerprintInput));
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	const fingerprint = Array.from(new Uint8Array(digest), (value) =>
		value.toString(16).padStart(2, "0"),
	).join("");
	return `crm.customer-export-request.${encodeURIComponent(userId)}.${fingerprint}`;
}

function pending(raw: string): PendingRequest {
	const value: unknown = JSON.parse(raw);
	if (
		typeof value !== "object" ||
		value === null ||
		!("requestId" in value) ||
		!("name" in value) ||
		typeof value.requestId !== "string" ||
		!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
			value.requestId,
		) ||
		typeof value.name !== "string" ||
		!value.name.trim() ||
		value.name.length > 100
	)
		throw new Error("导出请求记录无效，请检查导出任务后重试");
	if (
		"expectedCount" in value &&
		(typeof value.expectedCount !== "number" ||
			!Number.isInteger(value.expectedCount) ||
			value.expectedCount < 1 ||
			value.expectedCount > 100000)
	)
		throw new Error("导出确认数量无效");
	return {
		requestId: value.requestId,
		name: value.name,
		...("expectedCount" in value
			? { expectedCount: value.expectedCount as number }
			: {}),
	};
}

export async function prepareCustomerExportRequest(
	userId: string,
	selection: ExportSelection,
	storage: RequestStorage = window.localStorage,
) {
	const key = await requestKey(userId, selection);
	const prepare = () => {
		const existing = storage.getItem(key);
		if (existing !== null) return pending(existing);
		const value = {
			...("filters" in selection
				? { expectedCount: selection.expectedCount }
				: {}),
			requestId: crypto.randomUUID(),
			name: `${selection.language === "zh" ? "客户导出" : "Customer export"} ${new Date().toISOString().slice(0, 19)} UTC`,
		};
		storage.setItem(key, JSON.stringify(value));
		return value;
	};
	return typeof navigator !== "undefined" && navigator.locks
		? navigator.locks.request(key, prepare)
		: prepare();
}

export async function clearCustomerExportRequest(
	userId: string,
	selection: ExportSelection,
	requestId: string,
	storage: RequestStorage = window.localStorage,
) {
	const key = await requestKey(userId, selection);
	const clear = () => {
		const existing = storage.getItem(key);
		if (existing !== null && pending(existing).requestId === requestId)
			storage.removeItem(key);
	};
	if (typeof navigator !== "undefined" && navigator.locks)
		await navigator.locks.request(key, clear);
	else clear();
}
