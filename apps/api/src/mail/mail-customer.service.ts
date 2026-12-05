import { type Db, Prisma } from "@crm/db";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { assertStoredContactDuplicateAllowed } from "@crm/db/customer-duplicate-check";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { ownMailMessages } from "@crm/db/mail-access";
import { mailResearchFields, mailResearchResult } from "@crm/db/mail-research";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { bridge } from "../agent/bridge";
import { appendCustomerHistory } from "../companies/customer-history";
import {
	linkCreatedMailCustomer,
	requireMailCustomerSource,
} from "../companies/mail-customer-create";
import { requireContactIntakeAllowed } from "../contacts/contact-intake-policy";
import {
	assertCompanyAccess,
	assertContactAccess,
	requireWorkspaceRole,
} from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	mailCustomerLinkInput,
	mailCustomerPickerInput,
	mailResearchHistoryInput,
	mailResearchSaveInput,
} from "./mail-customer.contracts";
import { personalMailWhere } from "./mail-personal-state";

@Injectable()
export class MailCustomerService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async source(threadId: string, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await new AccessService(this.db).assert(userId, "mail", "read");
		const where = {
			AND: [ownMailMessages(userId), personalMailWhere(userId, "active")],
		};
		const thread = await this.db.emailThread.findFirst({
			where: { id: threadId, messages: { some: where } },
			select: {
				company: { select: { name: true, country: true, website: true } },
				messages: {
					where,
					orderBy: [{ sentAt: "desc" }, { id: "desc" }],
					select: {
						fromEmail: true,
						fromName: true,
						recipients: true,
						direction: true,
						syncs: { where: { userId }, select: { direction: true }, take: 1 },
					},
				},
			},
		});
		if (!thread) throw new NotFoundException("邮件不存在或无权编辑");
		const incoming = thread.messages.find(
			(message) =>
				(message.syncs[0]?.direction ?? message.direction) === "INBOUND",
		);
		const recipients = z
			.array(
				z.object({
					email: z.string(),
					name: z.string().nullish(),
					kind: z.string(),
				}),
			)
			.safeParse(thread.messages[0]?.recipients);
		const person = incoming
			? { email: incoming.fromEmail, name: incoming.fromName }
			: recipients.success
				? recipients.data.find((row) => row.kind === "to")
				: null;
		if (!person?.email) throw new BadRequestException("邮件没有可用的往来对象");
		return {
			email: person.email.trim().toLowerCase(),
			name: person.name || person.email,
			company: thread.company,
		};
	}

	async picker(input: z.infer<typeof mailCustomerPickerInput>, userId: string) {
		await this.source(input.threadId, userId);
		const access = new AccessService(this.db);
		await access.assert(userId, "mail", "intake");
		const scope = await access.scope(userId, "company", "update");
		const filters: Prisma.CompanyWhereInput = {
			AND: [scope, activeCustomerScope()],
			...(input.ownerIds.length
				? {
						OR: [
							{ ownerId: { in: input.ownerIds } },
							{
								followingMembers: { some: { userId: { in: input.ownerIds } } },
							},
						],
					}
				: {}),
			...(input.groupId
				? { customerGroups: { some: { groupId: input.groupId } } }
				: {}),
		};
		if (input.kind === "company") {
			const where: Prisma.CompanyWhereInput = {
				AND: [
					filters,
					...(input.q
						? [
								{
									OR: [
										{
											name: { contains: input.q, mode: "insensitive" as const },
										},
										{
											customerNumber: {
												contains: input.q,
												mode: "insensitive" as const,
											},
										},
									],
								},
							]
						: []),
					...(input.recent
						? [
								{
									emailThreads: {
										some: { messages: { some: ownMailMessages(userId) } },
									},
								},
							]
						: []),
				],
			};
			const [rows, total] = await Promise.all([
				this.db.company.findMany({
					where,
					select: { id: true, name: true, customerNumber: true },
					orderBy: [
						{ lastActivityAt: { sort: "desc", nulls: "last" } },
						{ id: "asc" },
					],
					skip: (input.page - 1) * 20,
					take: 20,
				}),
				this.db.company.count({ where }),
			]);
			return {
				rows: rows.map((row) => ({
					id: row.id,
					name: row.name,
					detail: row.customerNumber || "",
				})),
				total,
			};
		}
		const contactScope = await access.scope(userId, "contact", "update");
		const where: Prisma.ContactWhereInput = {
			AND: [
				contactScope,
				{ company: { is: filters } },
				...(input.q
					? [
							{
								OR: [
									{
										firstName: {
											contains: input.q,
											mode: "insensitive" as const,
										},
									},
									{
										lastName: {
											contains: input.q,
											mode: "insensitive" as const,
										},
									},
									{
										nickname: {
											contains: input.q,
											mode: "insensitive" as const,
										},
									},
									{
										email: { contains: input.q, mode: "insensitive" as const },
									},
									{
										company: {
											is: {
												OR: [
													{
														name: {
															contains: input.q,
															mode: "insensitive" as const,
														},
													},
													{
														customerNumber: {
															contains: input.q,
															mode: "insensitive" as const,
														},
													},
												],
											},
										},
									},
								],
							},
						]
					: []),
			],
		};
		const [rows, total] = await Promise.all([
			this.db.contact.findMany({
				where,
				select: {
					id: true,
					firstName: true,
					lastName: true,
					nickname: true,
					email: true,
					company: { select: { name: true } },
				},
				orderBy: [{ firstName: "asc" }, { id: "asc" }],
				skip: (input.page - 1) * 20,
				take: 20,
			}),
			this.db.contact.count({ where }),
		]);
		return {
			rows: rows.map((row) => ({
				id: row.id,
				name: contactDisplayName(row),
				detail: [row.company?.name, row.email].filter(Boolean).join(" · "),
			})),
			total,
		};
	}

	async link(input: z.infer<typeof mailCustomerLinkInput>, userId: string) {
		const source = await this.source(input.threadId, userId);
		if (input.email.toLowerCase() !== source.email)
			throw new BadRequestException("邮件往来对象已变化，请刷新");
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx, userId);
				await requireMailCustomerSource(tx, input.threadId, userId);
				const access = new AccessService(tx as Db);
				const companyScope = await access.scope(userId, "company", "update");
				let companyId: string;
				let contactId: string;
				if (input.kind === "contact") {
					const contact = await tx.contact.findFirst({
						where: {
							id: input.targetId,
							AND: [await access.scope(userId, "contact", "update")],
							company: { is: { AND: [companyScope, activeCustomerScope()] } },
						},
					});
					if (!contact?.companyId)
						throw new NotFoundException("联系人不存在或无权关联");
					await assertContactAccess(tx as Db, userId, contact.id);
					companyId = contact.companyId;
					contactId = contact.id;
				} else {
					const company = await tx.company.findFirst({
						where: {
							id: input.targetId,
							AND: [companyScope, activeCustomerScope()],
						},
						select: { id: true, ownerId: true },
					});
					if (!company) throw new NotFoundException("客户不存在或无权关联");
					await assertCompanyAccess(tx as Db, userId, company.id);
					companyId = company.id;
					await tx.$queryRaw`SELECT id FROM "company" WHERE id = ${companyId} FOR UPDATE`;
					const existing = await tx.contact.findFirst({
						where: {
							companyId,
							email: { equals: source.email, mode: "insensitive" },
						},
					});
					if (existing) {
						const permitted = await tx.contact.findFirst({
							where: {
								id: existing.id,
								AND: [await access.scope(userId, "contact", "update")],
							},
						});
						if (!permitted) throw new NotFoundException("已有联系人无权关联");
						await assertContactAccess(tx as Db, userId, existing.id);
						contactId = existing.id;
					} else {
						await access.assert(userId, "contact", "create");
						await requireContactIntakeAllowed(tx, source.email);
						const contact = await tx.contact.create({
							data: {
								firstName: input.name,
								nickname: input.name,
								email: source.email,
								companyId,
								ownerId: company.ownerId,
								source: "EMAIL",
								enrichmentStatus: "SKIPPED",
							},
						});
						await assertStoredContactDuplicateAllowed(tx, contact.id);
						await tx.suppressedContact.deleteMany({
							where: { email: { equals: source.email, mode: "insensitive" } },
						});
						await appendCustomerHistory(tx, {
							companyId,
							actorId: userId,
							kind: "CONTACT_CREATE",
							contactId: contact.id,
							changes: [
								{ field: "firstName", before: null, after: input.name },
								{ field: "email", before: null, after: source.email },
							],
						});
						contactId = contact.id;
					}
				}
				await linkCreatedMailCustomer(tx, {
					threadId: input.threadId,
					userId,
					companyId,
					contactId,
					email: source.email,
					rebuildHistory: false,
				});
				return { companyId, contactId };
			},
			{ isolationLevel: "Serializable", timeout: 30000 },
		);
	}

	async researchSource(threadId: string, userId: string) {
		const source = await this.source(threadId, userId);
		const row = await this.db.mailResearchSource.findUnique({
			where: { userId_email: { userId, email: source.email } },
			include: {
				runs: {
					where: { status: "succeeded" },
					orderBy: { version: "desc" },
					take: 1,
				},
				_count: { select: { runs: true } },
			},
		});
		const latest = row?.runs[0];
		const parsed = mailResearchResult.safeParse(latest?.result ?? row?.result);
		const resultFields = mailResearchFields.safeParse(latest?.fields);
		const expired =
			row?.status === "running" &&
			Date.now() - row.updatedAt.getTime() > 180000;
		return {
			generatedAt:
				latest?.completedAt?.toISOString() ??
				(row?.status === "succeeded" ? row.updatedAt.toISOString() : null),
			resultVersion: latest?.version ?? (parsed.success ? row?.version : null),
			resultFields: resultFields.success ? resultFields.data : null,
			runCount: row?._count.runs ?? 0,
			version: row?.version ?? 0,
			fields: {
				companyName: row?.companyName ?? source.company?.name ?? "",
				country: row?.country ?? source.company?.country ?? "",
				phoneCode: row?.phoneCode ?? "",
				phone: row?.phone ?? "",
				contactEmail: row?.contactEmail ?? source.email,
				website: row?.website ?? source.company?.website ?? "",
			},
			status: expired ? "failed" : (row?.status ?? "idle"),
			error: expired ? "上次背调未完成，请重试" : (row?.error ?? null),
			result: parsed.success ? parsed.data : null,
		};
	}

	async researchHistory(
		input: z.infer<typeof mailResearchHistoryInput>,
		userId: string,
	) {
		const source = await this.source(input.threadId, userId);
		const rows = await this.db.mailResearchRun.findMany({
			where: {
				source: { userId, email: source.email },
				...(input.cursor ? { version: { lt: input.cursor } } : {}),
			},
			orderBy: { version: "desc" },
			take: 11,
		});
		const page = rows.slice(0, 10);
		return {
			items: page.map((row) => {
				const parsed = mailResearchResult.safeParse(row.result),
					fields = mailResearchFields.safeParse(row.fields);
				const expired =
					row.status === "running" &&
					Date.now() - row.createdAt.getTime() > 180000;
				return {
					id: row.id,
					version: row.version,
					fields: fields.success ? fields.data : null,
					status: expired ? "failed" : row.status,
					error: expired ? "上次背调未完成，请重试" : row.error,
					result: parsed.success ? parsed.data : null,
					createdAt: row.createdAt.toISOString(),
					completedAt: row.completedAt?.toISOString() ?? null,
				};
			}),
			nextCursor: rows.length > 10 ? page.at(-1)?.version : undefined,
		};
	}

	async saveResearch(
		input: z.infer<typeof mailResearchSaveInput>,
		userId: string,
	) {
		await new AccessService(this.db).assert(userId, "mail", "update");
		const source = await this.source(input.threadId, userId);
		const started = await this.db.$transaction(async (tx) => {
			await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`mail-research:${userId}:${source.email}`}))`;
			const existing = await tx.mailResearchSource.findUnique({
				where: { userId_email: { userId, email: source.email } },
			});
			if (
				existing &&
				(existing.requestId === input.requestId ||
					(await tx.mailResearchRun.findUnique({
						where: {
							sourceId_requestId: {
								sourceId: existing.id,
								requestId: input.requestId,
							},
						},
					})))
			)
				return { start: false, id: existing.id, version: existing.version };
			if ((existing?.version ?? 0) !== input.version)
				throw new ConflictException("背调来源已更新，请重新打开后编辑");
			if (
				existing?.status === "running" &&
				Date.now() - existing.updatedAt.getTime() < 180000
			)
				throw new ConflictException("背调正在进行，请稍后查看");
			if (existing)
				await tx.mailResearchRun.updateMany({
					where: { sourceId: existing.id, status: "running" },
					data: {
						status: "failed",
						error: "上次背调未完成，请重试",
						completedAt: new Date(),
					},
				});
			const row = await tx.mailResearchSource.upsert({
				where: { userId_email: { userId, email: source.email } },
				create: {
					userId,
					email: source.email,
					...input.fields,
					requestId: input.requestId,
				},
				update: {
					...input.fields,
					requestId: input.requestId,
					version: { increment: 1 },
					status: "running",
					error: null,
				},
			});
			await tx.mailResearchRun.create({
				data: {
					sourceId: row.id,
					version: row.version,
					requestId: input.requestId,
					fields: input.fields,
				},
			});
			return { start: true, id: row.id, version: row.version };
		});
		if (!started.start) return this.researchSource(input.threadId, userId);
		let result: z.infer<typeof mailResearchResult> | null = null;
		let error = "背调服务暂不可用，来源信息已保存，请稍后重试";
		const connection = bridge();
		if (!connection) error = "尚未配置 Agent 背调服务，来源信息已保存";
		else {
			try {
				const response = await fetch(
					connection.url("/internal/crm/mail-research"),
					{
						method: "POST",
						headers: {
							"content-type": "application/json",
							authorization: `Bearer ${connection.secret}`,
						},
						body: JSON.stringify(input.fields),
						signal: AbortSignal.timeout(150000),
					},
				);
				const data: unknown = await response.json();
				const parsed = mailResearchResult.safeParse(data);
				if (response.ok && parsed.success) result = parsed.data;
				else {
					const failure = z
						.object({ error: z.string().max(500) })
						.safeParse(data);
					if (failure.success) error = failure.data.error;
				}
			} catch {}
		}
		await this.db.$transaction(async (tx) => {
			const updated = await tx.mailResearchSource.updateMany({
				where: {
					id: started.id,
					userId,
					requestId: input.requestId,
					version: started.version,
					status: "running",
				},
				data: {
					status: result ? "succeeded" : "failed",
					...(result ? { result } : {}),
					error: result ? null : error,
				},
			});
			if (updated.count)
				await tx.mailResearchRun.updateMany({
					where: {
						sourceId: started.id,
						version: started.version,
						requestId: input.requestId,
						status: "running",
					},
					data: {
						status: result ? "succeeded" : "failed",
						result: result ?? Prisma.DbNull,
						error: result ? null : error,
						completedAt: new Date(),
					},
				});
		});
		return this.researchSource(input.threadId, userId);
	}
}
