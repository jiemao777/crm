import { workspaceDomains } from "@crm/auth/workspace";
import { type Db, Prisma, RecordSource } from "@crm/db";
import {
	assertStoredContactDuplicateAllowed,
	assertStoredCustomerDuplicateAllowed,
	CustomerDuplicateRejectedError,
	CustomerDuplicateScopeError,
	customerAutomaticMatchingScope,
	readCustomerDuplicateScope,
	resolveAutomaticCustomerPoolAssignment,
} from "@crm/db/customer-duplicate-check";
import {
	assertCustomerContactIntakeAllowed,
	CustomerContactIntakeBlockedError,
} from "@crm/db/customer-intake-blacklist";
import { Injectable, Logger } from "@nestjs/common";
import { AgentTriggerService } from "../agent/agent-trigger.service";
import { CompanyDirectoryService } from "../companies/company-directory.service";
import { CustomerIdentityAmbiguousException } from "../companies/customer-identity-ambiguous.exception";
import { EnrichmentLogService } from "../crm/enrichment-log.service";
import { InjectDatabase } from "../database/database.constants";
import {
	dominantDomain,
	externalParticipants,
	isDerivedName,
	isMachineAddress,
	type Participant,
	splitName,
	workDomain,
} from "./participants";
import { uniqueIdentityIndex } from "./unique-identity-index";

export type SyncRecordSource =
	| typeof RecordSource.EMAIL
	| typeof RecordSource.CALENDAR;

export type MatchResult = {
	companyId: string | null;
	contactId: string | null;
	external: Participant[];
};

export type MatchContext = {
	ourAddresses: ReadonlySet<string>;
	ourDomains: ReadonlySet<string>;
	suppressedDomains: ReadonlySet<string>;
	suppressedEmails: ReadonlySet<string>;
};

export type MatchRequest = {
	participants: readonly Participant[];
	allowCreate: boolean;
	source: SyncRecordSource;
	ownerId: string;
};

@Injectable()
export class GoogleMatchService {
	private readonly logger = new Logger(GoogleMatchService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly companies: CompanyDirectoryService,
		private readonly agent: AgentTriggerService,
		private readonly log: EnrichmentLogService,
	) {}

	async internalIdentity(): Promise<{
		addresses: Set<string>;
		domains: Set<string>;
	}> {
		const [users, mailboxes] = await Promise.all([
			this.db.user.findMany({ select: { email: true } }),
			this.db.zohoMailbox.findMany({ select: { email: true } }),
		]);

		const addresses = new Set<string>();
		const domains = new Set<string>(workspaceDomains());

		for (const entry of [...users, ...mailboxes]) {
			const email = entry.email.trim().toLowerCase();
			addresses.add(email);

			const domain = workDomain(email);
			if (domain) domains.add(domain);
		}

		return { addresses, domains };
	}

	async suppressedDomains(): Promise<Set<string>> {
		const rows = await this.db.suppressedDomain.findMany({
			select: { domain: true },
		});
		return new Set(rows.map((row) => row.domain));
	}

	async suppressedEmails(): Promise<Set<string>> {
		const rows = await this.db.suppressedContact.findMany({
			select: { email: true },
		});
		return new Set(rows.map((row) => row.email.toLowerCase()));
	}

