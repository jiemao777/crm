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
	purchaseApprovalPolicy,
	validateWorkflowApprovers,
} from "../access/workflow-approval";
import { InjectDatabase } from "../database/database.constants";
import {
	approvedSalesOrderWhere,
	workbenchSalesOrderScope,
} from "../deals/sales-order-scope";
import { paginate, resolveOrderBy } from "../trpc/list-input";
import type {
	PurchaseAction,
	PurchaseOrderSaveInput,
	purchaseOrderListInput,
	purchaseOrderOptionsInput,
	purchaseOrderSubmitInput,
	purchaseOrderTransitionInput,
} from "./purchase-orders.contracts";
import {
	cleanPurchaseText,
	purchaseActions,
	purchaseAmounts,
	reservePurchaseNumber,
	transitionTarget,
} from "./purchase-orders.logic";

type Tx = Prisma.TransactionClient;
type Access = Awaited<ReturnType<typeof AccessService.effective>>;
type PurchasePermission = "read" | "create" | "update" | "approve" | "export";
type ListInput = z.infer<typeof purchaseOrderListInput>;
type OptionsInput = z.infer<typeof purchaseOrderOptionsInput>;
type TransitionInput = z.infer<typeof purchaseOrderTransitionInput>;
const named = { id: true, name: true } as const;
const catalogChoice = { ...named, code: true } as const;
const supplierChoice = { ...catalogChoice, legacySource: true } as const;
const headerIncludes = {
	supplier: { select: supplierChoice },
} satisfies Prisma.PurchaseOrderInclude;
const stateSelect = {
	id: true,
	version: true,
	poNumber: true,
	ownerId: true,
	legacySource: true,
	status: true,
	currency: true,
	totalAmount: true,
	baseTotalAmount: true,
	supplierId: true,
	submittedById: true,
	approverId: true,
	backupApproverId: true,
	orderDate: true,
	etd: true,
	eta: true,
} satisfies Prisma.PurchaseOrderSelect;
const salesChoice = {
	id: true,
	description: true,
	productName: true,
	productId: true,
	sku: true,
	unit: true,
	order: { select: { id: true, orderNumber: true } },
} satisfies Prisma.SalesOrderItemSelect;

type Header = Prisma.PurchaseOrderGetPayload<{
	include: typeof headerIncludes;
}>;
type State = Prisma.PurchaseOrderGetPayload<{ select: typeof stateSelect }>;
export type PurchaseOrderDetail = Awaited<
	ReturnType<PurchaseOrdersService["detail"]>
>;
const day = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null;
const date = (value: string | null | undefined) =>
	value ? new Date(value) : null;
const money = (value: Prisma.Decimal | null) => value?.toString() ?? null;
const search = (value: string) => ({
	contains: value,
	mode: "insensitive" as const,
});
const currentSalesBoundary: Prisma.SalesOrderWhereInput = {
	...approvedSalesOrderWhere(),
	company: { is: { AND: [activeCustomerScope(), { poolState: "PRIVATE" }] } },
};

function presentHeader(row: Header) {
	const { legacySnapshot, ...visible } = row;
	const legacy =
		legacySnapshot &&
		!Array.isArray(legacySnapshot) &&
		typeof legacySnapshot === "object"
			? legacySnapshot
			: {};
	return {
		...visible,
		orderDate: day(row.orderDate),
		expectedDeliveryDate: day(row.expectedDeliveryDate),
		actualDeliveryDate: day(row.actualDeliveryDate),
		etd: day(row.etd),
		eta: day(row.eta),
		exchangeRate: money(row.exchangeRate),
		subtotal: money(row.subtotal),
		shippingCost: money(row.shippingCost),
		taxRate: money(row.taxRate),
		taxAmount: money(row.taxAmount),
		totalAmount: money(row.totalAmount),
		baseTotalAmount: money(row.baseTotalAmount),
		submittedAt: row.submittedAt?.toISOString() ?? null,
		approvedAt: row.approvedAt?.toISOString() ?? null,
		automaticApprovalThresholdCny: money(row.automaticApprovalThresholdCny),
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
		legacyStatus:
			typeof legacy.order_status === "string" ? legacy.order_status : null,
		legacyApprovalStatus:
			typeof legacy.approval_status === "string"
				? legacy.approval_status
				: null,
		legacyWorkflowStep:
			typeof legacy.workflow_step === "string" ? legacy.workflow_step : null,
	};
}

