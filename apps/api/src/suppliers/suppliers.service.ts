import { type Db, Prisma } from "@crm/db";
import {
	type AccessAction,
	type AccessResource,
	grantScopes,
} from "@crm/db/access-policy";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { csvRows } from "../crm/csv";
import { InjectDatabase } from "../database/database.constants";
import { maskBankNumber } from "../deals/order-fund-account";
import {
	canEditPartner,
	proposePartnerChange,
} from "../partner-reviews/partner-review";
import {
	allocatePartnerCode,
	applyInitialPartnerFields,
} from "../partner-reviews/partner-create";
import { partnerPolicy } from "../partner-reviews/partner-policy";
import { authorizeProduct } from "../products/product-access";
import { countsByKey, paginate, resolveOrderBy } from "../trpc/list-input";
import {
	presentSupplierCreator,
	supplierCreateData,
	supplierCreatorLabel,
} from "./supplier-presenter";
import type {
	supplierBankInput,
	supplierChildDeleteInput,
	supplierContactInput,
	supplierDeleteInput,
	supplierListInput,
	supplierQuoteInput,
	supplierQuoteListInput,
	supplierSaveInput,
} from "./suppliers.contracts";

type Tx = Prisma.TransactionClient;
type ListInput = z.infer<typeof supplierListInput>;
type Grants = Awaited<ReturnType<typeof AccessService.effective>>["grants"];

const supplierListFields = {
	id: true,
	code: true,
	name: true,
	shortName: true,
	countryCode: true,
	status: true,
	email: true,
	phone: true,
	legacySource: true,
	updatedAt: true,
	createdById: true,
	createdByName: true,
	legacyCreatorName: true,
	createdBy: { select: { name: true, email: true } },
} satisfies Prisma.SupplierSelect;

const supplierDetailFields = {
	...supplierListFields,
	advantages: true,
	businessCategory: true,
	salespersonId: true,
	salesperson: { select: { name: true } },
	legalName: true,
	province: true,
	city: true,
	address: true,
	website: true,
	whatsapp: true,
	defaultCurrency: true,
	paymentTerms: true,
	paymentNetDays: true,
	incoterm: true,
	productScope: true,
	notes: true,
	version: true,
} satisfies Prisma.SupplierSelect;

const supplierContactFields = {
	id: true,
	name: true,
	position: true,
	department: true,
	email: true,
	phone: true,
	mobile: true,
	wechat: true,
	whatsapp: true,
	fax: true,
	isPrimary: true,
	notes: true,
	version: true,
	legacySource: true,
} satisfies Prisma.SupplierContactSelect;

const bankFields = {
	id: true,
	bankName: true,
	bankNameEn: true,
	bankAddress: true,
	bankPhone: true,
	holder: true,
	swiftCode: true,
	number: true,
	isDefault: true,
	notes: true,
	version: true,
	legacySource: true,
} satisfies Prisma.SupplierBankAccountSelect;

const documentFields = {
	id: true,
	title: true,
	name: true,
	documentType: true,
	mimeType: true,
	byteSize: true,
	legacySource: true,
} satisfies Prisma.SupplierDocumentSelect;

const priceFields = {
	id: true,
	currency: true,
	unitPrice: true,
	priceUnit: true,
	moq: true,
	incoterm: true,
	quoteDate: true,
	validUntil: true,
	notes: true,
	legacySource: true,
} satisfies Prisma.SupplierProductPriceSelect;

const priceOrder = [
	{ quoteDate: "desc" },
	{ createdAt: "desc" },
	{ id: "desc" },
] satisfies Prisma.SupplierProductPriceOrderByWithRelationInput[];

type Price = Prisma.SupplierProductPriceGetPayload<{
	select: typeof priceFields;
}>;

const statuses: Record<string, string> = {
	lead: "线索",
	intent: "洽谈中",
	deal: "已合作",
	archived: "已归档",
};

function presentPrice(price: Price) {
	return {
		...price,
		unitPrice: price.unitPrice.toString(),
		moq: price.moq?.toString() ?? null,
		quoteDate: price.quoteDate.toISOString().slice(0, 10),
		validUntil: price.validUntil?.toISOString().slice(0, 10) ?? null,
	};
}

function has(grants: Grants, resource: AccessResource, action: AccessAction) {
	return grantScopes(grants, resource, action).includes("all");
}

