import { type Db, Prisma } from "@crm/db";
import { recordActionAllowed } from "@crm/db/access-runtime";
import { grantScopes } from "@crm/db/access-policy";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { readableMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { domainFromEmail } from "../companies/domain";
import { InjectDatabase } from "../database/database.constants";
import { stripHtml } from "../google/mime";
import { lockMailWork } from "../mail-work/mail-work-events";
import {
	assertInquiryRecipientAccess,
	MailSharingService,
} from "./mail-sharing.service";

const status = z.enum(["UNASSIGNED", "ASSIGNED", "REPLIED", "INVALID"]);
export const formListInput = z.object({
	status,
	page: z.number().int().min(1).max(100000).default(1),
	q: z.string().trim().max(200).optional(),
	ownerId: z.string().min(1).max(150).optional(),
});
export const formIdInput = z.object({ messageId: z.string().min(1).max(150) });
export const formReminderReadInput = formIdInput.extend({
	version: z.number().int().nonnegative(),
	revision: z.number().int().nonnegative(),
});
export const formChangeInput = formIdInput.extend({
	version: z.number().int().nonnegative(),
	action: z.enum(["ASSIGN", "INVALID", "RESTORE", "RETURN"]),
	ownerId: z.string().min(1).max(150).optional(),
	note: z.string().trim().max(2000).optional(),
});
const address = z
	.email()
	.max(320)
	.transform((value) => value.toLowerCase());
export const formSettingsInput = z
	.object({
		mailbox: address,
		contactSender: address,
		contactPrefix: z.string().min(1).max(120),
		inquirySender: address,
		inquiryPrefix: z.string().min(1).max(120),
		overdueHours: z.number().int().min(1).max(720),
	})
	.refine(
		(r) =>
			r.contactPrefix.trim() &&
			r.inquiryPrefix.trim() &&
			!(
				r.contactSender === r.inquirySender &&
				(r.contactPrefix.startsWith(r.inquiryPrefix) ||
					r.inquiryPrefix.startsWith(r.contactPrefix))
			),
		"两条识别规则需要有效且互不重叠的主题前缀。",
	);

const summaryFields = {
	messageId: true,
	template: true,
	receivedAt: true,
	customerName: true,
	customerEmail: true,
	companyName: true,
	country: true,
	phone: true,
	request: true,
	status: true,
	ownerId: true,
	assignerId: true,
	assignedAt: true,
	firstReplyAt: true,
	note: true,
	version: true,
	linkedCompany: {
		select: {
			id: true,
			name: true,
			fumengLegacyId: true,
			recycleEntry: { select: { companyId: true } },
		},
	},
	message: {
		select: {
			threadId: true,
			subject: true,
			thread: {
				select: {
					deal: { select: { stage: true, companyId: true } },
				},
			},
		},
	},
} satisfies Prisma.WebsiteInquirySelect;

type Summary = Prisma.WebsiteInquiryGetPayload<{
	select: typeof summaryFields;
}>;
type Change = z.infer<typeof formChangeInput>;
type Tx = Prisma.TransactionClient;
const PAGE_SIZE = 30;
const DEFAULT_OVERDUE_HOURS = 24;

export function websiteInquiryOverdueCutoff(now: Date, hours: number) {
	return new Date(now.getTime() - hours * 3_600_000);
}

function nextStatus(
	input: Change,
	current: string,
	owner: string | null,
	userId: string,
) {
	switch (input.action) {
		case "ASSIGN":
			if (
				!input.ownerId ||
				!["UNASSIGNED", "ASSIGNED"].includes(current) ||
				owner === input.ownerId
			)
				throw new ConflictException("请选择新的负责人，或刷新询盘状态。");
			return "ASSIGNED";
		case "RETURN":
			if (owner !== userId || current !== "ASSIGNED")
				throw new ForbiddenException("仅当前负责人可退回待首响询盘。");
			if (!input.note) throw new BadRequestException("请填写退回原因。");
			return "UNASSIGNED";
		case "RESTORE":
			if (current !== "INVALID")
				throw new ConflictException("只能恢复无效询盘。");
			return "UNASSIGNED";
		case "INVALID":
			if (!["UNASSIGNED", "ASSIGNED"].includes(current))
				throw new ConflictException("该状态无法标记为无效。");
			return "INVALID";
	}
}

@Injectable()
export class WebsiteInquiryService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly sharing: MailSharingService,
	) {}

	private async present(rows: Summary[], userId: string) {
		if (!rows.length) return [];
		const addresses = [
			...new Set(
				rows.flatMap((row) =>
					row.customerEmail ? [row.customerEmail.toLowerCase()] : [],
				),
			),
		];
		const domains = [
			...new Set(addresses.flatMap((email) => domainFromEmail(email) ?? [])),
		];
		const ids = rows.flatMap((row) =>
			[row.ownerId, row.assignerId].filter((id): id is string => !!id),
		);
		const [people, companies] = await Promise.all([
			this.db.user.findMany({
				where: { id: { in: ids } },
				select: { id: true, name: true },
			}),
			this.db.company.findMany({
				where: {
					...activeCustomerScope(),
					OR: [
						{ email: { in: addresses, mode: "insensitive" } },
						{
							contacts: {
								some: { email: { in: addresses, mode: "insensitive" } },
							},
						},
						{ domain: { in: domains, mode: "insensitive" } },
						...domains.flatMap((domain) => [
							{
								email: { endsWith: `@${domain}`, mode: "insensitive" as const },
							},
							{
								contacts: {
									some: {
										email: {
											endsWith: `@${domain}`,
											mode: "insensitive" as const,
										},
									},
								},
							},
						]),
					],
				},
				select: {
					id: true,
					email: true,
					domain: true,
					owner: { select: { name: true } },
					poolState: true,
					contacts: {
						where: {
							OR: [
								{ email: { in: addresses, mode: "insensitive" } },
								...domains.map((domain) => ({
									email: {
										endsWith: `@${domain}`,
										mode: "insensitive" as const,
									},
								})),
							],
						},
						select: { email: true },
					},
				},
			}),
		]);
		const names = new Map(people.map((p) => [p.id, p.name]));
		const linkedIds = [
			...new Set(
				rows.flatMap((r) =>
					r.linkedCompany &&
					!r.linkedCompany.fumengLegacyId &&
					!r.linkedCompany.recycleEntry &&
					r.message.thread.deal
						? [r.linkedCompany.id]
						: [],
				),
			),
		];
		const visibleStages = new Set(
			(
				await Promise.all(
					linkedIds.map(async (id) =>
						(await recordActionAllowed(this.db, userId, "company", id, "read"))
							? id
							: null,
					),
				)
			).filter(Boolean),
		);
		return rows.map(
			({ message, assignerId, linkedCompany: linked, ...row }) => {
				const email = row.customerEmail?.toLowerCase();
				const domain = domainFromEmail(email);
				const exact = companies.filter(
					(c) =>
						email &&
						(c.email?.toLowerCase() === email ||
							c.contacts.some((p) => p.email?.toLowerCase() === email)),
				);
				const match = exact[0];
				const possible =
					!!domain &&
					companies.some(
						(c) =>
							c.domain?.toLowerCase() === domain ||
							domainFromEmail(c.email) === domain ||
							c.contacts.some((p) => domainFromEmail(p.email) === domain),
					);
				const matchLabel = !email
					? "待核对"
					: exact.length > 1
						? "多个客户邮箱匹配"
						: match
							? match.poolState === "PUBLIC"
								? "公海客户"
								: match.owner
									? `老客户（归属 ${match.owner.name}）`
									: "老客户（未分配）"
							: possible
								? "可能为同一公司"
								: "新线索";
				const active =
					linked && !linked.fumengLegacyId && !linked.recycleEntry
						? linked
						: null;
				return {
					...row,
					threadId: message.threadId,
					subject: message.subject ?? "",
					ownerName: names.get(row.ownerId ?? "") ?? null,
					assignerName: names.get(assignerId ?? "") ?? null,
					matchLabel,
					linkedCompany: active?.name ?? null,
					linkedStage:
						active &&
						visibleStages.has(active.id) &&
						message.thread.deal?.companyId === active.id
							? message.thread.deal.stage
							: null,
				};
			},
		);
	}

	async list(userId: string, input: z.infer<typeof formListInput>) {
		await new AccessService(this.db).assert(userId, "website_inquiry", "read");
		const search = input.q
			? {
					contains: input.q.replace(/[\\%_]/g, "\\$&"),
					mode: "insensitive" as const,
				}
			: null;
		const where: Prisma.WebsiteInquiryWhereInput = {
			status: input.status,
			ownerId: input.ownerId,
			message: { deletedAt: null },
			OR: search
				? [
						{ customerName: search },
						{ customerEmail: search },
						{ companyName: search },
						{ request: search },
						{ message: { subject: search } },
					]
				: undefined,
		};
		const [rows, total, settings] = await Promise.all([
			this.db.websiteInquiry.findMany({
				where,
				orderBy: [
					{
						receivedAt:
							input.status === "REPLIED" || input.status === "INVALID"
								? "desc"
								: "asc",
					},
					{ messageId: "asc" },
				],
				select: summaryFields,
				skip: (input.page - 1) * PAGE_SIZE,
				take: PAGE_SIZE,
			}),
			this.db.websiteInquiry.count({ where }),
			this.db.websiteInquirySettings.findUnique({
				where: { id: WORKSPACE_ID },
				select: { overdueHours: true },
			}),
		]);
		return {
			items: await this.present(rows, userId),
			total,
			overdueHours: settings?.overdueHours ?? DEFAULT_OVERDUE_HOURS,
			configured: settings !== null,
		};
	}

	async owners(userId: string) {
		await new AccessService(this.db).assert(userId, "website_inquiry", "read");
		const owners = await this.db.websiteInquiry.groupBy({
			by: ["ownerId"],
			where: { ownerId: { not: null }, message: { deletedAt: null } },
		});
		return this.db.user.findMany({
			where: { id: { in: owners.flatMap(({ ownerId }) => ownerId ?? []) } },
			select: { id: true, name: true },
			orderBy: [{ name: "asc" }, { id: "asc" }],
		});
	}

	async detail(userId: string, messageId: string) {
		await new AccessService(this.db).assert(userId, "website_inquiry", "read");
		return this.getDetail(userId, { messageId });
	}

	private async getDetail(
		userId: string,
		where: Prisma.WebsiteInquiryWhereInput,
	) {
		const row = await this.db.websiteInquiry.findFirst({
			where: { ...where, message: { deletedAt: null } },
			select: {
				...summaryFields,
				message: {
					select: {
						...summaryFields.message.select,
						body: true,
						bodyHtml: true,
						snippet: true,
					},
				},
			},
		});
		if (!row) throw new NotFoundException("询盘不存在。");
		const [summary] = await this.present([row], userId);
		if (!summary) throw new NotFoundException("询盘不存在。");
		return {
			...summary,
			body:
				row.message.body?.trim() ||
				stripHtml(row.message.bodyHtml ?? "") ||
				row.message.snippet ||
				"",
		};
	}

	private async reminderScope(userId: string, now = new Date()) {
		const access = await new AccessService(this.db).effective(userId);
		const all = grantScopes(
			access.grants,
			"website_inquiry",
			"assign",
		).includes("all");
		const own =
			!access.enabled || grantScopes(access.grants, "mail", "read").length > 0;
		if (!all && !own) return null;
		const settings = await this.db.websiteInquirySettings.findUnique({
			where: { id: WORKSPACE_ID },
			select: { overdueHours: true, reminderRevision: true },
		});
		return {
			ownerId: all ? undefined : userId,
			cutoff: websiteInquiryOverdueCutoff(
				now,
				settings?.overdueHours ?? DEFAULT_OVERDUE_HOURS,
			),
			revision: settings?.reminderRevision ?? 0,
		};
	}

	async unreadSummary(userId: string, now = new Date()) {
		const scope = await this.reminderScope(userId, now);
		if (!scope) return { count: 0, items: [] };
		const rows = await this.db.$queryRaw<
			{
				messageId: string;
				version: number;
				title: string | null;
			}[]
		>`
			SELECT i."messageId", i.version, COALESCE(i."customerName",i."customerEmail",m.subject) AS title
			FROM "websiteInquiry" i
			JOIN "emailMessage" m ON m.id=i."messageId" AND m."deletedAt" IS NULL
			LEFT JOIN "websiteInquiryReminderRead" r ON r."messageId"=i."messageId"
				AND r."userId"=${userId} AND r.version=i.version AND r.revision=${scope.revision}
			WHERE i.status='ASSIGNED' AND i."assignedAt"<=${scope.cutoff}
				AND (${scope.ownerId ?? null}::text IS NULL OR i."ownerId"=${scope.ownerId ?? null})
				AND r."messageId" IS NULL
			ORDER BY i."assignedAt", i."messageId"
		`;
		return {
			count: rows.length,
			items: rows.map(({ messageId, version, title }) => ({
				messageId,
				version,
				title,
				revision: scope.revision,
			})),
		};
	}

	async markReminderRead(
		userId: string,
		input: z.infer<typeof formReminderReadInput>,
	) {
		const scope = await this.reminderScope(userId);
		if (!scope || input.revision !== scope.revision) return { marked: false };
		const changed = await this.db.$executeRaw`
			INSERT INTO "websiteInquiryReminderRead" ("userId","messageId",version,revision)
			SELECT ${userId},i."messageId",i.version,${scope.revision}
			FROM "websiteInquiry" i
			JOIN "emailMessage" m ON m.id=i."messageId" AND m."deletedAt" IS NULL
			WHERE i."messageId"=${input.messageId} AND i.version=${input.version}
				AND i.status='ASSIGNED' AND i."assignedAt"<=${scope.cutoff}
				AND (${scope.ownerId ?? null}::text IS NULL OR i."ownerId"=${scope.ownerId ?? null})
			ON CONFLICT ("userId","messageId") DO UPDATE
			SET version=EXCLUDED.version, revision=EXCLUDED.revision, "readAt"=EXCLUDED."readAt"
			WHERE "websiteInquiryReminderRead".version<=EXCLUDED.version
				AND "websiteInquiryReminderRead".revision<=EXCLUDED.revision
		`;
		return { marked: changed > 0 };
	}

	async reminderDetail(userId: string, messageId: string) {
		const scope = await this.reminderScope(userId);
		if (!scope) throw new NotFoundException("询盘不存在。");
		return this.getDetail(userId, {
			messageId,
			status: "ASSIGNED",
			ownerId: scope.ownerId,
			assignedAt: { lte: scope.cutoff },
		});
	}

	async getMine(userId: string, messageId: string) {
		await new AccessService(this.db).assert(userId, "mail", "read");
		const row = await this.db.websiteInquiry.findFirst({
			where: {
				messageId,
				ownerId: userId,
				status: { in: ["ASSIGNED", "REPLIED"] },
				message: { deletedAt: null, ...readableMailMessages(userId) },
			},
			select: {
				messageId: true,
				version: true,
				status: true,
				note: true,
				assignerId: true,
				customerEmail: true,
				customerName: true,
				companyName: true,
			},
		});
		if (!row) return null;
		const person = row.assignerId
			? await this.db.user.findUnique({
					where: { id: row.assignerId },
					select: { name: true },
				})
			: null;
		return { ...row, assignerName: person?.name ?? null };
	}

	async members(userId: string) {
		const access = new AccessService(this.db);
		await access.assert(userId, "website_inquiry", "assign");
		const [people, events, counts] = await Promise.all([
			this.db.user.findMany({
				where: {
					disabledAt: null,
					members: { some: { organizationId: WORKSPACE_ID } },
					mailboxAccounts: { some: { enabled: true } },
				},
				select: { id: true, name: true },
				orderBy: [{ name: "asc" }, { id: "asc" }],
			}),
			this.db.$queryRaw<
				Array<{ ownerId: string; count: number }>
			>`SELECT "after"->>'ownerId' AS "ownerId",count(*)::int AS count FROM "accessAudit" WHERE action='websiteInquiry.ASSIGN' AND "createdAt">=CURRENT_TIMESTAMP-INTERVAL '7 days' GROUP BY 1`,
			this.db.websiteInquiry.groupBy({
				by: ["ownerId"],
				where: { status: "ASSIGNED" },
				_count: { _all: true },
			}),
		]);
		const eligible = await Promise.all(
			people.map(async (person) => {
				try {
					await assertInquiryRecipientAccess(access, person.id);
					return person;
				} catch (error) {
					if (error instanceof ForbiddenException) return null;
					throw error;
				}
			}),
		);
		return eligible.flatMap((p) =>
			p
				? [
						{
							...p,
							recentAssigned:
								events.find((e) => e.ownerId === p.id)?.count ?? 0,
							pending: counts.find((c) => c.ownerId === p.id)?._count._all ?? 0,
						},
					]
				: [],
		);
	}

	async settings(userId: string) {
		await new AccessService(this.db).assert(
			userId,
			"website_inquiry",
			"manage",
		);
		return this.db.websiteInquirySettings.findUnique({
			where: { id: WORKSPACE_ID },
		});
	}

	async saveSettings(userId: string, input: z.infer<typeof formSettingsInput>) {
		return this.db.$transaction(async (tx) => {
			await this.lockAccess(tx);
			const permission = await new AccessService(tx as Db).assert(
				userId,
				"website_inquiry",
				"manage",
			);
			const prior = await tx.websiteInquirySettings.findUnique({
				where: { id: WORKSPACE_ID },
			});
			if (
				input.mailbox !== prior?.mailbox &&
				!(await tx.mailboxAccount.count({
					where: {
						email: { equals: input.mailbox, mode: "insensitive" },
						enabled: true,
						...(["admin", "owner"].includes(permission.systemRole)
							? {}
							: { userId }),
					},
				}))
			)
				throw new ForbiddenException("请选择已授权的接收邮箱。");
			await tx.websiteInquirySettings.upsert({
				where: { id: WORKSPACE_ID },
				create: {
					id: WORKSPACE_ID,
					...input,
					reminderRevision:
						input.overdueHours === DEFAULT_OVERDUE_HOURS ? 0 : 1,
				},
				update: {
					...input,
					...(prior?.overdueHours !== input.overdueHours
						? { reminderRevision: { increment: 1 } }
						: {}),
				},
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "websiteInquiry.settings",
					targetId: WORKSPACE_ID,
					after: input,
				},
			});
			return { saved: true };
		});
	}

	private async lockAccess(tx: Tx) {
		await tx.accessPolicy.createMany({
			data: [{ id: WORKSPACE_ID }],
			skipDuplicates: true,
		});
		await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id=${WORKSPACE_ID} FOR UPDATE`;
	}

	async change(userId: string, input: Change) {
		return this.db.$transaction(
			async (tx) => {
				await this.lockAccess(tx);
				const access = new AccessService(tx as Db);
				if (input.action === "RETURN")
					await access.assert(userId, "mail", "read");
				else await access.assert(userId, "website_inquiry", "assign");
				await tx.$queryRaw`SELECT "messageId" FROM "websiteInquiry" WHERE "messageId"=${input.messageId} FOR UPDATE`;
				const form = await tx.websiteInquiry.findFirst({
					where: { messageId: input.messageId, message: { deletedAt: null } },
					include: { message: { select: { threadId: true } } },
				});
				if (!form || (input.action === "RETURN" && form.ownerId !== userId))
					throw new NotFoundException("找不到这条询盘。");
				if (form.version !== input.version)
					throw new ConflictException("询盘已变更，请刷新。");
				const next = nextStatus(input, form.status, form.ownerId, userId);
				const threadId = form.message.threadId;
				await lockMailWork(tx, threadId);
				const open = await tx.emailSendAttempt.count({
					where: {
						snapshot: { path: ["originMessageId"], equals: input.messageId },
						OR: [
							{ outcome: { in: ["SUBMITTING", "UNKNOWN"] } },
							{ outcome: "PARTIAL", resolvedAt: null },
						],
					},
				});
				if (open)
					throw new ConflictException(
						"这封邮件有尚未确认的发送结果，请先核对发送记录。",
					);
				if (form.copyId && form.ownerId)
					await tx.emailMessageSync.deleteMany({
						where: {
							id: form.copyId,
							userId: form.ownerId,
							messageId: form.messageId,
							source: "crm-distribution",
						},
					});
				if (form.receiptId && form.ownerId)
					await tx.mailDistribution.deleteMany({
						where: {
							id: form.receiptId,
							recipientId: form.ownerId,
							messageId: form.messageId,
						},
					});
				const ownerId = next === "ASSIGNED" ? (input.ownerId ?? null) : null;
				const now = new Date();
				let copyId: string | null = null;
				let receiptId: string | null = null;
				if (ownerId) {
					const conflict = await tx.websiteInquiry.count({
						where: {
							messageId: { not: form.messageId },
							status: "ASSIGNED",
							message: { threadId },
							ownerId: { not: ownerId },
						},
					});
					if (conflict)
						throw new ConflictException(
							"该邮件会话还有另一条待首响询盘，请保持同一负责人。",
						);
					const created = await this.sharing.deliverInquiry(
						tx,
						userId,
						form.messageId,
						ownerId,
					);
					copyId = created?.copyId ?? null;
					receiptId = created?.receiptId ?? null;
					await tx.mailPersonalState.upsert({
						where: {
							userId_messageId: { userId: ownerId, messageId: form.messageId },
						},
						create: {
							userId: ownerId,
							messageId: form.messageId,
							isRead: false,
							starred: false,
						},
						update: {
							isRead: false,
							deletedAt: null,
							archivedAt: null,
							folderId: null,
						},
					});
					const data = {
						ownerId,
						status: "NEEDS_REPLY" as const,
						manualAt: now,
						lastInboundAt: form.receivedAt,
						lastInboundId: form.messageId,
						snoozedUntil: null,
						followUpAt: null,
						waitingAttemptId: null,
					};
					await tx.mailWork.upsert({
						where: { threadId },
						create: { threadId, ...data },
						update: { ...data, version: { increment: 1 } },
					});
				} else if (form.ownerId) {
					const other = await tx.websiteInquiry.findFirst({
						where: {
							messageId: { not: form.messageId },
							ownerId: form.ownerId,
							status: "ASSIGNED",
							message: { threadId },
						},
						orderBy: { receivedAt: "desc" },
						select: { messageId: true, receivedAt: true },
					});
					await tx.mailWork.updateMany({
						where: {
							threadId,
							ownerId: form.ownerId,
							lastInboundId: form.messageId,
						},
						data: other
							? {
									lastInboundId: other.messageId,
									lastInboundAt: other.receivedAt,
									version: { increment: 1 },
								}
							: {
									status: "DONE",
									ownerId: null,
									manualAt: now,
									snoozedUntil: null,
									followUpAt: null,
									waitingAttemptId: null,
									version: { increment: 1 },
								},
					});
				}
				const result = await tx.websiteInquiry.update({
					where: { messageId: form.messageId },
					data: {
						status: next,
						ownerId,
						copyId,
						receiptId,
						note: input.note ?? "",
						assignerId: ownerId ? userId : null,
						assignedAt: ownerId ? now : null,
						version: { increment: 1 },
					},
					select: { messageId: true, status: true, version: true },
				});
				await tx.accessAudit.create({
					data: {
						actorId: userId,
						action: `websiteInquiry.${input.action}`,
						targetId: form.messageId,
						before: { status: form.status, ownerId: form.ownerId },
						after: { ownerId, status: next, note: input.note ?? "" },
					},
				});
				return result;
			},
			{ timeout: 30000, isolationLevel: "ReadCommitted" },
		);
	}
}