	async resolve(
		request: MatchRequest,
		context: MatchContext,
	): Promise<MatchResult> {
		const external = externalParticipants(request.participants, {
			ourDomains: context.ourDomains,
			ourAddresses: context.ourAddresses,
			suppressedDomains: context.suppressedDomains,
			suppressedEmails: context.suppressedEmails,
		});
		const contactEmails = [
			...new Set(
				request.participants
					.map((participant) => participant.email.trim().toLowerCase())
					.filter((email) => this.canMatchKnownContact(email, context)),
			),
		];
		const candidates = await this.matchingCandidates(
			request,
			contactEmails,
			external,
		);
		if (!candidates) return { companyId: null, contactId: null, external };
		if (contactEmails.length > 0) {
			const contacts = candidates.contacts.filter((contact) =>
				contactEmails.includes(contact.email?.toLowerCase() ?? ""),
			);
			const { unique: byEmail, ambiguous } = uniqueIdentityIndex(
				contacts,
				(contact) => contact.email,
			);
			if (ambiguous.size > 0)
				return { companyId: null, contactId: null, external };
			const contact = contactEmails
				.map((email) => byEmail.get(email))
				.find((entry) => entry !== undefined);
			if (contact) {
				return {
					companyId: contact.companyId,
					contactId: contact.id,
					external,
				};
			}
		}

		if (external.length === 0) {
			return { companyId: null, contactId: null, external };
		}

		const matchingContacts = candidates.contacts.filter((contact) =>
			external.some(
				(person) => person.email.toLowerCase() === contact.email?.toLowerCase(),
			),
		);
		const fallback = uniqueIdentityIndex(
			matchingContacts,
			(contact) => contact.email,
		);
		if (fallback.ambiguous.size > 0)
			return { companyId: null, contactId: null, external };
		const contact = external
			.map((person) => fallback.unique.get(person.email.toLowerCase()))
			.find(Boolean);

		if (contact) {
			return {
				companyId: contact.companyId,
				contactId: contact.id,
				external,
			};
		}

		const domains = [
			...new Set(
				external
					.map((person) => workDomain(person.email))
					.filter((domain): domain is string => domain !== null),
			),
		];

		const known = candidates.companies.filter(
			(company) => company.domain !== null && domains.includes(company.domain),
		);

		const knownDomains = new Set(
			known
				.map((company) => company.domain)
				.filter((domain): domain is string => domain !== null),
		);

		const domain = dominantDomain(external, knownDomains);
		if (!domain) return { companyId: null, contactId: null, external };

		const matches = known.filter((company) => company.domain === domain);
		if (matches.length > 1)
			return { companyId: null, contactId: null, external };
		const existing = matches[0];
		if (existing) {
			const contactId = request.allowCreate
				? await this.createContact(external, domain, existing.id, request)
				: null;
			try {
				const current = await this.db.$transaction(async (tx) => {
					const scope = await customerAutomaticMatchingScope(
						tx,
						request.ownerId,
					);
					return tx.company.findFirst({
						where: { id: existing.id, ...scope, recycleEntry: { is: null } },
						select: { id: true },
					});
				});
				if (!current) return { companyId: null, contactId: null, external };
			} catch (error) {
				if (error instanceof CustomerDuplicateScopeError)
					return { companyId: null, contactId: null, external };
				throw error;
			}
			return {
				companyId: existing.id,
				contactId,
				external,
			};
		}

		if (!request.allowCreate) {
			return { companyId: null, contactId: null, external };
		}

		return this.create(external, domain, request, context);
	}

	private async matchingCandidates(
		request: MatchRequest,
		contactEmails: string[],
		external: Participant[],
	) {
		try {
			return await this.db.$transaction(async (tx) => {
				const scope = await readCustomerDuplicateScope(tx);
				const companyScope = await customerAutomaticMatchingScope(
					tx,
					request.ownerId,
				);
				const contacts = await tx.contact.findMany({
					where: {
						email: {
							in: [
								...new Set([
									...contactEmails,
									...external.map((person) => person.email),
								]),
							],
							mode: "insensitive",
						},
						...(scope.activeDuplicateScope === "POOL_GROUP"
							? { company: { is: companyScope } }
							: {}),
					},
					select: { id: true, email: true, companyId: true },
				});
				const domains = external
					.map((person) => workDomain(person.email))
					.filter((domain): domain is string => domain !== null);
				const companies = await tx.company.findMany({
					where: { AND: [{ domain: { in: domains } }, companyScope] },
					select: { id: true, domain: true },
				});
				return { contacts, companies };
			});
		} catch (error) {
			if (error instanceof CustomerDuplicateScopeError) return null;
			throw error;
		}
	}

