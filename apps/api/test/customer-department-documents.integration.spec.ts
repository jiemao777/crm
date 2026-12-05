import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db, type Prisma } from "@crm/db";
import type { AccessScope } from "@crm/db/access-policy";
import { recordActionAllowed } from "@crm/db/access-runtime";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { CustomerDocumentUploadService } from "../src/companies/customer-document-upload.service";

test("department SQL scopes and document upload keep current read and edit intersections", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned disposable database required");
	const token = randomUUID();
	const teams = {
		root: `${token}-root`,
		direct: `${token}-direct`,
		child: `${token}-child`,
		sibling: `${token}-sibling`,
	};
	for (const [key, parentId] of [
		["root", null],
		["direct", teams.root],
		["child", teams.direct],
		["sibling", teams.root],
	] as const)
		await db.accessTeam.create({
			data: { id: teams[key], name: teams[key], parentId },
		});
	const roleId = `${token}-role`;
	const actorId = `${token}-actor`;
	const owners = {
		parent: `${token}-parent`,
		direct: `${token}-direct`,
		child: `${token}-child`,
		sibling: `${token}-sibling`,
		multiple: `${token}-multiple`,
	};
	const assignments = [
		[actorId, [teams.direct]],
		[owners.parent, [teams.root]],
		[owners.direct, [teams.direct]],
		[owners.child, [teams.child]],
		[owners.sibling, [teams.sibling]],
		[owners.multiple, [teams.direct, teams.child]],
	] as const;
	for (const [userId, teamIds] of assignments) {
		await db.user.create({
			data: {
				id: userId,
				name: "Owned department user",
				email: `${userId}@example.test`,
			},
		});
		await ensureWorkspaceMembership(userId);
		await db.member.update({
			where: {
				organizationId_userId: { organizationId: WORKSPACE_ID, userId },
			},
			data: { role: "member" },
		});
		await db.accessMember.create({
			data: {
				userId,
				teamIds: [...teamIds],
				roleIds: userId === actorId ? [roleId] : [],
			},
		});
	}
	await db.accessPolicy.create({
		data: { id: WORKSPACE_ID, enabled: true, version: 1 },
	});
	await db.accessRole.create({
		data: { id: roleId, name: roleId, grants: [] },
	});
	const access = new AccessService(db);
	const upload = new CustomerDocumentUploadService(db);
	const companies = new Map<string, string>();
	for (const [name, ownerId] of Object.entries({ actor: actorId, ...owners })) {
		const company = await db.company.create({
			data: { name: `Owned department ${name}`, ownerId },
		});
		companies.set(name, company.id);
	}
	const setGrants = async (read: AccessScope, update?: AccessScope) =>
		db.accessRole.update({
			where: { id: roleId },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: read },
					...(update
						? [{ resource: "company", action: "update", scope: update }]
						: []),
				],
			},
		});
	const names = async (action: "read" | "update" = "read") => {
		const where = await access.scope(actorId, "company", action);
		return (
			await db.company.findMany({
				where: where as Prisma.CompanyWhereInput,
				select: { name: true },
				orderBy: { name: "asc" },
			})
		).map((company) => company.name.replace("Owned department ", ""));
	};
	const target = (name: string) => ({
		companyId: companies.get(name) ?? "missing",
		folderId: null,
	});
	await setGrants("department");
	expect(await names()).toEqual(["actor", "direct", "multiple"]);
	expect(
		await recordActionAllowed(
			db,
			actorId,
			"company",
			target("direct").companyId,
			"read",
		),
	).toBe(true);
	expect(
		await recordActionAllowed(
			db,
			actorId,
			"company",
			target("child").companyId,
			"read",
		),
	).toBe(false);
	await expect(upload.authorize(actorId, target("direct"))).rejects.toThrow();
	await setGrants("department_tree", "department");
	expect(await names()).toEqual(["actor", "child", "direct", "multiple"]);
	expect(await names("update")).toEqual(["actor", "direct", "multiple"]);
	expect((await upload.authorize(actorId, target("direct"))).companyId).toBe(
		target("direct").companyId,
	);
	await expect(upload.authorize(actorId, target("child"))).rejects.toThrow();
	await expect(upload.authorize(actorId, target("parent"))).rejects.toThrow();
	await expect(upload.authorize(actorId, target("sibling"))).rejects.toThrow();
	await setGrants("department_tree", "department_tree");
	const publicCustomer = await db.company.create({
		data: {
			name: "Owned department public",
			customerType: "CUSTOMER",
			poolState: "PUBLIC",
			poolEnteredAt: new Date(),
			poolEntryMethod: "MANUAL",
			poolPreviousOwnerId: owners.child,
		},
	});
	expect(await names()).toEqual(["actor", "child", "direct", "multiple"]);
	await expect(
		upload.authorize(
			actorId,
			{ companyId: publicCustomer.id, folderId: null },
			true,
		),
	).rejects.toThrow();
	await expect(
		upload.authorize(actorId, { companyId: publicCustomer.id, folderId: null }),
	).rejects.toThrow();
	expect((await upload.authorize(actorId, target("child"))).companyId).toBe(
		target("child").companyId,
	);
	expect(
		await recordActionAllowed(
			db,
			actorId,
			"company",
			target("child").companyId,
			"update",
		),
	).toBe(true);
	expect(
		await recordActionAllowed(
			db,
			actorId,
			"company",
			target("child").companyId,
			"download",
		),
	).toBe(false);
	await db.accessMember.update({
		where: { userId: actorId },
		data: { teamIds: [teams.sibling], managedTeamIds: [teams.direct] },
	});
	await setGrants("managed_department_tree", "managed_department_tree");
	expect(await names()).toEqual(["child", "direct", "multiple"]);
	expect((await upload.authorize(actorId, target("child"))).companyId).toBe(
		target("child").companyId,
	);
	await expect(upload.authorize(actorId, target("actor"))).rejects.toThrow();
	await db.accessMember.update({
		where: { userId: actorId },
		data: { managedTeamIds: [] },
	});
	expect(await names()).toEqual([]);
	await expect(upload.authorize(actorId, target("child"))).rejects.toThrow();
	await db.accessMember.update({
		where: { userId: actorId },
		data: { managedTeamIds: [teams.direct] },
	});
	await upload.authorize(actorId, target("child"));
	await setGrants("managed_department_tree");
	await expect(
		upload.commit(actorId, target("child"), {
			name: "Owned rejected.txt",
			contentType: "text/plain",
			byteSize: 1,
			sha256: "a".repeat(64),
			storageKey: randomUUID(),
		}),
	).rejects.toThrow();
	expect(await db.customerDocument.count()).toBe(0);
	expect(await db.accessAudit.count({ where: { actorId } })).toBe(0);
	await setGrants("managed_department_tree", "managed_department_tree");
	await db.user.update({
		where: { id: actorId },
		data: { disabledAt: new Date() },
	});
	await expect(access.scope(actorId, "company")).rejects.toThrow("停用");
	await expect(upload.authorize(actorId, target("child"))).rejects.toThrow();
	expect(
		await recordActionAllowed(
			db,
			actorId,
			"company",
			target("child").companyId,
			"read",
		),
	).toBe(false);
}, 120000);
