import { type Db, Prisma } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { currentAccess, withAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import {
	adviceAcceptInput,
	adviceColumns,
	adviceListInput,
	advicePreferenceInput,
	adviceRejectInput,
} from "./customer-filing-advice.contracts";
import { MailLeadIntakeService } from "./mail-lead-intake.service";

@Injectable()
export class CustomerFilingAdviceService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly intake: MailLeadIntakeService,
	) {}
	private async authorize(userId: string, client: Db = this.db) {
		const access = new AccessService(client);
		await access.assertMailbox(userId, userId, "read");
		await access.assert(userId, "company", "read");
	}
	private async owned(id: string, userId: string, client: Db = this.db) {
		await this.authorize(userId, client);
		const row = await client.customerFilingAdvice.findFirst({
			where: { id, userId },
		});
		if (
			!row ||
			!(await client.emailMessage.findFirst({
				where: {
					id: row.sourceMessageId,
					threadId: row.threadId,
					AND: [ownMailMessages(userId)],
				},
				select: { id: true },
			}))
		)
			throw new NotFoundException("建议不存在或来源邮件不可见");
		return row;
	}
	async owners(userId: string) {
		await this.authorize(userId);
		const access = new AccessService(this.db);
		const [self, subordinates] = await Promise.all([
			this.db.user.findUniqueOrThrow({
				where: { id: userId },
				select: { id: true, name: true, email: true },
			}),
			access.subordinateMailOwners(userId, "read"),
		]);
		return {
			owners: [self, ...subordinates].map((member) => ({
				...member,
				isSelf: member.id === userId,
			})),
		};
	}
	private async selectedOwners(userId: string, requested: string[]) {
		const members = (await this.owners(userId)).owners;
		const owners = [...new Set(requested.length ? requested : [userId])];
		if (owners.some((owner) => !members.some((member) => member.id === owner)))
			throw new ForbiddenException("没有查看该跟进人建档建议的权限");
		return { owners, members };
	}
	private async readAsOwners<T>(owners: string[], operation: () => Promise<T>) {
		const inherited = currentAccess();
		if (!inherited) return operation();
		const models = {
			EmailMessage: { OR: owners.map((owner) => ownMailMessages(owner)) },
			CustomerFilingAdvice: { userId: { in: owners } },
		};
		return withAccess(
			{
				...inherited,
				scopes: { ...inherited.scopes, ...models },
				readScopes: { ...inherited.readScopes, ...models },
				writeScopes: {
					...inherited.writeScopes,
					EmailMessage: { id: { in: [] } },
					CustomerFilingAdvice: { id: { in: [] } },
				},
			},
			operation,
		);
	}
	async list(userId: string, raw: z.input<typeof adviceListInput>) {
		await this.authorize(userId);
		const input = adviceListInput.parse(raw);
		const { owners, members } = await this.selectedOwners(
			userId,
			input.ownerIds,
		);
		const where: Prisma.CustomerFilingAdviceWhereInput = {
			OR: owners.map((owner) => ({
				userId: owner,
				sourceMessage: { is: ownMailMessages(owner) },
			})),
			...(input.contactFrom || input.contactTo
				? {
						lastContactAt: {
							...(input.contactFrom
								? { gte: new Date(input.contactFrom) }
								: {}),
							...(input.contactTo ? { lt: new Date(input.contactTo) } : {}),
						},
					}
				: {}),
			...(input.status === "ALL" ? {} : { status: input.status }),
			...(input.trustLevel === "ALL" ? {} : { trustLevel: input.trustLevel }),
			...(input.notAcceptTypes.length
				? { notAcceptType: { in: input.notAcceptTypes } }
				: {}),
			...(input.q
				? {
						AND: [
							{
								OR: ["email", "personName", "companyName"].map((field) => ({
									[field]: { contains: input.q, mode: "insensitive" },
								})),
							},
						],
					}
				: {}),
		};
		return this.readAsOwners(owners, async () => {
			const orderBy: Prisma.CustomerFilingAdviceOrderByWithRelationInput[] = [
				{
					[input.sort === "trustLevel" ? "trustRank" : input.sort]:
						input.direction,
				},
				{ id: "desc" },
			];
			const validRows = await this.db.customerFilingAdvice.findMany({
				where,
				orderBy,
				select: {
					id: true,
					threadId: true,
					sourceMessage: { select: { threadId: true } },
				},
			});
			const verified = validRows.filter(
				(row) => row.threadId === row.sourceMessage.threadId,
			);
			const page = verified.slice(
				(input.page - 1) * input.pageSize,
				input.page * input.pageSize,
			);
			const verifiedWhere = {
				AND: [
					where,
					{
						id: {
							in: page.map((row) => row.id),
						},
					},
				],
			};
			const rows = await this.db.customerFilingAdvice.findMany({
				where: verifiedWhere,
				orderBy,
				take: input.pageSize,
				include: {
					sourceMessage: {
						select: { id: true, subject: true, threadId: true },
					},
				},
			});
			return {
				rows: rows.map(({ sourceMessage, ...row }) => {
					const user = members.find((member) => member.id === row.userId);
					if (!user)
						throw new ForbiddenException("没有查看该跟进人建档建议的权限");
					return {
						...row,
						user,
						isOwn: row.userId === userId,
						canReview: row.userId === userId,
						lastMail: sourceMessage,
						lastContactAt: row.lastContactAt.toISOString(),
						reviewedAt: row.reviewedAt?.toISOString() ?? null,
						createdAt: row.createdAt.toISOString(),
						updatedAt: row.updatedAt.toISOString(),
					};
				}),
				total: verified.length,
			};
		});
	}
	async reject(userId: string, raw: z.input<typeof adviceRejectInput>) {
		const input = adviceRejectInput.parse(raw);
		await this.owned(input.id, userId);
		const changed = await this.db.customerFilingAdvice.updateMany({
			where: { id: input.id, userId, status: "PENDING" },
			data: {
				status: "REJECTED",
				notAcceptType: input.reason,
				notAcceptRemark: input.remark || null,
				reviewedAt: new Date(),
			},
		});
		if (!changed.count) throw new ConflictException("建议已处理，请刷新");
		return { rejected: true };
	}
	async accept(userId: string, raw: z.input<typeof adviceAcceptInput>) {
		const input = adviceAcceptInput.parse(raw);
		const afterCommit: (() => Promise<void>)[] = [];
		const result = await this.db.$transaction(
			async (tx) => {
				await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`filing-advice:${input.id}`}, 0))`;
				const row = await this.owned(input.id, userId, tx as Db);
				const resumable =
					row.status === "ACCEPTING" &&
					row.updatedAt.getTime() < Date.now() - 300_000;
				if (row.status !== "PENDING" && !resumable)
					throw new ConflictException("建议已处理，请刷新");
				if (input.fields.email.toLowerCase() !== row.email)
					throw new ConflictException("建档邮箱必须与建议来源一致");
				const claimed = await tx.customerFilingAdvice.updateMany({
					where: { id: row.id, userId, status: row.status },
					data: { status: "ACCEPTING" },
				});
				if (!claimed.count) throw new ConflictException("建议正在处理，请刷新");
				const outcome =
					await this.intake.createCustomerFromThreadManualInTransaction(
						row.threadId,
						{ ...input.fields, threadId: row.threadId },
						userId,
						tx,
						afterCommit,
					);
				if (
					outcome.status === "created" ||
					outcome.status === "matched" ||
					outcome.status === "already-linked"
				)
					await tx.customerFilingAdvice.update({
						where: { id: row.id },
						data: {
							status: "ACCEPTED",
							companyId: outcome.companyId,
							contactId: outcome.contactId,
							reviewedAt: new Date(),
						},
					});
				else
					await tx.customerFilingAdvice.update({
						where: { id: row.id },
						data: { status: "PENDING" },
					});
				return outcome;
			},
			{
				isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
				timeout: 30000,
			},
		);
		for (const effect of afterCommit) await effect();
		return result;
	}
	async preferences(userId: string) {
		await this.authorize(userId);
		const row = await this.db.customerFilingAdvicePreference.findUnique({
			where: { userId },
		});
		return advicePreferenceInput.parse(
			row?.settings ?? {
				visibleColumns: [...adviceColumns],
				columnOrder: [...adviceColumns],
				filters: adviceListInput.parse({}),
			},
		);
	}
	async savePreferences(
		userId: string,
		raw: z.input<typeof advicePreferenceInput>,
	) {
		await this.authorize(userId);
		const settings = advicePreferenceInput.parse(raw);
		await this.selectedOwners(userId, settings.filters.ownerIds);
		await this.db.customerFilingAdvicePreference.upsert({
			where: { userId },
			create: { userId, settings },
			update: { settings },
		});
		return settings;
	}
}
