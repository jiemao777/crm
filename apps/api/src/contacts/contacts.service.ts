import {
	type ContactBriefSections,
	type Db,
	type FactEvidence,
	FactStatus,
	type Prisma,
	Prisma as PrismaNamespace,
	type RecordSource,
} from "@crm/db";
import { recordActionAllowed } from "@crm/db/access-runtime";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { CustomerCapacityExceededError } from "@crm/db/customer-capacity";
import {
	assertStoredContactDuplicateAllowed,
	assertStoredCustomerDuplicateAllowed,
	assertStoredCustomerPoolOwnership,
	CustomerDuplicateRejectedError,
	CustomerDuplicateScopeError,
	readCustomerDuplicateScope,
} from "@crm/db/customer-duplicate-check";
import type {
	CustomerDuplicateField,
	customerDuplicateConfirmation,
} from "@crm/db/customer-duplicate-policy";
import { readableFieldSearch } from "@crm/db/customer-field-database";
import { CustomerNumberExhaustedError } from "@crm/db/customer-number";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { readableMailMessages } from "@crm/db/mail-access";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
	Logger,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { currentAccess } from "../access/access-context";
import { AgentQueueService } from "../agent/agent-queue.service";
import { AgentTriggerService } from "../agent/agent-trigger.service";
import { CompanyDirectoryService } from "../companies/company-directory.service";
import { appendCustomerHistory } from "../companies/customer-history";
import {
	assertCompanyAccess,
	assertContactAccess,
	privateContactWhere,
	requireWorkspaceRole,
	resolveOwnerId,
} from "../crm/access";
import {
	ActivityStampService,
	type StampTargets,
} from "../crm/activity-stamp.service";
import { blankToNull, normalizeEmail, toCents } from "../crm/values";
import { InjectDatabase } from "../database/database.constants";
import { hasPrivateMail } from "../mail/mail-privacy";
import {
	countsByKey,
	FACET_ALL,
	FACET_UNASSIGNED,
	type ListResult,
	ownerFilter,
	paginate,
	resolveOrderBy,
} from "../trpc/list-input";
import { requireContactIntakeAllowed } from "./contact-intake-policy";
import type {
	ContactCreateInput,
	ContactListInput,
	ContactUpdateInput,
	FactDecisionInput,
} from "./contacts.contracts";

const OWNER_SELECT = {
	id: true,
	name: true,
	email: true,
	image: true,
} as const;

const COMPANY_SELECT = {
	poolState: true,
	id: true,
	name: true,
	domain: true,
	iconUrl: true,
	iconDarkUrl: true,
	iconTone: true,
	logoUrl: true,
} as const;

const NO_COMPANY = "none";
type ContactDuplicateField = Extract<
	CustomerDuplicateField,
	"email" | "contactPhone" | "socialPlatform"
>;

const FACT_COLUMNS: Record<string, string | undefined> = {
	title: "title",
	linkedinUrl: "linkedinUrl",
	twitterUrl: "twitterUrl",
	githubUrl: "githubUrl",
};

export type ContactRow = {
	id: string;
	nickname: string | null;
	firstName: string;
	lastName: string | null;
	email: string | null;
	title: string | null;
	imageUrl: string | null;
	company: {
		id: string;
		name: string;
		domain: string | null;
		iconUrl: string | null;
		iconDarkUrl: string | null;
		iconTone: string | null;
		logoUrl: string | null;
	} | null;
	owner: {
		id: string;
		name: string;
		email: string;
		image: string | null;
	} | null;
	lastActivityAt: string | null;
	createdAt: string;
	isPrimaryContact: boolean;
};

const SORTABLE: Record<
	string,
	(dir: Prisma.SortOrder) => Prisma.ContactOrderByWithRelationInput[]
> = {
	name: (dir) => [{ lastName: dir }, { firstName: dir }],
	email: (dir) => [{ email: dir }],
	title: (dir) => [{ title: dir }, { lastName: "asc" }],
	company: (dir) => [{ company: { name: dir } }, { lastName: "asc" }],
	createdAt: (dir) => [{ createdAt: dir }],
	owner: (dir) => [{ owner: { name: dir } }, { lastName: "asc" }],
	lastActivity: (dir) => [{ lastActivityAt: { sort: dir, nulls: "last" } }],
};

