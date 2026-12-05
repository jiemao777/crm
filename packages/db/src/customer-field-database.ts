import relations from "./access-relations.json";
import type { Db } from "./client";
import {
	type EffectiveFields,
	type FieldAction,
	type FieldObject,
	fieldAllowed,
	fieldKey,
} from "./customer-field-access";

type Args = Record<string, unknown>;
const metadata: Record<string, Record<string, { model: string }>> = relations;
const structuredDerivatives = new Set([
	"CompanyEnrichment",
	"ContactFact",
	"ContactBrief",
	"CustomerHistoryEvent",
	"CustomerMonitorSignal",
	"CustomerFilingAdvice",
]);
function objectFor(
	value: unknown,
	fallback?: FieldObject,
): FieldObject | undefined {
	if (value === "PUBLIC") return "customer_pool";
	if (value === "PRIVATE") return "company";
	return fallback;
}
function allowed(
	policy: EffectiveFields,
	object: FieldObject | undefined,
	key: string,
	action: FieldAction,
) {
	if (object) return fieldAllowed(policy, object, key, action);
	return (
		fieldAllowed(policy, "company", key, action) &&
		fieldAllowed(policy, "customer_pool", key, action)
	);
}
function controlled(policy: EffectiveFields, key: string) {
	return (
		Object.hasOwn(policy.company, key) ||
		Object.hasOwn(policy.customer_pool, key)
	);
}
export function prepareFieldSelection(model: string, args: Args): Args {
	const output = { ...args };
	for (const selection of ["select", "include"] as const) {
		const value = output[selection];
		if (!value || typeof value !== "object") continue;
		const fields = { ...(value as Args) };
		for (const [key, nested] of Object.entries(fields)) {
			const relation = metadata[model]?.[key];
			if (relation && nested)
				fields[key] = prepareFieldSelection(
					relation.model,
					nested === true ? {} : (nested as Args),
				);
		}
		if (model === "Company" && selection === "select") {
			fields.id = true;
			fields.poolState = true;
		}
		if (model === "Contact" && !fields.company)
			fields.company = { select: { poolState: true } };
		output[selection] = fields;
	}
	if (model === "Contact" && !output.select && !output.include)
		output.include = { company: { select: { poolState: true } } };
	return output;
}
function hasReadRestriction(
	policy: EffectiveFields,
	object?: FieldObject,
	rolesOnly = false,
) {
	return (
		object ? [policy[object]] : [policy.company, policy.customer_pool]
	).some((fields) =>
		Object.entries(fields).some(
			([key, actions]) =>
				!actions.includes("read") &&
				(!rolesOnly || !policy.workspaceHidden?.includes(key)),
		),
	);
}
export function maskFieldResult(
	model: string,
	value: unknown,
	original: Args,
	policy: EffectiveFields,
	fallback?: FieldObject,
): unknown {
	const membership = (
		{
			CustomerGroupMembership: "customerGroups",
			CustomerTagAssignment: "customerTags",
		} as Record<string, string>
	)[model];
	if (membership && !allowed(policy, fallback, membership, "read"))
		return Array.isArray(value) ? [] : typeof value === "number" ? 0 : null;
	if (Array.isArray(value))
		return value
			.map((row) => maskFieldResult(model, row, original, policy, fallback))
			.filter((row) => row !== null);
	if (
		!value ||
		typeof value !== "object" ||
		value instanceof Date ||
		value instanceof Uint8Array
	)
		return value;
	if (structuredDerivatives.has(model) && hasReadRestriction(policy, fallback))
		return null;
	const row = value as Args;
	const object = objectFor(
		model === "Company"
			? row.poolState
			: (row.company as Args | undefined)?.poolState,
		fallback,
	);
	const output = { ...row };
	for (const [key, item] of Object.entries(output)) {
		const policyKey = fieldKey(model, key);
		if (
			["Company", "Contact"].includes(model) &&
			controlled(policy, policyKey) &&
			!allowed(policy, object, policyKey, "read")
		) {
			output[key] = Array.isArray(item) ? [] : null;
			continue;
		}
		if (
			["Company", "Contact"].includes(model) &&
			key === "customFields" &&
			item &&
			typeof item === "object"
		)
			output[key] = Object.fromEntries(
				Object.entries(item).filter(([id]) =>
					allowed(
						policy,
						object,
						`${model === "Contact" ? "contact." : ""}custom_${id}`,
						"read",
					),
				),
			);
		const relation = metadata[model]?.[key];
		if (relation) {
			const selected = (
				(original.select ?? original.include) as Args | undefined
			)?.[key];
			if (model === "Contact" && key === "company" && !selected) {
				delete output[key];
				continue;
			}
			output[key] = maskFieldResult(
				relation.model,
				item,
				selected && typeof selected === "object" ? (selected as Args) : {},
				policy,
				object,
			);
		}
	}
	if (model === "Company" && original.select) {
		if (!(original.select as Args).id) delete output.id;
		if (!(original.select as Args).poolState) delete output.poolState;
	}
	return output;
}
function assertFilters(
	model: string,
	value: unknown,
	policy: EffectiveFields,
	denied: (message: string) => Error,
	object?: FieldObject,
) {
	const membership = (
		{
			CustomerGroupMembership: "customerGroups",
			CustomerTagAssignment: "customerTags",
		} as Record<string, string>
	)[model];
	if (membership && !allowed(policy, object, membership, "read"))
		throw denied("无权使用受限字段进行筛选或排序");

	if (!value || typeof value !== "object") return;
	if (Array.isArray(value)) {
		for (const item of value)
			assertFilters(model, item, policy, denied, object);
		return;
	}
	for (const [key, item] of Object.entries(value)) {
		const policyKey = fieldKey(model, key);
		if (
			["Company", "Contact"].includes(model) &&
			key === "customFields" &&
			item
		) {
			const filter = typeof item === "object" ? (item as Args) : {};
			const prefix = model === "Contact" ? "contact.custom_" : "custom_";
			const ids =
				Array.isArray(filter.path) && typeof filter.path[0] === "string"
					? [filter.path[0]]
					: [
							...new Set(
								Object.keys(policy.company)
									.concat(Object.keys(policy.customer_pool))
									.filter((key) => key.startsWith(prefix))
									.map((key) => key.slice(prefix.length)),
							),
						];
			if (ids.some((id) => !allowed(policy, object, `${prefix}${id}`, "read")))
				throw denied("无权使用受限自定义字段进行筛选或排序");
		}
		if (
			["Company", "Contact"].includes(model) &&
			controlled(policy, policyKey) &&
			!allowed(policy, object, policyKey, "read")
		)
			throw denied("无权使用受限字段进行筛选或排序");
		assertFilters(
			metadata[model]?.[key]?.model ?? model,
			item,
			policy,
			denied,
			object,
		);
	}
}
async function assertData(
	database: Db,
	model: string,
	data: unknown,
	policy: EffectiveFields,
	action: "create" | "update",
	denied: (message: string) => Error,
	object?: FieldObject,
	previous?: Args,
) {
	if (!data || typeof data !== "object") return;
	if (Array.isArray(data)) {
		for (const row of data)
			await assertData(database, model, row, policy, action, denied, object);
		return;
	}
	const row = data as Args;
	let domain = previous ? object : objectFor(row.poolState, object);
	if (model === "Contact" && !previous && typeof row.companyId === "string")
		domain = objectFor(
			(
				await database.company.findUnique({
					where: { id: row.companyId },
					select: { poolState: true },
				})
			)?.poolState,
			domain,
		);
	if (
		model === "Contact" &&
		previous &&
		hasReadRestriction(policy, domain, true) &&
		((Object.hasOwn(row, "companyId") &&
			row.companyId !== previous.companyId) ||
			Object.hasOwn(row, "company"))
	)
		throw denied("字段受限时不能更改联系人的客户归属");
	for (const [key, value] of Object.entries(row)) {
		const policyKey = fieldKey(model, key);
		if (
			["Company", "Contact"].includes(model) &&
			controlled(policy, policyKey) &&
			value !== undefined &&
			!allowed(policy, domain, policyKey, action)
		) {
			const actual =
				value &&
				typeof value === "object" &&
				!Array.isArray(value) &&
				Object.hasOwn(value, "set")
					? (value as Args).set
					: value;
			const workspaceDefault =
				action === "create" &&
				model === "Company" &&
				policy.workspaceHidden?.includes(policyKey) &&
				(key === "customerNumber" ||
					(key === "customerType" && actual === "LEAD"));
			if (
				!workspaceDefault &&
				!(
					action === "create" &&
					(actual === null || (Array.isArray(actual) && !actual.length))
				) &&
				JSON.stringify(previous?.[key]) !== JSON.stringify(actual)
			)
				throw denied("没有修改该字段的权限");
		}
		if (
			["Company", "Contact"].includes(model) &&
			key === "customFields" &&
			value &&
			typeof value === "object"
		)
			for (const [id, custom] of Object.entries(value)) {
				if (
					!allowed(
						policy,
						domain,
						`${model === "Contact" ? "contact." : ""}custom_${id}`,
						action,
					) &&
					JSON.stringify((previous?.customFields as Args | undefined)?.[id]) !==
						JSON.stringify(custom)
				)
					throw denied("没有修改该自定义字段的权限");
			}
		const relation = metadata[model]?.[key];
		if (!relation || !value || typeof value !== "object") continue;
		for (const [operation, payload] of Object.entries(value)) {
			if (["create", "createMany"].includes(operation))
				await assertData(
					database,
					relation.model,
					operation === "createMany" ? (payload as Args).data : payload,
					policy,
					"create",
					denied,
					domain,
				);
			else if (
				["update", "updateMany", "upsert", "connectOrCreate"].includes(
					operation,
				)
			)
				throw denied("字段受限时请使用独立编辑入口，不能嵌套更新记录");
		}
	}
}
export function readableFieldSearch<T extends Record<string, unknown>>(
	model: string,
	clauses: T[],
	policy?: EffectiveFields,
	object?: FieldObject,
): T[] {
	if (!policy) return clauses;
	return clauses.filter((clause) => {
		try {
			assertFilters(
				model,
				clause,
				policy,
				(message) => new Error(message),
				object,
			);
			return true;
		} catch {
			return false;
		}
	});
}
export async function fieldGuardedQuery(
	database: Db,
	model: string,
	operation: string,
	args: Args,
	policy: EffectiveFields,
	denied: (message: string) => Error,
	execute: (args: Args) => PromiseLike<unknown>,
	object?: FieldObject,
	membershipAction: "create" | "update" = "update",
) {
	args = {
		...args,
		...(args.data && typeof args.data === "object" && !Array.isArray(args.data)
			? { data: { ...(args.data as Args) } }
			: {}),
	};
	const membershipKey = (
		{
			CustomerGroupMembership: "customerGroups",
			CustomerTagAssignment: "customerTags",
		} as Record<string, string>
	)[model];
	if (
		membershipKey &&
		![
			"findMany",
			"findFirst",
			"findUnique",
			"count",
			"aggregate",
			"groupBy",
		].includes(operation)
	) {
		const records: Args[] = [];
		const collect = (value: unknown) => {
			if (Array.isArray(value)) value.forEach(collect);
			else if (value && typeof value === "object") {
				const row = value as Args;
				if (typeof row.companyId === "string") records.push(row);
				else Object.values(row).forEach(collect);
			}
		};
		collect(args.data);
		collect(args.where);
		if (!records.length && args.where) {
			const delegate = (
				database as unknown as Record<
					string,
					{ findMany: (args: Args) => Promise<Args[]> }
				>
			)[model.slice(0, 1).toLowerCase() + model.slice(1)];
			if (delegate)
				records.push(
					...(await delegate.findMany({
						where: args.where,
						select: { companyId: true },
					})),
				);
		}
		for (const row of records) {
			const company = await database.company.findUnique({
				where: { id: String(row.companyId) },
				select: { poolState: true },
			});
			if (
				!allowed(
					policy,
					objectFor(company?.poolState, object),
					membershipKey,
					membershipAction,
				)
			)
				throw denied("没有修改该字段关联的权限");
		}
	}

	if (["Company", "Contact"].includes(model)) {
		const aggregation = ["aggregate", "groupBy", "count"].includes(operation);
		try {
			for (const key of ["where", "orderBy", "cursor", "having"])
				assertFilters(model, args[key], policy, denied, object);
			if (aggregation) {
				for (const key of ["select", "_count", "_min", "_max", "_sum", "_avg"])
					assertFilters(model, args[key], policy, denied, object);
				if (Array.isArray(args.by))
					for (const key of args.by)
						assertFilters(
							model,
							{ [String(key)]: true },
							policy,
							denied,
							object,
						);
			}
		} catch (error) {
			if (!aggregation) throw error;
			if (operation === "groupBy") return [];
			const empty = (selection: unknown, value: null | number) =>
				selection && typeof selection === "object"
					? Object.fromEntries(
							Object.keys(selection).map((key) => [key, value]),
						)
					: value;
			if (operation === "count") return empty(args.select, 0);
			return Object.fromEntries(
				["_count", "_min", "_max", "_sum", "_avg"]
					.filter((key) => args[key])
					.map((key) => [key, empty(args[key], key === "_count" ? 0 : null)]),
			);
		}
		if (["create", "createMany", "createManyAndReturn"].includes(operation))
			await assertData(
				database,
				model,
				args.data,
				policy,
				"create",
				denied,
				object,
			);
		if (["update", "updateMany", "updateManyAndReturn"].includes(operation)) {
			const delegate =
				model === "Company" ? database.company : database.contact;
			const previous = await (
				delegate.findMany as unknown as (args: Args) => Promise<Args[]>
			)({ where: args.where });
			if (
				previous.length > 1 &&
				args.data &&
				typeof args.data === "object" &&
				Object.hasOwn(args.data, "customFields")
			)
				throw denied("自定义字段必须逐条更新，不能批量覆盖");
			for (const row of previous) {
				let domain = objectFor(row.poolState, object);
				if (model === "Contact" && typeof row.companyId === "string")
					domain = objectFor(
						(
							await database.company.findUnique({
								where: { id: row.companyId },
								select: { poolState: true },
							})
						)?.poolState,
						domain,
					);
				await assertData(
					database,
					model,
					args.data,
					policy,
					"update",
					denied,
					domain,
					row,
				);
				const data = args.data as Args | undefined;
				if (
					data?.customFields &&
					typeof data.customFields === "object" &&
					row.customFields &&
					typeof row.customFields === "object"
				) {
					const values = { ...(data.customFields as Args) };
					for (const [id, stored] of Object.entries(row.customFields))
						if (
							!allowed(
								policy,
								domain,
								`${model === "Contact" ? "contact." : ""}custom_${id}`,
								"update",
							)
						)
							values[id] = stored;
					data.customFields = values;
				} else if (
					data &&
					Object.hasOwn(data, "customFields") &&
					row.customFields &&
					typeof row.customFields === "object" &&
					Object.keys(row.customFields).some(
						(id) =>
							!allowed(
								policy,
								domain,
								`${model === "Contact" ? "contact." : ""}custom_${id}`,
								"update",
							),
					)
				)
					throw denied("不能清除受限的自定义字段");
			}
		}
		if (operation === "upsert") throw denied("字段受限时不支持合并写入");
	} else if (args.data && typeof args.data === "object")
		await assertData(
			database,
			model,
			args.data,
			policy,
			operation.startsWith("create") ? "create" : "update",
			denied,
			object,
		);
	const output = await execute(
		["count", "aggregate", "groupBy"].includes(operation)
			? args
			: prepareFieldSelection(model, args),
	);
	return maskFieldResult(model, output, args, policy, object);
}
