import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	confirmOrderDocumentStructureSave,
	exportOrderDocumentStructureRecovery,
	orderDocumentStructureKeys,
	persistOrderDocumentStructureDraft,
	prepareOrderDocumentStructureSave,
	restartOrderDocumentStructureDraft,
	restoreOrderDocumentStructure,
} from "../lib/order-document-structure-draft";

function storage() {
	const values = new Map<string, string>();
	return {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => {
			values.set(key, value);
		},
		removeItem: (key: string) => {
			values.delete(key);
		},
	};
}
const template = { id: "template", name: "PI", version: 1 };

test("recovery export retains raw corrupted records and isolates other users", () => {
	const store = storage();
	const keys = orderDocumentStructureKeys("user", template.id);
	store.setItem(keys.pending, "{broken request");
	store.setItem(keys.draft, "original draft\ntext");
	expect(
		JSON.parse(
			exportOrderDocumentStructureRecovery(store, "user", template.id),
		),
	).toEqual({
		schemaVersion: 1,
		templateId: template.id,
		pending: "{broken request",
		draft: "original draft\ntext",
	});
	expect(store.getItem(keys.pending)).toBe("{broken request");
	expect(
		JSON.parse(
			exportOrderDocumentStructureRecovery(store, "other", template.id),
		).pending,
	).toBeNull();
});
const draft = {
	expectedVersion: 1,
	name: "PI",
	operations: [
		{
			sheet: "PI",
			axis: "ROW" as const,
			action: "INSERT" as const,
			position: 1,
			count: 2,
		},
	],
};

test("uncertain structure save restores the same request and only the verified receipt clears state", () => {
	const store = storage();
	persistOrderDocumentStructureDraft(store, "user", template.id, draft);
	const pending = prepareOrderDocumentStructureSave(
		store,
		"user",
		template.id,
		{ ...draft, requestId: randomUUID(), confirmRemovedBindings: false },
	);
	expect(
		prepareOrderDocumentStructureSave(store, "user", template.id, {
			...draft,
			requestId: randomUUID(),
			confirmRemovedBindings: true,
		}),
	).toEqual(pending);
	expect(
		restoreOrderDocumentStructure(store, "user", { ...template, version: 2 }),
	).toMatchObject({ pending, stale: true });
	expect(() =>
		persistOrderDocumentStructureDraft(store, "user", template.id, draft),
	).toThrow("尚未确认");
	expect(() =>
		confirmOrderDocumentStructureSave(store, "user", template.id, {
			id: template.id,
			revisionId: randomUUID(),
			version: 2,
		}),
	).toThrow("无法确认");
	expect(
		store.getItem(orderDocumentStructureKeys("user", template.id).pending),
	).not.toBeNull();
	confirmOrderDocumentStructureSave(store, "user", template.id, {
		id: template.id,
		revisionId: pending.requestId,
		version: 2,
	});
	expect(restoreOrderDocumentStructure(store, "user", template)).toMatchObject({
		pending: null,
		draft: { operations: [] },
		stale: false,
	});
});

test("recovery isolates accounts and templates and rejects corrupted or out of bounds operations", () => {
	const store = storage();
	persistOrderDocumentStructureDraft(store, "user", template.id, draft);
	expect(
		restoreOrderDocumentStructure(store, "other", template).draft.operations,
	).toEqual([]);
	expect(orderDocumentStructureKeys("a:b", "c")).not.toEqual(
		orderDocumentStructureKeys("a", "b:c"),
	);
	expect(() =>
		persistOrderDocumentStructureDraft(store, "user", template.id, {
			...draft,
			operations: [
				{ ...draft.operations[0], axis: "COLUMN", position: 16384, count: 2 },
			],
		}),
	).toThrow();
	store.setItem(
		orderDocumentStructureKeys("user", template.id).pending,
		"corrupt",
	);
	expect(() =>
		restoreOrderDocumentStructure(store, "user", template),
	).toThrow();
	expect(
		store.getItem(orderDocumentStructureKeys("user", template.id).draft),
	).not.toBeNull();
});

test("restart replaces outdated operations but never discards an uncertain save", () => {
	const store = storage();
	persistOrderDocumentStructureDraft(store, "user", template.id, draft);
	expect(
		restartOrderDocumentStructureDraft(store, "user", {
			...template,
			version: 2,
		}),
	).toEqual({ expectedVersion: 2, name: template.name, operations: [] });
	const pending = prepareOrderDocumentStructureSave(
		store,
		"user",
		template.id,
		{ ...draft, requestId: randomUUID(), confirmRemovedBindings: false },
	);
	expect(() =>
		restartOrderDocumentStructureDraft(store, "user", {
			...template,
			version: 2,
		}),
	).toThrow("尚未确认");
	expect(
		restoreOrderDocumentStructure(store, "user", template).pending,
	).toEqual(pending);
});

test("a valid pending request restores without reading a corrupted separate draft", () => {
	const store = storage();
	const pending = prepareOrderDocumentStructureSave(
		store,
		"user",
		template.id,
		{ ...draft, requestId: randomUUID(), confirmRemovedBindings: true },
	);
	const keys = orderDocumentStructureKeys("user", template.id);
	store.setItem(keys.draft, "corrupt draft");
	const recovered = restoreOrderDocumentStructure(store, "user", {
		...template,
		version: 2,
	});
	expect(recovered).toEqual({ pending, draft, stale: true });
	expect(store.getItem(keys.draft)).toBe("corrupt draft");
	expect(store.getItem(keys.pending)).toBe(JSON.stringify(pending));
	const guarded = {
		...store,
		getItem: (key: string) => {
			if (key === keys.draft) throw new Error("Draft unavailable");
			return store.getItem(key);
		},
	};
	expect(
		restoreOrderDocumentStructure(guarded, "user", template).pending,
	).toEqual(pending);
	expect(
		prepareOrderDocumentStructureSave(store, "user", template.id, {}),
	).toEqual(pending);
	confirmOrderDocumentStructureSave(store, "user", template.id, {
		id: template.id,
		revisionId: pending.requestId,
		version: 2,
	});
	expect(store.getItem(keys.pending)).toBeNull();
	expect(store.getItem(keys.draft)).toBeNull();
});
