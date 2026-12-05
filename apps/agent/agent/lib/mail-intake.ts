import { createHash } from "node:crypto";
import {
	ActivityType,
	type Db,
	db,
	type EmailThreadCategory,
	EnrichmentStatus,
	Prisma,
	RecordSource,
} from "@crm/db";
import {
	assertCustomerCapacityAvailable,
	CustomerCapacityExceededError,
	resolveAutomatedCustomerCapacity,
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
import { assertCustomerContactIntakeAllowed } from "@crm/db/customer-intake-blacklist";
import { reserveCustomerNumber } from "@crm/db/customer-number";
import { ownMailMessages } from "@crm/db/mail-access";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import { WORKSPACE_ID } from "@crm/db/workspace";

export type FileMailThreadInput = {
	threadId: string;
	category: EmailThreadCategory;
	evidence: string;
	companyId?: string | null;
	contactId?: string | null;
	newCustomer?: {
		name: string;
		domain?: string | null;
		email: string;
		personName?: string | null;
		phone?: string | null;
	};
};

export type FileMailThreadResult =
	| { filed: false; reason: string }
	| {
			filed: true;
			threadId: string;
			category: EmailThreadCategory;
			companyId: string | null;
			contactId: string | null;
			created: boolean;
	  };

class MailThreadFilingConflict extends Error {}

export async function fileMailThread(
	input: FileMailThreadInput,
	actorId: string,
	allowCreate: boolean,
	client: Db = db,
	automated = false,
	authorizeWrite?: (
		tx: Prisma.TransactionClient,
		target: { companyId?: string; contactId?: string },
	) => Promise<void>,
): Promise<FileMailThreadResult> {
	if (input.newCustomer && !allowCreate) {
		return {
			filed: false,
			reason: "Customer creation is disabled for this mailbox task.",
		};
	}
	const actor = await client.user.findUnique({
		where: { id: actorId },
		select: { id: true, disabledAt: true },
	});
	if (!actor || actor.disabledAt)
		return { filed: false, reason: "The mailbox owner no longer exists." };
	const member = await client.member.findUnique({
		where: {
			organizationId_userId: {
				organizationId: WORKSPACE_ID,
				userId: actorId,
			},
		},
		select: { id: true, role: true },
	});
	if (!member) {
		return { filed: false, reason: "The mailbox owner left the workspace." };
	}
	const workspaceAdmin = member.role === "owner" || member.role === "admin";

	const thread = await client.emailThread.findFirst({
		where: { id: input.threadId, messages: { some: ownMailMessages(actorId) } },
		select: {
			id: true,
			subject: true,
			lastMessageAt: true,
			companyId: true,
			contactId: true,
			messages: {
				where: ownMailMessages(actorId),
				orderBy: { sentAt: "desc" },
				take: 1,
				select: { body: true },
			},
		},
	});
	if (!thread)
		return { filed: false, reason: "The email thread no longer exists." };
	if (input.newCustomer) {
		return createCustomerAndFile(
			{ ...input, newCustomer: input.newCustomer },
			actorId,
			workspaceAdmin,
			thread,
			client,
			automated,
			authorizeWrite,
		);
	}

	let companyId = thread.companyId ?? input.companyId ?? null;
	const contactId = thread.contactId ?? input.contactId ?? null;

	if (contactId) {
		const contact = await client.contact.findUnique({
			where: { id: contactId },
			select: { id: true, companyId: true, ownerId: true },
		});
		if (!contact) {
			return { filed: false, reason: "The selected contact no longer exists." };
		}
		if (!workspaceAdmin && contact.ownerId !== actorId) {
			return {
				filed: false,
				reason: "The selected contact belongs to another rep.",
			};
		}
		if (companyId && contact.companyId && companyId !== contact.companyId) {
			return {
				filed: false,
				reason: "The selected contact belongs to a different company.",
			};
		}
		companyId = companyId ?? contact.companyId;
	}
	if (companyId) {
		const company = await client.company.findUnique({
			where: { id: companyId },
			select: { id: true, ownerId: true },
		});
		if (!company) {
			return { filed: false, reason: "The selected company no longer exists." };
		}
		if (!workspaceAdmin && company.ownerId !== actorId) {
			return {
				filed: false,
				reason: "The selected company belongs to another rep.",
			};
		}
	}

	const stale = {
		OR: [
			{ lastActivityAt: null },
			{ lastActivityAt: { lt: thread.lastMessageAt } },
		],
	};
	try {
		await client.$transaction(
			async (tx) => {
				await readCustomerDuplicateScope(tx);
				const actor = await tx.user.findUnique({
					where: { id: actorId },
					select: { disabledAt: true },
				});
				const member = await tx.member.findUnique({
					where: {
						organizationId_userId: {
							organizationId: WORKSPACE_ID,
							userId: actorId,
						},
					},
					select: { role: true },
				});
				if (!actor || actor.disabledAt || !member)
					throw new MailThreadFilingConflict(
						"邮箱成员状态已变化，请重新登录后归档",
					);
				const admin = member.role === "owner" || member.role === "admin";
				if (companyId) {
					const company = await tx.company.findUnique({
						where: { id: companyId },
						select: { ownerId: true },
					});
					if (!company || (!admin && company.ownerId !== actorId))
						throw new MailThreadFilingConflict(
							"客户归属或权限已变化，请重新选择",
						);
				}
				if (contactId) {
					const contact = await tx.contact.findUnique({
						where: { id: contactId },
						select: { ownerId: true, companyId: true },
					});
					if (
						!contact ||
						(!admin && contact.ownerId !== actorId) ||
						(companyId && contact.companyId && contact.companyId !== companyId)
					)
						throw new MailThreadFilingConflict(
							"联系人归属或权限已变化，请重新选择",
						);
				}
				await authorizeWrite?.(tx, {
					companyId: companyId ?? undefined,
					contactId: contactId ?? undefined,
				});
				const updated = await tx.emailThread.updateMany({
					where: {
						id: thread.id,
						companyId: thread.companyId,
						contactId: thread.contactId,
						lastMessageAt: thread.lastMessageAt,
						messages: { some: ownMailMessages(actorId) },
					},
					data: { category: input.category, companyId, contactId },
				});
				if (updated.count !== 1)
					throw new MailThreadFilingConflict(
						"邮件关联或读取权限已变化，请重新加载后归档",
					);
				await tx.activity.upsert({
					where: { emailThreadId: thread.id },
					create: {
						type: ActivityType.EMAIL,
						subject: thread.subject ?? "(no subject)",
						body: latestBody(thread.messages[0]?.body),
						occurredAt: thread.lastMessageAt,
						companyId,
						contactId,
						createdById: actorId,
						emailThreadId: thread.id,
						meta: {
							synced: true,
							source: "mail-intake-agent",
							evidence: input.evidence,
						},
					},
					update: {
						companyId,
						contactId,
						meta: {
							synced: true,
							source: "mail-intake-agent",
							evidence: input.evidence,
						},
					},
				});
				if (companyId)
					await tx.company.updateMany({
						where: { id: companyId, ...stale },
						data: { lastActivityAt: thread.lastMessageAt },
					});
				if (contactId)
					await tx.contact.updateMany({
						where: { id: contactId, ...stale },
						data: { lastActivityAt: thread.lastMessageAt },
					});
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	} catch (error) {
		if (
			error instanceof MailThreadFilingConflict ||
			error instanceof CustomerDuplicateScopeError ||
			isTransactionWriteConflict(error)
		)
			return {
				filed: false,
				reason:
					error instanceof MailThreadFilingConflict ||
					error instanceof CustomerDuplicateScopeError
						? error.message
						: "客户或邮件状态已变化，请重新加载后归档",
			};
		throw error;
	}

	return {
		filed: true,
		threadId: thread.id,
		category: input.category,
		companyId,
		contactId,
		created: false,
	};
}

async function createCustomerAndFile(
	input: FileMailThreadInput & {
		newCustomer: NonNullable<FileMailThreadInput["newCustomer"]>;
	},
	actorId: string,
	workspaceAdmin: boolean,
	thread: {
		id: string;
		companyId: string | null;
		contactId: string | null;
		subject: string | null;
		lastMessageAt: Date;
		messages: { body: string | null }[];
	},
	client: Db,
	automated: boolean,
	authorizeWrite?: (
		tx: Prisma.TransactionClient,
		target: { companyId?: string; contactId?: string },
	) => Promise<void>,
): Promise<FileMailThreadResult> {
	const email = input.newCustomer.email.trim().toLowerCase();
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
		return { filed: false, reason: "The proposed customer email is invalid." };
	}
	const domain = normalizeDomain(input.newCustomer.domain);
	const inputHash = createHash("sha256")
		.update(
			JSON.stringify({
				threadId: input.threadId,
				category: input.category,
				evidence: input.evidence,
				name: input.newCustomer.name.trim(),
				domain,
				email,
				personName: input.newCustomer.personName?.trim() || null,
				phone: input.newCustomer.phone?.trim() || null,
			}),
		)
		.digest("hex");
	const replay = await client.$transaction(
		async (tx) => {
			await readCustomerDuplicateScope(tx);
			const current = await tx.emailThread.findFirst({
				where: {
					id: input.threadId,
					messages: { some: ownMailMessages(actorId) },
				},
				select: { id: true, category: true, companyId: true, contactId: true },
			});
			if (!current?.companyId || !current.contactId) return null;
			await authorizeWrite?.(tx, {
				companyId: current.companyId,
				contactId: current.contactId,
			});
			const receipt = await tx.accessAudit.findFirst({
				where: {
					actorId,
					action: "customer.mail_intake.create",
					targetId: current.companyId,
					after: { path: ["inputHash"], equals: inputHash },
				},
				select: { after: true },
			});
			const after = receipt?.after;
			if (
				!after ||
				typeof after !== "object" ||
				Array.isArray(after) ||
				after.contactId !== current.contactId ||
				after.threadId !== current.id ||
				current.category !== input.category
			)
				return null;
			const active = await tx.user.findFirst({
				where: {
					id: actorId,
					disabledAt: null,
					members: { some: { organizationId: WORKSPACE_ID } },
				},
				select: { id: true },
			});
			if (!active) return null;
			const matchingScope = await customerAutomaticMatchingScope(tx, actorId);
			const contact = await tx.contact.findFirst({
				where: {
					id: current.contactId,
					companyId: current.companyId,
					company: { is: matchingScope },
				},
				select: { id: true },
			});
			if (!contact) return null;
			return {
				filed: true as const,
				threadId: current.id,
				category: current.category,
				companyId: current.companyId,
				contactId: current.contactId,
				created: true,
			};
		},
		{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
	);
	if (replay) return replay;
	if (thread.companyId || thread.contactId)
		return {
			filed: false,
			reason: "邮件已有客户关联，原归档回执已失效，请重新核对后归档",
		};
	const candidates = await client
		.$transaction(async (tx) => {
			const scope = await customerAutomaticMatchingScope(tx, actorId);
			const matchingContacts = await tx.contact.findMany({
				where: {
					email,
					...(Object.keys(scope).length ? { company: { is: scope } } : {}),
				},
				take: 2,
				select: {
					id: true,
					companyId: true,
					ownerId: true,
					company: { select: { ownerId: true } },
				},
			});
			const matchingCompanies = domain
				? await tx.company.findMany({
						where: { AND: [{ domain }, scope] },
						take: 2,
						select: { id: true, ownerId: true },
					})
				: [];
			return { matchingContacts, matchingCompanies };
		})
		.catch((error: unknown) => {
			if (error instanceof CustomerDuplicateScopeError) return null;
			throw error;
		});
	if (!candidates)
		return { filed: false, reason: "请先明确有效的客户公海组归属，再关联邮件" };
	const { matchingContacts, matchingCompanies } = candidates;
	if (matchingContacts.length > 1 || matchingCompanies.length > 1)
		return {
			filed: false,
			reason:
				"Multiple customers or contacts match this sender. Select the customer and contact explicitly.",
		};
	const existingContact = matchingContacts[0];
	const existingCompany = matchingCompanies[0];
	if (
		!workspaceAdmin &&
		existingContact?.ownerId !== undefined &&
		existingContact.ownerId !== actorId
	) {
		return {
			filed: false,
			reason: "That email belongs to another rep's contact.",
		};
	}
	if (
		!workspaceAdmin &&
		existingContact?.company?.ownerId !== undefined &&
		existingContact.company.ownerId !== actorId
	) {
		return {
			filed: false,
			reason: "That contact belongs to another rep's company.",
		};
	}
	if (
		!workspaceAdmin &&
		existingCompany &&
		existingCompany.ownerId !== actorId
	) {
		return {
			filed: false,
			reason: "That domain belongs to another rep's company.",
		};
	}
	const person = splitName(input.newCustomer.personName, email);

	return client
		.$transaction(
			async (tx) => {
				await readCustomerDuplicateScope(tx);
				const currentActor = await tx.user.findUnique({
					where: { id: actorId },
					select: { disabledAt: true },
				});
				const currentMember = await tx.member.findUnique({
					where: {
						organizationId_userId: {
							organizationId: WORKSPACE_ID,
							userId: actorId,
						},
					},
					select: { role: true },
				});
				if (!currentActor || currentActor.disabledAt || !currentMember)
					throw new MailThreadFilingConflict(
						"邮箱成员状态已变化，请重新登录后归档",
					);
				const currentAdmin =
					currentMember.role === "owner" || currentMember.role === "admin";
				if (
					!currentAdmin &&
					existingContact &&
					existingContact.ownerId !== actorId
				)
					throw new MailThreadFilingConflict(
						"联系人归属或权限已变化，请重新选择",
					);
				await authorizeWrite?.(tx, {
					companyId:
						existingContact?.companyId ?? existingCompany?.id ?? undefined,
					contactId: existingContact?.id,
				});
				if (!existingContact)
					await assertCustomerContactIntakeAllowed(tx, email);
				let selectedContact = existingContact;
				let existingCompanyId =
					existingContact?.companyId ?? existingCompany?.id;
				const matchingScope = await customerAutomaticMatchingScope(tx, actorId);
				if (
					existingContact &&
					!(await tx.contact.findFirst({
						where: {
							id: existingContact.id,
							companyId: existingContact.companyId,
							ownerId: existingContact.ownerId,
							...(existingContact.companyId
								? { company: { is: matchingScope } }
								: {}),
						},
						select: { id: true },
					}))
				)
					throw new CustomerDuplicateScopeError("联系人归属已变化，请重新匹配");
				if (existingCompanyId) {
					const currentCompany = await tx.company.findFirst({
						where: { AND: [{ id: existingCompanyId }, matchingScope] },
						select: { id: true, ownerId: true },
					});
					if (!currentCompany)
						throw new CustomerDuplicateScopeError("客户归属已变化，请重新匹配");
					if (!currentAdmin && currentCompany.ownerId !== actorId)
						throw new MailThreadFilingConflict(
							"客户归属或权限已变化，请重新选择",
						);
				}
				const initialAssignment = automated
					? await resolveAutomaticCustomerPoolAssignment(tx, {
							ownerId: actorId,
						})
					: null;
				const decision =
					!existingCompanyId && automated
						? initialAssignment?.poolState === "PUBLIC"
							? {
									create: true as const,
									ownerId: null,
									poolState: "PUBLIC" as const,
									policyVersion: null,
								}
							: await resolveAutomatedCustomerCapacity(tx, actorId)
						: {
								create: true as const,
								ownerId: actorId,
								poolState: "PRIVATE" as const,
								policyVersion: null,
							};
				if (!decision.create)
					return {
						filed: false as const,
						reason: "已达到成员的客户持有上限，当前策略不创建客户",
					};
				if (!existingCompanyId && !automated)
					await assertCustomerCapacityAvailable(tx, actorId);
				const assignment = automated
					? await resolveAutomaticCustomerPoolAssignment(tx, {
							ownerId: existingCompanyId ? actorId : decision.ownerId,
						})
					: {
							ownerId: existingCompanyId ? actorId : decision.ownerId,
							poolState: decision.poolState,
							poolGroupId: existingCompanyId
								? null
								: await resolveAutomaticCustomerPoolGroup(tx, {
										ownerId: decision.ownerId,
									}),
						};
				const ownerId = assignment.ownerId;
				if (!existingCompanyId && automated) {
					const finalScope = await customerAutomaticMatchingScope(
						tx,
						assignment.ownerId,
					);
					const contacts = await tx.contact.findMany({
						where: {
							email,
							...(Object.keys(finalScope).length
								? { company: { is: finalScope } }
								: {}),
						},
						take: 2,
						select: {
							id: true,
							companyId: true,
							ownerId: true,
							company: { select: { ownerId: true } },
						},
					});
					const companies = domain
						? await tx.company.findMany({
								where: { AND: [{ domain }, finalScope] },
								take: 2,
								select: { id: true, ownerId: true },
							})
						: [];
					if (
						contacts.length > 1 ||
						companies.length > 1 ||
						(contacts[0]?.companyId &&
							companies[0] &&
							contacts[0].companyId !== companies[0].id)
					)
						throw new MailThreadFilingConflict(
							"最终公海组匹配多个客户或联系人，请明确选择后归档",
						);
					selectedContact = contacts[0];
					const selectedCompany = companies[0];
					if (
						!currentAdmin &&
						((selectedContact && selectedContact.ownerId !== actorId) ||
							(selectedContact?.company &&
								selectedContact.company.ownerId !== actorId) ||
							(selectedCompany && selectedCompany.ownerId !== actorId))
					)
						throw new MailThreadFilingConflict(
							"最终匹配客户或联系人不属于当前成员，请核对授权",
						);
					existingCompanyId = selectedContact?.companyId ?? selectedCompany?.id;
					if (existingCompanyId || selectedContact)
						await authorizeWrite?.(tx, {
							companyId: existingCompanyId ?? undefined,
							contactId: selectedContact?.id,
						});
					if (!selectedContact)
						await assertCustomerContactIntakeAllowed(tx, email);
					if (
						!existingCompanyId &&
						ownerId &&
						ownerId !== actorId &&
						(decision.policyVersion === null || ownerId !== decision.ownerId)
					)
						await assertCustomerCapacityAvailable(tx, ownerId);
				}
				const poolGroupId = existingCompanyId ? null : assignment.poolGroupId;
				const company = existingCompanyId
					? { id: existingCompanyId }
					: await tx.company.create({
							data: {
								name: input.newCustomer.name.trim() || email,
								customerNumber: await reserveCustomerNumber(tx),
								domain,
								website: domain ? `https://${domain}` : null,
								ownerId,
								poolGroupId,
								poolState: assignment.poolState,
								followingMembers:
									assignment.poolState === "PRIVATE" && ownerId
										? { create: { userId: ownerId, grantedById: actorId } }
										: undefined,
								poolEnteredAt:
									assignment.poolState === "PUBLIC" ? new Date() : null,
								customerType: "LEAD",
								leadSource: "Email",
								enrichmentStatus: EnrichmentStatus.PENDING,
								source: RecordSource.EMAIL,
							},
							select: { id: true },
						});
				const contact = selectedContact
					? selectedContact.companyId
						? { id: selectedContact.id }
						: await tx.contact.update({
								where: { id: selectedContact.id },
								data: { companyId: company.id, ownerId },
								select: { id: true },
							})
					: await tx.contact.create({
							data: {
								firstName: person.firstName,
								lastName: person.lastName,
								email,
								phone: input.newCustomer.phone?.trim() || null,
								companyId: company.id,
								ownerId,
								enrichmentStatus: EnrichmentStatus.PENDING,
								source: RecordSource.EMAIL,
							},
							select: { id: true },
						});

				if (!existingCompanyId)
					await assertStoredCustomerDuplicateAllowed(
						tx,
						company.id,
						undefined,
						undefined,
						true,
					);
				else if (!selectedContact?.companyId)
					await assertStoredContactDuplicateAllowed(tx, contact.id);
				if (!existingCompanyId && decision.policyVersion !== null)
					await tx.accessAudit.create({
						data: {
							actorId,
							action: "customer.capacity.automatic_create",
							targetId: company.id,
							after: {
								policyVersion: decision.policyVersion,
								ownerId,
								poolState: assignment.poolState,
							},
						},
					});
				if (!existingCompanyId && initialAssignment?.poolState === "PUBLIC")
					await tx.accessAudit.create({
						data: {
							actorId,
							action: "customer_pool_group.automatic_fallback",
							targetId: company.id,
							after: {
								reason: "NO_GROUP",
								poolGroupId,
								ownerId,
								poolState: assignment.poolState,
							},
						},
					});
				if (!existingCompanyId)
					await tx.accessAudit.create({
						data: {
							actorId,
							action: "customer.mail_intake.create",
							targetId: company.id,
							after: { inputHash, threadId: thread.id, contactId: contact.id },
						},
					});
				await tx.company.updateMany({
					where: { id: company.id, primaryContactId: null },
					data: {
						primaryContactId: contact.id,
						lastActivityAt: thread.lastMessageAt,
					},
				});
				await tx.contact.updateMany({
					where: { id: contact.id },
					data: { lastActivityAt: thread.lastMessageAt },
				});
				const linked = await tx.emailThread.updateMany({
					where: {
						id: thread.id,
						companyId: thread.companyId,
						contactId: thread.contactId,
						lastMessageAt: thread.lastMessageAt,
						messages: { some: ownMailMessages(actorId) },
					},
					data: {
						category: input.category,
						companyId: company.id,
						contactId: contact.id,
					},
				});
				if (linked.count !== 1)
					throw new MailThreadFilingConflict(
						"邮件关联或读取权限已变化，请重新加载后归档",
					);
				await tx.activity.upsert({
					where: { emailThreadId: thread.id },
					create: {
						type: ActivityType.EMAIL,
						subject: thread.subject ?? "(no subject)",
						body: latestBody(thread.messages[0]?.body),
						occurredAt: thread.lastMessageAt,
						companyId: company.id,
						contactId: contact.id,
						createdById: actorId,
						emailThreadId: thread.id,
						meta: {
							synced: true,
							source: "mail-intake-agent",
							evidence: input.evidence,
						},
					},
					update: {
						companyId: company.id,
						contactId: contact.id,
						meta: {
							synced: true,
							source: "mail-intake-agent",
							evidence: input.evidence,
						},
					},
				});

				return {
					filed: true as const,
					threadId: thread.id,
					category: input.category,
					companyId: company.id,
					contactId: contact.id,
					created: existingCompanyId === undefined,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		)
		.catch((error: unknown) => {
			if (error instanceof MailThreadFilingConflict)
				return { filed: false as const, reason: error.message };
			if (error instanceof CustomerDuplicateScopeError)
				return { filed: false as const, reason: error.message };
			if (error instanceof CustomerDuplicateRejectedError)
				return { filed: false as const, reason: error.message };
			if (error instanceof CustomerCapacityExceededError)
				return { filed: false as const, reason: error.message };
			if (isTransactionWriteConflict(error))
				return {
					filed: false as const,
					reason: "客户或邮件状态已更新，请重试",
				};
			throw error;
		});
}

function normalizeDomain(input: string | null | undefined): string | null {
	const value = input
		?.trim()
		.toLowerCase()
		.replace(/^https?:\/\//, "")
		.replace(/^www\./, "")
		.split("/")[0];
	return value && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(value) ? value : null;
}

function splitName(
	personName: string | null | undefined,
	email: string,
): { firstName: string; lastName: string | null } {
	const parts = personName?.trim().split(/\s+/).filter(Boolean) ?? [];
	return {
		firstName: parts[0] ?? email.split("@")[0] ?? "Lead",
		lastName: parts.length > 1 ? parts.slice(1).join(" ") : null,
	};
}

function latestBody(body: string | null | undefined): string | null {
	const value = body?.trim();
	return value ? value.slice(0, 200) : null;
}