@Injectable()
export class ContactsService {
	private readonly logger = new Logger(ContactsService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly companies: CompanyDirectoryService,
		private readonly agent: AgentTriggerService,
		private readonly queue: AgentQueueService,
		private readonly stamp: ActivityStampService,
	) {}

	async list(input: ContactListInput): Promise<ListResult<ContactRow>> {
		const where: Prisma.ContactWhereInput = {
			AND: [
				{
					OR: [
						{ companyId: null },
						{ company: { is: { poolState: "PRIVATE" } } },
					],
				},
				this.buildWhere(input),
			],
		};
		const { skip, take } = paginate(input);

		const [rows, total, facetCounts] = await Promise.all([
			this.db.contact.findMany({
				where,
				skip,
				take,
				orderBy: resolveOrderBy(input, SORTABLE, [{ createdAt: "desc" }]),
				select: {
					id: true,
					firstName: true,
					lastName: true,
					nickname: true,
					email: true,
					title: true,
					imageUrl: true,
					source: true,
					company: {
						select: { ...COMPANY_SELECT, primaryContactId: true },
					},
					owner: { select: OWNER_SELECT },
					lastActivityAt: true,
					createdAt: true,
				},
			}),
			this.db.contact.count({ where }),
			this.facetCounts(input),
		]);

		return {
			rows: rows.map((row) => ({
				...row,
				isPrimaryContact: row.company?.primaryContactId === row.id,
				lastActivityAt: row.lastActivityAt?.toISOString() ?? null,
				createdAt: row.createdAt.toISOString(),
			})),
			total,
			facetCounts,
		};
	}

	async byId(id: string, userId?: string) {
		const contact = await this.db.contact.findUnique({
			where: privateContactWhere(id),
			select: {
				id: true,
				firstName: true,
				lastName: true,
				nickname: true,
				email: true,
				phone: true,
				title: true,
				seniority: true,
				birthday: true,
				linkedinUrl: true,
				twitterUrl: true,
				githubUrl: true,
				facebookUrl: true,
				gender: true,
				notes: true,
				imageUrl: true,
				enrichmentStatus: true,
				enrichmentError: true,
				createdAt: true,
				brief: {
					select: {
						narrative: true,
						sections: true,
						score: true,
						sourceUrl: true,
						refreshedAt: true,
					},
				},
				facts: {
					where: { status: { in: [FactStatus.APPLIED, FactStatus.PROPOSED] } },
					orderBy: { observedAt: "desc" },
					select: {
						id: true,
						field: true,
						value: true,
						score: true,
						band: true,
						evidence: true,
						method: true,
						sourceUrl: true,
						status: true,
						observedAt: true,
					},
				},
				company: {
					select: { ...COMPANY_SELECT, industry: true, primaryContactId: true },
				},
				owner: { select: OWNER_SELECT },
				deals: {
					select: {
						role: true,
						deal: {
							select: {
								id: true,
								name: true,
								stage: true,
								amount: true,
								currency: true,
								expectedCloseDate: true,
								owner: { select: OWNER_SELECT },
							},
						},
					},
				},
			},
		});

		if (!contact) {
			throw new NotFoundException(`No contact with id ${id}.`);
		}

		const relationship = await this.relationship(
			id,
			contact.company?.id ?? null,
			userId,
		);

		const { deals, createdAt, brief, facts, company, ...rest } = contact;
		const privateMail = await hasPrivateMail(
			this.db,
			{
				OR: [
					{ contactId: id },
					...(company ? [{ companyId: company.id }] : []),
				],
			},
			userId,
		);

		return {
			...rest,
			company,
			queued: await this.queue.isQueued({ contactId: id }),
			createdAt: createdAt.toISOString(),
			brief:
				brief && !privateMail
					? {
							...brief,
							sections: brief.sections as ContactBriefSections,
							refreshedAt: brief.refreshedAt.toISOString(),
						}
					: null,
			facts: (privateMail ? [] : facts).map((fact) => ({
				...fact,
				evidence: fact.evidence as FactEvidence[],
				observedAt: fact.observedAt.toISOString(),
			})),
			relationship,
			isPrimaryContact: company?.primaryContactId === contact.id,
			deals: deals.map(({ role, deal }) => ({
				...deal,
				role,
				amount: undefined,
				amountCents: toCents(deal.amount),
				expectedCloseDate: deal.expectedCloseDate?.toISOString() ?? null,
			})),
		};
	}

