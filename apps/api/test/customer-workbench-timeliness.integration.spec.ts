import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { DashboardService } from "../src/dashboard/dashboard.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("workbench timeliness counts personal follow-up and reply tasks by deadline", async () => {
	const now = new Date("2026-10-15T12:00:00Z");
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned timeliness",
			slug: "owned-timeliness",
			createdAt: now,
		},
	});
	await db.user.create({
		data: {
			id: "alice",
			name: "alice",
			email: "alice-timeliness@example.test",
		},
	});
	await db.member.create({
		data: {
			id: "member-alice",
			userId: "alice",
			organizationId: WORKSPACE_ID,
			role: "owner",
			createdAt: now,
		},
	});
	await db.company.create({
		data: {
			id: "owned-company",
			name: "Owned timeliness buyer",
			ownerId: "alice",
			customerType: "CUSTOMER",
		},
	});
	const followRule = await db.customerFollowTaskRule.create({
		data: {
			name: "Owned follow rule",
			description: "Owned follow rule",
			enabled: true,
			executorMode: "MEMBER",
			memberIds: ["member-alice"],
			target: {},
			days: 1,
			reminderDays: 1,
			createdById: "alice",
			configuredById: "alice",
		},
	});
	const replyRule = await db.customerMailReplyTaskRule.create({
		data: {
			name: "Owned reply rule",
			description: "Owned reply rule",
			enabled: true,
			executorMode: "MEMBER",
			memberIds: ["member-alice"],
			target: {},
			effectiveTime: {},
			deadlineMinutes: 1440,
			reminderMinutes: 60,
			createdById: "alice",
			configuredById: "alice",
		},
	});
	const due = new Date("2026-10-10T09:00:00Z");
	const base = {
		basisAt: due,
		reminderAt: due,
		ruleVersion: 1,
	};
	const replyBase = {
		reminderAt: due,
		ruleVersion: 1,
	};
	await db.customerFollowTask.createMany({
		data: [
			{
				...base,
				ruleId: followRule.id,
				executorId: "alice",
				dueAt: due,
				status: "COMPLETED",
				completedAt: due,
				completionSource: "OWNED_TEST",
			},
			{
				...base,
				ruleId: followRule.id,
				executorId: "alice",
				dueAt: due,
				status: "COMPLETED",
				completedAt: new Date("2026-10-12T09:00:00Z"),
				completionSource: "OWNED_TEST",
			},
			{ ...base, ruleId: followRule.id, executorId: "alice", dueAt: due },
			{
				...base,
				ruleId: followRule.id,
				executorId: "alice",
				dueAt: new Date("2026-10-30T09:00:00Z"),
			},
		],
	});
	await db.customerMailReplyTask.createMany({
		data: [
			{
				...replyBase,
				ruleId: replyRule.id,
				executorId: "alice",
				companyId: "owned-company",
				inboundSyncKey: "owned-inbound-1",
				sourceMessageId: "owned-message-1",
				sourceRfcMessageId: "owned-rfc-1",
				sourceMailboxOwnerId: "alice",
				receivedAt: due,
				dueAt: due,
				status: "COMPLETED",
				completedAt: due,
			},
			{
				...replyBase,
				ruleId: replyRule.id,
				executorId: "alice",
				companyId: "owned-company",
				inboundSyncKey: "owned-inbound-2",
				sourceMessageId: "owned-message-2",
				sourceRfcMessageId: "owned-rfc-2",
				sourceMailboxOwnerId: "alice",
				receivedAt: due,
				dueAt: due,
			},
		],
	});

	const service = new DashboardService(db);
	const summary = await service.summary("alice", { scope: "me" }, now);
	expect(summary.timeliness.windowDays).toBe(30);
	expect(summary.timeliness.followUp).toEqual({
		onTime: 1,
		late: 1,
		overdue: 1,
		rate: 1 / 3,
	});
	expect(summary.timeliness.mailReply).toEqual({
		onTime: 1,
		late: 0,
		overdue: 1,
		rate: 1 / 2,
	});
});