function canCatalog(access: Access, resource: "product" | "supplier") {
	return grantScopes(access.grants, resource, "read").includes("all");
}

function canPurchase(
	access: Access,
	action: PurchasePermission,
	ownerId?: string | null,
) {
	const scopes = grantScopes(access.grants, "purchase_order", action);
	return (
		scopes.includes("all") ||
		(scopes.includes("own") &&
			(ownerId === undefined || ownerId === access.userId))
	);
}

export function purchaseOrderReadScope(
	access: Access,
): Prisma.PurchaseOrderWhereInput {
	if (!canPurchase(access, "read"))
		throw new ForbiddenException("没有查看采购订单的权限");
	if (!grantScopes(access.grants, "purchase_order", "read").includes("all"))
		return { ownerId: access.userId };
	return access.systemRole === "owner" || access.systemRole === "admin"
		? {}
		: {
				OR: [{ legacySource: null }, { ownerId: { not: null } }],
			};
}

function actions(row: State | Header, access: Access) {
	return purchaseActions(row, access.userId, {
		edit: canPurchase(access, "update", row.ownerId),
		approve: canPurchase(access, "approve"),
		exportPdf: canPurchase(access, "export", row.ownerId),
	});
}

async function applyState(
	tx: Tx,
	access: Access,
	id: string,
	version: number,
	action: PurchaseAction,
) {
	const row = await tx.purchaseOrder.findFirst({
		where: { AND: [{ id }, purchaseOrderReadScope(access)] },
		select: stateSelect,
	});
	if (!row) throw new NotFoundException("找不到采购订单");
	if (row.legacySource) throw new ForbiddenException("孚盟历史采购单为只读");
	if (row.version !== version)
		throw new ConflictException("采购单已被修改，请刷新后重试");
	if (!actions(row, access).includes(action)) {
		if (
			action === "approve" || action === "reject"
				? !canPurchase(access, "approve") ||
					row.ownerId === access.userId ||
					row.submittedById === access.userId ||
					(row.approverId !== access.userId &&
						row.backupApproverId !== access.userId)
				: !canPurchase(access, "update", row.ownerId)
		)
			throw new ForbiddenException(
				"没有执行该采购操作的权限，提交人和经办人不能自审",
			);
		throw new ConflictException("当前采购状态不允许此操作");
	}
	if (action === "approve" || action === "reject")
		await assertMayApprove(tx, [access.userId], row.submittedById);
	return row;
}

async function writeEvent(
	tx: Tx,
	actorId: string,
	before: State | null,
	after: State,
	action: string,
	note?: string | null,
) {
	const actor = await tx.user.findUnique({
		where: { id: actorId },
		select: { name: true },
	});
	const snapshot = (row: State) => ({
		poNumber: row.poNumber,
		status: row.status,
		version: row.version,
		supplierId: row.supplierId,
		totalAmount: money(row.totalAmount),
		currency: row.currency,
		baseTotalAmount: money(row.baseTotalAmount),
		approverId: row.approverId,
		backupApproverId: row.backupApproverId,
		submittedById: row.submittedById,
	});
	await tx.purchaseOrderStatusHistory.create({
		data: {
			purchaseOrderId: after.id,
			fromStatus: before?.status,
			toStatus: after.status,
			action,
			note: cleanPurchaseText(note),
			changedById: actorId,
			changedByName: actor?.name,
		},
	});
	await tx.accessAudit.create({
		data: {
			action: `purchaseOrder.${action}`,
			targetId: after.id,
			actorId,
			before: before ? snapshot(before) : Prisma.JsonNull,
			after: snapshot(after),
		},
	});
}

