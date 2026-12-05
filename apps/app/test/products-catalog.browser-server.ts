import { productCustomAttributes } from "../../api/src/products/product-attributes.contracts";
import { productCustoms } from "../../api/src/products/product-customs.contracts";
import {
	type ProductLogistics,
	productLogistics,
} from "../../api/src/products/product-logistics.contracts";
import {
	type ProductCost,
	type ProductPricing,
	productCost,
	productPricing,
} from "../../api/src/products/product-pricing.contracts";
import { productVariantCombinations } from "../../api/src/products/product-variant-combinations";

function fixtureLogistics(): ProductLogistics | null {
	return process.argv.includes("--logistics")
		? productLogistics.parse({
				product: {
					length: "10",
					width: "20",
					height: "30",
					volume: "0.123456",
				},
				packaging: { productCount: "12" },
				carton: { grossWeight: "123.123456" },
			})
		: null;
}

function fixturePricing(): ProductPricing | null {
	return process.argv.includes("--pricing")
		? {
				mode: "fixed",
				currency: "USD",
				amount: "123.123456",
				minimumOrderQuantity: "10",
			}
		: null;
}

function fixtureCost(): ProductCost | null {
	return process.argv.includes("--cost")
		? { amount: "123.123456", currency: "USD" }
		: null;
}

