import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { AccessService } from "../src/access/access.service";

function fixture() {
	const calls = new Map<string, number>();
	const state = { disabled: false, canUpdate: true };
	const read = (key: string, value: () => unknown) => async () => {
		calls.set(key, (calls.get(key) ?? 0) + 1);
		return value();
	};
	const database = {
		user: {
			findUnique: read("user", () => ({
				disabledAt: state.disabled ? new Date() : null,
			})),
		},
		member: { findUnique: read("member", () => ({ role: "member" })) },
		company: {
			findUnique: read("company", () => ({
				ownerId: "actor",
				followingMembers: [],
			})),
		},
		contact: { findUnique: read("contact", () => ({ ownerId: "actor" })) },
		accessPolicy: { findUnique: read("policy", () => ({ enabled: true })) },
		accessMember: {
			findUnique: read("assignment", () => ({
				roleIds: ["reader"],
				teamIds: [],
				managedTeamIds: [],
			})),
		},
		accessRole: {
			findMany: read("roles", () => [
				{
					grants: [
						{ resource: "company", action: "read", scope: "own" },
						...(state.canUpdate
							? [{ resource: "company", action: "update", scope: "own" }]
							: []),
						{ resource: "contact", action: "read", scope: "own" },
					],
				},
			]),
		},
	} as unknown as Db;
	return { service: new AccessService(database), calls, state };
}

test("all actions for a record share permission reads within one evaluation", async () => {
	const { service, calls } = fixture();
	const permission = await service.recordPermissions(
		"actor",
		"company",
		"record",
	);
	expect(permission.read).toBe(true);
	expect(permission.update).toBe(true);
	expect(permission.share).toBe(false);
	expect(permission.delete).toBe(false);
	expect(permission.merge).toBe(false);
	for (const count of calls.values()) expect(count).toBe(1);
	expect(calls.size).toBe(6);
});

test("each new evaluation reads changed grants and account state", async () => {
	const { service, state } = fixture();
	expect(
		(await service.recordPermissions("actor", "company", "record")).update,
	).toBe(true);
	state.canUpdate = false;
	expect(
		(await service.recordPermissions("actor", "company", "record")).update,
	).toBe(false);
	state.disabled = true;
	expect(
		Object.values(
			await service.recordPermissions("actor", "company", "record"),
		).every((value) => !value),
	).toBe(true);
});

test("contact permissions retain company-only action restrictions", async () => {
	const { service } = fixture();
	const permission = await service.recordPermissions(
		"actor",
		"contact",
		"record",
	);
	expect(permission.read).toBe(true);
	expect(permission.update).toBe(false);
	expect(permission.release).toBe(false);
	expect(permission.download).toBe(false);
	expect(permission.merge).toBe(false);
});
