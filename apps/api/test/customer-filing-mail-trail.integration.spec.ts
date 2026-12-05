import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { proposeCustomerFiling } from "../../agent/agent/lib/customer-filing-advice";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { timelineInput } from "../src/activities/activities.contracts";
import { ActivitiesService } from "../src/activities/activities.service";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { AiExtractService } from "../src/agent/ai-extract.service";
import { CustomerMailTrailService } from "../src/companies/customer-mail-trail.service";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import {
	adviceColumns,
	advicePreferenceInput,
	adviceRejectInput,
} from "../src/mail/customer-filing-advice.contracts";
import { CustomerFilingAdviceService } from "../src/mail/customer-filing-advice.service";
import { MailLeadIntakeService } from "../src/mail/mail-lead-intake.service";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("mail-backed filing suggestions and per-user customer rebuilds preserve permissions, history and opportunity boundaries", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned suggestions",
			slug: "owned-suggestions",
			createdAt: new Date(),
		},
	});
	for (const [id, role] of [
		["alice", "owner"],
		["bob", "member"],
	] as const) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id: `${id}-member`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role,
				createdAt: new Date(),
			},
		});
	}
	const sentAt = new Date(Date.now() - 60000);
	const makeMail = async (
		id: string,
		owner: string,
		companyId: string | null = null,
		dealId: string | null = null,
	) => {
		const thread = await db.emailThread.create({
			data: {
				id: `${id}-thread`,
				rootMessageId: `${id}-root`,
				firstMessageAt: sentAt,
				lastMessageAt: sentAt,
				messageCount: 1,
				companyId,
				dealId,
			},
		});
		const message = await db.emailMessage.create({
			data: {
				id,
				threadId: thread.id,
				rfcMessageId: `${id}@example.test`,
				direction: "INBOUND",
				syncedByUserId: owner,
				fromEmail: "buyer@buyer.test",
				recipients: [{ kind: "to", email: `${owner}@example.test` }],
				subject: id,
				body: "Signed by Buyer at Evidence company",
				sentAt,
			},
		});
		return { thread, message };
	};
	const source = await makeMail("source", "alice");
	const input = {
		threadId: source.thread.id,
		sourceMessageId: source.message.id,
		email: "buyer@buyer.test",
		personName: "Buyer",
		companyName: "Evidence company",
		domain: "buyer.test",
		trustLevel: "HIGH" as const,
		evidence: "Company and person stated in the message signature",
	};
	expect(await proposeCustomerFiling(input, "bob", db)).toMatchObject({
		proposed: false,
	});
	expect(
		await proposeCustomerFiling(
			{ ...input, companyName: "Invented company" },
			"alice",
			db,
		),
	).toMatchObject({ proposed: false });
	expect(
		await proposeCustomerFiling(
			{ ...input, email: "alice@example.test" },
			"alice",
			db,
		),
	).toMatchObject({ proposed: false });
	expect(
		await proposeCustomerFiling(
			{ ...input, email: "unproven@buyer.test" },
			"alice",
			db,
		),
	).toMatchObject({ proposed: false });
	const suggestion = await proposeCustomerFiling(input, "alice", db);
	expect(suggestion.proposed).toBe(true);
	expect(await db.company.count()).toBe(0);
	expect(await db.customerFilingAdvice.count()).toBe(1);
	await proposeCustomerFiling(input, "alice", db);
	expect(await db.customerFilingAdvice.count()).toBe(1);
	const advice = new CustomerFilingAdviceService(
		db,
		new MailLeadIntakeService(
			db,
			new AiExtractService(),
			new AgentTriggerService(db),
			new ActivityStampService(db),
		),
	);
	const listed = await advice.list("alice", {});
	expect(listed.total).toBe(1);
	expect(listed.rows[0]?.lastMail?.id).toBe("source");
	expect((await advice.list("bob", {})).total).toBe(0);
	expect((await advice.list("alice", { trustLevel: "LOW" })).total).toBe(0);
	expect((await advice.list("alice", { q: "EVIDENCE" })).total).toBe(1);
	const id = listed.rows[0]!.id;
	await expect(advice.reject("bob", { id, reason: 1 })).rejects.toThrow();
	expect(adviceRejectInput.safeParse({ id, reason: 5 }).success).toBe(false);
	const settings = {
		visibleColumns: ["email", "lastMail"] as (typeof adviceColumns)[number][],
		columnOrder: [...adviceColumns].reverse(),
		filters: advicePreferenceInput.shape.filters.parse({
			status: "REJECTED",
			direction: "asc",
			q: "buyer",
		}),
	};
	await advice.savePreferences("alice", settings);
	expect(await advice.preferences("alice")).toEqual(settings);
	await advice.reject("alice", {
		id,
		reason: 5,
		remark: "Owned review reason",
	});
	expect((await advice.list("alice", {})).total).toBe(0);
	expect(
		(await advice.list("alice", { status: "REJECTED", notAcceptTypes: [5] }))
			.rows[0]?.notAcceptRemark,
	).toBe("Owned review reason");
	expect(await proposeCustomerFiling(input, "alice", db)).toMatchObject({
		proposed: false,
	});
	await expect(
		advice.accept("alice", {
			id,
			fields: { email: input.email, companyName: input.companyName },
		}),
	).rejects.toThrow();
	const second = await makeMail("accept", "alice");
	await proposeCustomerFiling(
		{
			...input,
			threadId: second.thread.id,
			sourceMessageId: second.message.id,
		},
		"alice",
		db,
	);
	const acceptedId = (await advice.list("alice", {})).rows[0]!.id;
	const accepted = await advice.accept("alice", {
		id: acceptedId,
		fields: {
			email: input.email,
			companyName: input.companyName,
			firstName: "Buyer",
			domain: "buyer.test",
		},
	});
	expect(accepted.status).toBe("created");
	const acceptedRow = await db.customerFilingAdvice.findUniqueOrThrow({
		where: { id: acceptedId },
	});
	expect(acceptedRow.status).toBe("ACCEPTED");
	expect(acceptedRow.companyId).toBeTruthy();
	await db.customerFilingAdvice.update({
		where: { id: acceptedId },
		data: { status: "ACCEPTING", updatedAt: new Date(Date.now() - 360_000) },
	});
	expect(
		(
			await advice.accept("alice", {
				id: acceptedId,
				fields: { email: input.email, companyName: input.companyName },
			})
		).status,
	).toBe("already-linked");
	expect(
		(
			await db.customerFilingAdvice.findUniqueOrThrow({
				where: { id: acceptedId },
			})
		).status,
	).toBe("ACCEPTED");
	for (const trustLevel of ["LOW", "MEDIUM", "HIGH"] as const) {
		const graded = await makeMail(`graded-${trustLevel}`, "alice");
		await proposeCustomerFiling(
			{
				...input,
				threadId: graded.thread.id,
				sourceMessageId: graded.message.id,
				trustLevel,
			},
			"alice",
			db,
		);
	}
	expect(
		(
			await advice.list("alice", { sort: "trustLevel", direction: "desc" })
		).rows.map((row) => row.trustLevel),
	).toEqual(["HIGH", "MEDIUM", "LOW"]);
	const raceRow = (await advice.list("alice", { trustLevel: "LOW" })).rows[0]!;
	const raced = await Promise.allSettled([
		advice.accept("alice", {
			id: raceRow.id,
			fields: {
				email: input.email,
				companyName: input.companyName,
				domain: "buyer.test",
			},
		}),
		advice.reject("alice", { id: raceRow.id, reason: 1 }),
	]);
	expect(raced.filter((result) => result.status === "fulfilled").length).toBe(
		1,
	);
	expect(["ACCEPTED", "REJECTED"]).toContain(
		(
			await db.customerFilingAdvice.findUniqueOrThrow({
				where: { id: raceRow.id },
			})
		).status,
	);
	expect(
		(
			await db.emailThread.findUniqueOrThrow({
				where: { id: second.thread.id },
			})
		).companyId,
	).toBe(acceptedRow.companyId);
	const company = await db.company.create({
		data: {
			name: "Public fixture",
			customerType: "CUSTOMER",
			poolState: "PUBLIC",
			poolEnteredAt: new Date(),
			ownerId: null,
		},
	});
	const own = await makeMail("own-public", "alice", company.id);
	await makeMail("other-public", "bob", company.id);
	const deal = await db.deal.create({
		data: {
			name: "Existing opportunity",
			companyId: company.id,
			ownerId: "alice",
		},
	});
	await makeMail("deal-public", "alice", company.id, deal.id);
	await db.customerActivitySettings.create({
		data: { id: WORKSPACE_ID, nonFollowerMail: true, updatedById: "alice" },
	});
	const publicMail = await new CustomerPoolRouter(db).mail(
		{ user: { id: "alice" } } as AuthedTrpcContext,
		{ companyId: company.id, direction: "all", page: 1, pageSize: 30 },
	);
	expect(publicMail.rows.map((row) => row.id)).toEqual([own.message.id]);
	const privateDeal = await db.deal.create({
		data: {
			name: "Private existing opportunity",
			companyId: acceptedRow.companyId!,
			ownerId: "alice",
		},
	});
	const privateDealMail = await makeMail(
		"private-deal-mail",
		"alice",
		acceptedRow.companyId!,
		privateDeal.id,
	);
	const opportunityActivity = await db.activity.create({
		data: {
			type: "EMAIL",
			companyId: acceptedRow.companyId,
			dealId: privateDeal.id,
			emailThreadId: privateDealMail.thread.id,
			createdById: "alice",
		},
	});
	const manualOpportunityMail = await db.activity.create({
		data: {
			type: "EMAIL",
			companyId: acceptedRow.companyId,
			dealId: privateDeal.id,
			createdById: "alice",
		},
	});
	const ordinaryNote = await db.activity.create({
		data: {
			type: "NOTE",
			companyId: acceptedRow.companyId,
			dealId: privateDeal.id,
			createdById: "alice",
			body: "Keep ordinary customer followup",
		},
	});
	const activities = new ActivitiesService(db, new ActivityStampService(db));
	const privateTimeline = await activities.timeline(
		timelineInput.parse({ companyId: acceptedRow.companyId }),
		"alice",
	);
	expect(privateTimeline.entries.map((row) => row.id)).not.toContain(
		opportunityActivity.id,
	);
	expect(privateTimeline.entries.map((row) => row.id)).not.toContain(
		manualOpportunityMail.id,
	);
	expect(privateTimeline.entries.map((row) => row.id)).toContain(
		ordinaryNote.id,
	);
	const opportunityTimeline = await activities.timeline(
		timelineInput.parse({ dealId: privateDeal.id }),
		"alice",
	);
	expect(opportunityTimeline.entries.map((row) => row.id)).toContain(
		opportunityActivity.id,
	);
	await db.customerActivitySettings.update({
		where: { id: WORKSPACE_ID },
		data: { nonFollowerMail: false },
	});
	const trail = new CustomerMailTrailService(db);
	expect((await trail.status(company.id, "alice")).status).toBe("IDLE");
	await expect(trail.rebuild(company.id, "bob")).rejects.toThrow();
	const result = await trail.rebuild(company.id, "alice");
	expect(result.status).toBe("COMPLETE");
	expect(result.messageCount).toBe(1);
	expect(
		(await trail.list(company.id, "alice", 1, 30)).rows.map((row) => row.id),
	).toEqual([own.message.id]);
	await trail.rebuild(company.id, "alice");
	expect(
		await db.customerMailTrailEntry.count({ where: { companyId: company.id } }),
	).toBe(1);
	await db.customerMailTrailRebuild.update({
		where: { companyId_userId: { companyId: company.id, userId: "alice" } },
		data: { status: "FAILED", error: "Owned interrupted fixture" },
	});
	expect((await trail.status(company.id, "alice")).status).toBe("FAILED");
	expect((await trail.rebuild(company.id, "alice")).status).toBe("COMPLETE");
	await db.customerMailTrailRebuild.update({
		where: { companyId_userId: { companyId: company.id, userId: "alice" } },
		data: {
			status: "RUNNING",
			startedAt: new Date(Date.now() - 120_000),
			runToken: "owned-abandoned-run",
		},
	});
	expect((await trail.status(company.id, "alice")).retryable).toBe(true);
	await Promise.all([
		trail.rebuild(company.id, "alice"),
		trail.rebuild(company.id, "alice"),
	]);
	expect((await trail.status(company.id, "alice")).status).toBe("COMPLETE");
	expect(
		await db.customerMailTrailEntry.count({ where: { companyId: company.id } }),
	).toBe(1);
	await db.emailThread.update({
		where: { id: own.thread.id },
		data: { dealId: deal.id },
	});
	expect((await trail.list(company.id, "alice", 1, 30)).total).toBe(0);
	await db.emailThread.update({
		where: { id: own.thread.id },
		data: { dealId: null },
	});
	await db.activity.create({
		data: {
			companyId: company.id,
			dealId: deal.id,
			emailThreadId: own.thread.id,
			type: "EMAIL",
			createdById: "alice",
		},
	});
	expect((await trail.rebuild(company.id, "alice")).messageCount).toBe(0);
	const rollback = await makeMail("rollback-source", "alice");
	await db.emailMessage.update({
		where: { id: rollback.message.id },
		data: { fromEmail: "new@rollback.test" },
	});
	await proposeCustomerFiling(
		{
			...input,
			threadId: rollback.thread.id,
			sourceMessageId: rollback.message.id,
			email: "new@rollback.test",
		},
		"alice",
		db,
	);
	const rollbackAdvice = await db.customerFilingAdvice.findUniqueOrThrow({
		where: {
			userId_threadId_email: {
				userId: "alice",
				threadId: rollback.thread.id,
				email: "new@rollback.test",
			},
		},
	});
	const customerCount = await db.company.count();
	const taskCount = await db.agentTask.count();
	await db.$executeRawUnsafe(
		`CREATE FUNCTION owned_advice_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.email = 'new@rollback.test' AND NEW.status = 'ACCEPTED' THEN RAISE EXCEPTION 'Owned acceptance transaction failure'; END IF; RETURN NEW; END $$`,
	);
	await db.$executeRawUnsafe(
		`CREATE TRIGGER owned_advice_failure BEFORE UPDATE ON "customerFilingAdvice" FOR EACH ROW EXECUTE FUNCTION owned_advice_failure()`,
	);
	await expect(
		advice.accept("alice", {
			id: rollbackAdvice.id,
			fields: {
				email: "new@rollback.test",
				companyName: "Rollback company",
				domain: "rollback.test",
			},
		}),
	).rejects.toThrow();
	expect(await db.company.count()).toBe(customerCount);
	expect(await db.agentTask.count()).toBe(taskCount);
	expect(
		(
			await db.customerFilingAdvice.findUniqueOrThrow({
				where: { id: rollbackAdvice.id },
			})
		).status,
	).toBe("PENDING");
	expect(
		(
			await db.emailThread.findUniqueOrThrow({
				where: { id: rollback.thread.id },
			})
		).companyId,
	).toBeNull();
	await db.$executeRawUnsafe(
		`DROP TRIGGER owned_advice_failure ON "customerFilingAdvice"`,
	);
	await db.$executeRawUnsafe(`DROP FUNCTION owned_advice_failure()`);
	await db.$executeRawUnsafe(
		`CREATE FUNCTION owned_trail_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Owned rebuild transaction failure'; END $$`,
	);
	await db.$executeRawUnsafe(
		`CREATE TRIGGER owned_trail_failure BEFORE INSERT ON "customerMailTrailEntry" FOR EACH ROW EXECUTE FUNCTION owned_trail_failure()`,
	);
	await db.activity.deleteMany({ where: { emailThreadId: own.thread.id } });
	await expect(trail.rebuild(company.id, "alice")).rejects.toThrow();
	expect((await trail.status(company.id, "alice")).status).toBe("FAILED");
	await db.$executeRawUnsafe(
		`DROP TRIGGER owned_trail_failure ON "customerMailTrailEntry"`,
	);
	await db.$executeRawUnsafe(`DROP FUNCTION owned_trail_failure()`);
	expect((await trail.rebuild(company.id, "alice")).status).toBe("COMPLETE");
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	const scopedTrail = new CustomerMailTrailService(accessDatabase(db));
	const context = await new AccessService(db).requestContext(
		"alice",
		"customerMailTrail.list",
		false,
	);
	if (!context) throw Error("Scoped context required");
	expect(
		(
			await withAccess(context, () =>
				scopedTrail.list(company.id, "alice", 1, 30),
			)
		).total,
	).toBe(1);
	const group = await db.customerPoolGroup.create({
		data: { name: "Owned group", createdById: "alice" },
	});
	const outsideGroup = await db.customerPoolGroup.create({
		data: { name: "Outside group", createdById: "alice" },
	});
	await db.customerPoolGroupMember.create({
		data: { groupId: group.id, userId: "alice", addedById: "alice" },
	});
	await db.customerPoolOrganizationSettings.create({
		data: {
			id: WORKSPACE_ID,
			enabled: true,
			activeDuplicateScope: "POOL_GROUP",
			defaultGroupId: group.id,
			updatedById: "alice",
		},
	});
	await db.company.update({
		where: { id: company.id },
		data: { poolGroupId: group.id },
	});
	const outsideCompany = await db.company.create({
		data: {
			name: "Outside grouped public",
			customerType: "CUSTOMER",
			poolState: "PUBLIC",
			poolEnteredAt: new Date(),
			poolGroupId: outsideGroup.id,
		},
	});
	await makeMail("outside-group-owned-mail", "alice", outsideCompany.id);
	await expect(trail.rebuild(outsideCompany.id, "alice")).rejects.toThrow();
	await expect(
		withAccess(context, () =>
			scopedTrail.list(outsideCompany.id, "alice", 1, 30),
		),
	).rejects.toThrow();
	expect(
		(await withAccess(context, () => scopedTrail.rebuild(company.id, "alice")))
			.status,
	).toBe("COMPLETE");
	await db.customerPoolGroupMember.delete({
		where: { groupId_userId: { groupId: group.id, userId: "alice" } },
	});
	await expect(trail.list(company.id, "alice", 1, 30)).rejects.toThrow();
	await expect(
		withAccess(context, () => scopedTrail.status(company.id, "alice")),
	).rejects.toThrow();
	await db.user.update({
		where: { id: "alice" },
		data: { disabledAt: new Date() },
	});
	await expect(trail.status(company.id, "alice")).rejects.toThrow();
	await expect(advice.list("alice", {})).rejects.toThrow();
});
