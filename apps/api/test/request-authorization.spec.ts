import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { AccessService } from "../src/access/access.service";
import { readableMailFolderContext } from "../src/mail/mail-folder-access";

function fixture() {
	let reads = 0;
	let hidden = "email";
	const grant = { resource: "company", action: "read", scope: "own" };
	const db = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: { findUnique: async () => ({ roleIds: ["a", "b"] }) },
		accessRole: {
			findMany: async () => [
				{ id: "a", grants: [grant] },
				{ id: "b", grants: [{ ...grant }, { ...grant, scope: "all" }] },
			],
		},
		$queryRaw: async () => [{ available: true }],
		customerBuiltinFieldPolicy: {
			findMany: async () => {
				reads++;
				return [{ fieldKey: hidden, visible: false, required: false }];
			},
		},
		accessRoleFieldPolicy: { findMany: async () => [] },
		customerFieldDefinition: { findMany: async () => [] },
	} as unknown as Db;
	return {
		access: new AccessService(db),
		reads: () => reads,
		hide: (field: string) => {
			hidden = field;
		},
	};
}

test("batch reads share field policy only for one actor and request", async () => {
	const { access, reads, hide } = fixture();
	const batch = access.requestAuthorization("a");
	const queries = await Promise.all(
		["feedback.list", "feedback.detail", "feedback.unreadSummary"].map((path) =>
			access.requestContext("a", path, false, batch),
		),
	);
	expect(reads()).toBe(1);
	expect(queries.map((q) => q?.fieldAccess?.workspaceHidden)).toEqual([
		["email"],
		["email"],
		["email"],
	]);
	expect(
		queries[0]?.grants
			.filter((g) => g.resource === "company")
			.map((g) => g.scope),
	).toEqual(["own", "all"]);
	expect(queries[0]?.fieldAccess).not.toBe(queries[1]?.fieldAccess);
	await expect(
		access.requestContext("b", "feedback.list", false, batch),
	).rejects.toThrow();
	await expect(
		access.requestContext("a", "feedback.create", false, batch),
	).rejects.toThrow();
	hide("phone");
	const write = await access.requestContext(
		"a",
		"feedback.create",
		true,
		batch,
	);
	expect(write?.fieldAccess?.workspaceHidden).toEqual(["phone"]);
	hide("city");
	const next = await access.requestContext(
		"a",
		"feedback.list",
		false,
		access.requestAuthorization("a"),
	);
	expect(next?.fieldAccess?.workspaceHidden).toEqual(["city"]);
	expect(reads()).toBe(3);
});

test("a mail folder cannot use another user's request authorization", async () => {
	const db = {} as Db;
	const batch = new AccessService(db).requestAuthorization("a");
	const context = await readableMailFolderContext(
		db,
		"b",
		{},
		{ authorization: batch },
	);
	expect(context.access).toEqual({
		account: { id: { in: [] } },
		zohoMailbox: { id: { in: [] } },
		copy: { id: { in: [] } },
	});
});