async function authorize(
	db: Tx,
	userId: string,
	resource: AccessResource,
	action: AccessAction,
) {
	const { grants } = await AccessService.effective(db, userId);
	if (!has(grants, resource, action))
		throw new ForbiddenException("没有执行此供应商操作的权限");
	return grants;
}

function supplierWhere(input: ListInput): Prisma.SupplierWhereInput {
	const { q, source, status } = input;
	return {
		status,
		legacySource:
			source === "all" ? undefined : source === "current" ? null : "FUMENG",
		OR: q
			? (
					["name", "code", "shortName", "legalName", "email", "phone"] as const
				).map((key) => ({
					[key]: { contains: q, mode: "insensitive" },
				}))
			: undefined,
	};
}

function supplierOrder(input: ListInput) {
	return resolveOrderBy<Prisma.SupplierOrderByWithRelationInput[]>(
		input,
		{
			name: (dir) => [{ name: dir }, { id: "asc" }],
			code: (dir) => [{ normalizedCode: dir }, { id: "asc" }],
			updatedAt: (dir) => [{ updatedAt: dir }, { id: "asc" }],
		},
		[{ updatedAt: "desc" }, { id: "asc" }],
	);
}

async function supplierIdentity(db: Tx, id: string) {
	const supplier = await db.supplier.findUnique({
		where: { id },
		select: { id: true, createdById: true, legacySource: true, version: true },
	});
	if (!supplier) throw new NotFoundException("供应商不存在");
	return supplier;
}

function requireCurrent(row: { legacySource: string | null }, entity = "记录") {
	if (row.legacySource) throw new ForbiddenException(`孚盟历史${entity}为只读`);
}

async function audit(
	tx: Tx,
	actorId: string,
	targetId: string,
	action: string,
	version: number,
) {
	await tx.accessAudit.create({
		data: {
			actorId,
			targetId,
			action: `supplier.${action}`,
			after: { version },
		},
	});
}

