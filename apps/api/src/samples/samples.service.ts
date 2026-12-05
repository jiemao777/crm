import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { customerDocumentStorageRoot } from "../companies/customer-document-storage";
import { InjectDatabase } from "../database/database.constants";
import { requireSampleCompany, sampleCustomerReadScope } from "./sample-access";
import type {
	createSample,
	SampleRevisionInput,
	sampleDelivery,
	sampleFeedback,
	sampleList,
	sampleShipment,
	sampleVersion,
} from "./samples.contracts";

const pageSize = 25;
const listSelect = {
	id: true,
	companyId: true,
	company: { select: { name: true } },
	product: true,
	variant: true,
	quantity: true,
	kind: true,
	status: true,
	archivedAt: true,
	trackingNo: true,
	updatedAt: true,
} satisfies Prisma.SampleSelect;
const revisionRelations = {
	items: { orderBy: { lineNo: "asc" } },
	documents: {
		where: { document: { deletedAt: null, status: "READY" } },
		select: { document: { select: { id: true, name: true } } },
	},
} satisfies Prisma.SampleRevisionInclude;

function content(input: SampleRevisionInput) {
	return {
		product: input.product,
		quantity: input.quantity,
		variant: input.variant || null,
		requirements: input.requirements || null,
		notes: input.notes || null,
		shipTo: input.shipTo || null,
	};
}

function date(value: string) {
	return new Date(`${value}T00:00:00.000Z`);
}

