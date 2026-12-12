import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, EnrichmentStatus } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { assertAgentWrite, taskAccessAllowed } from "../agent/lib/access";
import { withBrandWrite } from "../agent/lib/brand";
import { failPendingTask } from "../agent/lib/enrichment";
import { fileMailThread } from "../agent/lib/mail-intake";
import createTool from "../agent/tools/create_company";
import { recordJobChange } from "../agent/tools/record_job_change";
import { recordCompanyResearch } from "../agent/tools/research_company";
import inquiryTool from "../agent/tools/write_inquiry_intelligence";
import { requireIsolatedTaskDatabase } from "./support/isolated-task-database";

test("job changes roll back together and terminal tasks cannot update inquiries or create customers", async () => {
	requireIsolatedTaskDatabase();
	const suffix = randomUUID();
	const userId = `write-user-${suffix}`;
	const contactId = `write-contact-${suffix}`;
	const oldCompanyId = `write-old-${suffix}`;
	const newCompanyId = `write-new-${suffix}`;
	const taskId = `write-task-${suffix}`;
	const dealId = `write-deal-${suffix}`;
	const creationName = `write-creation-${suffix}`;
	const threadId = `write-thread-${suffix}`;
	const newThreadId = `write-new-thread-${suffix}`;
	const newEmail = `write.new.${suffix}@example.test`;
	const intakeName = `write-intake-${suffix}`;
	const session = {
		auth: { current: { principalType: "service", attributes: { taskId } } },
	};
	const writeInquiry = inquiryTool.execute;
	const createCompany = createTool.execute;
	if (!writeInquiry || !createCompany)
		throw new Error("Production tool execute handlers required");
	try {
		await db.user.create({
			data: {
				id: userId,
				name: "Fixture owner",
				email: `write.${suffix}@example.test`,
			},
		});
		await db.organization.upsert({
			where: { id: WORKSPACE_ID },
			update: {},
			create: {
				id: WORKSPACE_ID,
				name: "Test workspace",
				slug: WORKSPACE_ID,
				createdAt: new Date(),
			},
		});
		await db.member.create({
			data: {
				id: `write-member-${suffix}`,
				organizationId: WORKSPACE_ID,
				userId,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.company.createMany({
			data: [
				{ id: oldCompanyId, name: "Fixture old employer", ownerId: userId },
				{ id: newCompanyId, name: "Fixture new employer", ownerId: userId },
			],
		});
		await db.contact.create({
			data: {
				id: contactId,
				firstName: "Fixture",
				ownerId: userId,
				companyId: oldCompanyId,
			},
		});
		await db.contactFact.createMany({
			data: [
				{
					contactId,
					field: "employer",
					value: "Fixture old employer",
					score: 1,
					band: "VERIFIED",
					evidence: [],
					method: "fixture",
					status: "SUPERSEDED",
					supersededAt: new Date(),
				},
				{
					contactId,
					field: "employer",
					value: "Fixture new employer",
					score: 1,
					band: "VERIFIED",
					evidence: [],
					method: "fixture",
					status: "APPLIED",
				},
			],
		});
		await db.agentTask.create({
			data: {
				id: taskId,
				kind: "fixture-writes",
				reason: "Isolated fixture",
				dueAt: new Date(),
				contactId,
				companyId: oldCompanyId,
			},
		});
		const before = await db.contact.findUniqueOrThrow({
			where: { id: contactId },
		});
		let failedMove: unknown;
		try {
			await recordJobChange(
				{ contactId, moveToCompanyId: `missing-${suffix}` },
				session,
			);
		} catch (error) {
			failedMove = error;
		}
		expect((failedMove as { code?: string })?.code).toBe("P2003");
		expect(await db.activity.count({ where: { contactId } })).toBe(0);
		expect(
			await db.contact.findUniqueOrThrow({ where: { id: contactId } }),
		).toEqual(before);
		const moved = await recordJobChange(
			{ contactId, moveToCompanyId: newCompanyId },
			session,
		);
		expect(moved).toMatchObject({
			raised: true,
			moved: true,
			from: "Fixture old employer",
			to: "Fixture new employer",
		});
		expect(
			(await db.contact.findUniqueOrThrow({ where: { id: contactId } }))
				.companyId,
		).toBe(newCompanyId);
		expect(await db.activity.count({ where: { contactId } })).toBe(1);
		await db.deal.create({
			data: {
				id: dealId,
				name: "Fixture inquiry",
				ownerId: userId,
				companyId: newCompanyId,
			},
		});
		const intelligence = {
			dealId,
			scoreSummary: "Fixture score",
			forecastContext: "Fixture forecast",
		};
		const written = await writeInquiry(intelligence, {
			session,
		} as never);
		expect(written).toMatchObject({ written: true });
		const assessed = await db.deal.findUniqueOrThrow({ where: { id: dealId } });
		expect(assessed.forecastContext).toBe("Fixture forecast");
		const research = {
			company: { id: newCompanyId, name: "Fixture new employer" },
			authorId: userId,
			brief: { positioning: "Isolated fixture research" },
			source: "tavily" as const,
		};
		const researchActivity = await recordCompanyResearch(research, session);
		expect(
			await db.activity.findUnique({
				where: { id: researchActivity.id },
				select: { body: true, companyId: true },
			}),
		).toEqual({ body: "Isolated fixture research", companyId: newCompanyId });
		const researchedCompany = await db.company.findUniqueOrThrow({
			where: { id: newCompanyId },
		});
		expect(researchedCompany.lastActivityAt).not.toBeNull();
		const sentAt = new Date();
		for (const id of [threadId, newThreadId]) {
			await db.emailThread.create({
				data: {
					id,
					rootMessageId: `${id}@example.test`,
					firstMessageAt: sentAt,
					lastMessageAt: sentAt,
					messageCount: 1,
				},
			});
			await db.emailMessage.create({
				data: {
					threadId: id,
					rfcMessageId: `${id}@example.test`,
					syncedByUserId: userId,
					direction: "INBOUND",
					fromEmail: newEmail,
					recipients: [],
					sentAt,
					body: "Isolated fixture message",
				},
			});
		}
		const filing = {
			threadId,
			category: "INQUIRY" as const,
			evidence: "Isolated fixture",
			companyId: newCompanyId,
			contactId,
		};
		expect(await taskAccessAllowed({ userId, emailThreadId: threadId })).toBe(
			true,
		);
		expect(
			await taskAccessAllowed({ userId, emailThreadId: `missing-${suffix}` }),
		).toBe(false);
		const authorize = (
			tx: Parameters<NonNullable<Parameters<typeof fileMailThread>[5]>>[0],
			target: { companyId?: string; contactId?: string },
		) => assertAgentWrite(session, target, tx);
		expect(
			await fileMailThread(filing, userId, false, db, false, authorize),
		).toMatchObject({ filed: true, created: false });
		expect(
			await db.activity.count({ where: { emailThreadId: threadId } }),
		).toBe(1);
		const intake = {
			threadId: newThreadId,
			category: "INQUIRY" as const,
			evidence: "Isolated fixture",
			newCustomer: {
				name: intakeName,
				email: newEmail,
				personName: "Fixture Intake",
			},
		};
		expect(
			await fileMailThread(intake, userId, true, db, false, authorize),
		).toMatchObject({ filed: true, created: true });
		expect(
			await fileMailThread(intake, userId, true, db, false, authorize),
		).toMatchObject({ filed: true, created: true });
		expect(await db.company.count({ where: { name: intakeName } })).toBe(1);
		expect(
			await db.accessAudit.count({
				where: { actorId: userId, action: "customer.mail_intake.create" },
			}),
		).toBe(1);
		await db.company.update({
			where: { id: oldCompanyId },
			data: { enrichmentStatus: EnrichmentStatus.RUNNING },
		});
		expect(await failPendingTask(taskId, "Retryable failure")).toBe(true);
		expect(
			await db.company.findUniqueOrThrow({ where: { id: oldCompanyId } }),
		).toMatchObject({
			enrichmentStatus: EnrichmentStatus.FAILED,
			enrichmentError: "Retryable failure",
		});
		await db.agentTask.update({
			where: { id: taskId },
			data: {
				companyId: newCompanyId,
				finishedAt: new Date(),
				outcome: "Cancelled: customer recycled.",
			},
		});
		let cancelledJob: unknown;
		const brandBefore = await db.company.update({
			where: { id: newCompanyId },
			data: { enrichmentStatus: EnrichmentStatus.RUNNING },
		});
		expect(await failPendingTask(taskId, "Cancelled fixture failure")).toBe(
			false,
		);
		let brandCallbackRan = false;
		await expect(
			withBrandWrite(newCompanyId, taskId, async (tx) => {
				brandCallbackRan = true;
				return tx.company.update({
					where: { id: newCompanyId },
					data: { description: "Cancelled fixture brand" },
				});
			}),
		).rejects.toThrow("当前用户已失去此记录的操作权限");
		expect(brandCallbackRan).toBe(false);
		expect(
			await db.company.findUniqueOrThrow({ where: { id: newCompanyId } }),
		).toEqual(brandBefore);
		try {
			await recordJobChange(
				{ contactId, moveToCompanyId: oldCompanyId },
				session,
			);
		} catch (error) {
			cancelledJob = error;
		}
		expect(String(cancelledJob)).toContain("当前用户已失去此记录的操作权限");
		expect(
			await db.activity.count({ where: { contactId, type: "NOTE" } }),
		).toBe(1);
		expect(
			(await db.contact.findUniqueOrThrow({ where: { id: contactId } }))
				.companyId,
		).toBe(newCompanyId);
		let cancelledInquiry: unknown;
		try {
			await writeInquiry(
				{ ...intelligence, forecastContext: "Cancelled forecast" },
				{ session } as never,
			);
		} catch (error) {
			cancelledInquiry = error;
		}
		expect(String(cancelledInquiry)).toContain(
			"当前用户已失去此记录的操作权限",
		);
		expect(await db.deal.findUniqueOrThrow({ where: { id: dealId } })).toEqual(
			assessed,
		);
		let cancelledCreate: unknown;
		try {
			await createCompany({ name: creationName, customerType: "LEAD" }, {
				session,
			} as never);
		} catch (error) {
			cancelledCreate = error;
		}
		expect(String(cancelledCreate)).toContain("当前用户已失去此记录的操作权限");
		expect(await db.company.count({ where: { name: creationName } })).toBe(0);
		const researchCount = await db.activity.count({
			where: { companyId: newCompanyId, type: "ENRICHMENT" },
		});
		const researchState = await db.company.findUniqueOrThrow({
			where: { id: newCompanyId },
		});
		let cancelledResearch: unknown;
		try {
			await recordCompanyResearch(
				{ ...research, brief: { positioning: "Cancelled research" } },
				session,
			);
		} catch (error) {
			cancelledResearch = error;
		}
		expect(String(cancelledResearch)).toContain(
			"当前用户已失去此记录的操作权限",
		);
		expect(
			await db.activity.count({
				where: { companyId: newCompanyId, type: "ENRICHMENT" },
			}),
		).toBe(researchCount);
		expect(
			await db.company.findUniqueOrThrow({ where: { id: newCompanyId } }),
		).toEqual(researchState);
		const threadBefore = await db.emailThread.findUniqueOrThrow({
			where: { id: threadId },
		});
		for (const request of [
			{ ...filing, category: "PROMOTION" as const },
			intake,
		]) {
			let cancelledFiling: unknown;
			try {
				await fileMailThread(request, userId, true, db, false, authorize);
			} catch (error) {
				cancelledFiling = error;
			}
			expect(String(cancelledFiling)).toContain(
				"当前用户已失去此记录的操作权限",
			);
		}
		expect(
			await db.emailThread.findUniqueOrThrow({ where: { id: threadId } }),
		).toEqual(threadBefore);
		expect(await db.company.count({ where: { name: intakeName } })).toBe(1);
		expect(
			await db.accessAudit.count({
				where: { actorId: userId, action: "customer.mail_intake.create" },
			}),
		).toBe(1);
	} finally {
		await db.agentTask.deleteMany({ where: { id: taskId } });
		await db.activity.deleteMany({
			where: {
				OR: [{ contactId }, { emailThreadId: { in: [threadId, newThreadId] } }],
			},
		});
		await db.emailThread.deleteMany({
			where: { id: { in: [threadId, newThreadId] } },
		});
		await db.contact.deleteMany({ where: { email: newEmail } });
		await db.accessAudit.deleteMany({ where: { actorId: userId } });
		await db.contact.deleteMany({ where: { id: contactId } });
		await db.company.deleteMany({
			where: {
				OR: [
					{ id: { in: [oldCompanyId, newCompanyId] } },
					{ name: { in: [creationName, intakeName] } },
				],
			},
		});
		await db.user.deleteMany({ where: { id: userId } });
		expect(await db.contact.count({ where: { id: contactId } })).toBe(0);
		expect(await db.agentTask.count({ where: { id: taskId } })).toBe(0);
		expect(
			await db.company.count({
				where: { id: { in: [oldCompanyId, newCompanyId] } },
			}),
		).toBe(0);
		expect(await db.user.count({ where: { id: userId } })).toBe(0);
		expect(
			await db.emailThread.count({
				where: { id: { in: [threadId, newThreadId] } },
			}),
		).toBe(0);
		expect(await db.company.count({ where: { name: intakeName } })).toBe(0);
		await db.$disconnect();
	}
});
