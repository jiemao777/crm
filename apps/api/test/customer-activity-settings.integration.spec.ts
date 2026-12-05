import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { timelineInput } from "../src/activities/activities.contracts";
import { ActivitiesService } from "../src/activities/activities.service";
import { CustomerActivitySettingsService } from "../src/companies/customer-activity-settings.service";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("customer activity mail follows the non-follower mail setting", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned activity settings",
			slug: "owned-activity-settings",
			createdAt: new Date(),
		},
	});
	for (const [id, role] of [
		["alice", "owner"],
		["bob", "member"],
	] as const) {
		await db.user.create({
			data: { id, name: id, email: `${id}-login@example.test` },
		});
		await db.member.create({
			data: {
				id: `member-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role,
				createdAt: new Date(),
			},
		});
	}
	const company = await db.company.create({
		data: { name: "Owned buyer", ownerId: "alice", customerType: "CUSTOMER" },
	});
	const contact = await db.contact.create({
		data: { firstName: "Buyer", companyId: company.id, ownerId: "alice" },
	});
	const publicCompany = await db.company.create({
		data: {
			name: "Owned public buyer",
			customerType: "CUSTOMER",
			poolState: "PUBLIC",
			poolEnteredAt: new Date(),
		},
	});
	const thread = async (
		key: string,
		userId: string,
		companyId: string,
		contactId: string | null,
	) => {
		const sentAt = new Date(Date.now() - 60_000);
		const row = await db.emailThread.create({
			data: {
				rootMessageId: `owned-${key}`,
				subject: `Thread ${key}`,
				firstMessageAt: sentAt,
				lastMessageAt: sentAt,
				messageCount: 1,
				companyId,
				contactId,
			},
		});
		await db.emailMessage.create({
			data: {
				threadId: row.id,
				rfcMessageId: `owned-${key}@example.test`,
				syncedByUserId: userId,
				direction: "INBOUND",
				fromEmail: "buyer@customer.test",
				recipients: [{ kind: "to", email: `${userId}@example.test` }],
				subject: `Thread ${key}`,
				body: "Owned fixture",
				snippet: `Snippet ${key}`,
				sentAt,
				syncs: {
					create: {
						userId,
						source: "gmail",
						direction: "INBOUND",
						inbox: true,
					},
				},
			},
		});
		if (contactId !== null || companyId === company.id)
			await db.activity.create({
				data: {
					type: "EMAIL",
					companyId,
					contactId,
					emailThreadId: row.id,
					occurredAt: sentAt,
					createdById: userId,
				},
			});
		return row;
	};
	const followerThread = await thread(
		"follower",
		"alice",
		company.id,
		contact.id,
	);
	const outsiderThread = await thread(
		"outsider",
		"bob",
		company.id,
		contact.id,
	);
	await thread("public", "alice", publicCompany.id, null);

	const activities = new ActivitiesService(db, new ActivityStampService(db));
	const threads = async (
		userId: string,
		anchor: { companyId: string } | { contactId: string },
	) =>
		(
			await activities.timeline(
				timelineInput.parse({ ...anchor, filter: "email" }),
				userId,
			)
		).entries
			.map((entry) => entry.emailThread?.id)
			.sort();
	const emailCount = async (userId: string) =>
		(await activities.timelineCounts({ companyId: company.id }, userId)).email;
	const pool = new CustomerPoolRouter(db);
	const poolMail = () =>
		pool.mail({ user: { id: "alice" } } as AuthedTrpcContext, {
			companyId: publicCompany.id,
			direction: "all",
			page: 1,
			pageSize: 20,
		});

	expect(await threads("alice", { companyId: company.id })).toEqual([
		followerThread.id,
	]);
	expect(await threads("bob", { companyId: company.id })).toEqual([]);
	expect(await threads("bob", { contactId: contact.id })).toEqual([]);
	expect(await emailCount("alice")).toBe(1);
	expect(await emailCount("bob")).toBe(0);
	const hidden = await poolMail();
	expect(hidden.enabled).toBe(false);
	expect(hidden.rows).toEqual([]);
	expect(hidden.total).toBe(0);

	await db.customerFollower.create({
		data: { companyId: company.id, userId: "bob" },
	});
	expect(await threads("bob", { companyId: company.id })).toEqual([
		outsiderThread.id,
	]);
	await db.customerFollower.delete({
		where: { companyId_userId: { companyId: company.id, userId: "bob" } },
	});

	const settings = new CustomerActivitySettingsService(db);
	await expect(
		settings.save("bob", { version: 1, nonFollowerMail: true }),
	).rejects.toThrow("没有访问客户动态设置的权限");
	expect(await settings.read("alice")).toEqual({
		nonFollowerMail: false,
		version: 1,
	});
	expect(
		await settings.save("alice", { version: 1, nonFollowerMail: true }),
	).toEqual({ nonFollowerMail: true, version: 2 });
	await expect(
		settings.save("alice", { version: 1, nonFollowerMail: false }),
	).rejects.toThrow("客户动态设置已变更，请重新加载");

	expect(await threads("bob", { companyId: company.id })).toEqual([
		outsiderThread.id,
	]);
	expect(await threads("bob", { contactId: contact.id })).toEqual([
		outsiderThread.id,
	]);
	expect(await threads("alice", { companyId: company.id })).toEqual([
		followerThread.id,
	]);
	expect(await emailCount("bob")).toBe(1);
	const shown = await poolMail();
	expect(shown.enabled).toBe(true);
	expect(shown.total).toBe(1);
	expect(shown.rows[0]?.subject).toBe("Thread public");

	expect(
		await settings.save("alice", { version: 2, nonFollowerMail: false }),
	).toEqual({ nonFollowerMail: false, version: 3 });
	expect(await threads("bob", { companyId: company.id })).toEqual([]);
	expect(
		await db.accessAudit.count({
			where: { action: "customer_activity_settings.save" },
		}),
	).toBe(2);
});
