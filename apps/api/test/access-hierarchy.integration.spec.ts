import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { type Db, db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { MAIL_ROLE_PRESETS } from "../src/access-hierarchy/access-hierarchy.logic";
import { AccessHierarchyService } from "../src/access-hierarchy/access-hierarchy.service";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(database.hostname !== "127.0.0.1" ||
		!["55440", "55441"].includes(database.port) ||
		database.pathname !== "/crm_access_control_20261006")
)
	throw new Error("Dedicated access-hierarchy test database required.");
const run = `access-hierarchy-${randomUUID()}`;
const owner = `${run}-owner`;
const member = `${run}-member`;
const colleague = `${run}-colleague`;
const users = [owner, member, colleague];
const hierarchy = new AccessHierarchyService(db);
const access = new AccessService(db);
const presetIds = MAIL_ROLE_PRESETS.map((role) => role.id);
const teamIds: string[] = [];
const createdRoles: string[] = [];
let companyId = "";
let teamRoleId = "";
let parent = { id: "", version: 0 };
let child = { id: "", version: 0 };
let workspaceCreated = false;
let beforePolicy: { enabled: boolean; version: number } | null = null;
let existingPresetIds: string[] = [];
let assignmentSnapshot = "";
let mailboxSnapshot = "";

async function installPreview() {
	return hierarchy.preview({ templateIds: presetIds }, owner);
}
async function assignmentState() {
	return JSON.stringify(
		await db.accessMember.findMany({ orderBy: { userId: "asc" } }),
	);
}
async function mailboxState() {
	return JSON.stringify({
		legacy: await db.accessMailboxGrant.findMany({ orderBy: { id: "asc" } }),
		accounts: await db.mailboxAccountGrant.findMany({ orderBy: { id: "asc" } }),
	});
}
beforeAll(async () => {
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		workspaceCreated = true;
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Hierarchy fixture",
				slug: "hierarchy-fixture",
				createdAt: new Date(),
			},
		});
	}
	beforePolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	existingPresetIds = (
		await db.accessRole.findMany({
			where: { id: { in: presetIds } },
			select: { id: true },
		})
	).map((role) => role.id);
	for (const id of users) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id: `member-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: id === owner ? "owner" : "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId: id } });
	}
	teamRoleId = (
		await db.accessRole.create({
			data: {
				name: `${run}-team-read`,
				grants: [{ resource: "company", action: "read", scope: "team" }],
			},
		})
	).id;
	companyId = (
		await db.company.create({ data: { name: run, ownerId: colleague } })
	).id;
});
afterAll(async () => {
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.company.deleteMany({ where: { id: companyId } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.accessInvitation.deleteMany({
		where: { email: { endsWith: `${run}@example.test` } },
	});
	await db.accessTeam.deleteMany({ where: { id: { in: teamIds } } });
	await db.accessRole.deleteMany({
		where: {
			id: {
				in: [
					teamRoleId,
					...createdRoles.filter((id) => !existingPresetIds.includes(id)),
				],
			},
		},
	});
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	if (beforePolicy)
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: beforePolicy,
		});
	else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	if (
		workspaceCreated &&
		(await db.member.count({ where: { organizationId: WORKSPACE_ID } })) === 0
	)
		await db.organization.deleteMany({ where: { id: WORKSPACE_ID } });
	expect(await db.accessTeam.count({ where: { id: { in: teamIds } } })).toBe(0);
	expect(
		await db.accessAudit.count({ where: { actorId: { in: users } } }),
	).toBe(0);
});

describe("explicit department and mail role administration", () => {
	it("denies non-admin inspection and writes", async () => {
		await expect(hierarchy.departments(member)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		await expect(
			hierarchy.saveDepartment(
				{ name: run, parentId: null, expectedVersion: null },
				member,
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			hierarchy.preview({ templateIds: presetIds }, member),
		).rejects.toBeInstanceOf(ForbiddenException);
	});
	it("builds hierarchy without widening team scope or changing member assignments", async () => {
		parent = await hierarchy.saveDepartment(
			{ name: `${run}-parent`, parentId: null, expectedVersion: null },
			owner,
		);
		teamIds.push(parent.id);
		child = await hierarchy.saveDepartment(
			{ name: `${run}-child`, parentId: parent.id, expectedVersion: null },
			owner,
		);
		teamIds.push(child.id);
		await db.accessMember.update({
			where: { userId: member },
			data: { teamIds: [parent.id], roleIds: [teamRoleId] },
		});
		await db.accessMember.update({
			where: { userId: colleague },
			data: { teamIds: [child.id], roleIds: [teamRoleId] },
		});
		const before = await assignmentState();
		const rows = await hierarchy.departments(owner);
		expect(rows.find((row) => row.id === child.id)).toMatchObject({
			depth: 1,
			directMemberCount: 1,
		});
		expect(rows.find((row) => row.id === parent.id)?.directMemberCount).toBe(1);
		expect(
			await db.company.count({
				where: {
					AND: [
						{ id: companyId },
						await access.scope(member, "company", "read"),
					],
				},
			}),
		).toBe(0);
		await hierarchy.saveDepartment(
			{
				id: child.id,
				name: `${run}-child-renamed`,
				parentId: parent.id,
				expectedVersion: child.version,
			},
			owner,
		);
		expect(await assignmentState()).toBe(before);
	});
	it("rejects stale edits, cycles and removal of referenced departments without partial audits", async () => {
		const rows = await hierarchy.departments(owner);
		const saved = rows.find((row) => row.id === child.id);
		if (!saved) throw new Error("Missing department fixture");
		const auditCount = await db.accessAudit.count({
			where: { actorId: owner },
		});
		await expect(
			hierarchy.saveDepartment(
				{
					id: child.id,
					name: `${run}-stale`,
					parentId: null,
					expectedVersion: child.version,
				},
				owner,
			),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			hierarchy.saveDepartment(
				{
					id: parent.id,
					name: `${run}-parent`,
					parentId: child.id,
					expectedVersion: parent.version,
				},
				owner,
			),
		).rejects.toBeInstanceOf(BadRequestException);
		await expect(
			hierarchy.removeDepartment(
				{ id: child.id, expectedVersion: saved.version },
				owner,
			),
		).rejects.toBeInstanceOf(BadRequestException);
		await expect(
			hierarchy.removeDepartment(
				{ id: parent.id, expectedVersion: parent.version },
				owner,
			),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(await db.accessAudit.count({ where: { actorId: owner } })).toBe(
			auditCount,
		);
	});
	it("binds preview to current roles and prevents activating dangling existing assignments", async () => {
		const preview = await installPreview();
		await db.accessRole.update({
			where: { id: teamRoleId },
			data: { version: { increment: 1 } },
		});
		await expect(
			hierarchy.apply(
				{
					templateIds: presetIds,
					fingerprint: preview.fingerprint,
					expectedPolicyVersion: preview.policyVersion,
					confirmUnassigned: true,
				},
				owner,
			),
		).rejects.toBeInstanceOf(ConflictException);
		const missingId = presetIds.find((id) => !existingPresetIds.includes(id));
		if (missingId) {
			await db.accessMember.update({
				where: { userId: owner },
				data: { roleIds: [missingId] },
			});
			const blocked = await installPreview();
			expect(blocked.blocked).toBe(true);
			await expect(
				hierarchy.apply(
					{
						templateIds: presetIds,
						fingerprint: blocked.fingerprint,
						expectedPolicyVersion: blocked.policyVersion,
						confirmUnassigned: true,
					},
					owner,
				),
			).rejects.toBeInstanceOf(BadRequestException);
			await db.accessMember.update({
				where: { userId: owner },
				data: { roleIds: [] },
			});
		}
	});
	it("rolls back every created role and audit when a later preset create fails", async () => {
		const missing = presetIds.filter((id) => !existingPresetIds.includes(id));
		if (missing.length < 2) return;
		const preview = await installPreview();
		const beforeAudit = await db.accessAudit.count({
			where: { actorId: owner },
		});
		const beforeVersion = await db.accessPolicy.findUnique({
			where: { id: WORKSPACE_ID },
		});
		let creates = 0;
		const failing = new Proxy(db, {
			get(target, property) {
				if (property !== "$transaction") return Reflect.get(target, property);
				return async (callback: (tx: unknown) => Promise<unknown>) =>
					target.$transaction(async (tx) =>
						callback(
							new Proxy(tx, {
								get(transaction, key) {
									if (key !== "accessRole")
										return Reflect.get(transaction, key);
									return new Proxy(transaction.accessRole, {
										get(delegate, operation) {
											if (operation !== "create")
												return Reflect.get(delegate, operation);
											return async (
												args: Parameters<typeof delegate.create>[0],
											) => {
												const created = await delegate.create(args);
												if (++creates === 2)
													throw new BadRequestException(
														"Injected second role failure",
													);
												return created;
											};
										},
									});
								},
							}),
						),
					);
			},
		}) as Db;
		await expect(
			new AccessHierarchyService(failing).apply(
				{
					templateIds: presetIds,
					fingerprint: preview.fingerprint,
					expectedPolicyVersion: preview.policyVersion,
					confirmUnassigned: true,
				},
				owner,
			),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(await db.accessRole.count({ where: { id: { in: missing } } })).toBe(
			0,
		);
		expect(await db.accessAudit.count({ where: { actorId: owner } })).toBe(
			beforeAudit,
		);
		expect(
			await db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
		).toEqual(beforeVersion);
	});
	it("installs only reviewed unassigned presets and rejects competing stale confirmation", async () => {
		assignmentSnapshot = await assignmentState();
		mailboxSnapshot = await mailboxState();
		const beforeEnabled = (
			await db.accessPolicy.findUniqueOrThrow({ where: { id: WORKSPACE_ID } })
		).enabled;
		const preview = await installPreview();
		expect(preview.assignmentsChanged).toBe(0);
		const input = {
			templateIds: presetIds,
			fingerprint: preview.fingerprint,
			expectedPolicyVersion: preview.policyVersion,
			confirmUnassigned: true as const,
		};
		const results = await Promise.allSettled([
			hierarchy.apply(input, owner),
			hierarchy.apply(input, owner),
		]);
		for (const result of results)
			if (result.status === "fulfilled")
				createdRoles.push(...result.value.createdRoleIds);
		if (preview.newRoleCount) {
			expect(
				results.filter((result) => result.status === "fulfilled"),
			).toHaveLength(1);
			expect(
				results.some(
					(result) =>
						result.status === "rejected" &&
						result.reason instanceof ConflictException,
				),
			).toBe(true);
		}
		expect(await assignmentState()).toBe(assignmentSnapshot);
		expect(await mailboxState()).toBe(mailboxSnapshot);
		expect(
			(await db.accessPolicy.findUniqueOrThrow({ where: { id: WORKSPACE_ID } }))
				.enabled,
		).toBe(beforeEnabled);
		expect(createdRoles.length).toBe(preview.newRoleCount);
	});
	it("reuses identical presets idempotently, preserves fingerprints and records explicit audit", async () => {
		const preview = await installPreview();
		const applied = await hierarchy.apply(
			{
				templateIds: presetIds,
				fingerprint: preview.fingerprint,
				expectedPolicyVersion: preview.policyVersion,
				confirmUnassigned: true,
			},
			owner,
		);
		expect(applied.createdRoleIds).toHaveLength(0);
		expect((await installPreview()).fingerprint).toBe(preview.fingerprint);
		expect(await assignmentState()).toBe(assignmentSnapshot);
		expect(await mailboxState()).toBe(mailboxSnapshot);
		const audit = await db.accessAudit.findFirstOrThrow({
			where: { actorId: owner, action: "mail.rolePresets.install" },
			orderBy: { createdAt: "desc" },
		});
		expect(audit.after).toMatchObject({
			createdRoleIds: [],
			assignedUsers: [],
			mailboxGrantsChanged: 0,
		});
	});
});
