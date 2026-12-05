import {
	ActivityType,
	type Db,
	EnrichmentStatus,
	Prisma,
	RecordSource,
} from "@crm/db";
import {
	assertCustomerCapacityAvailable,
	CustomerCapacityExceededError,
} from "@crm/db/customer-capacity";
import {
	assertStoredContactDuplicateAllowed,
	assertStoredCustomerDuplicateAllowed,
	CustomerDuplicateRejectedError,
	CustomerDuplicateScopeError,
	customerAutomaticMatchingScope,
	readCustomerDuplicateScope,
	resolveAutomaticCustomerPoolAssignment,
	resolveAutomaticCustomerPoolGroup,
} from "@crm/db/customer-duplicate-check";
import { customerDuplicateRejection } from "@crm/db/customer-duplicate-policy";
import {
	CustomerNumberExhaustedError,
	reserveCustomerNumber,
} from "@crm/db/customer-number";
import { ownMailMessages } from "@crm/db/mail-access";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { AgentTriggerService } from "../agent/agent-trigger.service";
import { AiExtractService } from "../agent/ai-extract.service";
import {
	CustomerSourceSelectionRequired,
	resolveCustomerSourceValue,
} from "../companies/customer-source-value";
import { domainFromEmail, normalizeDomain } from "../companies/domain";
import { requireContactIntakeAllowed } from "../contacts/contact-intake-policy";
import {
	assertCompanyAccess,
	assertContactAccess,
	requireWorkspaceRole,
	resolveOwnerId,
} from "../crm/access";
import { ActivityStampService } from "../crm/activity-stamp.service";
import { normalizeEmail } from "../crm/values";
import { InjectDatabase } from "../database/database.constants";
import type { ManualLeadInput } from "../google/google.contracts";

export type MailLeadIntakeOutcome =
	| { status: "unavailable" | "needs-review" }
	| {
			status: "already-linked" | "matched" | "created";
			companyId: string | null;
			contactId: string | null;
	  };

type IntakeThread = {
	id: string;
	subject: string | null;
	lastMessageAt: Date;
	companyId: string | null;
	contactId: string | null;
	messages: {
		fromEmail: string;
		fromName: string | null;
		subject: string | null;
		body: string | null;
	}[];
};

type LeadFields = {
	name: string;
	domain: string | null;
	email: string;
	personName: string | null;
	phone: string | null;
	leadSource: string | null;
	defaultLeadSource?: boolean;
	productInterest: string | null;
	duplicateConfirmation?: ManualLeadInput["duplicateConfirmation"];
};

type IntakeTransaction = {
	tx: Prisma.TransactionClient;
	afterCommit: (() => Promise<void>)[];
};

