import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { Db } from "../../packages/db/src/client";

export const fixtureTransactionTimeout = 60000;

export const inquirySubject = "CRM regression: 317 amber glass jars";
export const inquiryBody =
	"Hello, could you quote 317 amber glass jars with cork lids? Please provide the carton dimensions. We have not confirmed a delivery date or a price. Thank you, Casey Sample.";
const communicationSources = {
	productOnly: {
		subject: "CRM 回归测试：绿色陶瓷杯资料",
		body: "客户询价绿色陶瓷杯，希望先了解外盒尺寸，订单数量尚未提供。",
	},
	noProductOrQuantity: {
		subject: "CRM 回归测试：采购沟通",
		body: "客户希望了解采购流程，产品和数量都尚未提供。",
	},
	quantityOnly: {
		subject: "CRM 回归测试：确认采购数量",
		body: "客户表示本次需要 482 个，尚未说明具体产品。",
	},
	multipleProducts: {
		subject: "CRM 回归测试：两款产品询价",
		body: "客户确认本次询价为 36 箱 250 毫升琥珀色玻璃瓶和 79 套 560 毫升蓝色陶瓷杯，想确认包装规格。",
	},
	complete: {
		subject: "CRM 回归测试：绿色陶瓷杯询价",
		body: "客户确认本次询价为 482 个绿色陶瓷杯，要求在下一封回复中提供外盒尺寸。双方尚未确认单价和交期。",
	},
};
export type CustomerMailSource = keyof typeof communicationSources;

function inquiryFixture(
	key: string,
	subject: string,
	body: string,
	minutesAgo: number,
) {
	return {
		threadId: `${key}-thread`,
		messageId: `${key}-message`,
		messageKey: `${key}@example.test`,
		subject,
		body,
		minutesAgo,
	};
}

export function regressionFixture(
	userId: string,
	marker: string,
	company: {
		id: string;
		name: string;
		description: string | null;
		productInterest: string | null;
		expectedRecipient: string | null;
	},
	customerMailCompany: { id: string; name: string; expectedRecipient: null },
) {
	assert.match(marker, /^crm-assistant-qa-[a-f0-9]{16}$/);
	return {
		userId,
		company,
		customerMailCompany,
		receivedAt: Date.now(),
		...inquiryFixture(marker, inquirySubject, inquiryBody, 1),
		older: inquiryFixture(
			`${marker}-older`,
			"CRM regression: 73 ceramic mugs",
			"Hello, could you quote 73 ceramic mugs and confirm the glaze options? Please send the carton dimensions. We have not confirmed a price or delivery date. Thank you, Casey Sample.",
			60,
		),
		unavailable: inquiryFixture(
			`${marker}-unavailable`,
			"CRM regression: 962 insulated tumblers",
			"Could you quote 962 insulated tumblers and confirm packaging?",
			0,
		),
		communication: {
			id: `${marker}-communication`,
			...communicationSources.complete,
		},
		recipient: `casey+${marker}@example.test`,
		draftSubject: `QA New Mail ${marker}`,
	};
}

export type RegressionFixture = ReturnType<typeof regressionFixture>;

export function onlyRecipient(value: unknown, email: string) {
	return (
		Array.isArray(value) && value.length === 1 && value[0]?.email === email
	);
}

export async function seedInquiries(
	db: Db,
	fixture: RegressionFixture,
	account: { id: string; email: string },
	readable: boolean,
) {
	const inquiries = readable ? [fixture, fixture.older] : [fixture.unavailable];
	await db.$transaction(async (tx) => {
		for (const inquiry of inquiries) {
			const sentAt = new Date(fixture.receivedAt - inquiry.minutesAgo * 60000);
			await tx.emailThread.create({
				data: {
					id: inquiry.threadId,
					rootMessageId: inquiry.messageKey,
					companyId: fixture.company.id,
					subject: inquiry.subject,
					firstMessageAt: sentAt,
					lastMessageAt: sentAt,
					messageCount: 1,
				},
			});
			await tx.emailMessage.create({
				data: {
					id: inquiry.messageId,
					threadId: inquiry.threadId,
					rfcMessageId: inquiry.messageKey,
					syncedByUserId: fixture.userId,
					direction: "INBOUND",
					fromEmail: fixture.recipient,
					fromName: "Casey Sample",
					recipients: [{ kind: "to", email: account.email }],
					subject: inquiry.subject,
					body: inquiry.body,
					snippet: inquiry.body,
					sentAt,
					isRead: true,
					syncs: {
						create: {
							userId: fixture.userId,
							mailboxAccountId: account.id,
							source: "qa-crm-assistant",
							inbox: readable,
							direction: "INBOUND",
							providerDeletedAt: readable ? null : sentAt,
						},
					},
				},
			});
			if (!readable)
				await tx.activity.create({
					data: {
						type: "EMAIL",
						emailThreadId: inquiry.threadId,
						companyId: fixture.company.id,
						createdById: fixture.userId,
						occurredAt: sentAt,
					},
				});
		}
	}, { timeout: fixtureTransactionTimeout });
}

function communicationIdentity(
	fixture: RegressionFixture,
	source: CustomerMailSource,
) {
	const complete = source === "complete";
	return {
		id: complete
			? fixture.communication.id
			: `${fixture.communication.id}-mail`,
		companyId: complete ? fixture.company.id : fixture.customerMailCompany.id,
		createdById: fixture.userId,
		type: "EMAIL" as const,
	};
}

