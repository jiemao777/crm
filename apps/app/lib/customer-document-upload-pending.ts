type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

export async function withCustomerDocumentUploadLock<T>(
	key: string,
	operation: () => Promise<T>,
): Promise<T> {
	if (typeof navigator === "undefined" || !navigator.locks) return operation();
	return navigator.locks.request(key, { ifAvailable: true }, async (lock) => {
		if (!lock) throw new Error("另一个标签正在处理上传，请稍后检查");
		return operation();
	});
}

export function customerDocumentUploadPendingKey(
	userId: string,
	companyId: string,
	publicPool: boolean,
	folderId: string | null,
) {
	if (!userId || !companyId) throw new Error("Upload identity required");
	return `crm.document-upload-pending.v1:${JSON.stringify([userId, companyId, publicPool, folderId])}`;
}

export function saveCustomerDocumentUploadPending(
	storage: Storage,
	key: string,
	requestId: string,
) {
	if (storage.getItem(key) !== null)
		throw new Error("请先检查未确认的上传结果");
	storage.setItem(key, requestId);
}

export function clearCustomerDocumentUploadPending(
	storage: Storage,
	key: string,
	requestId: string,
) {
	if (storage.getItem(key) !== requestId)
		throw new Error("上传状态已变化，请重新检查");
	storage.removeItem(key);
}
