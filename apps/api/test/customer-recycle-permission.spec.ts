import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import {
	type AccessGrant,
	DEFAULT_ACCESS_ROLES,
	validGrant,
} from "@crm/db/access-policy";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";

test("recycle qualification is explicit across system roles and compatibility mode", async () => {
	let enabled = false;
	let systemRole = "member";
	let grants: AccessGrant[] = [
		{ resource: "company", action: "delete", scope: "all" },
		{ resource: "settings", action: "manage", scope: "all" },
	];
	const database = {
		member: { findUnique: async () => ({ role: systemRole }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled, version: 1 }) },
		accessMember: {
			findUnique: async () => ({
				roleIds: ["fixture-role"],
				teamIds: [],
				managedTeamIds: [],
				version: 1,
			}),
		},
		accessRole: {
			findMany: async () => [{ id: "fixture-role", name: "Fixture", grants }],
		},
	} as unknown as Db;
	const service = new AccessService(database);
	for (const role of ["member", "admin", "owner"]) {
		systemRole = role;
		for (const policy of [false, true]) {
			enabled = policy;
			await expect(
				service.assert("actor", "settings", "manage_recycle_bin"),
			).rejects.toBeInstanceOf(ForbiddenException);
			await expect(
				service.requestContext("actor", "customerRecycle.list", false),
			).rejects.toBeInstanceOf(ForbiddenException);
			await expect(
				service.requestContext("actor", "customerRecycle.restore", true),
			).rejects.toBeInstanceOf(ForbiddenException);
		}
	}
	grants = [
		{ resource: "settings", action: "manage_recycle_bin", scope: "all" },
	];
	for (const policy of [false, true]) {
		enabled = policy;
		expect(
			(await service.assert("actor", "settings", "manage_recycle_bin")).grants,
		).toContainEqual({
			resource: "settings",
			action: "manage_recycle_bin",
			scope: "all",
		});
		expect(
			await service.requestContext("actor", "customerRecycle.restore", true),
		).toMatchObject({
			resource: "settings",
			action: "manage_recycle_bin",
			scopes: {},
		});
	}
	grants = [];
	await expect(
		service.requestContext("actor", "customerRecycle.restore", true),
	).rejects.toBeInstanceOf(ForbiddenException);
});

test("recycle operation qualification does not imply a customer ownership scope", () => {
	expect(
		validGrant({
			resource: "settings",
			action: "manage_recycle_bin",
			scope: "all",
		}),
	).toBe(true);
	for (const scope of [
		"own",
		"team",
		"shared",
		"department",
		"department_tree",
		"managed_department_tree",
	])
		expect(
			validGrant({ resource: "settings", action: "manage_recycle_bin", scope }),
		).toBe(false);
	expect(
		validGrant({
			resource: "company",
			action: "manage_recycle_bin",
			scope: "all",
		}),
	).toBe(false);
	expect(
		DEFAULT_ACCESS_ROLES.every((role) =>
			role.grants.every((grant) => grant.action !== "manage_recycle_bin"),
		),
	).toBe(true);
});
