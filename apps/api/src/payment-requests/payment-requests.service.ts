import { WORKSPACE_ID } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import { grantScopes, parseGrants } from "@crm/db/access-policy";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import {
	allowedApprovers,
	assertMayApprove,
} from "../access/approver-restriction";
import {
	hasWorkflowApproval,
	validateWorkflowApprovers,
} from "../access/workflow-approval";
import { customerDocumentStorageRoot } from "../companies/customer-document-storage";
import { requireWorkspaceRole, workspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	approvedSalesOrderWhere,
	historicalSalesOrderScope,
	workbenchSalesOrderScope,
} from "../deals/sales-order-scope";
import { paginate, resolveOrderBy } from "../trpc/list-input";
import type {
	PaymentRequestAction,
	PaymentRequestSaveInput,
	paymentRequestDocumentInput,
	paymentRequestListInput,
	paymentRequestOptionsInput,
	paymentRequestSubmitInput,
	paymentRequestTransitionInput,
	supplierPaymentInput,
	supplierPaymentVoidInput,
} from "./payment-requests.contracts";
import {
	baseRate,
	cleanText,
	financeDecimal,
	paymentRequestActions,
	purchaseSettlement,
	remainingAfterPayments,
	requestTransitionTarget,
	reserveFinanceNumber,
	roundMoney,
	separationConflict,
} from "./payment-requests.logic";

type Tx = Prisma.TransactionClient;
type PaymentDocumentUpload = {
	storageKey: string;
	byteSize: number;
	sha256: string;
	name: string;
	contentType: string;
};
type Access = Awaited<ReturnType<typeof AccessService.effective>>;
type RequestPermission = "read" | "create" | "update" | "approve" | "export";
const named = { id: true, name: true } as const;
const supplierChoice = {
	id: true,
	name: true,
	code: true,
	legacySource: true,
} as const;
const SALES_PICKER_LIMIT = 20;
const purchaseChoice = {
	id: true,
	poNumber: true,
	legacyNumber: true,
	currency: true,
	totalAmount: true,
	status: true,
	supplierId: true,
	legacySource: true,
} as const;
const stateSelect = {
	id: true,
	version: true,
	requestNumber: true,
	status: true,
	legacySource: true,
	ownerId: true,
	submittedById: true,
	approverId: true,
	backupApproverId: true,
	approvedById: true,
	currency: true,
	amount: true,
	purchaseAmount: true,
	supplierId: true,
	purchaseOrderId: true,
	payee: true,
	_count: { select: { payments: { where: { voidedAt: null } } } },
} satisfies Prisma.PaymentRequestSelect;
type State = Prisma.PaymentRequestGetPayload<{ select: typeof stateSelect }>;
const OPEN_PURCHASE: Prisma.PurchaseOrderWhereInput = {
	legacySource: null,
	status: {
		in: ["APPROVED", "ORDERED", "IN_TRANSIT", "DELIVERED", "COMPLETED"],
	},
};
const ACTIVE_REQUEST_STATUSES = [
	"DRAFT",
	"PENDING_APPROVAL",
	"APPROVED",
	"PAID",
] as const;
const day = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null;
const money = (value: Prisma.Decimal | null) => value?.toString() ?? null;
const search = (value: string) => ({
	contains: value,
	mode: "insensitive" as const,
});

function contractNumber(row: {
	legacyNumber: string | null;
	orderName: string | null;
	orderNumber: string;
}) {
	const name = row.orderName?.trim();
	return (
		row.legacyNumber ||
		(name && /^SC\d[\w-]*$/i.test(name) ? name : row.orderNumber)
	);
}

function canRequest(
	access: Access,
	action: RequestPermission,
	ownerId?: string | null,
) {
	const scopes = grantScopes(access.grants, "payment_request", action);
	return (
		scopes.includes("all") ||
		(scopes.includes("own") &&
			(ownerId === undefined || ownerId === access.userId))
	);
}

const canPay = (access: Access) =>
	grantScopes(access.grants, "supplier_payment", "create").includes("all");

export function paymentRequestReadScope(
	access: Access,
): Prisma.PaymentRequestWhereInput {
	if (!canRequest(access, "read"))
		throw new ForbiddenException("没有查看请款单的权限");
	if (!grantScopes(access.grants, "payment_request", "read").includes("all"))
		return { ownerId: access.userId };
	return access.systemRole === "owner" || access.systemRole === "admin"
		? {}
		: {
				OR: [{ legacySource: null }, { ownerId: { not: null } }],
			};
}

function actor(row: State) {
	return { ...row, paidCount: row._count.payments };
}

function actions(row: State, access: Access) {
	return paymentRequestActions(actor(row), access.userId, {
		edit: canRequest(access, "update", row.ownerId),
		approve: canRequest(access, "approve"),
		pay: canPay(access),
	});
}

const SORTABLE = {
	requestNumber: (direction) => [{ requestNumber: direction }, { id: "asc" }],
	applyDate: (direction) => [
		{ applyDate: { sort: direction, nulls: "last" } },
		{ id: "asc" },
	],
	dueDate: (direction) => [
		{ dueDate: { sort: direction, nulls: "last" } },
		{ id: "asc" },
	],
	amount: (direction) => [{ amount: direction }, { id: "asc" }],
	status: (direction) => [{ status: direction }, { id: "asc" }],
} satisfies Record<
	string,
	(direction: "asc" | "desc") => Prisma.PaymentRequestOrderByWithRelationInput[]
>;

function legacyValue(snapshot: Prisma.JsonValue | null, key: string) {
	if (!snapshot || Array.isArray(snapshot) || typeof snapshot !== "object")
		return null;
	const value = (snapshot as Record<string, unknown>)[key];
	return typeof value === "string" ? value : null;
}

