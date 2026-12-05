import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { CustomerMailTrailService } from "../src/companies/customer-mail-trail.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned unopened Tips database required");

const day = 24 * 60 * 60 * 1000;

test("unopened tracked mail to customer contacts appears after two days", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Unopened",
			slug: "unopened",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: false } });
	for (const id of ["open-owner", "open-other"]) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "owner",
				createdAt: new Date(),
			},
		});
	}
	await db.company.create({
		data: {
			id: "open-company",
			name: "Open company",
			poolState: "PRIVATE",
			ownerId: "open-owner",
		},
	});
	await db.company.create({
		data: {
			id: "open-elsewhere",
			name: "Elsewhere",
			poolState: "PRIVATE",
			ownerId: "open-owner",
		},
	});
	await db.contact.create({
		data: {
			id: "open-contact",
			firstName: "Buyer",
			email: "buyer@client.test",
			companyId: "open-company",
		},
	});
	await db.contact.create({
		data: {
			id: "open-colleague",
			firstName: "Colleague",
			email: "colleague@client.test",
			companyId: "open-company",
		},
	});
	await db.contact.create({
		data: {
			id: "open-stranger",
			firstName: "Stranger",
			email: "stranger@other.test",
			companyId: "open-elsewhere",
		},
	});
	const now = Date.now();
	async function sent(
		id: string,
		options: {
			userId?: string;
			outcome?: "ACCEPTED" | "PARTIAL" | "REJECTED";
			accepted?: string[];
			ageDays?: number;
			opened?: boolean;
			tracked?: boolean;
		} = {},
	) {
		const at = new Date(now - (options.ageDays ?? 3) * day);
		await db.emailSendAttempt.create({
			data: {
				id,
				userId: options.userId ?? "open-owner",
				messageId: `${id}@example.test`,
				outcome: options.outcome ?? "ACCEPTED",
				accepted: options.accepted ?? ["buyer@client.test"],
				fromEmail: "open-owner@example.test",
				startedAt: at,
				finishedAt: at,
				archivedThreadId: null,
				snapshot: {
					to: [{ email: "buyer@client.test" }],
					cc: [],
					bcc: [],
					subject: `Subject ${id}`,
					body: "Synthetic",
					threadId: null,
					inReplyTo: null,
					references: null,
					senderOwnerId: options.userId ?? "open-owner",
				},
			},
		});
		if (options.tracked === false) return;
		await db.mailTracking.create({
			data: {
				id: `${id}-tracking`,
				userId: options.userId ?? "open-owner",
				attemptId: id,
				token: `${id}-token`,
				recipients: [{ email: "buyer@client.test" }],
				openCount: options.opened ? 1 : 0,
				firstOpenedAt: options.opened ? at : null,
				lastOpenedAt: options.opened ? at : null,
				...(options.opened ? { events: { create: { openedAt: at } } } : {}),
			},
		});
	}
	await sent("eligible-old", { ageDays: 30 });
	await sent("eligible-partial", {
		outcome: "PARTIAL",
		accepted: ["BUYER@Client.Test", "nobody@else.test"],
		ageDays: 5,
	});
	await sent("eligible-colleague", {
		accepted: ["colleague@client.test", "buyer@client.test"],
		ageDays: 4,
	});
	await sent("too-new", { ageDays: 1 });
	await sent("opened", { opened: true });
	await sent("rejected", { outcome: "REJECTED" });
	await sent("untracked", { tracked: false });
	await sent("foreign", { userId: "open-other" });
	await sent("other-customer", { accepted: ["stranger@other.test"] });
	for (let index = 0; index < 9; index++)
		await sent(`page-${index}`, { ageDays: 10 + index });
	const service = new CustomerMailTrailService(db);
	const first = await service.unopenedTips("open-company", "open-owner");
	expect(first.total).toBe(12);
	expect(first.rows).toHaveLength(10);
	expect(first.rows.slice(0, 3).map((row) => row.trackingId)).toEqual([
		"eligible-colleague-tracking",
		"eligible-partial-tracking",
		"page-0-tracking",
	]);
	expect(first.rows[0]?.recipients).toEqual([
		"buyer@client.test",
		"colleague@client.test",
	]);
	expect(first.rows[1]?.recipients).toEqual(["buyer@client.test"]);
	expect(first.rows[1]?.subject).toBe("Subject eligible-partial");
	expect(first.nextCursor).toBeTruthy();
	const second = await service.unopenedTips(
		"open-company",
		"open-owner",
		first.nextCursor ?? undefined,
	);
	expect(second.total).toBe(12);
	expect(second.rows.map((row) => row.trackingId)).toEqual([
		"page-8-tracking",
		"eligible-old-tracking",
	]);
	expect(second.nextCursor).toBeNull();
	const ids = [...first.rows, ...second.rows].map((row) => row.trackingId);
	expect(new Set(ids).size).toBe(12);
	for (const excluded of [
		"too-new",
		"opened",
		"rejected",
		"untracked",
		"foreign",
		"other-customer",
	])
		expect(ids).not.toContain(`${excluded}-tracking`);
	expect((await service.unopenedTips("open-company", "open-other")).total).toBe(
		1,
	);
	expect(
		(await service.unopenedTips("open-elsewhere", "open-owner")).total,
	).toBe(1);
	await expect(
		service.unopenedTips("open-company", "open-owner", "not-a-cursor"),
	).rejects.toThrow("Tips 分页已失效");
	await expect(
		service.unopenedTips(
			"open-elsewhere",
			"open-owner",
			first.nextCursor ?? undefined,
		),
	).rejects.toThrow("Tips 分页已失效");
	await db.company.update({
		where: { id: "open-company" },
		data: {
			poolState: "PUBLIC",
			ownerId: null,
			poolEnteredAt: new Date(),
			poolEntryMethod: "MANUAL",
		},
	});
	await expect(
		service.unopenedTips("open-company", "open-owner"),
	).rejects.toThrow("公海联系人已隐藏");
	await db.customerPoolSettings.create({
		data: {
			id: WORKSPACE_ID,
			showContactsInPool: true,
			cooldownEnabled: false,
			showHistoricalDealsAfterClaim: false,
			releaseReasonRequired: false,
			hideDisabledWhitelistMembers: false,
			timezone: "UTC",
		},
	});
	expect((await service.unopenedTips("open-company", "open-owner")).total).toBe(
		12,
	);
	await db.mailTrackingEvent.create({
		data: { trackingId: "eligible-old-tracking" },
	});
	expect((await service.unopenedTips("open-company", "open-owner")).total).toBe(
		11,
	);
});
