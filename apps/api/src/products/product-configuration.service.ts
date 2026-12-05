import { type Db, Prisma } from "@crm/db";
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
import { productCatalogListInput } from "./product-basic-information.contracts";
import {
	productCategoryCatalog,
	productCategoryCatalogReadInput,
	productCategoryCatalogSaveInput,
} from "./product-categories.contracts";
import {
	productConfigurationVersionInput,
	productSpecificationDefinition,
	productSpecificationGroupDefinition,
	productSpecificationGroupUpdateInput,
	productSpecificationUpdateInput,
	productSpecificationValueCreateInput,
	productSpecificationValueDeleteInput,
	productSpecificationValueUpdateInput,
} from "./product-configuration.contracts";
import { productVariantCombinations } from "./product-variant-combinations";
import { persistProductVariants } from "./product-variant-persistence";
import {
	productVariantPreviewInput,
	productVariantsCreateInput,
	productVariantUpdateInput,
} from "./product-variants.contracts";

@Injectable()
export class ProductConfigurationService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async categoryCatalog(
		userId: string,
		raw: z.input<typeof productCategoryCatalogReadInput>,
	) {
		productCategoryCatalogReadInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await authorizeProduct(tx, userId, "read");
				const catalog = await tx.productCategoryCatalog.findUnique({
					where: { organizationId: WORKSPACE_ID },
					select: { version: true, nodes: true },
				});
				return {
					version: catalog?.version ?? 0,
					nodes: productCategoryCatalog.parse(catalog?.nodes ?? []),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async saveCategoryCatalog(
		userId: string,
		raw: z.input<typeof productCategoryCatalogSaveInput>,
	) {
		const input = productCategoryCatalogSaveInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await authorizeProduct(tx, userId, "manage");
					const current = await tx.productCategoryCatalog.findUnique({
						where: { organizationId: WORKSPACE_ID },
						select: { version: true },
					});
					if ((current?.version ?? 0) !== input.version)
						throw new ConflictException("分类目录已更新，请重新加载");
					const saved = current
						? await tx.productCategoryCatalog.update({
								where: { organizationId: WORKSPACE_ID, version: input.version },
								data: { nodes: input.nodes, version: { increment: 1 } },
								select: { version: true, nodes: true },
							})
						: await tx.productCategoryCatalog.create({
								data: { organizationId: WORKSPACE_ID, nodes: input.nodes },
								select: { version: true, nodes: true },
							});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.categoryCatalog.update",
							targetId: WORKSPACE_ID,
							before: { version: current?.version ?? 0 },
							after: { version: saved.version, nodeCount: input.nodes.length },
						},
					});
					return {
						version: saved.version,
						nodes: productCategoryCatalog.parse(saved.nodes),
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2002", "P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("分类目录已更新，请重新加载");
			throw error;
		}
	}

	async specifications(
		userId: string,
		raw: z.input<typeof productCatalogListInput>,
	) {
		return this.listSpecifications(userId, raw, "manage");
	}

	async specificationOptions(
		userId: string,
		raw: z.input<typeof productCatalogListInput>,
	) {
		return this.listSpecifications(userId, raw, "read");
	}

	private async listSpecifications(
		userId: string,
		raw: z.input<typeof productCatalogListInput>,
		action: "read" | "manage",
	) {
		const input = productCatalogListInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await authorizeProduct(tx, userId, action);
				const where: Prisma.ProductSpecificationWhereInput = {
					organizationId: WORKSPACE_ID,
					...(input.q
						? { name: { contains: input.q, mode: "insensitive" } }
						: {}),
				};
				const rows = await tx.productSpecification.findMany({
					where,
					skip: (input.page - 1) * input.pageSize,
					take: input.pageSize,
					orderBy: [{ createdAt: "desc" }, { id: "desc" }],
					select: {
						id: true,
						name: true,
						version: true,
						group: { select: { id: true, name: true } },
						values: {
							orderBy: { position: "asc" },
							select: { id: true, name: true, position: true },
						},
					},
				});
				return { rows, total: await tx.productSpecification.count({ where }) };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}

	async specificationGroups(
		userId: string,
		raw: z.input<typeof productCatalogListInput>,
	) {
		const input = productCatalogListInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await authorizeProduct(tx, userId, "manage");
				const where: Prisma.ProductSpecificationGroupWhereInput = {
					organizationId: WORKSPACE_ID,
					...(input.q
						? { name: { contains: input.q, mode: "insensitive" } }
						: {}),
				};
				const rows = await tx.productSpecificationGroup.findMany({
					where,
					skip: (input.page - 1) * input.pageSize,
					take: input.pageSize,
					orderBy: [{ createdAt: "desc" }, { id: "desc" }],
					select: { id: true, name: true, version: true },
				});
				return {
					rows,
					total: await tx.productSpecificationGroup.count({ where }),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}

	async createSpecificationGroup(
		userId: string,
		raw: z.input<typeof productSpecificationGroupDefinition>,
	) {
		const input = productSpecificationGroupDefinition.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await authorizeProduct(tx, userId, "manage");
					const normalized = await tx.$queryRaw<
						Array<{ value: string }>
					>`SELECT lower(${input.name}) AS value`;
					const normalizedName = normalized[0]?.value;
					if (!normalizedName)
						throw new Error("Product group normalization failed");
					const saved = await tx.productSpecificationGroup.create({
						data: {
							organizationId: WORKSPACE_ID,
							name: input.name,
							normalizedName,
						},
						select: { id: true, name: true, version: true },
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.specificationGroup.create",
							targetId: saved.id,
							after: { version: saved.version },
						},
					});
					return saved;
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			this.handleConflict(error);
		}
	}

	async createSpecification(
		userId: string,
		raw: z.input<typeof productSpecificationDefinition>,
	) {
		const input = productSpecificationDefinition.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await authorizeProduct(tx, userId, "manage");
					if (
						input.groupId &&
						!(await tx.productSpecificationGroup.findFirst({
							where: { id: input.groupId, organizationId: WORKSPACE_ID },
							select: { id: true },
						}))
					)
						throw new NotFoundException("规格分组不存在");
					const normalized = await tx.$queryRaw<
						Array<{ value: string }>
					>`SELECT lower(${input.name}) AS value`;
					const normalizedName = normalized[0]?.value;
					if (!normalizedName)
						throw new Error("Product specification normalization failed");
					const values = await tx.$queryRaw<
						Array<{ name: string; normalizedName: string; position: number }>
					>`SELECT "value" AS "name", lower("value") AS "normalizedName", ("ordinality" - 1)::integer AS "position" FROM jsonb_array_elements_text(${JSON.stringify(input.values)}::jsonb) WITH ORDINALITY AS items("value", "ordinality") ORDER BY "ordinality"`;
					if (
						new Set(values.map((value) => value.normalizedName)).size !==
						values.length
					)
						throw new ConflictException("规格值不能重复");
					const saved = await tx.productSpecification.create({
						data: {
							organizationId: WORKSPACE_ID,
							groupId: input.groupId,
							name: input.name,
							normalizedName,
							values: { create: values },
						},
						select: {
							id: true,
							name: true,
							version: true,
							group: { select: { id: true, name: true } },
							values: {
								orderBy: { position: "asc" },
								select: { id: true, name: true, position: true },
							},
						},
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.specification.create",
							targetId: saved.id,
							after: {
								version: saved.version,
								valueCount: saved.values.length,
							},
						},
					});
					return saved;
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			this.handleConflict(error);
		}
	}

	async updateSpecificationGroup(
		userId: string,
		raw: z.input<typeof productSpecificationGroupUpdateInput>,
	) {
		const input = productSpecificationGroupUpdateInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await authorizeProduct(tx, userId, "manage");
					const current = await tx.productSpecificationGroup.findFirst({
						where: { id: input.id, organizationId: WORKSPACE_ID },
					});
					if (!current) throw new NotFoundException("规格分组不存在");
					if (current.version !== input.version)
						throw new ConflictException("规格分组已更新，请重新加载");
					const normalized = await tx.$queryRaw<
						Array<{ value: string }>
					>`SELECT lower(${input.name}) AS value`;
					const normalizedName = normalized[0]?.value;
					if (!normalizedName)
						throw new Error("Product group normalization failed");
					const saved = await tx.productSpecificationGroup.update({
						where: {
							id: current.id,
							organizationId: WORKSPACE_ID,
							version: input.version,
						},
						data: {
							name: input.name,
							normalizedName,
							version: { increment: 1 },
						},
						select: { id: true, name: true, version: true },
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.specificationGroup.update",
							targetId: saved.id,
							before: { version: current.version },
							after: { version: saved.version },
						},
					});
					return saved;
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			this.handleConflict(error);
		}
	}

	async deleteSpecificationGroup(
		userId: string,
		raw: z.input<typeof productConfigurationVersionInput>,
	) {
		const input = productConfigurationVersionInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await authorizeProduct(tx, userId, "manage");
					const current = await tx.productSpecificationGroup.findFirst({
						where: { id: input.id, organizationId: WORKSPACE_ID },
						include: { _count: { select: { specifications: true } } },
					});
					if (!current) throw new NotFoundException("规格分组不存在");
					if (current.version !== input.version)
						throw new ConflictException("规格分组已更新，请重新加载");
					if (current._count.specifications > 0)
						throw new ConflictException("规格分组仍有规格，不能删除");
					await tx.productSpecificationGroup.delete({
						where: {
							id: current.id,
							organizationId: WORKSPACE_ID,
							version: input.version,
						},
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.specificationGroup.delete",
							targetId: current.id,
							before: { version: current.version },
						},
					});
					return { id: current.id };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			this.handleConflict(error);
		}
	}

	async updateSpecification(
		userId: string,
		raw: z.input<typeof productSpecificationUpdateInput>,
	) {
		const input = productSpecificationUpdateInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await authorizeProduct(tx, userId, "manage");
					const current = await tx.productSpecification.findFirst({
						where: { id: input.id, organizationId: WORKSPACE_ID },
					});
					if (!current) throw new NotFoundException("规格不存在");
					if (current.version !== input.version)
						throw new ConflictException("规格已更新，请重新加载");
					if (
						input.groupId &&
						!(await tx.productSpecificationGroup.findFirst({
							where: { id: input.groupId, organizationId: WORKSPACE_ID },
							select: { id: true },
						}))
					)
						throw new NotFoundException("规格分组不存在");
					const normalized = await tx.$queryRaw<
						Array<{ value: string }>
					>`SELECT lower(${input.name}) AS value`;
					const normalizedName = normalized[0]?.value;
					if (!normalizedName)
						throw new Error("Product specification normalization failed");
					const saved = await tx.productSpecification.update({
						where: {
							id: current.id,
							organizationId: WORKSPACE_ID,
							version: input.version,
						},
						data: {
							name: input.name,
							normalizedName,
							groupId: input.groupId,
							version: { increment: 1 },
						},
						select: {
							id: true,
							name: true,
							version: true,
							group: { select: { id: true, name: true } },
							values: {
								orderBy: { position: "asc" },
								select: { id: true, name: true, position: true },
							},
						},
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.specification.update",
							targetId: saved.id,
							before: { version: current.version, groupId: current.groupId },
							after: { version: saved.version, groupId: input.groupId },
						},
					});
					return saved;
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			this.handleConflict(error);
		}
	}

	async updateSpecificationValue(
		userId: string,
		raw: z.input<typeof productSpecificationValueUpdateInput>,
	) {
		const input = productSpecificationValueUpdateInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await authorizeProduct(tx, userId, "manage");
					const current = await tx.productSpecification.findFirst({
						where: { id: input.id, organizationId: WORKSPACE_ID },
						select: { id: true, version: true },
					});
					if (!current) throw new NotFoundException("规格不存在");
					if (current.version !== input.version)
						throw new ConflictException("规格已更新，请重新加载");
					const value = await tx.productSpecificationValue.findFirst({
						where: { id: input.valueId, specificationId: current.id },
						select: { id: true },
					});
					if (!value) throw new NotFoundException("规格值不存在");
					const normalized = await tx.$queryRaw<
						Array<{ value: string }>
					>`SELECT lower(${input.name}) AS value`;
					const normalizedName = normalized[0]?.value;
					if (!normalizedName)
						throw new Error("Product specification value normalization failed");
					const specification = await tx.productSpecification.update({
						where: {
							id: current.id,
							organizationId: WORKSPACE_ID,
							version: input.version,
						},
						data: { version: { increment: 1 } },
						select: { id: true, version: true },
					});
					const saved = await tx.productSpecificationValue.update({
						where: { id: value.id, specificationId: current.id },
						data: { name: input.name, normalizedName },
						select: { id: true, name: true, position: true },
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.specificationValue.update",
							targetId: saved.id,
							before: { version: current.version },
							after: {
								specificationId: current.id,
								version: specification.version,
							},
						},
					});
					return { specification, value: saved };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			this.handleConflict(error);
		}
	}

	async createSpecificationValue(
		userId: string,
		raw: z.input<typeof productSpecificationValueCreateInput>,
	) {
		const input = productSpecificationValueCreateInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await authorizeProduct(tx, userId, "manage");
					const current = await tx.productSpecification.findFirst({
						where: { id: input.id, organizationId: WORKSPACE_ID },
						select: {
							id: true,
							version: true,
							values: { select: { position: true } },
						},
					});
					if (!current) throw new NotFoundException("规格不存在");
					if (current.version !== input.version)
						throw new ConflictException("规格已更新，请重新加载");
					const position =
						Math.max(-1, ...current.values.map((value) => value.position)) + 1;
					if (current.values.length >= 200 || position >= 200)
						throw new ConflictException("规格值已达到数量上限");
					const normalized = await tx.$queryRaw<
						Array<{ value: string }>
					>`SELECT lower(${input.name}) AS value`;
					const normalizedName = normalized[0]?.value;
					if (!normalizedName)
						throw new Error("Product specification value normalization failed");
					const specification = await tx.productSpecification.update({
						where: {
							id: current.id,
							organizationId: WORKSPACE_ID,
							version: input.version,
						},
						data: { version: { increment: 1 } },
						select: { id: true, version: true },
					});
					const value = await tx.productSpecificationValue.create({
						data: {
							specificationId: current.id,
							name: input.name,
							normalizedName,
							position,
						},
						select: { id: true, name: true, position: true },
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.specificationValue.create",
							targetId: value.id,
							before: { version: current.version },
							after: {
								specificationId: current.id,
								version: specification.version,
								position,
							},
						},
					});
					return { specification, value };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			this.handleConflict(error);
		}
	}

	async deleteSpecificationValue(
		userId: string,
		raw: z.input<typeof productSpecificationValueDeleteInput>,
	) {
		const input = productSpecificationValueDeleteInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await authorizeProduct(tx, userId, "manage");
					const current = await tx.productSpecification.findFirst({
						where: { id: input.id, organizationId: WORKSPACE_ID },
						select: {
							id: true,
							version: true,
							values: {
								orderBy: { position: "asc" },
								select: { id: true, position: true },
							},
						},
					});
					if (!current) throw new NotFoundException("规格不存在");
					if (current.version !== input.version)
						throw new ConflictException("规格已更新，请重新加载");
					if (!current.values.some((value) => value.id === input.valueId))
						throw new NotFoundException("规格值不存在");
					if (current.values.length <= 1)
						throw new ConflictException("规格至少保留一个值");
					const specification = await tx.productSpecification.update({
						where: {
							id: current.id,
							organizationId: WORKSPACE_ID,
							version: input.version,
						},
						data: { version: { increment: 1 } },
						select: { id: true, version: true },
					});
					await tx.productSpecificationValue.delete({
						where: { id: input.valueId, specificationId: current.id },
					});
					const remaining = current.values.filter(
						(value) => value.id !== input.valueId,
					);
					for (const [position, value] of remaining.entries()) {
						if (value.position !== position)
							await tx.productSpecificationValue.update({
								where: { id: value.id, specificationId: current.id },
								data: { position },
							});
					}
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.specificationValue.delete",
							targetId: input.valueId,
							before: { specificationId: current.id, version: current.version },
							after: {
								version: specification.version,
								valueCount: remaining.length,
							},
						},
					});
					return { specification, valueId: input.valueId };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			this.handleConflict(error);
		}
	}

	async deleteSpecification(
		userId: string,
		raw: z.input<typeof productConfigurationVersionInput>,
	) {
		const input = productConfigurationVersionInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await authorizeProduct(tx, userId, "manage");
					const current = await tx.productSpecification.findFirst({
						where: { id: input.id, organizationId: WORKSPACE_ID },
						select: {
							id: true,
							version: true,
							_count: { select: { values: true } },
						},
					});
					if (!current) throw new NotFoundException("规格不存在");
					if (current.version !== input.version)
						throw new ConflictException("规格已更新，请重新加载");
					await tx.productSpecification.delete({
						where: {
							id: current.id,
							organizationId: WORKSPACE_ID,
							version: input.version,
						},
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.specification.delete",
							targetId: current.id,
							before: {
								version: current.version,
								valueCount: current._count.values,
							},
						},
					});
					return { id: current.id };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			this.handleConflict(error);
		}
	}

	async previewVariants(
		userId: string,
		raw: z.input<typeof productVariantPreviewInput>,
	) {
		const input = productVariantPreviewInput.parse(raw);
		let combinations: ReturnType<typeof productVariantCombinations>;
		try {
			combinations = productVariantCombinations(input.axes);
		} catch {
			throw new BadRequestException("规格组合超过1000个SKU或包含无效规格");
		}
		return this.db.$transaction(
			async (tx) => {
				await authorizeProduct(tx, userId, "read");
				await authorizeProduct(
					tx,
					userId,
					input.productId ? "update" : "create",
				);
				if (
					input.productId &&
					!(await tx.productCatalogEntry.findFirst({
						where: { id: input.productId, organizationId: WORKSPACE_ID },
						select: { id: true },
					}))
				)
					throw new NotFoundException("产品不存在");
				const specifications = await tx.productSpecification.findMany({
					where: {
						organizationId: WORKSPACE_ID,
						id: { in: input.axes.map((axis) => axis.specificationId) },
					},
					select: {
						id: true,
						name: true,
						version: true,
						values: { select: { id: true, name: true } },
					},
				});
				const byId = new Map(
					specifications.map((specification) => [
						specification.id,
						specification,
					]),
				);
				for (const axis of input.axes) {
					const specification = byId.get(axis.specificationId);
					if (
						!specification ||
						axis.valueIds.some(
							(id) => !specification.values.some((value) => value.id === id),
						)
					)
						throw new NotFoundException("规格或规格值不存在");
				}
				const rows = combinations.map((combination) =>
					combination.map((selection) => {
						const specification = byId.get(selection.specificationId);
						const value = specification?.values.find(
							(entry) => entry.id === selection.valueId,
						);
						if (!specification || !value)
							throw new NotFoundException("规格或规格值不存在");
						return {
							specificationId: specification.id,
							specificationName: specification.name,
							specificationVersion: specification.version,
							valueId: value.id,
							valueName: value.name,
						};
					}),
				);
				return { rows, total: rows.length };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
	}

	async createVariants(
		userId: string,
		raw: z.input<typeof productVariantsCreateInput>,
	) {
		const input = productVariantsCreateInput.parse(raw);
		try {
			productVariantCombinations(input.axes);
		} catch {
			throw new BadRequestException("规格组合超过1000个SKU或包含无效规格");
		}
		try {
			return await this.db.$transaction(
				async (tx) => {
					await authorizeProduct(tx, userId, "read");
					await authorizeProduct(tx, userId, "update");
					const product = await tx.productCatalogEntry.findFirst({
						where: { id: input.productId, organizationId: WORKSPACE_ID },
						select: {
							id: true,
							version: true,
							_count: { select: { variants: true } },
							isBundle: true,
						},
					});
					if (!product) throw new NotFoundException("产品不存在");
					if (product.version !== input.version)
						throw new ConflictException("产品已更新，请重新加载");
					if (product._count.variants > 0)
						throw new ConflictException("产品已有规格明细，请使用明细编辑");
					if (product.isBundle)
						throw new BadRequestException("组合产品不能初始化规格");
					const rows = await persistProductVariants(tx, product.id, input.axes);
					await tx.productCatalogEntry.update({
						where: {
							id: product.id,
							organizationId: WORKSPACE_ID,
							version: input.version,
						},
						data: { version: { increment: 1 } },
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.variants.create",
							targetId: product.id,
							before: { version: product.version },
							after: {
								version: product.version + 1,
								variantCount: rows.length,
							},
						},
					});
					return {
						productId: product.id,
						version: product.version + 1,
						rows: rows.map(({ id, position, enabled, version }) => ({
							id,
							position,
							enabled,
							version,
						})),
					};
				},
				{
					isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
					timeout: 30000,
				},
			);
		} catch (error) {
			this.handleConflict(error);
		}
	}

	async updateVariant(
		userId: string,
		raw: z.input<typeof productVariantUpdateInput>,
	) {
		const input = productVariantUpdateInput.parse(raw);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await authorizeProduct(tx, userId, "read");
					await authorizeProduct(tx, userId, "update");
					const product = await tx.productCatalogEntry.findFirst({
						where: { id: input.productId, organizationId: WORKSPACE_ID },
						select: { id: true, version: true },
					});
					if (!product) throw new NotFoundException("产品不存在");
					if (product.version !== input.productVersion)
						throw new ConflictException("产品已更新，请重新加载");
					const current = await tx.productVariant.findFirst({
						where: {
							id: input.id,
							productId: product.id,
							organizationId: WORKSPACE_ID,
						},
					});
					if (!current) throw new NotFoundException("规格明细不存在");
					if (current.version !== input.version)
						throw new ConflictException("规格明细已更新，请重新加载");
					const data = {
						enabled: input.enabled ?? current.enabled,
						notes: input.notes ?? current.notes,
						description: input.description ?? current.description,
						costPrice:
							input.cost === undefined
								? current.costPrice
								: input.cost === null
									? null
									: new Prisma.Decimal(input.cost.amount),
						costCurrency:
							input.cost === undefined
								? current.costCurrency
								: (input.cost?.currency ?? null),
					};
					if (
						current.enabled === data.enabled &&
						current.notes === data.notes &&
						current.description === data.description &&
						current.costPrice?.toString() === data.costPrice?.toString() &&
						current.costCurrency === data.costCurrency
					)
						return {
							id: current.id,
							enabled: current.enabled,
							version: current.version,
							productVersion: product.version,
						};
					const savedProduct = await tx.productCatalogEntry.update({
						where: {
							id: product.id,
							organizationId: WORKSPACE_ID,
							version: input.productVersion,
						},
						data: { version: { increment: 1 } },
						select: { version: true },
					});
					const saved = await tx.productVariant.update({
						where: {
							id: current.id,
							organizationId: WORKSPACE_ID,
							version: input.version,
						},
						data: { ...data, version: { increment: 1 } },
						select: { id: true, enabled: true, version: true },
					});
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "product.variant.update",
							targetId: current.id,
							before: {
								enabled: current.enabled,
								version: current.version,
								productVersion: product.version,
							},
							after: {
								enabled: saved.enabled,
								notesChanged: current.notes !== data.notes,
								descriptionChanged: current.description !== data.description,
								costChanged:
									current.costPrice?.toString() !==
										data.costPrice?.toString() ||
									current.costCurrency !== data.costCurrency,
								version: saved.version,
								productVersion: savedProduct.version,
							},
						},
					});
					return { ...saved, productVersion: savedProduct.version };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				["P2025", "P2034"].includes(error.code)
			)
				throw new ConflictException("产品或规格明细已更新，请重新加载");
			throw error;
		}
	}

	private handleConflict(error: unknown): never {
		if (
			error instanceof Prisma.PrismaClientKnownRequestError &&
			error.code === "P2003"
		)
			throw new ConflictException("规格配置仍被使用，不能删除");
		if (
			error instanceof Prisma.PrismaClientKnownRequestError &&
			["P2002", "P2025", "P2034"].includes(error.code)
		)
			throw new ConflictException(
				"规格类型或分组名称已使用，或配置已更新，请重试",
			);
		throw error;
	}
}
