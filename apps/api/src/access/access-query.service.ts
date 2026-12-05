import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { recordActionReason } from "@crm/db/access-runtime";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { CustomerRecycleQualificationDenied } from "@crm/db/customer-recycle-authorization";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import {
	mailMessageReadScopes,
	readableMailMessages,
	readableMailThreads,
} from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { requireCustomerAssignmentAccess } from "../companies/customer-assignment-access";
import { requireCustomerDocumentAccess } from "../companies/customer-document-access";
import {
	contactExportSelection,
	customerExportSelection,
} from "../companies/customer-export-access";
import {
	requireCustomerPoolProfileWrite,
	requireCustomerPoolRead,
} from "../companies/customer-pool-access";
import { requireCustomerRecycleTransitionAccess } from "../companies/customer-recycle.service";
import {
	assertContactAccess,
	assertSalesOrderAccess,
	privateCompanyWhere,
	privateContactWhere,
	requireWorkspaceAdmin,
} from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	findSalesOrderReadHeader,
	ownSalesOrderExportScope,
} from "../deals/deals.service";
import { salesOrderDocumentWhere } from "../deals/sales-order-document-snapshot";
import {
	mailExportSources,
	mailExportWhere,
	requireMailExport,
} from "../google/mail-export-access";
import { AccessService } from "./access.service";
import { currentAccess, withAccess } from "./access-context";
import type {
	AccessQueryDecision,
	AccessQueryInput,
	AccessQueryResult,
} from "./access-query.contracts";
import { authenticatedAccessContext } from "./authenticated-access-context";

type Reason = AccessQueryDecision["reason"];
type Lookup = { id: string; label: string; detail?: string };
const actions = ["read", "update", "delete", "export"] as const;
const limit = 25;
const allow = (reason: Reason): AccessQueryDecision => ({
	allowed: true,
	reason,
});
const deny = (reason: Reason): AccessQueryDecision => ({
	allowed: false,
	reason,
});