	private canMatchKnownContact(email: string, context: MatchContext): boolean {
		if (!email || context.ourAddresses.has(email)) return false;
		if (context.suppressedEmails.has(email) || isMachineAddress(email)) {
			return false;
		}

		const domain = workDomain(email);
		return (
			domain === null ||
			(!context.ourDomains.has(domain) &&
				!context.suppressedDomains.has(domain))
		);
	}

	private async create(
		external: Participant[],
		domain: string,
		request: MatchRequest,
		context: MatchContext,
	): Promise<MatchResult> {
		const lead =
			external.find((person) => workDomain(person.email) === domain) ??
			external[0];

		if (!lead) return { companyId: null, contactId: null, external };

		let persisted: {
			company: Awaited<
				ReturnType<CompanyDirectoryService["companyForEmailInTransaction"]>
			>;
			contact: Awaited<ReturnType<GoogleMatchService["persistContact"]>>;
		} | null;
		try {
			persisted = await this.db.$transaction(
				async (tx) => {
					await readCustomerDuplicateScope(tx);
					await assertCustomerContactIntakeAllowed(tx, lead.email);
					const company = await this.companies.companyForEmailInTransaction(
						tx,
						lead.email,
						{ ownerId: request.ownerId, automated: true },
					);
					if (!company.companyId) return null;
					await tx.company.update({
						where: { id: company.companyId },
						data: { source: request.source },
					});
					const contact = await this.persistContact(
						tx,
						lead,
						company.companyId,
						request,
						company.createdDomain ? company.ownerId : request.ownerId,
						!company.createdDomain,
					);
					if (company.createdDomain)
						await assertStoredCustomerDuplicateAllowed(
							tx,
							company.companyId,
							undefined,
							undefined,
							true,
						);
					return { company, contact };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				error.code === "P2002"
			)
				return this.resolve({ ...request, allowCreate: false }, context);
			if (
				error instanceof CustomerContactIntakeBlockedError ||
				error instanceof CustomerDuplicateRejectedError ||
				error instanceof CustomerDuplicateScopeError ||
				error instanceof CustomerIdentityAmbiguousException
			)
				return { companyId: null, contactId: null, external };
			throw error;
		}
		if (!persisted?.company.companyId)
			return { companyId: null, contactId: null, external };
		const companyId = persisted.company.companyId;
		if (persisted.company.createdDomain)
			await this.companies.notifyInferredCompany(
				companyId,
				persisted.company.createdDomain,
			);
		const contactId = await this.finishContact(
			persisted.contact,
			companyId,
			request,
		);

		await this.log.record({
			companyId,
			subject: "Company added from your inbox",
			body:
				`Created because you ${request.source === "CALENDAR" ? "met" : "emailed"} ` +
				`someone at ${domain}.`,
			meta: { source: request.source, domain },
		});

		this.logger.log({
			message: "Company auto-created from Google sync",
			companyId,
			domain,
			source: request.source,
		});

		return { companyId, contactId, external };
	}

	private async createContact(
		external: Participant[],
		domain: string,
		companyId: string,
		request: MatchRequest,
	): Promise<string | null> {
		const person = external.find(
			(candidate) => workDomain(candidate.email) === domain,
		);
		if (!person) return null;
		try {
			const persisted = await this.db.$transaction(async (tx) => {
				await readCustomerDuplicateScope(tx);
				return this.persistContact(tx, person, companyId, request);
			});
			return this.finishContact(persisted, companyId, request);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				error.code === "P2002"
			) {
				try {
					return await this.db.$transaction(async (tx) => {
						const scope = await customerAutomaticMatchingScope(
							tx,
							request.ownerId,
						);
						if (
							!(await tx.company.findFirst({
								where: { id: companyId, ...scope, recycleEntry: { is: null } },
								select: { id: true },
							}))
						)
							return null;
						const matches = await tx.contact.findMany({
							where: {
								email: { equals: person.email, mode: "insensitive" },
								companyId,
								company: { is: scope },
							},
							take: 2,
							select: { id: true },
						});
						return matches.length === 1 ? (matches[0]?.id ?? null) : null;
					});
				} catch (recoveryError) {
					if (recoveryError instanceof CustomerDuplicateScopeError) return null;
					throw recoveryError;
				}
			}
			if (
				error instanceof CustomerContactIntakeBlockedError ||
				error instanceof CustomerDuplicateRejectedError ||
				error instanceof CustomerDuplicateScopeError ||
				error instanceof CustomerIdentityAmbiguousException
			)
				return null;
			throw error;
		}
	}

