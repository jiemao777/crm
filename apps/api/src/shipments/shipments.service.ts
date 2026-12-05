import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import { paginate } from "../trpc/list-input";
import type {
	shipmentListInput,
	shipmentOptionsInput,
	shipmentSaveInput,
	shipmentTransitionInput,
} from "./shipments.contracts";
import {
	remainingShipmentQuantity,
	reserveShipmentNumber,
	shipDate,
	shipDay,
	shipmentActions,
	shipmentTarget,
	shipmentWriteConflict,
	shipSearch,
	shipText,
} from "./shipments.logic";
import {
	approvedShipmentOrder,
	type ShipmentAccess,
	type ShipmentsDatabase,
	shipmentPermission,
	shipmentReadScope,
	shipmentSalesWhere,
} from "./shipments.scope";

type Tx = Prisma.TransactionClient;
type SaveInput = z.infer<typeof shipmentSaveInput>;
const identity = { id: true, name: true } as const;
const logisticsIdentity = {
	...identity,
	code: true,
	legacySource: true,
	legacyNumber: true,
} as const;
const headerFields = {
	id: true,
	shipmentNumber: true,
	shipmentDate: true,
	shipmentType: true,
	status: true,
	version: true,
	company: { select: identity },
	logisticsCompany: { select: logisticsIdentity },
	logisticsCompanyId: true,
	ownerId: true,
	etd: true,
	eta: true,
	actualShippedAt: true,
	deliveredAt: true,
	portOfLoading: true,
	portOfDischarge: true,
	trackingNo: true,
	containerNo: true,
	bookingNo: true,
	vessel: true,
	voyage: true,
	carrier: true,
	billOfLadingNo: true,
	customsDeclarationNo: true,
	notes: true,
	legacySource: true,
	legacyNumber: true,
	createdAt: true,
	updatedAt: true,
} satisfies Prisma.ShipmentSelect;
const stateFields = {
	id: true,
	version: true,
	status: true,
	ownerId: true,
	legacySource: true,
} satisfies Prisma.ShipmentSelect;
const salesLineFields = {
	id: true,
	orderId: true,
	productName: true,
	description: true,
	specification: true,
	unit: true,
	quantity: true,
	order: {
		select: {
			orderNumber: true,
			companyId: true,
			company: { select: { name: true } },
		},
	},
} satisfies Prisma.SalesOrderItemSelect;

type ShipmentHeader = Prisma.ShipmentGetPayload<{
	select: typeof headerFields;
}>;
type SalesLine = Prisma.SalesOrderItemGetPayload<{
	select: typeof salesLineFields;
}>;

