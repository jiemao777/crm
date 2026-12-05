import { z } from "zod";

export const orderDocumentStructureOperation = z
	.object({
		sheet: z.string().min(1).max(31),
		axis: z.enum(["ROW", "COLUMN"]),
		action: z.enum(["INSERT", "DELETE"]),
		position: z.number().int().positive(),
		count: z.number().int().min(1).max(1000),
	})
	.strict()
	.superRefine((operation, context) => {
		const maximum = operation.axis === "ROW" ? 1048576 : 16384;
		if (operation.position + operation.count - 1 > maximum)
			context.addIssue({ code: "custom", message: "行列操作超出工作表范围" });
	});

export const orderDocumentStructureDraft = z
	.object({
		expectedVersion: z.number().int().positive(),
		name: z.string().trim().min(1).max(200),
		operations: z.array(orderDocumentStructureOperation).max(100),
	})
	.strict();

export const orderDocumentStructurePending = orderDocumentStructureDraft
	.extend({
		requestId: z.uuidv4().toLowerCase(),
		operations: z.array(orderDocumentStructureOperation).min(1).max(100),
		confirmRemovedBindings: z.boolean(),
	})
	.strict();

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

export function orderDocumentStructureKeys(userId: string, templateId: string) {
	const suffix = `${encodeURIComponent(userId)}:${encodeURIComponent(templateId)}`;
	return {
		draft: `crm:order-template-structure:${suffix}`,
		pending: `crm:pending-order-template-structure:${suffix}`,
	};
}

export function exportOrderDocumentStructureRecovery(
	storage: Storage,
	userId: string,
	templateId: string,
) {
	const keys = orderDocumentStructureKeys(userId, templateId);
	return JSON.stringify(
		{
			schemaVersion: 1,
			templateId,
			pending: storage.getItem(keys.pending),
			draft: storage.getItem(keys.draft),
		},
		null,
		2,
	);
}

export function restoreOrderDocumentStructure(
	storage: Storage,
	userId: string,
	template: { id: string; name: string; version: number },
) {
	const keys = orderDocumentStructureKeys(userId, template.id);
	const pendingText = storage.getItem(keys.pending);
	const pending =
		pendingText === null
			? null
			: orderDocumentStructurePending.parse(JSON.parse(pendingText));
	if (pending) {
		return {
			pending,
			draft: orderDocumentStructureDraft.parse({
				expectedVersion: pending.expectedVersion,
				name: pending.name,
				operations: pending.operations,
			}),
			stale: pending.expectedVersion !== template.version,
		};
	}
	const draftText = storage.getItem(keys.draft);
	const draft =
		draftText === null
			? {
					expectedVersion: template.version,
					name: template.name,
					operations: [],
				}
			: orderDocumentStructureDraft.parse(JSON.parse(draftText));
	return {
		pending,
		draft,
		stale: draft.expectedVersion !== template.version,
	};
}

export function persistOrderDocumentStructureDraft(
	storage: Storage,
	userId: string,
	templateId: string,
	raw: unknown,
) {
	const keys = orderDocumentStructureKeys(userId, templateId);
	if (storage.getItem(keys.pending) !== null)
		throw new Error("保存结果尚未确认，不能修改结构草稿");
	const draft = orderDocumentStructureDraft.parse(raw);
	storage.setItem(keys.draft, JSON.stringify(draft));
	return draft;
}

export function prepareOrderDocumentStructureSave(
	storage: Storage,
	userId: string,
	templateId: string,
	raw: unknown,
) {
	const keys = orderDocumentStructureKeys(userId, templateId);
	const existing = storage.getItem(keys.pending);
	if (existing !== null)
		return orderDocumentStructurePending.parse(JSON.parse(existing));
	const pending = orderDocumentStructurePending.parse(raw);
	storage.setItem(keys.pending, JSON.stringify(pending));
	return pending;
}

export function confirmOrderDocumentStructureSave(
	storage: Storage,
	userId: string,
	templateId: string,
	rawReceipt: unknown,
) {
	const keys = orderDocumentStructureKeys(userId, templateId);
	const text = storage.getItem(keys.pending);
	if (text === null) throw new Error("没有待确认的结构保存请求");
	const pending = orderDocumentStructurePending.parse(JSON.parse(text));
	const receipt = z
		.object({
			id: z.string(),
			revisionId: z.uuidv4(),
			version: z.number().int().positive(),
		})
		.parse(rawReceipt);
	if (
		receipt.id !== templateId ||
		receipt.revisionId.toLowerCase() !== pending.requestId ||
		receipt.version !== pending.expectedVersion + 1
	)
		throw new Error("结构保存结果无法确认");
	storage.removeItem(keys.pending);
	storage.removeItem(keys.draft);
	return receipt;
}

export function restartOrderDocumentStructureDraft(
	storage: Storage,
	userId: string,
	template: { id: string; name: string; version: number },
) {
	return persistOrderDocumentStructureDraft(storage, userId, template.id, {
		expectedVersion: template.version,
		name: template.name,
		operations: [],
	});
}