const build = await Bun.build({
	entrypoints: [
		new URL("./products-catalog.browser.tsx", import.meta.url).pathname.replace(
			/^\/([A-Z]:)/,
			"$1",
		),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw new Error("Fixture bundle missing");
const styles = Bun.file(
	new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
);
const variantDetails: {
	notes: string;
	description: string;
	costPrice: string | null;
	costCurrency: string | null;
} = { notes: "", description: "", costPrice: null, costCurrency: null };
type BundleItem = {
	id: string;
	position: number;
	childProductId: string;
	childVariantId: string | null;
	productVersion: number;
	variantVersion: number | null;
	codeSnapshot: string;
	nameSnapshot: string;
	costPriceSnapshot: string | null;
	costCurrencySnapshot: string | null;
	variant: {
		selections: { specification: { name: string }; value: { name: string } }[];
	} | null;
};
if (process.argv.includes("--variant-cost"))
	Object.assign(variantDetails, {
		notes: "已保存的规格备注",
		description: "已保存的规格描述",
		costPrice: "12.34",
		costCurrency: "USD",
	});
const product = {
	categoryId: (process.argv.includes("--category-attributes")
		? "wheat"
		: null) as string | null,
	categoryAttributes: (process.argv.includes("--category-attributes")
		? [
				{ name: "Brand Name", value: "INGCHO" },
				{ name: "Style", value: "" },
				...(process.argv.includes("--retired-category-attribute")
					? [{ name: "Legacy template field", value: "保留原值" }]
					: []),
			]
		: []) as { name: string; value: string }[],
	id: "fixture-product",
	code: "P0001",
	name: "ESR TUBE",
	pricing: fixturePricing(),
	cost: fixtureCost(),
	logistics: fixtureLogistics(),
	customAttributes: process.argv.includes("--attributes")
		? [
				{ name: "Material", value: "Nomex" },
				{ name: "验收属性", value: "未保存草稿" },
			]
		: [],
	customs: process.argv.includes("--customs")
		? productCustoms.parse({
				hsCode: "0101210000",
				chineseName: "报关产品",
				englishName: "Customs product",
				rebateRate: "13.000001",
				vatRate: "0.000001",
			})
		: null,
	chineseName: "采血管",
	model: "Black tube",
	description: "产品描述",
	notes: "验收备注",
	link: "https://example.test/product",
	isBundle: process.argv.includes("--bundle"),
	bundleItems: ((): BundleItem[] =>
		process.argv.includes("--bundle")
			? [
					{
						id: "bundle-item-red",
						position: 0,
						childProductId: "child-product",
						childVariantId: "child-red",
						productVersion: 1,
						variantVersion: 1,
						codeSnapshot: "CHILD-01",
						nameSnapshot: "子产品验收名称",
						costPriceSnapshot: "123.123456",
						costCurrencySnapshot: "USD",
						variant: {
							selections: [
								{ specification: { name: "颜色" }, value: { name: "红色" } },
							],
						},
					},
				]
			: [])(),
	variants: process.argv.includes("--variants")
		? [
				{
					id: "variant-red",
					...variantDetails,
					position: 0,
					enabled: true,
					version: 1,
					selections: [
						{
							specification: { id: "fixture-color", name: "颜色", version: 1 },
							value: { id: "fixture-red", name: "红色" },
						},
					],
				},
				{
					id: "variant-blue",
					...variantDetails,
					position: 1,
					enabled: false,
					version: 1,
					selections: [
						{
							specification: { id: "fixture-color", name: "颜色", version: 1 },
							value: { id: "fixture-blue", name: "蓝色" },
						},
					],
				},
			]
		: [],
	version: 1,
	createdAt: new Date().toISOString(),
	updatedAt: new Date().toISOString(),
};
const candidates = process.argv.includes("--bundle-candidates")
	? Array.from({ length: 21 }, (_, index) => ({
			...product,
			id: `plain-${index + 1}`,
			code: `PLAIN-${index + 1}`,
			name: `普通子产品 ${index + 1}`,
			isBundle: false,
			bundleItems: [],
			variants: [],
		}))
	: [];
let conflict = process.argv.includes("--conflict");
const readOnly = process.argv.includes("--read-only");
const createOnly = process.argv.includes("--create-only");
const createCode = process.argv.includes("--create-code");
let createError = process.argv.includes("--create-error-once");
let createRequests = 0;
let bundleConflict = process.argv.includes("--bundle-conflict-once");
let createSpecificationConflict = process.argv.includes(
	"--create-specification-conflict-once",
);
let variantError = process.argv.includes("--variant-error-once");
let variantRequests = 0;
let variantUpdateError = process.argv.includes("--variant-update-error-once");
let variantUpdateRequests = 0;
let variantUpdateConflict = process.argv.includes(
	"--variant-update-conflict-once",
);
const created = new Map<string, typeof product>();
const configuration = process.argv.includes("--configuration");
let specificationError = process.argv.includes("--specification-error-once");
let valueError = process.argv.includes("--value-error-once");
let groupConflict = process.argv.includes("--group-conflict-once");
const groupDeleteRejected = process.argv.includes("--group-delete-rejected");
const specificationGroups = new Map(
	Array.from({ length: 101 }, (_, index) => {
		const id = `group-${index + 1}`;
		return [
			id,
			{
				id,
				name: `规格分组 ${String(index + 1).padStart(3, "0")}`,
				version: 1,
			},
		];
	}),
);
const specifications = new Map<
	string,
	{
		id: string;
		name: string;
		version: number;
		group: { id: string; name: string } | null;
		values: { id: string; name: string; position: number }[];
	}
>();
let updates = 0;
if (process.argv.includes("--specification-edit"))
	specifications.set("specification-edit", {
		id: "specification-edit",
		name: "验收规格类型",
		version: 1,
		group: { id: "group-1", name: "规格分组 001" },
		values: [
			{ id: "value-red", name: "红色", position: 0 },
			{ id: "value-blue", name: "蓝色", position: 1 },
		],
	});
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	async fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/shutdown" && request.method === "POST") {
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 50);
			return Response.json({ stopped: true });
		}
		if (url.pathname === "/state")
			return Response.json({
				product,
				variantRequests,
				createRequests,
				variantUpdateRequests,
				updates,
				created: [...created.values()],
				specifications: [...specifications.values()],
				specificationGroups: [...specificationGroups.values()],
			});
		if (url.pathname === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/styles.css")
			return new Response(styles, { headers: { "content-type": "text/css" } });
		if (url.pathname === "/")
			return new Response(
				'<!doctype html><html lang="zh"><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><title>Product acceptance</title><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
				{ headers: { "content-type": "text/html" } },
			);
		if (!url.pathname.startsWith("/api/trpc/"))
			return new Response("Not found", { status: 404 });
		const payload =
			request.method === "POST"
				? await request.json()
				: JSON.parse(url.searchParams.get("input") ?? "{}");
		const names = url.pathname.slice("/api/trpc/".length).split(",");
		if (
			(process.argv.includes("--create-delay") &&
				names.includes("products.create")) ||
			(process.argv.includes("--detail-delay") &&
				names.some((name) =>
					[
						"products.update",
						"products.updateVariant",
						"products.createVariants",
					].includes(name),
				))
		)
			await Bun.sleep(10000);
		const results = names.map((name, index) => {
			const input = payload[String(index)] ?? {};
			if (name === "access.me")
				return {
					result: {
						data: {
							userId: "fixture",
							enabled: true,
							systemRole: "member",
							grants: (configuration
								? ["manage"]
								: readOnly
									? ["read"]
									: [
											"read",
											...(createOnly ? [] : ["update"]),
											"create",
											...(createCode ? ["edit_code_create"] : []),
										]
							).map((action) => ({
								resource: "product",
								action,
								scope: "all",
							})),
						},
					},
				};
			if (
				name === "products.specifications" ||
				name === "products.specificationOptions" ||
				name === "products.specificationGroups"
			) {
				const rows = (
					name !== "products.specificationGroups"
						? [...specifications.values()]
						: [...specificationGroups.values()]
				).filter((row) => !input.q || row.name.includes(input.q));
				return {
					result: {
						data: {
							rows: rows.slice(
								(input.page - 1) * input.pageSize,
								input.page * input.pageSize,
							),
							total: rows.length,
						},
					},
				};
			}
			if (name === "products.createSpecificationGroup") {
				const id = `group-${specificationGroups.size + 1}`;
				const row = { id, name: input.name, version: 1 };
				specificationGroups.set(id, row);
				return { result: { data: row } };
			}
			if (
				name === "products.updateSpecificationGroup" ||
				name === "products.deleteSpecificationGroup"
			) {
				const row = specificationGroups.get(input.id);
				if (
					row &&
					groupConflict &&
					name === "products.updateSpecificationGroup"
				) {
					groupConflict = false;
					row.version += 1;
					row.name = "其他成员已改名";
				}
				const used = [...specifications.values()].some(
					(item) => item.group?.id === input.id,
				);
				if (
					!row ||
					row.version !== input.version ||
					(name === "products.deleteSpecificationGroup" &&
						(used || groupDeleteRejected))
				) {
					return {
						error: {
							message:
								name === "products.deleteSpecificationGroup" &&
								(used || groupDeleteRejected)
									? "规格分组仍有规格，不能删除"
									: "分组版本已变化，请重新读取",
							code: -32009,
							data: { code: "CONFLICT", httpStatus: 409, path: name },
						},
					};
				}
				if (name === "products.deleteSpecificationGroup") {
					specificationGroups.delete(row.id);
					return { result: { data: { id: row.id } } };
				}
				row.name = input.name;
				row.version += 1;
				for (const item of specifications.values()) {
					if (item.group?.id === row.id) item.group.name = row.name;
				}
				return { result: { data: row } };
			}
			if (name === "products.createSpecification") {
				if (specificationError) {
					specificationError = false;
					return {
						error: {
							message: "规格保存失败测试",
							code: -32603,
							data: {
								code: "INTERNAL_SERVER_ERROR",
								httpStatus: 500,
								path: name,
							},
						},
					};
				}
				const id = `specification-${specifications.size + 1}`;
				const group = input.groupId
					? specificationGroups.get(input.groupId)
					: null;
				const row = {
					id,
					name: input.name,
					version: 1,
					group: group ? { id: group.id, name: group.name } : null,
					values: input.values.map((value: string, position: number) => ({
						id: `${id}-value-${position}`,
						name: value,
						position,
					})),
				};
				specifications.set(id, row);
				return { result: { data: row } };
			}
			if (name === "products.deleteSpecification") {
				const row = specifications.get(input.id);
				if (valueError || !row || row.version !== input.version) {
					valueError = false;
					return {
						error: {
							message: "规格类型删除失败测试",
							code: -32009,
							data: { code: "CONFLICT", httpStatus: 409, path: name },
						},
					};
				}
				specifications.delete(input.id);
				return { result: { data: { id: row.id } } };
			}
			if (name === "products.deleteSpecificationValue") {
				const row = specifications.get(input.id);
				if (
					valueError ||
					!row ||
					row.version !== input.version ||
					row.values.length <= 1 ||
					!row.values.some((value) => value.id === input.valueId)
				) {
					valueError = false;
					return {
						error: {
							message: "规格值删除失败测试",
							code: -32009,
							data: { code: "CONFLICT", httpStatus: 409, path: name },
						},
					};
				}
				row.values = row.values
					.filter((value) => value.id !== input.valueId)
					.map((value, position) => ({ ...value, position }));
				row.version += 1;
				return {
					result: {
						data: {
							specification: { id: row.id, version: row.version },
							valueId: input.valueId,
						},
					},
				};
			}
			if (name === "products.createSpecificationValue") {
				const row = specifications.get(input.id);
				if (valueError || !row || row.version !== input.version) {
					valueError = false;
					return {
						error: {
							message: "规格值保存失败测试",
							code: -32603,
							data: {
								code: "INTERNAL_SERVER_ERROR",
								httpStatus: 500,
								path: name,
							},
						},
					};
				}
				const value = {
					id: `value-${row.values.length}`,
					name: input.name,
					position: row.values.length,
				};
				row.values.push(value);
				row.version += 1;
				return {
					result: {
						data: {
							specification: { id: row.id, version: row.version },
							value,
						},
					},
				};
			}
			if (name === "products.updateSpecificationValue") {
				const row = specifications.get(input.id);
				const value = row?.values.find((item) => item.id === input.valueId);
				if (valueError || !row || !value || row.version !== input.version) {
					valueError = false;
					return {
						error: {
							message: "规格值保存失败测试",
							code: -32603,
							data: {
								code: "INTERNAL_SERVER_ERROR",
								httpStatus: 500,
								path: name,
							},
						},
					};
				}
				value.name = input.name;
				row.version += 1;
				return {
					result: {
						data: {
							specification: { id: row.id, version: row.version },
							value,
						},
					},
				};
			}
			if (name === "products.updateSpecification") {
				const row = specifications.get(input.id);
				if (!row || row.version !== input.version)
					return {
						error: {
							message: "规格版本已变化",
							code: -32009,
							data: { code: "CONFLICT", httpStatus: 409, path: name },
						},
					};
				const group = input.groupId
					? specificationGroups.get(input.groupId)
					: null;
				row.name = input.name;
				row.version += 1;
				row.group = group ? { id: group.id, name: group.name } : null;
				return { result: { data: row } };
			}
			if (name === "products.list") {
				const rows = [...created.values(), product, ...candidates].filter(
					(row) =>
						(input.categoryId === undefined ||
							("categoryId" in row ? row.categoryId : null) ===
								input.categoryId) &&
						(!input.q ||
							JSON.stringify(row)
								.toLowerCase()
								.includes(input.q.toLowerCase())) &&
						(input.kind === "bundle"
							? row.isBundle
							: input.kind === "children"
								? !row.isBundle
								: input.kind === "plain"
									? !row.isBundle && row.variants.length === 0
									: input.kind === "multiple"
										? !row.isBundle && row.variants.length > 0
										: true),
				);
				return {
					result: {
						data: {
							rows: rows
								.slice((input.page - 1) * 20, input.page * 20)
								.map((row) => ({
									...row,
									_count: { variants: row.variants.length },
								})),
							total: rows.length,
						},
					},
				};
			}
			if (name === "products.previewVariants") {
				const rows = productVariantCombinations(input.axes).map((combination) =>
					combination.map((selection) => {
						const specification = specifications.get(selection.specificationId);
						const value = specification?.values.find(
							(entry) => entry.id === selection.valueId,
						);
						if (!specification || !value)
							throw new Error("Fixture specification missing");
						return {
							specificationId: specification.id,
							specificationName: specification.name,
							specificationVersion: specification.version,
							valueId: value.id,
							valueName: value.name,
						};
					}),
				);
				return { result: { data: { rows, total: rows.length } } };
			}
			if (name === "products.createVariants") {
				variantRequests++;
				if (variantError) {
					variantError = false;
					return {
						error: {
							message: "测试规格保存失败",
							code: -32603,
							data: {
								code: "INTERNAL_SERVER_ERROR",
								httpStatus: 500,
								path: name,
							},
						},
					};
				}
				product.variants = productVariantCombinations(input.axes).map(
					(combination, position) => ({
						id: `saved-variant-${position}`,
						...variantDetails,
						position,
						enabled: true,
						version: 1,
						selections: combination.map((selection) => {
							const specification = specifications.get(
								selection.specificationId,
							);
							const value = specification?.values.find(
								(entry) => entry.id === selection.valueId,
							);
							if (!specification || !value)
								throw new Error("Fixture specification missing");
							return {
								specification: {
									id: specification.id,
									name: specification.name,
									version: specification.version,
								},
								value: { id: value.id, name: value.name },
							};
						}),
					}),
				);
				product.version++;
				return {
					result: {
						data: {
							productId: product.id,
							version: product.version,
							rows: product.variants.map(
								({ id, position, enabled, version }) => ({
									id,
									position,
									enabled,
									version,
								}),
							),
						},
					},
				};
			}
			if (name === "products.updateVariant") {
				variantUpdateRequests++;
				if (variantUpdateError) {
					variantUpdateError = false;
					return {
						error: {
							message: "测试规格状态保存失败",
							code: -32603,
							data: {
								code: "INTERNAL_SERVER_ERROR",
								httpStatus: 500,
								path: name,
							},
						},
					};
				}
				const row = product.variants.find((variant) => variant.id === input.id);
				if (row && variantUpdateConflict) {
					variantUpdateConflict = false;
					row.notes = "其他成员更新的规格备注";
					row.version++;
					product.version++;
				}
				if (
					!row ||
					input.productVersion !== product.version ||
					input.version !== row.version
				)
					return {
						error: {
							message: "规格明细已更新",
							code: -32009,
							data: { code: "CONFLICT", httpStatus: 409, path: name },
						},
					};
				row.enabled = input.enabled ?? row.enabled;
				row.notes = input.notes ?? row.notes;
				row.description = input.description ?? row.description;
				if (input.cost !== undefined) {
					row.costPrice = input.cost?.amount ?? null;
					row.costCurrency = input.cost?.currency ?? null;
				}
				row.version++;
				product.version++;
				return {
					result: {
						data: {
							id: row.id,
							enabled: row.enabled,
							version: row.version,
							productVersion: product.version,
						},
					},
				};
			}
			if (name === "products.categoryCatalog")
				return {
					result: {
						data: {
							version: 1,
							nodes: [
								{
									id: "agriculture",
									name: "Agriculture (农业)",
									parentId: null,
									attributeNames: [],
								},
								{
									id: "grain",
									name: "Grain (谷物)",
									parentId: "agriculture",
									attributeNames: [],
								},
								{
									id: "wheat",
									name: "Wheat (小麦)",
									parentId: "grain",
									attributeNames: ["Brand Name", "Style", "Cultivation Type"],
									attributeChoices: [
										{ name: "Style", options: ["Dried", "Fresh", "Frozen"] },
										{
											name: "Cultivation Type",
											options: ["Other", "Common", "GMO", "Organic"],
										},
									],
								},
							],
						},
					},
				};
			if (name === "products.detail")
				return {
					result: {
						data:
							created.get(input.id) ??
							candidates.find((row) => row.id === input.id) ??
							product,
					},
				};
			if (name === "products.create") {
				createRequests++;
				if (createError) {
					createError = false;
					return {
						error: {
							message: "测试保存失败",
							code: -32603,
							data: {
								code: "INTERNAL_SERVER_ERROR",
								httpStatus: 500,
								path: name,
							},
						},
					};
				}
				if (readOnly || (input.information.code && !createCode))
					return {
						error: {
							message: "Fixture denied",
							code: -32003,
							data: { code: "FORBIDDEN", httpStatus: 403, path: name },
						},
					};
				const id = `created-${created.size + 1}`;
				if (input.axes && createSpecificationConflict) {
					createSpecificationConflict = false;
					const specification = specifications.get(
						input.axes[0]?.specificationId,
					);
					if (specification) specification.version++;
				}
				if (
					input.axes?.some(
						(axis: { specificationId: string; specificationVersion: number }) =>
							specifications.get(axis.specificationId)?.version !==
							axis.specificationVersion,
					)
				)
					return {
						error: {
							message: "规格已更新，请重新预览",
							code: -32009,
							data: { code: "CONFLICT", httpStatus: 409, path: name },
						},
					};
				const bundleItems: BundleItem[] = [];
				if (input.children?.length && bundleConflict) {
					bundleConflict = false;
					const source = [product, ...candidates].find(
						(row) => row.id === input.children[0].productId,
					);
					if (source) {
						source.version++;
						source.name = `${source.name} 已更新`;
					}
				}
				for (const child of input.children ?? []) {
					const source = [product, ...candidates, ...created.values()].find(
						(row) => row.id === child.productId,
					);
					const variant = source?.variants.find(
						(row) => row.id === child.variantId,
					);
					if (
						!source ||
						source.isBundle ||
						source.version !== child.productVersion ||
						(child.kind === "variant"
							? !variant?.enabled || variant.version !== child.variantVersion
							: source.variants.length > 0)
					)
						return {
							error: {
								message: "组合子项已更新",
								code: -32009,
								data: { code: "CONFLICT", httpStatus: 409, path: name },
							},
						};
					bundleItems.push({
						id: `${id}-child-${bundleItems.length}`,
						position: bundleItems.length,
						childProductId: source.id,
						childVariantId: variant?.id ?? null,
						productVersion: source.version,
						variantVersion: variant?.version ?? null,
						codeSnapshot: source.code,
						nameSnapshot: source.name,
						costPriceSnapshot: variant
							? variant.costPrice
							: (source.cost?.amount ?? null),
						costCurrencySnapshot: variant
							? variant.costCurrency
							: (source.cost?.currency ?? null),
						variant: variant ? { selections: variant.selections } : null,
					});
				}
				const row = {
					...product,
					...input.information,
					categoryId: input.categoryId ?? null,
					categoryAttributes: input.categoryAttributes ?? [],
					isBundle: input.children !== undefined,
					pricing: input.pricing ? productPricing.parse(input.pricing) : null,
					cost: input.cost ? productCost.parse(input.cost) : null,
					customs: input.customs ? productCustoms.parse(input.customs) : null,
					customAttributes: productCustomAttributes.parse(
						input.customAttributes ?? [],
					),
					logistics: input.logistics
						? productLogistics.parse(input.logistics)
						: null,
					bundleItems,
					id,
					code:
						input.information.code || String(created.size + 1).padStart(8, "0"),
					version: 1,
					variants: input.axes
						? productVariantCombinations(input.axes).map(
								(combination, position) => ({
									...variantDetails,
									id: `${id}-variant-${position}`,
									position,
									enabled: true,
									version: 1,
									selections: combination.map((selection) => {
										const specification = specifications.get(
											selection.specificationId,
										);
										const value = specification?.values.find(
											(entry) => entry.id === selection.valueId,
										);
										if (!specification || !value)
											throw new Error("Fixture specification missing");
										return {
											specification: {
												id: specification.id,
												name: specification.name,
												version: specification.version,
											},
											value: { id: value.id, name: value.name },
										};
									}),
								}),
							)
						: [],
				};
				created.set(id, row);
				return { result: { data: row } };
			}
			if (name === "products.update") {
				if (conflict) {
					conflict = false;
					if (!process.argv.includes("--conflict-same-version"))
						product.version++;
					return {
						error: {
							message: "产品已更新，请重新加载",
							code: -32009,
							data: { code: "CONFLICT", httpStatus: 409, path: name },
						},
					};
				}
				if (
					readOnly ||
					input.version !== product.version ||
					input.information.code !== undefined
				)
					return {
						error: {
							message: "Fixture denied",
							code: -32003,
							data: { code: "FORBIDDEN", httpStatus: 403, path: name },
						},
					};
				Object.assign(product, input.information, {
					...(input.categoryAttributes !== undefined
						? { categoryAttributes: input.categoryAttributes }
						: {}),
					...(input.categoryId !== undefined
						? { categoryId: input.categoryId }
						: {}),
					...(input.customAttributes !== undefined
						? {
								customAttributes: productCustomAttributes.parse(
									input.customAttributes,
								),
							}
						: {}),
					...(input.customs !== undefined
						? {
								customs:
									input.customs === null
										? null
										: productCustoms.parse(input.customs),
							}
						: {}),
					...(input.logistics !== undefined
						? {
								logistics:
									input.logistics === null
										? null
										: productLogistics.parse(input.logistics),
							}
						: {}),
					...(input.cost !== undefined
						? {
								cost:
									input.cost === null ? null : productCost.parse(input.cost),
							}
						: {}),
					...(input.pricing !== undefined
						? {
								pricing:
									input.pricing === null
										? null
										: productPricing.parse(input.pricing),
							}
						: {}),
					version: product.version + 1,
				});
				updates++;
				return { result: { data: product } };
			}
			return {
				error: {
					message: "Unknown fixture procedure",
					code: -32601,
					data: { code: "NOT_FOUND", httpStatus: 404, path: name },
				},
			};
		});
		return Response.json(url.searchParams.has("batch") ? results : results[0]);
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none" })}\n`,
);