function presentShipment(row: ShipmentHeader) {
	return {
		...row,
		shipmentNumber: row.legacyNumber ?? row.shipmentNumber,
		shipmentDate: row.shipmentDate.toISOString().slice(0, 10),
		etd: shipDay(row.etd),
		eta: shipDay(row.eta),
		actualShippedAt: row.actualShippedAt?.toISOString() ?? null,
		deliveredAt: row.deliveredAt?.toISOString() ?? null,
		logisticsCompany: row.logisticsCompany && {
			...row.logisticsCompany,
			code: row.logisticsCompany.legacyNumber ?? row.logisticsCompany.code,
		},
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

function canCreate(access: ShipmentAccess) {
	return (
		shipmentPermission(access, "create") &&
		grantScopes(access.grants, "sales_order", "read").some(
			(scope) => scope === "own" || scope === "all",
		)
	);
}

async function reservedQuantities(
	db: ShipmentsDatabase,
	ids: string[],
	exclude?: string,
) {
	if (!ids.length) return new Map<string, Prisma.Decimal>();
	const allocations = await db.shipmentItem.groupBy({
		by: ["salesOrderItemId"],
		where: {
			salesOrderItemId: { in: ids },
			shipmentId: exclude ? { not: exclude } : undefined,
			shipment: { is: { legacySource: null, status: { not: "CANCELLED" } } },
		},
		_sum: { quantity: true },
	});
	const result = new Map<string, Prisma.Decimal>();
	for (const { salesOrderItemId, _sum } of allocations) {
		if (salesOrderItemId && _sum.quantity)
			result.set(salesOrderItemId, _sum.quantity);
	}
	return result;
}

@Injectable()
export class ShipmentsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(userId: string, input: z.infer<typeof shipmentListInput>) {
		const access = await AccessService.effective(this.db, userId);
		const scope = await shipmentReadScope(this.db, access);
		const search = shipSearch(input.q);
		const where = {
			AND: [
				scope,
				input.source === "all"
					? {}
					: { legacySource: input.source === "fumeng" ? "FUMENG" : null },
				{ status: input.status },
				input.q
					? {
							OR: [
								{ shipmentNumber: search },
								{ legacyNumber: search },
								{ trackingNo: search },
								{ bookingNo: search },
								{ billOfLadingNo: search },
								{ containerNo: search },
								{ company: { name: search } },
								{ logisticsCompany: { name: search } },
								{
									orders: {
										some: {
											order: {
												OR: [{ orderNumber: search }, { legacyNumber: search }],
											},
										},
									},
								},
							],
						}
					: {},
			],
		} satisfies Prisma.ShipmentWhereInput;
		const [rows, total] = await Promise.all([
			this.db.shipment.findMany({
				where,
				...paginate(input),
				select: {
					...headerFields,
					_count: { select: { items: true, orders: true } },
				},
				orderBy: [
					{ shipmentDate: "desc" },
					{ shipmentNumber: "desc" },
					{ id: "desc" },
				],
			}),
			this.db.shipment.count({ where }),
		]);
		return {
			rows: rows.map(({ _count, ...row }) => ({
				...presentShipment(row),
				itemCount: _count.items,
				orderCount: _count.orders,
			})),
			total,
			page: input.page,
			pageSize: input.pageSize,
			canCreate: canCreate(access),
		};
	}

	async detail(userId: string, id: string) {
		const access = await AccessService.effective(this.db, userId);
		const scope = await shipmentReadScope(this.db, access);
		const row = await this.db.shipment.findFirst({
			where: { AND: [{ id }, scope] },
			select: {
				...headerFields,
				orders: {
					select: {
						orderId: true,
						order: { select: { orderNumber: true, legacyNumber: true } },
					},
					orderBy: { orderId: "asc" },
				},
				items: {
					orderBy: [{ lineNo: "asc" }, { id: "asc" }],
					select: {
						id: true,
						orderId: true,
						salesOrderItemId: true,
						lineNo: true,
						productName: true,
						specification: true,
						unit: true,
						hsCode: true,
						quantity: true,
						cartonCount: true,
						unitsPerCarton: true,
						netWeight: true,
						grossWeight: true,
						volume: true,
						notes: true,
					},
				},
				history: {
					orderBy: [{ changedAt: "asc" }, { id: "asc" }],
					select: {
						id: true,
						fromStatus: true,
						toStatus: true,
						actorId: true,
						note: true,
						changedAt: true,
					},
				},
			},
		});
		if (!row) throw new NotFoundException("找不到出运安排");
		const { orders, items, history, ...header } = row;
		const actorIds = [...new Set(history.flatMap((row) => row.actorId ?? []))];
		const actors = actorIds.length
			? await this.db.user.findMany({
					where: { id: { in: actorIds } },
					select: identity,
				})
			: [];
		const actorMap = new Map(actors.map((actor) => [actor.id, actor]));
		const orderNumbers = new Map(
			orders.map((order) => [
				order.orderId,
				order.order.legacyNumber ?? order.order.orderNumber,
			]),
		);
		return {
			...presentShipment(header),
			orders: Array.from(orderNumbers, ([id, orderNumber]) => ({
				id,
				orderNumber,
			})),
			items: items.map((item) => ({
				...item,
				orderNumber: orderNumbers.get(item.orderId) ?? "",
				quantity: item.quantity.toFixed(),
				unitsPerCarton: item.unitsPerCarton?.toFixed() ?? null,
				netWeight: item.netWeight?.toFixed() ?? null,
				grossWeight: item.grossWeight?.toFixed() ?? null,
				volume: item.volume?.toFixed() ?? null,
			})),
			history: history.map(({ actorId, changedAt, ...entry }) => ({
				...entry,
				changedAt: changedAt.toISOString(),
				actor: actorId ? (actorMap.get(actorId) ?? null) : null,
			})),
			allowedActions: shipmentActions(
				row,
				shipmentPermission(access, "update", row.ownerId),
			),
		};
	}

	async options(userId: string, input: z.infer<typeof shipmentOptionsInput>) {
		const access = await AccessService.effective(this.db, userId);
		if (!shipmentPermission(access, "read"))
			throw new ForbiddenException("没有查看出运安排的权限");
		const create = canCreate(access);
		if (!create && !input.shipmentId)
			return {
				items: [],
				logisticsCompanies: [],
				hasMoreItems: false,
				canCreate: false,
			};
		const [scope, logisticsCompanies] = await Promise.all([
			shipmentSalesWhere(this.db, access),
			grantScopes(access.grants, "logistics", "read").includes("all")
				? this.db.logisticsCompany.findMany({
						where: {
							active: true,
							deletedAt: null,
							OR: [{ legacySource: null }, { legacySource: "FUMENG" }],
							AND: input.logisticsQuery
								? [
										{
											OR: [
												{ name: shipSearch(input.logisticsQuery) },
												{ code: shipSearch(input.logisticsQuery) },
												{ legacyNumber: shipSearch(input.logisticsQuery) },
											],
										},
									]
								: [],
						},
						orderBy: [{ name: "asc" }, { id: "asc" }],
						select: logisticsIdentity,
						take: 50,
					})
				: [],
		]);
		const draft = input.shipmentId
			? await this.db.shipment.findFirst({
					where: {
						AND: [
							{ id: input.shipmentId },
							await shipmentReadScope(this.db, access),
						],
					},
					select: stateFields,
				})
			: null;
		if (
			input.shipmentId &&
			(!draft ||
				!shipmentActions(
					draft,
					shipmentPermission(access, "update", draft.ownerId),
				).includes("edit"))
		)
			throw new NotFoundException("找不到可编辑的出运草稿");
		const query = shipSearch(input.q ?? "");
		const where = {
			orderId: input.orderId,
			order: { is: { AND: [scope, approvedShipmentOrder] } },
			quantity: { gt: 0 },
			OR: input.q
				? [
						{ productName: query },
						{ description: query },
						{ sku: query },
						{ order: { orderNumber: query } },
						{ order: { company: { name: query } } },
					]
				: undefined,
		} satisfies Prisma.SalesOrderItemWhereInput;
		const offset = (input.page - 1) * input.pageSize;
		const result: Array<ReturnType<typeof optionLine>> = [];
		let found = 0;
		let cursor: string | undefined;
		while (result.length <= input.pageSize) {
			const block = await this.db.salesOrderItem.findMany({
				where,
				select: salesLineFields,
				orderBy: { id: "asc" },
				...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
				take: 100,
			});
			if (!block.length) break;
			const reserved = await reservedQuantities(
				this.db,
				block.map((item) => item.id),
				draft?.id,
			);
			for (const item of block) {
				const remaining = remainingShipmentQuantity(
					item.quantity,
					reserved.get(item.id),
				);
				if (remaining.lte(0)) continue;
				if (found++ < offset) continue;
				result.push(optionLine(item, remaining));
				if (result.length > input.pageSize) break;
			}
			if (block.length < 100) break;
			cursor = block.at(-1)?.id;
		}
		return {
			items: result.slice(0, input.pageSize),
			hasMoreItems: result.length > input.pageSize,
			logisticsCompanies: logisticsCompanies.map((row) => ({
				...row,
				code: row.legacyNumber ?? row.code,
			})),
			canCreate: create,
		};
	}

	async documentSource(tx: Tx, userId: string, id: string) {
		const access = await AccessService.effective(tx, userId);
		const scope = await shipmentReadScope(tx, access);
		const row = await tx.shipment.findFirst({
			where: {
				AND: [
					scope,
					{
						id,
						legacySource: null,
						status: { not: "CANCELLED" },
						orders: { every: { order: { is: approvedShipmentOrder } } },
					},
				],
			},
			include: {
				company: { select: identity },
				logisticsCompany: { select: logisticsIdentity },
				orders: { include: { order: true }, orderBy: { orderId: "asc" } },
				items: { orderBy: { lineNo: "asc" } },
			},
		});
		if (!row) throw new NotFoundException("找不到可生成单证的出运安排");
		return row;
	}

	save(userId: string, input: SaveInput) {
		return this.write(async (tx) => {
			const access = await AccessService.effective(tx, userId);
			if (!shipmentPermission(access, "read"))
				throw new ForbiddenException("没有查看出运安排的权限");
			const draft = input.id
				? await this.mutateRow(tx, access, input.id, input.version, "edit")
				: null;
			if (!draft && !canCreate(access))
				throw new ForbiddenException("没有新建出运安排的权限");
			const { companyId, items, orderIds } = await this.verifyLines(
				tx,
				access,
				input.items,
				draft?.id,
			);
			if (input.logisticsCompanyId) {
				if (!grantScopes(access.grants, "logistics", "read").includes("all"))
					throw new ForbiddenException("没有选择物流公司的权限");
				const logistics = await tx.logisticsCompany.findFirst({
					where: {
						id: input.logisticsCompanyId,
						deletedAt: null,
						active: true,
					},
					select: { id: true },
				});
				if (!logistics) throw new ConflictException("物流公司不可用");
			}
			const data = { companyId, ...shipmentHeaderData(input) };
			const row = draft
				? await this.replaceDraft(tx, draft, data)
				: await tx.shipment.create({
						data: {
							...data,
							shipmentNumber: await reserveShipmentNumber(
								tx,
								input.shipmentDate,
							),
							ownerId: userId,
							history: { create: { toStatus: "DRAFT", actorId: userId } },
						},
						select: stateFields,
					});
			await tx.shipmentOrder.createMany({
				data: orderIds.map((orderId) => ({
					shipmentId: row.id,
					companyId,
					orderId,
				})),
			});
			await tx.shipmentItem.createMany({
				data: items.map((item) => ({ ...item, shipmentId: row.id })),
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					targetId: row.id,
					action: draft ? "shipment.update" : "shipment.create",
					before: draft
						? { version: draft.version, status: draft.status }
						: undefined,
					after: {
						version: row.version,
						status: row.status,
						itemCount: items.length,
					},
				},
			});
			return { id: row.id, version: row.version, status: row.status };
		});
	}

	transition(userId: string, input: z.infer<typeof shipmentTransitionInput>) {
		return this.write(async (tx) => {
			const access = await AccessService.effective(tx, userId);
			const row = await this.mutateRow(
				tx,
				access,
				input.id,
				input.version,
				input.action,
			);
			if (input.action === "confirm" || input.action === "ship") {
				const [total, approved] = await Promise.all([
					tx.shipmentOrder.count({ where: { shipmentId: row.id } }),
					tx.shipmentOrder.count({
						where: { shipmentId: row.id, order: { is: approvedShipmentOrder } },
					}),
				]);
				if (!total || total !== approved)
					throw new ConflictException("关联销售订单须审批通过且仍可办理");
			}
			const status = shipmentTarget[input.action];
			const now = new Date();
			const updated = await tx.shipment.update({
				where: {
					id: row.id,
					version: row.version,
					status: row.status,
					legacySource: null,
				},
				data: {
					status,
					version: { increment: 1 },
					actualShippedAt: status === "SHIPPED" ? now : undefined,
					deliveredAt: status === "DELIVERED" ? now : undefined,
					history: {
						create: {
							fromStatus: row.status,
							toStatus: status,
							actorId: userId,
							note: shipText(input.note),
						},
					},
				},
				select: stateFields,
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					targetId: row.id,
					action: `shipment.${input.action}`,
					before: { status: row.status, version: row.version },
					after: { status, version: updated.version },
				},
			});
			return { id: updated.id, status, version: updated.version };
		});
	}

	private async mutateRow(
		tx: Tx,
		access: ShipmentAccess,
		id: string,
		version: number | undefined,
		action: "edit" | z.infer<typeof shipmentTransitionInput>["action"],
	) {
		const scope = await shipmentReadScope(tx, access);
		const row = await tx.shipment.findFirst({
			where: { AND: [{ id }, scope] },
			select: stateFields,
		});
		if (!row) throw new NotFoundException("找不到出运安排");
		if (!shipmentPermission(access, "update", row.ownerId))
			throw new ForbiddenException("没有修改此出运安排的权限");
		if (row.version !== version)
			throw new ConflictException("出运安排已更新，请刷新后重试");
		if (!shipmentActions(row, true).includes(action))
			throw new ConflictException("当前状态无法执行此操作");
		return row;
	}

	private async verifyLines(
		tx: Tx,
		access: ShipmentAccess,
		input: SaveInput["items"],
		exclude?: string,
	) {
		const ids = input.map((line) => line.salesOrderItemId).sort();
		const salesWhere = await shipmentSalesWhere(tx, access);
		const lines = await tx.salesOrderItem.findMany({
			where: {
				id: { in: ids },
				order: { is: { AND: [salesWhere, approvedShipmentOrder] } },
			},
			select: salesLineFields,
		});
		if (lines.length !== ids.length)
			throw new ConflictException(
				"所选明细须属于有权查看且已审批通过的现行销售订单",
			);
		const companies = new Set(lines.map((line) => line.order.companyId));
		const [companyId] = companies;
		if (!companyId || companies.size !== 1)
			throw new BadRequestException("同一出运安排中的订单须属于同一客户");
		await tx.$queryRaw`SELECT id FROM "salesOrderItem" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
		const orderIds = [...new Set(lines.map((line) => line.orderId))];
		const prior = await reservedQuantities(tx, ids, exclude);
		const byId = new Map(lines.map((line) => [line.id, line]));
		const items = input.map((item, i) => {
			const sale = byId.get(item.salesOrderItemId);
			if (!sale) throw new ConflictException("关联销售明细已变更");
			const quantity = new Prisma.Decimal(item.quantity);
			if (
				quantity.gt(
					remainingShipmentQuantity(sale.quantity, prior.get(sale.id)),
				)
			)
				throw new ConflictException(
					`销售订单 ${sale.order.orderNumber} 的待出运数量不足`,
				);
			const netWeight = item.netWeight
				? new Prisma.Decimal(item.netWeight)
				: null;
			const grossWeight = item.grossWeight
				? new Prisma.Decimal(item.grossWeight)
				: null;
			if (netWeight && grossWeight?.lt(netWeight))
				throw new BadRequestException("毛重不能小于净重");
			return {
				lineNo: i + 1,
				orderId: sale.orderId,
				salesOrderItemId: sale.id,
				quantity,
				productName: sale.productName ?? sale.description,
				specification: sale.specification,
				unit: sale.unit,
				cartonCount: item.cartonCount ?? null,
				unitsPerCarton: item.unitsPerCarton ?? null,
				netWeight,
				grossWeight,
				volume: item.volume ?? null,
				hsCode: shipText(item.hsCode),
				notes: shipText(item.notes),
			};
		});
		return { companyId, orderIds, items };
	}

	private async replaceDraft(
		tx: Tx,
		row: Prisma.ShipmentGetPayload<{ select: typeof stateFields }>,
		data: ReturnType<typeof shipmentHeaderData> & { companyId: string },
	) {
		await tx.shipmentItem.deleteMany({ where: { shipmentId: row.id } });
		await tx.shipmentOrder.deleteMany({ where: { shipmentId: row.id } });
		return tx.shipment.update({
			where: {
				id: row.id,
				version: row.version,
				status: "DRAFT",
				legacySource: null,
			},
			data: { ...data, version: { increment: 1 } },
			select: stateFields,
		});
	}

	private write<T>(operation: (tx: Tx) => Promise<T>) {
		return withAccess(null, async () => {
			for (let attempt = 0; ; attempt++) {
				try {
					return await this.db.$transaction(operation, {
						isolationLevel: "Serializable",
					});
				} catch (error) {
					if (!shipmentWriteConflict(error, attempt)) throw error;
					await new Promise<void>((resolve) =>
						setTimeout(resolve, 12 * (attempt + 1)),
					);
				}
			}
		});
	}
}

function shipmentHeaderData(input: SaveInput) {
	return {
		shipmentDate: new Date(input.shipmentDate),
		shipmentType: input.shipmentType,
		logisticsCompanyId: input.logisticsCompanyId ?? null,
		etd: shipDate(input.etd),
		eta: shipDate(input.eta),
		portOfLoading: shipText(input.portOfLoading),
		portOfDischarge: shipText(input.portOfDischarge),
		trackingNo: shipText(input.trackingNo),
		containerNo: shipText(input.containerNo),
		bookingNo: shipText(input.bookingNo),
		vessel: shipText(input.vessel),
		voyage: shipText(input.voyage),
		carrier: shipText(input.carrier),
		billOfLadingNo: shipText(input.billOfLadingNo),
		customsDeclarationNo: shipText(input.customsDeclarationNo),
		notes: shipText(input.notes),
	};
}

function optionLine(line: SalesLine, remaining: Prisma.Decimal) {
	return {
		id: line.id,
		orderId: line.orderId,
		orderNumber: line.order.orderNumber,
		companyId: line.order.companyId,
		companyName: line.order.company.name,
		productName: line.productName ?? line.description,
		specification: line.specification,
		unit: line.unit,
		orderedQuantity: line.quantity.toFixed(),
		remainingQuantity: remaining.toFixed(),
	};
}