async function requireSupplier(tx: Tx, supplierId: string | null) {
	const supplier =
		supplierId &&
		(await tx.supplier.findFirst({
			where: { id: supplierId, status: { not: "archived" } },
			select: { id: true },
		}));
	if (!supplier) throw new BadRequestException("供应商不存在或已归档");
}

const SORTABLE = {
	poNumber: (direction) => [{ poNumber: direction }, { id: "asc" }],
	orderDate: (direction) => [
		{ orderDate: { sort: direction, nulls: "last" } },
		{ id: "asc" },
	],
	expectedDeliveryDate: (direction) => [
		{ expectedDeliveryDate: { sort: direction, nulls: "last" } },
		{ id: "asc" },
	],
	status: (direction) => [{ status: direction }, { id: "asc" }],
	baseTotalAmount: (direction) => [
		{ baseTotalAmount: { sort: direction, nulls: "last" } },
		{ id: "asc" },
	],
} satisfies Record<
	string,
	(direction: "asc" | "desc") => Prisma.PurchaseOrderOrderByWithRelationInput[]
>;

@Injectable()
export class PurchaseOrdersService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	async list(userId: string, input: ListInput) {
		const access = await this.access.effective(userId);
		const where = {
			AND: [
				purchaseOrderReadScope(access),
				input.source === "all"
					? {}
					: { legacySource: input.source === "fumeng" ? "FUMENG" : null },
				{ status: input.status },
				input.q
					? {
							OR: [
								{ poNumber: search(input.q) },
								{ legacyNumber: search(input.q) },
								{ supplierOrderNumber: search(input.q) },
								{ supplier: { name: search(input.q) } },
							],
						}
					: {},
			],
		} satisfies Prisma.PurchaseOrderWhereInput;
		const [rows, total] = await Promise.all([
			this.db.purchaseOrder.findMany({
				where,
				...paginate(input),
				include: { ...headerIncludes, _count: { select: { items: true } } },
				orderBy: resolveOrderBy<Prisma.PurchaseOrderOrderByWithRelationInput[]>(
					input,
					SORTABLE,
					[
						{ orderDate: { sort: "desc", nulls: "last" } },
						{ createdAt: "desc" },
						{ id: "desc" },
					],
				),
			}),
			this.db.purchaseOrder.count({ where }),
		]);
		return {
			rows: rows.map(({ _count, ...row }) => ({
				...presentHeader(row),
				itemCount: _count.items,
			})),
			total,
			page: input.page,
			pageSize: input.pageSize,
			canCreate:
				canPurchase(access, "create") && canCatalog(access, "supplier"),
		};
	}

	async detail(userId: string, id: string) {
		const access = await this.access.effective(userId);
		const row = await this.db.purchaseOrder.findFirst({
			where: { AND: [{ id }, purchaseOrderReadScope(access)] },
			include: {
				...headerIncludes,
				items: {
					orderBy: { lineNo: "asc" },
					include: { product: { select: catalogChoice } },
				},
				history: { orderBy: [{ changedAt: "asc" }, { id: "asc" }] },
			},
		});
		if (!row) throw new NotFoundException("找不到采购订单");
		const prices = new Map<string, Prisma.Decimal>();
		const relatedOrderIds = row.items.flatMap(
			(item) => item.salesOrderItemId ?? [],
		);
		const actorIds = [
			row.ownerId,
			row.submittedById,
			row.approverId,
			row.backupApproverId,
			row.approvedById,
		].filter((id): id is string => !!id);
		const [actors, related] = await Promise.all([
			this.db.user.findMany({ where: { id: { in: actorIds } }, select: named }),
			relatedOrderIds.length &&
			grantScopes(access.grants, "sales_order", "read").length
				? this.db.salesOrderItem.findMany({
						where: {
							id: { in: relatedOrderIds },
							order: await this.salesScope(access),
						},
						select: salesChoice,
					})
				: [],
		]);
		const names = new Map(actors.map((actor) => [actor.id, actor]));
		const linked = new Map(related.map((item) => [item.id, item]));
		const { items, history, ...header } = row;
		const showProduct = canCatalog(access, "product");
		const visibleItems = items.map((item) => {
			prices.set(
				item.currency,
				(prices.get(item.currency) ?? new Prisma.Decimal(0)).add(item.amount),
			);
			return {
				...item,
				quantity: item.quantity.toString(),
				unitPrice: item.unitPrice.toString(),
				amount: item.amount.toString(),
				exchangeRate: money(item.exchangeRate),
				baseAmount: money(item.baseAmount),
				createdAt: item.createdAt.toISOString(),
				updatedAt: item.updatedAt.toISOString(),
				product: showProduct ? item.product : null,
				salesOrderItemId: linked.has(item.salesOrderItemId ?? "")
					? item.salesOrderItemId
					: null,
				salesOrderItem: linked.get(item.salesOrderItemId ?? "") ?? null,
			};
		});
		return {
			...presentHeader(header),
			legacySnapshot: row.legacySource ? row.legacySnapshot : null,
			owner: names.get(row.ownerId ?? "") ?? null,
			submittedBy: names.get(row.submittedById ?? "") ?? null,
			approver: names.get(row.approverId ?? "") ?? null,
			backupApprover: names.get(row.backupApproverId ?? "") ?? null,
			approvedBy: names.get(row.approvedById ?? "") ?? null,
			items: visibleItems,
			history: history.map((event) => ({
				...event,
				changedAt: event.changedAt.toISOString(),
			})),
			currencyTotals: [...prices.entries()]
				.sort(([left], [right]) => left.localeCompare(right))
				.map(([currency, amount]) => ({ currency, amount: amount.toString() })),
			approvalPolicy: row.legacySource
				? null
				: await purchaseApprovalPolicy(this.db, row.baseTotalAmount),
			actions: actions(row, access),
		};
	}

	async options(userId: string, input: OptionsInput) {
		const access = await this.access.effective(userId);
		purchaseOrderReadScope(access);
		const supplierQuery = input.supplierQuery ?? input.q ?? "";
		const productQuery = input.productQuery ?? input.q ?? "";
		const salesQuery = input.salesQuery ?? input.q ?? "";
		const [suppliers, products, sales, approvers] = await Promise.all([
			canCatalog(access, "supplier")
				? this.db.supplier.findMany({
						where: {
							status: { not: "archived" },
							...(supplierQuery
								? {
										OR: [
											{ name: search(supplierQuery) },
											{ code: search(supplierQuery) },
											{ shortName: search(supplierQuery) },
											{ legalName: search(supplierQuery) },
										],
									}
								: {}),
						},
						orderBy: [{ name: "asc" }, { id: "asc" }],
						take: 30,
						select: supplierChoice,
					})
				: [],
			canCatalog(access, "product")
				? this.db.productCatalogEntry.findMany({
						where: {
							organizationId: WORKSPACE_ID,
							...(productQuery
								? {
										OR: [
											{ name: search(productQuery) },
											{ chineseName: search(productQuery) },
											{ code: search(productQuery) },
										],
									}
								: {}),
						},
						orderBy: [{ name: "asc" }, { id: "asc" }],
						take: 30,
						select: catalogChoice,
					})
				: [],
			grantScopes(access.grants, "sales_order", "read").length
				? this.db.salesOrderItem.findMany({
						where: {
							AND: [
								{ order: await this.salesScope(access) },
								salesQuery
									? {
											OR: [
												{ description: search(salesQuery) },
												{ productName: search(salesQuery) },
												{ sku: search(salesQuery) },
												{ order: { orderNumber: search(salesQuery) } },
											],
										}
									: {},
							],
						},
						orderBy: [{ createdAt: "desc" }, { id: "asc" }],
						select: salesChoice,
						take: 30,
					})
				: [],
			canPurchase(access, "create") || canPurchase(access, "update")
				? this.approvers(userId, input.approverQuery ?? input.q ?? "")
				: [],
		]);
		return {
			suppliers,
			products,
			approvers,
			salesItems: sales.map(
				({ id, description, productName, order, productId, sku, unit }) => ({
					id,
					name: productName || description,
					orderNumber: order.orderNumber,
					productId,
					sku,
					unit,
				}),
			),
		};
	}

	private async approvers(userId: string, query: string) {
		const grants = await this.db.accessRole.findMany({
			select: { id: true, grants: true },
		});
		const byRole = new Map(
			grants.map(({ id, grants }) => [id, parseGrants(grants)]),
		);
		const roles = Array.from(byRole.entries())
			.filter(([, grants]) =>
				grantScopes(grants, "purchase_order", "approve").includes("all"),
			)
			.map(([id]) => id);
		if (!roles.length) return [];
		const assignments = await this.db.accessMember.findMany({
			where: { roleIds: { hasSome: roles }, userId: { not: userId } },
			select: { userId: true, roleIds: true },
		});
		const memberships = await this.db.member.findMany({
			where: {
				organizationId: WORKSPACE_ID,
				userId: { in: assignments.map(({ userId }) => userId) },
				OR: [
					{ role: { in: ["owner", "admin"] } },
					{
						role: "member",
						userId: {
							in: assignments
								.filter(({ roleIds }) =>
									hasWorkflowApproval(
										roleIds.flatMap((id) => byRole.get(id) ?? []),
										"purchase_order",
									),
								)
								.map(({ userId }) => userId),
						},
					},
				],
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
		tx?: Tx,
	): Promise<Prisma.SalesOrderWhereInput> {
		const owners = workbenchSalesOrderScope(
			access.grants,
			access.userId,
			false,
		);
		if (!grantScopes(access.grants, "sales_order", "read").includes("all"))
			return { AND: [currentSalesBoundary, owners] };
		const service = tx ? new AccessService(tx as Db) : this.access;
		const companies = await service.scope(access.userId, "company");
		return { AND: [currentSalesBoundary, { company: { is: companies } }] };
	}

	private async verifyLinks(
		tx: Tx,
		access: Access,
		supplierId: string,
		items: ReturnType<typeof purchaseAmounts>["items"],
	) {
		const saleIds = [
			...new Set(items.flatMap((item) => item.salesOrderItemId ?? [])),
		];
		const productIds = [
			...new Set(items.flatMap((item) => item.productId ?? [])),
		];
		const supplierProductIds = [
			...new Set(items.flatMap((item) => item.supplierProductId ?? [])),
		];
		if (
			saleIds.length &&
			!grantScopes(access.grants, "sales_order", "read").length
		)
			throw new ForbiddenException("没有查看销售订单行的权限");
		if (
			(productIds.length || supplierProductIds.length) &&
			!canCatalog(access, "product")
		)
			throw new ForbiddenException("没有查看产品的权限");
		const [sales, products, links] = await Promise.all([
			saleIds.length
				? tx.salesOrderItem.findMany({
						where: {
							id: { in: saleIds },
							order: await this.salesScope(access, tx),
						},
						select: { id: true, productId: true },
					})
				: [],
			productIds.length
				? tx.productCatalogEntry.findMany({
						where: { id: { in: productIds }, organizationId: WORKSPACE_ID },
						select: { id: true },
					})
				: [],
			supplierProductIds.length
				? tx.supplierProduct.findMany({
						where: {
							id: { in: supplierProductIds },
							supplierId,
							legacySource: null,
							product: { organizationId: WORKSPACE_ID },
						},
						select: { id: true, productId: true },
					})
				: [],
		]);
		if (sales.length !== saleIds.length)
			throw new BadRequestException(
				"关联销售订单行不存在、未获准或不在可见范围内",
			);
		if (
			products.length !== productIds.length ||
			links.length !== supplierProductIds.length
		)
			throw new BadRequestException("采购产品或供应商产品关联无效");
		const linkedSales = new Map(
			sales.map(({ id, productId }) => [id, productId]),
		);
		const linkedProducts = new Map(
			links.map(({ id, productId }) => [id, productId]),
		);
		return items.map((item) => {
			const saleProduct = item.salesOrderItemId
				? linkedSales.get(item.salesOrderItemId)
				: null;
			const supplierProduct = item.supplierProductId
				? linkedProducts.get(item.supplierProductId)
				: null;
			const productId =
				item.productId ?? saleProduct ?? supplierProduct ?? null;
			if (
				(saleProduct && saleProduct !== productId) ||
				(supplierProduct && supplierProduct !== productId)
			)
				throw new BadRequestException(
					"采购明细产品与关联的销售或供应商产品不一致",
				);
			return { ...item, productId };
		});
	}

	private async verifyOperationalLinks(tx: Tx, row: State) {
		await requireSupplier(tx, row.supplierId);
		const unavailable = await tx.purchaseOrderItem.count({
			where: {
				purchaseOrderId: row.id,
				salesOrderItemId: { not: null },
				salesOrderItem: {
					is: { order: { is: { NOT: currentSalesBoundary } } },
				},
			},
		});
		if (unavailable)
			throw new ConflictException("关联销售订单已不满足采购条件");
	}

	async save(userId: string, input: PurchaseOrderSaveInput) {
		const calculated = purchaseAmounts(input);
		return this.write(async (tx) => {
			const access = await AccessService.effective(tx, userId);
			purchaseOrderReadScope(access);
			if (!canCatalog(access, "supplier"))
				throw new ForbiddenException("没有查看供应商的权限");
			const before = input.id
				? await applyState(tx, access, input.id, input.version ?? 0, "edit")
				: null;
			if (!before && !canPurchase(access, "create"))
				throw new ForbiddenException("没有新建采购单的权限");
			await requireSupplier(tx, input.supplierId);
			const items = await this.verifyLinks(
				tx,
				access,
				input.supplierId,
				calculated.items,
			);
			const data = {
				supplierId: input.supplierId,
				supplierOrderNumber: cleanPurchaseText(input.supplierOrderNumber),
				orderDate: new Date(input.orderDate),
				expectedDeliveryDate: date(input.expectedDeliveryDate),
				paymentTerms: cleanPurchaseText(input.paymentTerms),
				paymentNetDays: input.paymentNetDays ?? null,
				incoterm: cleanPurchaseText(input.incoterm),
				notes: cleanPurchaseText(input.notes),
				currency: input.currency,
				...calculated.header,
			};
			if (before) {
				const hiddenLinks = await tx.purchaseOrderItem.count({
					where: {
						purchaseOrderId: before.id,
						salesOrderItemId: { not: null },
						salesOrderItem: {
							is: { order: { isNot: await this.salesScope(access, tx) } },
						},
					},
				});
				if (hiddenLinks)
					throw new ConflictException(
						"采购明细包含当前不可见的销售订单行，请由可查看这些订单的成员编辑",
					);
				await tx.purchaseOrderItem.deleteMany({
					where: { purchaseOrderId: before.id },
				});
			}
			const order = before
				? await this.writeState(tx, before, {
						...data,
						items: { createMany: { data: items } },
					})
				: await tx.purchaseOrder.create({
						data: {
							...data,
							poNumber: await reservePurchaseNumber(tx, input.orderDate),
							ownerId: userId,
							items: { createMany: { data: items } },
						},
						select: stateSelect,
					});
			await writeEvent(tx, userId, before, order, before ? "edit" : "create");
			return { id: order.id, version: order.version, poNumber: order.poNumber };
		});
	}

	async submit(
		userId: string,
		input: z.infer<typeof purchaseOrderSubmitInput>,
	) {
		return this.write(async (tx) => {
			const access = await AccessService.effective(tx, userId);
			const row = await applyState(
				tx,
				access,
				input.id,
				input.version,
				"submit",
			);
			const policy = await purchaseApprovalPolicy(tx, row.baseTotalAmount);
			if (
				input.workflowVersion !== undefined &&
				input.workflowVersion !== policy.version
			) {
				throw new ConflictException("审批规则已变更，请刷新采购单后重试");
			}
			const automatic = !policy.required && !input.approverId;
			if (input.approverId) {
				await validateWorkflowApprovers(
					tx,
					"purchase_order",
					userId,
					row.ownerId,
					input.approverId,
					input.backupApproverId,
				);
			} else if (!automatic || input.backupApproverId) {
				throw new BadRequestException("请指定采购审批人");
			}
			await this.verifyOperationalLinks(tx, row);
			const submittedAt = new Date();
			const updated = await this.writeState(tx, row, {
				status: automatic ? "APPROVED" : "PENDING_APPROVAL",
				submittedAt,
				submittedById: userId,
				approverId: input.approverId ?? null,
				backupApproverId: input.backupApproverId ?? null,
				approvedAt: automatic ? submittedAt : null,
				approvedById: null,
				automaticApprovalRuleVersion: automatic ? policy.version : null,
				automaticApprovalThresholdCny: automatic ? policy.thresholdCny : null,
			});
			await writeEvent(
				tx,
				userId,
				row,
				updated,
				automatic ? "autoApprove" : "submit",
				automatic
					? `采购本币金额低于 ${policy.thresholdCny} 元，规则版本 ${policy.version}`
					: null,
			);
			return {
				id: updated.id,
				version: updated.version,
				status: updated.status,
			};
		});
	}

	async transition(userId: string, input: TransitionInput) {
		return this.write(async (tx) => {
			const access = await AccessService.effective(tx, userId);
			const before = await applyState(
				tx,
				access,
				input.id,
				input.version,
				input.action,
			);
			const change: Prisma.PurchaseOrderUncheckedUpdateInput = {
				status: transitionTarget[input.action],
			};
			switch (input.action) {
				case "approve":
					await this.verifyOperationalLinks(tx, before);
					change.approvedById = userId;
					change.approvedAt = new Date();
					break;
				case "reopen":
					Object.assign(change, {
						submittedAt: null,
						submittedById: null,
						approverId: null,
						backupApproverId: null,
						approvedAt: null,
						approvedById: null,
						automaticApprovalRuleVersion: null,
						automaticApprovalThresholdCny: null,
					});
					break;
				case "place":
					await this.verifyOperationalLinks(tx, before);
					break;
				case "dispatch": {
					const etd = input.etd === undefined ? day(before.etd) : input.etd;
					const eta = input.eta === undefined ? day(before.eta) : input.eta;
					if (etd && eta && etd > eta)
						throw new BadRequestException("预计到货不能早于预计发运");
					Object.assign(change, {
						etd: date(etd),
						eta: date(eta),
						trackingNo:
							input.trackingNo === undefined
								? undefined
								: cleanPurchaseText(input.trackingNo),
						carrier:
							input.carrier === undefined
								? undefined
								: cleanPurchaseText(input.carrier),
					});
					break;
				}
				case "deliver": {
					const actual = input.actualDeliveryDate ?? day(new Date());
					const ordered = day(before.orderDate);
					if (actual && ordered && actual < ordered)
						throw new BadRequestException("实际交货不能早于采购日期");
					change.actualDeliveryDate = date(actual);
					break;
				}
			}
			const updated = await this.writeState(tx, before, change);
			await writeEvent(tx, userId, before, updated, input.action, input.note);
			return {
				id: updated.id,
				version: updated.version,
				status: updated.status,
			};
		});
	}

	private writeState(
		tx: Tx,
		row: State,
		data: Prisma.PurchaseOrderUncheckedUpdateInput,
	) {
		return tx.purchaseOrder.update({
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
						throw new ConflictException("采购订单数据有并发变更，请刷新后重试");
					await new Promise<void>((resolve) =>
						setTimeout(resolve, 12 * (attempt + 1)),
					);
					continue;
				}
				if (error instanceof Prisma.PrismaClientKnownRequestError) {
					if (error.code === "P2025")
						throw new ConflictException("采购单已被修改，请刷新后重试");
					if (error.code === "P2002")
						throw new ConflictException("采购编号冲突，请刷新后重试");
					if (error.code === "P2003")
						throw new ConflictException("采购单的关联数据已变更，请刷新后重试");
				}
				throw error;
			}
		}
	}
}
