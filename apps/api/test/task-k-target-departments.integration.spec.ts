import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { recordAccessScope, recordActionAllowed } from "@crm/db/access-runtime";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { CustomerOwnerTargetsService } from "../src/companies/customer-owner-targets.service";

test("proposed department tree excludes peer managers while preserving descendant managers", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned temporary database required");
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned K",
			slug: "owned-k",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessTeam.create({ data: { id: "root", name: "Root" } });
	await db.accessTeam.create({
		data: { id: "probiotics", name: "Probiotics", parentId: "root" },
	});
	await db.accessTeam.create({
		data: { id: "yuejin", name: "Yuejin", parentId: "probiotics" },
	});
	await db.accessRole.create({
		data: {
			id: "sales",
			name: "Sales",
			grants: ["company", "contact", "followup", "mail"].map((resource) => ({
				resource,
				action: "read",
				scope: "own",
			})),
		},
	});
	await db.accessRole.create({
		data: {
			id: "manager",
			name: "Manager",
			grants: [
				...["company", "contact", "followup", "mail"].map((resource) => ({
					resource,
					action: "read",
					scope: "managed_department_tree",
				})),
				{
					resource: "company",
					action: "assign",
					scope: "managed_department_tree",
				},
			],
		},
	});
	const people = [
		{ id: "anna", team: "yuejin", managed: ["yuejin"] },
		{ id: "jack", team: "yuejin", managed: [] },
		{ id: "bryan", team: "probiotics", managed: [] },
		{ id: "cindy", team: "probiotics", managed: ["probiotics"] },
		{ id: "peer", team: "yuejin", managed: ["yuejin"] },
	];
	for (const person of people) {
		await db.user.create({
			data: {
				id: person.id,
				name: person.id,
				email: `${person.id}@example.test`,
			},
		});
		await db.member.create({
			data: {
				id: person.id,
				userId: person.id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({
			data: {
				userId: person.id,
				teamIds: [person.team],
				managedTeamIds: person.managed,
				roleIds: person.managed.length ? ["sales", "manager"] : ["sales"],
			},
		});
		await db.company.create({
			data: { id: `company-${person.id}`, name: person.id, ownerId: person.id },
		});
		await db.contact.create({
			data: {
				id: `contact-${person.id}`,
				firstName: person.id,
				ownerId: person.id,
				companyId: `company-${person.id}`,
			},
		});
		await db.activity.create({
			data: {
				id: `activity-${person.id}`,
				type: "NOTE",
				createdById: person.id,
				companyId: `company-${person.id}`,
			},
		});
	}
	const access = new AccessService(db);
	const visible = async (id: string) =>
		(
			await db.company.findMany({
				where: await access.scope(id, "company", "read"),
				select: { id: true },
			})
		)
			.map((c) => c.id)
			.sort();
	expect(await visible("anna")).toEqual(["company-anna", "company-jack"]);
	expect(await visible("jack")).toEqual(["company-jack"]);
	expect(await visible("bryan")).toEqual(["company-bryan"]);
	expect(await visible("cindy")).toEqual([
		"company-anna",
		"company-bryan",
		"company-cindy",
		"company-jack",
		"company-peer",
	]);
	expect(
		(await access.subordinateMailOwners("anna", "read"))
			.map((x) => x.id)
			.sort(),
	).toEqual(["jack"]);
	expect(await access.subordinateMailOwners("bryan", "read")).toEqual([]);
	expect(
		(await access.subordinateMailOwners("cindy", "read"))
			.map((x) => x.id)
			.sort(),
	).toEqual(["anna", "bryan", "jack", "peer"]);
	expect(await access.subordinateMailOwners("anna", "download")).toEqual([]);
	const targets = await new CustomerOwnerTargetsService(db).list("anna", {});
	expect(targets.rows.map((x) => x.id).sort()).toEqual(["anna", "jack"]);
	expect(
		await recordActionAllowed(db, "anna", "company", "company-jack", "read"),
	).toBe(true);
	expect(
		await recordActionAllowed(db, "anna", "company", "company-peer", "read"),
	).toBe(false);
	expect(
		await recordActionAllowed(db, "cindy", "company", "company-anna", "read"),
	).toBe(true);
	const contacts = await db.contact.findMany({
		where: await access.scope("anna", "contact", "read"),
		select: { id: true },
	});
	const notes = await db.activity.findMany({
		where: await access.scope("anna", "followup", "read"),
		select: { id: true },
	});
	expect(contacts.map((x) => x.id).sort()).toEqual([
		"contact-anna",
		"contact-jack",
	]);
	expect(notes.map((x) => x.id).sort()).toEqual([
		"activity-anna",
		"activity-jack",
	]);
	await db.customerFollower.create({
		data: { companyId: "company-peer", userId: "jack" },
	});
	expect(await visible("anna")).toEqual(["company-anna", "company-jack"]);
	expect(
		(
			await db.company.findMany({
				where: await recordAccessScope(db, "anna", "company"),
				select: { id: true },
			})
		)
			.map((x) => x.id)
			.sort(),
	).toEqual(["company-anna", "company-jack"]);
	expect(
		await recordActionAllowed(db, "anna", "company", "company-peer", "read"),
	).toBe(false);
	await db.customerFollower.create({
		data: { companyId: "company-peer", userId: "anna" },
	});
	expect(await visible("anna")).toEqual([
		"company-anna",
		"company-jack",
		"company-peer",
	]);
	expect(
		(
			await db.company.findMany({
				where: await recordAccessScope(db, "anna", "company"),
				select: { id: true },
			})
		)
			.map((x) => x.id)
			.sort(),
	).toEqual(["company-anna", "company-jack", "company-peer"]);
	expect(
		await recordActionAllowed(db, "anna", "company", "company-peer", "read"),
	).toBe(true);
	await db.customerFollower.deleteMany({
		where: { companyId: "company-peer" },
	});
	await db.accessPolicy.update({
		where: { id: WORKSPACE_ID },
		data: { enabled: false },
	});
	expect(await visible("anna")).toEqual([
		"company-anna",
		"company-bryan",
		"company-cindy",
		"company-jack",
		"company-peer",
	]);
	await db.accessPolicy.update({
		where: { id: WORKSPACE_ID },
		data: { enabled: true },
	});
	await db.accessMember.update({
		where: { userId: "anna" },
		data: { managedTeamIds: ["yuejin", "probiotics"] },
	});
	expect(await visible("anna")).toEqual([
		"company-anna",
		"company-bryan",
		"company-jack",
		"company-peer",
	]);
	await db.accessMember.update({
		where: { userId: "anna" },
		data: { managedTeamIds: ["yuejin"] },
	});
	await db.accessRole.create({
		data: {
			id: "all-read",
			name: "All read",
			grants: [{ resource: "company", action: "read", scope: "all" }],
		},
	});
	await db.accessMember.update({
		where: { userId: "anna" },
		data: { roleIds: ["sales", "manager", "all-read"] },
	});
	expect(
		await recordActionAllowed(db, "anna", "company", "company-peer", "read"),
	).toBe(true);
});