@Injectable()
export class PaymentRequestsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	async list(userId: string, input: z.infer<typeof paymentRequestListInput>) {
		const access = await this.access.effective(userId);
		const where = {
			AND: [
				paymentRequestReadScope(access),
				input.source === "all"
					? {}
					: { legacySource: input.source === "fumeng" ? "FUMENG" : null },
				{ status: input.status, kind: input.kind },
				input.q
					? {
							OR: [
								{ requestNumber: search(input.q) },
								{ legacyNumber: search(input.q) },
								{ payee: search(input.q) },
								{ reason: search(input.q) },
								{ supplier: { name: search(input.q) } },
								{ purchaseOrder: { poNumber: search(input.q) } },
							],
						}
					: {},
			],
		} satisfies Prisma.PaymentRequestWhereInput;
		const [rows, total] = await Promise.all([
			this.db.paymentRequest.findMany({
				where,
				...paginate(input),
				include: {
					supplier: { select: supplierChoice },
					purchaseOrder: { select: { id: true, poNumber: true } },
					payments: {
						where: { voidedAt: null },
						select: { amount: true },
					},
					_count: { select: { orders: true, documents: true } },
				},
				orderBy: resolveOrderBy<
					Prisma.PaymentRequestOrderByWithRelationInput[]
				>(input, SORTABLE, [
					{ applyDate: { sort: "desc", nulls: "last" } },
					{ createdAt: "desc" },
					{ id: "desc" },
				]),
			}),
			this.db.paymentRequest.count({ where }),
		]);
		const owners = await this.names(rows.map((row) => row.ownerId));
		return {
			rows: rows.map((row) => {
				const paid = row.payments.reduce(
					(sum, payment) => sum.plus(payment.amount),
					financeDecimal(0),
				);
				return {
					id: row.id,
					requestNumber: row.requestNumber,
					legacyNumber: row.legacyNumber,
					legacySource: row.legacySource,
					kind: row.kind,
					status: row.status,
					supplier: row.supplier,
					purchaseOrder: row.purchaseOrder,
					payee: row.payee,
					currency: row.currency,
					amount: row.amount.toString(),
					paidAmount: paid.toString(),
					applyDate: day(row.applyDate),
					dueDate: day(row.dueDate),
					reason: row.reason,
					orderCount: row._count.orders,
					documentCount: row._count.documents,
					owner:
						owners.get(row.ownerId ?? "") ??
						(row.legacySource
							? {
									id: null,
									name: legacyValue(row.legacySnapshot, "owner_name"),
								}
							: null),
				};
			}),
			total,
			page: input.page,
			pageSize: input.pageSize,
			canCreate: canRequest(access, "create"),
		};
	}

	async detail(userId: string, id: string) {
		const access = await this.access.effective(userId);
		const row = await this.db.paymentRequest.findFirst({
			where: { AND: [{ id }, paymentRequestReadScope(access)] },
			include: {
				supplier: { select: supplierChoice },
				purchaseOrder: { select: purchaseChoice },
				orders: {
					include: {
						salesOrder: {
							select: {
								id: true,
								orderNumber: true,
								legacyNumber: true,
								orderName: true,
								currency: true,
								totalAmount: true,
								company: { select: { id: true, name: true } },
							},
						},
					},
					orderBy: { createdAt: "asc" },
				},
				payments: {
					include: { fundAccount: { select: { id: true, name: true } } },
					orderBy: [{ paymentDate: "asc" }, { createdAt: "asc" }],
				},
				history: { orderBy: [{ changedAt: "asc" }, { id: "asc" }] },
				documents: {
					orderBy: [{ createdAt: "asc" }, { id: "asc" }],
					select: {
						id: true,
						name: true,
						mimeType: true,
						byteSize: true,
						createdById: true,
						createdAt: true,
					},
				},
			},
		});
		if (!row) throw new NotFoundException("找不到请款单");
		const state = await this.db.paymentRequest.findUniqueOrThrow({
			where: { id: row.id },
			select: stateSelect,
		});
		const names = await this.names([
			row.ownerId,
			row.submittedById,
			row.approverId,
			row.backupApproverId,
			row.approvedById,
			...row.payments.flatMap((payment) => [
				payment.paidById,
				payment.voidedById,
			]),
			...row.documents.map((document) => document.createdById),
		]);
		const [role, workspace] = await Promise.all([
			workspaceRole(this.db, userId),
			this.db.organization.findUnique({
				where: { id: WORKSPACE_ID },
				select: { name: true },
			}),
		]);
		const active = row.payments.filter((payment) => !payment.voidedAt);
		const paid = active.reduce(
			(sum, payment) => sum.plus(payment.amount),
			financeDecimal(0),
		);
		return {
			id: row.id,
			version: row.version,
			requestNumber: row.requestNumber,
			legacyNumber: row.legacyNumber,
			legacySource: row.legacySource,
			legacySnapshot: row.legacySource ? row.legacySnapshot : null,
			kind: row.kind,
			status: row.status,
			supplier: row.supplier,
			purchaseOrder: row.purchaseOrder
				? {
						...row.purchaseOrder,
						totalAmount: money(row.purchaseOrder.totalAmount),
					}
				: null,
			payee: row.payee,
			purchaserName: row.purchaserName,
			contractReference: row.contractReference,
			currency: row.currency,
			amount: row.amount.toString(),
			purchaseAmount: money(row.purchaseAmount),
			paidAmount: paid.toString(),
			remainingAmount: financeDecimal(row.amount).minus(paid).toString(),
			applyDate: day(row.applyDate),
			dueDate: day(row.dueDate),
			reason: row.reason,
			notes: row.notes,
			submittedAt: row.submittedAt?.toISOString() ?? null,
			approvedAt: row.approvedAt?.toISOString() ?? null,
			owner: names.get(row.ownerId ?? "") ?? null,
			submittedBy: names.get(row.submittedById ?? "") ?? null,
			approver: names.get(row.approverId ?? "") ?? null,
			backupApprover: names.get(row.backupApproverId ?? "") ?? null,
			approvedBy: names.get(row.approvedById ?? "") ?? null,
			orders: row.orders.map(({ salesOrder }) => ({
				...salesOrder,
				contractNumber: contractNumber(salesOrder),
				totalAmount: salesOrder.totalAmount.toString(),
			})),
			payments: row.payments.map((payment) => ({
				id: payment.id,
				amount: payment.amount.toString(),
				currency: payment.currency,
				exchangeRate: money(payment.exchangeRate),
				baseAmount: money(payment.baseAmount),
				paymentDate: day(payment.paymentDate),
				method: payment.method,
				reference: payment.reference,
				fundAccount: payment.fundAccount,
				notes: payment.notes,
				paidBy: names.get(payment.paidById ?? "") ?? null,
				voidedAt: payment.voidedAt?.toISOString() ?? null,
				voidedBy: names.get(payment.voidedById ?? "") ?? null,
				voidReason: payment.voidReason,
				legacySource: payment.legacySource,
				canVoid:
					!payment.legacySource &&
					!payment.voidedAt &&
					grantScopes(access.grants, "supplier_payment", "void").includes(
						"all",
					),
			})),
			history: row.history.map((event) => ({
				...event,
				changedAt: event.changedAt.toISOString(),
			})),
			documents: row.documents.map((document) => ({
				id: document.id,
				name: document.name,
				mimeType: document.mimeType,
				byteSize: Number(document.byteSize),
				createdAt: document.createdAt.toISOString(),
				createdBy: names.get(document.createdById ?? "") ?? null,
			})),
			documentStorage: !!customerDocumentStorageRoot(),
			canManageDocuments:
				!row.legacySource &&
				row.status !== "CANCELLED" &&
				canRequest(access, "update", row.ownerId),
			canChangeOwner: role === "owner" || role === "admin",
			companyName: workspace?.name ?? "",
			actions: actions(state, access),
			payBlockedReason:
				state.status === "APPROVED" &&
				canPay(access) &&
				separationConflict(state, access.userId)
					? "申请人、提交人和审批人不能登记本单付款"
					: null,
		};
	}

	async options(
		userId: string,
		input: z.infer<typeof paymentRequestOptionsInput>,
	) {
		const access = await this.access.effective(userId);
		paymentRequestReadScope(access);
		const supplierQuery = input.supplierQuery ?? input.q ?? "";
		const purchaseQuery = input.purchaseQuery ?? input.q ?? "";
		const salesQuery = input.salesQuery ?? input.q ?? "";
		const salesLimit = input.salesQuery === undefined ? 30 : SALES_PICKER_LIMIT;
		const canSupplier = grantScopes(access.grants, "supplier", "read").includes(
			"all",
		);
		const canPurchase =
			grantScopes(access.grants, "purchase_order", "read").length > 0;
		const canSales =
			grantScopes(access.grants, "sales_order", "read").length > 0;
		const [suppliers, purchaseOrders, salesOrders, approvers, fundAccounts] =
			await Promise.all([
				canSupplier
					? this.db.supplier.findMany({
							where: {
								status: { not: "archived" },
								...(supplierQuery
									? {
											OR: [
												{ name: search(supplierQuery) },
												{ code: search(supplierQuery) },
												{ shortName: search(supplierQuery) },
											],
										}
									: {}),
							},
							orderBy: [{ name: "asc" }, { id: "asc" }],
							take: 30,
							select: supplierChoice,
						})
					: [],
				canPurchase
					? this.db.purchaseOrder.findMany({
							where: {
								AND: [
									OPEN_PURCHASE,
									grantScopes(access.grants, "purchase_order", "read").includes(
										"all",
									)
										? {}
										: { ownerId: userId },
									purchaseQuery
										? {
												OR: [
													{ poNumber: search(purchaseQuery) },
													{ supplier: { name: search(purchaseQuery) } },
												],
											}
										: {},
								],
							},
							orderBy: [{ orderDate: "desc" }, { id: "desc" }],
							take: 30,
							select: {
								...purchaseChoice,
								supplier: { select: { id: true, name: true } },
							},
						})
					: [],
				canSales
					? this.db.salesOrder.findMany({
							where: {
								AND: [
									await this.salesScope(access),
									salesQuery
										? {
												OR: [
													{ orderNumber: search(salesQuery) },
													{ legacyNumber: search(salesQuery) },
													{ orderName: search(salesQuery) },
													{ company: { name: search(salesQuery) } },
												],
											}
										: {},
								],
							},
							orderBy: [
								{ orderDate: { sort: "desc", nulls: "last" } },
								{ id: "desc" },
							],
							take: salesLimit + 1,
							select: {
								id: true,
								orderNumber: true,
								legacyNumber: true,
								orderName: true,
								orderDate: true,
								currency: true,
								totalAmount: true,
								company: { select: { id: true, name: true } },
							},
						})
					: [],
				canRequest(access, "create") || canRequest(access, "update")
					? this.approvers(userId, input.approverQuery ?? "")
					: [],
				canPay(access)
					? this.db.fundAccount.findMany({
							where: { active: true },
							orderBy: [{ name: "asc" }, { id: "asc" }],
							select: { id: true, name: true },
						})
					: [],
			]);
		return {
			suppliers,
			purchaseOrders: purchaseOrders.map((row) => ({
				...row,
				totalAmount: money(row.totalAmount),
			})),
			salesOrders: salesOrders.slice(0, salesLimit).map((row) => ({
				...row,
				contractNumber: contractNumber(row),
				orderDate: day(row.orderDate),
				totalAmount: row.totalAmount.toString(),
			})),
			hasMoreSalesOrders: salesOrders.length > salesLimit,
			approvers,
			fundAccounts,
			...(await this.formOptions(userId, access, input, canSupplier)),
		};
	}

	private async formOptions(
		userId: string,
		access: Access,
		input: z.infer<typeof paymentRequestOptionsInput>,
		canSupplier: boolean,
	) {
		const writer = canRequest(access, "create") || canRequest(access, "update");
		const payeeQuery = input.payeeQuery;
		const [me, role, members, payees, unknownContracts, workspace] =
			await Promise.all([
				this.db.user.findUnique({ where: { id: userId }, select: named }),
				workspaceRole(this.db, userId),
				writer
					? this.db.member
							.findMany({
								where: {
									organizationId: WORKSPACE_ID,
									user: { disabledAt: null },
								},
								orderBy: [{ user: { name: "asc" } }, { userId: "asc" }],
								select: { user: { select: named } },
							})
							.then((rows) => rows.map(({ user }) => user))
					: [],
				writer && payeeQuery !== undefined
					? this.payees(userId, access, payeeQuery, canSupplier)
					: [],
				input.contractNumbers?.length
					? this.unknownContracts(access, input.contractNumbers)
					: [],
				this.db.organization.findUnique({
					where: { id: WORKSPACE_ID },
					select: { name: true },
				}),
			]);
		return {
			me,
			members,
			payees,
			unknownContracts,
			companyName: workspace?.name ?? "",
			canChangeOwner: role === "owner" || role === "admin",
		};
	}

	private async payees(
		userId: string,
		access: Access,
		query: string,
		canSupplier: boolean,
	) {
		const companies: Prisma.CompanyWhereInput = grantScopes(
			access.grants,
			"company",
			"read",
		).length
			? await this.access.scope(userId, "company")
			: { id: { in: [] } };
		const [suppliers, logistics, customers, history] = await Promise.all([
			canSupplier
				? this.db.supplier.findMany({
						where: {
							status: { not: "archived" },
							...(query && {
								OR: [
									{ name: search(query) },
									{ shortName: search(query) },
									{ code: search(query) },
								],
							}),
						},
						orderBy: [{ name: "asc" }, { id: "asc" }],
						take: 10,
						select: { id: true, name: true, code: true },
					})
				: [],
			grantScopes(access.grants, "logistics", "read").includes("all")
				? this.db.logisticsCompany.findMany({
						where: {
							active: true,
							deletedAt: null,
							...(query
								? {
										OR: [
											{ name: search(query) },
											{ shortName: search(query) },
											{ code: search(query) },
										],
									}
								: {}),
						},
						orderBy: [{ name: "asc" }, { id: "asc" }],
						take: 10,
						select: { id: true, name: true, code: true },
					})
				: [],
			this.db.company.findMany({
				where: {
					AND: [
						companies,
						activeCustomerScope(),
						{ fumengLegacyId: null },
						query
							? { OR: [{ name: search(query) }, { shortName: search(query) }] }
							: {},
					],
				},
				orderBy: [{ name: "asc" }, { id: "asc" }],
				take: 10,
				select: { id: true, name: true },
			}),
			this.db.paymentRequest.findMany({
				where: {
					AND: [
						paymentRequestReadScope(access),
						{ payee: query ? search(query) : { not: null } },
					],
				},
				distinct: ["payee"],
				orderBy: [{ payee: "asc" }],
				take: 10,
				select: { payee: true },
			}),
		]);
		const seen = new Set<string>();
		const rows: Array<{
			label: string;
			kind: "supplier" | "logistics" | "customer" | "history";
			detail: string | null;
			supplierId: string | null;
		}> = [];
		const add = (row: (typeof rows)[number]) => {
			const key = `${row.kind}:${row.label.trim().toLowerCase()}`;
			if (!row.label.trim() || seen.has(key)) return;
			seen.add(key);
			rows.push(row);
		};
		for (const row of suppliers)
			add({
				label: row.name,
				kind: "supplier",
				detail: row.code,
				supplierId: row.id,
			});
		for (const row of logistics)
			add({
				label: row.name,
				kind: "logistics",
				detail: row.code,
				supplierId: null,
			});
		for (const row of customers)
			add({
				label: row.name,
				kind: "customer",
				detail: null,
				supplierId: null,
			});
		for (const row of history)
			if (row.payee && !/^\d+$/.test(row.payee.trim()))
				add({
					label: row.payee,
					kind: "history",
					detail: null,
					supplierId: null,
				});
		return rows;
	}

	private async unknownContracts(access: Access, numbers: string[]) {
		const wanted = [
			...new Set(numbers.map((value) => value.trim().toUpperCase())),
		].filter((value) => /^SC\d/.test(value));
		if (!wanted.length) return [];
		if (!grantScopes(access.grants, "sales_order", "read").length)
			return wanted;
		const [current, historical] = await Promise.all([
			this.salesScope(access),
			historicalSalesOrderScope(this.db, access.userId),
		]);
		const found = await this.db.salesOrder.findMany({
			where: {
				AND: [
					{ OR: [current, historical] },
					{
						OR: wanted.flatMap((number) => [
							{ legacyNumber: search(number) },
							{ orderName: search(number) },
							{ orderNumber: search(number) },
						]),
					},
				],
			},
			select: { legacyNumber: true, orderName: true, orderNumber: true },
		});
		const known = new Set(
			found.flatMap((row) =>
				[row.legacyNumber, row.orderName, row.orderNumber].map((value) =>
					value?.trim().toUpperCase(),
				),
			),
		);
		return wanted.filter((value) => !known.has(value));
	}

	async save(userId: string, input: PaymentRequestSaveInput) {
		return this.write(async (tx) => {
			const access = await AccessService.effective(tx, userId);
			paymentRequestReadScope(access);
			const before = input.id
				? await this.applyState(
						tx,
						access,
						input.id,
						input.version ?? 0,
						"edit",
					)
				: null;
			if (!before && !canRequest(access, "create"))
				throw new ForbiddenException("没有新建请款单的权限");
			const links = await this.verifyLinks(tx, access, input, before);
			const ownerId = await this.resolveOwner(
				tx,
				userId,
				before ? before.ownerId : userId,
				input.ownerId,
			);
			if (input.approverId)
				await validateWorkflowApprovers(
					tx,
					"payment_request",
					userId,
					ownerId,
					input.approverId,
				);
			const data = {
				kind: input.kind,
				supplierId: links.supplierId,
				purchaseOrderId: input.purchaseOrderId ?? null,
				purchaseAmount: links.purchaseAmount,
				payee: cleanText(input.payee),
				purchaserName: cleanText(input.purchaserName),
				contractReference: input.contractReference,
				ownerId,
				approverId: input.approverId ?? null,
				currency: input.currency,
				amount: financeDecimal(input.amount),
				applyDate: new Date(input.applyDate),
				dueDate: input.dueDate ? new Date(input.dueDate) : null,
				reason: cleanText(input.reason),
				notes: cleanText(input.notes),
			};
			if (before)
				await tx.paymentRequestOrder.deleteMany({
					where: { paymentRequestId: before.id },
				});
			const orders = {
				createMany: {
					data: input.salesOrderIds.map((salesOrderId) => ({ salesOrderId })),
				},
			};
			const saved = before
				? await this.writeState(tx, before, { ...data, orders })
				: await tx.paymentRequest.create({
						data: {
							...data,
							requestNumber: await reserveFinanceNumber(
								tx,
								"PR",
								input.applyDate,
							),
							orders,
						},
						select: stateSelect,
					});
			await this.event(tx, userId, before, saved, before ? "edit" : "create");
			return {
				id: saved.id,
				version: saved.version,
				requestNumber: saved.requestNumber,
			};
		});
	}

	private async resolveOwner(
		tx: Tx,
		userId: string,
		current: string | null,
		requested: string | null | undefined,
	) {
		const target = requested ?? current ?? userId;
		if (target === current) return target;
		const role = await workspaceRole(tx, userId);
		if (role !== "owner" && role !== "admin")
			throw new ForbiddenException("只有所有者或管理员可以修改申请人");
		await requireWorkspaceRole(tx, target).catch(() => {
			throw new BadRequestException("申请人须是在职的工作区成员");
		});
		return target;
	}

	async authorizeDocumentWrite(userId: string, id: string) {
		const access = await this.access.effective(userId);
		return paymentDocumentTarget(this.db, access, id);
	}

	async addDocument(userId: string, id: string, file: PaymentDocumentUpload) {
		return this.write((tx) => addPaymentDocument(tx, userId, id, file));
	}

	async document(userId: string, id: string, documentId: string) {
		const access = await this.access.effective(userId);
		const row = await this.db.paymentRequestDocument.findFirst({
			where: {
				id: documentId,
				paymentRequestId: id,
				paymentRequest: paymentRequestReadScope(access),
			},
			select: {
				name: true,
				mimeType: true,
				storageKey: true,
				byteSize: true,
				sha256: true,
			},
		});
		if (!row) throw new NotFoundException("请款单附件不存在");
		return row;
	}

	async deleteDocument(
		userId: string,
		input: z.infer<typeof paymentRequestDocumentInput>,
	) {
		return this.write(async (tx) => {
			const access = await AccessService.effective(tx, userId);
			const target = await paymentDocumentTarget(tx, access, input.id);
			const document = await tx.paymentRequestDocument.findFirst({
				where: { id: input.documentId, paymentRequestId: target.id },
				select: { id: true, name: true, storageKey: true },
			});
			if (!document) throw new NotFoundException("请款单附件不存在");
			await tx.paymentRequestDocument.delete({ where: { id: document.id } });
			await tx.accessAudit.create({
				data: {
					action: "paymentRequest.document.delete",
					targetId: target.id,
					actorId: userId,
					before: { documentId: document.id, name: document.name },
					after: Prisma.JsonNull,
				},
			});
			return { storageKey: document.storageKey };
		});
	}

	async submit(
		userId: string,
		input: z.infer<typeof paymentRequestSubmitInput>,
	) {
		return this.write(async (tx) => {
			const access = await AccessService.effective(tx, userId);
			const row = await this.applyState(
				tx,
				access,
				input.id,
				input.version,
				"submit",
			);
			await validateWorkflowApprovers(
				tx,
				"payment_request",
				userId,
				row.ownerId,
				input.approverId,
				input.backupApproverId,
			);
			await this.verifyOperational(tx, row);
			const updated = await this.writeState(tx, row, {
				status: "PENDING_APPROVAL",
				submittedAt: new Date(),
				submittedById: userId,
				approverId: input.approverId,
				backupApproverId: input.backupApproverId ?? null,
			});
			await this.event(tx, userId, row, updated, "submit");
			return {
				id: updated.id,
				version: updated.version,
				status: updated.status,
			};
		});
	}

	async transition(
		userId: string,
		input: z.infer<typeof paymentRequestTransitionInput>,
	) {
		return this.write(async (tx) => {
			const access = await AccessService.effective(tx, userId);
			const before = await this.applyState(
				tx,
				access,
				input.id,
				input.version,
				input.action,
			);
			const change: Prisma.PaymentRequestUncheckedUpdateInput = {
				status: requestTransitionTarget[input.action],
			};
			if (input.action === "approve") {
				await this.verifyOperational(tx, before);
				change.approvedById = userId;
				change.approvedAt = new Date();
			}
			if (
				input.action === "reopen" &&
				before.status === "REJECTED" &&
				before.purchaseOrderId
			) {
				const purchase = await tx.purchaseOrder.findUniqueOrThrow({
					where: { id: before.purchaseOrderId },
				});
				const { requested } = purchaseSettlement(purchase, {
					...before,
					payments: [],
				});
				if (requested)
					await this.checkPurchaseLimit(tx, purchase, requested, before.id);
				else throw new ConflictException("缺少采购抵扣金额，请重新建立草稿");
			}
			if (input.action === "reopen")
				Object.assign(change, {
					submittedAt: null,
					submittedById: null,
					approverId: null,
					backupApproverId: null,
					approvedAt: null,
					approvedById: null,
				});
			const updated = await this.writeState(tx, before, change);
			await this.event(tx, userId, before, updated, input.action, input.note);
			return {
				id: updated.id,
				version: updated.version,
				status: updated.status,
			};
		});
	}

	async pay(userId: string, input: z.infer<typeof supplierPaymentInput>) {
		return this.write(async (tx) => {
			const access = await AccessService.effective(tx, userId);
			const before = await this.applyState(
				tx,
				access,
				input.id,
				input.version,
				"pay",
			);
			if (input.currency && input.currency !== before.currency)
				throw new BadRequestException(
					`付款币种须与请款币种 ${before.currency} 一致`,
				);
			const paid = await tx.supplierPayment.findMany({
				where: { paymentRequestId: before.id, voidedAt: null },
				select: { amount: true },
			});
			const amount = financeDecimal(input.amount);
			const remaining = remainingAfterPayments(
				before.amount,
				paid.map((row) => row.amount),
			);
			if (amount.gt(remaining))
				throw new BadRequestException(
					`付款金额超过请款单剩余可付金额 ${remaining.toString()} ${before.currency}`,
				);
			if (input.fundAccountId) {
				const account = await tx.fundAccount.findFirst({
					where: { id: input.fundAccountId, active: true },
					select: { id: true },
				});
				if (!account) throw new BadRequestException("付款账户不存在或已停用");
			}
			const rate = baseRate(before.currency, input.exchangeRate);
			const payment = await tx.supplierPayment.create({
				data: {
					paymentRequestId: before.id,
					amount,
					currency: before.currency,
					exchangeRate: rate,
					baseAmount: roundMoney(amount.mul(rate).div(100), 4),
					paymentDate: new Date(input.paymentDate),
					method: cleanText(input.method),
					reference: cleanText(input.reference),
					fundAccountId: input.fundAccountId ?? null,
					notes: cleanText(input.notes),
					paidById: userId,
				},
				select: { id: true },
			});
			const settled = amount.eq(remaining);
			const updated = await this.writeState(
				tx,
				before,
				settled ? { status: "PAID" } : {},
			);
			await this.event(
				tx,
				userId,
				before,
				updated,
				"pay",
				`${amount.toString()} ${before.currency}`,
			);
			return {
				id: updated.id,
				version: updated.version,
				status: updated.status,
				paymentId: payment.id,
			};
		});
	}

	async voidPayment(
		userId: string,
		input: z.infer<typeof supplierPaymentVoidInput>,
	) {
		return this.write(async (tx) => {
			const access = await AccessService.effective(tx, userId);
			if (
				!grantScopes(access.grants, "supplier_payment", "void").includes("all")
			)
				throw new ForbiddenException("没有作废付款记录的权限");
			const payment = await tx.supplierPayment.findUnique({
				where: { id: input.paymentId },
				select: {
					id: true,
					voidedAt: true,
					legacySource: true,
					amount: true,
					paymentRequestId: true,
				},
			});
			if (!payment?.paymentRequestId)
				throw new NotFoundException("找不到付款记录");
			if (payment.legacySource)
				throw new ForbiddenException("孚盟历史付款为只读");
			if (payment.voidedAt) throw new ConflictException("付款记录已作废");
			const before = await tx.paymentRequest.findUniqueOrThrow({
				where: { id: payment.paymentRequestId },
				select: stateSelect,
			});
			await tx.supplierPayment.update({
				where: { id: payment.id, voidedAt: null },
				data: {
					voidedAt: new Date(),
					voidedById: userId,
					voidReason: input.reason,
				},
			});
			const updated = await this.writeState(
				tx,
				before,
				before.status === "PAID" ? { status: "APPROVED" } : {},
			);
			await this.event(
				tx,
				userId,
				before,
				updated,
				"voidPayment",
				`${payment.amount.toString()} ${before.currency}：${input.reason}`,
			);
			return {
				id: updated.id,
				version: updated.version,
				status: updated.status,
			};
		});
	}

	private async applyState(
		tx: Tx,
		access: Access,
		id: string,
		version: number,
		action: PaymentRequestAction,
	) {
		const row = await tx.paymentRequest.findFirst({
			where: { AND: [{ id }, paymentRequestReadScope(access)] },
			select: stateSelect,
		});
		if (!row) throw new NotFoundException("找不到请款单");
		if (row.legacySource) throw new ForbiddenException("孚盟历史请款单为只读");
		if (row.version !== version)
			throw new ConflictException("请款单已被修改，请刷新后重试");
		if (!actions(row, access).includes(action)) {
			if (action === "pay") {
				if (!canPay(access)) throw new ForbiddenException("没有登记付款的权限");
				if (separationConflict(row, access.userId))
					throw new ForbiddenException(
						"申请人、提交人和审批人不能登记本单付款",
					);
				throw new ConflictException("只有已批准且未付清的请款单可以登记付款");
			}
			if (action === "approve" || action === "reject") {
				if (
					!canRequest(access, "approve") ||
					row.ownerId === access.userId ||
					row.submittedById === access.userId ||
					(row.approverId !== access.userId &&
						row.backupApproverId !== access.userId)
				)
					throw new ForbiddenException(
						"没有审批该请款单的权限，申请人和提交人不能自审",
					);
				throw new ConflictException("当前请款状态不允许此操作");
			}
			if (!canRequest(access, "update", row.ownerId))
				throw new ForbiddenException("没有编辑该请款单的权限");
			if (row._count.payments > 0)
				throw new ConflictException("已登记付款的请款单不能退回或取消");
			throw new ConflictException("当前请款状态不允许此操作");
		}
		if (action === "approve" || action === "reject")
			await assertMayApprove(tx, [access.userId], row.submittedById);
		return row;
	}

	private async verifyLinks(
		tx: Tx,
		access: Access,
		input: PaymentRequestSaveInput,
		before: State | null,
	) {
		let supplierId = input.supplierId ?? null;
		let purchaseAmount: Prisma.Decimal | null = null;
		if (input.purchaseOrderId) {
			const purchase = await tx.purchaseOrder.findFirst({
				where: {
					AND: [
						{ id: input.purchaseOrderId },
						OPEN_PURCHASE,
						grantScopes(access.grants, "purchase_order", "read").includes("all")
							? {}
							: { ownerId: access.userId },
					],
				},
				select: { ...purchaseChoice, exchangeRate: true },
			});
			if (!purchase)
				throw new BadRequestException("采购单不存在、未获批准或不在可见范围内");
			if (
				supplierId &&
				purchase.supplierId &&
				supplierId !== purchase.supplierId
			)
				throw new BadRequestException("请款供应商与采购单供应商不一致");
			supplierId = supplierId ?? purchase.supplierId;
			const amount = financeDecimal(input.amount);
			if (
				purchase.currency === input.currency &&
				input.purchaseAmount &&
				!amount.eq(input.purchaseAmount)
			)
				throw new BadRequestException("同币种的采购抵扣金额须等于请款金额");
			const booked =
				before?.purchaseOrderId === purchase.id &&
				before.currency === input.currency &&
				before.amount?.eq(amount)
					? before.purchaseAmount
					: null;
			const settlement = purchaseSettlement(purchase, {
				currency: input.currency,
				amount,
				purchaseAmount: input.purchaseAmount
					? financeDecimal(input.purchaseAmount)
					: booked,
				payments: [],
			});
			purchaseAmount = settlement.requested;
			if (!purchaseAmount?.gt(0))
				throw new BadRequestException(
					`请填写采购单抵扣金额（${purchase.currency}）`,
				);
			await this.checkPurchaseLimit(tx, purchase, purchaseAmount, before?.id);
		}
		if (supplierId) {
			const supplier = await tx.supplier.findFirst({
				where: { id: supplierId, status: { not: "archived" } },
				select: { id: true },
			});
			if (!supplier) throw new BadRequestException("供应商不存在或已归档");
		}
		if (input.salesOrderIds.length) {
			if (!grantScopes(access.grants, "sales_order", "read").length)
				throw new ForbiddenException("没有查看销售订单的权限");
			const found = await tx.salesOrder.count({
				where: {
					AND: [
						{ id: { in: input.salesOrderIds } },
						await this.salesScope(access),
					],
				},
			});
			if (found !== input.salesOrderIds.length)
				throw new BadRequestException(
					"关联销售订单不存在、未获批准或不在可见范围内",
				);
		}
		return { supplierId, purchaseAmount };
	}

	private async checkPurchaseLimit(
		tx: Tx,
		purchase: {
			id: string;
			totalAmount: Prisma.Decimal | null;
			currency: string;
			exchangeRate: Prisma.Decimal | null;
		},
		amount: Prisma.Decimal,
		currentId?: string,
	) {
		const others = await tx.paymentRequest.findMany({
			where: {
				purchaseOrderId: purchase.id,
				legacySource: null,
				status: { in: [...ACTIVE_REQUEST_STATUSES] },
				...(currentId ? { id: { not: currentId } } : {}),
			},
			select: {
				requestNumber: true,
				currency: true,
				amount: true,
				purchaseAmount: true,
				payments: {
					where: { voidedAt: null },
					select: { amount: true, baseAmount: true },
				},
			},
		});
		let reserved = financeDecimal(amount);
		for (const other of others) {
			const { requested } = purchaseSettlement(purchase, other);
			if (!requested)
				throw new ConflictException(
					`请先核对请款单 ${other.requestNumber} 的采购单抵扣金额`,
				);
			reserved = reserved.plus(requested);
		}
		if (!purchase.totalAmount || reserved.gt(purchase.totalAmount))
			throw new BadRequestException(
				`累计请款 ${reserved} ${purchase.currency} 超过采购金额 ${purchase.totalAmount ?? "—"}`,
			);
	}

	private async verifyOperational(tx: Tx, row: State) {
		if (row.supplierId) {
			const supplier = await tx.supplier.findFirst({
				where: { id: row.supplierId, status: { not: "archived" } },
				select: { id: true },
			});
			if (!supplier) throw new ConflictException("请款供应商已归档");
		}
		if (row.purchaseOrderId) {
			const purchase = await tx.purchaseOrder.findFirst({
				where: { id: row.purchaseOrderId, ...OPEN_PURCHASE },
				select: {
					id: true,
					totalAmount: true,
					currency: true,
					exchangeRate: true,
				},
			});
			if (!purchase) throw new ConflictException("关联采购单已不满足请款条件");
			const { requested } = purchaseSettlement(purchase, {
				...row,
				payments: [],
			});
			if (!requested?.gt(0))
				throw new ConflictException("请先在草稿中核对采购单抵扣金额");
			await this.checkPurchaseLimit(tx, purchase, requested, row.id);
		}
	}

	private async approvers(userId: string, query: string) {
		const roles = await this.db.accessRole.findMany({
			select: { id: true, grants: true },
		});
		const byRole = new Map(
			roles.map(({ id, grants }) => [id, parseGrants(grants)]),
		);
		const roleIds = Array.from(byRole.entries())
			.filter(([, grants]) =>
				grantScopes(grants, "payment_request", "approve").includes("all"),
			)
			.map(([id]) => id);
		if (!roleIds.length) return [];
		const assignments = await this.db.accessMember.findMany({
			where: { roleIds: { hasSome: roleIds }, userId: { not: userId } },
			select: { userId: true, roleIds: true },
		});
		const memberships = await this.db.member.findMany({
			where: {
				organizationId: WORKSPACE_ID,
				userId: {
					in: assignments
						.filter(({ roleIds }) =>
							hasWorkflowApproval(
								roleIds.flatMap((id) => byRole.get(id) ?? []),
								"payment_request",
							),
						)
						.map(({ userId }) => userId),
				},
				user: { disabledAt: null, ...(query ? { name: search(query) } : {}) },
			},
			orderBy: [{ user: { name: "asc" } }, { userId: "asc" }],
			select: { user: { select: named } },
			take: 30,
		});
		return allowedApprovers(
			this.db,
			memberships.map(({ user }) => user),
			userId,
		);
	}

	private async salesScope(
		access: Access,
	): Promise<Prisma.SalesOrderWhereInput> {
		const companies: Prisma.CompanyWhereInput = await this.access.scope(
			access.userId,
			"company",
		);
		return {
			AND: [
				approvedSalesOrderWhere(),
				workbenchSalesOrderScope(access.grants, access.userId, false),
				{
					company: {
						is: {
							AND: [activeCustomerScope(), { poolState: "PRIVATE" }, companies],
						},
					},
				},
			],
		};
	}

	private async names(ids: Array<string | null | undefined>) {
		const unique = [...new Set(ids.filter((id): id is string => !!id))];
		if (!unique.length) return new Map<string, { id: string; name: string }>();
		const users = await this.db.user.findMany({
			where: { id: { in: unique } },
			select: named,
		});
		return new Map(users.map((user) => [user.id, user]));
	}

	private async event(
		tx: Tx,
		actorId: string,
		before: State | null,
		after: State,
		action: string,
		note?: string | null,
	) {
		const actorRow = await tx.user.findUnique({
			where: { id: actorId },
			select: { name: true },
		});
		const snapshot = (row: State) => ({
			requestNumber: row.requestNumber,
			status: row.status,
			version: row.version,
			supplierId: row.supplierId,
			purchaseOrderId: row.purchaseOrderId,
			payee: row.payee,
			amount: row.amount.toString(),
			currency: row.currency,
			approverId: row.approverId,
			backupApproverId: row.backupApproverId,
			submittedById: row.submittedById,
			approvedById: row.approvedById,
		});
		await tx.paymentRequestHistory.create({
			data: {
				paymentRequestId: after.id,
				fromStatus: before?.status,
				toStatus: after.status,
				action,
				note: cleanText(note),
				changedById: actorId,
				changedByName: actorRow?.name,
			},
		});
		await tx.accessAudit.create({
			data: {
				action: `paymentRequest.${action}`,
				targetId: after.id,
				actorId,
				before: before ? snapshot(before) : Prisma.JsonNull,
				after: snapshot(after),
			},
		});
	}

	private writeState(
		tx: Tx,
		row: State,
		data: Prisma.PaymentRequestUncheckedUpdateInput,
	) {
		return tx.paymentRequest.update({
			where: {
				id: row.id,
				version: row.version,
				status: row.status,
				legacySource: null,
			},
			data: { ...data, version: { increment: 1 } },
			select: stateSelect,
		});
	}

	private async write<T>(operation: (tx: Tx) => Promise<T>): Promise<T> {
		for (let attempt = 0; ; attempt++) {
			try {
				return await this.db.$transaction(operation, {
					isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
				});
			} catch (error) {
				if (isTransactionWriteConflict(error)) {
					if (attempt >= 7)
						throw new ConflictException("请款数据有并发变更，请刷新后重试");
					await new Promise<void>((resolve) =>
						setTimeout(resolve, 12 * (attempt + 1)),
					);
					continue;
				}
				if (error instanceof Prisma.PrismaClientKnownRequestError) {
					if (error.code === "P2025")
						throw new ConflictException("请款单已被修改，请刷新后重试");
					if (error.code === "P2002")
						throw new ConflictException("请款编号冲突，请刷新后重试");
					if (error.code === "P2003")
						throw new ConflictException("请款单的关联数据已变更，请刷新后重试");
				}
				throw error;
			}
		}
	}
}

