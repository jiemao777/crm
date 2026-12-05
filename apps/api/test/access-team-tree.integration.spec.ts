import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { AccessHierarchyService } from "../src/access-hierarchy/access-hierarchy.service";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(database.hostname !== "127.0.0.1" ||
		!["55440", "55441"].includes(database.port) ||
		database.pathname !== "/crm_access_control_20261006")
)
	throw new Error("Dedicated department tree test database required.");
const run = `access-hierarchy-${randomUUID()}-legacy`;
const owner = `${run}-owner`;
const member = `${run}-member`;
const users = [owner, member];
const teamIds = new Set<string>();
const access = new AccessService(db);
const hierarchy = new AccessHierarchyService(db);
let beforePolicy: { enabled: boolean; version: number } | null = null;
let workspaceCreated = false;

async function effects() {
	return {
		policy: await db.accessPolicy.findUnique({
			where: { id: WORKSPACE_ID },
			select: { enabled: true, version: true },
		}),
		audits: await db.accessAudit.count({ where: { actorId: { in: users } } }),
		members: await db.accessMember.findMany({
			where: { userId: { in: users } },
			orderBy: { userId: "asc" },
		}),
	};
}
async function createRaw(name: string, parentId: string | null = null) {
	const row = await db.accessTeam.create({
		data: { name: `${run}-${name}`, parentId },
	});
	teamIds.add(row.id);
	return row;
}
async function removeRaw(ids: string[]) {
	await db.accessTeam.deleteMany({ where: { id: { in: ids } } });
	for (const id of ids) teamIds.delete(id);
}