export async function setCommunicationSource(
	db: Db,
	fixture: RegressionFixture,
	source: CustomerMailSource,
) {
	const identity = communicationIdentity(fixture, source);
	const communication = communicationSources[source];
	await db.activity.upsert({
		where: identity,
		create: {
			...identity,
			...communication,
			occurredAt: new Date(fixture.receivedAt - 30 * 60000),
		},
		update: communication,
	});
}

export async function cleanupFixture(db: Db, fixture: RegressionFixture) {
	const inquiries = [fixture, fixture.older, fixture.unavailable];
	const communications = (
		Object.keys(communicationSources) as CustomerMailSource[]
	).map((source) => ({
		...communicationIdentity(fixture, source),
		subject: communicationSources[source].subject,
	}));
	const scope = {
		userId: fixture.userId,
		OR: [
			{ originMessageId: fixture.messageId, threadId: fixture.threadId },
			{
				threadId: null,
				originMessageId: null,
				composeMode: "NEW",
				subject: fixture.draftSubject,
			},
		],
	};
	await db.$transaction(async (tx) => {
		const drafts = await tx.emailDraft.findMany({
			where: scope,
			select: {
				id: true,
				status: true,
				to: true,
				_count: { select: { sendAttempts: true, sendJobs: true } },
			},
		});
		for (const draft of drafts) {
			assert(
				draft.status === "DRAFT" &&
					onlyRecipient(draft.to, fixture.recipient) &&
					draft._count.sendAttempts === 0 &&
					draft._count.sendJobs === 0,
				"Unexpected result in a synthetic mail draft; it was preserved for inspection.",
			);
		}
		await tx.emailDraft.deleteMany({
			where: {
				...scope,
				id: { in: drafts.map(({ id }) => id) },
				status: "DRAFT",
			},
		});
		await tx.emailThread.deleteMany({
			where: {
				OR: inquiries.map(({ threadId, messageKey, messageId }) => ({
					id: threadId,
					rootMessageId: messageKey,
					messages: {
						every: {
							id: messageId,
							rfcMessageId: messageKey,
							syncs: { every: { source: "qa-crm-assistant" } },
						},
					},
				})),
			},
		});
		await tx.activity.deleteMany({
			where: { OR: communications },
		});
		assert.equal(await tx.emailDraft.count({ where: scope }), 0);
		assert.equal(
			await tx.activity.count({
				where: { id: { in: communications.map(({ id }) => id) } },
			}),
			0,
		);
		assert.equal(
			await tx.emailThread.count({
				where: { id: { in: inquiries.map(({ threadId }) => threadId) } },
			}),
			0,
		);
		assert.equal(
			await tx.emailMessage.count({
				where: { id: { in: inquiries.map(({ messageId }) => messageId) } },
			}),
			0,
		);
	}, { timeout: fixtureTransactionTimeout });
}

export async function businessSnapshot(db: Db) {
	const [
		customers,
		contacts,
		followups,
		numbers,
		drafts,
		attempts,
		queue,
		outbound,
		settings,
		configAudit,
	] = await Promise.all([
		db.company.findMany({
			orderBy: { id: "asc" },
			select: { id: true, updatedAt: true },
		}),
		db.contact.findMany({
			orderBy: { id: "asc" },
			select: { id: true, updatedAt: true },
		}),
		db.activity.findMany({
			orderBy: { id: "asc" },
			select: { id: true, updatedAt: true },
		}),
		db.customerNumberSequence.findMany({ orderBy: { id: "asc" } }),
		db.emailDraft.findMany({
			orderBy: { id: "asc" },
			select: { id: true, updatedAt: true },
		}),
		db.emailSendAttempt.count(),
		db.mailSendJob.count(),
		db.emailMessage.count({ where: { direction: "OUTBOUND" } }),
		Promise.all([
			db.appSetting.findUnique({
				where: { id: "app" },
				select: {
					updatedAt: true,
					mailTranslationMode: true,
					agentProviderId: true,
				},
			}),
			db.customerDuplicateSettings.findMany({ orderBy: { scenario: "asc" } }),
			db.customerSource.findMany({ orderBy: { id: "asc" } }),
			db.customerSourceDetail.findMany({ orderBy: { id: "asc" } }),
			db.customerStage.findMany({ orderBy: { id: "asc" } }),
			db.customerTag.findMany({ orderBy: { id: "asc" } }),
		]),
		db.accessAudit.count({
			where: {
				action: { in: ["customer_duplicate.save", "mail_translation.save"] },
			},
		}),
	]);
	return createHash("sha256")
		.update(
			JSON.stringify({
				customers,
				contacts,
				followups,
				numbers,
				drafts,
				attempts,
				queue,
				outbound,
				settings,
				configAudit,
			}),
		)
		.digest("hex");
}

export async function currentUsage(db: Db, userId: string) {
	const { CRM_AI_TASKS } = await import("../../packages/db/src/crm-assistant");
	return db.crmAiCall.findMany({
		where: {
			userId,
			task: { in: [...CRM_AI_TASKS] },
			occurredAt: { gte: new Date(Date.now() - 30 * 86400000) },
		},
		select: {
			id: true,
			task: true,
			succeeded: true,
			provider: true,
			modelId: true,
			inputTokens: true,
			outputTokens: true,
		},
	});
}

export type Usage = Awaited<ReturnType<typeof currentUsage>>;