	async create(input: ContactCreateInput, actingUserId?: string) {
		const email = normalizeEmail(input.email ?? "");
		await requireContactIntakeAllowed(this.db, email);
		const ownerId = actingUserId
			? await resolveOwnerId(this.db, actingUserId, input.ownerId, "contact")
			: (input.ownerId ?? null);

		if (actingUserId && input.companyId) {
			await assertCompanyAccess(this.db, actingUserId, input.companyId);
		}

		let inferredCompany:
			| { companyId: string | null; createdDomain: string | null }
			| undefined;
		let contact: {
			id: string;
			firstName: string;
			lastName: string | null;
			nickname: string | null;
		};
		try {
			contact = await this.db.$transaction(
				async (tx) => {
					await readCustomerDuplicateScope(tx);
					if (actingUserId) {
						await requireWorkspaceRole(tx as Db, actingUserId);
						await new AccessService(tx as Db).assert(
							actingUserId,
							"contact",
							"create",
						);
						await resolveOwnerId(
							tx as Db,
							actingUserId,
							input.ownerId,
							"contact",
						);
					}
					await requireContactIntakeAllowed(tx, email);
					inferredCompany =
						!input.companyId && email
							? await this.companies.companyForEmailInTransaction(tx, email, {
									ownerId,
								})
							: undefined;
					const companyId =
						input.companyId ?? inferredCompany?.companyId ?? null;
					if (
						companyId &&
						!(await customerTaskIsActive(tx, { companyId }, true))
					)
						throw new ConflictException(
							"客户已进入回收箱，请先恢复后再新增联系人",
						);
					if (actingUserId && companyId)
						await assertCompanyAccess(tx as Db, actingUserId, companyId);
					await requireContactIntakeAllowed(tx, email);
					await this.allowAgain(tx, email);

					const created = await tx.contact.create({
						data: {
							firstName: input.firstName.trim(),
							nickname: input.nickname,
							facebookUrl: blankToNull(input.facebookUrl ?? ""),
							linkedinUrl: blankToNull(input.linkedinUrl ?? ""),
							twitterUrl: blankToNull(input.twitterUrl ?? ""),
							gender: blankToNull(input.gender ?? ""),
							notes: blankToNull(input.notes ?? ""),
							lastName: blankToNull(input.lastName ?? ""),
							email,
							phone: blankToNull(input.phone ?? ""),
							title: blankToNull(input.title ?? ""),
							companyId,
							ownerId,
						},
						select: {
							id: true,
							firstName: true,
							lastName: true,
							nickname: true,
						},
					});
					if (actingUserId && companyId) {
						await appendCustomerHistory(tx, {
							companyId,
							actorId: actingUserId,
							kind: "CONTACT_CREATE",
							contactId: created.id,
							changes: [
								{ field: "firstName", before: null, after: created.firstName },
								{ field: "lastName", before: null, after: created.lastName },
								{ field: "nickname", before: null, after: created.nickname },
								{ field: "email", before: null, after: email },
								{
									field: "phone",
									before: null,
									after: blankToNull(input.phone ?? ""),
								},
								{
									field: "title",
									before: null,
									after: blankToNull(input.title ?? ""),
								},
							],
						});
					}
					if (companyId) {
						await assertStoredCustomerPoolOwnership(tx, companyId);
						const fields: ContactDuplicateField[] = [];
						if (email) fields.push("email");
						if (input.phone?.trim()) fields.push("contactPhone");
						if (input.facebookUrl?.trim()) fields.push("socialPlatform");
						if (inferredCompany?.createdDomain)
							await assertStoredCustomerDuplicateAllowed(
								tx,
								companyId,
								input.duplicateConfirmation,
								undefined,
								true,
							);
						else if (fields.length)
							await this.checkContactDuplicates(
								tx,
								created.id,
								input.duplicateConfirmation,
								fields,
							);
					}
					return created;
				},
				{
					isolationLevel:
						PrismaNamespace.TransactionIsolationLevel.Serializable,
				},
			);
		} catch (error) {
			throw this.translate(error, "new");
		}

		this.logger.log({ message: "Contact created", contactId: contact.id });
		if (inferredCompany?.companyId && inferredCompany.createdDomain)
			await this.companies.notifyInferredCompany(
				inferredCompany.companyId,
				inferredCompany.createdDomain,
			);

		await this.agent.contactCreated(
			contact.id,
			"Added by a rep, with nothing on the record yet",
		);

		return contact;
	}