beforeAll(async () => {
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		workspaceCreated = true;
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Legacy department fixture",
				slug: "legacy-department-fixture",
				createdAt: new Date(),
			},
		});
	}
	beforePolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	});
	for (const id of users) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id: `membership-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: id === owner ? "owner" : "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId: id } });
	}
});

afterAll(async () => {
	await db.accessInvitation.deleteMany({
		where: { email: { startsWith: run } },
	});
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.accessTeam.deleteMany({ where: { id: { in: [...teamIds] } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	if (beforePolicy)
		await db.accessPolicy.upsert({
			where: { id: WORKSPACE_ID },
			create: { id: WORKSPACE_ID, ...beforePolicy },
			update: beforePolicy,
		});
	else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	if (
		workspaceCreated &&
		(await db.member.count({ where: { organizationId: WORKSPACE_ID } })) === 0
	)
		await db.organization.deleteMany({ where: { id: WORKSPACE_ID } });
	expect(
		await db.accessTeam.count({ where: { id: { in: [...teamIds] } } }),
	).toBe(0);
	expect(await db.user.count({ where: { id: { in: users } } })).toBe(0);
	expect(
		await db.accessAudit.count({ where: { actorId: { in: users } } }),
	).toBe(0);
});

describe("legacy team creation follows department tree rules", () => {
	it("creates only a root department with a locked default-disabled policy and unchanged assignments", async () => {
		await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
		const assignments = JSON.stringify(
			await db.accessMember.findMany({
				where: { userId: { in: users } },
				orderBy: { userId: "asc" },
			}),
		);
		const team = await access.createTeam(owner, `${run}-root`);
		teamIds.add(team.id);
		expect(team.parentId).toBeNull();
		expect(
			await db.accessPolicy.findUnique({
				where: { id: WORKSPACE_ID },
				select: { enabled: true, version: true },
			}),
		).toEqual({ enabled: false, version: 1 });
		expect(
			JSON.stringify(
				await db.accessMember.findMany({
					where: { userId: { in: users } },
					orderBy: { userId: "asc" },
				}),
			),
		).toBe(assignments);
		expect(
			await db.accessAudit.findFirst({
				where: { actorId: owner, targetId: team.id },
				select: { action: true, after: true },
			}),
		).toEqual({ action: "team.create", after: { name: `${run}-root` } });
	});
	it("rejects non-admin and duplicate-name writes without advancing policy or audit", async () => {
		const before = await effects();
		await expect(
			access.createTeam(member, `${run}-member-write`),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			access.createTeam(owner, `${run}-root`),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await effects()).toEqual(before);
	});
	it("serializes old and new creation entry points at the same 1000-department boundary", async () => {
		const existing = await db.accessTeam.count();
		if (existing > 999)
			throw new Error("Department fixture starts above boundary");
		const fillerIds = Array.from(
			{ length: 999 - existing },
			(_, index) => `${run}-filler-${index}`,
		);
		for (const id of fillerIds) teamIds.add(id);
		await db.accessTeam.createMany({
			data: fillerIds.map((id) => ({ id, name: id })),
		});
		const before = await effects();
		try {
			const names = [`${run}-legacy-race`, `${run}-hierarchy-race`];
			const results = await Promise.allSettled([
				access.createTeam(owner, names[0] as string),
				hierarchy.saveDepartment(
					{ name: names[1] as string, parentId: null, expectedVersion: null },
					owner,
				),
			]);
			for (const result of results)
				if (result.status === "fulfilled") teamIds.add(result.value.id);
			expect(
				results.filter((result) => result.status === "fulfilled"),
			).toHaveLength(1);
			expect(
				results
					.filter((result) => result.status === "rejected")
					.every((result) => result.reason instanceof BadRequestException),
			).toBe(true);
			expect(await db.accessTeam.count()).toBe(1000);
			const after = await effects();
			expect(after.policy?.version).toBe((before.policy?.version ?? 0) + 1);
			expect(after.audits).toBe(before.audits + 1);
			expect(after.members).toEqual(before.members);
			await expect(
				access.createTeam(owner, `${run}-overflow-old`),
			).rejects.toBeInstanceOf(BadRequestException);
			await expect(
				hierarchy.saveDepartment(
					{
						name: `${run}-overflow-new`,
						parentId: null,
						expectedVersion: null,
					},
					owner,
				),
			).rejects.toBeInstanceOf(BadRequestException);
			expect(await effects()).toEqual(after);
		} finally {
			const race = await db.accessTeam.findMany({
				where: {
					name: { in: [`${run}-legacy-race`, `${run}-hierarchy-race`] },
				},
				select: { id: true },
			});
			await removeRaw([...fillerIds, ...race.map((row) => row.id)]);
		}
	});
	it("refuses corrupt cycles and excessive existing depth while allowing eight valid levels", async () => {
		const levels: string[] = [];
		try {
			for (let index = 0; index < 8; index++)
				levels.push(
					(await createRaw(`level-${index}`, levels[index - 1] ?? null)).id,
				);
			const root = await access.createTeam(
				owner,
				`${run}-root-alongside-eight`,
			);
			teamIds.add(root.id);
			const ninth = await createRaw("level-8", levels[7] as string);
			const beforeDeep = await effects();
			await expect(
				access.createTeam(owner, `${run}-while-too-deep`),
			).rejects.toBeInstanceOf(BadRequestException);
			expect(await effects()).toEqual(beforeDeep);
			await removeRaw([ninth.id]);
			await db.accessTeam.update({
				where: { id: levels[0] },
				data: { parentId: levels[0] },
			});
			const beforeCycle = await effects();
			await expect(
				access.createTeam(owner, `${run}-while-cycle`),
			).rejects.toBeInstanceOf(BadRequestException);
			expect(await effects()).toEqual(beforeCycle);
		} finally {
			await removeRaw(levels);
		}
	});
	it("keeps child and active invitation deletion constraints for departments created by the legacy entry", async () => {
		const parent = await access.createTeam(owner, `${run}-deletion-parent`);
		teamIds.add(parent.id);
		const child = await hierarchy.saveDepartment(
			{
				name: `${run}-deletion-child`,
				parentId: parent.id,
				expectedVersion: null,
			},
			owner,
		);
		teamIds.add(child.id);
		const invitation = await db.accessInvitation.create({
			data: {
				email: `${run}-pending@example.test`,
				teamIds: [child.id],
				roleIds: [],
				expiresAt: new Date(Date.now() + 60000),
			},
		});
		const before = await effects();
		await expect(
			hierarchy.removeDepartment(
				{ id: parent.id, expectedVersion: parent.version },
				owner,
			),
		).rejects.toBeInstanceOf(BadRequestException);
		await expect(
			hierarchy.removeDepartment(
				{ id: child.id, expectedVersion: child.version },
				owner,
			),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(await effects()).toEqual(before);
		await db.accessInvitation.update({
			where: { id: invitation.id },
			data: { expiresAt: new Date(Date.now() - 1000) },
		});
		expect(
			await hierarchy.removeDepartment(
				{ id: child.id, expectedVersion: child.version },
				owner,
			),
		).toEqual({ removed: true });
		teamIds.delete(child.id);
		expect(
			await hierarchy.removeDepartment(
				{ id: parent.id, expectedVersion: parent.version },
				owner,
			),
		).toEqual({ removed: true });
		teamIds.delete(parent.id);
	});
});
