import { type Db, Prisma } from "@crm/db";
import type { AccessAction } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { InjectDatabase } from "../database/database.constants";
import { authorizeProduct } from "./product-access";
import { productCustomAttributes } from "./product-attributes.contracts";
import {
	productBasicInformationSaveInput,
	productCatalogDetailInput,
	productCatalogListInput,
	productDeleteInput,
} from "./product-basic-information.contracts";
import { persistProductBundleItems } from "./product-bundle-persistence";
import { productCategoryCatalog } from "./product-categories.contracts";
import { productCategoryAttributes } from "./product-category-attributes.contracts";
import { productCustoms } from "./product-customs.contracts";
import { deleteOrphanProductImages } from "./product-image-cleanup";
import {
	parseProductImages,
	productThumbnail,
} from "./product-images.contracts";
import { productLogistics } from "./product-logistics.contracts";
import {
	persistProductPricing,
	readProductPricing,
} from "./product-pricing-persistence";
import { persistProductVariants } from "./product-variant-persistence";

@Injectable()
export class ProductCatalogService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async create(
		userId: string,
		raw: Extract<
			z.input<typeof productBasicInformationSaveInput>,
			{ mode: "create" }
		>,
	) {
		const input = productBasicInformationSaveInput.parse(raw);
		if (input.mode !== "create")
			throw new ConflictException("此操作仅创建产品");
		for (let attempt = 0; attempt < 4; attempt++) {
			try {
				return await this.db.$transaction(
					async (tx) => {
						await this.authorize(tx, userId, "read");
						await this.authorize(tx, userId, "create");
						await this.validateCategory(
							tx,
							input.categoryId,
							input.categoryAttributes,
						);
						let code = input.information.code;
						if (code) await this.authorize(tx, userId, "edit_code_create");
						else {
							const numeric = await tx.$queryRaw<
								Array<{ maximum: number | null }>
							>`SELECT MAX(CASE WHEN "code" ~ '^[0-9]{8}$' THEN "code"::integer ELSE NULL END) AS maximum FROM "productCatalogEntry" WHERE "organizationId" = ${WORKSPACE_ID}`;
							const sequence = await tx.productNumberSequence.upsert({
								where: { organizationId: WORKSPACE_ID },
								create: { organizationId: WORKSPACE_ID },
								update: {},
							});
							const next =
								Math.max(sequence.lastValue, numeric[0]?.maximum ?? 0) + 1;
							if (next > 99999999)
								throw new ConflictException("产品自动编号已用完，请联系管理员");
							await tx.productNumberSequence.update({
								where: { organizationId: WORKSPACE_ID },
								data: { lastValue: next },
							});
							code = String(next).padStart(8, "0");
						}
						const normalized = await tx.$queryRaw<
							Array<{ value: string }>
						>`SELECT lower(${code}) AS value`;
						const saved = await tx.productCatalogEntry.create({
							data: {
								...input.information,
								organizationId: WORKSPACE_ID,
								isBundle: input.children !== undefined,
								costPrice: input.cost?.amount ?? null,
								costCurrency: input.cost?.currency ?? null,
								logistics: input.logistics ?? Prisma.DbNull,
								customs: input.customs ?? Prisma.DbNull,
								customAttributes: input.customAttributes ?? [],
								images: input.images ?? [],
								categoryId: input.categoryId ?? null,
								categoryAttributes: input.categoryAttributes ?? [],
								code,
								normalizedCode: normalized[0]?.value ?? code.toLowerCase(),
							},
						});
						const variants = input.axes
							? await persistProductVariants(tx, saved.id, input.axes)
							: [];
						const children = input.children
							? await persistProductBundleItems(tx, saved.id, input.children)
							: [];
						if (input.pricing !== undefined)
							await persistProductPricing(tx, saved.id, input.pricing);
						await tx.accessAudit.create({
							data: {
								actorId: userId,
								action: "product.create",
								targetId: saved.id,
								after: {
									version: saved.version,
									automaticCode: input.information.code === "",
									variantCount: variants.length,
									childCount: children.length,
									pricingProvided: input.pricing !== undefined,
									costProvided: input.cost !== undefined,
									logisticsProvided: input.logistics !== undefined,
									customsProvided: input.customs !== undefined,
									categoryProvided: input.categoryId !== undefined,
									categoryAttributesProvided:
										input.categoryAttributes !== undefined,
									customAttributesProvided:
										input.customAttributes !== undefined,
								},
							},
						});
						return {
							...saved,
							categoryAttributes: productCategoryAttributes.parse(
								saved.categoryAttributes,
							),
							costPrice: saved.costPrice?.toString() ?? null,
							customAttributes: productCustomAttributes.parse(
								saved.customAttributes,
							),
							customs:
								saved.customs === null
									? null
									: productCustoms.parse(saved.customs),
							logistics:
								saved.logistics === null
									? null
									: productLogistics.parse(saved.logistics),
						};
					},
					{
						isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
						timeout: 30000,
					},
				);
			} catch (error) {
				if (error instanceof Prisma.PrismaClientKnownRequestError) {
					if (error.code === "P2034" && attempt < 3) continue;
					if (["P2002", "P2034"].includes(error.code))
						throw new ConflictException("产品编号已使用或正在创建，请重试");
				}
				throw error;
			}
		}
		throw new ConflictException("产品创建冲突，请重试");
	}

	async detail(userId: string, raw: z.input<typeof productCatalogDetailInput>) {
		const input = productCatalogDetailInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await this.authorize(tx, userId, "read");
				const product = await tx.productCatalogEntry.findFirst({
					where: { id: input.id, organizationId: WORKSPACE_ID },
					select: {
						id: true,
						code: true,
						name: true,
						chineseName: true,
						model: true,
						description: true,
						notes: true,
						link: true,
						isBundle: true,
						costPrice: true,
						costCurrency: true,
						logistics: true,
						customs: true,
						customAttributes: true,
						images: true,
						categoryId: true,
						categoryAttributes: true,
						bundleItems: {
							orderBy: { position: "asc" },
							select: {
								id: true,
								position: true,
								childProductId: true,
								childVariantId: true,
								productVersion: true,
								variantVersion: true,
								codeSnapshot: true,
								nameSnapshot: true,
								costPriceSnapshot: true,
								costCurrencySnapshot: true,
								variant: {
									select: {
										selections: {
											orderBy: { position: "asc" },
											select: {
												specification: { select: { name: true } },
												value: { select: { name: true } },
											},
										},
									},
								},
							},
						},
						variants: {
							orderBy: { position: "asc" },
							select: {
								id: true,
								position: true,
								enabled: true,
								notes: true,
								description: true,
								costPrice: true,
								costCurrency: true,
								version: true,
								selections: {
									orderBy: { position: "asc" },
									select: {
										specification: {
											select: { id: true, name: true, version: true },
										},
										value: { select: { id: true, name: true } },
									},
								},
							},
						},
						version: true,
						createdAt: true,
						updatedAt: true,
					},
				});
				if (!product) throw new NotFoundException("产品不存在");
				const { costPrice, costCurrency, ...information } = product;
				return {
					...information,
					images: parseProductImages(product.images),
					categoryAttributes: productCategoryAttributes.parse(
						product.categoryAttributes,
					),
					customAttributes: productCustomAttributes.parse(
						product.customAttributes,
					),
					customs:
						product.customs === null
							? null
							: productCustoms.parse(product.customs),
					logistics:
						product.logistics === null
							? null
							: productLogistics.parse(product.logistics),
					cost:
						costPrice !== null && costCurrency !== null
							? { amount: costPrice.toString(), currency: costCurrency }
							: null,
					pricing: await readProductPricing(tx, product.id),
					bundleItems: product.bundleItems.map(
						({ costPriceSnapshot, ...item }) => ({
							...item,
							costPriceSnapshot: costPriceSnapshot?.toString() ?? null,
						}),
					),
					variants: product.variants.map(({ costPrice, ...variant }) => ({
						...variant,
						costPrice: costPrice?.toString() ?? null,
					})),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}

	async categoryCounts(userId: string) {
		return this.db.$transaction(
			async (tx) => {
				await this.authorize(tx, userId, "read");
				const groups = await tx.productCatalogEntry.groupBy({
					by: ["categoryId"],
					where: { organizationId: WORKSPACE_ID },
					_count: { _all: true },
				});
				let total = 0;
				const categories: Array<{ categoryId: string | null; count: number }> =
					[];
				for (const group of groups) {
					const count = group._count._all;
					total += count;
					categories.push({ categoryId: group.categoryId, count });
				}
				return { total, categories };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}

	async list(userId: string, raw: z.input<typeof productCatalogListInput>) {
		const input = productCatalogListInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await this.authorize(tx, userId, "read");
				const where: Prisma.ProductCatalogEntryWhereInput = {
					organizationId: WORKSPACE_ID,
					...(input.categoryId !== undefined
						? { categoryId: input.categoryId }
						: {}),
					...(input.kind === "bundle" ? { isBundle: true } : {}),
					...(["plain", "multiple", "children"].includes(input.kind)
						? { isBundle: false }
						: {}),
					...(input.kind === "plain" ? { variants: { none: {} } } : {}),
					...(input.kind === "multiple" ? { variants: { some: {} } } : {}),
					...(input.q
						? {
								OR: ["code", "name", "chineseName", "model"].map((field) => ({
									[field]: { contains: input.q, mode: "insensitive" },
								})),
							}
						: {}),
				};
				const rows = (
					await tx.productCatalogEntry.findMany({
						where,
						orderBy: [{ createdAt: "desc" }, { id: "desc" }],
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
						select: {
							id: true,
							code: true,
							name: true,
							chineseName: true,
							model: true,
							version: true,
							isBundle: true,
							categoryId: true,
							images: true,
							_count: { select: { variants: true } },
							createdAt: true,
							updatedAt: true,
						},
					})
				).map(({ images, ...row }) => ({
					...row,
					thumbnail: productThumbnail(images),
				}));
				return { rows, total: await tx.productCatalogEntry.count({ where }) };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}

	private async authorize(
		tx: Prisma.TransactionClient,
		userId: string,
		action: AccessAction,
	) {
		return authorizeProduct(tx, userId, action);
	}

	private async validateCategory(
		tx: Prisma.TransactionClient,
		categoryId: string | null | undefined,
		attributes?: z.output<typeof productCategoryAttributes>,
	) {
		if (!categoryId) {
			if (attributes?.length) throw new BadRequestException("请先选择分类");
			return;
		}
		const catalog = await tx.productCategoryCatalog.findUnique({
			where: { organizationId: WORKSPACE_ID },
			select: { nodes: true },
		});
		const category = productCategoryCatalog
			.parse(catalog?.nodes ?? [])
			.find((node) => node.id === categoryId);
		if (!category) throw new BadRequestException("分类已不可用，请重新选择");
		if (attributes?.some((row) => !category.attributeNames.includes(row.name)))
			throw new BadRequestException("分类属性已更新，请重新加载分类");
	}

	async update(
		userId: string,
		raw: Extract<
			z.input<typeof productBasicInformationSaveInput>,
			{ mode: "update" }
		>,
	) {
		const input = productBasicInformationSaveInput.parse(raw);
		if (input.mode !== "update")
			throw new ConflictException("此操作仅更新已有产品");
		try {
			const result = await this.db.$transaction(
				async (tx) => {
					await this.authorize(tx, userId, "read");
					await this.authorize(tx, userId, "update");
					const current = await tx.productCatalogEntry.findFirst({
						where: { id: input.id, organizationId: WORKSPACE_ID },
					});
					if (!current) throw new NotFoundException("产品不存在");
					if (current.version !== input.version)
						throw new ConflictException("产品已更新，请重新加载");
					if (
						input.categoryId !== undefined ||
						input.categoryAttributes !== undefined
					)
						await this.validateCategory(
							tx,
							input.categoryId === undefined
								? current.categoryId
								: input.categoryId,
							input.categoryAttributes,
						);
					const code = input.information.code ?? current.code;
					if (code !== current.code)
						await this.authorize(tx, userId, "edit_code_update");
					const normalized = await tx.$queryRaw<
						Array<{ value: string }>
					>`SELECT lower(${code}) AS value`;
					const saved = await tx.productCatalogEntry.update({
						where: {
							id: current.id,
							version: input.version,
							organizationId: WORKSPACE_ID,
						},
						data: {
							...input.information,
							code,
							normalizedCode: normalized[0]?.value ?? current.normalizedCode,
							version: { increment: 1 },
							...(input.categoryId !== undefined
								? { categoryId: input.categoryId }
								: {}),
							...(input.categoryAttributes !== undefined
								? { categoryAttributes: input.categoryAttributes }
								: input.categoryId !== undefined &&
										input.categoryId !== current.categoryId
									? { categoryAttributes: [] }
									: {}),
							...(input.customs !== undefined
								? { customs: input.customs ?? Prisma.DbNull }
								: {}),
							...(input.customAttributes !== undefined
								? { customAttributes: input.customAttributes }
								: {}),
							...(input.images !== undefined ? { images: input.images } : {}),
							...(input.logistics !== undefined
								? { logistics: input.logistics ?? Prisma.DbNull }
								: {}),
							...(input.cost !== undefined
								? {
										costPrice: input.cost?.amount ?? null,
										costCurrency: input.cost?.currency ?? null,
									}
								: {}),
						},
					});
					if (input.pricing !== undefined)
						await persistProductPricing(tx, saved.id, input.pricing);
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.update",
							targetId: saved.id,
							before: { version: current.version },
							after: {
								version: saved.version,
								codeChanged: code !== current.code,
								pricingProvided: input.pricing !== undefined,
								costProvided: input.cost !== undefined,
								logisticsProvided: input.logistics !== undefined,
								customsProvided: input.customs !== undefined,
								categoryProvided: input.categoryId !== undefined,
								categoryAttributesProvided:
									input.categoryAttributes !== undefined,
								customAttributesProvided: input.customAttributes !== undefined,
							},
						},
					});
					const nextImages = input.images ?? parseProductImages(current.images);
					const removedSources = parseProductImages(current.images)
						.map((image) => image.src)
						.filter(
							(source) => !nextImages.some((image) => image.src === source),
						);
					return {
						saved: {
							...saved,
							categoryAttributes: productCategoryAttributes.parse(
								saved.categoryAttributes,
							),
							costPrice: saved.costPrice?.toString() ?? null,
							customAttributes: productCustomAttributes.parse(
								saved.customAttributes,
							),
							customs:
								saved.customs === null
									? null
									: productCustoms.parse(saved.customs),
							logistics:
								saved.logistics === null
									? null
									: productLogistics.parse(saved.logistics),
						},
						removedSources,
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
			await deleteOrphanProductImages(this.db, result.removedSources);
			return result.saved;
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("编号已使用或产品已更新，请重新加载");
			throw error;
		}
	}

	async remove(userId: string, raw: z.input<typeof productDeleteInput>) {
		const input = productDeleteInput.parse(raw);
		const sources = await this.db.$transaction(async (tx) => {
			await this.authorize(tx, userId, "delete");
			const current = await tx.productCatalogEntry.findFirst({
				where: { id: input.id, organizationId: WORKSPACE_ID },
				select: { id: true, version: true, images: true },
			});
			if (!current) throw new NotFoundException("产品不存在");
			if (current.version !== input.version)
				throw new ConflictException("产品已更新，请重新加载");
			try {
				await tx.productCatalogEntry.delete({ where: { id: current.id } });
			} catch (error) {
				if (
					error instanceof Prisma.PrismaClientKnownRequestError &&
					error.code === "P2003"
				)
					throw new ConflictException(
						error.message.includes("supplierProduct_productId_fkey")
							? "该产品已关联供应商，无法删除"
							: "该产品被组合产品引用，无法删除",
					);
				throw error;
			}
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "product.delete",
					targetId: current.id,
					before: { version: current.version },
				},
			});
			return parseProductImages(current.images).map((image) => image.src);
		});
		await deleteOrphanProductImages(this.db, sources);
		return { id: input.id };
	}
}
