import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { CompaniesService } from "../src/companies/companies.service";
import { CustomerActivitySettingsService } from "../src/companies/customer-activity-settings.service";
import { CustomerBulkFollowUpService } from "../src/companies/customer-bulk-follow-up.service";
import { CustomerDuplicateSettingsService } from "../src/companies/customer-duplicate-settings.service";
import { CustomerPoolOrganizationsService } from "../src/companies/customer-pool-organizations.service";
import { CustomerSchedulesService } from "../src/companies/customer-schedules.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

const grants = (bulk: boolean) => [
	{ resource: "company", action: "read", scope: "own" },
	{ resource: "followup", action: "create", scope: "own" },
	{ resource: "followup", action: "read", scope: "own" },
	...(bulk
		? [{ resource: "company", action: "bulk_followup", scope: "own" }]
		: []),
];

test("bulk follow-up writes one note per permitted customer atomically and idempotently", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned bulk follow-up",
			slug: "owned-bulk-follow-up",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({
		data: { id: "bulk-role", name: "Bulk", grants: grants(true) },
	});
	await db.accessRole.create({
		data: { id: "plain-role", name: "Plain", grants: grants(false) },
	});
	for (const [id, role] of [
		["alice", "bulk-role"],
		["bob", "plain-role"],
	] as const) {
		await db.user.create({
			data: { id, name: id, email: `${id}-login@example.test` },
		});
		await db.member.create({
			data: {
				id: `member-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId: id, roleIds: [role] } });
	}
	const first = await db.company.create({
		data: { name: "Owned first", ownerId: "alice", customerType: "CUSTOMER" },
	});
	const primary = await db.contact.create({
		data: { firstName: "Main", companyId: first.id, ownerId: "alice" },
	});
	await db.company.update({
		where: { id: first.id },
		data: { primaryContactId: primary.id },
	});
	const second = await db.company.create({
		data: { name: "Owned second", ownerId: "alice", customerType: "CUSTOMER" },
	});
	const foreign = await db.company.create({
		data: { name: "Owned foreign", ownerId: "bob", customerType: "CUSTOMER" },
	});
	const scoped = accessDatabase(db);
	const service = new CustomerBulkFollowUpService(
		scoped,
		new ActivityStampService(scoped),
		new CustomerSchedulesService(scoped),
	);
	const run = async (
		userId: string,
		input: Parameters<CustomerBulkFollowUpService["create"]>[1],
	) => {
		const context = await new AccessService(db).requestContext(
			userId,
			"companies.bulkFollowUp",
			true,
		);
		if (!context) throw Error("Scoped context required");
		return withAccess(context, () => service.create(userId, input));
	};
	const notes = () =>
		db.activity.findMany({
			where: { type: "NOTE" },
			orderBy: { companyId: "asc" },
			select: {
				companyId: true,
				contactId: true,
				body: true,
				createdById: true,
			},
		});

	const requestId = randomUUID();
	const input = {
		requestId,
		companyIds: [second.id, first.id],
		body: "Quoted the new price list",
	};
	expect(await run("alice", input)).toEqual({
		activityCount: 2,
		scheduleCount: 0,
	});
	const written = await notes();
	expect(written).toHaveLength(2);
	expect(written.find((row) => row.companyId === first.id)?.contactId).toBe(
		primary.id,
	);
	expect(written.find((row) => row.companyId === second.id)?.contactId).toBe(
		null,
	);
	expect(written.every((row) => row.createdById === "alice")).toBe(true);
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: second.id } }))
			.lastActivityAt,
	).not.toBeNull();

	expect(await run("alice", input)).toEqual({
		activityCount: 2,
		scheduleCount: 0,
	});
	expect(await notes()).toHaveLength(2);
	await expect(
		run("alice", { ...input, body: "Something else" }),
	).rejects.toThrow("重复请求的跟进内容不同");

	await expect(
		run("alice", {
			requestId: randomUUID(),
			companyIds: [first.id, foreign.id],
			body: "Should not land anywhere",
		}),
	).rejects.toThrow("所选客户不存在或没有批量写跟进权限");
	expect(await notes()).toHaveLength(2);

	await expect(
		run("bob", {
			requestId: randomUUID(),
			companyIds: [foreign.id],
			body: "No bulk permission",
		}),
	).rejects.toThrow("没有执行此操作的权限");
	expect(await notes()).toHaveLength(2);

	const scheduled = {
		requestId: randomUUID(),
		companyIds: [first.id, second.id],
		body: "Call back next week",
		nextFollowUp: { date: "2026-10-20", timezone: "Asia/Shanghai" },
	};
	expect(await run("alice", scheduled)).toEqual({
		activityCount: 2,
		scheduleCount: 2,
	});
	expect(await run("alice", scheduled)).toEqual({
		activityCount: 2,
		scheduleCount: 2,
	});
	const schedules = await db.customerSchedule.findMany({
		select: {
			companyId: true,
			isAllDay: true,
			startsAt: true,
			description: true,
		},
	});
	expect(schedules).toHaveLength(2);
	expect(schedules.every((row) => row.isAllDay)).toBe(true);
	expect(schedules[0]?.startsAt.toISOString()).toBe("2026-10-20T00:00:00.000Z");
	expect(schedules[0]?.description).toBe("Call back next week");
	expect(await notes()).toHaveLength(4);
	expect(
		await db.accessAudit.count({
			where: { action: "customer_followup.bulk_create" },
		}),
	).toBe(2);
	const rich = {
		requestId: randomUUID(),
		companyIds: [first.id],
		body: "Rich note",
		document: {
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{ type: "text", text: "Rich note", marks: [{ type: "bold" }] },
					],
				},
			],
		},
		mentionedUserIds: ["alice"],
		nextFollowUp: {
			date: "2026-10-21",
			timezone: "Asia/Shanghai",
			startsAt: "2026-10-21T08:30:00+08:00",
			endsAt: "2026-10-21T09:00:00+08:00",
		},
	};
	await run("alice", rich);
	expect(
		(await db.activity.findFirstOrThrow({ where: { body: "Rich note" } })).meta,
	).toMatchObject({ kind: "CUSTOMER_FOLLOWUP", mentionedUserIds: ["alice"] });
	expect(
		(
			await db.customerSchedule.findFirstOrThrow({
				where: { description: "Rich note" },
			})
		).isAllDay,
	).toBe(false);
	expect(
		(
			await db.customerSchedule.findFirstOrThrow({
				where: { description: "Rich note" },
			})
		).startsAt.toISOString(),
	).toBe("2026-10-21T00:30:00.000Z");
	const mentions = await service.mentionRows("alice");
	expect(mentions).toHaveLength(1);
	expect(await service.mentionRows("bob")).toHaveLength(0);
	await expect(service.markMentionRead("bob", mentions[0]!.id)).rejects.toThrow(
		"不存在",
	);
	await run("alice", rich);
	expect(await db.customerFollowUpMention.count()).toBe(1);
	await expect(
		run("alice", {
			...rich,
			requestId: randomUUID(),
			mentionedUserIds: ["bob"],
		}),
	).rejects.toThrow("不能读取");
	expect(await db.customerFollowUpMention.count()).toBe(1);
	await service.markMentionRead("alice", mentions[0]!.id);
	expect(await service.mentionRows("alice")).toHaveLength(0);
	await service.saveSnippets("alice", {
		snippets: ["Sent sample", "Asked for feedback"],
	});
	expect(await service.snippets("alice")).toEqual([
		"Sent sample",
		"Asked for feedback",
	]);
	expect(await service.snippets("bob")).toEqual([]);
	await expect(
		run("alice", {
			...rich,
			requestId: randomUUID(),
			document: {
				type: "doc",
				content: [
					{
						type: "paragraph",
						content: [
							{ type: "text", text: "Forged", marks: [{ type: "bold" }] },
						],
					},
				],
			},
		}),
	).rejects.toThrow("不一致");

	await db.customerDocument.createMany({
		data: [
			{ id: "image-first", companyId: first.id },
			{ id: "image-second", companyId: second.id },
			{ id: "image-foreign", companyId: foreign.id },
		].map((row) => ({
			...row,
			name: "photo.png",
			contentType: "image/png",
			byteSize: 100n,
			sha256: "a".repeat(64),
			storageKey: row.id,
			uploadedById: "alice",
			status: "READY",
		})),
	});
	const imageDoc = {
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "Photo" }] },
			{
				type: "paragraph",
				content: [
					{
						type: "image",
						attrs: { assetId: "image-first", alt: "photo.png" },
					},
				],
			},
		],
	};
	const photo = {
		requestId: randomUUID(),
		companyIds: [first.id, second.id],
		body: "Photo\n[photo.png]",
		document: imageDoc,
		attachments: [
			{ companyId: first.id, documentId: "image-first", inline: true },
			{
				companyId: second.id,
				documentId: "image-second",
				assetId: "image-first",
				inline: true,
			},
		],
	};
	await run("alice", photo);
	const photoRows = await db.activity.findMany({
		where: { body: photo.body },
		select: { companyId: true, meta: true },
	});
	expect(photoRows).toHaveLength(2);
	expect(
		JSON.stringify(photoRows.find((row) => row.companyId === second.id)?.meta),
	).toContain("image-second");
	await expect(
		run("alice", {
			...photo,
			requestId: randomUUID(),
			attachments: [
				{ companyId: first.id, documentId: "image-foreign", inline: true },
			],
		}),
	).rejects.toThrow("不属于");
	await expect(
		run("alice", {
			...photo,
			requestId: randomUUID(),
			attachments: [
				{ companyId: first.id, documentId: "image-first", inline: true },
			],
		}),
	).rejects.toThrow("尚未上传");
	await db.accessRole.update({
		where: { id: "bulk-role" },
		data: {
			grants: [
				...grants(true),
				{ resource: "settings", action: "read", scope: "all" },
				{ resource: "settings", action: "manage_customer", scope: "all" },
			],
		},
	});
	const settings = new CustomerActivitySettingsService(db);
	await settings.save("alice", { version: 1, nonFollowerMail: true });
	const duplicates = new CustomerDuplicateSettingsService(db);
	const duplicateConfig = (await duplicates.read("alice"))[0]!;
	await expect(duplicates.save("alice", duplicateConfig)).rejects.toThrow(
		"判重设置",
	);
	const organizations = new CustomerPoolOrganizationsService(db);
	await expect(
		organizations.create("alice", {
			name: "Forbidden group",
			userIds: ["alice"],
			settingsVersion: 0,
		}),
	).rejects.toThrow("管理公海分组");
	await db.accessRole.update({
		where: { id: "bulk-role" },
		data: {
			grants: [
				...grants(true),
				{ resource: "settings", action: "read", scope: "all" },
				{ resource: "settings", action: "manage_duplicate", scope: "all" },
			],
		},
	});
	await duplicates.save("alice", duplicateConfig);
	await expect(
		settings.save("alice", { version: 2, nonFollowerMail: false }),
	).rejects.toThrow("动态设置");
	await db.customerPoolGroup.createMany({
		data: [
			{ id: "own-public", name: "Own public", createdById: "alice" },
			{ id: "foreign-public", name: "Foreign public", createdById: "bob" },
		],
	});
	await db.customerPoolGroupMember.create({
		data: { groupId: "own-public", userId: "alice", addedById: "alice" },
	});
	await db.customerPoolOrganizationSettings.create({
		data: {
			id: WORKSPACE_ID,
			enabled: true,
			defaultGroupId: "foreign-public",
			updatedById: "alice",
		},
	});
	await db.accessRole.update({
		where: { id: "bulk-role" },
		data: {
			grants: [
				...grants(true),
				{ resource: "company", action: "create", scope: "all" },
				{ resource: "company", action: "assign", scope: "all" },
			],
		},
	});
	const companies = new CompaniesService(
		db,
		{ companyCreated: async () => {}, contactCreated: async () => {} } as never,
		{} as never,
		{ backfill: async () => {} } as never,
		{} as never,
		{} as never,
	);
	const createContext = async () => {
		const context = await new AccessService(db).requestContext(
			"alice",
			"companies.create",
			true,
		);
		if (!context) throw Error("Context missing");
		return context;
	};
	const createCompany = async (name: string) =>
		withAccess(await createContext(), () =>
			companies.create(
				{ name, domain: "", ownerId: null, poolGroupId: "foreign-public" },
				"alice",
			),
		);
	const publicGroups = async () =>
		withAccess(await createContext(), () =>
			companies.creationPoolGroups("alice", null),
		);
	expect((await publicGroups()).groups.map((group) => group.id)).toEqual([
		"own-public",
	]);
	await expect(createCompany("Denied public")).rejects.toThrow(
		"公共公海组建档",
	);
	await db.accessRole.update({
		where: { id: "bulk-role" },
		data: {
			grants: [
				...grants(true),
				{ resource: "company", action: "create", scope: "all" },
				{ resource: "company", action: "assign", scope: "all" },
				{
					resource: "company",
					action: "create_public_group_customer",
					scope: "all",
				},
			],
		},
	});
	expect((await publicGroups()).groups).toHaveLength(2);
	await createCompany("Allowed public");
	expect(
		await db.company.count({
			where: { name: "Allowed public", poolState: "PUBLIC" },
		}),
	).toBe(1);
}, 30000);