async function paymentDocumentTarget(
	db: Pick<Db, "paymentRequest">,
	access: Access,
	id: string,
) {
	const row = await db.paymentRequest.findFirst({
		where: { AND: [{ id }, paymentRequestReadScope(access)] },
		select: { id: true, ownerId: true, legacySource: true, status: true },
	});
	if (!row) throw new NotFoundException("找不到请款单");
	if (row.legacySource) throw new ForbiddenException("孚盟历史请款单为只读");
	if (!canRequest(access, "update", row.ownerId))
		throw new ForbiddenException("没有管理该请款单附件的权限");
	if (row.status === "CANCELLED")
		throw new ConflictException("已取消的请款单不能修改附件");
	return row;
}

export async function addPaymentDocument(
	tx: Tx,
	userId: string,
	id: string,
	file: PaymentDocumentUpload,
) {
	const access = await AccessService.effective(tx, userId);
	const target = await paymentDocumentTarget(tx, access, id);
	const document = await tx.paymentRequestDocument.create({
		data: {
			paymentRequestId: target.id,
			name: file.name,
			mimeType: file.contentType || null,
			storageKey: file.storageKey,
			byteSize: BigInt(file.byteSize),
			sha256: file.sha256,
			createdById: userId,
		},
		select: { id: true, name: true },
	});
	await tx.accessAudit.create({
		data: {
			action: "paymentRequest.document.add",
			targetId: target.id,
			actorId: userId,
			before: Prisma.JsonNull,
			after: {
				documentId: document.id,
				name: document.name,
				byteSize: file.byteSize,
			},
		},
	});
	return document;
}