	async delete(
		id: string,
		actingUserId?: string,
	): Promise<{ id: string; name: string }> {
		if (actingUserId) await assertContactAccess(this.db, actingUserId, id);
		let deleted: {
			targets: StampTargets;
			name: string;
			suppressed: boolean;
		};

		try {
			deleted = await this.db.$transaction(async (tx) => {
				if (actingUserId) {
					await requireWorkspaceRole(tx as Db, actingUserId);
					if (
						!(await recordActionAllowed(
							tx as Db,
							actingUserId,
							"contact",
							id,
							"delete",
						))
					)
						throw new ForbiddenException("没有删除此联系人的权限");
				}
				if (!(await customerTaskIsActive(tx, { contactId: id }, true)))
					throw new ConflictException(
						"关联客户已进入回收箱，请先恢复后再删除联系人",
					);
				if (actingUserId) await assertContactAccess(tx as Db, actingUserId, id);
				const targets = await this.stamp.targetsOf({ contactId: id }, tx);

				await tx.agentTask.deleteMany({ where: { contactId: id } });
				await tx.agentEvent.deleteMany({ where: { contactId: id } });

				const contact = await tx.contact.delete({
					where: { id },
					select: {
						firstName: true,
						lastName: true,
						nickname: true,
						email: true,
					},
				});

				const name = contactDisplayName(contact);
				const suppress = normalizeEmail(contact.email ?? "");

				if (suppress) {
					await tx.suppressedContact.upsert({
						where: { email: suppress },
						create: {
							email: suppress,
							reason: `Deleted from the CRM (${name})`,
						},
						update: {},
					});
				}

				return { targets, name, suppressed: suppress !== null };
			});
		} catch (error) {
			throw this.translate(error, id);
		}

		await this.stamp.recomputeAfterDelete(deleted.targets, { contactId: id });

		this.logger.log({
			message: "Contact deleted",
			contactId: id,
			suppressed: deleted.suppressed,
		});

		return { id, name: deleted.name };
	}