@Injectable()
export class SuppliersService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(userId: string, input: ListInput) {
		const grants = await authorize(this.db, userId, "supplier", "read");
		const canReadDocuments = has(grants, "supplier_document", "read");
		const where = supplierWhere(input);
		const [rows, total, statuses, sources] = await Promise.all([
			this.db.supplier.findMany({
				where,
				orderBy: supplierOrder(input),
				...paginate(input),
				select: {
					...supplierListFields,
					_count: canReadDocuments && { select: { documents: true } },
				},
			}),
			this.db.supplier.count({ where }),
			this.db.supplier.groupBy({
				by: ["status"],
				where: { ...where, status: undefined },
				_count: { _all: true },
			}),
			this.db.supplier.groupBy({
				by: ["legacySource"],
				where: { ...where, legacySource: undefined },
				_count: { _all: true },
			}),
		]);
		return {
			rows: rows.map(
				({ _count, createdBy, createdByName, legacyCreatorName, ...row }) => ({
					...row,
					creator: presentSupplierCreator({
						createdBy,
						createdByName,
						legacyCreatorName,
					}),
					documentCount: canReadDocuments ? _count.documents : null,
				}),
			),
			total,
			facetCounts: {
				status: countsByKey(statuses, "status"),
				source: countsByKey(sources, "legacySource", "current"),
			},
		};
	}

	async export(userId: string, input: ListInput) {
		const grants = await authorize(this.db, userId, "supplier", "read");
		if (!has(grants, "supplier", "export"))
			throw new ForbiddenException("没有导出供应商的权限");
		const rows = await this.db.supplier.findMany({
			where: supplierWhere(input),
			orderBy: supplierOrder(input),
			select: supplierListFields,
		});
		return csvRows([
			[
				"供应商编号",
				"供应商名称",
				"录入人",
				"简称",
				"国家或地区",
				"状态",
				"邮箱",
				"电话",
				"数据来源",
			],
			...rows.map((row) => [
				row.code,
				row.name,
				supplierCreatorLabel(
					presentSupplierCreator({
						createdBy: row.createdBy,
						createdByName: row.createdByName,
						legacyCreatorName: row.legacyCreatorName,
					}),
				),
				row.shortName ?? "",
				row.countryCode ?? "",
				statuses[row.status] ?? row.status,
				row.email ?? "",
				row.phone ?? "",
				row.legacySource ? "孚盟历史" : "当前业务",
			]),
		]);
	}

	async detail(userId: string, id: string) {
		const grants = await authorize(this.db, userId, "supplier", "read");
		const row = await this.db.supplier.findUnique({
			where: { id },
			select: supplierDetailFields,
		});
		if (!row) throw new NotFoundException("供应商不存在");
		const { createdBy, createdByName, legacyCreatorName, ...supplier } = row;
		const policy = await partnerPolicy(this.db);
		const editable = await canEditPartner(
			this.db,
			"supplier",
			row,
			userId,
			policy,
		);
		const bankAction = (action: AccessAction) =>
			editable &&
			(policy
				? has(grants, "supplier", "update")
				: has(grants, "supplier_bank_account", action));
		const [contacts, accounts, documents, products] = await Promise.all([
			has(grants, "supplier_contact", "read")
				? this.db.supplierContact.findMany({
						where: { supplierId: id, crmDeletedAt: null },
						select: supplierContactFields,
						orderBy: [{ isPrimary: "desc" }, { name: "asc" }, { id: "asc" }],
					})
				: [],
			this.db.supplierBankAccount.findMany({
				where: { supplierId: id, crmDeletedAt: null },
				select: bankFields,
				orderBy: [{ isDefault: "desc" }, { bankName: "asc" }, { id: "asc" }],
			}),
			has(grants, "supplier_document", "read")
				? this.db.supplierDocument.findMany({
						where: { supplierId: id },
						select: documentFields,
						orderBy: [{ createdAt: "desc" }, { id: "asc" }],
					})
				: [],
			has(grants, "supplier_quote", "read")
				? this.db.supplierProduct.findMany({
						where: { supplierId: id },
						select: {
							id: true,
							supplierSku: true,
							supplierProductName: true,
							legacySource: true,
							product: { select: { name: true, code: true } },
							prices: { select: priceFields, orderBy: priceOrder, take: 1 },
						},
						orderBy: { id: "asc" },
					})
				: [],
		]);
		return {
			...supplier,
			creator: presentSupplierCreator({
				createdBy,
				createdByName,
				legacyCreatorName,
			}),
			canSubmitChanges: editable,
			reviewsEnabled: Boolean(policy),
			canAddQuote:
				!row.legacySource &&
				(!policy || (editable && policy.reviewerId !== userId)) &&
				has(grants, "supplier_quote", "create") &&
				has(grants, "product", "read"),
			canCreateBank: bankAction("create"),
			canUpdateBank: bankAction("update"),
			canDeleteBank: bankAction("delete"),
			canReadBankAccounts: true,
			canRevealBankNumber: true,
			contacts,
			accounts: accounts.map(({ number, ...row }) => ({
				...row,
				number: maskBankNumber(number),
			})),
			documents: documents.map(({ byteSize, ...row }) => ({
				...row,
				byteSize: byteSize.toString(),
			})),
			products: products.map(({ prices, ...row }) => ({
				...row,
				latest: prices[0] ? presentPrice(prices[0]) : null,
			})),
		};
	}

	async save(
		userId: string,
		input: z.infer<typeof supplierSaveInput>,
		reviewTx?: Tx,
	) {
		return this.write(
			async (tx) => {
				const {
					id,
					version,
					code: _code,
					requestId: _requestId,
					number,
					bankName,
					swiftCode,
					bankNotes,
					attachmentId,
					contactName,
					contactPhone,
					contactMobile,
					contactWechat,
					contactIsPrimary,
					...fields
				} = input;
				const grants = await authorize(
					tx,
					userId,
					"supplier",
					id ? "update" : "create",
				);
				const current = id
					? await tx.supplier.findUniqueOrThrow({
							where: { id },
							select: { code: true, normalizedCode: true, legacySource: true },
						})
					: null;
				if (current && !reviewTx) requireCurrent(current, "供应商");
				if (
					fields.salespersonId &&
					!(await tx.member.findFirst({
						where: {
							userId: fields.salespersonId,
							organizationId: WORKSPACE_ID,
						},
						select: { id: true },
					}))
				)
					throw new ConflictException("负责业务员已不在本工作区");
				const code =
					current?.code ?? (await allocatePartnerCode(tx, "supplier"));
				const data = {
					...fields,
					code,
					normalizedCode: current?.normalizedCode ?? code,
					status: id ? fields.status : "lead",
					paymentNetDays: fields.paymentNetDays ?? null,
				};
				const select = { id: true, version: true, name: true };
				const row = id
					? await tx.supplier.update({
							where: {
								id,
								version,
								legacySource: current?.legacySource ?? null,
							},
							data: { ...data, version: { increment: 1 } },
							select,
						})
					: await tx.supplier.create({
							data: supplierCreateData(userId, data),
							select,
						});
				if (!id) {
					await applyInitialPartnerFields(
						tx,
						userId,
						"supplier",
						row,
						{ number, bankName, swiftCode, bankNotes, attachmentId },
						grants,
						!!reviewTx,
					);
					if (contactName) {
						await tx.supplierContact.create({
							data: {
								supplierId: row.id,
								name: contactName,
								phone: contactPhone ?? null,
								mobile: contactMobile ?? null,
								wechat: contactWechat ?? null,
								isPrimary: contactIsPrimary ?? true,
							},
						});
					}
				}
				await audit(tx, userId, row.id, id ? "update" : "create", row.version);
				return row;
			},
			reviewTx,
			(tx) => proposePartnerChange(tx, userId, "supplier.save", input),
		);
	}

	async remove(
		userId: string,
		input: z.infer<typeof supplierDeleteInput>,
		reviewTx?: Tx,
	) {
		return this.write(
			async (tx) => {
				const { id, version } = input;
				await authorize(tx, userId, "supplier", "delete");
				requireCurrent(await supplierIdentity(tx, id), "供应商");
				await tx.supplier.delete({
					where: { id, version, legacySource: null },
					select: { id: true },
				});
				await audit(tx, userId, id, "delete", version);
				return { id };
			},
			reviewTx,
			(tx) => proposePartnerChange(tx, userId, "supplier.remove", input),
		);
	}

	async saveContact(
		userId: string,
		input: z.infer<typeof supplierContactInput>,
		reviewTx?: Tx,
	) {
		return this.write(
			async (tx) => {
				const { id, version, supplierId, ...fields } = input;
				const parent = await this.authorizeChildWrite(
					tx,
					userId,
					"supplier_contact",
					id ? "update" : "create",
					supplierId,
					!!reviewTx,
				);
				const select = { id: true, version: true };
				const row = id
					? await tx.supplierContact.update({
							where: {
								id,
								version,
								supplierId,
								crmDeletedAt: null,
								...(!parent.legacySource && { legacySource: null }),
							},
							data: { ...fields, version: { increment: 1 } },
							select,
						})
					: await tx.supplierContact.create({
							data: { ...fields, supplierId },
							select,
						});
				await audit(
					tx,
					userId,
					row.id,
					id ? "contact.update" : "contact.create",
					row.version,
				);
				return row;
			},
			reviewTx,
			(tx) => proposePartnerChange(tx, userId, "contact.save", input),
		);
	}

	async saveBank(
		userId: string,
		input: z.infer<typeof supplierBankInput>,
		reviewTx?: Tx,
	) {
		return this.write(
			async (tx) => {
				const { id, version, supplierId, number, ...fields } = input;
				const parent = await this.authorizeChildWrite(
					tx,
					userId,
					"supplier_bank_account",
					id ? "update" : "create",
					supplierId,
					!!reviewTx,
				);
				const select = { id: true, version: true };
				if (fields.isDefault)
					await tx.supplierBankAccount.updateMany({
						where: {
							supplierId,
							crmDeletedAt: null,
							isDefault: true,
							...(id && { id: { not: id } }),
						},
						data: { isDefault: false, version: { increment: 1 } },
					});
				const row = id
					? await tx.supplierBankAccount.update({
							where: {
								id,
								version,
								supplierId,
								crmDeletedAt: null,
								...(!parent.legacySource && { legacySource: null }),
							},
							data: {
								...fields,
								number: number ?? undefined,
								version: { increment: 1 },
							},
							select,
						})
					: await tx.supplierBankAccount.create({
							data: { ...fields, supplierId, number: number ?? "" },
							select,
						});
				await audit(
					tx,
					userId,
					row.id,
					id ? "bank.update" : "bank.create",
					row.version,
				);
				return row;
			},
			reviewTx,
			(tx) => proposePartnerChange(tx, userId, "bank.save", input),
		);
	}

	async removeContact(
		userId: string,
		input: z.infer<typeof supplierChildDeleteInput>,
		reviewTx?: Tx,
	) {
		return this.write(
			async (tx) => {
				const { id, supplierId, version } = input;
				const parent = await this.authorizeChildWrite(
					tx,
					userId,
					"supplier_contact",
					"delete",
					supplierId,
					!!reviewTx,
				);
				const where = { id, supplierId, version, crmDeletedAt: null };
				const child = await tx.supplierContact.findUniqueOrThrow({
					where,
					select: { legacySource: true },
				});
				if (child.legacySource && parent.legacySource && reviewTx)
					await tx.supplierContact.update({
						where,
						data: {
							crmDeletedAt: new Date(),
							isPrimary: false,
							version: { increment: 1 },
						},
					});
				else
					await tx.supplierContact.delete({
						where: { ...where, legacySource: null },
					});
				await audit(tx, userId, id, "contact.delete", version);
				return { id };
			},
			reviewTx,
			(tx) => proposePartnerChange(tx, userId, "contact.remove", input),
		);
	}

	async removeBank(
		userId: string,
		input: z.infer<typeof supplierChildDeleteInput>,
		reviewTx?: Tx,
	) {
		return this.write(
			async (tx) => {
				const { id, supplierId, version } = input;
				const parent = await this.authorizeChildWrite(
					tx,
					userId,
					"supplier_bank_account",
					"delete",
					supplierId,
					!!reviewTx,
				);
				const where = { id, supplierId, version, crmDeletedAt: null };
				const child = await tx.supplierBankAccount.findUniqueOrThrow({
					where,
					select: { legacySource: true },
				});
				if (child.legacySource && parent.legacySource && reviewTx)
					await tx.supplierBankAccount.update({
						where,
						data: {
							crmDeletedAt: new Date(),
							isDefault: false,
							version: { increment: 1 },
						},
					});
				else
					await tx.supplierBankAccount.delete({
						where: { ...where, legacySource: null },
					});
				await audit(tx, userId, id, "bank.delete", version);
				return { id };
			},
			reviewTx,
			(tx) => proposePartnerChange(tx, userId, "bank.remove", input),
		);
	}

	async bankNumber(userId: string, supplierId: string, id: string) {
		await authorize(this.db, userId, "supplier", "read");
		const row = await this.db.supplierBankAccount.findFirst({
			where: { id, supplierId, crmDeletedAt: null },
			select: { number: true },
		});
		if (!row) throw new NotFoundException("供应商银行账户不存在");
		return row;
	}

	async addQuote(
		userId: string,
		input: z.infer<typeof supplierQuoteInput>,
		reviewTx?: Tx,
	) {
		return this.write(
			async (tx) => {
				const {
					supplierId,
					productId,
					supplierProductName,
					supplierSku,
					quoteDate,
					validUntil,
					...fields
				} = input;
				await this.authorizeChildWrite(
					tx,
					userId,
					"supplier_quote",
					"create",
					supplierId,
				);
				await authorizeProduct(tx, userId, "read");
				const product = await tx.productCatalogEntry.findUnique({
					where: { id: productId, organizationId: WORKSPACE_ID },
					select: { id: true },
				});
				if (!product) throw new NotFoundException("产品不存在");
				const link = await tx.supplierProduct.upsert({
					where: { supplierId_productId: { supplierId, productId } },
					create: { supplierId, productId, supplierProductName, supplierSku },
					update: {
						supplierProductName: supplierProductName ?? undefined,
						supplierSku: supplierSku ?? undefined,
						version:
							supplierProductName || supplierSku ? { increment: 1 } : undefined,
					},
					select: { id: true, legacySource: true },
				});
				requireCurrent(link, "供应商产品关联");
				const price = await tx.supplierProductPrice.create({
					data: {
						...fields,
						supplierProductId: link.id,
						quoteDate: new Date(quoteDate),
						validUntil: validUntil ? new Date(validUntil) : null,
					},
					select: priceFields,
				});
				await audit(tx, userId, price.id, "quote.create", 1);
				return presentPrice(price);
			},
			reviewTx,
			(tx) => proposePartnerChange(tx, userId, "quote.add", input),
		);
	}

	async quoteHistory(
		userId: string,
		input: z.infer<typeof supplierQuoteListInput>,
	) {
		const grants = await authorize(this.db, userId, "supplier", "read");
		if (!has(grants, "supplier_quote", "read"))
			throw new ForbiddenException("没有查看供应商报价的权限");
		const link = await this.db.supplierProduct.findUnique({
			where: { id: input.linkId, supplierId: input.supplierId },
			select: { id: true },
		});
		if (!link) throw new NotFoundException("供应商产品关联不存在");
		const where = { supplierProductId: link.id };
		const [prices, total] = await Promise.all([
			this.db.supplierProductPrice.findMany({
				where,
				...paginate(input),
				orderBy: priceOrder,
				select: priceFields,
			}),
			this.db.supplierProductPrice.count({ where }),
		]);
		return { rows: prices.map(presentPrice), total, facetCounts: {} };
	}

	async comparisons(userId: string, productId: string) {
		const grants = await authorize(this.db, userId, "supplier", "read");
		if (!has(grants, "supplier_quote", "read"))
			throw new ForbiddenException("没有查看供应商报价的权限");
		await authorizeProduct(this.db, userId, "read");
		const links = await this.db.supplierProduct.findMany({
			where: { productId, product: { organizationId: WORKSPACE_ID } },
			orderBy: [{ supplier: { name: "asc" } }, { id: "asc" }],
			select: {
				id: true,
				supplierSku: true,
				supplier: {
					select: { id: true, name: true, code: true, legacySource: true },
				},
				prices: { select: priceFields, orderBy: priceOrder, take: 1 },
			},
		});
		return links.flatMap(({ prices, ...link }) =>
			prices[0] ? [{ ...link, latest: presentPrice(prices[0]) }] : [],
		);
	}

	async document(userId: string, supplierId: string, id: string) {
		await requireSupplierDocumentAccess(
			this.db,
			userId,
			supplierId,
			"download",
		);
		const row = await this.db.supplierDocument.findUnique({
			where: { id, supplierId },
			select: {
				name: true,
				mimeType: true,
				storageKey: true,
				sha256: true,
				byteSize: true,
			},
		});
		if (!row) throw new NotFoundException("供应商附件不存在");
		return row;
	}

	private async authorizeChildWrite(
		tx: Tx,
		userId: string,
		resource: AccessResource,
		action: AccessAction,
		supplierId: string,
		reviewed = false,
	) {
		const grants = await authorize(tx, userId, "supplier", "read");
		const reviewedBank = reviewed && resource === "supplier_bank_account";
		if (
			!(reviewedBank
				? has(grants, "supplier", "update")
				: has(grants, resource, action))
		)
			throw new ForbiddenException("没有执行此供应商操作的权限");
		const parent = await supplierIdentity(tx, supplierId);
		if (!reviewed || resource === "supplier_quote")
			requireCurrent(parent, "供应商");
		return parent;
	}

	private async write<T>(
		action: (tx: Tx) => Promise<T>,
		reviewTx: Tx | undefined,
		propose: (tx: Tx) => ReturnType<typeof proposePartnerChange>,
	) {
		if (reviewTx) return action(reviewTx);
		for (let attempt = 0; ; attempt++)
			try {
				return await this.db.$transaction(
					async (tx) => (await propose(tx)) ?? action(tx),
					{
						isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
					},
				);
			} catch (error) {
				if (isTransactionWriteConflict(error) && attempt < 7) continue;
				if (error instanceof Prisma.PrismaClientKnownRequestError) {
					if (error.code === "P2003")
						throw new ConflictException("此记录仍有关联资料，请先处理关联记录");
					if (error.code === "P2002")
						throw new ConflictException(
							"编号、主要联系人或默认账户与现有记录冲突",
						);
					if (error.code === "P2025")
						throw new ConflictException("记录已变更或不可编辑，请刷新后重试");
				}
				if (isTransactionWriteConflict(error))
					throw new ConflictException("记录已变更，请刷新后重试");
				throw error;
			}
	}
}

export async function requireSupplierDocumentAccess(
	tx: Tx,
	userId: string,
	supplierId: string,
	action: "download" | "update",
) {
	const grants = await authorize(tx, userId, "supplier", "read");
	if (
		!has(grants, "supplier_document", "read") ||
		(action === "download" && !has(grants, "supplier_document", "download"))
	)
		throw new ForbiddenException("没有读取供应商附件的权限");

	if (action === "update") {
		const policy = await partnerPolicy(tx);
		const parent = await supplierIdentity(tx, supplierId);
		if (
			!has(grants, "supplier", "update") ||
			(policy &&
				(policy.reviewerId === userId ||
					!(await canEditPartner(tx, "supplier", parent, userId, policy))))
		)
			throw new ForbiddenException("没有修改该供应商的权限");
		requireCurrent(parent, "供应商");
	}
}
