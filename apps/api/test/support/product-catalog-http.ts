import { expect } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, Prisma } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ExpressAdapter } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AuthModule as BetterAuthModule } from "@thallesp/nestjs-better-auth";
import { hashPassword } from "better-auth/crypto";
import { TRPCModule } from "nestjs-trpc";
import { z } from "zod";
import { AccessService } from "../../src/access/access.service";
import { DATABASE } from "../../src/database/database.constants";
import { productCustomAttributes } from "../../src/products/product-attributes.contracts";
import { ProductCatalogService } from "../../src/products/product-catalog.service";
import { ProductConfigurationService } from "../../src/products/product-configuration.service";
import { productCustoms } from "../../src/products/product-customs.contracts";
import { productLogistics } from "../../src/products/product-logistics.contracts";
import {
	productCost,
	productPricing,
} from "../../src/products/product-pricing.contracts";
import { ProductsRouter } from "../../src/products/products.router";
import { AuthMiddleware } from "../../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../../src/trpc/trpc.context";

export async function verifyProductCatalogHttp(actor: string) {
	const database = new URL(process.env.DATABASE_URL ?? "");
	if (
		!isOwnedTestDatabase() &&
		(database.hostname !== "127.0.0.1" ||
			database.port !== "55441" ||
			database.pathname !== "/crm_access_control_20261006")
	)
		throw new Error("Dedicated product authentication database required");
	const { auth } = await import("@crm/auth");
	const password = randomUUID();
	let categoryCatalogCreated = false;
	const role = await db.accessRole.findUniqueOrThrow({ where: { id: actor } });
	const originalSequence = await db.productNumberSequence.findUnique({
		where: {
			organizationId: (
				await db.productCatalogEntry.findUniqueOrThrow({ where: { id: actor } })
			).organizationId,
		},
	});
	const creationName = `${actor}-http-created`;
	const variantName = `${actor}-http-variants`;
	const atomicName = `${actor}-http-atomic`;
	const bundleName = `${actor}-http-bundle`;
	const creation = {
		mode: "create",
		information: { name: creationName },
		cost: { amount: "999999999999.123456", currency: "USD" },
	};
	await db.account.create({
		data: {
			id: `${actor}-credential`,
			accountId: actor,
			userId: actor,
			providerId: "credential",
			password: await hashPassword(password),
		},
	});
	const module = await Test.createTestingModule({
		imports: [
			BetterAuthModule.forRoot({ auth }),
			TRPCModule.forRoot({
				basePath: "/api/trpc",
				context: TrpcContext,
				globalMiddlewares: [DomainErrorMiddleware],
			}),
		],
		providers: [
			ProductsRouter,
			ProductCatalogService,
			ProductConfigurationService,
			TrpcContext,
			AuthMiddleware,
			DomainErrorMiddleware,
			AccessService,
			{ provide: DATABASE, useValue: db },
		],
	}).compile();
	const app = module.createNestApplication(new ExpressAdapter(), {
		logger: false,
	});
	try {
		await app.listen(0, "127.0.0.1");
		const user = await db.user.findUniqueOrThrow({ where: { id: actor } });
		const login = await auth.api.signInEmail({
			body: { email: user.email, password },
			asResponse: true,
		});
		expect(login.status).toBe(200);
		const cookie = login.headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.join("; ");
		expect(cookie).toContain("session_token=");
		const rpc = async (
			name: string,
			input: unknown,
			mutation = false,
			authenticated = true,
		) => {
			const endpoint = `${await app.getUrl()}/api/trpc/products.${name}?batch=1`;
			const payload = JSON.stringify({ "0": input });
			return fetch(
				mutation
					? endpoint
					: `${endpoint}&input=${encodeURIComponent(payload)}`,
				{
					method: mutation ? "POST" : "GET",
					headers: {
						"content-type": "application/json",
						...(authenticated ? { cookie } : {}),
					},
					...(mutation ? { body: payload } : {}),
				},
			);
		};
		expect((await rpc("specifications", {}, false, false)).status).toBe(401);
		const categories = await rpc("categoryCatalog", {});
		expect(categories.status).toBe(200);
		const catalog = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({
							version: z.literal(0),
							nodes: z.array(z.unknown()).length(0),
						}),
					}),
				}),
			])
			.parse(await categories.json());
		expect(catalog[0].result.data.nodes).toEqual([]);
		expect((await rpc("categoryCatalog", {}, false, false)).status).toBe(401);
		expect(
			(await rpc("categoryCatalog", { organizationId: "other" })).status,
		).toBe(400);
		expect((await rpc("specificationGroups", {})).status).toBe(403);
		expect(
			(await rpc("saveCategoryCatalog", { version: 0, nodes: [] }, true))
				.status,
		).toBe(403);
		expect(
			(
				await rpc(
					"createSpecificationGroup",
					{ name: `${actor}-config-group` },
					true,
				)
			).status,
		).toBe(403);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [{ resource: "product", action: "manage", scope: "all" }],
			},
		});
		const categoryNode = {
			id: `${actor}-root`,
			name: "Test category",
			parentId: null,
			attributeNames: ["Material", "Cultivation Type"],
			attributeChoices: [
				{
					name: "Cultivation Type",
					options: ["Other", "Common", "GMO", "Organic"],
				},
			],
		};
		const categoryNodes = [categoryNode];
		const savedCatalog = await rpc(
			"saveCategoryCatalog",
			{ version: 0, nodes: categoryNodes },
			true,
		);
		if (savedCatalog.status === 200) categoryCatalogCreated = true;
		expect(savedCatalog.status).toBe(200);
		const savedCatalogBody = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({
							version: z.literal(1),
							nodes: z.array(z.unknown()),
						}),
					}),
				}),
			])
			.parse(await savedCatalog.json());
		expect(savedCatalogBody[0].result.data.nodes).toEqual(categoryNodes);
		expect(
			(
				await rpc(
					"saveCategoryCatalog",
					{
						version: 1,
						nodes: [
							{ ...categoryNode, attributeNames: ["Material", " Material "] },
						],
					},
					true,
				)
			).status,
		).toBe(400);
		expect(
			(
				await db.productCategoryCatalog.findUniqueOrThrow({
					where: { organizationId: WORKSPACE_ID },
				})
			).nodes,
		).toEqual(categoryNodes);
		for (const attributeChoices of [
			[{ name: "Cultivation Type", options: ["Organic", " Organic "] }],
			[{ name: "Unknown", options: ["Organic"] }],
		])
			expect(
				(
					await rpc(
						"saveCategoryCatalog",
						{ version: 1, nodes: [{ ...categoryNode, attributeChoices }] },
						true,
					)
				).status,
			).toBe(400);
		expect(
			(await rpc("saveCategoryCatalog", { version: 0, nodes: [] }, true))
				.status,
		).toBe(409);
		expect(
			(
				await rpc(
					"saveCategoryCatalog",
					{
						version: 1,
						nodes: [{ ...categoryNode, parentId: categoryNode.id }],
					},
					true,
				)
			).status,
		).toBe(400);
		expect(
			(
				await db.productCategoryCatalog.findUniqueOrThrow({
					where: { organizationId: WORKSPACE_ID },
				})
			).version,
		).toBe(1);
		expect(
			(await rpc("saveCategoryCatalog", { version: 1, nodes: [] }, true, false))
				.status,
		).toBe(401);
		expect(
			(await rpc("saveCategoryCatalog", { version: 1, nodes: [] }, true))
				.status,
		).toBe(200);
		const updatedCategoryCatalog =
			await db.productCategoryCatalog.findUniqueOrThrow({
				where: { organizationId: WORKSPACE_ID },
			});
		expect(updatedCategoryCatalog.version).toBe(2);
		expect(updatedCategoryCatalog.nodes).toEqual([]);
		const categoryAudits = await db.accessAudit.findMany({
			where: { actorId: actor, action: "product.categoryCatalog.update" },
			orderBy: { createdAt: "asc" },
		});
		expect(categoryAudits).toHaveLength(2);
		expect(categoryAudits.map((audit) => audit.before)).toEqual([
			{ version: 0 },
			{ version: 1 },
		]);
		expect(categoryAudits.map((audit) => audit.after)).toEqual([
			{ version: 1, nodeCount: 1 },
			{ version: 2, nodeCount: 0 },
		]);
		const groupResponse = await rpc(
			"createSpecificationGroup",
			{ name: `${actor}-config-group` },
			true,
		);
		expect(groupResponse.status).toBe(200);
		const groupBody = z
			.tuple([
				z.object({ result: z.object({ data: z.object({ id: z.string() }) }) }),
			])
			.parse(await groupResponse.json());
		const specificationInput = {
			name: `${actor}-config`,
			groupId: groupBody[0].result.data.id,
			values: ["Red", "Blue"],
		};
		const renameGroup = {
			id: groupBody[0].result.data.id,
			version: 1,
			name: `${actor}-config-group-renamed`,
		};
		expect(
			(await rpc("updateSpecificationGroup", renameGroup, true, false)).status,
		).toBe(401);
		expect(
			(await rpc("updateSpecificationGroup", renameGroup, true)).status,
		).toBe(200);
		expect(
			(await rpc("updateSpecificationGroup", renameGroup, true)).status,
		).toBe(409);
		const specificationResponse = await rpc(
			"createSpecification",
			specificationInput,
			true,
		);
		expect(specificationResponse.status).toBe(200);
		expect(
			(
				await rpc(
					"deleteSpecificationGroup",
					{ id: renameGroup.id, version: 2 },
					true,
				)
			).status,
		).toBe(409);
		const emptyGroupResponse = await rpc(
			"createSpecificationGroup",
			{ name: `${actor}-config-group-empty` },
			true,
		);
		expect(emptyGroupResponse.status).toBe(200);
		const emptyGroup = z
			.tuple([
				z.object({ result: z.object({ data: z.object({ id: z.string() }) }) }),
			])
			.parse(await emptyGroupResponse.json());
		expect(
			(
				await rpc(
					"deleteSpecificationGroup",
					{ id: emptyGroup[0].result.data.id, version: 1 },
					true,
				)
			).status,
		).toBe(200);
		const specificationBody = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({
							id: z.string(),
							values: z.array(z.object({ id: z.string(), name: z.string() })),
						}),
					}),
				}),
			])
			.parse(await specificationResponse.json());
		expect(
			specificationBody[0].result.data.values.map((value) => value.name),
		).toEqual(["Red", "Blue"]);
		const previewInput = {
			axes: [
				{
					specificationId: specificationBody[0].result.data.id,
					valueIds: specificationBody[0].result.data.values.map(
						(value) => value.id,
					),
				},
			],
		};
		expect(
			(await rpc("previewVariants", previewInput, false, false)).status,
		).toBe(401);
		expect((await rpc("previewVariants", previewInput)).status).toBe(403);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "product", action: "read", scope: "all" },
					{ resource: "product", action: "create", scope: "all" },
				],
			},
		});
		const variantProduct = await db.productCatalogEntry.create({
			data: {
				organizationId: (
					await db.productCatalogEntry.findUniqueOrThrow({
						where: { id: actor },
					})
				).organizationId,
				name: variantName,
				code: variantName,
				normalizedCode: variantName.toLowerCase(),
			},
		});
		const variantInput = {
			productId: variantProduct.id,
			version: 1,
			axes: previewInput.axes.map((axis) => ({
				...axis,
				specificationVersion: 1,
			})),
		};
		expect(
			(
				await rpc("previewVariants", {
					...previewInput,
					productId: variantProduct.id,
				})
			).status,
		).toBe(403);
		expect(
			(await rpc("createVariants", variantInput, true, false)).status,
		).toBe(401);
		expect((await rpc("createVariants", variantInput, true)).status).toBe(403);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "product", action: "read", scope: "all" },
					{ resource: "product", action: "update", scope: "all" },
				],
			},
		});
		expect(
			(
				await rpc(
					"createVariants",
					{
						...variantInput,
						axes: variantInput.axes.map((axis) => ({
							...axis,
							specificationVersion: 999,
						})),
					},
					true,
				)
			).status,
		).toBe(409);
		expect(
			(
				await rpc("previewVariants", {
					...previewInput,
					productId: variantProduct.id,
				})
			).status,
		).toBe(200);
		expect(
			(
				await rpc("previewVariants", {
					...previewInput,
					productId: "missing-product",
				})
			).status,
		).toBe(404);
		expect((await rpc("createVariants", variantInput, true)).status).toBe(200);
		const variantDetail = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({
							variants: z.array(
								z.object({
									position: z.number(),
									enabled: z.boolean(),
									selections: z.array(
										z.object({
											specification: z.object({ id: z.string() }),
											value: z.object({ name: z.string() }),
										}),
									),
								}),
							),
						}),
					}),
				}),
			])
			.parse(await (await rpc("detail", { id: variantProduct.id })).json());
		expect(
			variantDetail[0].result.data.variants.map((row) => row.position),
		).toEqual([0, 1]);
		expect(
			variantDetail[0].result.data.variants.map(
				(row) => row.selections[0]?.value.name,
			),
		).toEqual(["Red", "Blue"]);
		expect(
			variantDetail[0].result.data.variants.every(
				(row) =>
					row.enabled &&
					row.selections[0]?.specification.id ===
						specificationBody[0].result.data.id,
			),
		).toBe(true);
		expect(
			await db.productVariant.count({
				where: { productId: variantProduct.id },
			}),
		).toBe(2);
		expect(
			await db.productVariantSelection.count({
				where: { variant: { productId: variantProduct.id } },
			}),
		).toBe(2);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: variantProduct.id },
				})
			).version,
		).toBe(2);
		expect((await rpc("createVariants", variantInput, true)).status).toBe(409);
		const httpVariant = await db.productVariant.findFirstOrThrow({
			where: { productId: variantProduct.id },
			orderBy: { position: "asc" },
		});
		const disableVariant = {
			productId: variantProduct.id,
			productVersion: 2,
			id: httpVariant.id,
			version: 1,
			enabled: false,
		};
		expect(
			(await rpc("updateVariant", disableVariant, true, false)).status,
		).toBe(401);
		expect(
			(await rpc("updateVariant", { ...disableVariant, version: 99 }, true))
				.status,
		).toBe(409);
		expect((await rpc("updateVariant", disableVariant, true)).status).toBe(200);
		expect(
			(
				await db.productVariant.findUniqueOrThrow({
					where: { id: httpVariant.id },
				})
			).enabled,
		).toBe(false);
		expect((await rpc("updateVariant", disableVariant, true)).status).toBe(409);
		expect(
			(await rpc("createVariants", { ...variantInput, version: 2 }, true))
				.status,
		).toBe(409);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [{ resource: "product", action: "manage", scope: "all" }],
			},
		});
		expect(
			(
				await rpc(
					"deleteSpecification",
					{ id: variantInput.axes[0]?.specificationId, version: 1 },
					true,
				)
			).status,
		).toBe(409);
		expect(
			(
				await rpc(
					"deleteSpecificationValue",
					{
						id: variantInput.axes[0]?.specificationId,
						valueId: variantInput.axes[0]?.valueIds[0],
						version: 1,
					},
					true,
				)
			).status,
		).toBe(409);
		expect(
			(
				await db.productSpecification.findUniqueOrThrow({
					where: { id: specificationBody[0].result.data.id },
				})
			).version,
		).toBe(1);

		await db.productCatalogEntry.delete({ where: { id: variantProduct.id } });
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "product", action: "read", scope: "all" },
					{ resource: "product", action: "create", scope: "all" },
				],
			},
		});
		const previewResponse = await rpc("previewVariants", previewInput);
		expect(
			(await rpc("specificationOptions", { q: `${actor}-config` })).status,
		).toBe(200);
		expect((await rpc("specificationOptions", {}, false, false)).status).toBe(
			401,
		);
		expect(previewResponse.status).toBe(200);
		const previewBody = z
			.tuple([
				z.object({
					result: z.object({ data: z.object({ total: z.number() }) }),
				}),
			])
			.parse(await previewResponse.json());
		expect(previewBody[0].result.data.total).toBe(2);
		const atomicInput = {
			mode: "create",
			information: { name: atomicName },
			axes: variantInput.axes,
		};
		expect((await rpc("create", atomicInput, true, false)).status).toBe(401);
		expect(
			(
				await rpc(
					"create",
					{
						...atomicInput,
						axes: atomicInput.axes.map((axis) => ({
							...axis,
							specificationVersion: 999,
						})),
					},
					true,
				)
			).status,
		).toBe(409);
		expect(
			await db.productCatalogEntry.count({ where: { name: atomicName } }),
		).toBe(0);
		expect((await rpc("create", atomicInput, true)).status).toBe(200);
		const atomicProduct = await db.productCatalogEntry.findFirstOrThrow({
			where: { name: atomicName },
		});
		expect(
			await db.productVariant.count({ where: { productId: atomicProduct.id } }),
		).toBe(2);
		await db.productCatalogEntry.delete({ where: { id: atomicProduct.id } });
		expect(
			(
				await rpc("previewVariants", {
					axes: [
						{
							specificationId: previewInput.axes[0]?.specificationId,
							valueIds: ["not-this-specification"],
						},
					],
				})
			).status,
		).toBe(404);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [{ resource: "product", action: "manage", scope: "all" }],
			},
		});
		expect((await rpc("specifications", { q: `${actor}-config` })).status).toBe(
			200,
		);
		expect(
			(await rpc("specificationGroups", { q: `${actor}-config` })).status,
		).toBe(200);
		expect(
			(await rpc("createSpecification", specificationInput, true)).status,
		).toBe(409);
		const editSpecification = {
			id: specificationBody[0].result.data.id,
			version: 1,
			name: `${actor}-config-edited`,
			groupId: renameGroup.id,
		};
		expect(
			(await rpc("updateSpecification", editSpecification, true, false)).status,
		).toBe(401);
		expect(
			(await rpc("updateSpecification", editSpecification, true)).status,
		).toBe(200);
		expect(
			(await rpc("updateSpecification", editSpecification, true)).status,
		).toBe(409);
		const valueId = specificationBody[0].result.data.values[0]?.id;
		if (!valueId) throw new Error("HTTP fixture specification value missing");
		const editValue = {
			id: editSpecification.id,
			version: 2,
			valueId,
			name: "Crimson",
		};
		expect(
			(await rpc("updateSpecificationValue", editValue, true, false)).status,
		).toBe(401);
		expect(
			(await rpc("updateSpecificationValue", editValue, true)).status,
		).toBe(200);
		expect(
			(await rpc("updateSpecificationValue", editValue, true)).status,
		).toBe(409);
		const appendValue = { id: editSpecification.id, version: 3, name: "Green" };
		expect(
			(await rpc("createSpecificationValue", appendValue, true, false)).status,
		).toBe(401);
		expect(
			(await rpc("createSpecificationValue", appendValue, true)).status,
		).toBe(200);
		expect(
			(await rpc("createSpecificationValue", appendValue, true)).status,
		).toBe(409);
		const deleteValue = { id: editSpecification.id, version: 4, valueId };
		expect(
			(await rpc("deleteSpecificationValue", deleteValue, true, false)).status,
		).toBe(401);
		expect(
			(await rpc("deleteSpecificationValue", deleteValue, true)).status,
		).toBe(200);
		expect(
			(await rpc("deleteSpecificationValue", deleteValue, true)).status,
		).toBe(409);
		const deleteSpecification = { id: editSpecification.id, version: 5 };
		expect(
			(await rpc("deleteSpecification", deleteSpecification, true, false))
				.status,
		).toBe(401);
		expect(
			(
				await rpc(
					"deleteSpecification",
					{ ...deleteSpecification, version: 4 },
					true,
				)
			).status,
		).toBe(409);
		expect(
			(await rpc("deleteSpecification", deleteSpecification, true)).status,
		).toBe(200);
		expect(
			(await rpc("deleteSpecification", deleteSpecification, true)).status,
		).toBe(404);
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants ?? Prisma.JsonNull },
		});
		expect((await rpc("specifications", {})).status).toBe(403);
		expect(
			(await rpc("deleteSpecification", deleteSpecification, true)).status,
		).toBe(403);
		expect(
			(
				await rpc(
					"deleteSpecificationValue",
					{ ...deleteValue, version: 5 },
					true,
				)
			).status,
		).toBe(403);
		expect(
			(
				await rpc(
					"createSpecificationValue",
					{ ...appendValue, version: 4 },
					true,
				)
			).status,
		).toBe(403);
		expect(
			(
				await rpc(
					"updateSpecificationValue",
					{ ...editValue, version: 3 },
					true,
				)
			).status,
		).toBe(403);
		expect(
			(
				await rpc(
					"updateSpecification",
					{ ...editSpecification, version: 2 },
					true,
				)
			).status,
		).toBe(403);
		expect(
			(
				await rpc(
					"updateSpecificationGroup",
					{ ...renameGroup, version: 2 },
					true,
				)
			).status,
		).toBe(403);
		expect(
			(
				await rpc(
					"deleteSpecificationGroup",
					{ id: renameGroup.id, version: 2 },
					true,
				)
			).status,
		).toBe(403);
		expect((await rpc("list", { q: actor }, false, false)).status).toBe(401);
		expect((await rpc("detail", { id: actor }, false, false)).status).toBe(401);
		const detail = await rpc("detail", { id: actor });
		expect(detail.status).toBe(200);
		const detailBody = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({
							id: z.string(),
							version: z.number().int(),
							description: z.string(),
							notes: z.string(),
							link: z.string(),
						}),
					}),
				}),
			])
			.parse(await detail.json());
		expect(detailBody[0].result.data.id).toBe(actor);
		expect((await rpc("detail", { id: `${actor}-other` })).status).toBe(404);
		expect(
			(await rpc("detail", { id: actor, organizationId: "other" })).status,
		).toBe(400);
		const listed = await rpc("list", { q: actor });
		expect(listed.status).toBe(200);
		const body = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({ rows: z.array(z.object({ id: z.string() })) }),
					}),
				}),
			])
			.parse(await listed.json());
		expect(
			body[0].result.data.rows.map((row: { id: string }) => row.id),
		).toEqual([actor]);
		const product = await db.productCatalogEntry.findUniqueOrThrow({
			where: { id: actor },
		});
		const input = {
			mode: "update",
			id: actor,
			version: product.version,
			information: { name: product.name, code: `${actor}-http` },
		};
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "product", action: "read", scope: "all" },
					{ resource: "product", action: "update", scope: "all" },
				],
			},
		});
		expect((await rpc("update", input, true)).status).toBe(403);
		expect(
			await db.productCatalogEntry.findUniqueOrThrow({ where: { id: actor } }),
		).toEqual(product);
		await db.accessRole.update({ where: { id: actor }, data: { grants: [] } });
		expect((await rpc("list", { q: actor })).status).toBe(403);
		expect((await rpc("categoryCatalog", {})).status).toBe(403);
		expect(
			(
				await rpc(
					"saveCategoryCatalog",
					{ version: 2, nodes: categoryNodes },
					true,
				)
			).status,
		).toBe(403);
		expect(
			await db.productCategoryCatalog.findUniqueOrThrow({
				where: { organizationId: WORKSPACE_ID },
			}),
		).toEqual(updatedCategoryCatalog);
		expect(
			await db.accessAudit.count({
				where: { actorId: actor, action: "product.categoryCatalog.update" },
			}),
		).toBe(2);
		expect((await rpc("detail", { id: actor })).status).toBe(403);
		expect((await rpc("update", input, true)).status).toBe(403);
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants ?? Prisma.JsonNull },
		});
		expect((await rpc("update", input, true, false)).status).toBe(401);
		const saved = await rpc("update", input, true);
		expect(saved.status).toBe(200);
		const savedBody = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({ code: z.string(), version: z.number().int() }),
					}),
				}),
			])
			.parse(await saved.json());
		expect(savedBody[0].result.data.code).toBe(`${actor}-http`);
		expect(savedBody[0].result.data.version).toBe(product.version + 1);
		expect((await rpc("update", input, true)).status).toBe(409);
		expect((await rpc("create", creation, true, false)).status).toBe(401);
		expect((await rpc("create", creation, true)).status).toBe(403);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [{ resource: "product", action: "create", scope: "all" }],
			},
		});
		expect((await rpc("create", creation, true)).status).toBe(403);
		const createGrants = [
			{ resource: "product", action: "read", scope: "all" },
			{ resource: "product", action: "create", scope: "all" },
		];
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: createGrants },
		});
		const manualCreation = {
			...creation,
			information: { ...creation.information, code: `${actor}-manual` },
		};
		expect((await rpc("create", manualCreation, true)).status).toBe(403);
		for (const cost of [
			{ amount: "NaN", currency: "USD" },
			{ amount: "1" },
			{ amount: "1.1234567", currency: "USD" },
		])
			expect((await rpc("create", { ...creation, cost }, true)).status).toBe(
				400,
			);
		expect(
			(await rpc("create", { ...creation, organizationId: "other" }, true))
				.status,
		).toBe(400);
		const automatic = await rpc("create", creation, true);
		expect(automatic.status).toBe(200);
		const automaticBody = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({
							id: z.string(),
							code: z.string().regex(/^\d{8}$/),
							version: z.literal(1),
						}),
					}),
				}),
			])
			.parse(await automatic.json());
		expect(
			await db.productCatalogEntry.count({
				where: { id: automaticBody[0].result.data.id, name: creationName },
			}),
		).toBe(1);
		await db.productCategoryCatalog.update({
			where: { organizationId: WORKSPACE_ID },
			data: { nodes: categoryNodes },
		});
		const bundleCreation = {
			categoryId: categoryNode.id,
			categoryAttributes: [{ name: "Material", value: " Nomex\n " }],
			customAttributes: [
				{ name: "Material", value: " Nomex\n " },
				{ name: "Material", value: "" },
			],
			customs: {
				hsCode: "0101210000",
				englishName: "Customs test",
				rebateRate: "13.000001",
			},
			logistics: {
				product: {
					length: "10",
					width: "20",
					height: "30",
					volume: "0.123456",
				},
				packaging: { productCount: "1.23456789" },
				carton: { grossWeight: "999999999999.123456" },
			},
			cost: { amount: "77.000001", currency: "CNY" },
			mode: "create",
			information: { name: bundleName },
			pricing: {
				mode: "range",
				currency: "USD",
				minimum: "999999999999.123455",
				maximum: "999999999999.123456",
			},
			children: [
				{
					kind: "product",
					productId: automaticBody[0].result.data.id,
					productVersion: 1,
				},
			],
		};
		for (const pricing of [
			{ mode: "range", currency: "USD", minimum: "", maximum: "" },
			{
				mode: "tiered",
				currency: "USD",
				tiers: [{ minimumQuantity: "", amount: "" }],
			},
			{ mode: "fixed", currency: "USD", amount: "NaN" },
		])
			expect(
				(await rpc("create", { ...bundleCreation, pricing }, true)).status,
			).toBe(400);
		for (const logistics of [
			{ product: { volume: "NaN" }, packaging: {}, carton: {} },
			{ product: { volume: "0.0000001" }, packaging: {}, carton: {} },
			{ product: {}, packaging: { productCount: "1.123456789" }, carton: {} },
			{ product: {}, packaging: {}, carton: {}, hidden: true },
		])
			expect(
				(await rpc("create", { ...bundleCreation, logistics }, true)).status,
			).toBe(400);
		for (const customs of [
			{ vatRate: "100.000001" },
			{ rebateRate: "NaN" },
			{ hsCode: 123 },
			{ hidden: true },
			{ rebateRate: "0.0000001" },
		])
			expect(
				(await rpc("create", { ...bundleCreation, customs }, true)).status,
			).toBe(400);
		for (const customAttributes of [
			null,
			[{ name: "", value: "x" }],
			[{ name: "\t\u3000", value: "" }],
			[{ name: "x", value: 1 }],
			[{ name: "x", value: "", hidden: true }],
		])
			expect(
				(await rpc("create", { ...bundleCreation, customAttributes }, true))
					.status,
			).toBe(400);
		expect((await rpc("create", bundleCreation, true, false)).status).toBe(401);
		expect(
			(
				await rpc(
					"create",
					{
						...bundleCreation,
						children: [{ ...bundleCreation.children[0], productVersion: 999 }],
					},
					true,
				)
			).status,
		).toBe(409);
		expect(
			await db.productCatalogEntry.count({ where: { name: bundleName } }),
		).toBe(0);
		expect(
			(
				await rpc(
					"create",
					{ ...bundleCreation, categoryId: "missing-category" },
					true,
				)
			).status,
		).toBe(400);
		expect(
			await db.productCatalogEntry.count({ where: { name: bundleName } }),
		).toBe(0);
		await db.productCategoryCatalog.update({
			where: { organizationId: WORKSPACE_ID },
			data: { nodes: categoryNodes },
		});
		const bundleResponse = await rpc("create", bundleCreation, true);
		expect(bundleResponse.status).toBe(200);
		const bundleBody = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({ id: z.string(), isBundle: z.literal(true) }),
					}),
				}),
			])
			.parse(await bundleResponse.json());
		const bundleId = bundleBody[0].result.data.id;
		const creationAudit = await db.accessAudit.findFirstOrThrow({
			where: { actorId: actor, targetId: bundleId, action: "product.create" },
		});
		expect(creationAudit.after).toMatchObject({
			categoryAttributesProvided: true,
		});
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).categoryAttributes,
		).toEqual(bundleCreation.categoryAttributes);
		const categoryList = await rpc("list", {
			categoryId: categoryNode.id,
			q: bundleName,
			kind: "bundle",
			pageSize: 1,
		});
		expect(categoryList.status).toBe(200);
		const categoryListBody = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({
							total: z.literal(1),
							rows: z.array(z.object({ id: z.literal(bundleId) })).length(1),
						}),
					}),
				}),
			])
			.parse(await categoryList.json());
		expect(categoryListBody[0].result.data.rows[0]?.id).toBe(bundleId);
		for (const categoryId of [null, "missing-category"]) {
			const response = await rpc("list", { categoryId, q: bundleName });
			expect(response.status).toBe(200);
			const body = z
				.tuple([
					z.object({
						result: z.object({
							data: z.object({
								total: z.literal(0),
								rows: z.array(z.unknown()).length(0),
							}),
						}),
					}),
				])
				.parse(await response.json());
			expect(body[0].result.data.total).toBe(0);
		}
		expect((await rpc("list", { categoryId: "" })).status).toBe(400);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).categoryId,
		).toBe(categoryNode.id);
		const bundleDetailResponse = await rpc("detail", { id: bundleId });
		expect(bundleDetailResponse.status).toBe(200);
		const bundleDetailBody = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({
							pricing: productPricing,
							cost: productCost,
							logistics: productLogistics,
							customs: productCustoms,
							customAttributes: productCustomAttributes,
							categoryId: z.literal(categoryNode.id),
							bundleItems: z.array(
								z.object({
									childProductId: z.string(),
									childVariantId: z.null(),
									productVersion: z.literal(1),
									costPriceSnapshot: z.literal("999999999999.123456"),
									costCurrencySnapshot: z.literal("USD"),
								}),
							),
						}),
					}),
				}),
			])
			.parse(await bundleDetailResponse.json());
		expect(
			bundleDetailBody[0].result.data.bundleItems.map(
				(item) => item.childProductId,
			),
		).toEqual([automaticBody[0].result.data.id]);
		expect(bundleDetailBody[0].result.data.pricing).toMatchObject(
			bundleCreation.pricing,
		);
		expect(bundleDetailBody[0].result.data.logistics).toEqual(
			productLogistics.parse(bundleCreation.logistics),
		);
		expect(bundleDetailBody[0].result.data.customs).toEqual(
			productCustoms.parse(bundleCreation.customs),
		);
		const priceUpdate = {
			customAttributes: [{ name: "Edited attribute", value: "保存值" }],
			customs: {
				hsCode: "000001",
				chineseName: "报关测试",
				vatRate: "0.000001",
			},
			logistics: { product: { volume: "0.654321" }, packaging: {}, carton: {} },
			cost: { amount: "55.123456", currency: "USD" },
			mode: "update",
			id: bundleId,
			version: 1,
			information: { name: bundleName },
			pricing: {
				mode: "tiered",
				currency: "EUR",
				minimumOrderQuantity: "0.000001",
				tiers: [
					{ minimumQuantity: "1", amount: "3.123456" },
					{ minimumQuantity: "10", amount: "2.123456" },
				],
			},
		};
		expect((await rpc("update", priceUpdate, true)).status).toBe(403);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					...createGrants,
					{ resource: "product", action: "update", scope: "all" },
				],
			},
		});
		expect((await rpc("update", priceUpdate, true)).status).toBe(200);
		expect(
			(await rpc("update", { ...priceUpdate, pricing: null }, true)).status,
		).toBe(409);
		const tierDetailResponse = await rpc("detail", { id: bundleId });
		const tierDetail = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({
							version: z.literal(2),
							customAttributes: productCustomAttributes,
							customs: productCustoms,
							pricing: productPricing,
							cost: productCost,
							logistics: productLogistics,
						}),
					}),
				}),
			])
			.parse(await tierDetailResponse.json());
		expect(tierDetail[0].result.data.pricing).toMatchObject(
			priceUpdate.pricing,
		);
		expect(tierDetail[0].result.data.cost).toEqual(priceUpdate.cost);
		expect(bundleDetailBody[0].result.data.customAttributes).toEqual(
			bundleCreation.customAttributes,
		);
		expect(tierDetail[0].result.data.customAttributes).toEqual(
			priceUpdate.customAttributes,
		);
		expect(tierDetail[0].result.data.customs).toEqual(
			productCustoms.parse(priceUpdate.customs),
		);
		expect(tierDetail[0].result.data.logistics).toEqual(
			productLogistics.parse(priceUpdate.logistics),
		);
		await db.accessRole.update({ where: { id: actor }, data: { grants: [] } });
		expect(
			(
				await rpc(
					"update",
					{
						...priceUpdate,
						version: 2,
						pricing: null,
						cost: null,
						logistics: null,
						customs: null,
						customAttributes: [
							{ name: "Revoked change", value: "Must not persist" },
						],
						categoryAttributes: [
							{ name: "Material", value: "Revoked template change" },
						],
					},
					true,
				)
			).status,
		).toBe(403);
		expect(
			await db.productPriceTier.count({ where: { productId: bundleId } }),
		).toBe(2);
		expect((await rpc("detail", { id: bundleId })).status).toBe(403);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).costPrice?.toString(),
		).toBe("55.123456");
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).logistics,
		).toEqual(productLogistics.parse(priceUpdate.logistics));
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).customs,
		).toEqual(productCustoms.parse(priceUpdate.customs));
		expect((await rpc("create", bundleCreation, true)).status).toBe(403);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).categoryAttributes,
		).toEqual(bundleCreation.categoryAttributes);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).customAttributes,
		).toEqual(priceUpdate.customAttributes);
		expect(
			await db.productCatalogEntry.count({ where: { name: bundleName } }),
		).toBe(1);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					...createGrants,
					{ resource: "product", action: "update", scope: "all" },
				],
			},
		});
		const attributesUpdate = {
			mode: "update",
			id: bundleId,
			version: 2,
			information: { name: bundleName },
		};
		expect((await rpc("update", attributesUpdate, true)).status).toBe(200);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).categoryAttributes,
		).toEqual(bundleCreation.categoryAttributes);
		expect(
			(
				await rpc(
					"update",
					{
						...attributesUpdate,
						version: 3,
						categoryAttributes: [
							{ name: "Unknown template field", value: "x" },
						],
					},
					true,
				)
			).status,
		).toBe(400);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).categoryId,
		).toBe(categoryNode.id);
		expect(
			(
				await rpc(
					"update",
					{ ...attributesUpdate, version: 3, categoryId: "missing-category" },
					true,
				)
			).status,
		).toBe(400);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).version,
		).toBe(3);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).customAttributes,
		).toEqual(priceUpdate.customAttributes);
		expect(
			(await rpc("update", { ...attributesUpdate, customAttributes: [] }, true))
				.status,
		).toBe(409);
		expect(
			(
				await rpc(
					"update",
					{
						...attributesUpdate,
						version: 3,
						customAttributes: [{ name: "", value: "x" }],
					},
					true,
				)
			).status,
		).toBe(400);
		expect(
			(
				await rpc(
					"update",
					{
						...attributesUpdate,
						version: 3,
						customAttributes: [],
						categoryId: null,
					},
					true,
				)
			).status,
		).toBe(200);
		const clearedResponse = await rpc("detail", { id: bundleId });
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).categoryAttributes,
		).toEqual([]);
		expect(
			(
				await db.productCatalogEntry.findUniqueOrThrow({
					where: { id: bundleId },
				})
			).categoryId,
		).toBeNull();
		expect(clearedResponse.status).toBe(200);
		const cleared = z
			.tuple([
				z.object({
					result: z.object({
						data: z.object({
							customAttributes: productCustomAttributes,
							version: z.literal(4),
						}),
					}),
				}),
			])
			.parse(await clearedResponse.json());
		expect(cleared[0].result.data.customAttributes).toEqual([]);
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: createGrants },
		});
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					...createGrants,
					{ resource: "product", action: "edit_code_create", scope: "all" },
				],
			},
		});
		expect((await rpc("create", manualCreation, true)).status).toBe(200);
		expect((await rpc("create", manualCreation, true)).status).toBe(409);
		await db.accessRole.update({ where: { id: actor }, data: { grants: [] } });
		expect((await rpc("create", creation, true)).status).toBe(403);
		expect(
			await db.productCatalogEntry.count({ where: { name: creationName } }),
		).toBe(2);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [{ resource: "product", action: "update", scope: "all" }],
			},
		});
		expect((await rpc("detail", { id: actor })).status).toBe(403);
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: [{ resource: "product", action: "read", scope: "all" }] },
		});
		expect((await rpc("detail", { id: actor })).status).toBe(200);
		expect(
			(await rpc("update", { ...input, version: product.version + 1 }, true))
				.status,
		).toBe(403);
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants ?? Prisma.JsonNull },
		});
		await db.session.deleteMany({ where: { userId: actor } });
		expect((await rpc("list", { q: actor })).status).toBe(401);
		expect((await rpc("detail", { id: actor })).status).toBe(401);
		expect((await rpc("update", input, true)).status).toBe(401);
		expect((await rpc("create", creation, true)).status).toBe(401);
		expect((await rpc("specifications", {})).status).toBe(401);
		expect((await rpc("specificationOptions", {})).status).toBe(401);
		expect(
			(await rpc("createSpecificationGroup", { name: actor }, true)).status,
		).toBe(401);
	} finally {
		await app.close();
		if (categoryCatalogCreated)
			await db.productCategoryCatalog.delete({
				where: { organizationId: WORKSPACE_ID },
			});
		await db.accessAudit.deleteMany({
			where: { actorId: actor, action: "product.categoryCatalog.update" },
		});
		const bundleIds = await db.productCatalogEntry.findMany({
			where: { name: bundleName },
			select: { id: true },
		});
		await db.accessAudit.deleteMany({
			where: {
				actorId: actor,
				targetId: { in: bundleIds.map((row) => row.id) },
			},
		});
		await db.productCatalogEntry.deleteMany({ where: { name: bundleName } });
		await db.productCatalogEntry.deleteMany({ where: { name: variantName } });
		await db.productCatalogEntry.deleteMany({ where: { name: atomicName } });
		await db.productSpecification.deleteMany({
			where: { name: { startsWith: `${actor}-config` } },
		});
		await db.productSpecificationGroup.deleteMany({
			where: { name: { startsWith: `${actor}-config-group` } },
		});
		await db.accessAudit.deleteMany({
			where: {
				actorId: actor,
				action: {
					in: [
						"product.variants.create",
						"product.variant.update",
						"product.specification.create",
						"product.specification.update",
						"product.specificationValue.update",
						"product.specificationValue.create",
						"product.specificationValue.delete",
						"product.specification.delete",
						"product.specificationGroup.create",
						"product.specificationGroup.update",
						"product.specificationGroup.delete",
					],
				},
			},
		});
		await db.productCatalogEntry.deleteMany({ where: { name: creationName } });
		await db.accessAudit.deleteMany({
			where: { actorId: actor, action: "product.create" },
		});
		const organization = await db.productCatalogEntry.findUniqueOrThrow({
			where: { id: actor },
			select: { organizationId: true },
		});
		if (originalSequence)
			await db.productNumberSequence.update({
				where: { organizationId: organization.organizationId },
				data: { lastValue: originalSequence.lastValue },
			});
		else
			await db.productNumberSequence.deleteMany({
				where: { organizationId: organization.organizationId },
			});
		await db.session.deleteMany({ where: { userId: actor } });
		await db.account.deleteMany({ where: { id: `${actor}-credential` } });
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants ?? Prisma.JsonNull },
		});
	}
}