	async update(id: string, input: ContactUpdateInput, actingUserId?: string) {
		if (actingUserId) {
			await assertContactAccess(this.db, actingUserId, id);
			if (input.companyId) {
				await assertCompanyAccess(this.db, actingUserId, input.companyId);
			}
		}
		const data: Prisma.ContactUpdateInput = {};
		if (input.nickname !== undefined) data.nickname = input.nickname;
		if (input.facebookUrl !== undefined)
			data.facebookUrl = blankToNull(input.facebookUrl);
		if (input.gender !== undefined) data.gender = blankToNull(input.gender);
		if (input.notes !== undefined) data.notes = blankToNull(input.notes);

		if (input.firstName !== undefined) data.firstName = input.firstName.trim();
		if (input.lastName !== undefined)
			data.lastName = blankToNull(input.lastName);
		if (input.email !== undefined) data.email = normalizeEmail(input.email);
		if (input.phone !== undefined) data.phone = blankToNull(input.phone);
		if (input.title !== undefined) data.title = blankToNull(input.title);
		if (input.linkedinUrl !== undefined) {
			data.linkedinUrl = blankToNull(input.linkedinUrl);
		}
		if (input.twitterUrl !== undefined) {
			data.twitterUrl = blankToNull(input.twitterUrl);
		}
		if (input.githubUrl !== undefined) {
			data.githubUrl = blankToNull(input.githubUrl);
		}
		if (input.companyId !== undefined) {
			data.company = input.companyId
				? { connect: { id: input.companyId } }
				: { disconnect: true };
		}
		if (input.ownerId !== undefined) {
			const ownerId = actingUserId
				? await resolveOwnerId(
						this.db,
						actingUserId,
						input.ownerId,
						"contact",
						id,
					)
				: input.ownerId;
			data.owner = ownerId
				? { connect: { id: ownerId } }
				: { disconnect: true };
		}

		try {
			return await this.db.$transaction(async (tx) => {
				await readCustomerDuplicateScope(tx);
				if (actingUserId) {
					await requireWorkspaceRole(tx as Db, actingUserId);
					if (
						!(await recordActionAllowed(
							tx as Db,
							actingUserId,
							"contact",
							id,
							"update",
						))
					)
						throw new ForbiddenException("没有编辑此联系人的权限");
					if (input.companyId)
						await assertCompanyAccess(tx as Db, actingUserId, input.companyId);
					if (input.ownerId !== undefined)
						await resolveOwnerId(
							tx as Db,
							actingUserId,
							input.ownerId,
							"contact",
							id,
						);
				}
				if (
					!(await customerTaskIsActive(
						tx,
						{ contactId: id, companyId: input.companyId },
						true,
					))
				)
					throw new ConflictException(
						"关联客户已进入回收箱，请先恢复后再编辑联系人",
					);
				const prior = await tx.contact.findUniqueOrThrow({
					where: { id },
					select: {
						firstName: true,
						lastName: true,
						nickname: true,
						email: true,
						phone: true,
						title: true,
						facebookUrl: true,
						linkedinUrl: true,
						twitterUrl: true,
						githubUrl: true,
						gender: true,
						notes: true,
					},
				});
				const updated = await tx.contact.update({
					where: { id },
					data,
					select: {
						id: true,
						firstName: true,
						lastName: true,
						companyId: true,
						nickname: true,
						email: true,
						phone: true,
						title: true,
						facebookUrl: true,
						linkedinUrl: true,
						twitterUrl: true,
						githubUrl: true,
						gender: true,
						notes: true,
					},
				});

				if (typeof data.email === "string") {
					await requireContactIntakeAllowed(tx, data.email);
					await this.allowAgain(tx, data.email);
				}
				if (updated.companyId) {
					await assertStoredCustomerPoolOwnership(tx, updated.companyId);
					if (actingUserId)
						await assertCompanyAccess(
							tx as Db,
							actingUserId,
							updated.companyId,
						);
					const fields: ContactDuplicateField[] = [];
					if (input.email !== undefined || input.companyId !== undefined)
						fields.push("email");
					if (input.phone !== undefined || input.companyId !== undefined)
						fields.push("contactPhone");
					if (
						input.facebookUrl !== undefined ||
						input.linkedinUrl !== undefined ||
						input.twitterUrl !== undefined ||
						input.companyId !== undefined
					)
						fields.push("socialPlatform");
					if (fields.length)
						await this.checkContactDuplicates(
							tx,
							updated.id,
							input.duplicateConfirmation,
							fields,
						);
				}

				const historyFields = [
					"firstName",
					"lastName",
					"nickname",
					"email",
					"phone",
					"title",
					"facebookUrl",
					"linkedinUrl",
					"twitterUrl",
					"githubUrl",
					"gender",
					"notes",
				] as const;
				const changes = historyFields
					.filter((field) => prior[field] !== updated[field])
					.map((field) => ({
						field,
						before: prior[field],
						after: updated[field],
					}));
				if (actingUserId && updated.companyId && changes.length)
					await appendCustomerHistory(tx, {
						companyId: updated.companyId,
						actorId: actingUserId,
						kind: "CONTACT_EDIT",
						contactId: id,
						changes,
					});
				return {
					id: updated.id,
					nickname: updated.nickname,
					firstName: updated.firstName,
					lastName: updated.lastName,
				};
			});
		} catch (error) {
			throw this.translate(error, id);
		}
	}

	private async checkContactDuplicates(
		tx: Prisma.TransactionClient,
		id: string,
		confirmation: z.input<typeof customerDuplicateConfirmation> | undefined,
		fields: ContactDuplicateField[],
	) {
		await assertStoredContactDuplicateAllowed(tx, id, confirmation, fields);
	}

	private async allowAgain(
		tx: Prisma.TransactionClient,
		email: string | null,
	): Promise<void> {
		if (!email) return;
		await tx.suppressedContact.deleteMany({
			where: { email: { equals: email, mode: "insensitive" } },
		});
	}