@Injectable()
export class MailLeadIntakeService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly extraction: AiExtractService,
		private readonly agent: AgentTriggerService,
		private readonly stamp: ActivityStampService,
	) {}

	async createCustomerFromThread(
		threadId: string,
		ownerId: string,
	): Promise<MailLeadIntakeOutcome> {
		const thread = await this.unlinkedThread(threadId, ownerId);
		if ("status" in thread) return thread;

		const extracted = await this.extraction.extract(this.transcript(thread));
		if (!extracted) return { status: "unavailable" };

		const email = normalizeEmail(extracted.email ?? "");
		if (!email) return { status: "needs-review" };

		return this.persist(
			thread,
			{
				name: extracted.name,
				domain: normalizeDomain(extracted.domain),
				email,
				personName: extracted.personName,
				phone: extracted.phone,
				leadSource: extracted.leadSource ?? "Email",
				defaultLeadSource: extracted.leadSource == null,
				productInterest: extracted.productInterest,
			},
			ownerId,
			true,
		).catch((error: unknown) => {
			if (error instanceof CustomerSourceSelectionRequired)
				return { status: "needs-review" as const };
			if (error instanceof ConflictException) {
				const response = error.getResponse();
				if (typeof response === "object" && "duplicate" in response) {
					const duplicate = customerDuplicateRejection.safeParse(
						response.duplicate,
					);
					if (
						duplicate.success &&
						duplicate.data.status === "CONFIRMATION_REQUIRED"
					)
						return { status: "needs-review" as const };
				}
			}
			throw error;
		});
	}

	async createCustomerFromThreadManual(
		threadId: string,
		input: ManualLeadInput,
		ownerId: string,
	): Promise<MailLeadIntakeOutcome> {
		return this.manualLead(threadId, input, ownerId);
	}

	async createCustomerFromThreadManualInTransaction(
		threadId: string,
		input: ManualLeadInput,
		ownerId: string,
		tx: Prisma.TransactionClient,
		afterCommit: (() => Promise<void>)[],
	): Promise<MailLeadIntakeOutcome> {
		return this.manualLead(threadId, input, ownerId, { tx, afterCommit });
	}

	private async manualLead(
		threadId: string,
		input: ManualLeadInput,
		ownerId: string,
		transaction?: IntakeTransaction,
	): Promise<MailLeadIntakeOutcome> {
		const thread = await this.unlinkedThread(threadId, ownerId, transaction);
		if ("status" in thread) return thread;

		const email = normalizeEmail(input.email);
		if (!email) {
			throw new BadRequestException("A valid email address is required.");
		}

		return this.persist(
			thread,
			{
				name: input.companyName,
				domain: normalizeDomain(input.domain) ?? domainFromEmail(email),
				email,
				personName:
					[input.firstName, input.lastName].filter(Boolean).join(" ").trim() ||
					null,
				phone: input.phone ?? null,
				leadSource: input.leadSource === undefined ? "Email" : input.leadSource,
				defaultLeadSource: input.leadSource === undefined,
				productInterest: null,
				duplicateConfirmation: input.duplicateConfirmation,
			},
			ownerId,
			false,
			transaction,
		);
	}

	private async unlinkedThread(
		threadId: string,
		ownerId: string,
		transaction?: IntakeTransaction,
	) {
		await requireWorkspaceRole((transaction?.tx ?? this.db) as Db, ownerId);
		const thread = await this.thread(threadId, ownerId, transaction);
		if (thread.companyId || thread.contactId) {
			return {
				status: "already-linked" as const,
				companyId: thread.companyId,
				contactId: thread.contactId,
			};
		}
		return thread;
	}

	private async persist(
		thread: IntakeThread,
		fields: LeadFields,
		ownerId: string,
		automated = false,
		transaction?: IntakeTransaction,
	): Promise<MailLeadIntakeOutcome> {
		const reader = (transaction?.tx ?? this.db) as Db;
		await new AccessService(reader).assert(ownerId, "company", "create");
		await new AccessService(reader).assert(ownerId, "contact", "create");
		const email = fields.email;
		const domain = fields.domain;
		const { matchingContacts, matchingCompanies } = await this.transact(
			transaction,
			async (tx) => {
				const scope = await customerAutomaticMatchingScope(tx, ownerId);
				const matchingContacts = await tx.contact.findMany({
					where: {
						email,
						...(Object.keys(scope).length ? { company: { is: scope } } : {}),
					},
					take: 2,
					select: { id: true, companyId: true },
				});
				const matchingCompanies = domain
					? await tx.company.findMany({
							where: { AND: [{ domain }, scope] },
							take: 2,
							select: { id: true },
						})
					: [];
				return { matchingContacts, matchingCompanies };
			},
		).catch((error: unknown) => {
			if (error instanceof CustomerDuplicateScopeError)
				throw new ConflictException(error.message);
			throw error;
		});
		if (matchingContacts.length > 1 || matchingCompanies.length > 1)
			throw new ConflictException(
				"邮箱或域名匹配多个客户或联系人，请明确选择后关联",
			);
		const existingContact = matchingContacts[0] ?? null;
		const existingCompany = matchingCompanies[0] ?? null;

		if (existingContact) {
			await assertContactAccess(reader, ownerId, existingContact.id);
		}
		if (existingContact?.companyId) {
			await this.link(
				thread,
				existingContact.companyId,
				existingContact.id,
				ownerId,
				transaction,
			);
			return {
				status: "matched",
				companyId: existingContact.companyId,
				contactId: existingContact.id,
			};
		}
		if (existingCompany) {
			await assertCompanyAccess(reader, ownerId, existingCompany.id);
		}

		const person = splitPersonName(fields.personName, email);
		const companyName =
			fields.name.trim() || fields.personName?.trim() || email;
		const created = await this.transact(
			transaction,
			async (tx) => {
				await readCustomerDuplicateScope(tx);
				const matchingScope = await customerAutomaticMatchingScope(tx, ownerId);
				const matchedCompanyId =
					existingContact?.companyId ?? existingCompany?.id;
				if (
					matchedCompanyId &&
					!(await tx.company.findFirst({
						where: { AND: [{ id: matchedCompanyId }, matchingScope] },
						select: { id: true },
					}))
				)
					throw new ConflictException("客户归属已变化，请重新匹配");
				await requireWorkspaceRole(tx as Db, ownerId);
				await new AccessService(tx as Db).assert(ownerId, "company", "create");
				await new AccessService(tx as Db).assert(ownerId, "contact", "create");
				if (existingCompany)
					await assertCompanyAccess(tx as Db, ownerId, existingCompany.id);
				if (existingContact)
					await assertContactAccess(tx as Db, ownerId, existingContact.id);
				if (!existingContact) await requireContactIntakeAllowed(tx, email);
				let sourceName = fields.leadSource;
				if (!existingCompany && fields.defaultLeadSource) {
					const sources = await tx.customerSource.findMany({
						where: { normalizedName: { in: ["email", "业务邮件"] } },
						select: {
							normalizedName: true,
							enabled: true,
							parentId: true,
							targets: true,
						},
					});
					if (
						!sources.some((source) => source.normalizedName === "email") &&
						sources.some(
							(source) =>
								source.normalizedName === "业务邮件" &&
								source.enabled &&
								source.parentId === null &&
								source.targets.includes("LEAD"),
						)
					)
						sourceName = "业务邮件";
				}
				const leadSource = existingCompany
					? null
					: await resolveCustomerSourceValue(tx, sourceName, "LEAD");
				const assignment = automated
					? await resolveAutomaticCustomerPoolAssignment(tx, { ownerId })
					: {
							ownerId,
							poolState: "PRIVATE" as const,
							poolGroupId: existingCompany
								? null
								: await resolveAutomaticCustomerPoolGroup(tx, { ownerId }),
						};
				if (!existingCompany)
					await assertCustomerCapacityAvailable(tx, assignment.ownerId);
				const company = existingCompany
					? existingCompany
					: await tx.company.create({
							data: {
								name: companyName,
								poolGroupId: assignment.poolGroupId,
								customerNumber: await reserveCustomerNumber(tx),
								domain,
								website: domain ? `https://${domain}` : null,
								ownerId: assignment.ownerId,
								poolState: assignment.poolState,
								poolEnteredAt:
									assignment.poolState === "PUBLIC" ? new Date() : null,
								followingMembers:
									assignment.poolState === "PRIVATE" && assignment.ownerId
										? {
												create: {
													userId: assignment.ownerId,
													grantedById: ownerId,
												},
											}
										: undefined,
								customerType: "LEAD",
								leadSource,
								productInterest: fields.productInterest,
								enrichmentStatus: EnrichmentStatus.PENDING,
								source: RecordSource.EMAIL,
							},
							select: { id: true },
						});
				const contact = existingContact
					? await tx.contact.update({
							where: { id: existingContact.id },
							data: {
								companyId: company.id,
								ownerId: await resolveOwnerId(
									tx as Db,
									ownerId,
									assignment.ownerId,
									"contact",
									existingContact.id,
								),
							},
							select: { id: true },
						})
					: await tx.contact.create({
							data: {
								firstName: person.firstName,
								lastName: person.lastName,
								email,
								phone: fields.phone,
								companyId: company.id,
								ownerId: assignment.ownerId,
								source: RecordSource.EMAIL,
							},
							select: { id: true },
						});

				if (!existingCompany)
					await assertStoredCustomerDuplicateAllowed(
						tx,
						company.id,
						fields.duplicateConfirmation,
						undefined,
						true,
					);
				else
					await assertStoredContactDuplicateAllowed(
						tx,
						contact.id,
						fields.duplicateConfirmation,
					);
				if (!existingCompany && automated && assignment.ownerId === null)
					await tx.accessAudit.create({
						data: {
							actorId: ownerId,
							action: "customer_pool_group.automatic_fallback",
							targetId: company.id,
							after: {
								reason: "NO_GROUP",
								poolGroupId: assignment.poolGroupId,
								ownerId: null,
								poolState: assignment.poolState,
							},
						},
					});
				await tx.company.updateMany({
					where: { id: company.id, primaryContactId: null },
					data: { primaryContactId: contact.id },
				});
				const linked = await tx.emailThread.updateMany({
					where: {
						id: thread.id,
						companyId: thread.companyId,
						contactId: thread.contactId,
						lastMessageAt: thread.lastMessageAt,
						messages: { some: ownMailMessages(ownerId) },
					},
					data: { companyId: company.id, contactId: contact.id },
				});
				if (linked.count !== 1)
					throw new ConflictException("邮件状态已更新，请重新匹配");
				await tx.activity.upsert({
					where: { emailThreadId: thread.id },
					create: {
						type: ActivityType.EMAIL,
						subject: thread.subject ?? "(no subject)",
						body: latestBody(thread),
						occurredAt: thread.lastMessageAt,
						companyId: company.id,
						contactId: contact.id,
						createdById: ownerId,
						emailThreadId: thread.id,
						meta: { synced: true, source: "mail-lead-intake" },
					},
					update: { companyId: company.id, contactId: contact.id },
				});

				return {
					companyId: company.id,
					contactId: contact.id,
					companyCreated: existingCompany === null,
					contactCreated: existingContact === null,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		).catch((error: unknown) => {
			if (error instanceof CustomerDuplicateScopeError)
				throw new ConflictException(error.message);
			if (error instanceof CustomerDuplicateRejectedError)
				throw new ConflictException({
					message: error.message,
					duplicate: error.decision,
				});
			if (error instanceof CustomerNumberExhaustedError)
				throw new BadRequestException(error.message);
			if (error instanceof CustomerCapacityExceededError)
				throw new ConflictException(error.message);
			if (isTransactionWriteConflict(error))
				throw new ConflictException("客户或邮件状态已更新，请重试");
			throw error;
		});

		await this.stamp.touch(
			{ companyId: created.companyId, contactId: created.contactId },
			thread.lastMessageAt,
			transaction?.tx,
		);
		if (created.contactCreated) {
			const effect = () =>
				this.agent.contactCreated(
					created.contactId,
					"Created from a confirmed email lead",
				);
			if (transaction) transaction.afterCommit.push(effect);
			else await effect();
		}
		if (created.companyCreated) {
			const effect = () =>
				this.agent.companyCreated(
					created.companyId,
					"Created from a confirmed email lead",
				);
			if (transaction) transaction.afterCommit.push(effect);
			else await effect();
		}

		return {
			status: created.companyCreated ? "created" : "matched",
			companyId: created.companyId,
			contactId: created.contactId,
		};
	}

	private async thread(
		threadId: string,
		ownerId: string,
		transaction?: IntakeTransaction,
	): Promise<IntakeThread> {
		const thread = await (transaction?.tx ?? this.db).emailThread.findFirst({
			where: { id: threadId, messages: { some: ownMailMessages(ownerId) } },
			select: {
				id: true,
				subject: true,
				lastMessageAt: true,
				companyId: true,
				contactId: true,
				messages: {
					where: ownMailMessages(ownerId),
					orderBy: { sentAt: "asc" },
					select: {
						fromEmail: true,
						fromName: true,
						subject: true,
						body: true,
					},
				},
			},
		});
		if (!thread) {
			throw new NotFoundException(`No email thread with id ${threadId}.`);
		}
		return { ...thread, subject: thread.messages.at(-1)?.subject ?? null };
	}

	private transcript(thread: IntakeThread): string {
		return thread.messages
			.map(
				(message) =>
					`From: ${message.fromName ?? ""} <${message.fromEmail}>\nSubject: ${message.subject ?? thread.subject ?? ""}\n${message.body ?? ""}`,
			)
			.join("\n\n");
	}

	private async link(
		thread: IntakeThread,
		companyId: string,
		contactId: string,
		ownerId: string,
		transaction?: IntakeTransaction,
	): Promise<void> {
		await this.transact(transaction, async (tx) => {
			const scope = await customerAutomaticMatchingScope(tx, ownerId);
			await assertCompanyAccess(tx as Db, ownerId, companyId);
			await assertContactAccess(tx as Db, ownerId, contactId);
			if (
				!(await tx.company.findFirst({
					where: { AND: [{ id: companyId }, scope] },
					select: { id: true },
				}))
			)
				throw new ConflictException("客户归属已变化，请重新匹配");
			if (
				!(await tx.contact.findFirst({
					where: { id: contactId, companyId },
					select: { id: true },
				}))
			)
				throw new ConflictException("联系人归属已变化，请重新匹配");
			const linked = await tx.emailThread.updateMany({
				where: {
					id: thread.id,
					companyId: thread.companyId,
					contactId: thread.contactId,
					lastMessageAt: thread.lastMessageAt,
					messages: { some: ownMailMessages(ownerId) },
				},
				data: { companyId, contactId },
			});
			if (linked.count !== 1)
				throw new ConflictException("邮件状态已更新，请重新匹配");
			await tx.activity.upsert({
				where: { emailThreadId: thread.id },
				create: {
					type: ActivityType.EMAIL,
					subject: thread.subject ?? "(no subject)",
					body: latestBody(thread),
					occurredAt: thread.lastMessageAt,
					companyId,
					contactId,
					createdById: ownerId,
					emailThreadId: thread.id,
					meta: { synced: true, source: "mail-lead-intake" },
				},
				update: { companyId, contactId },
			});
		});
		await this.stamp.touch(
			{ companyId, contactId },
			thread.lastMessageAt,
			transaction?.tx,
		);
	}

	private transact<T>(
		transaction: IntakeTransaction | undefined,
		operation: (tx: Prisma.TransactionClient) => Promise<T>,
		options?: {
			isolationLevel?: Prisma.TransactionIsolationLevel;
			timeout?: number;
			maxWait?: number;
		},
	): Promise<T> {
		return transaction
			? operation(transaction.tx)
			: this.db.$transaction(operation, options);
	}
}

function splitPersonName(
	personName: string | null,
	email: string,
): { firstName: string; lastName: string | null } {
	const parts = personName?.trim().split(/\s+/).filter(Boolean) ?? [];
	return {
		firstName: parts[0] ?? email.split("@")[0] ?? "Lead",
		lastName: parts.length > 1 ? parts.slice(1).join(" ") : null,
	};
}

function latestBody(thread: IntakeThread): string | null {
	const body = thread.messages.at(-1)?.body?.trim();
	return body ? body.slice(0, 200) : null;
}