	private async persistContact(
		tx: Prisma.TransactionClient,
		person: Participant,
		companyId: string,
		request: MatchRequest,
		ownerId: string | null = request.ownerId,
		checkDuplicates = true,
	) {
		const { firstName, lastName } = splitName(person.name, person.email);
		const scope = await readCustomerDuplicateScope(tx);
		const assignment = await resolveAutomaticCustomerPoolAssignment(tx, {
			ownerId,
		});
		const companyScope = await customerAutomaticMatchingScope(tx, ownerId);
		if (
			scope.activeDuplicateScope === "POOL_GROUP" &&
			!(await tx.company.findFirst({
				where: { id: companyId, ...companyScope },
				select: { id: true },
			}))
		)
			throw new CustomerDuplicateScopeError("客户归属已变化，请重新匹配");

		await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer-contact-directory:${person.email.toLowerCase()}`}))`;
		const matches = await tx.contact.findMany({
			where: {
				email: { equals: person.email, mode: "insensitive" },
				...(scope.activeDuplicateScope === "POOL_GROUP"
					? { company: { is: companyScope } }
					: {}),
			},
			take: 2,
			select: { id: true, companyId: true, firstName: true, lastName: true },
		});
		if (matches.length > 1) throw new CustomerIdentityAmbiguousException();
		const existing = matches[0] ?? null;
		if (existing?.companyId && existing.companyId !== companyId)
			throw new CustomerIdentityAmbiguousException();
		if (!existing) await assertCustomerContactIntakeAllowed(tx, person.email);

		const contact =
			existing ??
			(await tx.contact.create({
				data: {
					firstName,
					lastName,
					email: person.email,
					companyId,
					source: request.source,
					ownerId: assignment.ownerId,
				},
				select: { id: true, firstName: true, lastName: true },
			}));
		if (!existing && checkDuplicates)
			await assertStoredContactDuplicateAllowed(tx, contact.id);
		return { person, firstName, lastName, contact, existing };
	}

	private async finishContact(
		persisted: Awaited<ReturnType<GoogleMatchService["persistContact"]>>,
		companyId: string,
		request: MatchRequest,
	) {
		const { person, firstName, lastName, contact, existing } = persisted;

		if (!existing) {
			await this.log.record({
				contactId: contact.id,
				companyId,
				subject: "Contact added from your inbox",
				body: `${person.email} appeared in a ${request.source === "CALENDAR" ? "meeting" : "thread"}.`,
				meta: { source: request.source },
			});
		}

		const hasRealName = Boolean(person.name?.trim());
		const isPlaceholder = isDerivedName(
			person.email,
			contact.firstName,
			contact.lastName,
		);

		if (hasRealName && isPlaceholder) {
			await this.db.contact.update({
				where: { id: contact.id },
				data: { firstName, lastName },
			});
			return contact.id;
		}

		if (isPlaceholder && !hasRealName) {
			await this.agent.contactCreated(
				contact.id,
				"Created by the sync from an address, with no name on it",
			);
		}

		return contact.id;
	}
}