	private async relationship(
		contactId: string,
		companyId: string | null,
		userId?: string,
	) {
		const now = new Date();

		const [threads, lastReply, meetings, nextMeeting, colleagues] =
			await Promise.all([
				this.db.emailMessage.groupBy({
					by: ["threadId"],
					where: { thread: { contactId }, ...readableMailMessages(userId) },
					_count: { _all: true },
				}),
				this.db.emailMessage.findFirst({
					where: {
						thread: { contactId },
						direction: "INBOUND",
						...readableMailMessages(userId),
					},
					orderBy: { sentAt: "desc" },
					select: { sentAt: true },
				}),
				this.db.calendarEvent.count({
					where: {
						OR: [{ contactId }, { attendees: { some: { contactId } } }],
					},
				}),
				this.db.calendarEvent.findFirst({
					where: {
						startsAt: { gt: now },
						OR: [{ contactId }, { attendees: { some: { contactId } } }],
					},
					orderBy: { startsAt: "asc" },
					select: { title: true, startsAt: true },
				}),
				companyId
					? this.db.contact.findMany({
							where: { companyId, id: { not: contactId } },
							orderBy: { lastActivityAt: { sort: "desc", nulls: "last" } },
							take: 4,
							select: {
								id: true,
								firstName: true,
								lastName: true,
								nickname: true,
								title: true,
							},
						})
					: Promise.resolve([]),
			]);

		return {
			emails: threads.reduce((sum, thread) => sum + thread._count._all, 0),
			threads: threads.length,
			lastReplyAt: lastReply?.sentAt.toISOString() ?? null,
			meetings,
			nextMeeting: nextMeeting
				? {
						title: nextMeeting.title,
						startsAt: nextMeeting.startsAt.toISOString(),
					}
				: null,
			colleagues: colleagues.map((colleague) => ({
				id: colleague.id,
				name: contactDisplayName(colleague),
				title: colleague.title,
			})),
		};
	}

	async enrich(
		id: string,
		actingUserId?: string,
	): Promise<{ id: string; queued: true }> {
		if (actingUserId) await assertContactAccess(this.db, actingUserId, id);
		const contact = await this.db.contact.findUnique({
			where: { id },
			select: { id: true, imageUrl: true, linkedinUrl: true },
		});

		if (!contact) {
			throw new NotFoundException(`No contact with id ${id}.`);
		}

		await this.db.contact.update({
			where: { id },
			data: { enrichmentStatus: "PENDING", enrichmentError: null },
		});

		await this.agent.contactCreated(
			id,
			contact.linkedinUrl && !contact.imageUrl
				? "A rep asked for a fresh look — they have a LinkedIn profile on file but no picture"
				: "A rep asked for a fresh look",
		);

		return { id, queued: true };
	}