@Injectable()
export class SamplesService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(userId: string, input: z.infer<typeof sampleList>) {
		const scope = await sampleCustomerReadScope(this.db, userId);
		const search = { contains: input.q, mode: "insensitive" as const };
		const where: Prisma.SampleWhereInput = {
			companyId: input.companyId,
			company: { is: scope },
			archivedAt: input.archived ? { not: null } : null,
			status: input.status,
			...(input.q && {
				OR: [
					{ company: { name: search } },
					{
						revisions: {
							some: {
								OR: [
									{ product: search },
									{ variant: search },
									{ trackingNo: search },
									{
										items: {
											some: {
												OR: [
													{ productName: search },
													{ specification: search },
												],
											},
										},
									},
								],
							},
						},
					},
				],
			}),
		};
		return withAccess(null, async () => {
			const [rows, total] = await Promise.all([
				this.db.sample.findMany({
					where,
					select: listSelect,
					orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
					skip: (input.page - 1) * pageSize,
					take: pageSize,
				}),
				this.db.sample.count({ where }),
			]);
			return { rows, total, pageSize };
		});
	}

	async detail(userId: string, id: string) {
		const scope = await sampleCustomerReadScope(this.db, userId);
		return withAccess(null, async () => {
			const sample = await this.db.sample.findFirst({
				where: { id, company: { is: scope } },
				select: {
					...listSelect,
					rowVersion: true,
					dealId: true,
					company: { select: { name: true, poolState: true } },
					revisions: {
						orderBy: { version: "desc" },
						include: revisionRelations,
					},
				},
			});
			if (!sample) throw new NotFoundException("找不到样品单");
			const editable =
				!sample.archivedAt && (await this.canEdit(userId, sample.companyId));
			return {
				...sample,
				editable,
				revisions: sample.revisions.map((row) => ({
					...row,
					items: row.items.map((item) => ({
						...item,
						quantity: item.quantity.toString(),
						unitPrice: item.unitPrice?.toString() ?? null,
					})),
				})),
			};
		});
	}

	async confirmed(userId: string, companyId: string) {
		const scope = await sampleCustomerReadScope(this.db, userId);
		return withAccess(null, () =>
			this.db.sampleRevision.findMany({
				where: {
					status: "APPROVED",
					sample: {
						companyId,
						archivedAt: null,
						company: { AND: [scope, { poolState: "PRIVATE" }] },
					},
				},
				orderBy: [
					{ confirmedAt: { sort: "desc", nulls: "last" } },
					{ createdAt: "desc" },
					{ id: "asc" },
				],
				select: {
					id: true,
					sampleId: true,
					product: true,
					version: true,
					confirmedAt: true,
				},
				take: 200,
			}),
		);
	}

	async customerOptions(
		userId: string,
		companyId: string | undefined,
		query: string | undefined,
	) {
		const where = await this.editableCompanies(this.db, userId);
		return withAccess(null, () =>
			this.db.company.findMany({
				where: {
					AND: [
						where,
						{
							id: companyId,
							name: query
								? { contains: query, mode: "insensitive" }
								: undefined,
						},
					],
				},
				select: { id: true, name: true },
				orderBy: [{ name: "asc" }, { id: "asc" }],
				take: 30,
			}),
		);
	}

	async documentOptions(userId: string, companyId: string) {
		if (!(await this.canEdit(userId, companyId)))
			return { rows: [], uploadAvailable: false };
		const rows = await withAccess(null, () =>
			this.db.customerDocument.findMany({
				where: { companyId, status: "READY", deletedAt: null },
				select: { id: true, name: true },
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				take: 100,
			}),
		);
		return { rows, uploadAvailable: Boolean(customerDocumentStorageRoot()) };
	}

	async create(userId: string, input: z.infer<typeof createSample>) {
		return this.write(async (tx) => {
			await requireSampleCompany(tx as Db, userId, input.companyId);
			const { requirements, ...head } = content(input.revision);
			const sample = await tx.sample.create({
				data: {
					...head,
					companyId: input.companyId,
					kind: input.kind,
					revisions: { create: { ...head, requirements, version: 1 } },
				},
				select: { id: true, revisions: { select: { id: true } } },
			});
			const revision = sample.revisions[0];
			if (!revision) throw new ConflictException("样品轮次未创建");
			await this.replaceContent(
				tx,
				sample.id,
				revision.id,
				input.companyId,
				input.revision,
			);
			return { id: sample.id };
		});
	}

	updateRevision(
		userId: string,
		input: z.infer<typeof sampleVersion> & { revision: SampleRevisionInput },
	) {
		return this.withCurrent(userId, input, async (tx, sample) => {
			if (
				!["REQUESTED", "PREPARING"].includes(sample.revision.status) ||
				sample.revision.shippedAt
			)
				throw new ConflictException("该轮规格已锁定，请新增一轮打样");
			const { requirements, ...head } = content(input.revision);
			await tx.sampleRevision.update({
				where: { id: sample.revision.id },
				data: { ...head, requirements },
			});
			await this.replaceContent(
				tx,
				sample.id,
				sample.revision.id,
				sample.companyId,
				input.revision,
			);
			return head;
		});
	}

	newRevision(userId: string, input: z.infer<typeof sampleVersion>) {
		return this.withCurrent(userId, input, async (tx, sample) => {
			const {
				product,
				quantity,
				variant,
				requirements,
				notes,
				shipTo,
				version,
				items,
				id,
			} = sample.revision;
			const revision = await tx.sampleRevision.create({
				data: {
					sampleId: sample.id,
					version: version + 1,
					product,
					quantity,
					variant,
					requirements,
					notes,
					shipTo,
					status: "PREPARING",
				},
				select: { id: true },
			});
			if (items.length)
				await tx.sampleItem.createMany({
					data: items.map(
						({
							id: _id,
							createdAt: _created,
							updatedAt: _updated,
							...line
						}) => ({ ...line, revisionId: revision.id }),
					),
				});
			const attachments = await tx.sampleRevisionDocument.findMany({
				where: {
					revisionId: id,
					document: {
						deletedAt: null,
						status: "READY",
						companyId: sample.companyId,
					},
				},
			});
			if (attachments.length)
				await tx.sampleRevisionDocument.createMany({
					data: attachments.map(({ documentId }) => ({
						revisionId: revision.id,
						documentId,
					})),
				});
			return {
				status: "PREPARING",
				shippedAt: null,
				deliveredAt: null,
				courier: null,
				trackingNo: null,
				customerFeedback: null,
				feedbackDate: null,
			};
		});
	}

	shipment(userId: string, input: z.infer<typeof sampleShipment>) {
		return this.withCurrent(userId, input, async (tx, sample) => {
			if (
				!["REQUESTED", "PREPARING", "SHIPPED"].includes(sample.revision.status)
			)
				throw new ConflictException("当前样品状态不可登记寄出");
			await this.requireCurrentDocuments(tx, sample.revision.id);
			const data = {
				shipTo: input.shipTo,
				courier: input.courier,
				trackingNo: input.trackingNo,
				shippedAt: date(input.shippedAt),
				status: "SHIPPED" as const,
			};
			await tx.sampleRevision.update({
				where: { id: sample.revision.id },
				data,
			});
			return data;
		});
	}

	delivery(userId: string, input: z.infer<typeof sampleDelivery>) {
		return this.withCurrent(userId, input, async (tx, sample) => {
			if (!["SHIPPED", "DELIVERED"].includes(sample.revision.status))
				throw new ConflictException("请先登记寄出");
			const deliveredAt = date(input.deliveredAt);
			if (sample.revision.shippedAt && deliveredAt < sample.revision.shippedAt)
				throw new BadRequestException("签收日期不能早于寄出日期");
			const data = { deliveredAt, status: "DELIVERED" as const };
			await tx.sampleRevision.update({
				where: { id: sample.revision.id },
				data,
			});
			return data;
		});
	}

	feedback(userId: string, input: z.infer<typeof sampleFeedback>) {
		return this.withCurrent(userId, input, async (tx, sample) => {
			if (
				sample.revision.status === "APPROVED" &&
				input.decision !== "RECORDED"
			)
				throw new ConflictException("该轮已确认，新规格请新增一轮");
			if (input.decision === "APPROVED")
				await this.requireCurrentDocuments(tx, sample.revision.id);
			const data = {
				customerFeedback: input.feedback,
				feedbackDate: date(input.feedbackDate),
				...(input.decision !== "RECORDED" && { status: input.decision }),
			};
			await tx.sampleRevision.update({
				where: { id: sample.revision.id },
				data: {
					...data,
					...(input.decision === "APPROVED" && {
						confirmedAt: new Date(),
						confirmedById: userId,
					}),
				},
			});
			return data;
		});
	}

	archive(userId: string, input: z.infer<typeof sampleVersion>) {
		return this.withCurrent(userId, input, async () => ({
			archivedAt: new Date(),
		}));
	}

	private async requireCurrentDocuments(
		tx: Prisma.TransactionClient,
		revisionId: string,
	) {
		const invalid = await tx.sampleRevisionDocument.count({
			where: {
				revisionId,
				document: {
					OR: [{ deletedAt: { not: null } }, { status: { not: "READY" } }],
				},
			},
		});
		if (invalid) throw new ConflictException("本轮附件已变更，请检查后再提交");
	}

	private async replaceContent(
		tx: Prisma.TransactionClient,
		sampleId: string,
		revisionId: string,
		companyId: string,
		input: SampleRevisionInput,
	) {
		const documentIds = [...new Set(input.documentIds ?? [])];
		if (
			documentIds.length &&
			(await tx.customerDocument.count({
				where: {
					id: { in: documentIds },
					companyId,
					status: "READY",
					deletedAt: null,
				},
			})) !== documentIds.length
		)
			throw new BadRequestException("请选择当前客户的有效附件");
		const itemRows = input.items ?? [];
		const productIds = [
			...new Set(
				itemRows.flatMap(({ productId }) => (productId ? [productId] : [])),
			),
		];
		if (
			productIds.length &&
			(await tx.productCatalogEntry.count({
				where: { id: { in: productIds } },
			})) !== productIds.length
		)
			throw new BadRequestException("关联产品不存在");
		await tx.sampleItem.deleteMany({ where: { revisionId } });
		await tx.sampleRevisionDocument.deleteMany({ where: { revisionId } });
		if (itemRows.length)
			await tx.sampleItem.createMany({
				data: itemRows.map((item, index) => ({
					...item,
					sampleId,
					revisionId,
					lineNo: index + 1,
				})),
			});
		if (documentIds.length)
			await tx.sampleRevisionDocument.createMany({
				data: documentIds.map((documentId) => ({ revisionId, documentId })),
			});
	}

	private async editableCompanies(
		db: Db,
		userId: string,
	): Promise<Prisma.CompanyWhereInput> {
		const access = new AccessService(db);
		const effective = await access.effective(userId);
		const active: Prisma.CompanyWhereInput = {
			poolState: "PRIVATE",
			fumengLegacyId: null,
			recycleEntry: { is: null },
		};
		if (!effective.enabled)
			return ["owner", "admin"].includes(effective.systemRole)
				? active
				: { ...active, ownerId: userId };
		if (!grantScopes(effective.grants, "company", "update").length)
			return { id: { in: [] } };
		const [read, write] = await Promise.all([
			access.scope(userId, "company"),
			access.scope(userId, "company", "update"),
		]);
		return { AND: [active, read, write] };
	}

	private async canEdit(userId: string, companyId: string) {
		return withAccess(null, async () =>
			Boolean(
				await this.db.company.findFirst({
					where: {
						id: companyId,
						AND: [await this.editableCompanies(this.db, userId)],
					},
					select: { id: true },
				}),
			),
		);
	}

	private withCurrent(
		userId: string,
		input: z.infer<typeof sampleVersion>,
		update: (
			tx: Prisma.TransactionClient,
			sample: {
				id: string;
				companyId: string;
				revision: Prisma.SampleRevisionGetPayload<{ include: { items: true } }>;
			},
		) => Promise<Prisma.SampleUncheckedUpdateInput>,
	) {
		return this.write(async (tx) => {
			const sample = await tx.sample.findUnique({
				where: { id: input.id },
				select: {
					id: true,
					companyId: true,
					archivedAt: true,
					revisions: {
						orderBy: { version: "desc" },
						take: 1,
						include: { items: true },
					},
				},
			});
			if (!sample) throw new NotFoundException("找不到样品单");
			await requireSampleCompany(tx as Db, userId, sample.companyId);
			const revision = sample.revisions[0];
			if (sample.archivedAt || !revision)
				throw new ConflictException("样品单不可编辑");
			const lock = await tx.sample.updateMany({
				where: {
					id: sample.id,
					rowVersion: input.expectedVersion,
					archivedAt: null,
				},
				data: { rowVersion: { increment: 1 } },
			});
			if (!lock.count) throw new ConflictException("样品已修改，请刷新");
			await tx.sample.update({
				where: { id: sample.id },
				data: await update(tx, { ...sample, revision }),
			});
			return { id: sample.id, rowVersion: input.expectedVersion + 1 };
		});
	}

	private async write<T>(
		operation: (tx: Prisma.TransactionClient) => Promise<T>,
	) {
		try {
			return await withAccess(null, () =>
				this.db.$transaction(operation, { isolationLevel: "Serializable" }),
			);
		} catch (error) {
			if (isTransactionWriteConflict(error))
				throw new ConflictException("样品或客户资料已修改，请刷新");
			throw error;
		}
	}
}
