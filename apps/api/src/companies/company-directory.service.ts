import { type Db, EnrichmentStatus, Prisma } from "@crm/db";
import {
	assertCustomerCapacityAvailable,
	resolveAutomatedCustomerCapacity,
} from "@crm/db/customer-capacity";
import {
	readCustomerDuplicateScope,
	resolveAutomaticCustomerPoolAssignment,
	resolveAutomaticCustomerPoolGroup,
} from "@crm/db/customer-duplicate-check";
import { reserveCustomerNumber } from "@crm/db/customer-number";
import { ConflictException, Injectable, Logger } from "@nestjs/common";
import { AgentTriggerService } from "../agent/agent-trigger.service";
import { InjectDatabase } from "../database/database.constants";
import { CustomerIdentityAmbiguousException } from "./customer-identity-ambiguous.exception";
import { domainFromEmail } from "./domain";

@Injectable()
export class CompanyDirectoryService {
	private readonly logger = new Logger(CompanyDirectoryService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly agent: AgentTriggerService,
	) {}

	async companyForEmailInTransaction(
		tx: Prisma.TransactionClient,
		email: string,
		options: { ownerId?: string | null; automated?: boolean } = {},
	) {
		const scope = await readCustomerDuplicateScope(tx);
		const domain = domainFromEmail(email);
		if (!domain) return { companyId: null, createdDomain: null };
		const initialAssignment = options.automated
			? await resolveAutomaticCustomerPoolAssignment(tx, {
					ownerId: options.ownerId ?? null,
				})
			: null;
		const matchingGroupId =
			scope.activeDuplicateScope === "POOL_GROUP"
				? (initialAssignment?.poolGroupId ??
					(await resolveAutomaticCustomerPoolGroup(tx, {
						ownerId: options.ownerId ?? null,
					})))
				: null;
		const matchingWhere = {
			domain,
			...(scope.activeDuplicateScope === "POOL_GROUP"
				? {
						poolGroupId: matchingGroupId,
						...(initialAssignment?.poolState === "PUBLIC"
							? { poolState: "PUBLIC" as const }
							: {}),
					}
				: {}),
		};
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer-directory:${domain}`}))`;
		const matches = await tx.company.findMany({
			where: matchingWhere,
			take: 2,
			select: { id: true },
		});
		if (matches.length > 1)
			throw new CustomerIdentityAmbiguousException(
				"域名匹配多个客户，请明确选择客户后添加联系人",
			);
		const existing = matches[0];
		if (existing) return { companyId: existing.id, createdDomain: null };
		if (!options.automated)
			await assertCustomerCapacityAvailable(tx, options.ownerId ?? null);
		const decision =
			initialAssignment?.poolState === "PUBLIC"
				? {
						create: true as const,
						ownerId: null,
						poolState: "PUBLIC" as const,
						policyVersion: null,
					}
				: options.automated
					? await resolveAutomatedCustomerCapacity(tx, options.ownerId ?? null)
					: {
							create: true as const,
							ownerId: options.ownerId ?? null,
							poolState: "PRIVATE" as const,
							policyVersion: null,
						};
		if (!decision.create) return { companyId: null, createdDomain: null };
		const assignment = options.automated
			? await resolveAutomaticCustomerPoolAssignment(tx, {
					ownerId: decision.ownerId,
				})
			: {
					...decision,
					poolGroupId: await resolveAutomaticCustomerPoolGroup(tx, {
						ownerId: decision.ownerId,
					}),
				};
		const { poolGroupId } = assignment;
		if (
			scope.activeDuplicateScope === "POOL_GROUP" &&
			poolGroupId !== matchingGroupId
		) {
			const targets = await tx.company.findMany({
				where: {
					domain,
					poolGroupId,
					...(assignment.poolState === "PUBLIC"
						? { poolState: "PUBLIC" as const }
						: {}),
				},
				take: 2,
				select: { id: true },
			});
			if (targets.length > 1)
				throw new CustomerIdentityAmbiguousException(
					"域名匹配多个客户，请明确选择客户后添加联系人",
				);
			if (targets[0]) return { companyId: targets[0].id, createdDomain: null };
		}
		const createdId = crypto.randomUUID();
		const inserted = await tx.company.createMany({
			data: {
				id: createdId,
				name: domain,
				domain,
				website: `https://${domain}`,
				enrichmentStatus: EnrichmentStatus.PENDING,
				ownerId: assignment.ownerId,
				poolGroupId,
				poolState: assignment.poolState,
				poolEnteredAt: assignment.poolState === "PUBLIC" ? new Date() : null,
			},
			skipDuplicates: true,
		});
		const saved =
			inserted.count === 1
				? [
						await tx.company.findUniqueOrThrow({
							where: { id: createdId },
							select: { id: true, ownerId: true },
						}),
					]
				: await tx.company.findMany({
						where: {
							domain,
							...(scope.activeDuplicateScope === "POOL_GROUP"
								? {
										poolGroupId,
										...(assignment.poolState === "PUBLIC"
											? { poolState: "PUBLIC" as const }
											: {}),
									}
								: {}),
						},
						take: 2,
						select: { id: true, ownerId: true },
					});
		if (saved.length !== 1)
			throw new ConflictException("客户状态已变化，请明确选择客户后重试");
		const company = saved[0];
		if (!company) throw new ConflictException("客户状态已变化，请重试");
		if (inserted.count === 1)
			await tx.company.update({
				where: { id: company.id },
				data: {
					customerNumber: await reserveCustomerNumber(tx),
					followingMembers:
						assignment.poolState === "PRIVATE" && assignment.ownerId
							? { create: { userId: assignment.ownerId } }
							: undefined,
				},
			});
		if (
			inserted.count === 1 &&
			initialAssignment?.poolState === "PUBLIC" &&
			options.ownerId
		)
			await tx.accessAudit.create({
				data: {
					actorId: options.ownerId,
					action: "customer_pool_group.automatic_fallback",
					targetId: company.id,
					after: {
						reason: "NO_GROUP",
						poolGroupId,
						ownerId: assignment.ownerId,
						poolState: assignment.poolState,
					},
				},
			});
		if (
			inserted.count === 1 &&
			decision.policyVersion !== null &&
			options.ownerId
		)
			await tx.accessAudit.create({
				data: {
					actorId: options.ownerId,
					action: "customer.capacity.automatic_create",
					targetId: company.id,
					after: {
						policyVersion: decision.policyVersion,
						ownerId: assignment.ownerId,
						poolState: assignment.poolState,
					},
				},
			});
		return {
			companyId: company.id,
			createdDomain: inserted.count === 1 ? domain : null,
			ownerId: company.ownerId,
		};
	}

	async notifyInferredCompany(companyId: string, domain: string) {
		await this.agent.companyCreated(
			companyId,
			`Created from an email domain (${domain}) — it has no name but the domain`,
		);
	}

	async companyForEmail(
		email: string,
		options: { ownerId?: string | null } = {},
	): Promise<string | null> {
		const company = await this.db.$transaction(
			(tx) => this.companyForEmailInTransaction(tx, email, options),
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
		if (company.companyId && company.createdDomain) {
			await this.notifyInferredCompany(
				company.companyId,
				company.createdDomain,
			);
			this.logger.log({
				message: "Company created from an email domain",
				companyId: company.companyId,
				domain: company.createdDomain,
			});
		}
		return company.companyId;
	}
}