function contains(q: string): Prisma.StringFilter {
	return { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" };
}

async function decision(check: () => Promise<AccessQueryDecision>) {
	try {
		return await check();
	} catch (error) {
		if (error instanceof CustomerRecycleQualificationDenied)
			return deny("recycle_qualification");
		if (error instanceof ForbiddenException) return deny("role_denied");
		if (error instanceof NotFoundException) return deny("scope_denied");
		throw error;
	}
}

async function route<T>(
	db: Db,
	userId: string,
	path: string,
	mutation: boolean,
	run: () => Promise<T>,
) {
	const context = await authenticatedAccessContext(
		db,
		new AccessService(db),
		userId,
		path,
		mutation,
	);
	return withAccess(context, run);
}

@Injectable()
export class AccessQueryService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async members(actorId: string, q: string): Promise<Lookup[]> {
		await requireWorkspaceAdmin(this.db, actorId);
		const search = contains(q);
		const members = await this.db.member.findMany({
			where: {
				organizationId: WORKSPACE_ID,
				user: { OR: [{ name: search }, { email: search }] },
			},
			take: limit,
			orderBy: [{ user: { name: "asc" } }, { userId: "asc" }],
			select: { user: { select: { id: true, name: true, email: true } } },
		});
		return members.map(({ user }) => ({
			id: user.id,
			label: user.name,
			detail: user.email,
		}));
	}

	async records(
		actorId: string,
		object: AccessQueryInput["object"],
		q: string,
	): Promise<Lookup[]> {
		await requireWorkspaceAdmin(this.db, actorId);
		return withAccess(null, async () => {
			const search = contains(q);
			switch (object) {
				case "company": {
					const rows = await this.db.company.findMany({
						where: {
							OR: [{ id: q }, { name: search }, { customerNumber: search }],
						},
						orderBy: [{ name: "asc" }, { id: "asc" }],
						select: { id: true, name: true, customerNumber: true },
						take: limit,
					});
					return rows.map(({ id, name, customerNumber }) => ({
						id,
						label: name,
						detail: customerNumber ?? undefined,
					}));
				}
				case "contact": {
					const rows = await this.db.contact.findMany({
						where: {
							OR: [
								{ id: q },
								{ firstName: search },
								{ lastName: search },
								{ nickname: search },
							],
						},
						orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
						select: {
							id: true,
							firstName: true,
							lastName: true,
							nickname: true,
						},
						take: limit,
					});
					return rows.map(({ id, ...name }) => ({
						id,
						label: contactDisplayName(name) || id,
					}));
				}
				case "order": {
					const rows = await this.db.salesOrder.findMany({
						where: {
							OR: [{ id: q }, { orderNumber: search }, { orderName: search }],
						},
						orderBy: [{ orderNumber: "asc" }, { id: "asc" }],
						select: { id: true, orderNumber: true, orderName: true },
						take: limit,
					});
					return rows.map(({ id, orderNumber, orderName }) => ({
						id,
						label: orderName || orderNumber,
						detail: orderName ? orderNumber : undefined,
					}));
				}
				case "mail": {
					const exact = q
						? await this.db.emailThread.findUnique({
								where: { id: q },
								select: { id: true },
							})
						: null;
					const lookups: Lookup[] = await route(
						this.db,
						actorId,
						"google.thread",
						false,
						async () => {
							const messages = {
								AND: [
									readableMailMessages(actorId),
									q ? { OR: [{ threadId: q }, { subject: search }] } : {},
									(currentAccess()?.scopes
										.EmailMessage as Prisma.EmailMessageWhereInput) ?? {},
								],
							};
							const rows = await this.db.emailThread.findMany({
								where: { messages: { some: messages } },
								select: {
									id: true,
									messages: {
										where: messages,
										select: { subject: true },
										take: 1,
										orderBy: [{ sentAt: "desc" }, { id: "asc" }],
									},
								},
								take: limit,
								orderBy: [{ lastMessageAt: "desc" }, { id: "asc" }],
							});
							return rows.map(({ id, messages }) => ({
								id,
								label: messages[0]?.subject || id,
							}));
						},
					).catch((error: unknown) => {
						if (error instanceof ForbiddenException) return [];
						throw error;
					});
					if (exact && !lookups.some(({ id }) => id === exact.id))
						lookups.unshift({ id: exact.id, label: exact.id });
					return lookups.slice(0, limit);
				}
			}
		});
	}

	async check(
		actorId: string,
		input: AccessQueryInput,
	): Promise<AccessQueryResult> {
		return withAccess(null, () =>
			this.db.$transaction(
				async (transaction) => {
					const db = transaction as Db;
					await requireWorkspaceAdmin(db, actorId);
					const member = await db.member.findUnique({
						where: {
							organizationId_userId: {
								organizationId: WORKSPACE_ID,
								userId: input.userId,
							},
						},
						select: { user: { select: { disabledAt: true } } },
					});
					if (!member) throw new NotFoundException("这个账号不在当前工作区");
					if (member.user.disabledAt) {
						const disabled = deny("account_disabled");
						return {
							read: disabled,
							update: disabled,
							delete: disabled,
							export: disabled,
						};
					}
					switch (input.object) {
						case "company":
							return this.company(db, input.userId, input.recordId);
						case "contact":
							return this.contact(db, input.userId, input.recordId);
						case "order":
							return this.order(db, input.userId, input.recordId);
						case "mail":
							return this.mail(db, input.userId, input.recordId);
					}
				},
				{
					isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
					timeout: 20000,
				},
			),
		);
	}

	private async company(
		db: Db,
		userId: string,
		id: string,
	): Promise<AccessQueryResult> {
		const row = await db.company.findUnique({
			where: { id },
			select: { poolState: true },
		});
		if (!row) throw new NotFoundException("客户不存在");
		if (!(await customerTaskIsActive(db, { companyId: id }))) return recycled();
		if (row.poolState === "PUBLIC") {
			const read = await decision(() =>
				route(db, userId, "customerPool.byId", false, async () => {
					await requireCustomerPoolRead(db, userId);
					return allow("public_pool");
				}),
			);
			const update = await decision(() =>
				route(db, userId, "customerPool.updateProfile", true, async () => {
					const permission = await requireCustomerPoolProfileWrite(db, userId);
					return allow(permission.enabled ? "role_scope" : "administrator");
				}),
			);
			return {
				read,
				update,
				delete: deny("unsupported"),
				export: deny("unsupported"),
			};
		}
		const reason = async (action: keyof AccessQueryResult) =>
			allow(
				(await recordActionReason(db, userId, "company", id, action)) ??
					"role_scope",
			);
		const read = await decision(async () => {
			const found = await route(db, userId, "companies.byId", false, () =>
				db.company.findUnique({
					where: privateCompanyWhere(id),
					select: { id: true },
				}),
			);
			return found ? reason("read") : deny("scope_denied");
		});
		const update = await decision(async () => {
			await route(db, userId, "companies.update", true, () =>
				requireCustomerAssignmentAccess(db, userId, id),
			);
			return reason("update");
		});
		const remove = await decision(async () => {
			const context = await authenticatedAccessContext(
				db,
				new AccessService(db),
				userId,
				"customerRecycle.recycle",
				true,
			).catch((error: unknown) => {
				if (error instanceof ForbiddenException)
					throw new CustomerRecycleQualificationDenied();
				throw error;
			});
			await withAccess(context, () =>
				requireCustomerRecycleTransitionAccess(db, userId, id, "RECYCLE"),
			);
			return reason("delete");
		});
		const exportResult = await decision(async () => {
			const found = await route(
				db,
				userId,
				"companies.exportSelected",
				true,
				async () =>
					db.company.findFirst({
						where: await customerExportSelection(db, userId, [id], ["name"]),
						select: { id: true },
					}),
			);
			return found ? reason("export") : deny("scope_denied");
		});
		return { read, update, delete: remove, export: exportResult };
	}

	private async contact(
		db: Db,
		userId: string,
		id: string,
	): Promise<AccessQueryResult> {
		const row = await db.contact.findUnique({
			where: { id },
			select: { id: true },
		});
		if (!row) throw new NotFoundException("联系人不存在");
		if (!(await customerTaskIsActive(db, { contactId: id }))) return recycled();
		const read = await decision(async () => {
			const found = await route(db, userId, "contacts.byId", false, () =>
				db.contact.findUnique({
					where: privateContactWhere(id),
					select: { id: true },
				}),
			);
			if (!found) return deny("scope_denied");
			return allow(
				(await recordActionReason(db, userId, "contact", id, "read")) ??
					"role_scope",
			);
		});
		const edit = (action: "update" | "delete") =>
			decision(async () => {
				await route(db, userId, `contacts.${action}`, true, () =>
					assertContactAccess(db, userId, id),
				);
				const reason = await recordActionReason(
					db,
					userId,
					"contact",
					id,
					action,
				);
				return reason ? allow(reason) : deny("scope_denied");
			});
		const update = await edit("update");
		const remove = await edit("delete");
		const exportResult = await decision(async () => {
			const company = await db.company.findUnique({
				where: { primaryContactId: id },
				select: { id: true },
			});
			if (!company) return deny("not_primary_contact");
			const exported = await route(
				db,
				userId,
				"companies.exportSelected",
				true,
				async () => {
					const eligible = await db.company.findFirst({
						where: await customerExportSelection(
							db,
							userId,
							[company.id],
							["primaryContactName"],
						),
						select: { id: true },
					});
					return (
						eligible &&
						db.contact.findFirst({
							where: await contactExportSelection(db, userId, [id]),
							select: { id: true },
						})
					);
				},
			);
			if (!exported) return deny("scope_denied");
			return allow(
				(await recordActionReason(db, userId, "contact", id, "export")) ??
					"role_scope",
			);
		});
		return { read, update, delete: remove, export: exportResult };
	}

	private async order(
		db: Db,
		userId: string,
		id: string,
	): Promise<AccessQueryResult> {
		const row = await db.salesOrder.findUnique({
			where: { id },
			select: {
				companyId: true,
				company: { select: { ownerId: true } },
				deal: { select: { ownerId: true } },
			},
		});
		if (!row) throw new NotFoundException("销售订单不存在");
		if (!(await customerTaskIsActive(db, { companyId: row.companyId })))
			return recycled();
		const ownerId = row.deal?.ownerId ?? row.company.ownerId;
		const read = await decision(async () => {
			const deal = await route(db, userId, "deals.order", false, () =>
				findSalesOrderReadHeader(db, id),
			);
			if (!deal) return deny("scope_denied");
			if (deal.company.poolState === "PUBLIC") {
				const { grants } = await new AccessService(db).effective(userId);
				return allow(
					grantScopes(grants, "customer_pool", "read").includes("all")
						? "public_pool"
						: "owner",
				);
			}
			return allow(
				(await recordActionReason(
					db,
					userId,
					"company",
					row.companyId,
					"read",
				)) ?? "role_scope",
			);
		});
		const edit = (path: "deals.updateOrder" | "deals.deleteOrder") =>
			decision(async () => {
				await route(db, userId, path, true, async () => {
					await assertSalesOrderAccess(db, userId, id);
					const scope = currentAccess()?.writeScopes?.SalesOrder;
					if (
						scope &&
						!(await db.salesOrder.findFirst({
							where: { id, AND: [scope] },
							select: { id: true },
						}))
					)
						throw new NotFoundException("销售订单不在可操作范围");
				});
				return allow(ownerId === userId ? "owner" : "administrator");
			});
		const update = await edit("deals.updateOrder");
		const remove = await edit("deals.deleteOrder");
		const exportResult = await decision(async () => {
			if (read.allowed && ownerId === userId) {
				const scope = await ownSalesOrderExportScope(db, userId);
				if (
					scope &&
					(await route(db, userId, "deals.exportOwnOrders", false, () =>
						db.salesOrder.findFirst({
							where: { id, AND: [scope] },
							select: { id: true },
						}),
					))
				)
					return allow("owner");
			}
			await requireCustomerDocumentAccess(db, userId, row.companyId, "update");
			const found = await db.salesOrder.findFirst({
				where: await salesOrderDocumentWhere(db, userId, id),
				select: { id: true },
			});
			if (!found) return deny("scope_denied");
			return allow(
				(await recordActionReason(
					db,
					userId,
					"company",
					row.companyId,
					"update",
				)) ?? "role_scope",
			);
		});
		return { read, update, delete: remove, export: exportResult };
	}

	private async mail(
		db: Db,
		userId: string,
		id: string,
	): Promise<AccessQueryResult> {
		if (
			!(await db.emailThread.findUnique({
				where: { id },
				select: { id: true },
			}))
		)
			throw new NotFoundException("邮件会话不存在");
		const ownOrShared = () =>
			decision(async () => {
				const found = await db.emailThread.findFirst({
					where: { id, ...readableMailThreads(userId) },
					select: { id: true },
				});
				if (!found) return deny("scope_denied");
				const {
					legacy_mailbox_grant,
					mailbox_grant,
					mailbox_owner,
					record_shared,
				} = mailMessageReadScopes(userId);
				const reasons = {
					mailbox_owner,
					record_shared,
					mailbox_grant: { OR: [legacy_mailbox_grant, mailbox_grant] },
				};
				for (const [reason, where] of Object.entries(reasons)) {
					if (
						await db.emailMessage.findFirst({
							where: { threadId: id, AND: [where] },
							select: { id: true },
						})
					)
						return allow(reason as keyof typeof reasons);
				}
				return deny("scope_denied");
			});
		const read = await decision(() =>
			route(db, userId, "google.thread", false, ownOrShared),
		);
		const update = await decision(() =>
			route(db, userId, "google.toggleThreadStar", true, ownOrShared),
		);
		const remove = await decision(() =>
			route(db, userId, "google.trashThread", true, ownOrShared),
		);
		const exportResult = await decision(async () => {
			await new AccessService(db).assert(userId, "mail", "export");
			const messages = await db.emailMessage.findMany({
				where: { threadId: id, ...mailExportWhere(userId) },
				select: mailExportSources,
			});
			for (const message of messages) {
				try {
					return allow(await requireMailExport(db, userId, message));
				} catch (error) {
					if (!(error instanceof NotFoundException)) throw error;
				}
			}
			return deny(messages.length ? "mail_download_denied" : "scope_denied");
		});
		return { read, update, delete: remove, export: exportResult };
	}
}

function recycled(): AccessQueryResult {
	const value = deny("recycled");
	return Object.fromEntries(
		actions.map((action) => [action, value]),
	) as AccessQueryResult;
}
