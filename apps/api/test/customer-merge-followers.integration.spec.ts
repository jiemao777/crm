import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { type Prisma, PrismaClient } from "@crm/db";
import { assertStoredCustomerPoolOwnership } from "@crm/db/customer-duplicate-check";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { accessDatabase } from "../src/access/access-database";
import { CompaniesService } from "../src/companies/companies.service";
import { CustomerPoolOrganizationsService } from "../src/companies/customer-pool-organizations.service";
import { ContactsService } from "../src/contacts/contacts.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("merging customers carries followers to the main customer as OKKI does", async () => {
	const require = createRequire(
		new URL("../../../packages/db/package.json", import.meta.url),
	);
	const { PrismaPg } = require("@prisma/adapter-pg");
	const raw = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }),
		log: [] as Prisma.LogDefinition[],
	});
	const db = accessDatabase(raw);
	const companies = new CompaniesService(
		db,
		{ companyCreated: async () => {}, contactCreated: async () => {} } as never,
		{} as never,
		{ backfill: async () => {} } as never,
		{} as never,
		{} as never,
	);
	try {
		await raw.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned merge followers",
				slug: "owned-merge-followers",
				createdAt: new Date(),
			},
		});
		const people = ["writer", "alice", "bob", "carol", "dave", "erin", "frank"];
		await raw.user.createMany({
			data: people.map((id) => ({
				id,
				name: `Name ${id}`,
				email: `${id}@example.test`,
				disabledAt: id === "dave" ? new Date() : null,
			})),
		});
		await raw.member.createMany({
			data: people.map((id) => ({
				id: `member-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: id === "writer" ? "admin" : "member",
				createdAt: new Date(),
			})),
		});
		await raw.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true },
		});
		await raw.accessRole.create({
			data: {
				id: "merge-role",
				name: "Merge",
				grants: ["read", "update", "merge"].map((action) => ({
					resource: "company",
					action,
					scope: "all",
				})),
			},
		});
		await raw.accessMember.create({
			data: { userId: "writer", roleIds: ["merge-role"] },
		});
		const company = (
			id: string,
			ownerId: string,
			followers: string[],
			extra: Record<string, unknown> = {},
		) =>
			raw.company.create({
				data: {
					id,
					name: `Company ${id}`,
					ownerId,
					customerType: "CUSTOMER",
					followingMembers: {
						create: followers.map((userId) => ({ userId })),
					},
					...extra,
				},
			});
		const followersOf = async (companyId: string) =>
			(
				await raw.customerFollower.findMany({
					where: { companyId },
					select: { userId: true },
				})
			)
				.map((row) => row.userId)
				.sort();
		const mergeAll = async (
			keepId: string,
			mergeIds: string[],
			addFollowersToPoolGroup?: boolean,
		) => {
			const preview = await companies.mergeBatchPreview(
				{ keepId, mergeIds },
				"writer",
			);
			const result = await companies.mergeBatch(
				{
					keepId,
					mergeIds,
					expected: preview.expected,
					fields: [],
					...(addFollowersToPoolGroup === undefined
						? {}
						: { addFollowersToPoolGroup }),
				},
				"writer",
			);
			return { preview, result };
		};

		await company("keep", "alice", ["erin"]);
		await raw.contact.create({
			data: {
				id: "history-contact",
				firstName: "Before",
				lastName: "Old",
				email: "before@example.test",
				phone: "1",
				title: "Buyer",
				nickname: "Old nick",
				companyId: "keep",
				ownerId: "alice",
			},
		});
		const contacts = new ContactsService(
			db,
			{} as never,
			{} as never,
			{} as never,
			{} as never,
		);
		await contacts.update(
			"history-contact",
			{
				firstName: " After ",
				lastName: "New",
				nickname: "New nick",
				email: "AFTER@example.test",
				phone: " 2 ",
				title: "Manager",
				facebookUrl: "https://example.test/profile",
				linkedinUrl: "https://example.test/linkedin",
				twitterUrl: "https://example.test/twitter",
				githubUrl: "https://example.test/github",
				gender: "other",
				notes: "Notes",
			},
			"writer",
		);
		const history = await raw.customerHistoryEvent.findFirstOrThrow({
			where: { contactId: "history-contact", kind: "CONTACT_EDIT" },
		});
		expect(history.actorName).toBe("Name writer");
		expect(history.changes).toMatchObject([
			{ field: "firstName", before: "Before", after: "After" },
			{ field: "lastName", before: "Old", after: "New" },
			{ field: "nickname", before: "Old nick", after: "New nick" },
			{
				field: "email",
				before: "before@example.test",
				after: "after@example.test",
			},
			{ field: "phone", before: "1", after: "2" },
			{ field: "title", before: "Buyer", after: "Manager" },
			{ field: "facebookUrl", before: null },
			{ field: "linkedinUrl", before: null },
			{ field: "twitterUrl", before: null },
			{ field: "githubUrl", before: null },
			{ field: "gender", before: null, after: "other" },
			{ field: "notes", before: null, after: "Notes" },
		]);
		await contacts.update(
			"history-contact",
			{ firstName: "After", phone: "2" },
			"writer",
		);
		expect(
			await raw.customerHistoryEvent.count({
				where: { contactId: "history-contact", kind: "CONTACT_EDIT" },
			}),
		).toBe(1);
		await raw.$executeRawUnsafe(
			`CREATE FUNCTION reject_contact_history_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.kind = 'CONTACT_EDIT' THEN RAISE EXCEPTION 'owned history rejection'; END IF; RETURN NEW; END $$`,
		);
		await raw.$executeRawUnsafe(
			`CREATE TRIGGER reject_contact_history_test BEFORE INSERT ON "customerHistoryEvent" FOR EACH ROW EXECUTE FUNCTION reject_contact_history_test()`,
		);
		await expect(
			contacts.update("history-contact", { firstName: "Rollback" }, "writer"),
		).rejects.toThrow();
		expect(
			(
				await raw.contact.findUniqueOrThrow({
					where: { id: "history-contact" },
				})
			).firstName,
		).toBe("After");
		expect(
			await raw.customerHistoryEvent.count({
				where: { contactId: "history-contact", kind: "CONTACT_EDIT" },
			}),
		).toBe(1);
		await raw.$executeRawUnsafe(
			`DROP TRIGGER reject_contact_history_test ON "customerHistoryEvent"`,
		);
		await raw.$executeRawUnsafe(`DROP FUNCTION reject_contact_history_test()`);
		await company("source", "bob", ["carol", "dave", "erin"]);
		await raw.customerCapacityLimit.create({
			data: { userId: "carol", quantity: 1 },
		});
		const plain = await companies.mergeBatchPreview(
			{ keepId: "keep", mergeIds: ["source"] },
			"writer",
		);
		expect(plain.following.groupCheck).toBe(false);
		expect(
			plain.following.followers
				.map((entry) => `${entry.userId}:${entry.from}:${entry.status}`)
				.sort(),
		).toEqual(
			[
				"alice:KEEP:RETAINED",
				"erin:KEEP:RETAINED",
				"bob:MERGE:CARRIED",
				"carol:MERGE:CARRIED",
				"dave:MERGE:INACTIVE",
			].sort(),
		);
		expect(
			plain.following.followers.find((entry) => entry.userId === "alice"),
		).toMatchObject({ owner: true, name: "Name alice", groupCompatible: null });
		const versionBefore = (
			await raw.company.findUniqueOrThrow({ where: { id: "keep" } })
		).followingVersion;
		await mergeAll("keep", ["source"]);
		expect(await raw.company.count({ where: { id: "source" } })).toBe(0);
		expect(await followersOf("keep")).toEqual(["bob", "carol", "erin"]);
		const kept = await raw.company.findUniqueOrThrow({ where: { id: "keep" } });
		expect(kept.ownerId).toBe("alice");
		expect(kept.followingVersion).toBe(versionBefore + 1);
		const audit = await raw.accessAudit.findFirstOrThrow({
			where: { action: "customer.merge", targetId: "keep" },
		});
		expect(audit.after).toMatchObject({
			following: {
				carriedFollowerIds: ["bob", "carol"],
				addedToPoolGroupIds: [],
				droppedFollowerIds: ["dave"],
			},
		});

		await company("lead-keep", "alice", [], { customerType: "LEAD" });
		await company("lead-source", "bob", [], { customerType: "LEAD" });
		const lead = await mergeAll("lead-keep", ["lead-source"]);
		expect(
			lead.preview.following.followers.find((entry) => entry.userId === "bob")
				?.status,
		).toBe("LEAD_NOT_SUPPORTED");
		expect(await followersOf("lead-keep")).toEqual([]);

		await raw.customerPoolGroup.createMany({
			data: [
				{ id: "group-one", name: "Group one", createdById: "writer" },
				{ id: "group-two", name: "Group two", createdById: "writer" },
			],
		});
		await raw.customerPoolGroupMember.createMany({
			data: [
				{ groupId: "group-one", userId: "alice", addedById: "writer" },
				{ groupId: "group-two", userId: "frank", addedById: "writer" },
				{ groupId: "group-one", userId: "erin", addedById: "writer" },
				{ groupId: "group-two", userId: "erin", addedById: "writer" },
			],
		});
		await raw.customerPoolOrganizationSettings.create({
			data: {
				enabled: true,
				activeDuplicateScope: "POOL_GROUP",
				defaultGroupId: "group-one",
				updatedById: "writer",
			},
		});
		await company("pool-keep", "alice", [], { poolGroupId: "group-one" });
		await company("pool-source", "frank", ["erin"], {
			poolGroupId: "group-two",
		});
		const pooled = await companies.mergeBatchPreview(
			{ keepId: "pool-keep", mergeIds: ["pool-source"] },
			"writer",
		);
		expect(pooled.following.groupCheck).toBe(true);
		expect(
			Object.fromEntries(
				pooled.following.followers.map((entry) => [
					entry.userId,
					entry.groupCompatible,
				]),
			),
		).toEqual({ alice: true, frank: false, erin: true });
		const groupVersion = (
			await raw.customerPoolGroup.findUniqueOrThrow({
				where: { id: "group-one" },
			})
		).version;
		await companies.mergeBatch(
			{
				keepId: "pool-keep",
				mergeIds: ["pool-source"],
				expected: pooled.expected,
				fields: [],
				addFollowersToPoolGroup: false,
			},
			"writer",
		);
		expect(await raw.company.count({ where: { id: "pool-source" } })).toBe(0);
		expect(await followersOf("pool-keep")).toEqual(["erin", "frank"]);
		expect(
			(
				await raw.customerPoolOwnershipReview.findUniqueOrThrow({
					where: { companyId: "pool-keep" },
				})
			).status,
		).toBe("PENDING");
		expect(await raw.accessRecordShare.count()).toBe(0);
		expect(await raw.customerResourceShare.count()).toBe(0);
		await raw.$transaction((tx) =>
			assertStoredCustomerPoolOwnership(tx, "pool-keep"),
		);
		await raw.user.update({
			where: { id: "frank" },
			data: { disabledAt: new Date() },
		});
		await expect(
			raw.$transaction((tx) =>
				assertStoredCustomerPoolOwnership(tx, "pool-keep"),
			),
		).rejects.toThrow("不属于当前公海组");
		await raw.user.update({
			where: { id: "frank" },
			data: { disabledAt: null },
		});
		await raw.customerFollower.create({
			data: { companyId: "pool-keep", userId: "bob" },
		});
		await expect(
			raw.$transaction((tx) =>
				assertStoredCustomerPoolOwnership(tx, "pool-keep"),
			),
		).rejects.toThrow("不属于当前公海组");
		await raw.customerFollower.delete({
			where: { companyId_userId: { companyId: "pool-keep", userId: "bob" } },
		});
		const reviews = new CustomerPoolOrganizationsService(db);
		const listed = await reviews.ownershipReviews("writer", { page: 0 });
		expect(listed.total).toBe(1);
		expect(listed.items[0]?.companyId).toBe("pool-keep");
		expect(
			await raw.customerPoolGroupMember.count({
				where: { groupId: "group-one", userId: "frank" },
			}),
		).toBe(0);
		const review = listed.items[0]!;
		await reviews.ownershipResolve("writer", {
			action: "ADD_FOLLOWERS_TO_GROUP",
			settingsVersion: listed.settingsVersion,
			companyId: review.companyId,
			reviewVersion: review.reviewVersion,
			companyUpdatedAt: review.companyUpdatedAt,
			poolVersion: review.poolVersion,
			followingVersion: review.followingVersion,
		});
		expect(
			(
				await raw.customerPoolOwnershipReview.findUniqueOrThrow({
					where: { companyId: "pool-keep" },
				})
			).status,
		).toBe("RESOLVED");
		expect(await followersOf("pool-keep")).toEqual(["erin", "frank"]);
		expect(
			await raw.customerPoolGroupMember.count({
				where: { groupId: "group-one", userId: "frank" },
			}),
		).toBe(1);
		expect(
			(
				await raw.customerPoolGroup.findUniqueOrThrow({
					where: { id: "group-one" },
				})
			).version,
		).toBe(groupVersion + 1);
		expect(
			await raw.customerPoolGroupMember.count({
				where: { groupId: "group-two", userId: "frank" },
			}),
		).toBe(1);
	} finally {
		await raw.$disconnect();
	}
});
