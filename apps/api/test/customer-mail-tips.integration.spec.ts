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
	throw Error("Owned Tips database required");

test("real customer mail work paginates and preserves read boundaries", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Tips",
			slug: "tips",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: false } });
	for (const id of ["tips-owner", "tips-other"]) {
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
	for (const [id, poolState, ownerId] of [
		["tips-company", "PRIVATE", "tips-owner"],
		["tips-other-company", "PRIVATE", "tips-other"],
		["tips-public", "PUBLIC", null],
	] as const) {
		await db.company.create({
			data: {
				id,
				name: id,
				poolState,
				ownerId,
				...(poolState === "PUBLIC"
					? { poolEnteredAt: new Date(), poolEntryMethod: "MANUAL" as const }
					: {}),
			},
		});
	}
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
	const old = new Date("2026-01-01T00:00:00Z");
	const future = new Date("2099-01-01T00:00:00Z");
	async function fixture(
		id: string,
		companyId = "tips-company",
		mode = "reply",
	) {
		await db.emailThread.create({
			data: {
				id,
				companyId,
				rootMessageId: id,
				firstMessageAt: old,
				lastMessageAt: future,
				subject: "Hidden thread subject",
			},
		});
		if (mode !== "no-mail")
			await db.emailMessage.create({
				data: {
					id: `${id}-mail`,
					threadId: id,
					rfcMessageId: id,
					syncedByUserId: mode === "foreign-mail" ? "tips-other" : "tips-owner",
					direction: "INBOUND",
					fromEmail: "buyer@example.test",
					fromName: "Visible buyer",
					subject: `Visible ${id}`,
					recipients: [],
					sentAt: old,
					deletedAt: mode === "deleted" ? old : null,
					syncs: {
						create: {
							userId: mode === "foreign-mail" ? "tips-other" : "tips-owner",
							source: "gmail",
							direction: "INBOUND",
							inbox: true,
							providerDeletedAt: mode === "provider-deleted" ? old : null,
						},
					},
				},
			});
		if (mode === "trash")
			await db.mailPersonalState.create({
				data: {
					userId: "tips-owner",
					messageId: `${id}-mail`,
					isRead: false,
					starred: false,
					deletedAt: old,
				},
			});
		await db.mailWork.create({
			data: {
				threadId: id,
				ownerId: mode === "foreign-owner" ? "tips-other" : "tips-owner",
				enrolledAt: old,
				status:
					mode === "done"
						? "DONE"
						: mode === "waiting" || mode === "future"
							? "WAITING"
							: "NEEDS_REPLY",
				followUpAt:
					mode === "waiting" || mode === "both"
						? old
						: mode === "future"
							? future
							: null,
				snoozedUntil: mode === "snoozed" ? future : null,
			},
		});
	}
	for (let index = 0; index < 23; index++)
		await fixture(
			`tips-page-${String(index).padStart(2, "0")}`,
			"tips-company",
			index === 0 ? "waiting" : index === 1 ? "both" : "reply",
		);
	for (const mode of [
		"done",
		"snoozed",
		"future",
		"foreign-owner",
		"no-mail",
		"foreign-mail",
		"deleted",
		"provider-deleted",
		"trash",
	])
		await fixture(`tips-excluded-${mode}`, "tips-company", mode);
	await fixture("tips-public-work", "tips-public");
	await db.emailMessage.create({
		data: {
			id: "tips-hidden-newer",
			threadId: "tips-page-22",
			rfcMessageId: "tips-hidden-newer",
			syncedByUserId: "tips-other",
			direction: "INBOUND",
			fromEmail: "secret@example.test",
			subject: "Secret newer mail",
			recipients: [],
			sentAt: future,
		},
	});
	const before = await db.mailWork.findMany({ orderBy: { threadId: "asc" } });
	const service = new CustomerMailTrailService(db);
	const first = await service.tips("tips-company", "tips-owner");
	expect(first.total).toBe(23);
	expect(first.rows).toHaveLength(10);
	expect(first.rows[0]?.message?.subject).toBe("Visible tips-page-22");
	expect(first.rows.every((row) => row.needsReply && !row.overdue)).toBe(true);
	if (!first.nextCursor) throw Error("Second page missing");
	const second = await service.tips(
		"tips-company",
		"tips-owner",
		first.nextCursor,
	);
	expect(second.rows).toHaveLength(10);
	expect(second.total).toBe(23);
	if (!second.nextCursor) throw Error("Final page missing");
	const last = await service.tips(
		"tips-company",
		"tips-owner",
		second.nextCursor,
	);
	expect(last.rows).toHaveLength(3);
	expect(last.nextCursor).toBeNull();
	expect(
		last.rows.find((row) => row.threadId === "tips-page-00"),
	).toMatchObject({ needsReply: false, overdue: true });
	expect(
		last.rows.find((row) => row.threadId === "tips-page-01"),
	).toMatchObject({ needsReply: true, overdue: true });
	expect(
		new Set(
			[...first.rows, ...second.rows, ...last.rows].map((row) => row.threadId),
		).size,
	).toBe(23);
	expect((await service.tips("tips-other-company", "tips-owner")).rows).toEqual(
		[],
	);
	await expect(
		service.tips("tips-other-company", "tips-owner", first.nextCursor),
	).rejects.toThrow("分页");
	await expect(
		service.tips("tips-company", "tips-other", first.nextCursor),
	).rejects.toThrow("分页");
	await expect(
		service.tips("tips-company", "tips-owner", "broken"),
	).rejects.toThrow("分页");
	expect((await service.tips("tips-public", "tips-owner")).total).toBe(1);
	expect(await db.mailWork.findMany({ orderBy: { threadId: "asc" } })).toEqual(
		before,
	);
	expect(await db.customerMailTrailRebuild.count()).toBe(0);
	await db.customerPoolSettings.update({
		where: { id: WORKSPACE_ID },
		data: { showContactsInPool: false },
	});
	await expect(service.tips("tips-public", "tips-owner")).rejects.toThrow(
		"联系人已隐藏",
	);
	await db.accessPolicy.update({
		where: { id: WORKSPACE_ID },
		data: { enabled: true },
	});
	await db.member.update({
		where: { id: "tips-owner" },
		data: { role: "member" },
	});
	await db.accessRole.create({
		data: {
			id: "tips-role",
			name: "Tips reader",
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "mail", action: "read", scope: "own" },
			],
		},
	});
	await db.accessMember.create({
		data: { userId: "tips-owner", roleIds: ["tips-role"] },
	});
	expect((await service.tips("tips-company", "tips-owner")).total).toBe(23);
	await expect(
		service.tips("tips-other-company", "tips-owner"),
	).rejects.toThrow("不可见");
	await expect(service.tips("tips-public", "tips-owner")).rejects.toThrow(
		"公海",
	);
	await db.accessRole.update({
		where: { id: "tips-role" },
		data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
	});
	await expect(service.tips("tips-company", "tips-owner")).rejects.toThrow();
	await db.accessRole.update({
		where: { id: "tips-role" },
		data: { grants: [{ resource: "mail", action: "read", scope: "own" }] },
	});
	await expect(service.tips("tips-company", "tips-owner")).rejects.toThrow();
	await db.user.update({
		where: { id: "tips-owner" },
		data: { disabledAt: new Date() },
	});
	await expect(service.tips("tips-company", "tips-owner")).rejects.toThrow();
});