	async decideFact(
		input: FactDecisionInput,
		userId: string,
	): Promise<{ contactId: string; field: string; applied: boolean }> {
		const fact = await this.db.contactFact.findUnique({
			where: { id: input.factId },
			select: {
				id: true,
				contactId: true,
				field: true,
				value: true,
				status: true,
			},
		});

		if (!fact) {
			throw new NotFoundException(`No fact with id ${input.factId}.`);
		}

		await assertContactAccess(this.db, userId, fact.contactId);

		if (fact.status !== FactStatus.PROPOSED) {
			throw new ConflictException("That suggestion has already been settled.");
		}

		const accepted = input.decision === "accept";
		const column = FACT_COLUMNS[fact.field];

		await this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM contact WHERE id = ${fact.contactId} FOR UPDATE`;
			await requireWorkspaceRole(tx as Db, userId);
			if (
				!(await recordActionAllowed(
					tx as Db,
					userId,
					"contact",
					fact.contactId,
					"update",
				))
			)
				throw new ForbiddenException("没有编辑此联系人的权限");

			const contact = await tx.contact.findUnique({
				where: { id: fact.contactId },
				select: { companyId: true },
			});
			if (
				!contact ||
				(await hasPrivateMail(
					tx as Db,
					{
						OR: [
							{ contactId: fact.contactId },
							...(contact.companyId ? [{ companyId: contact.companyId }] : []),
						],
					},
					userId,
				))
			)
				throw new NotFoundException(`No fact with id ${input.factId}.`);

			const settled = await tx.contactFact.updateMany({
				where: { id: fact.id, status: FactStatus.PROPOSED },
				data: {
					status: accepted ? FactStatus.APPLIED : FactStatus.DISMISSED,
					decidedById: userId,
					decidedAt: new Date(),
				},
			});
			if (settled.count !== 1)
				throw new ConflictException(
					"That suggestion has already been settled.",
				);

			if (accepted) {
				await tx.contactFact.updateMany({
					where: {
						id: { not: fact.id },
						contactId: fact.contactId,
						field: fact.field,
						status: FactStatus.APPLIED,
					},
					data: { status: FactStatus.SUPERSEDED, supersededAt: new Date() },
				});
			}

			if (accepted && column) {
				await tx.contact.update({
					where: { id: fact.contactId },
					data: { [column]: fact.value },
				});
			}

			if (accepted && fact.field === "name") {
				const [firstName, ...rest] = fact.value.trim().split(/\s+/);
				if (firstName) {
					await tx.contact.update({
						where: { id: fact.contactId },
						data: {
							firstName,
							lastName: rest.length > 0 ? rest.join(" ") : null,
						},
					});
				}
			}
		});

		this.logger.log({
			message: "Fact decided",
			factId: fact.id,
			contactId: fact.contactId,
			field: fact.field,
			decision: input.decision,
		});

		return { contactId: fact.contactId, field: fact.field, applied: accepted };
	}

	private searchFilter(q: string): Prisma.ContactWhereInput {
		const term = q.trim();
		if (!term) return {};

		return {
			OR: readableFieldSearch<Prisma.ContactWhereInput>(
				"Contact",
				[
					{ nickname: { contains: term, mode: "insensitive" } },
					{ firstName: { contains: term, mode: "insensitive" } },
					{ lastName: { contains: term, mode: "insensitive" } },
					{ email: { contains: term, mode: "insensitive" } },
					{ company: { name: { contains: term, mode: "insensitive" } } },
				],
				currentAccess()?.fieldAccess,
				currentAccess()?.fieldObject,
			),
		};
	}

	private buildWhere(input: ContactListInput): Prisma.ContactWhereInput {
		const where: Prisma.ContactWhereInput = {
			...this.searchFilter(input.q),
			...ownerFilter(input.owner),
		};

		if (input.company !== FACET_ALL) {
			where.companyId = input.company === NO_COMPANY ? null : input.company;
		}

		if (input.source !== FACET_ALL) {
			where.source = input.source as RecordSource;
		}

		return where;
	}

	private async facetCounts(input: ContactListInput) {
		const where = this.searchFilter(input.q);

		const [owners, companies, sources] = await Promise.all([
			this.db.contact.groupBy({
				by: ["ownerId"],
				where,
				_count: { _all: true },
			}),
			this.db.contact.groupBy({
				by: ["companyId"],
				where,
				_count: { _all: true },
			}),
			this.db.contact.groupBy({
				by: ["source"],
				where,
				_count: { _all: true },
			}),
		]);

		return {
			owner: countsByKey(owners, "ownerId", FACET_UNASSIGNED),
			company: countsByKey(companies, "companyId", NO_COMPANY),
			source: countsByKey(sources, "source"),
		};
	}

	private translate(error: unknown, id: string): unknown {
		if (error instanceof CustomerDuplicateScopeError)
			return new ConflictException(error.message);
		if (error instanceof CustomerDuplicateRejectedError)
			return new ConflictException({
				message: error.message,
				duplicate: error.decision,
			});
		if (error instanceof CustomerNumberExhaustedError)
			return new ConflictException(error.message);
		if (error instanceof CustomerCapacityExceededError)
			return new ConflictException(error.message);
		if (isTransactionWriteConflict(error))
			return new ConflictException("客户或联系人已更新，请重试");
		if (error instanceof PrismaNamespace.PrismaClientKnownRequestError) {
			if (error.code === "P2025") {
				return new NotFoundException(`No contact with id ${id}.`);
			}
			if (error.code === "P2002") {
				return new ConflictException(
					"Another contact already uses that email address.",
				);
			}
		}
		return error;
	}
}
