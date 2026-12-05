import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { AccessService } from "../src/access/access.service";
import proposal from "./fixtures/candidate-role-boundaries.json";

test("candidate roles preserve the approved customer boundaries", async () => {
	const u = new URL(process.env.DATABASE_URL!);
	if (
		u.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(u.pathname)
	)
		throw Error("Owned isolation required");

	await db.organization.create({
		data: {
			id: "workspace",
			name: "Isolated K",
			slug: "owned-k",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: "workspace", enabled: true } });
	for (const t of proposal.teams) await db.accessTeam.create({ data: t });
	for (const r of proposal.roles) await db.accessRole.create({ data: r });
	for (const name of ["Anna", "Jack", "Bryan", "Cindy", "老板"]) {
		await db.user.create({
			data: {
				id: name,
				name,
				email: `${name === "老板" ? "boss" : name}@example.test`,
			},
		});
		await db.member.create({
			data: {
				id: name,
				userId: name,
				organizationId: "workspace",
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({
			data: {
				userId: name,
				roleIds: [
					"k-ordinary",
					...(["Anna", "Cindy"].includes(name) ? ["k-manager"] : []),
				],
				teamIds: [
					["Anna", "Jack"].includes(name)
						? "k-yuejin"
						: name === "老板"
							? "k-root"
							: "k-probiotics",
				],
				managedTeamIds:
					name === "Anna"
						? ["k-yuejin"]
						: name === "Cindy"
							? ["k-probiotics"]
							: [],
			},
		});
		await db.company.create({ data: { id: name, name, ownerId: name } });
	}
	const a = new AccessService(db);
	const visible = async (name: string) =>
		(
			await db.company.findMany({
				where: await a.scope(name, "company"),
				select: { id: true },
			})
		)
			.map((r) => r.id)
			.sort();
	expect(await visible("Anna")).toEqual(["Anna", "Jack"]);
	expect(await visible("Bryan")).toEqual(["Bryan"]);
	expect(await visible("Cindy")).toEqual(["Anna", "Bryan", "Cindy", "Jack"]);
	expect(
		(await a.subordinateMailOwners("Cindy", "read")).map((r) => r.name).sort(),
	).toEqual(["Anna", "Bryan", "Jack"]);
	expect(
		(await a.subordinateMailOwners("Anna", "download")).map((r) => r.name),
	).toEqual(["Jack"]);
	for (const name of ["Anna", "Jack", "Bryan"]) {
		await a.assert(name, "mail", "read");
		await a.assert(name, "mail", "download");
		await a.assert(name, "customer_pool", "claim");
	}
	await expect(a.assert("Bryan", "company", "release")).rejects.toThrow();
	await expect(a.assert("Bryan", "customer_pool", "delete")).rejects.toThrow();
	await expect(a.assert("Bryan", "customer_pool", "assign")).rejects.toThrow();
	await db.accessPolicy.update({
		where: { id: "workspace" },
		data: { enabled: false },
	});
	expect(await a.subordinateMailOwners("Cindy", "read")).toEqual([]);
	expect(await visible("Bryan")).toHaveLength(5);
});
